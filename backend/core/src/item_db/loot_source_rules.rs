//! Reward ranks per loot source.
//!
//! The synced data lists what each source drops, but not at which upgrade rank.
//! This table is the only place for those rules. It is keyed by source kind and
//! track name, so item levels always come from the data, and a track that a
//! season does not have is skipped. Check it when a season starts
//! (see `docs/wow-season-manual-updates.md`).

use serde_json::{json, Map, Value};

struct SourceRule {
    key: &'static str,
    label: &'static str,
    track: &'static str,
    /// Rank the item drops at. `TOP_RANK` means the highest rank of the track.
    level: u64,
    /// Dungeon loot cannot drop at this rank.
    raid_only: bool,
}

const TOP_RANK: u64 = u64::MAX;

pub(super) const WORLD_BOSSES: &str = "world_bosses";

const fn rule(
    key: &'static str,
    label: &'static str,
    track: &'static str,
    level: u64,
) -> SourceRule {
    SourceRule {
        key,
        label,
        track,
        level,
        raid_only: false,
    }
}

/// PvP and crafted gear are absent on purpose: their item levels are in the data.
const SOURCE_RULES: &[(&str, &[SourceRule])] = &[
    (
        "delves",
        &[
            rule("adventurer", "Tier 1-4", "Adventurer", 1),
            rule("veteran", "Tier 5-6", "Veteran", 1),
            rule("champion", "Tier 8+", "Champion", 2),
            rule("hero", "Bounty map", "Hero", 1),
        ],
    ),
    (
        "prey",
        &[
            rule("adventurer", "Normal", "Adventurer", 1),
            rule("veteran", "Hard", "Veteran", 1),
            rule("champion", "Nightmare", "Champion", 1),
        ],
    ),
    (
        WORLD_BOSSES,
        &[rule("champion", "World boss", "Champion", 1)],
    ),
    // Bonus rolls pay out at the Great Vault rank of the content they are used in.
    (
        "bonus_roll",
        &[
            SourceRule {
                raid_only: true,
                ..rule("lfr", "Raid Finder", "Champion", 1)
            },
            rule("normal", "Normal or +2 key", "Hero", 1),
            rule("heroic", "Heroic or +10 key", "Myth", 1),
            SourceRule {
                raid_only: true,
                ..rule("mythic", "Mythic raid", "Myth", TOP_RANK)
            },
        ],
    ),
];

/// First rule of a source, as `(track, rank)`.
pub(super) fn default_rank(source: &str) -> Option<(&'static str, u64)> {
    SOURCE_RULES
        .iter()
        .find(|(kind, _)| *kind == source)
        .and_then(|(_, rules)| rules.first())
        .map(|rule| (rule.track, rule.level))
}

/// The choices each source offers, limited to the tracks the season has.
/// `max_level` returns the top rank of a track, or 0 when it does not exist.
pub(super) fn source_tracks(tracks: &[String], max_level: impl Fn(&str) -> u64) -> Value {
    let mut sources = Map::new();
    for (kind, rules) in SOURCE_RULES {
        let choices: Vec<Value> = rules
            .iter()
            .enumerate()
            .filter_map(|(index, rule)| {
                let track = tracks
                    .iter()
                    .find(|name| name.eq_ignore_ascii_case(rule.track))?;
                let max = max_level(track);
                (max > 0).then(|| {
                    json!({
                        "key": rule.key,
                        "label": rule.label,
                        "track": track,
                        "level": rule.level.clamp(1, max),
                        "sortOrder": index + 1,
                        "raidOnly": rule.raid_only,
                    })
                })
            })
            .collect();
        if !choices.is_empty() {
            sources.insert((*kind).to_string(), Value::Array(choices));
        }
    }
    Value::Object(sources)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn choices_skip_tracks_the_season_does_not_have() {
        let tracks = vec!["Adventurer".to_string(), "hero".to_string()];
        let out = source_tracks(&tracks, |_| 6);
        let keys = |kind: &str| -> Vec<&str> {
            out[kind]
                .as_array()
                .map(|rows| rows.iter().filter_map(|row| row["key"].as_str()).collect())
                .unwrap_or_default()
        };
        assert_eq!(keys("delves"), ["adventurer", "hero"]);
        assert_eq!(keys("prey"), ["adventurer"]);
        assert_eq!(keys("bonus_roll"), ["normal"]);
        assert!(out.get(WORLD_BOSSES).is_none());
        assert_eq!(out["delves"][1]["track"], "hero");
        assert_eq!(source_tracks(&[], |_| 6), json!({}));
        assert_eq!(source_tracks(&tracks, |_| 0), json!({}));
    }

    #[test]
    fn ranks_follow_the_length_of_the_track() {
        let tracks = vec!["Champion".to_string(), "Myth".to_string()];
        let out = source_tracks(&tracks, |name| if name == "Myth" { 8 } else { 1 });
        assert_eq!(out["bonus_roll"][2]["level"], 8);
        assert_eq!(out["bonus_roll"][2]["raidOnly"], true);
        assert_eq!(out["delves"][0]["level"], 1);
        assert_eq!(default_rank(WORLD_BOSSES), Some(("Champion", 1)));
    }
}
