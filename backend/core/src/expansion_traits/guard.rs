//! Keeps sims running when the game data, SimC and the player's export disagree about the system.
//!
//! Only the text handed to SimC changes. The stored export and job input stay as they are.

use once_cell::sync::Lazy;
use regex::Regex;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::BTreeSet;

use super::{Availability, TraitTree, FALLBACK_NAME, SIMC_OPTION};

static PROFILESET_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#"^profileset\.(?:"([^"]+)"|([^+=\s]+))\s*\+?=\s*(.*)$"#).unwrap());

const SIMC_UNKNOWN_TRAIT: &str = "Unable to find expansion talent";

/// Why a sim ran without some of the player's choices.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum NoticeKind {
    /// The system is no longer in the game data.
    Removed,
    /// Some choices are not in the game data.
    UnknownChoices,
    /// The installed SimC build does not know the choices.
    UnsupportedBySimc,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Notice {
    pub kind: NoticeKind,
    pub name: String,
    /// Compared setups that had to be left out.
    pub skipped_comparisons: usize,
}

#[derive(Debug, Clone, PartialEq)]
pub struct PreparedInput {
    pub input: String,
    pub notice: Option<Notice>,
}

impl PreparedInput {
    pub fn remaining_combos(&self, combo_count: usize) -> usize {
        let skipped = self
            .notice
            .as_ref()
            .map_or(0, |notice| notice.skipped_comparisons);
        combo_count.saturating_sub(skipped)
    }
}

/// The value when this line sets the option for the active character.
pub(super) fn option_value(line: &str) -> Option<&str> {
    let rest = line.strip_prefix(SIMC_OPTION)?.trim_start();
    let rest = rest.strip_prefix('+').unwrap_or(rest);
    Some(rest.strip_prefix('=')?.trim().trim_matches('"'))
}

pub(super) fn split_value(value: &str) -> impl Iterator<Item = &str> {
    value
        .split('/')
        .map(str::trim)
        .filter(|part| !part.is_empty())
}

fn profileset_line(line: &str) -> Option<(&str, &str)> {
    let caps = PROFILESET_RE.captures(line)?;
    let name = caps.get(1).or_else(|| caps.get(2))?.as_str();
    Some((name, caps.get(3)?.as_str()))
}

/// SimC also takes names instead of ids. Those cannot be checked here, so they are kept.
fn is_known(tree: &TraitTree, part: &str) -> bool {
    let id = part.split(':').next().unwrap_or_default().trim();
    id.parse::<u64>().map_or(true, |id| tree.knows(id))
}

struct Filtered {
    input: String,
    changed: bool,
    skipped_comparisons: usize,
}

/// Rewrite the option on every character. `keep` returns the new value, or `None` to drop the line.
///
/// A compared setup is left out as a whole when its value would change: without it the row would show
/// the DPS of something else.
fn rewrite(input: &str, keep: impl Fn(&str) -> Option<String>) -> Filtered {
    let is_changed = |value: &str| keep(value).as_deref() != Some(value);
    let skipped: BTreeSet<&str> = input
        .lines()
        .filter_map(|line| profileset_line(line.trim()))
        .filter(|(_, setting)| option_value(setting).is_some_and(is_changed))
        .map(|(name, _)| name)
        .collect();

    let mut changed = !skipped.is_empty();
    let mut lines: Vec<String> = Vec::new();
    for line in input.lines() {
        let trimmed = line.trim();
        if profileset_line(trimmed).is_some_and(|(name, _)| skipped.contains(name)) {
            continue;
        }
        match option_value(trimmed) {
            Some(value) if is_changed(value) => {
                changed = true;
                if let Some(kept) = keep(value) {
                    let option = trimmed.split('=').next().unwrap_or(SIMC_OPTION);
                    lines.push(format!("{option}={kept}"));
                }
            }
            _ => lines.push(line.to_string()),
        }
    }
    if !changed {
        return Filtered {
            input: input.to_string(),
            changed,
            skipped_comparisons: 0,
        };
    }
    let mut output = lines.join("\n");
    if input.ends_with('\n') {
        output.push('\n');
    }
    Filtered {
        input: output,
        changed,
        skipped_comparisons: skipped.len(),
    }
}

fn without_option(input: &str) -> Filtered {
    rewrite(input, |_| None)
}

fn system_name(availability: &Availability) -> String {
    match availability {
        Availability::Available(tree) => tree.name.clone(),
        _ => FALLBACK_NAME.to_string(),
    }
}

/// Take out what the current game data says cannot work, before SimC sees it.
pub fn prepare(input: &str, availability: &Availability) -> PreparedInput {
    let (filtered, kind) = match availability {
        Availability::Unknown => {
            return PreparedInput {
                input: input.to_string(),
                notice: None,
            }
        }
        Availability::Gone => (without_option(input), NoticeKind::Removed),
        Availability::Available(tree) => {
            let filtered = rewrite(input, |value| {
                if split_value(value).all(|part| is_known(tree, part)) {
                    return Some(value.to_string());
                }
                let kept: Vec<&str> = split_value(value)
                    .filter(|part| is_known(tree, part))
                    .collect();
                // An appended value starts with the separator.
                let lead = if value.starts_with('/') { "/" } else { "" };
                (!kept.is_empty()).then(|| format!("{lead}{}", kept.join("/")))
            });
            (filtered, NoticeKind::UnknownChoices)
        }
    };
    PreparedInput {
        notice: filtered.changed.then(|| Notice {
            kind,
            name: system_name(availability),
            skipped_comparisons: filtered.skipped_comparisons,
        }),
        input: filtered.input,
    }
}

/// The input for one more try after SimC refused these choices. `None` for every other error, and
/// when there is nothing left to take out, so a second try cannot lead to a third.
pub fn retry_input(error: &str, input: &str) -> Option<(String, usize)> {
    if !error.contains(SIMC_UNKNOWN_TRAIT) {
        return None;
    }
    let filtered = without_option(input);
    filtered
        .changed
        .then_some((filtered.input, filtered.skipped_comparisons))
}

/// Add the names of the used choices and any warning to a finished result.
///
/// `skipped_by_retry` is set when SimC refused the choices and the sim ran again without them.
pub fn annotate_result(
    parsed: &mut Value,
    job_metadata: Option<&Value>,
    notice: Option<Notice>,
    skipped_by_retry: Option<usize>,
) {
    let notice = match skipped_by_retry {
        Some(skipped) => Some(Notice {
            kind: NoticeKind::UnsupportedBySimc,
            name: notice.map_or_else(|| system_name(&super::current()), |notice| notice.name),
            skipped_comparisons: skipped,
        }),
        None => notice,
    };
    // Rows only list choices that were really part of the sim.
    let ran_without = notice
        .as_ref()
        .is_some_and(|notice| notice.kind != NoticeKind::UnknownChoices);
    if !ran_without {
        if let Some(stored) = job_metadata.and_then(|meta| meta.get(super::compare::METADATA_KEY)) {
            super::compare::attach_choices(parsed, stored);
        }
    }
    if let Some(notice) = notice {
        parsed["expansion_trait_warning"] = json!(notice);
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::sample_tree;
    use super::*;

    const ERROR: &str = "SimC error: simc failed (exit Some(80)): Initialization error: Player 'A': Unable to find expansion talent '1'.";

    fn available() -> Availability {
        Availability::Available(sample_tree())
    }

    #[test]
    fn unknown_data_and_valid_choices_leave_the_input_untouched() {
        let input = "mage=\"A\"\r\n  omnium_talents=101:1/201:1 \n\nprofileset.\"Combo 2\"+=omnium_talents=102:1\n";
        for availability in [Availability::Unknown, available()] {
            let prepared = prepare(input, &availability);
            assert_eq!(prepared.input, input);
            assert_eq!(prepared.notice, None);
        }
        let without = "mage=\"A\"\n# omnium_talents=999:1\n";
        assert_eq!(prepare(without, &Availability::Gone).input, without);
        assert_eq!(prepare(without, &Availability::Gone).notice, None);
    }

    #[test]
    fn a_removed_system_is_dropped_from_every_character() {
        let input =
            "mage=\"A\"\nomnium_talents=101:1\nspec=fire\nmage=\"B\"\nomnium_talents+=/102:1\n";
        let prepared = prepare(input, &Availability::Gone);
        assert_eq!(prepared.input, "mage=\"A\"\nspec=fire\nmage=\"B\"\n");
        let notice = prepared.notice.expect("notice");
        assert_eq!(notice.kind, NoticeKind::Removed);
        assert_eq!(notice.name, FALLBACK_NAME);
    }

    #[test]
    fn only_unknown_choices_are_dropped() {
        let prepared = prepare("omnium_talents=101:1/999:1/some_name/501:1", &available());
        assert_eq!(prepared.input, "omnium_talents=101:1/some_name/501:1");
        assert_eq!(prepared.notice.unwrap().kind, NoticeKind::UnknownChoices);
        assert_eq!(
            prepare("omnium_talents+=/102:1/999:1", &available()).input,
            "omnium_talents+=/102:1"
        );

        assert_eq!(
            prepare("a=1\nomnium_talents=999:1", &available()).input,
            "a=1"
        );
    }

    #[test]
    fn a_comparison_that_would_change_is_left_out_completely() {
        let input = concat!(
            "omnium_talents=101:1\n",
            "### Combo 2\nprofileset.\"Combo 2\"+=head=,id=1\nprofileset.\"Combo 2\"+=omnium_talents=101:1/999:1\n",
            "### Combo 3\nprofileset.\"Combo 3\"+=head=,id=1\nprofileset.\"Combo 3\"+=omnium_talents=102:1\n",
        );
        let prepared = prepare(input, &available());
        assert!(!prepared.input.contains("profileset.\"Combo 2\""));
        assert!(prepared.input.contains("profileset.\"Combo 3\"+=head"));
        assert_eq!(prepared.remaining_combos(3), 2);
    }

    #[test]
    fn retry_is_limited_to_this_error_and_to_one_try() {
        let input = "mage=\"A\"\nomnium_talents=101:1\nprofileset.\"Combo 2\"+=omnium_talents=102:1\nprofileset.\"Combo 3\"+=head=,id=1\n";
        assert_eq!(retry_input("simc failed: something else", input), None);

        let (retried, skipped) = retry_input(ERROR, input).expect("retry");
        assert_eq!(retried, "mage=\"A\"\nprofileset.\"Combo 3\"+=head=,id=1\n");
        assert_eq!(skipped, 1);
        assert_eq!(retry_input(ERROR, &retried), None);
    }

    #[test]
    fn results_carry_the_warning_and_hide_choices_that_were_not_simulated() {
        let meta = json!({ "_expansion_traits": {
            "name": "Power", "rows": { "Combo 1": [{ "name": "Fire" }] }
        }});
        let result = || json!({ "results": [{ "profileset_name": "Combo 1" }] });

        let mut normal = result();
        annotate_result(&mut normal, Some(&meta), None, None);
        assert_eq!(normal["results"][0]["expansion_traits"]["name"], "Power");
        assert!(normal.get("expansion_trait_warning").is_none());

        let mut retried = result();
        annotate_result(&mut retried, Some(&meta), None, Some(2));
        assert!(retried["results"][0].get("expansion_traits").is_none());
        assert_eq!(
            retried["expansion_trait_warning"]["kind"],
            "unsupported_by_simc"
        );
        assert_eq!(retried["expansion_trait_warning"]["skipped_comparisons"], 2);

        let mut unused = result();
        annotate_result(&mut unused, None, None, None);
        assert_eq!(unused, result());
    }
}
