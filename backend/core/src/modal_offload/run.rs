//! Connects a remote run to the job, its controls and the monthly limit.

use super::budget::{self, BudgetError, Ledger, Speed};
use super::client::ModalClient;
use super::coordinator::{estimate_usd, run_stages, Observer, RunSpec};
use crate::error::{AppError, Result};
use crate::models::{Job, JobStatus};
use crate::simc_runner;
use crate::storage::JobStorage;
use crate::types::simc::SimcOutput;
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const LEDGER_KEY: &str = "modal_usage";
const POLL_EVERY: Duration = Duration::from_secs(1);

/// Guards reading, changing and writing the stored ledger.
static LEDGER: Mutex<()> = Mutex::new(());
/// Runs share the same workers, so a second one waits for the first.
static RUNNING: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);

/// Until there is a settings page, the connection comes from the environment.
#[derive(Clone)]
pub struct Settings {
    pub url: String,
    pub key: String,
    pub secret: String,
    pub monthly_cap_usd: f64,
}

pub fn settings() -> Option<Settings> {
    let read = |key: &str| {
        std::env::var(key)
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
    };
    Some(Settings {
        url: read("WHYLOWDPS_MODAL_URL")?,
        key: read("WHYLOWDPS_MODAL_KEY")?,
        secret: read("WHYLOWDPS_MODAL_SECRET")?,
        monthly_cap_usd: match read("WHYLOWDPS_MODAL_MONTHLY_CAP_USD") {
            // An unreadable limit must not turn into a higher one.
            Some(cap) => cap
                .parse()
                .ok()
                .filter(|cap: &f64| cap.is_finite())
                .unwrap_or(0.0),
            None => budget::DEFAULT_MONTHLY_CAP_USD,
        },
    })
}

/// Whether the player chose Modal for this job.
pub fn is_requested(options: &Value) -> bool {
    options.get("execution_mode").and_then(Value::as_str) == Some("modal")
}

fn speed_of(options: &Value) -> Speed {
    options
        .get("modal_speed")
        .and_then(|speed| serde_json::from_value(speed.clone()).ok())
        .unwrap_or(Speed::Standard)
}

fn month() -> String {
    chrono::Utc::now().format("%Y-%m").to_string()
}

fn with_ledger<R>(store: &dyn JobStorage, change: impl FnOnce(&mut Ledger) -> R) -> R {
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
    /// From earlier tries of the same job.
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

    fn may_spend(&self, usd: f64) -> bool {
        let total = self.spent_before + usd;
        let mut reserved = self.reserved.lock().unwrap();
        if total <= *reserved {
            return true;
        }
        if total > self.runaway_usd {
            return false;
        }
        // The estimate was too low. Set aside more, as long as the month allows it.
        [1.5, 1.1].into_iter().any(|factor| {
            let wanted = total * factor;
            let fits = with_ledger(self.store, |ledger| {
                ledger.reserve(&month(), self.cap_usd, self.job_id, wanted)
            })
            .is_ok();
            if fits {
                *reserved = wanted;
            }
            fits
        })
    }
}

/// Like `run_simc_staged`, in the user's Modal account.
#[allow(clippy::too_many_arguments)]
pub async fn run_staged(
    settings: &Settings,
    store: &Arc<dyn JobStorage>,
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
    let estimate = estimate_usd(simc_input, options, speed);
    let reserve = budget::reserve_for(estimate);
    // Before waiting, because this is also how a restart finds the job again.
    with_ledger(store.as_ref(), |ledger| {
        ledger.reserve(&month(), settings.monthly_cap_usd, job_id, reserve)
    })
    .map_err(|error: BudgetError| {
        failed(format!("{error} Run it on your PC, or raise the limit."))
    })?;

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
    let revision = client.check().await;
    let reserved = Mutex::new(reserve);
    let spent = Mutex::new(0.0);
    let result = match revision {
        Err(error) => Err(failed(format!("Modal: {error}"))),
        Ok(revision) => {
            on_line(&format!(
                "Running on Modal: {} x {} cores, SimC {revision}, about ${estimate:.2}",
                speed.workers(),
                speed.cores()
            ));
            let option_ignored = AtomicBool::new(false);
            let (client, reserved, spent) = (&client, &reserved, &spent);
            let (on_progress, on_stage, line) = (&on_progress, &on_stage, &on_line);
            let ignored = &option_ignored;
            simc_runner::with_expansion_trait_retries(
                simc_input,
                &option_ignored,
                &on_line,
                |input, _skipped| async move {
                    let spent_before = *spent.lock().unwrap();
                    let observer = JobObserver {
                        store: store.as_ref(),
                        job_id,
                        cap_usd: settings.monthly_cap_usd,
                        runaway_usd: budget::runaway_limit(estimate),
                        spent_before,
                        reserved,
                        option_ignored: ignored,
                        on_progress,
                        on_stage,
                        on_line: line,
                    };
                    let spec = RunSpec {
                        job_id,
                        input: &input,
                        options,
                        speed,
                        poll_every: POLL_EVERY,
                    };
                    let (report, cost) = run_stages(client, &spec, &observer).await;
                    *spent.lock().unwrap() += cost;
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
    let spent = *spent.lock().unwrap();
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
        assert!(check(1.0, 0.1));
        assert!(check(1.0, 0.4));
        assert!(!check(0.3, 0.4));
        assert!(!check(1.0, 0.7));
    }
}
