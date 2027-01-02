//! Splits the stages of a sim into batches and puts the results back together.
//!
//! Batches and their keys follow from the job alone. After a restart the same keys find the calls
//! that are already running or done.

use super::budget::{self, Speed};
use super::{BatchOutput, BatchRequest, BatchStatus, Transport, TransportError};
use crate::dps_metric::{Measured, Ranking};
use crate::error::{AppError, Result};
use crate::simc_runner::{
    compute_stage_keep_and_eliminated, filter_simc_input, format_simc_failure_message,
    get_profileset_results, merge_eliminated_profilesets, precision_of, remote_sim_args,
    stage_keep_count, Precision, MIN_STAGED_COMBOS, STAGES, STAGE_RANGES,
};
use futures_util::future::join_all;
use once_cell::sync::Lazy;
use regex::Regex;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

/// More batches than workers keeps all of them busy until the end of a stage.
const BATCHES_PER_WORKER: usize = 2;
/// Every batch also sims the baseline, so tiny batches waste money.
const MIN_BATCH_SIZE: usize = 4;
const MAX_ATTEMPTS: u32 = 3;
/// How long Modal may be unreachable before the run gives up.
const MAX_OFFLINE: Duration = Duration::from_secs(10 * 60);
/// Baselines of different batches must agree within this many standard errors.
const BASELINE_TOLERANCE: f64 = 6.0;

static PROFILESET: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#"^\s*profileset\."([^"]+)""#).expect("valid pattern"));

pub struct RunSpec<'a> {
    /// Runs with the same id and input share their batches.
    pub run_id: &'a str,
    /// How often this run was continued. Each time may have left cancelled batches behind.
    pub continued: u32,
    pub input: &'a str,
    pub options: &'a Value,
    /// The SimC commit for the workers on Modal.
    pub revision: &'a str,
    pub speed: Speed,
    pub poll_every: Duration,
    /// How much more work than usual this kind of sim is.
    pub work: f64,
    /// Also runs batches, next to the workers on Modal.
    pub(crate) pc: Option<&'a dyn Pc>,
}

/// This PC as one more worker. It is free, and runs one batch at a time.
pub(crate) trait Pc: Send + Sync {
    /// How long a batch with this many setups should take.
    fn seconds(&self, setups: usize, precision: Precision) -> f64;
    fn start(&self, input: String, precision: Precision);
    /// The result of the started batch, once.
    fn poll(&self) -> Option<BatchOutput>;
    fn stop(&self);
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Place {
    Modal,
    Pc,
}

/// A share that takes this much longer than the fastest one is fine when Modal then costs less.
const SLOWER_IF_CHEAPER: f64 = 1.02;

/// How a stage is divided between the PC and Modal, and what that should take.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Share {
    on_pc: usize,
    seconds: f64,
    usd: f64,
}

/// The share of the PC with which both sides finish at about the same time. Modal alone is one of
/// the choices, so the PC never makes a stage slower.
fn share_of_pc(
    candidates: usize,
    precision: Precision,
    options: &Value,
    speed: Speed,
    work: f64,
    pc: impl Fn(usize) -> f64,
) -> Share {
    // Both grow evenly with the number of setups.
    let (pc_start, pc_each) = (pc(0), pc(1) - pc(0));
    let modal_start = speed.start_seconds(options);
    let modal_each = budget::worker_seconds(1, precision, options, speed) * work;
    let share = |on_pc: usize| {
        let pc_seconds = match on_pc {
            0 => 0.0,
            _ => pc_start + pc_each * (on_pc + 1) as f64,
        };
        let modal = on_modal(candidates - on_pc, modal_each, modal_start, speed);
        Share {
            on_pc,
            seconds: pc_seconds.max(modal.seconds),
            usd: speed.batches_cost(modal.batches, modal.busy),
        }
    };
    let alone = share(0);
    let fastest = (0..=candidates).map(|on_pc| share(on_pc).seconds);
    let fastest = fastest.fold(f64::INFINITY, f64::min);
    let limit = (fastest * SLOWER_IF_CHEAPER).min(alone.seconds);
    (0..=candidates)
        .map(share)
        .filter(|share| share.seconds <= limit)
        .min_by(|a, b| {
            a.usd
                .total_cmp(&b.usd)
                .then(a.seconds.total_cmp(&b.seconds))
        })
        .unwrap_or(alone)
}

struct OnModal {
    seconds: f64,
    /// Worker time, baselines included.
    busy: f64,
    batches: usize,
}

/// One stage on Modal. `each` is the time for one setup on one worker, and `start`
/// the time before the first one.
fn on_modal(candidates: usize, each: f64, start: f64, speed: Speed) -> OnModal {
    if candidates == 0 {
        return OnModal {
            seconds: 0.0,
            busy: 0.0,
            batches: 0,
        };
    }
    let workers = speed.workers();
    let batches = batch_count(candidates, workers);
    let busy = each * (candidates + batches) as f64 + start * batches as f64;
    // Even with a worker for each batch, a stage takes as long as its largest one.
    let largest = each * (candidates.div_ceil(batches) + 1) as f64 + start;
    OnModal {
        seconds: speed.wait_seconds() + largest.max(busy / f64::from(workers)),
        busy,
        batches,
    }
}

/// What a run tells the rest of the app, and what it asks.
pub trait Observer: Sync {
    fn progress(&self, percent: u8, stage: &str, detail: &str);
    fn stage_done(&self, summary: &str);
    fn note(&self, line: &str);
    fn is_cancelled(&self) -> bool;
    /// The run has cost this much so far. An error says why it has to stop.
    fn may_spend(&self, usd: f64) -> std::result::Result<(), String>;
}

/// The candidates in the input, in order.
pub(crate) fn candidates(input: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    input
        .lines()
        .filter_map(|line| PROFILESET.captures(line))
        .map(|found| found[1].to_string())
        .filter(|name| seen.insert(name.clone()))
        .collect()
}

fn batch_count(candidates: usize, workers: u32) -> usize {
    let workers = workers as usize;
    let count = candidates.div_ceil(MIN_BATCH_SIZE).max(1);
    if count >= workers * BATCHES_PER_WORKER {
        workers * BATCHES_PER_WORKER
    } else {
        // A few batches more than workers would keep most of them waiting for a second round.
        count.min(workers)
    }
}

pub(crate) fn split(names: &[String], workers: u32) -> Vec<Vec<String>> {
    if names.is_empty() {
        return Vec::new();
    }
    let count = batch_count(names.len(), workers);
    // Neighbours are often similar items, so deal them out like cards.
    (0..count)
        .map(|batch| names.iter().skip(batch).step_by(count).cloned().collect())
        .collect()
}

/// Takes `count` names for the PC, spread over the whole list. The rest is for Modal.
fn deal(names: &[String], count: usize) -> (Vec<String>, Vec<String>) {
    let taken = |index: usize| index * count / names.len();
    let mut dealt = (Vec::new(), Vec::new());
    for (index, name) in names.iter().enumerate() {
        if taken(index + 1) > taken(index) {
            dealt.0.push(name.clone());
        } else {
            dealt.1.push(name.clone());
        }
    }
    dealt
}

fn stage_count(candidates: usize) -> usize {
    if candidates < MIN_STAGED_COMBOS {
        1
    } else {
        STAGES.len()
    }
}

/// How many candidates are left in the last stage.
pub(crate) fn last_stage_setups(candidates: usize) -> usize {
    stages_of(candidates, &Value::Null)
        .last()
        .map_or(0, |(count, _)| *count)
}

/// How many candidates each stage compares, and how precisely.
fn stages_of(candidates: usize, options: &Value) -> Vec<(usize, Precision)> {
    let stages = stage_count(candidates);
    let mut left = candidates;
    STAGES
        .iter()
        .enumerate()
        .take(stages)
        .map(|(index, stage)| {
            let count = left;
            left = stage_keep_count(left, stage.keep_top, stage.min_keep).min(left);
            (count, precision_of(options, (stages > 1).then_some(index)))
        })
        .collect()
}

/// How much slower sims are than the formula in `budget`.
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Rates {
    /// On Modal.
    pub work: f64,
    /// On this PC, for each of its cores.
    pub pc: f64,
}

/// What a whole job should take and cost.
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
pub struct Forecast {
    pub seconds: f64,
    pub usd: f64,
}

pub fn forecast(candidates: usize, options: &Value, speed: Speed, work: f64) -> Forecast {
    let (mut seconds, mut busy, mut batches) = (0.0, 0.0, 0);
    for (count, precision) in stages_of(candidates, options) {
        let each = budget::worker_seconds(1, precision, options, speed) * work;
        let stage = on_modal(count, each, speed.start_seconds(options), speed);
        seconds += stage.seconds;
        busy += stage.busy;
        batches += stage.batches;
    }
    Forecast {
        seconds,
        usd: speed.batches_cost(batches, busy),
    }
}

/// The PC and Modal together.
pub fn forecast_both(
    candidates: usize,
    options: &Value,
    speed: Speed,
    cores: f64,
    rates: Rates,
) -> Forecast {
    let mut total = Forecast {
        seconds: 0.0,
        usd: 0.0,
    };
    for (count, precision) in stages_of(candidates, options) {
        let pc = |setups| pc_seconds(setups, precision, options, cores, rates.pc);
        let stage = share_of_pc(count, precision, options, speed, rates.work, pc);
        total.seconds += stage.seconds;
        total.usd += stage.usd;
    }
    total
}

pub(crate) fn pc_seconds(
    setups: usize,
    precision: Precision,
    options: &Value,
    cores: f64,
    rate: f64,
) -> f64 {
    budget::pc_start_seconds(setups)
        + budget::core_seconds(setups, precision, options) * rate / cores
}

/// How long this PC should take. `cores` comes from `this_pc::pc_cores`, and `rate` is how much
/// slower each is than one on Modal.
pub fn local_seconds(candidates: usize, options: &Value, cores: f64, rate: f64) -> f64 {
    stages_of(candidates, options)
        .into_iter()
        .map(|(count, precision)| pc_seconds(count + 1, precision, options, cores, rate))
        .sum()
}

fn failed(message: impl Into<String>) -> AppError {
    AppError::SimcError(message.into())
}

/// Worded like a local failure, because the expansion trait retry reads it.
fn simc_failure(output: &BatchOutput) -> Option<AppError> {
    let message = output.error.as_ref()?;
    // Linux reports a crash as a negative code.
    let code = output.exit_code.filter(|code| *code >= 0);
    Some(match output.exit_code {
        Some(_) => failed(format!(
            "simc failed (exit {code:?}): {}",
            format_simc_failure_message(message.clone())
        )),
        None => failed(message.clone()),
    })
}

struct Finished {
    report: Value,
    rows: Vec<Value>,
}

/// Accept a report only when it holds a usable result for exactly the candidates that were sent.
fn check_report(report: Value, expected: &[String]) -> std::result::Result<Finished, String> {
    let rows = get_profileset_results(&report);
    let mut missing: HashSet<&str> = expected.iter().map(String::as_str).collect();
    for row in &rows {
        let name = row["name"].as_str().unwrap_or_default();
        if !missing.remove(name) {
            return Err(format!("SimC returned an unexpected result for \"{name}\""));
        }
        let usable = |key: &str| row[key].as_f64().is_some_and(|value| value.is_finite());
        if !usable("mean") || row["mean"].as_f64() <= Some(0.0) || !usable("mean_error") {
            return Err(format!("SimC returned no usable DPS for \"{name}\""));
        }
    }
    if !missing.is_empty() {
        return Err(format!(
            "SimC left out {} of {} results",
            missing.len(),
            expected.len()
        ));
    }
    Ok(Finished { report, rows })
}

fn baseline(report: &Value) -> Measured {
    Ranking::new(&report["sim"], &report["sim"]["players"][0]).baseline
}

/// SimC shortens its commit, and not always to the same length.
fn same_revision(a: &Value, b: &Value) -> bool {
    let (Some(a), Some(b)) = (a.as_str(), b.as_str()) else {
        return false;
    };
    a == b || (a.len().min(b.len()) >= 7 && (a.starts_with(b) || b.starts_with(a)))
}

/// All batches must come from the same SimC build, in the same metric, with the same baseline.
/// Otherwise their candidates cannot be ranked against each other.
fn check_comparable(finished: &[Finished]) -> std::result::Result<(), String> {
    let first = &finished[0].report;
    let expected = baseline(first);
    for Finished { report, .. } in finished {
        if !same_revision(&report["git_revision"], &first["git_revision"]) {
            return Err("The batches ran on different SimulationCraft builds".into());
        }
        if report["sim"]["profilesets"]["metric"] != first["sim"]["profilesets"]["metric"] {
            return Err("The batches were ranked by different numbers".into());
        }
        let found = baseline(report);
        let error = expected
            .error
            .unwrap_or(0.0)
            .hypot(found.error.unwrap_or(0.0));
        if found.mean <= 0.0 || (found.mean - expected.mean).abs() > BASELINE_TOLERANCE * error {
            return Err(format!(
                "Your equipped gear gave different DPS in different batches ({:.0} and {:.0})",
                expected.mean, found.mean
            ));
        }
    }
    Ok(())
}

struct Batch {
    names: Vec<String>,
    attempt: u32,
    /// The share of the PC.
    for_pc: bool,
    place: Option<Place>,
    /// Set while it runs on Modal.
    call_id: Option<String>,
    started: Instant,
    finished: Option<Finished>,
}

/// What a run cost.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Spent {
    pub usd: f64,
    /// The part for batches with a result. Continuing the run does not pay for these again.
    pub finished_usd: f64,
    /// Time the finished batches spent simulating, and what the formula says for them.
    pub sim_seconds: f64,
    pub formula_seconds: f64,
}

impl Spent {
    /// How much more work this sim was than the formula says. Short sims say too little.
    pub fn measured_work(&self) -> Option<f64> {
        (self.formula_seconds >= 20.0).then(|| self.sim_seconds / self.formula_seconds)
    }
}

impl Batch {
    /// Waits for a worker.
    fn waits(&self) -> bool {
        self.place.is_none() && self.finished.is_none()
    }
}

struct Run<'a, T, O> {
    transport: &'a T,
    spec: &'a RunSpec<'a>,
    observer: &'a O,
    /// Identifies this input, so a run with changed input never takes old results.
    fingerprint: String,
    spent: Spent,
    stage_started: Instant,
    /// Worker time of the finished batches in this stage.
    stage_seconds: f64,
    offline_since: Option<Instant>,
}

impl<T: Transport, O: Observer> Run<'_, T, O> {
    /// A lost connection is worth waiting for. Anything else ends the run.
    fn online<V>(&mut self, answer: std::result::Result<V, TransportError>) -> Result<Option<V>> {
        match answer {
            Ok(value) => {
                self.offline_since = None;
                Ok(Some(value))
            }
            Err(TransportError::Permanent(error)) => Err(failed(format!("Modal: {error}"))),
            Err(TransportError::Temporary(error)) => {
                let since = *self.offline_since.get_or_insert_with(Instant::now);
                if since.elapsed() >= MAX_OFFLINE {
                    return Err(failed(format!("Modal could not be reached: {error}")));
                }
                Ok(None)
            }
        }
    }

    fn check_spending(&self, batches: &[Batch], timeout: u32) -> Result<()> {
        let mut running: Vec<f64> = batches
            .iter()
            .filter(|batch| batch.call_id.is_some() && batch.finished.is_none())
            .map(|batch| {
                batch
                    .started
                    .elapsed()
                    .as_secs_f64()
                    .min(f64::from(timeout))
            })
            .collect();
        // Only as many batches as there are workers cost money. The rest wait.
        running.sort_by(|a, b| b.total_cmp(a));
        running.truncate(self.spec.speed.workers() as usize);
        // A batch may have waited for a worker, so no more can be running than the stage had time for.
        let workers = f64::from(self.spec.speed.workers());
        let possible = self.stage_started.elapsed().as_secs_f64() * workers - self.stage_seconds;
        let seconds = running.iter().sum::<f64>().min(possible.max(0.0));
        let total = self.spent.usd + self.spec.speed.batches_cost(running.len(), seconds);
        self.observer.may_spend(total).map_err(failed)
    }

    #[allow(clippy::too_many_arguments)]
    async fn run_batches(
        &mut self,
        batches: &mut [Batch],
        stage: &str,
        input: &str,
        precision: Precision,
        timeout: u32,
        full_report: bool,
        on_count: &(dyn Fn(usize) + Sync),
    ) -> Result<()> {
        let speed = self.spec.speed;
        let args = remote_sim_args(input, self.spec.options, precision, speed.cores());
        // Later stages depend on what the PC found, and that differs a little each time.
        let first_stage = ![STAGES[1].name, STAGES[2].name].contains(&stage);
        let can_find_again = self.spec.pc.is_none() || first_stage;
        loop {
            if self.observer.is_cancelled() {
                return Err(failed("Job cancelled"));
            }
            // A request takes up to a second, so they all go out at the same time.
            let mut requests = Vec::new();
            for (index, batch) in batches.iter_mut().enumerate() {
                if batch.waits() {
                    // Modal takes over what failed on the PC.
                    let pc = (self.spec.pc).filter(|_| batch.for_pc && batch.attempt == 0);
                    if let Some(pc) = pc {
                        batch.place = Some(Place::Pc);
                        let names = batch.names.iter().cloned().collect();
                        pc.start(filter_simc_input(input, &names), precision);
                        continue;
                    }
                    batch.place = Some(Place::Modal);
                }
                let on_modal = batch.place == Some(Place::Modal) && batch.finished.is_none();
                if on_modal && batch.call_id.is_none() {
                    let names = batch.names.iter().cloned().collect();
                    let batch_input = filter_simc_input(input, &names);
                    // With the PC a second try can keep and divide the candidates differently,
                    // because the PC sims its part again.
                    let fingerprint = match self.spec.pc {
                        Some(_) => short_hash([self.fingerprint.as_str(), &batch_input]),
                        None => self.fingerprint.clone(),
                    };
                    let request = BatchRequest {
                        key: format!(
                            "{}/{fingerprint}/{stage}/{index}/{}",
                            self.spec.run_id, batch.attempt
                        ),
                        speed: self.spec.speed,
                        revision: self.spec.revision.to_string(),
                        input: batch_input,
                        options: args.clone(),
                        timeout_seconds: timeout,
                        // One complete report is enough. The others only add their candidates.
                        full_report: full_report && index == 0,
                    };
                    if candidates(&request.input).len() != batch.names.len() {
                        return Err(failed("This sim cannot be split for Modal"));
                    }
                    requests.push((index, request));
                }
            }
            let sent = requests
                .iter()
                .map(|(_, request)| self.transport.submit(request));
            let answers = join_all(sent).await;
            let mut refused = None;
            for ((index, _), answer) in requests.iter().zip(answers) {
                // After an error the others still need their id, or nothing could cancel them.
                match self.online(answer) {
                    Ok(call_id) => {
                        batches[*index].started = Instant::now();
                        batches[*index].call_id = call_id;
                    }
                    Err(error) => refused = refused.or(Some(error)),
                }
            }
            if let Some(error) = refused {
                return Err(error);
            }

            let polls = batches.iter().map(|batch| async {
                match batch
                    .call_id
                    .as_deref()
                    .filter(|_| batch.finished.is_none())
                {
                    Some(call_id) => Some(self.transport.poll(call_id).await),
                    None => None,
                }
            });
            let answers = join_all(polls).await;
            for (index, answer) in answers.into_iter().enumerate() {
                let batch = &mut batches[index];
                let Some(place) = batch.place.filter(|_| batch.finished.is_none()) else {
                    continue;
                };
                let status = match (place, answer) {
                    (Place::Modal, Some(answer)) => self.online(answer)?,
                    (Place::Modal, None) => None,
                    (Place::Pc, _) => (self.spec.pc)
                        .and_then(|pc| pc.poll())
                        .map(|output| BatchStatus::Done(Box::new(output))),
                };
                let problem = match status {
                    None | Some(BatchStatus::Pending) => continue,
                    Some(BatchStatus::Failed(error)) => {
                        self.spent.usd += self.spec.speed.batches_cost(
                            1,
                            batch
                                .started
                                .elapsed()
                                .as_secs_f64()
                                .min(f64::from(timeout)),
                        );
                        error
                    }
                    Some(BatchStatus::Done(output)) => {
                        if place == Place::Modal {
                            self.stage_seconds += output.elapsed_seconds;
                            let cost = speed.batches_cost(1, output.elapsed_seconds);
                            self.spent.usd += cost;
                            if can_find_again {
                                self.spent.finished_usd += cost;
                            }
                        }
                        for note in &output.notes {
                            self.observer.note(note);
                        }
                        if let Some(error) = simc_failure(&output) {
                            batch.call_id = None;
                            batch.place = None;
                            return Err(error);
                        }
                        match check_report(output.report.unwrap_or_default(), &batch.names) {
                            Ok(finished) => {
                                if place == Place::Modal {
                                    let setups = batch.names.len() + 1;
                                    self.spent.sim_seconds += output.elapsed_seconds
                                        - speed.start_seconds(self.spec.options);
                                    self.spent.formula_seconds += budget::worker_seconds(
                                        setups,
                                        precision,
                                        self.spec.options,
                                        speed,
                                    );
                                }
                                batch.finished = Some(finished);
                                on_count(
                                    batches
                                        .iter()
                                        .filter(|batch| batch.finished.is_some())
                                        .map(|batch| batch.names.len())
                                        .sum(),
                                );
                                continue;
                            }
                            Err(error) => error,
                        }
                    }
                };
                batch.call_id = None;
                batch.place = None;
                batch.attempt += 1;
                if batch.attempt >= MAX_ATTEMPTS + self.spec.continued {
                    return Err(failed(problem));
                }
                self.observer
                    .note(&format!("A batch failed and runs again: {problem}"));
            }
            self.check_spending(batches, timeout)?;
            if batches.iter().all(|batch| batch.finished.is_some()) {
                return Ok(());
            }
            tokio::time::sleep(self.spec.poll_every).await;
        }
    }

    async fn run(&mut self) -> Result<Value> {
        let mut input = self.spec.input.to_string();
        let mut names = candidates(&input);
        if names.is_empty() {
            return Err(failed("There is nothing to compare"));
        }
        let stages = stage_count(names.len());
        let speed = self.spec.speed;
        let mut eliminated = HashMap::new();
        for index in 0..stages {
            let total = names.len();
            let staged = stages > 1;
            let (start, end) = if staged { STAGE_RANGES[index] } else { (5, 95) };
            let (title, label) = if staged {
                (
                    format!("Stage {} of {stages}", index + 1),
                    format!(" · {}", STAGES[index].name),
                )
            } else {
                ("Simulating".to_string(), String::new())
            };
            self.observer
                .progress(start, &title, &format!("{total} combos{label}"));

            let precision = precision_of(self.spec.options, staged.then_some(index));
            let on_pc = self.spec.pc.map_or(0, |pc| {
                let seconds = |setups| pc.seconds(setups, precision);
                share_of_pc(
                    total,
                    precision,
                    self.spec.options,
                    speed,
                    self.spec.work,
                    seconds,
                )
                .on_pc
            });
            let (for_pc, for_modal) = deal(&names, on_pc);
            let for_pc = Some(for_pc).filter(|names| !names.is_empty());
            let mut batches: Vec<Batch> = for_pc
                .into_iter()
                .map(|names| (names, true))
                .chain(
                    split(&for_modal, speed.workers())
                        .into_iter()
                        .map(|names| (names, false)),
                )
                .map(|(names, for_pc)| Batch {
                    names,
                    for_pc,
                    attempt: 0,
                    place: None,
                    call_id: None,
                    started: Instant::now(),
                    finished: None,
                })
                .collect();
            self.stage_started = Instant::now();
            self.stage_seconds = 0.0;
            let largest = batches.iter().map(|batch| batch.names.len()).max();
            let largest = largest.unwrap_or_default() + 1;
            let timeout = budget::batch_timeout_seconds(
                largest,
                precision,
                self.spec.options,
                speed,
                self.spec.work.max(1.0),
            );
            let observer = self.observer;
            let is_last = index + 1 == stages;
            let outcome = self
                .run_batches(
                    &mut batches,
                    if staged { STAGES[index].name } else { "Only" },
                    &input,
                    precision,
                    timeout,
                    is_last,
                    &|count| {
                        let share = count as f64 / total as f64 * f64::from(end - start);
                        observer.progress(
                            start + share as u8,
                            &title,
                            &format!("{count}/{total} profilesets{label}"),
                        );
                    },
                )
                .await;
            if let Err(error) = outcome {
                self.stop(&batches, timeout).await;
                return Err(error);
            }

            let finished: Vec<Finished> = batches
                .into_iter()
                .filter_map(|batch| batch.finished)
                .collect();
            check_comparable(&finished).map_err(failed)?;
            let rows: Vec<Value> = finished.iter().flat_map(|part| part.rows.clone()).collect();
            if is_last {
                if staged {
                    self.observer
                        .stage_done(&format!("{} · done", STAGES[index].name));
                }
                let mut report = finished.into_iter().next().map(|part| part.report).unwrap();
                report["sim"]["profilesets"]["results"] = Value::Array(rows);
                merge_eliminated_profilesets(&mut report, eliminated);
                return Ok(report);
            }

            let keep = stage_keep_count(total, STAGES[index].keep_top, STAGES[index].min_keep);
            if keep < total {
                let (kept, dropped) = compute_stage_keep_and_eliminated(&rows, keep);
                eliminated.extend(dropped);
                input = filter_simc_input(&input, &kept);
                names.retain(|name| kept.contains(name));
                self.observer
                    .stage_done(&format!("{} · kept {}", STAGES[index].name, names.len()));
            }
        }
        unreachable!("the last stage returns")
    }

    /// Stop what is still running, so a failed or cancelled run costs nothing more.
    async fn stop(&mut self, batches: &[Batch], timeout: u32) {
        if let Some(pc) = self.spec.pc {
            pc.stop();
        }
        let running = batches
            .iter()
            .filter(|batch| batch.finished.is_none())
            .filter_map(|batch| Some((batch.call_id.as_deref()?, batch.started)));
        let mut seconds = Vec::new();
        let mut cancels = Vec::new();
        let (transport, poll_every) = (self.transport, self.spec.poll_every);
        for (call_id, started) in running {
            seconds.push(started.elapsed().as_secs_f64().min(f64::from(timeout)));
            cancels.push(async move {
                for _ in 0..3 {
                    match transport.cancel(call_id).await {
                        Err(TransportError::Temporary(_)) => {
                            tokio::time::sleep(poll_every).await;
                        }
                        _ => break,
                    }
                }
            });
        }
        join_all(cancels).await;
        seconds.sort_by(|a, b| b.total_cmp(a));
        seconds.truncate(self.spec.speed.workers() as usize);
        self.spent.usd += self
            .spec
            .speed
            .batches_cost(seconds.len(), seconds.iter().sum());
    }
}

/// Changes with anything SimC is told. Not with the options themselves: a job read back after a
/// restart words them differently, and would pay for all its batches again.
fn fingerprint(spec: &RunSpec<'_>) -> String {
    let args = [None, Some(0), Some(1), Some(2)].map(|stage| {
        let precision = precision_of(spec.options, stage);
        remote_sim_args(spec.input, spec.options, precision, spec.speed.cores()).join("\n")
    });
    short_hash(
        [spec.input, spec.revision]
            .into_iter()
            .chain(args.iter().map(String::as_str)),
    )
}

fn short_hash<'a>(parts: impl IntoIterator<Item = &'a str>) -> String {
    let mut digest = Sha256::new();
    for part in parts {
        digest.update(part);
    }
    hex::encode(&digest.finalize()[..8])
}

/// Runs the sim and returns SimC's report with all candidates, and what the run cost.
pub async fn run_stages<T: Transport, O: Observer>(
    transport: &T,
    spec: &RunSpec<'_>,
    observer: &O,
) -> (Result<Value>, Spent) {
    if let Err(error) = crate::simc_input_guard::check(spec.input) {
        return (Err(failed(error)), Spent::default());
    }
    let mut run = Run {
        transport,
        spec,
        observer,
        fingerprint: fingerprint(spec),
        spent: Spent::default(),
        stage_started: Instant::now(),
        stage_seconds: 0.0,
        offline_since: None,
    };
    let result = run.run().await;
    (result, run.spent)
}

#[cfg(test)]
#[path = "coordinator_tests.rs"]
mod tests;
