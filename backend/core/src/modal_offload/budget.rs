//! Keeps remote runs inside the user's monthly cap. Amounts are estimates at Modal's list price.

use crate::simc_runner::Precision;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

const USD_PER_CORE_SECOND: f64 = 0.0000131;
const USD_PER_GIB_SECOND: f64 = 0.00000222;
const WORKER_GIB: f64 = 1.0;

pub const DEFAULT_MONTHLY_CAP_USD: f64 = 30.0;

/// What a run sets aside compared to its estimate. Specs differ a lot in how long they take.
const RESERVE_FACTOR: f64 = 2.0;
/// A run that costs this many times its estimate is broken, and stops even with money left.
const RUNAWAY_FACTOR: f64 = 6.0;

/// What sims need, from the batches that ran on Modal on 2027-01-01 with one spec. `learned`
/// corrects it for others.
struct Needs {
    /// For one iteration of a 300 second fight.
    core_seconds: f64,
    /// To reach 0.2% error.
    iterations: f64,
    /// Starting SimC and loading its data at Standard speed, per batch.
    start_seconds: f64,
}

/// 60 batches with 234 items. Many enemies, and damage that differs a lot between iterations.
const DUNGEON: Needs = Needs {
    core_seconds: 0.013,
    iterations: 2750.0,
    start_seconds: 4.5,
};
/// 24 batches with 36 and 48 items.
const ONE_BOSS: Needs = Needs {
    core_seconds: 0.0077,
    iterations: 925.0,
    start_seconds: 2.5,
};

fn needs(options: &Value) -> Needs {
    match options["fight_style"].as_str() {
        Some(style) if style.starts_with("Dungeon") => DUNGEON,
        _ => ONE_BOSS,
    }
}

/// Starting SimC and loading its data on this PC.
const PC_START_SECONDS: f64 = 1.0;
/// Preparing each setup. This shows in the first stage, which has many with few iterations.
const PC_SETUP_SECONDS: f64 = 0.06;

pub(crate) fn pc_start_seconds(setups: usize) -> f64 {
    PC_START_SECONDS + PC_SETUP_SECONDS * setups as f64
}

/// Modal also bills a worker while it starts and idles. On 2027-01-01, 56 batches ran SimC for
/// 1,023 seconds and were billed for 1,330 to 1,600, so 5 to 10 seconds more each.
const BATCH_OVERHEAD_SECONDS: f64 = 11.0;

const MIN_BATCH_TIMEOUT: f64 = 120.0;
/// Must match `MAX_BATCH_SECONDS` in `backend/modal/whylowdps_modal.py`.
const MAX_BATCH_TIMEOUT: f64 = 900.0;

/// Cores and workers must match `SPEEDS` in `backend/modal/whylowdps_modal.py`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Speed {
    Standard,
    Fast,
}

impl Speed {
    pub fn cores(self) -> u32 {
        match self {
            Speed::Standard => 16,
            Speed::Fast => 32,
        }
    }

    pub fn workers(self) -> u32 {
        match self {
            Speed::Standard => 4,
            Speed::Fast => 8,
        }
    }

    /// Starting the workers and waiting for answers, in each stage. Workers stop soon after running
    /// out of work. Modal needs longer to find the larger ones, once 19 seconds for the first.
    pub(crate) fn wait_seconds(self) -> f64 {
        match self {
            Speed::Standard => 8.0,
            Speed::Fast => 12.0,
        }
    }

    /// Starting SimC and loading its data, per batch. Takes longer with more threads.
    pub(crate) fn start_seconds(self, options: &Value) -> f64 {
        needs(options).start_seconds
            * match self {
                Speed::Standard => 1.0,
                Speed::Fast => 1.7,
            }
    }

    /// The price of `seconds` on one worker.
    pub fn worker_cost(self, seconds: f64) -> f64 {
        seconds * (f64::from(self.cores()) * USD_PER_CORE_SECOND + WORKER_GIB * USD_PER_GIB_SECOND)
    }
}

impl Speed {
    /// The price of batches that kept SimC busy for `seconds` in total.
    pub(crate) fn batches_cost(self, batches: usize, seconds: f64) -> f64 {
        self.worker_cost(seconds + batches as f64 * BATCH_OVERHEAD_SECONDS)
    }
}

/// Cores, memory and time must match `BUILD_` in `backend/modal/whylowdps_modal.py`.
const BUILD_CORES: f64 = 16.0;
const BUILD_GIB: f64 = 16.0;
pub(crate) const BUILD_SECONDS: f64 = 900.0;

/// The price of building a SimC version on Modal.
pub(crate) fn simc_build_cost(seconds: f64) -> f64 {
    let seconds = if seconds > 0.0 {
        seconds.min(BUILD_SECONDS) + BATCH_OVERHEAD_SECONDS
    } else {
        0.0
    };
    seconds * (BUILD_CORES * USD_PER_CORE_SECOND + BUILD_GIB * USD_PER_GIB_SECOND)
}

/// When Modal stops a build at its time limit.
pub(crate) fn most_for_simc_build() -> f64 {
    simc_build_cost(BUILD_SECONDS)
}

/// Time on one worker to sim this many setups, baselines included.
pub(crate) fn worker_seconds(
    setups: usize,
    precision: Precision,
    options: &Value,
    speed: Speed,
) -> f64 {
    core_seconds(setups, precision, options) / f64::from(speed.cores())
}

pub(crate) fn core_seconds(setups: usize, precision: Precision, options: &Value) -> f64 {
    let number = |key: &str, default: f64| {
        options
            .get(key)
            .and_then(Value::as_f64)
            .filter(|value| *value > 0.0)
            .unwrap_or(default)
    };
    let needs = needs(options);
    let for_error = needs.iterations * (0.2 / precision.target_error.max(0.001)).powi(2);
    let iterations = for_error.clamp(100.0, f64::from(precision.iterations.max(100)));
    let fight = number("max_time", 300.0) / 300.0;
    let targets = number("desired_targets", 1.0).sqrt();
    setups as f64 * iterations * needs.core_seconds * fight * targets
}

/// When Modal stops a batch. This still holds when the app is closed.
pub(crate) fn batch_timeout_seconds(
    setups: usize,
    precision: Precision,
    options: &Value,
    speed: Speed,
    work: f64,
) -> u32 {
    let expected =
        speed.start_seconds(options) + worker_seconds(setups, precision, options, speed) * work;
    (expected * RUNAWAY_FACTOR).clamp(MIN_BATCH_TIMEOUT, MAX_BATCH_TIMEOUT) as u32
}

/// What to set aside for a run with this estimate.
pub fn reserve_for(estimate_usd: f64) -> f64 {
    estimate_usd * RESERVE_FACTOR
}

/// Where a run stops, no matter how much money is left.
pub fn runaway_limit(estimate_usd: f64) -> f64 {
    estimate_usd * RUNAWAY_FACTOR
}

#[derive(Debug, Clone, PartialEq, thiserror::Error)]
pub enum BudgetError {
    #[error("This sim may cost up to ${needed:.2}, but only ${left:.2} is left this month.")]
    DoesNotFit { needed: f64, left: f64 },
    #[error("The cost of this run could not be estimated.")]
    InvalidAmount,
}

/// What this app spent in one month, and what its active runs may still spend.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Ledger {
    /// Such as `2027-01`.
    month: String,
    spent_usd: f64,
    reserved_usd: BTreeMap<String, f64>,
}

impl Ledger {
    /// Starts over in a new month. Active runs keep their reservation, because they still spend.
    fn roll_over(&mut self, month: &str) {
        if self.month != month {
            self.month = month.to_string();
            self.spent_usd = 0.0;
        }
    }

    /// Jobs that still have money set aside.
    pub fn reserved_jobs(&self) -> Vec<String> {
        self.reserved_usd.keys().cloned().collect()
    }

    pub fn spent(&mut self, month: &str) -> f64 {
        self.roll_over(month);
        self.spent_usd
    }

    pub fn left(&mut self, month: &str, cap_usd: f64) -> f64 {
        self.roll_over(month);
        (cap_usd - self.spent_usd - self.reserved_usd.values().sum::<f64>()).max(0.0)
    }

    /// Sets money aside before a run starts. Reserving again for the same job replaces the old
    /// amount, so a run that reconnects is not counted twice.
    pub fn reserve(
        &mut self,
        month: &str,
        cap_usd: f64,
        job_id: &str,
        amount_usd: f64,
    ) -> Result<(), BudgetError> {
        if !amount_usd.is_finite() || amount_usd <= 0.0 || !cap_usd.is_finite() {
            return Err(BudgetError::InvalidAmount);
        }
        let previous = self.reserved_usd.remove(job_id);
        let left = self.left(month, cap_usd);
        if amount_usd > left {
            if let Some(previous) = previous {
                self.reserved_usd.insert(job_id.to_string(), previous);
            }
            return Err(BudgetError::DoesNotFit {
                needed: amount_usd,
                left,
            });
        }
        self.reserved_usd.insert(job_id.to_string(), amount_usd);
        Ok(())
    }

    /// Replaces a reservation with the real cost. Settling twice counts once.
    pub fn settle(&mut self, month: &str, job_id: &str, actual_usd: f64) {
        self.roll_over(month);
        if let Some(reserved) = self.reserved_usd.remove(job_id) {
            // An unusable amount must not free up money that may have been spent.
            self.spent_usd += if actual_usd.is_finite() && actual_usd >= 0.0 {
                actual_usd
            } else {
                reserved
            };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MONTH: &str = "2027-01";

    #[test]
    fn worker_cost_matches_the_benchmark() {
        // 4 x 16 in docs/modal-benchmarks/2026-12-31: 8,362 core-seconds cost $0.1107.
        assert!((Speed::Standard.worker_cost(8362.0 / 16.0) - 0.1107).abs() < 0.0002);
        // 8 x 32: 16,148 core-seconds cost $0.2127.
        assert!((Speed::Fast.worker_cost(16148.0 / 32.0) - 0.2127).abs() < 0.0002);
    }

    #[test]
    fn batches_cost_at_least_what_modal_billed() {
        // The first three runs on Modal: $0.34 for 56 batches.
        let counted = Speed::Standard.batches_cost(56, 1023.1);
        assert!((0.34..0.37).contains(&counted), "{counted}");
    }

    #[test]
    fn active_runs_count_toward_the_cap() {
        let mut ledger = Ledger::default();
        ledger.reserve(MONTH, 1.0, "a", 0.6).unwrap();
        assert!(matches!(
            ledger.reserve(MONTH, 1.0, "b", 0.6),
            Err(BudgetError::DoesNotFit { .. })
        ));
        ledger.settle(MONTH, "a", 0.2);
        ledger.settle(MONTH, "a", 0.2);
        assert!((ledger.left(MONTH, 1.0) - 0.8).abs() < 1e-9);
        ledger.reserve(MONTH, 1.0, "b", 0.6).unwrap();
    }

    #[test]
    fn reserving_again_replaces_and_a_refusal_keeps_the_old_amount() {
        let mut ledger = Ledger::default();
        ledger.reserve(MONTH, 1.0, "a", 0.6).unwrap();
        ledger.reserve(MONTH, 1.0, "a", 0.7).unwrap();
        assert!((ledger.left(MONTH, 1.0) - 0.3).abs() < 1e-9);
        assert!(ledger.reserve(MONTH, 1.0, "a", 2.0).is_err());
        assert!((ledger.left(MONTH, 1.0) - 0.3).abs() < 1e-9);
    }

    #[test]
    fn a_new_month_clears_spending_but_not_active_runs() {
        let mut ledger = Ledger::default();
        ledger.reserve(MONTH, 1.0, "a", 0.5).unwrap();
        ledger.settle(MONTH, "a", 0.5);
        ledger.reserve(MONTH, 1.0, "b", 0.25).unwrap();
        assert!((ledger.left("2027-02", 1.0) - 0.75).abs() < 1e-9);
    }

    #[test]
    fn unusable_amounts_never_free_up_money() {
        let mut ledger = Ledger::default();
        for amount in [f64::NAN, f64::INFINITY, -1.0, 0.0] {
            assert_eq!(
                ledger.reserve(MONTH, 1.0, "a", amount),
                Err(BudgetError::InvalidAmount)
            );
        }
        ledger.reserve(MONTH, 1.0, "a", 0.5).unwrap();
        ledger.settle(MONTH, "a", f64::NAN);
        assert!((ledger.left(MONTH, 1.0) - 0.5).abs() < 1e-9);
    }
}
