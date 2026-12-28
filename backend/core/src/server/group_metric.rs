//! Ranks a solo Augmentation Evoker by the damage of the whole group.
//!
//! SimC adds stand-in allies when one is simmed alone, and most of the spec's value is the damage
//! it adds to them. Its own DPS would rank the wrong gear first.

use super::player_lines::{option_line, player_keys};
use crate::profileset_generator::parser::extract_spec_id_from_talent_string;
use crate::types::class_data::spec_id_to_name;

/// Specs that SimC gives stand-in allies.
const GROUP_DPS_SPECS: &[(&str, &str)] = &[("evoker", "augmentation")];

/// SimC ranks by the first metric. Own DPS comes along so a result can fall back to it.
const METRIC_LINE: &str = "profileset_metric=raid_dps/dps";

/// `profileset."Combo 2"+=spec=devastation` -> `("spec", "devastation")`
fn profileset_option(line: &str) -> Option<(&str, &str)> {
    let (_, option) = line.trim().strip_prefix("profileset.")?.split_once("+=")?;
    let (key, value) = option.split_once('=')?;
    Some((key.trim(), value.trim()))
}

fn ranks_by_group_dps(simc_input: &str) -> bool {
    let keys = player_keys();
    let mut class = String::new();
    let mut spec = String::new();
    let mut talents = "";
    let mut players = 0;
    for (key, value) in simc_input.lines().filter_map(option_line) {
        if keys.contains(&key) {
            players += 1;
            class = key;
            continue;
        }
        match key.as_str() {
            // SimC uses the last one.
            "spec" => spec = value.to_lowercase(),
            "talents" => talents = value,
            // The user picked a metric, or turned the stand-ins off.
            "profileset_metric" => return false,
            "evoker.make_simplified_if_alone" if value == "0" => return false,
            // These also scale the stats of the stand-ins.
            "calculate_scale_factors" if value != "0" => return false,
            "dps_plot_stat" if !value.is_empty() => return false,
            _ => {}
        }
    }
    let talent_spec = extract_spec_id_from_talent_string(talents);
    if spec.is_empty() {
        spec = talent_spec.and_then(spec_id_to_name).unwrap_or_default();
    }
    if players != 1 || !GROUP_DPS_SPECS.contains(&(class.as_str(), spec.as_str())) {
        return false;
    }

    let mut has_profilesets = false;
    for (key, value) in simc_input.lines().filter_map(profileset_option) {
        has_profilesets = true;
        let switches_spec = match key {
            "spec" => !value.eq_ignore_ascii_case(&spec),
            "talents" => extract_spec_id_from_talent_string(value)
                .is_some_and(|id| talent_spec.is_some_and(|base| base != id)),
            _ => false,
        };
        if switches_spec {
            return false;
        }
    }
    has_profilesets
}

pub(super) fn apply(mut simc_input: String) -> String {
    if ranks_by_group_dps(&simc_input) {
        simc_input.push_str("\n\n# Rank by group DPS\n");
        simc_input.push_str(METRIC_LINE);
        simc_input.push('\n');
    }
    simc_input
}

#[cfg(test)]
mod tests {
    use super::*;

    const SETS: &str = "### Combo 2\nprofileset.\"Combo 2\"+=head=,id=2";

    fn emits(base: &str, sets: &str) -> bool {
        apply(format!("{base}\n{sets}")).contains(METRIC_LINE)
    }

    #[test]
    fn solo_augmentation_rankings_use_group_dps() {
        assert!(emits("evoker=\"A\"\nspec=augmentation", SETS));
        // A spec override is written after the original line, and SimC uses the last one.
        assert!(emits(
            "evoker=\"A\"\nspec=devastation\nspec=augmentation",
            SETS
        ));
    }

    #[test]
    fn other_specs_and_sims_without_a_ranking_keep_own_dps() {
        assert!(!emits("evoker=\"A\"\nspec=devastation", SETS));
        assert!(!emits(
            "evoker=\"A\"\nspec=augmentation\nspec=devastation",
            SETS
        ));
        assert!(!emits("mage=\"A\"\nspec=arcane", SETS));
        assert!(!emits("evoker=\"A\"\nspec=augmentation", ""));
        assert!(!emits("", SETS));
    }

    #[test]
    fn extra_players_keep_own_dps() {
        assert!(!emits(
            "evoker=\"A\"\nspec=augmentation",
            &format!("{SETS}\n# Raid Actors\npriest=\"B\"\nspec=shadow")
        ));
        assert!(!emits(
            "evoker=\"A\"\nspec=augmentation\ncopy=\"B\",\"A\"",
            SETS
        ));
        // Commented-out players and exported gear are not players.
        assert!(emits(
            "# evoker=\"Old\"\nevoker=\"A\"\nspec=augmentation\n# head=,id=1",
            SETS
        ));
    }

    #[test]
    fn a_build_that_switches_spec_keeps_own_dps() {
        assert!(!emits(
            "evoker=\"A\"\nspec=augmentation",
            &format!("{SETS}\nprofileset.\"Combo 3\"+=spec=devastation")
        ));
        // Talent strings of different specs, without any `spec=` line on the profileset.
        assert!(!emits(
            "evoker=\"A\"\nspec=augmentation\ntalents=CsbBAAAA",
            &format!("{SETS}\nprofileset.\"Combo 3\"+=talents=C0QAAAAA")
        ));
        assert!(emits(
            "evoker=\"A\"\nspec=augmentation\ntalents=CsbBAAAA",
            &format!("{SETS}\nprofileset.\"Combo 3\"+=talents=CsbBBBBB")
        ));
    }

    #[test]
    fn stat_sims_and_explicit_choices_keep_own_dps() {
        let base = "evoker=\"A\"\nspec=augmentation";
        for line in [
            "calculate_scale_factors=1",
            "dps_plot_stat=haste_rating",
            "profileset_metric=dps",
            "evoker.make_simplified_if_alone=0",
        ] {
            assert!(!emits(&format!("{base}\n{line}"), SETS), "{line}");
        }
    }
}
