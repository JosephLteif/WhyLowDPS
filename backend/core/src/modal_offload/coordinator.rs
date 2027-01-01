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
/// Starting the workers, at the start of each stage. They stop soon after running out of work.
const WORKER_START_SECONDS: f64 = 6.0;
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
    pub speed: Speed,
    pub poll_every: Duration,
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
    (workers as usize * BATCHES_PER_WORKER)
        .min(candidates.div_ceil(MIN_BATCH_SIZE))
        .max(1)
}

pub(crate) fn split(names: &[String], workers: u32) -> Vec<Vec<String>> {
    let count = batch_count(names.len(), workers);
    // Neighbours are often similar items, so deal them out like cards.
    (0..count)
        .map(|batch| names.iter().skip(batch).step_by(count).cloned().collect())
        .collect()
}

fn stage_count(candidates: usize) -> usize {
    if candidates < MIN_STAGED_COMBOS {
        1
    } else {
        STAGES.len()
    }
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

/// What a whole job should take and cost.
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
pub struct Forecast {
    pub seconds: f64,
    pub usd: f64,
}

pub fn forecast(candidates: usize, options: &Value, speed: Speed) -> Forecast {
    let workers = speed.workers();
    let (mut seconds, mut busy, mut total_batches) = (0.0, 0.0, 0);
    for (count, precision) in stages_of(candidates, options) {
        let batches = batch_count(count, workers);
        let stage = budget::worker_seconds(count + batches, precision, options, speed);
        // Even with a worker for each batch, a stage takes as long as its largest one.
        let largest = count.div_ceil(batches) + 1;
        let largest = budget::worker_seconds(largest, precision, options, speed);
        seconds += WORKER_START_SECONDS + largest.max(stage / f64::from(workers));
        busy += stage;
        total_batches += batches;
    }
    Forecast {
        seconds,
        usd: speed.batches_cost(total_batches, busy),
    }
}

/// How long this PC should take. `rate` is how much slower it is than a Modal core per thread.
pub fn local_seconds(candidates: usize, options: &Value, threads: u32, rate: f64) -> f64 {
    stages_of(candidates, options)
        .into_iter()
        .map(|(count, precision)| {
            budget::BATCH_START_SECONDS
                + budget::core_seconds(count + 1, precision, options) * rate / f64::from(threads)
        })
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
            return Err(format!(
                "Modal returned an unexpected result for \"{name}\""
            ));
        }
        let usable = |key: &str| row[key].as_f64().is_some_and(|value| value.is_finite());
        if !usable("mean") || row["mean"].as_f64() <= Some(0.0) || !usable("mean_error") {
            return Err(format!("Modal returned no usable DPS for \"{name}\""));
        }
    }
    if !missing.is_empty() {
        return Err(format!(
            "Modal left out {} of {} results",
            missing.len(),
            expected.len()
        ));
    }
    Ok(Finished { report, rows })
}

fn baseline(report: &Value) -> Measured {
    Ranking::new(&report["sim"], &report["sim"]["players"][0]).baseline
}

/// All batches must come from the same SimC build, in the same metric, with the same baseline.
/// Otherwise their candidates cannot be ranked against each other.
fn check_comparable(finished: &[Finished]) -> std::result::Result<(), String> {
    let first = &finished[0].report;
    let expected = baseline(first);
    for Finished { report, .. } in finished {
        if report["git_revision"] != first["git_revision"] || report["git_revision"].is_null() {
            return Err("Modal workers ran different SimulationCraft builds".into());
        }
        if report["sim"]["profilesets"]["metric"] != first["sim"]["profilesets"]["metric"] {
            return Err("Modal workers ranked by different numbers".into());
        }
        let found = baseline(report);
        let error = expected
            .error
            .unwrap_or(0.0)
            .hypot(found.error.unwrap_or(0.0));
        if found.mean <= 0.0 || (found.mean - expected.mean).abs() > BASELINE_TOLERANCE * error {
            return Err(format!(
                "Your equipped gear gave different DPS on different Modal workers ({:.0} and {:.0})",
                expected.mean, found.mean
            ));
        }
    }
    Ok(())
}

struct Batch {
    names: Vec<String>,
    attempt: u32,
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
        args: &[String],
        timeout: u32,
        full_report: bool,
        on_count: &(dyn Fn(usize) + Sync),
    ) -> Result<()> {
        loop {
            for index in 0..batches.len() {
                if self.observer.is_cancelled() {
                    return Err(failed("Job cancelled"));
                }
                let batch = &mut batches[index];
                if batch.finished.is_some() {
                    continue;
                }
                let Some(call_id) = batch.call_id.clone() else {
                    let names = batch.names.iter().cloned().collect();
                    let request = BatchRequest {
                        key: format!(
                            "{}/{}/{stage}/{index}/{}",
                            self.spec.run_id, self.fingerprint, batch.attempt
                        ),
                        speed: self.spec.speed,
                        input: filter_simc_input(input, &names),
                        options: args.to_vec(),
                        timeout_seconds: timeout,
                        // One complete report is enough. The others only add their candidates.
                        full_report: full_report && index == 0,
                    };
                    if candidates(&request.input).len() != batch.names.len() {
                        return Err(failed("This sim cannot be split for Modal"));
                    }
                    let answer = self.transport.submit(&request).await;
                    batch.started = Instant::now();
                    batch.call_id = self.online(answer)?;
                    continue;
                };
                let answer = self.transport.poll(&call_id).await;
                let problem = match self.online(answer)? {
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
                        self.stage_seconds += output.elapsed_seconds;
                        let cost = self.spec.speed.batches_cost(1, output.elapsed_seconds);
                        self.spent.usd += cost;
                        self.spent.finished_usd += cost;
                        for note in &output.notes {
                            self.observer.note(note);
                        }
                        if let Some(error) = simc_failure(&output) {
                            batch.call_id = None;
                            return Err(error);
                        }
                        match check_report(output.report.unwrap_or_default(), &batch.names) {
                            Ok(finished) => {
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
                batch.attempt += 1;
                if batch.attempt >= MAX_ATTEMPTS + self.spec.continued {
                    return Err(failed(problem));
                }
                self.observer
                    .note(&format!("A Modal batch failed and runs again: {problem}"));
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
            let args = remote_sim_args(&input, self.spec.options, precision, speed.cores());
            let mut batches: Vec<Batch> = split(&names, speed.workers())
                .into_iter()
                .map(|names| Batch {
                    names,
                    attempt: 0,
                    call_id: None,
                    started: Instant::now(),
                    finished: None,
                })
                .collect();
            self.stage_started = Instant::now();
            self.stage_seconds = 0.0;
            let largest = batches[0].names.len() + 1;
            let timeout =
                budget::batch_timeout_seconds(largest, precision, self.spec.options, speed);
            let observer = self.observer;
            let is_last = index + 1 == stages;
            let outcome = self
                .run_batches(
                    &mut batches,
                    if staged { STAGES[index].name } else { "Only" },
                    &input,
                    &args,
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
        let running = batches
            .iter()
            .filter(|batch| batch.finished.is_none())
            .filter_map(|batch| Some((batch.call_id.as_deref()?, batch.started)));
        let mut seconds = Vec::new();
        for (call_id, started) in running {
            seconds.push(started.elapsed().as_secs_f64().min(f64::from(timeout)));
            for _ in 0..3 {
                match self.transport.cancel(call_id).await {
                    Err(TransportError::Temporary(_)) => {
                        tokio::time::sleep(self.spec.poll_every).await;
                    }
                    _ => break,
                }
            }
        }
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
    let mut digest = Sha256::new();
    digest.update(spec.input);
    for stage in [None, Some(0), Some(1), Some(2)] {
        let precision = precision_of(spec.options, stage);
        let args = remote_sim_args(spec.input, spec.options, precision, spec.speed.cores());
        digest.update(args.join("\n"));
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
