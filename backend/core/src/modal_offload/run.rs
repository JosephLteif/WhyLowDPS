//! Connects a remote run to the job, its controls and the monthly limit.

use super::budget::{self, BudgetError, Ledger, Speed};
use super::client::{ModalClient, ACCOUNT_LIMIT};
use super::connection::Settings;
use super::coordinator::{self, candidates, run_stages, Observer, Pc, Rates, RunSpec, Spent};
use super::learned::{self, SimSpeed};
use super::simc_versions;
use super::this_pc::ThisPc;
use crate::error::{AppError, Result};
use crate::models::{Job, JobStatus};
use crate::simc_runner;
use crate::storage::JobStorage;
use crate::types::simc::SimcOutput;
use serde::Serialize;
use serde_json::{json, Value};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const LEDGER_KEY: &str = "modal_usage";
/// Set on a run that continues a stopped one.
pub const CONTINUES: &str = "modal_continues";
/// Modal keeps results for 7 days.
const CONTINUE_WITHIN: chrono::Duration = chrono::Duration::days(6);
const OVER_LIMIT: &str = "to stay within your monthly limit";
pub const NOT_CONNECTED: &str = "Connect your Modal account before running sims there.";
const POLL_EVERY: Duration = Duration::from_secs(1);

/// Guards reading, changing and writing the stored ledger.
static LEDGER: Mutex<()> = Mutex::new(());
/// Runs share the same workers, so a second one waits for the first.
static RUNNING: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);

/// Whether the player chose Modal for this job.
pub fn is_requested(options: &Value) -> bool {
    options
        .get("execution_mode")
        .and_then(Value::as_str)
        .is_some_and(is_mode)
}

/// Whether sims in this mode use Modal.
pub fn is_mode(execution_mode: &str) -> bool {
    matches!(execution_mode, "modal" | "both")
}

/// Whether this PC works on the job too.
pub fn uses_pc(options: &Value) -> bool {
    options.get("execution_mode").and_then(Value::as_str) == Some("both")
}

const OTHER_BUILD: &str =
    "Modal does not have the SimulationCraft version of this PC yet, so they \
    cannot share a sim. WhyLowDps is adding it, which takes a few minutes.";
const NO_BUILD: &str = "Modal is still getting SimulationCraft ready. Try again in a few minutes.";

/// The SimC version on Modal for a run: the one this PC has, or the newest when only Modal sims.
fn version_for(
    revisions: &[String],
    on_pc: Option<&str>,
    shared: bool,
) -> std::result::Result<String, String> {
    match simc_versions::find(revisions, on_pc) {
        Some(same) => Ok(same.clone()),
        None if revisions.is_empty() => Err(NO_BUILD.into()),
        None if shared => Err(OTHER_BUILD.into()),
        None => Ok(revisions[0].clone()),
    }
}

fn speed_of(options: &Value) -> Speed {
    options
        .get("modal_speed")
        .and_then(|speed| serde_json::from_value(speed.clone()).ok())
        .unwrap_or(Speed::Standard)
}

pub(super) fn month() -> String {
    chrono::Utc::now().format("%Y-%m").to_string()
}

pub(super) fn with_ledger<R>(store: &dyn JobStorage, change: impl FnOnce(&mut Ledger) -> R) -> R {
    let _guard = LEDGER.lock().unwrap_or_else(|error| error.into_inner());
    let mut ledger = store
        .get_cache(LEDGER_KEY)
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();
    let result = change(&mut ledger);
    if let Ok(raw) = serde_json::to_string(&ledger) {
        store.set_cache(LEDGER_KEY, raw);
    }
    result
}

/// What this app counted this month, in dollars.
pub fn spent_this_month(store: &dyn JobStorage) -> f64 {
    with_ledger(store, |ledger| ledger.spent(&month()))
}

pub fn left_this_month(store: &dyn JobStorage, cap_usd: f64) -> f64 {
    with_ledger(store, |ledger| ledger.left(&month(), cap_usd))
}

/// Remembers how long a finished sim took here, for the next estimate.
pub fn learn_pc_rate(
    store: &dyn JobStorage,
    simc_input: &str,
    options: &Value,
    combos: usize,
    seconds: f64,
) {
    let threads = simc_runner::resolve_threads(options);
    let expected = coordinator::local_seconds(combos, options, threads, 1.0);
    // Short sims say more about starting SimC than about the speed of this PC.
    if seconds >= 20.0 && expected > 0.0 {
        SimSpeed::of(store, simc_input, options).learn_pc(store, seconds / expected);
    }
}

/// Why a remote run ended without results, when the player can do something about it.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Stop {
    /// The limit in WhyLowDps.
    Limit,
    /// The limit in the Modal account.
    AccountLimit,
    /// Modal could not be used at all, such as with a refused token.
    Unavailable,
}

/// For the result page: why it stopped, and the words to show.
pub fn stop_details(job: &Job) -> Option<Value> {
    let error = job.error_message.as_deref()?;
    // Errors of a run carry the name of the program that usually causes them.
    let message = error.trim_start_matches("SimulationCraft error: ");
    stop_reason(job).map(|reason| json!({ "reason": reason, "message": message }))
}

fn stop_reason(job: &Job) -> Option<Stop> {
    if job.status != JobStatus::Failed || !job.options.as_ref().is_some_and(is_requested) {
        return None;
    }
    let error = job.error_message.as_deref()?;
    if error.contains(ACCOUNT_LIMIT) {
        Some(Stop::AccountLimit)
    } else if error.contains(OVER_LIMIT) || error.contains("is left this month.") {
        Some(Stop::Limit)
    } else if error.contains("Modal: ")
        || error.contains("Modal could not be reached")
        || error.contains(NOT_CONNECTED)
        || error.contains(OTHER_BUILD)
        || error.contains(NO_BUILD)
    {
        Some(Stop::Unavailable)
    } else {
        None
    }
}

/// Lets a new run use the finished batches of a stopped one.
pub fn continue_from(store: &dyn JobStorage, source: &Job, options: &mut Value) {
    let recent = chrono::DateTime::parse_from_rfc3339(&source.created_at)
        .is_ok_and(|created| chrono::Utc::now().signed_duration_since(created) < CONTINUE_WITHIN);
    if !recent {
        return;
    }
    let before = Continued::of(&source.id, source.options.as_ref().unwrap_or(&Value::Null));
    options[CONTINUES] = json!({
        "run": before.run,
        "times": before.times + 1,
        "paid_usd": store
            .get_cache(&paid_key(&source.id))
            .and_then(|paid| paid.parse::<f64>().ok())
            .unwrap_or(0.0),
    });
}

fn paid_key(job_id: &str) -> String {
    format!("modal_paid_{job_id}")
}

struct Continued {
    /// The job that started the batches.
    run: String,
    times: u32,
    /// For batches that have a result. They come back for free, so they must not count twice.
    paid_usd: f64,
}

impl Continued {
    fn of(job_id: &str, options: &Value) -> Self {
        let from = &options[CONTINUES];
        Self {
            run: from["run"].as_str().unwrap_or(job_id).to_string(),
            times: from["times"].as_u64().unwrap_or(0).min(100) as u32,
            paid_usd: from["paid_usd"].as_f64().unwrap_or(0.0).max(0.0),
        }
    }
}

/// Remote jobs that were running when the app closed. Money set aside for jobs that are gone counts
/// as spent, because nobody can tell what they used.
pub fn take_interrupted(store: &dyn JobStorage) -> Vec<Job> {
    let ids = with_ledger(store, |ledger| ledger.reserved_jobs());
    let mut jobs = Vec::new();
    for id in ids {
        match store.get(&id) {
            Some(job)
                if matches!(job.status, JobStatus::Running | JobStatus::Paused)
                    && job.options.as_ref().is_some_and(is_requested) =>
            {
                jobs.push(job)
            }
            // Recovered with the other pending jobs, and reserves again.
            Some(job) if job.status == JobStatus::Pending => {}
            _ => with_ledger(store, |ledger| {
                ledger.settle(&month(), &id, f64::INFINITY);
            }),
        }
    }
    jobs
}

struct JobObserver<'a, P, S, L> {
    store: &'a dyn JobStorage,
    job_id: &'a str,
    cap_usd: f64,
    runaway_usd: f64,
    /// From earlier tries of the same job. Below zero while a continued run finds paid batches.
    spent_before: f64,
    reserved: &'a Mutex<f64>,
    option_ignored: &'a AtomicBool,
    on_progress: &'a P,
    on_stage: &'a S,
    on_line: &'a L,
}

impl<P, S, L> Observer for JobObserver<'_, P, S, L>
where
    P: Fn(u8, &str, &str) + Sync,
    S: Fn(&str) + Sync,
    L: Fn(&str) + Sync,
{
    fn progress(&self, percent: u8, stage: &str, detail: &str) {
        (self.on_progress)(percent, stage, detail);
    }

    fn stage_done(&self, summary: &str) {
        (self.on_stage)(summary);
    }

    fn note(&self, line: &str) {
        if crate::expansion_traits::guard::is_ignored(line) {
            self.option_ignored.store(true, Ordering::Relaxed);
        }
        (self.on_line)(line);
    }

    fn is_cancelled(&self) -> bool {
        simc_runner::is_job_cancelled(self.job_id)
    }

    fn may_spend(&self, usd: f64) -> std::result::Result<(), String> {
        let total = self.spent_before + usd;
        let mut reserved = self.reserved.lock().unwrap();
        if total <= *reserved {
            return Ok(());
        }
        let stopped = |why: &str| Err(format!("Stopped this sim at about ${total:.2} {why}."));
        if total > self.runaway_usd {
            return stopped("because it cost far more than expected");
        }
        // The estimate was too low. Set aside more, as long as the month allows it.
        let grown = [1.5, 1.1].into_iter().any(|factor| {
            let wanted = total * factor;
            let fits = with_ledger(self.store, |ledger| {
                ledger.reserve(&month(), self.cap_usd, self.job_id, wanted)
            })
            .is_ok();
            if fits {
                *reserved = wanted;
            }
            fits
        });
        if grown {
            Ok(())
        } else {
            stopped(OVER_LIMIT)
        }
    }
}

/// Like `run_simc_staged`, in the user's Modal account, and on this PC too if they chose both.
#[allow(clippy::too_many_arguments)]
pub async fn run_staged(
    settings: &Settings,
    store: &Arc<dyn JobStorage>,
    simc: &Path,
    job_id: &str,
    simc_input: &str,
    options: &Value,
    on_progress: impl Fn(u8, &str, &str) + Sync,
    on_stage: impl Fn(&str) + Sync,
    on_line: impl Fn(&str) + Sync,
) -> Result<SimcOutput> {
    let _cleanup = simc_runner::JobCleanup::new(job_id);
    let failed = |message: String| AppError::SimcError(message);
    let client =
        ModalClient::new(&settings.url, &settings.key, &settings.secret).map_err(failed)?;

    let speed = speed_of(options);
    let continued = Continued::of(job_id, options);
    let setups = candidates(simc_input).len();
    // A continued run divides the first stage as before, or it could not find the paid batches.
    let rates_key = format!("modal_rates_{}", continued.run);
    let known = store
        .get_cache(&rates_key)
        .and_then(|rates| serde_json::from_str::<Rates>(&rates).ok());
    let sim_speed = SimSpeed::of(store.as_ref(), simc_input, options);
    let rates = known.unwrap_or_else(|| sim_speed.rates(speed));
    if uses_pc(options) && known.is_none() {
        store.set_cache(&rates_key, json!(rates).to_string());
    }
    let pc = uses_pc(options).then(|| ThisPc::new(simc.to_path_buf(), job_id, options, rates.pc));
    let threads = pc.as_ref().map(|_| simc_runner::resolve_threads(options));
    let modal_alone = coordinator::forecast(setups, options, speed, rates.work).usd;
    let estimate = match threads {
        Some(threads) => coordinator::forecast_both(setups, options, speed, threads, rates).usd,
        None => modal_alone,
    };
    // Even a run that finds everything paid has to look, and may run a batch again.
    let reserve = budget::reserve_for((estimate - continued.paid_usd).max(modal_alone * 0.1));
    // Before waiting, because this is also how a restart finds the job again.
    with_ledger(store.as_ref(), |ledger| {
        ledger.reserve(&month(), settings.monthly_cap_usd, job_id, reserve)
    })
    .map_err(|error: BudgetError| failed(error.to_string()))?;

    let _turn = loop {
        if simc_runner::is_job_cancelled(job_id) {
            with_ledger(store.as_ref(), |ledger| {
                ledger.settle(&month(), job_id, 0.0)
            });
            return Err(failed("Job cancelled".into()));
        }
        match tokio::time::timeout(Duration::from_millis(250), RUNNING.acquire()).await {
            Ok(turn) => break turn.map_err(|error| failed(error.to_string()))?,
            Err(_) => continue,
        }
    };

    // Costs nothing, so it comes before the first batch.
    let path = simc.to_path_buf();
    let on_pc = tokio::task::spawn_blocking(move || simc_versions::on_this_pc(&path))
        .await
        .unwrap_or_default();
    let revision = match client.check().await {
        Ok(revisions) => {
            simc_versions::remember(store.as_ref(), &settings.url, &revisions);
            let version = version_for(&revisions, on_pc.as_deref(), pc.is_some());
            if simc_versions::find(&revisions, on_pc.as_deref()).is_none() {
                simc_versions::sync(store, settings, simc);
            }
            version
        }
        Err(error) => Err(format!("Modal: {error}")),
    };
    let reserved = Mutex::new(reserve);
    let spent = Mutex::new(Spent {
        usd: -continued.paid_usd,
        ..Spent::default()
    });
    // The time and work of the run that gave the result.
    let measured = Mutex::new(None);
    let result = match revision {
        Err(error) => Err(failed(error)),
        Ok(revision) => {
            on_line(&format!(
                "Running on {}Modal: {} x {} cores, SimC {revision}, about ${estimate:.2}",
                if pc.is_some() { "this PC and " } else { "" },
                speed.workers(),
                speed.cores()
            ));
            let option_ignored = AtomicBool::new(false);
            let (client, reserved, spent, measured) = (&client, &reserved, &spent, &measured);
            let (continued, pc, revision) = (&continued, &pc, revision.as_str());
            let (on_progress, on_stage, line) = (&on_progress, &on_stage, &on_line);
            let ignored = &option_ignored;
            simc_runner::with_expansion_trait_retries(
                simc_input,
                &option_ignored,
                &on_line,
                |input, _skipped| async move {
                    let spent_before = spent.lock().unwrap().usd;
                    let observer = JobObserver {
                        store: store.as_ref(),
                        job_id,
                        cap_usd: settings.monthly_cap_usd,
                        runaway_usd: budget::runaway_limit(modal_alone),
                        spent_before,
                        reserved,
                        option_ignored: ignored,
                        on_progress,
                        on_stage,
                        on_line: line,
                    };
                    let spec = RunSpec {
                        run_id: &continued.run,
                        continued: continued.times,
                        input: &input,
                        options,
                        revision,
                        speed,
                        poll_every: POLL_EVERY,
                        work: rates.work,
                        pc: pc.as_ref().map(|pc| pc as &dyn Pc),
                    };
                    let started = Instant::now();
                    let (report, cost) = run_stages(client, &spec, &observer).await;
                    *measured.lock().unwrap() =
                        Some((started.elapsed().as_secs_f64(), cost.measured_work()));
                    {
                        let mut spent = spent.lock().unwrap();
                        spent.usd += cost.usd;
                        spent.finished_usd += cost.finished_usd;
                    }
                    report.map(|json| SimcOutput {
                        json,
                        html_report: None,
                        text_output: None,
                        expansion_trait_retry: None,
                    })
                },
            )
            .await
        }
    };
    let pc_rate = pc.as_ref().and_then(ThisPc::measured_rate);
    if let Some(rate) = pc_rate {
        sim_speed.learn_pc(store.as_ref(), rate);
    }
    let measured = *measured.lock().unwrap();
    if let (Ok(_), Some((seconds, Some(work)))) = (&result, measured) {
        sim_speed.learn_work(store.as_ref(), speed, work);
        // A continued run finds results instead of waiting for them.
        if continued.times == 0 {
            let pc = pc_rate.unwrap_or(rates.pc);
            let real = Rates { work, pc };
            learned::learn_wait(
                store.as_ref(),
                setups,
                options,
                speed,
                threads,
                real,
                seconds,
            );
        }
    }
    let Spent {
        usd, finished_usd, ..
    } = *spent.lock().unwrap();
    let spent = usd.max(0.0);
    if result.is_err() {
        store.set_cache(&paid_key(job_id), finished_usd.to_string());
    }
    with_ledger(store.as_ref(), |ledger| {
        ledger.settle(&month(), job_id, spent)
    });
    on_line(&format!("Modal cost for this run: about ${spent:.3}"));
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::MemoryStorage;
    use serde_json::json;

    fn job(store: &dyn JobStorage, id: &str, status: JobStatus, mode: &str) {
        let mut job = Job::new(
            String::new(),
            "droptimizer".into(),
            1,
            "Patchwerk".into(),
            0.1,
        );
        job.id = id.into();
        job.options = Some(json!({ "execution_mode": mode }));
        job.status = status;
        store.insert(job);
        with_ledger(store, |ledger| {
            ledger.reserve(&month(), 30.0, id, 1.0).unwrap();
        });
    }

    #[test]
    fn interrupted_runs_come_back_and_lost_ones_count_as_spent() {
        let store = MemoryStorage::new();
        job(&store, "running", JobStatus::Running, "modal");
        job(&store, "failed", JobStatus::Failed, "modal");
        job(&store, "local", JobStatus::Running, "local");

        let found: Vec<String> = take_interrupted(&store)
            .into_iter()
            .map(|job| job.id)
            .collect();

        assert_eq!(found, ["running"]);
        with_ledger(&store, |ledger| {
            assert_eq!(ledger.reserved_jobs(), ["running"]);
            assert!((ledger.left(&month(), 30.0) - 27.0).abs() < 1e-9);
        });
    }

    #[test]
    fn a_run_may_grow_within_the_month_but_never_run_away() {
        let store = MemoryStorage::new();
        with_ledger(&store, |ledger| {
            ledger.reserve(&month(), 1.0, "a", 0.2).unwrap();
        });
        let check = |cap_usd: f64, usd: f64| {
            JobObserver {
                store: &store,
                job_id: "a",
                cap_usd,
                runaway_usd: 0.6,
                spent_before: 0.0,
                reserved: &Mutex::new(0.2),
                option_ignored: &AtomicBool::new(false),
                on_progress: &|_: u8, _: &str, _: &str| {},
                on_stage: &|_: &str| {},
                on_line: &|_: &str| {},
            }
            .may_spend(usd)
        };
        let ok = |cap_usd: f64, usd: f64| check(cap_usd, usd).is_ok();
        assert!(ok(1.0, 0.1));
        assert!(ok(1.0, 0.4));
        assert!(check(0.3, 0.4).unwrap_err().contains(OVER_LIMIT));
        assert!(!check(1.0, 0.7).unwrap_err().contains(OVER_LIMIT));
    }

    #[test]
    fn a_continued_run_shares_its_batches_and_does_not_count_them_twice() {
        let store = MemoryStorage::new();
        job(&store, "first", JobStatus::Failed, "modal");
        store.set_cache(&paid_key("first"), "0.25".into());
        let mut options = json!({ "execution_mode": "modal" });
        continue_from(&store, &store.get("first").unwrap(), &mut options);
        let second = Continued::of("second", &options);
        assert_eq!(
            (&*second.run, second.times, second.paid_usd),
            ("first", 1, 0.25)
        );

        // Stopped again: still the batches of the first one.
        job(&store, "second", JobStatus::Failed, "modal");
        let mut again = store.get("second").unwrap();
        again.options = Some(options.clone());
        continue_from(&store, &again, &mut options);
        let third = Continued::of("third", &options);
        assert_eq!((&*third.run, third.times), ("first", 2));

        again.created_at = "2026-01-01T00:00:00+00:00".into();
        let mut late = json!({});
        continue_from(&store, &again, &mut late);
        assert_eq!(Continued::of("late", &late).run, "late");
    }

    #[test]
    fn says_why_a_run_stopped() {
        let store = MemoryStorage::new();
        job(&store, "a", JobStatus::Failed, "modal");
        let reason = |error: &str| {
            let mut job = store.get("a").unwrap();
            job.error_message = Some(format!("SimC error: {error}"));
            stop_reason(&job)
        };
        let refused = BudgetError::DoesNotFit {
            needed: 1.0,
            left: 0.5,
        };
        assert_eq!(reason(&refused.to_string()), Some(Stop::Limit));
        assert_eq!(reason(&format!("Stopped {OVER_LIMIT}.")), Some(Stop::Limit));
        assert_eq!(
            reason(&format!("Modal: {ACCOUNT_LIMIT}")),
            Some(Stop::AccountLimit)
        );
        assert_eq!(
            reason("Modal: The token was refused"),
            Some(Stop::Unavailable)
        );
        assert_eq!(reason("simc failed (exit Some(1)): bad gear"), None);
    }

    #[test]
    fn a_shared_sim_needs_the_version_of_this_pc() {
        let (new, old) = ("b".repeat(40), "a".repeat(40));
        let both = vec![new.clone(), old.clone()];
        assert_eq!(version_for(&both, Some("aaaaaaa"), true), Ok(old.clone()));
        assert_eq!(version_for(&both, Some("aaaaaaa"), false), Ok(old));
        assert!(version_for(&both, Some("ccccccc"), true).is_err());
        assert!(version_for(&both, None, true).is_err());
        // Modal alone works without it.
        assert_eq!(version_for(&both, Some("ccccccc"), false), Ok(new));
        assert!(version_for(&[], Some("aaaaaaa"), false).is_err());
    }

    #[test]
    fn learns_how_fast_this_pc_is() {
        let store = MemoryStorage::new();
        let options = json!({ "iterations": 10000, "threads": 1 });
        let (monk, mage) = ("monk=\"A\"\nspec=windwalker", "mage=\"A\"\nspec=frost");
        let rate = |input| {
            SimSpeed::of(&store, input, &options)
                .rates(Speed::Standard)
                .pc
        };
        let expected = coordinator::local_seconds(100, &options, 1, 1.0);
        let before = rate(monk);
        learn_pc_rate(&store, monk, &options, 100, 1.0);
        assert_eq!(rate(monk), before);
        for _ in 0..5 {
            learn_pc_rate(&store, monk, &options, 100, expected * 3.0);
        }
        assert!((2.7..3.0).contains(&rate(monk)), "{}", rate(monk));
        // A slow PC is slow for other specs too.
        assert!(rate(mage) > before * 1.5, "{}", rate(mage));
    }
}
