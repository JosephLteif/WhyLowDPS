//! Which number a result ranks by: the player's own DPS, or the damage of the whole group.
//!
//! The choice is read from SimC's output, so the baseline always uses the metric its candidates
//! were measured in.

use serde_json::{json, Value};

/// `dps_metric` in a result that ranks by group damage. Results without the field use own DPS.
pub const GROUP_DPS: &str = "raid_dps";

/// Name for the number in a parsed result.
pub fn label(result: &Value) -> &'static str {
    if result.get("dps_metric").and_then(Value::as_str) == Some(GROUP_DPS) {
        "Group DPS"
    } else {
        "DPS"
    }
}

/// A mean and its error, always from the same metric.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct Measured {
    pub mean: f64,
    pub error: Option<f64>,
}

pub(crate) struct Ranking {
    /// SimC measured the candidates in the player's own DPS first.
    ranked_by_own: bool,
    /// SimC said which metric it used.
    metric_named: bool,
    /// The result uses group damage. False when the baseline has none, so both sides fall back.
    uses_group: bool,
    pub baseline: Measured,
    pub own: Measured,
}

/// SimC writes the metric as "Raid Damage per Second" or "Damage per Second".
fn is_group_metric(name: Option<&Value>) -> bool {
    name.and_then(Value::as_str).is_some_and(|name| {
        name == GROUP_DPS || name.eq_ignore_ascii_case("Raid Damage per Second")
    })
}

fn is_own_metric(name: Option<&Value>) -> bool {
    name.and_then(Value::as_str)
        .is_some_and(|name| name == "dps" || name.eq_ignore_ascii_case("Damage per Second"))
}

fn sample(data: Option<&Value>) -> Measured {
    let number = |key: &str| data.and_then(|data| data.get(key)).and_then(Value::as_f64);
    Measured {
        mean: number("mean").unwrap_or(0.0),
        error: number("mean_std_dev"),
    }
}

/// Damage of the player and its allies together, when SimC reported a usable value.
fn group_sample(sim: &Value) -> Option<Measured> {
    let group = sample(sim.get("statistics").and_then(|s| s.get("raid_dps")));
    (group.mean > 0.0 && group.error.is_some()).then_some(group)
}

impl Ranking {
    pub fn new(sim: &Value, player: &Value) -> Self {
        let own = sample(player.get("collected_data").and_then(|c| c.get("dps")));
        let metric = sim.get("profilesets").and_then(|sets| sets.get("metric"));
        let group = is_group_metric(metric).then(|| group_sample(sim)).flatten();
        Self {
            ranked_by_own: is_own_metric(metric),
            metric_named: metric.is_some_and(|metric| !metric.is_null()),
            uses_group: group.is_some(),
            baseline: group.unwrap_or(own),
            own,
        }
    }

    /// The candidate in the metric of the baseline. `None` when SimC did not report that metric,
    /// because comparing two different metrics would be worse than leaving the candidate out.
    pub fn candidate(&self, profileset: &Value) -> Option<Measured> {
        let own = || {
            profileset
                .get("additional_metrics")?
                .as_array()?
                .iter()
                .find(|entry| is_own_metric(entry.get("metric")))
        };
        let source = if self.uses_group || self.ranked_by_own {
            profileset
        } else if self.metric_named {
            own()?
        } else {
            // Without a name, a separate own DPS value means the main one is something else.
            own().unwrap_or(profileset)
        };
        Some(Measured {
            mean: source.get("mean").and_then(Value::as_f64).unwrap_or(0.0),
            error: source.get("mean_stddev").and_then(Value::as_f64),
        })
    }

    /// Notes the metric in the result. Own DPS adds nothing, which keeps old results readable.
    pub fn annotate(&self, result: &mut Value) {
        if self.uses_group {
            result["dps_metric"] = json!(GROUP_DPS);
            result["own_dps"] = json!((self.own.mean * 10.0).round() / 10.0);
        }
    }
}

/// Group damage of a solo Augmentation Evoker, as an extra next to its own DPS.
pub(crate) fn extra_group_dps(sim: &Value, player: &Value) -> Option<Measured> {
    let spec = player.get("specialization")?.as_str()?.to_lowercase();
    if !spec.contains("augmentation") {
        return None;
    }
    let own = sample(player.get("collected_data").and_then(|c| c.get("dps")));
    group_sample(sim).filter(|group| group.mean > own.mean)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::result_parser::{parse_simc_result, parse_top_gear_result};

    /// Numbers from a real run of a solo Augmentation Evoker.
    fn raw(raid_dps: Value, metric: &str) -> Value {
        json!({ "sim": {
            "players": [{
                "name": "Aug",
                "specialization": "Augmentation Evoker",
                "collected_data": { "dps": { "mean": 8753.0, "mean_std_dev": 19.0, "count": 199 } }
            }],
            "statistics": { "raid_dps": raid_dps },
            "profilesets": { "metric": metric, "results": [{
                "name": "Combo 2",
                "mean": 1103436.0,
                "mean_stddev": 896.0,
                "additional_metrics": [
                    { "metric": "Damage per Second", "mean": 8429.0, "mean_stddev": 20.0 }
                ]
            }] }
        } })
    }

    fn candidate(parsed: &Value) -> &Value {
        parsed["results"]
            .as_array()
            .and_then(|results| results.iter().find(|entry| entry["name"] == "Combo 2"))
            .expect("candidate")
    }

    #[test]
    fn group_ranking_takes_mean_and_error_from_the_group() {
        let raid = json!({ "mean": 1106667.0, "mean_std_dev": 900.0 });
        let parsed = parse_top_gear_result(&raw(raid, "Raid Damage per Second"), None);

        assert_eq!(parsed["dps_metric"], GROUP_DPS);
        assert_eq!(parsed["base_dps"], 1106667.0);
        assert_eq!(parsed["dps_error"], 900.0);
        assert_eq!(parsed["dps_error_pct"], 0.08);
        assert_eq!(parsed["own_dps"], 8753.0);
        assert_eq!(candidate(&parsed)["delta"], -3231.0);
        assert_eq!(candidate(&parsed)["dps_error"], 896.0);
        assert_eq!(label(&parsed), "Group DPS");
    }

    #[test]
    fn missing_or_malformed_group_dps_falls_back_on_both_sides() {
        for raid in [
            Value::Null,
            json!("n/a"),
            json!({ "mean": 0.0, "mean_std_dev": 0.0 }),
            json!({ "mean": 1106667.0 }),
        ] {
            let parsed = parse_top_gear_result(&raw(raid, "Raid Damage per Second"), None);
            assert!(parsed.get("dps_metric").is_none());
            assert_eq!(parsed["base_dps"], 8753.0);
            assert_eq!(parsed["dps_error"], 19.0);
            assert_eq!(candidate(&parsed)["dps"], 8429.0);
            assert_eq!(candidate(&parsed)["dps_error"], 20.0);
            assert_eq!(label(&parsed), "DPS");
        }
    }

    #[test]
    fn a_candidate_without_the_fallback_metric_is_left_out() {
        let mut raw = raw(Value::Null, "Raid Damage per Second");
        raw["sim"]["profilesets"]["results"][0]
            .as_object_mut()
            .unwrap()
            .remove("additional_metrics");
        let parsed = parse_top_gear_result(&raw, None);
        assert_eq!(parsed["results"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn own_dps_ranking_ignores_the_group_value() {
        let raid = json!({ "mean": 1106667.0, "mean_std_dev": 900.0 });
        let parsed = parse_top_gear_result(&raw(raid, "Damage per Second"), None);
        assert!(parsed.get("dps_metric").is_none());
        assert_eq!(parsed["base_dps"], 8753.0);
    }

    #[test]
    fn an_unknown_ranking_metric_is_never_compared_with_own_dps() {
        let raid = json!({ "mean": 1106667.0, "mean_std_dev": 900.0 });
        let mut renamed = raw(raid, "Total Group Damage");
        assert_eq!(
            candidate(&parse_top_gear_result(&renamed, None))["dps"],
            8429.0
        );
        // The same when SimC stops naming the metric.
        renamed["sim"]["profilesets"]["metric"] = Value::Null;
        assert_eq!(
            candidate(&parse_top_gear_result(&renamed, None))["dps"],
            8429.0
        );
    }

    #[test]
    fn quick_sim_keeps_own_dps_and_adds_the_group() {
        let raid = json!({ "mean": 1106667.0, "mean_std_dev": 900.0 });
        let mut raw = raw(raid, "Damage per Second");
        let parsed = parse_simc_result(&raw, false);
        assert_eq!(parsed["dps"], 8753.0);
        assert_eq!(parsed["group_dps"], 1106667.0);
        assert!(parsed.get("dps_metric").is_none());

        raw["sim"]["players"][0]["specialization"] = json!("Devastation Evoker");
        assert!(parse_simc_result(&raw, false).get("group_dps").is_none());
    }
}
