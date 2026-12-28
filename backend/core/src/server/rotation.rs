//! The rotation a sim plays: SimC's own, or one of the game's helpers.

use super::player_lines::{option_line, player_keys};
use serde::{Deserialize, Deserializer};
use serde_json::{json, Value};

const ASSISTED: &str = "assisted_combat";
const ONE_BUTTON: &str = "one_button";

/// Unknown and malformed values mean SimC's own rotation, which is an empty string.
fn normalize(value: &str) -> &'static str {
    match value.trim() {
        ASSISTED => ASSISTED,
        ONE_BUTTON => ONE_BUTTON,
        _ => "",
    }
}

pub(super) fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = Value::deserialize(deserializer)?;
    Ok(normalize(value.as_str().unwrap_or_default()).to_string())
}

/// Adds the options right after the first player, so they belong to that player only and every
/// profileset inherits them.
pub(super) fn apply(simc_input: &str, rotation: &str) -> String {
    let options: &[&str] = match normalize(rotation) {
        ASSISTED => &["use_blizzard_action_list=1"],
        // On its own, `one_button_mode` only slows SimC's rotation down.
        ONE_BUTTON => &["use_blizzard_action_list=1", "one_button_mode=1"],
        _ => return simc_input.to_string(),
    };
    let keys = player_keys();
    let mut lines: Vec<&str> = simc_input.lines().collect();
    let position = lines
        .iter()
        .position(|line| option_line(line).is_some_and(|(key, _)| keys.contains(&key)))
        .map_or(lines.len(), |index| index + 1);
    lines.splice(position..position, options.iter().copied());
    lines.join("\n")
}

/// The rotation the first player used, read from the input that was simmed.
fn detect(simc_input: &str) -> &'static str {
    let keys = player_keys();
    let (mut players, mut blizzard, mut one_button) = (0, false, false);
    for (key, value) in simc_input.lines().filter_map(option_line) {
        if keys.contains(&key) {
            players += 1;
            if players > 1 {
                break;
            }
        }
        match key.as_str() {
            "use_blizzard_action_list" => blizzard = value == "1",
            "one_button_mode" => one_button = value == "1",
            _ => {}
        }
    }
    match (blizzard, one_button) {
        (true, true) => ONE_BUTTON,
        (true, false) => ASSISTED,
        _ => "",
    }
}

/// Notes the rotation in the result, so a low number is not misread. Nothing is added for SimC's
/// own rotation.
pub(super) fn inject_result(parsed: &mut Value, simc_input: &str) {
    let rotation = detect(simc_input);
    if !rotation.is_empty() && parsed.is_object() {
        parsed["rotation"] = json!(rotation);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::server::types::SimOptions;

    const INPUT: &str = "# Base Actor\nmage=\"A\"\nspec=fire\n### Combo 1\nhead=,id=1\n### Combo 2\nprofileset.\"Combo 2\"+=head=,id=2";

    fn rotation_of(value: Value) -> String {
        serde_json::from_value::<SimOptions>(value)
            .expect("options")
            .rotation
    }

    #[test]
    fn missing_unknown_and_malformed_values_mean_the_default() {
        assert_eq!(rotation_of(json!({})), "");
        assert_eq!(rotation_of(json!({ "rotation": "auto_pilot" })), "");
        assert_eq!(rotation_of(json!({ "rotation": null })), "");
        assert_eq!(rotation_of(json!({ "rotation": 3 })), "");
        assert_eq!(rotation_of(json!({ "rotation": "one_button" })), ONE_BUTTON);
    }

    #[test]
    fn default_leaves_the_input_alone() {
        assert_eq!(apply(INPUT, ""), INPUT);
        assert_eq!(apply(INPUT, "auto_pilot"), INPUT);
    }

    #[test]
    fn options_follow_the_first_player_and_can_be_read_back() {
        let assisted = apply(INPUT, ASSISTED);
        assert!(assisted.contains("mage=\"A\"\nuse_blizzard_action_list=1\nspec=fire"));
        assert!(!assisted.contains("one_button_mode"));
        assert_eq!(detect(&assisted), ASSISTED);

        let one_button = apply(INPUT, ONE_BUTTON);
        assert!(one_button
            .contains("mage=\"A\"\nuse_blizzard_action_list=1\none_button_mode=1\nspec=fire"));
        assert_eq!(detect(&one_button), ONE_BUTTON);
    }

    #[test]
    fn only_the_first_player_decides_what_the_result_says() {
        let mut parsed = json!({});
        inject_result(
            &mut parsed,
            "mage=\"A\"\npriest=\"B\"\nuse_blizzard_action_list=1",
        );
        assert!(parsed.get("rotation").is_none());

        inject_result(&mut parsed, "mage=\"A\"\nuse_blizzard_action_list=1");
        assert_eq!(parsed["rotation"], ASSISTED);
    }
}
