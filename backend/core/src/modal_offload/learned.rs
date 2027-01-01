//! How long sims really took, and what the next one should take.
//!
//! The formula in `budget` comes from one spec. Each finished sim says how far off it was for its
//! spec and fight style. Few sims give a wide range, and more of them narrow it.
//!
//! Everything here is the logarithm of a factor, so twice as long and half as long are equally
//! far off.

use super::budget::Speed;
use super::coordinator::{self, Forecast, Rates};
use crate::storage::JobStorage;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::sync::Mutex;

const KEY: &str = "sim_speed_learned";
/// Older sims say little after an update of the game or SimC.
const KEEP: usize = 10;
/// A PC thread is a little slower than a Modal core.
const PC_RATE: f64 = 1.2;
/// Before any sim of a spec: two thirds are within a factor of 1.6.
const SPEC_SPREAD: f64 = 0.5;
/// What one speed of Modal says about the other.
const SPEED_SPREAD: f64 = 0.2;
/// How much the same kind of sim varies, until enough of them ran to see it.
const SIM_NOISE: f64 = 0.2;
const WAIT_NOISE: f64 = 0.15;
/// How many sims the two values above count for.
const NOISE_WEIGHT: f64 = 4.0;
/// Four out of five sims should end within the range.
const RANGE: f64 = 1.28;

static LOCK: Mutex<()> = Mutex::new(());

type Samples = BTreeMap<String, Vec<f64>>;

fn load(store: &dyn JobStorage) -> Samples {
    store
        .get_cache(KEY)
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn learn(store: &dyn JobStorage, key: &str, factor: f64) {
    if !(0.02..=50.0).contains(&factor) {
        return;
    }
    let _guard = LOCK.lock().unwrap_or_else(|error| error.into_inner());
    let mut samples = load(store);
    let list = samples.entry(key.to_string()).or_default();
    list.push(factor.ln());
    list.drain(..list.len().saturating_sub(KEEP));
    if let Ok(raw) = serde_json::to_string(&samples) {
        store.set_cache(KEY, raw);
    }
}

#[derive(Debug, Clone, Copy)]
struct Belief {
    mean: f64,
    /// How unsure the mean is.
    variance: f64,
    /// How much single sims differ from the mean.
    noise: f64,
}

impl Belief {
    fn new(factor: f64, spread: f64, noise: f64) -> Self {
        Self {
            mean: factor.ln(),
            variance: spread * spread,
            noise: noise * noise,
        }
    }

    fn after(self, samples: Option<&Vec<f64>>) -> Self {
        let Some(samples) = samples.filter(|samples| !samples.is_empty()) else {
            return self;
        };
        let count = samples.len() as f64;
        let average = samples.iter().sum::<f64>() / count;
        let squares: f64 = samples.iter().map(|x| (x - average).powi(2)).sum();
        let noise = (NOISE_WEIGHT * self.noise + squares) / (NOISE_WEIGHT + count - 1.0);
        let variance = 1.0 / (1.0 / self.variance + count / noise);
        Self {
            mean: variance * (self.mean / self.variance + count * average / noise),
            variance,
            noise,
        }
    }

    fn spread(self) -> f64 {
        RANGE * (self.variance + self.noise).sqrt()
    }

    /// The middle for 0, and the ends of the range for -1 and 1.
    fn factor(self, side: f64) -> f64 {
        (self.mean + side * self.spread()).exp()
    }
}

/// The spec and fight style, which decide most of how long an iteration takes.
fn kind(simc_input: &str, options: &Value) -> String {
    let spec = crate::models::player_class_from_input(simc_input).unwrap_or_default();
    let fight = options["fight_style"].as_str().unwrap_or("Patchwerk");
    format!("{spec}|{fight}")
}

fn name(speed: Speed) -> &'static str {
    match speed {
        Speed::Standard => "standard",
        Speed::Fast => "fast",
    }
}

/// What is known about one kind of sim.
pub struct SimSpeed {
    kind: String,
    samples: Samples,
}

/// A forecast with the range around it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
pub struct Expected {
    pub seconds: f64,
    pub seconds_range: [f64; 2],
    pub usd: f64,
    pub usd_range: [f64; 2],
}

impl std::ops::Add for Expected {
    type Output = Self;

    fn add(self, other: Self) -> Self {
        let sum = |a: [f64; 2], b: [f64; 2]| [a[0] + b[0], a[1] + b[1]];
        Self {
            seconds: self.seconds + other.seconds,
            seconds_range: sum(self.seconds_range, other.seconds_range),
            usd: self.usd + other.usd,
            usd_range: sum(self.usd_range, other.usd_range),
        }
    }
}

impl SimSpeed {
    pub fn of(store: &dyn JobStorage, simc_input: &str, options: &Value) -> Self {
        Self {
            kind: kind(simc_input, options),
            samples: load(store),
        }
    }

    fn sims(&self, place: &str) -> Option<&Vec<f64>> {
        self.samples.get(&format!("{place}|{}", self.kind))
    }

    /// Whether this kind of sim ran on Modal before.
    pub fn is_known(&self) -> bool {
        self.sims("standard").or(self.sims("fast")).is_some()
    }

    fn work(&self, speed: Speed) -> Belief {
        let unknown = Belief::new(1.0, SPEC_SPREAD, SIM_NOISE);
        let other = match speed {
            Speed::Standard => Speed::Fast,
            Speed::Fast => Speed::Standard,
        };
        let prior = match self.sims(name(other)) {
            Some(samples) => {
                let known = unknown.after(Some(samples));
                Belief {
                    variance: known.variance + SPEED_SPREAD * SPEED_SPREAD,
                    ..known
                }
            }
            None => unknown,
        };
        prior.after(self.sims(name(speed)))
    }

    /// This PC compared with a Modal core per thread, for this kind of sim.
    fn pc(&self) -> Belief {
        let this_pc = Belief::new(PC_RATE, SPEC_SPREAD, SIM_NOISE).after(self.samples.get("pc"));
        let work = self.work(Speed::Standard);
        Belief {
            mean: this_pc.mean + work.mean,
            variance: this_pc.variance + work.variance,
            noise: SIM_NOISE * SIM_NOISE,
        }
        .after(self.sims("pc"))
    }

    fn wait(&self, speed: Speed) -> Belief {
        Belief::new(1.0, SPEED_SPREAD, WAIT_NOISE)
            .after(self.samples.get(&format!("wait|{}", name(speed))))
    }

    fn rates_at(&self, speed: Speed, side: f64) -> Rates {
        Rates {
            work: self.work(speed).factor(side),
            pc: self.pc().factor(side),
        }
    }

    /// How to divide a sim between this PC and Modal.
    pub fn rates(&self, speed: Speed) -> Rates {
        self.rates_at(speed, 0.0)
    }

    /// `threads` of this PC help, if there are any.
    pub fn on_modal(
        &self,
        setups: usize,
        options: &Value,
        speed: Speed,
        threads: Option<u32>,
    ) -> Expected {
        let at = |side: f64| forecast(setups, options, speed, threads, self.rates_at(speed, side));
        let (low, middle, high) = (at(-1.0), at(0.0), at(1.0));
        if middle.seconds <= 0.0 {
            return Expected::default();
        }
        let wait = self.wait(speed);
        let seconds = middle.seconds * wait.factor(0.0);
        let end = |end: Forecast, side: f64| {
            let off = (end.seconds / middle.seconds).ln();
            seconds * (side * off.hypot(wait.spread())).exp()
        };
        Expected {
            seconds,
            seconds_range: [end(low, -1.0), end(high, 1.0)],
            usd: middle.usd,
            usd_range: [low.usd.min(middle.usd), high.usd.max(middle.usd)],
        }
    }

    pub fn on_this_pc(&self, setups: usize, options: &Value, threads: u32) -> Expected {
        let pc = self.pc();
        let at = |side: f64| coordinator::local_seconds(setups, options, threads, pc.factor(side));
        Expected {
            seconds: at(0.0),
            seconds_range: [at(-1.0), at(1.0)],
            ..Expected::default()
        }
    }

    /// Remembers how long a sim took on this PC, compared with `expected` at rate 1.
    pub fn learn_pc(&self, store: &dyn JobStorage, rate: f64) {
        // What this kind of sim needs anywhere says nothing about the PC.
        learn(store, "pc", rate / self.work(Speed::Standard).factor(0.0));
        learn(store, &format!("pc|{}", self.kind), rate);
    }

    /// Remembers how much work a sim was on Modal, compared with the formula.
    pub fn learn_work(&self, store: &dyn JobStorage, speed: Speed, work: f64) {
        learn(store, &format!("{}|{}", name(speed), self.kind), work);
    }
}

fn forecast(
    setups: usize,
    options: &Value,
    speed: Speed,
    threads: Option<u32>,
    rates: Rates,
) -> Forecast {
    match threads {
        Some(threads) => coordinator::forecast_both(setups, options, speed, threads, rates),
        None => coordinator::forecast(setups, options, speed, rates.work),
    }
}

/// Remembers how long a whole run took, compared with the formula for its real `rates`.
pub fn learn_wait(
    store: &dyn JobStorage,
    setups: usize,
    options: &Value,
    speed: Speed,
    threads: Option<u32>,
    rates: Rates,
    seconds: f64,
) {
    let expected = forecast(setups, options, speed, threads, rates).seconds;
    learn(store, &format!("wait|{}", name(speed)), seconds / expected);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::MemoryStorage;
    use serde_json::json;

    const MONK: &str = "monk=\"A\"\nspec=windwalker\n";
    const MAGE: &str = "mage=\"B\"\nspec=frost\n";

    fn options(fight: &str) -> Value {
        json!({ "iterations": 10000, "fight_style": fight })
    }

    fn standard(store: &MemoryStorage, input: &str, fight: &str) -> Expected {
        let options = options(fight);
        SimSpeed::of(store, input, &options).on_modal(234, &options, Speed::Standard, None)
    }

    fn width(range: [f64; 2]) -> f64 {
        range[1] / range[0]
    }

    fn learn_twice_the_work(store: &MemoryStorage) {
        SimSpeed::of(store, MONK, &options("Patchwerk")).learn_work(store, Speed::Standard, 2.0);
    }

    #[test]
    fn sims_move_the_forecast_and_narrow_the_range() {
        let store = MemoryStorage::new();
        let mut before = standard(&store, MONK, "Patchwerk");
        let first = before;
        for _ in 0..6 {
            learn_twice_the_work(&store);
            let now = standard(&store, MONK, "Patchwerk");
            assert!(now.usd > before.usd, "{now:?}");
            assert!(width(now.usd_range) < width(before.usd_range), "{now:?}");
            assert!(width(now.seconds_range) < width(before.seconds_range));
            before = now;
        }
        for (middle, range) in [
            (before.seconds, before.seconds_range),
            (before.usd, before.usd_range),
        ] {
            assert!(range[0] < middle && middle < range[1], "{before:?}");
        }
        assert!(before.seconds > first.seconds * 1.4);
    }

    #[test]
    fn the_first_forecast_is_near_real_sims() {
        let store = MemoryStorage::new();
        // On 2027-01-01, in seconds. The PC helped with 14 or 16 threads.
        for (setups, fight, threads, real) in [
            (36, "Patchwerk", None, 53.0),
            (36, "Patchwerk", None, 68.0),
            (48, "Patchwerk", Some(16), 52.0),
            (150, "DungeonSlice", Some(16), 139.0),
            (234, "DungeonSlice", Some(14), 199.0),
        ] {
            let options = options(fight);
            let sim = SimSpeed::of(&store, MONK, &options);
            let forecast = sim.on_modal(setups, &options, Speed::Standard, threads);
            assert!(
                (real / forecast.seconds - 1.0).abs() < 0.25,
                "{forecast:?} {real}"
            );
            let [low, high] = forecast.seconds_range;
            assert!((low..high).contains(&real), "{forecast:?} {real}");
        }
    }

    #[test]
    fn other_specs_and_fights_learn_nothing() {
        let store = MemoryStorage::new();
        let before = standard(&store, MAGE, "Patchwerk");
        let dungeon = standard(&store, MONK, "DungeonSlice");
        learn_twice_the_work(&store);
        assert_eq!(standard(&store, MAGE, "Patchwerk"), before);
        assert_eq!(standard(&store, MONK, "DungeonSlice"), dungeon);
        assert!(SimSpeed::of(&store, MONK, &options("Patchwerk")).is_known());
        assert!(!SimSpeed::of(&store, MAGE, &options("Patchwerk")).is_known());
    }

    #[test]
    fn sims_that_vary_keep_a_wide_range() {
        let (steady, varied) = (MemoryStorage::new(), MemoryStorage::new());
        for index in 0..8 {
            learn_twice_the_work(&steady);
            let work = if index % 2 == 0 { 1.0 } else { 4.0 };
            SimSpeed::of(&varied, MONK, &options("Patchwerk")).learn_work(
                &varied,
                Speed::Standard,
                work,
            );
        }
        let width = |store| width(standard(store, MONK, "Patchwerk").usd_range);
        assert!(width(&varied) > width(&steady) * 2.0);
    }

    #[test]
    fn one_speed_and_modal_tell_about_the_rest() {
        let store = MemoryStorage::new();
        let options = options("Patchwerk");
        let speed = || SimSpeed::of(&store, MONK, &options);
        let (fast, pc) = (
            speed().rates(Speed::Fast).work,
            speed().rates(Speed::Fast).pc,
        );
        for _ in 0..5 {
            learn_twice_the_work(&store);
        }
        assert!(speed().rates(Speed::Fast).work > fast * 1.7);
        assert!(speed().rates(Speed::Fast).pc > pc * 1.7);

        // A sim that is as much slower here as on Modal says nothing new about this PC.
        let mage = SimSpeed::of(&store, MAGE, &options).rates(Speed::Fast).pc;
        speed().learn_pc(&store, 2.0 * PC_RATE);
        let after = SimSpeed::of(&store, MAGE, &options).rates(Speed::Fast).pc;
        assert!((after / mage - 1.0).abs() < 0.05, "{mage} {after}");
    }

    #[test]
    fn unusable_measurements_are_ignored() {
        let store = MemoryStorage::new();
        let before = standard(&store, MONK, "Patchwerk");
        for work in [f64::NAN, f64::INFINITY, 0.0, -1.0, 1e9] {
            SimSpeed::of(&store, MONK, &options("Patchwerk")).learn_work(
                &store,
                Speed::Standard,
                work,
            );
        }
        assert_eq!(standard(&store, MONK, "Patchwerk"), before);
    }
}
