//! Finds which lines of a SimC input declare a player.

use crate::types::class_data::CLASSES;
use std::collections::HashSet;

/// Class names SimC has always accepted. The synced class list is used as well, so a new class
/// works without a change here; these only matter while that list is not loaded.
const KNOWN_CLASS_KEYS: &[&str] = &[
    "death_knight",
    "deathknight",
    "demon_hunter",
    "demonhunter",
    "druid",
    "evoker",
    "hunter",
    "mage",
    "monk",
    "paladin",
    "priest",
    "rogue",
    "shaman",
    "warlock",
    "warrior",
];

/// Other SimC options that add a player.
const IMPORT_KEYS: &[&str] = &["armory", "guild", "copy", "local_json"];

/// Splits `key=value`. Comments and profileset lines are not player options and give `None`.
pub(super) fn option_line(line: &str) -> Option<(String, &str)> {
    let line = line
        .trim()
        .trim_start_matches(['\u{feff}', '\u{200b}', '\u{200e}', '\u{200f}']);
    if line.starts_with('#') || line.starts_with("profileset.") {
        return None;
    }
    let (key, value) = line.split_once('=')?;
    Some((key.trim().to_lowercase(), value.trim()))
}

/// The keys that start a new player, such as `evoker` in `evoker="Name"`.
pub(super) fn player_keys() -> HashSet<String> {
    let mut keys: HashSet<String> = KNOWN_CLASS_KEYS
        .iter()
        .chain(IMPORT_KEYS)
        .map(|key| key.to_string())
        .collect();
    for class in CLASSES.read().unwrap().iter() {
        keys.insert(class.name.to_lowercase());
        keys.extend(class.aliases.iter().map(|alias| alias.to_lowercase()));
    }
    keys
}
