//! Keeps sims running when the game data, SimC and the player's export disagree about the system.
//!
//! Only the text handed to SimC changes. The stored export and job input stay as they are.

use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeSet;

use super::{Availability, TraitTree, FALLBACK_NAME, SIMC_OPTION};

static PROFILESET_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#"^profileset\.(?:"([^"]+)"|([^+=\s]+))\s*\+?=\s*(.*)$"#).unwrap());

const SIMC_UNKNOWN_TRAIT: &str = "Unable to find expansion talent";

/// What SimC did with the choices of a run that has to be repeated.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Problem {
    /// SimC stopped because it does not know a choice, named by its id when it says so.
    Refused(Option<u64>),
    /// SimC no longer has the option and went on without it.
    Ignored,
    /// SimC died without an error. An unknown choice in a comparison can do that.
    Crashed,
}

/// How a sim was run again after SimC could not use all choices.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Retried {
    /// Compared setups that had to be left out.
    pub skipped: usize,
    /// No choice is left at all, not even the equipped ones.
    pub without_all: bool,
}

/// Whether SimC says in this log line that it does not have the option.
pub fn is_ignored(line: &str) -> bool {
    crate::simc_runner::ignored_option(line) == Some(SIMC_OPTION)
}

/// What went wrong with the choices, or `None` for every other result.
pub fn problem_of(error: Option<&str>, option_ignored: bool) -> Option<Problem> {
    let Some(error) = error else {
        return option_ignored.then_some(Problem::Ignored);
    };
    if let Some((_, rest)) = error.split_once(SIMC_UNKNOWN_TRAIT) {
        let id = rest
            .trim_start_matches([' ', '\''])
            .split(|c: char| !c.is_ascii_digit())
            .next()
            .and_then(|id| id.parse().ok());
        return Some(Problem::Refused(id));
    }
    // A crash has no exit code on Linux and macOS and a negative one on Windows.
    let crashed = ["simc failed (exit None)", "simc failed (exit Some(-"]
        .iter()
        .any(|text| error.contains(text));
    crashed.then_some(Problem::Crashed)
}

/// Why a sim ran without some of the player's choices.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum NoticeKind {
    /// The system is no longer in the game data.
    Removed,
    /// Some choices are not in the game data.
    UnknownChoices,
    /// The installed SimC build does not know the choices, so none were used.
    UnsupportedBySimc,
    /// The installed SimC build does not know some choices. The equipped ones were used.
    UnsupportedChoices,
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

/// The value with only the parts `keep` accepts, or `None` when nothing is left.
fn keep_parts(value: &str, keep: impl Fn(&str) -> bool) -> Option<String> {
    let kept: Vec<&str> = split_value(value).filter(|part| keep(part)).collect();
    // An appended value starts with the separator.
    let lead = if value.starts_with('/') { "/" } else { "" };
    (!kept.is_empty()).then(|| format!("{lead}{}", kept.join("/")))
}

fn has_choice(value: &str, id: u64) -> bool {
    split_value(value).any(|part| part.split(':').next().map(str::trim) == Some(&id.to_string()))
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
                keep_parts(value, |part| is_known(tree, part))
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

/// The input for another try after SimC could not use the choices. `None` when another try cannot
/// help.
///
/// The first try only leaves out comparisons with the choice SimC named. Everything else is taken out
/// together, because comparisons against a changed equipped setup would show wrong gains. Each try has
/// fewer choices than the one before, and none are left after the second.
pub fn retry_input(
    problem: &Problem,
    input: &str,
    earlier: Option<Retried>,
) -> Option<(String, Retried)> {
    let skipped_before = earlier.map_or(0, |earlier| earlier.skipped);
    if let (Problem::Refused(Some(id)), None) = (problem, earlier) {
        let is_equipped = input
            .lines()
            .filter_map(|line| option_value(line.trim()))
            .any(|value| has_choice(value, *id));
        if !is_equipped {
            let filtered = rewrite(input, |value| {
                if has_choice(value, *id) {
                    keep_parts(value, |part| !has_choice(part, *id))
                } else {
                    Some(value.to_string())
                }
            });
            if filtered.changed {
                let retried = Retried {
                    skipped: filtered.skipped_comparisons,
                    without_all: false,
                };
                return Some((filtered.input, retried));
            }
        }
    }
    let filtered = without_option(input);
    if *problem == Problem::Crashed && filtered.skipped_comparisons == 0 {
        return None;
    }
    let retried = Retried {
        skipped: skipped_before + filtered.skipped_comparisons,
        without_all: true,
    };
    filtered.changed.then_some((filtered.input, retried))
}

/// Add the names of the used choices and any warning to a finished result.
///
/// `retried` is set when SimC could not use all choices and the sim ran again.
pub fn annotate_result(
    parsed: &mut Value,
    job_metadata: Option<&Value>,
    notice: Option<Notice>,
    retried: Option<Retried>,
) {
    let notice = match retried {
        Some(retried) => Some(Notice {
            kind: if retried.without_all {
                NoticeKind::UnsupportedBySimc
            } else {
                NoticeKind::UnsupportedChoices
            },
            skipped_comparisons: retried.skipped
                + notice
                    .as_ref()
                    .map_or(0, |notice| notice.skipped_comparisons),
            name: notice.map_or_else(|| system_name(&super::current()), |notice| notice.name),
        }),
        None => notice,
    };
    // Rows only list choices that were really part of the sim.
    let ran_without = notice.as_ref().is_some_and(|notice| {
        matches!(
            notice.kind,
            NoticeKind::Removed | NoticeKind::UnsupportedBySimc
        )
    });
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
    fn problems_are_told_apart() {
        assert_eq!(
            problem_of(Some(ERROR), false),
            Some(Problem::Refused(Some(1)))
        );
        assert_eq!(problem_of(None, true), Some(Problem::Ignored));
        assert_eq!(problem_of(None, false), None);
        for crash in [
            "simc failed (exit None): x",
            "simc failed (exit Some(-1073741819)): x",
        ] {
            assert_eq!(problem_of(Some(crash), false), Some(Problem::Crashed));
        }
        assert_eq!(
            problem_of(Some("simc failed (exit Some(1)): x"), true),
            None
        );

        let warning =
            "Trivial: Warning: Unknown option 'omnium_talents' with value '1:1', ignoring";
        assert!(is_ignored(warning));
        assert!(!is_ignored(&warning.replace("omnium_talents", "head")));
    }

    const COMPARED: &str = "mage=\"A\"\nomnium_talents=101:1\nprofileset.\"Combo 2\"+=omnium_talents=102:1\nprofileset.\"Combo 3\"+=omnium_talents=103:1\nprofileset.\"Combo 4\"+=head=,id=1\n";

    #[test]
    fn a_refused_comparison_leaves_the_others_alone_and_a_second_refusal_drops_all() {
        let refused = |id| Problem::Refused(Some(id));
        let (input, first) = retry_input(&refused(102), COMPARED, None).expect("first retry");
        assert_eq!(
            input,
            "mage=\"A\"\nomnium_talents=101:1\nprofileset.\"Combo 3\"+=omnium_talents=103:1\nprofileset.\"Combo 4\"+=head=,id=1\n"
        );
        assert_eq!((first.skipped, first.without_all), (1, false));

        let (input, second) = retry_input(&refused(103), &input, Some(first)).expect("second");
        assert_eq!(input, "mage=\"A\"\nprofileset.\"Combo 4\"+=head=,id=1\n");
        assert_eq!((second.skipped, second.without_all), (2, true));
        assert_eq!(retry_input(&refused(103), &input, Some(second)), None);
    }

    #[test]
    fn a_problem_with_the_equipped_choices_drops_all() {
        for problem in [
            Problem::Refused(Some(101)),
            Problem::Refused(None),
            Problem::Ignored,
            Problem::Crashed,
        ] {
            let (input, retried) = retry_input(&problem, COMPARED, None).expect("retry");
            assert_eq!(input, "mage=\"A\"\nprofileset.\"Combo 4\"+=head=,id=1\n");
            assert_eq!((retried.skipped, retried.without_all), (2, true));
        }
        // Without comparisons, a crash has another reason.
        let plain = "mage=\"A\"\nomnium_talents=101:1\n";
        assert_eq!(retry_input(&Problem::Crashed, plain, None), None);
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
        let without_all = Retried {
            skipped: 2,
            without_all: true,
        };
        annotate_result(&mut retried, Some(&meta), None, Some(without_all));
        assert!(retried["results"][0].get("expansion_traits").is_none());
        assert_eq!(
            retried["expansion_trait_warning"]["kind"],
            "unsupported_by_simc"
        );
        assert_eq!(retried["expansion_trait_warning"]["skipped_comparisons"], 2);

        let mut partly = result();
        let earlier = Notice {
            kind: NoticeKind::UnknownChoices,
            name: "Power".to_string(),
            skipped_comparisons: 1,
        };
        let some_left_out = Retried {
            skipped: 2,
            without_all: false,
        };
        annotate_result(&mut partly, Some(&meta), Some(earlier), Some(some_left_out));
        assert_eq!(partly["results"][0]["expansion_traits"]["name"], "Power");
        assert_eq!(
            partly["expansion_trait_warning"],
            json!({ "kind": "unsupported_choices", "name": "Power", "skipped_comparisons": 3 })
        );

        let mut unused = result();
        annotate_result(&mut unused, None, None, None);
        assert_eq!(unused, result());
    }
}
