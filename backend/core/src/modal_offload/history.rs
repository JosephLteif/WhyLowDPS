//! How fast this PC was in sims that finished before, from the reports that SimC wrote.

use super::budget;
use super::coordinator::last_stage_setups;
use super::learned::SimSpeed;
use super::run::is_requested;
use super::this_pc::pc_cores;
use crate::simc_runner::{precision_of, Precision};
use crate::storage::JobStorage;
use serde_json::Value;
use std::collections::HashSet;

const DONE_KEY: &str = "sim_speed_history_read";
/// Each one is read whole, so more would take a while.
const NEWEST: usize = 100;
/// Shorter sims say more about starting SimC than about the speed of this PC.
const MIN_SECONDS: f64 = 20.0;
/// Below this part of the processor time that was there, the sim was paused or had to share it.
const MIN_BUSY: f64 = 0.5;

/// How much slower this PC was than the formula, from the last stage. That one takes longest, and
/// the report has no times for the others.
pub fn pc_rate(report: &Value, options: &Value) -> Option<f64> {
    let sim = &report["sim"];
    let seconds = sim["statistics"]["elapsed_time_seconds"].as_f64()?;
    let cores = pc_cores(sim["options"]["threads"].as_u64()?.try_into().ok()?);
    let busy = sim["statistics"]["elapsed_cpu_seconds"]
        .as_f64()
        .is_none_or(|cpu| cpu >= seconds * cores * MIN_BUSY);
    if seconds < MIN_SECONDS || !busy {
        return None;
    }
    let results = sim["profilesets"]["results"].as_array()?;
    let names: HashSet<&str> = results.iter().filter_map(|r| r["name"].as_str()).collect();
    // Heatmaps once kept every setup to the end, and then listed the dropped ones twice.
    let setups = if results.len() > names.len() {
        names.len()
    } else {
        last_stage_setups(names.len())
    };
    let precision = Precision {
        target_error: sim["options"]["target_error"].as_f64()?,
        ..precision_of(options, None)
    };
    let expected = budget::core_seconds(setups + 1, precision, options) / cores;
    (setups > 0 && expected > 0.0).then(|| seconds / expected)
}

/// Remembers the speed of this PC in a sim that ran only here.
pub fn learn(store: &dyn JobStorage, simc_input: &str, options: &Value, report: &Value) {
    if let Some(rate) = pc_rate(report, options) {
        SimSpeed::of(store, simc_input, options).learn_pc(store, rate);
    }
}

/// Learns from the saved sims, once. Later ones are learned from as they finish.
pub fn learn_from_saved_sims(store: &dyn JobStorage) {
    if store.get_cache(DONE_KEY).is_some() {
        return;
    }
    // First, so a report that cannot be read does not stop every start of the app.
    store.set_cache(DONE_KEY, "1".into());
    for id in store.list_done_ids(NEWEST).iter().rev() {
        let Some(job) = store.get(id) else { continue };
        let Some(options) = job.options.filter(|options| !is_requested(options)) else {
            continue;
        };
        let report = job
            .raw_json
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
        if let Some(report) = report {
            learn(store, &job.simc_input, &options, &report);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modal_offload::budget::Speed;
    use crate::models::{Job, JobStatus};
    use crate::storage::MemoryStorage;
    use serde_json::json;

    const MONK: &str = "monk=\"A\"\nspec=windwalker";

    fn report(names: &[usize], seconds: f64, cpu: f64) -> Value {
        let results: Vec<Value> = names
            .iter()
            .map(|name| json!({ "name": format!("Combo {name}"), "iterations": 10000 }))
            .collect();
        json!({ "sim": {
            "options": { "threads": 1, "target_error": 0.05 },
            "statistics": { "elapsed_time_seconds": seconds, "elapsed_cpu_seconds": cpu },
            "profilesets": { "results": results },
        }})
    }

    fn options() -> Value {
        json!({ "iterations": 10000, "target_error": 0.1, "threads": 1, "fight_style": "Patchwerk" })
    }

    #[test]
    fn only_the_setups_of_the_last_stage_count() {
        let names: Vec<usize> = (0..40).collect();
        let rate = |names: &[usize]| pc_rate(&report(names, 500.0, 500.0), &options()).unwrap();
        // 40, then 20, then 6, each with the baseline. Nine are never dropped.
        assert!((rate(&names) * 7.0 - rate(&names[..9]) * 10.0).abs() < 1e-9);
        // Every setup stayed when some are listed twice.
        let twice = [&names[..17], &names[..12]].concat();
        assert!((rate(&twice) * 18.0 - rate(&names[..9]) * 10.0).abs() < 1e-9);
    }

    #[test]
    fn short_paused_and_plain_sims_say_nothing() {
        for (names, seconds, cpu) in [
            (&[1, 2][..], 19.0, 19.0),
            (&[1, 2], 100.0, 30.0),
            (&[], 100.0, 100.0),
        ] {
            assert_eq!(pc_rate(&report(names, seconds, cpu), &options()), None);
        }
        assert_eq!(pc_rate(&json!({}), &options()), None);
    }

    #[test]
    fn saved_sims_are_learned_from_once() {
        let store = MemoryStorage::new();
        let rate = || {
            SimSpeed::of(&store, MONK, &options())
                .rates(Speed::Standard)
                .pc
        };
        let save = |mode: &str, seconds: f64| {
            let mut options = options();
            options["execution_mode"] = json!(mode);
            let mut job = Job::new(
                MONK.into(),
                "top_gear".into(),
                10000,
                "Patchwerk".into(),
                0.1,
            );
            job.status = JobStatus::Done;
            job.options = Some(options);
            job.raw_json = Some(report(&[1, 2], seconds, seconds).to_string());
            store.insert(job);
        };
        let before = rate();
        // On Modal, which says nothing about this PC.
        save("modal", 9000.0);
        learn_from_saved_sims(&store);
        assert_eq!(rate(), before);

        store.remove_cache(DONE_KEY);
        (0..3).for_each(|_| save("local", 9000.0));
        learn_from_saved_sims(&store);
        let after = rate();
        assert!(after > before * 2.0, "{before} {after}");
        learn_from_saved_sims(&store);
        assert_eq!(rate(), after);
    }
}
