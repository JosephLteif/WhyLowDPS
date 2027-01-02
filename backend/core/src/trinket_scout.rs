//! Pairs of trinkets for the Trinket Matrix.
//!
//! The number of pairs grows with the square of the number of trinkets. With too many of them, each
//! trinket is first simmed once next to a worn one, and only the best ones are paired.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

/// The most trinkets of which every pair is simmed: 496 pairs.
pub const MAX_PAIRED_TRINKETS: usize = 32;

pub const fn pair_count(trinkets: usize) -> usize {
    trinkets * trinkets.saturating_sub(1) / 2
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PairTrinket {
    /// The profileset that sims this trinket in the quick test.
    pub scout_name: String,
    pub label: String,
    pub simc_string: String,
    /// What a result says about this item. The slot is filled in per pair.
    pub meta: Value,
}

impl PairTrinket {
    fn meta_for(&self, slot: &str) -> Value {
        let mut meta = self.meta.clone();
        meta["slot"] = json!(slot);
        meta
    }
}

pub struct Pairs {
    pub lines: Vec<String>,
    pub metadata: HashMap<String, Vec<Value>>,
}

pub fn profileset_lines(
    name: &str,
    trinkets: &[(&str, &PairTrinket)],
    talents: &str,
) -> Vec<String> {
    let mut lines = vec![format!("### {name}")];
    for (slot, trinket) in trinkets {
        lines.push(format!(
            "profileset.\"{name}\"+={slot}={}",
            trinket.simc_string
        ));
    }
    if !talents.is_empty() {
        lines.push(format!("profileset.\"{name}\"+=talents={talents}"));
    }
    lines.push(String::new());
    lines
}

/// One profileset per pair of (trinket1, trinket2).
pub fn build_pairs<'a>(
    pairs: impl IntoIterator<Item = (&'a PairTrinket, &'a PairTrinket)>,
    talents: &str,
) -> Pairs {
    let mut lines = Vec::new();
    let mut metadata = HashMap::new();
    for (index, (first, second)) in pairs.into_iter().enumerate() {
        let name = format!(
            "Heatmap Trinket {} | {} + {}",
            index + 1,
            first.label,
            second.label
        );
        lines.extend(profileset_lines(
            &name,
            &[("trinket1", first), ("trinket2", second)],
            talents,
        ));
        metadata.insert(
            name,
            vec![
                first.meta_for("trinket1"),
                second.meta_for("trinket2"),
                json!({"heatmap_kind": "trinket"}),
            ],
        );
    }
    Pairs { lines, metadata }
}

pub fn every_pair<'a>(
    trinkets: &[&'a PairTrinket],
) -> impl Iterator<Item = (&'a PairTrinket, &'a PairTrinket)> {
    let trinkets = trinkets.to_vec();
    (0..trinkets.len()).flat_map(move |first| {
        let trinkets = trinkets.clone();
        (first + 1..trinkets.len()).map(move |second| (trinkets[first], trinkets[second]))
    })
}

/// Stored with the job, so a repeated or resumed sim does the quick test again.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScoutPlan {
    pub talents: String,
    pub trinkets: Vec<PairTrinket>,
    /// The scout name of the worn trinket that the others are simmed next to, if it is one of them.
    /// It cannot be simmed next to itself, so it skips the quick test and is always paired.
    #[serde(default)]
    pub always_paired: Option<String>,
}

impl ScoutPlan {
    pub const METADATA_KEY: &'static str = "_trinket_scout";

    pub fn from_metadata(metadata: &Value) -> Option<Self> {
        serde_json::from_value(metadata.get(Self::METADATA_KEY)?.clone()).ok()
    }

    pub fn scout_names(&self) -> HashSet<String> {
        self.trinkets
            .iter()
            .map(|trinket| trinket.scout_name.clone())
            .collect()
    }

    /// The trinkets that the quick test sims.
    pub fn tested_names(&self) -> HashSet<String> {
        let mut names = self.scout_names();
        if let Some(worn) = &self.always_paired {
            names.remove(worn);
        }
        names
    }

    /// How many setups the sim compares after the quick test.
    pub fn setups_after(&self, input: &str) -> usize {
        let scouts = self.scout_names();
        let others = crate::modal_offload::coordinator::candidates(input)
            .iter()
            .filter(|name| !scouts.contains(*name))
            .count();
        others + pair_count(self.trinkets.len().min(MAX_PAIRED_TRINKETS))
    }

    /// Replace the quick test in a SimC input with every pair of the trinkets that were kept.
    pub fn pair_input(&self, input: &str, kept: &HashSet<String>) -> (String, usize) {
        let pairs = self.pairs(kept);
        let scouts = self.scout_names();
        let mut keep: HashSet<String> = input
            .lines()
            .filter_map(|line| line.strip_prefix("### "))
            .filter(|name| !scouts.contains(*name))
            .map(str::to_string)
            .collect();
        let pair_lines = pairs.lines.join("\n");
        let mut lines: Vec<&str> = input.lines().collect();
        let start = lines
            .iter()
            .position(|line| line.starts_with("### "))
            .unwrap_or(lines.len());
        lines.insert(start, &pair_lines);
        keep.extend(pairs.metadata.into_keys());
        let combos = keep.len();
        (
            crate::simc_runner::filter_simc_input(&lines.join("\n"), &keep),
            combos,
        )
    }

    fn pairs(&self, kept: &HashSet<String>) -> Pairs {
        let trinkets: Vec<&PairTrinket> = self
            .trinkets
            .iter()
            .filter(|trinket| kept.contains(&trinket.scout_name))
            .collect();
        build_pairs(every_pair(&trinkets), &self.talents)
    }

    pub fn pair_metadata(&self, kept: &HashSet<String>) -> HashMap<String, Vec<Value>> {
        self.pairs(kept).metadata
    }

    pub fn left_out(&self, kept: &HashSet<String>) -> Vec<Value> {
        self.trinkets
            .iter()
            .filter(|trinket| !kept.contains(&trinket.scout_name))
            .map(|trinket| trinket.meta.clone())
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plan(count: usize) -> ScoutPlan {
        ScoutPlan {
            talents: "ABC".to_string(),
            always_paired: None,
            trinkets: (0..count)
                .map(|index| PairTrinket {
                    scout_name: format!("Heatmap Quick Test {index}"),
                    label: format!("Trinket {index}"),
                    simc_string: format!(",id={}", 100 + index),
                    meta: json!({"item_id": 100 + index}),
                })
                .collect(),
        }
    }

    #[test]
    fn the_quick_test_makes_way_for_every_pair_of_the_kept_trinkets() {
        let plan = plan(4);
        let mut input = vec!["monk=\"A\"".to_string()];
        for trinket in &plan.trinkets {
            input.extend(profileset_lines(
                &trinket.scout_name,
                &[("trinket2", trinket)],
                &plan.talents,
            ));
        }
        input.push("### Heatmap Tier 1 | 1p".to_string());
        input.push("profileset.\"Heatmap Tier 1 | 1p\"+=head=,id=1".to_string());
        input.push(String::new());
        input.push("threads=8".to_string());

        let kept = HashSet::from([0, 2, 3].map(|index| format!("Heatmap Quick Test {index}")));
        let (pairs, combos) = plan.pair_input(&input.join("\n"), &kept);
        // All four would be paired, because there are few enough.
        assert_eq!(plan.setups_after(&input.join("\n")), 7);

        // Three pairs and the tier set that was already there.
        assert_eq!(combos, 4);
        assert!(!pairs.contains("Quick Test"));
        assert!(!pairs.contains(",id=101"));
        assert!(pairs.contains(
            "profileset.\"Heatmap Trinket 2 | Trinket 0 + Trinket 3\"+=trinket2=,id=103"
        ));
        assert!(pairs.contains("profileset.\"Heatmap Tier 1 | 1p\"+=head=,id=1"));
        assert!(pairs.starts_with("monk=\"A\"\n### Heatmap Trinket 1"));
        assert!(pairs.ends_with("threads=8"));

        let metadata = plan.pair_metadata(&kept);
        assert_eq!(metadata.len(), 3);
        assert_eq!(
            metadata["Heatmap Trinket 1 | Trinket 0 + Trinket 2"][1],
            json!({"item_id": 102, "slot": "trinket2"})
        );
        assert_eq!(plan.left_out(&kept), vec![json!({"item_id": 101})]);
    }

    #[test]
    fn the_plan_survives_being_stored_with_the_job() {
        let metadata = json!({ ScoutPlan::METADATA_KEY: plan(2) });
        assert_eq!(
            ScoutPlan::from_metadata(&metadata).unwrap().trinkets.len(),
            2
        );
        assert!(ScoutPlan::from_metadata(&json!({})).is_none());
    }
}
