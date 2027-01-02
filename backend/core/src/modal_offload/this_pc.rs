//! This PC as a worker next to the ones on Modal.

use super::coordinator::{pc_seconds, Pc};
use super::BatchOutput;
use crate::error::AppError;
use crate::simc_runner::{self, Precision};
use once_cell::sync::Lazy;
use serde_json::Value;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tokio::sync::oneshot;

/// Shorter batches say more about starting SimC than about the speed of this PC.
const MIN_MEASURED_SECONDS: f64 = 5.0;

/// What the second thread of a core adds. In 14 sims on a PC with 8 cores, 16 threads were only
/// about 1.2 times as fast as 10.
const SECOND_THREAD: f64 = 0.25;

static PHYSICAL_CORES: Lazy<usize> = Lazy::new(|| {
    sysinfo::System::physical_core_count()
        .ok()
        .filter(|cores| *cores > 0)
        .or_else(|| std::thread::available_parallelism().ok().map(usize::from))
        .unwrap_or(4)
});

/// How many full cores the threads of a sim on this PC are worth.
pub fn pc_cores(threads: u32) -> f64 {
    worth(f64::from(threads.max(1)), *PHYSICAL_CORES as f64)
}

fn worth(threads: f64, cores: f64) -> f64 {
    threads.min(cores) + (threads - cores).max(0.0) * SECOND_THREAD
}

struct Running {
    task: tokio::task::JoinHandle<()>,
    output: oneshot::Receiver<BatchOutput>,
    /// What a PC with rate 1 would need.
    expected: f64,
}

pub(crate) struct ThisPc {
    simc: PathBuf,
    job_id: String,
    options: Value,
    cores: f64,
    rate: Mutex<f64>,
    measured: Mutex<bool>,
    running: Mutex<Option<Running>>,
}

impl ThisPc {
    pub fn new(simc: PathBuf, job_id: &str, options: &Value, rate: f64) -> Self {
        Self {
            simc,
            job_id: job_id.to_string(),
            options: options.clone(),
            cores: pc_cores(simc_runner::resolve_threads(options)),
            rate: Mutex::new(rate),
            measured: Mutex::new(false),
            running: Mutex::new(None),
        }
    }

    /// The speed seen in this run, if it was seen.
    pub fn measured_rate(&self) -> Option<f64> {
        self.measured
            .lock()
            .unwrap()
            .then(|| *self.rate.lock().unwrap())
    }
}

impl Pc for ThisPc {
    fn seconds(&self, setups: usize, precision: Precision) -> f64 {
        let rate = *self.rate.lock().unwrap();
        pc_seconds(setups, precision, &self.options, self.cores, rate)
    }

    fn start(&self, input: String, precision: Precision) {
        let setups = super::coordinator::candidates(&input).len() + 1;
        let expected = pc_seconds(setups, precision, &self.options, self.cores, 1.0);
        let (simc, job_id, options) =
            (self.simc.clone(), self.job_id.clone(), self.options.clone());
        let (sender, output) = oneshot::channel();
        let task = tokio::spawn(async move {
            let started = Instant::now();
            let notes = Arc::new(Mutex::new(Vec::new()));
            let seen = notes.clone();
            let on_line = move |line: &str| {
                let matters = simc_runner::unknown_item_id(line).is_some()
                    || simc_runner::ignored_option(line).is_some();
                if matters {
                    seen.lock().unwrap().push(line.to_string());
                }
            };
            let result =
                simc_runner::run_batch(&simc, &job_id, &input, &options, precision, on_line).await;
            let (report, error) = match result {
                Ok(output) => (Some(output.json), None),
                Err(AppError::SimcError(error)) => (None, Some(error)),
                Err(error) => (None, Some(error.to_string())),
            };
            let notes = std::mem::take(&mut *notes.lock().unwrap());
            let _ = sender.send(BatchOutput {
                elapsed_seconds: started.elapsed().as_secs_f64(),
                report,
                error,
                exit_code: None,
                notes,
            });
        });
        *self.running.lock().unwrap() = Some(Running {
            task,
            output,
            expected,
        });
    }

    fn poll(&self) -> Option<BatchOutput> {
        let mut running = self.running.lock().unwrap();
        let output = match running.as_mut()?.output.try_recv() {
            Ok(output) => output,
            Err(oneshot::error::TryRecvError::Empty) => return None,
            Err(oneshot::error::TryRecvError::Closed) => BatchOutput {
                elapsed_seconds: 0.0,
                report: None,
                error: Some("SimC stopped unexpectedly on this PC".into()),
                exit_code: None,
                notes: vec![],
            },
        };
        let expected = running.take()?.expected;
        if output.report.is_some() && output.elapsed_seconds >= MIN_MEASURED_SECONDS {
            *self.rate.lock().unwrap() = (output.elapsed_seconds / expected).clamp(0.05, 20.0);
            *self.measured.lock().unwrap() = true;
        }
        Some(output)
    }

    fn stop(&self) {
        if let Some(running) = self.running.lock().unwrap().take() {
            running.task.abort();
            simc_runner::forget_process(&self.job_id);
        }
    }
}

impl Drop for ThisPc {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::worth;

    #[test]
    fn more_threads_than_cores_add_less() {
        assert_eq!(
            [4.0, 8.0, 10.0, 16.0].map(|threads| worth(threads, 8.0)),
            [4.0, 8.0, 8.5, 10.0]
        );
    }
}
