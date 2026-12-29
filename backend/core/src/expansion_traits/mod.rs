//! A temporary expansion power system: a small trait tree outside the class talents.
//!
//! The tree comes from the synced game data and SimC takes the choices through one player option.
//! Blizzard removes such systems again, so nothing here may fail a sync or a sim when it is gone.

use once_cell::sync::Lazy;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::path::Path;
use std::sync::{Arc, RwLock};

pub mod compare;
pub mod guard;

/// The feed file with the tree.
const FEED_FILE: &str = "omnium-talents.json";
/// The SimC player option that holds the choices, as written by the SimC addon.
pub const SIMC_OPTION: &str = "omnium_talents";
/// Shown when the feed does not name the system.
pub const FALLBACK_NAME: &str = "Omnium Folio";
/// Files every complete feed lists. Without them the file list is not trusted.
const CORE_FEED_FILES: &[&str] = &["seasons.json", "instances.json"];

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TraitEntry {
    pub id: u64,
    pub name: String,
    pub icon: String,
    pub spell_id: u64,
    pub max_ranks: u64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TraitNode {
    pub id: u64,
    /// True when the player picks one entry of several.
    pub is_choice: bool,
    pub entries: Vec<TraitEntry>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TraitTree {
    pub name: String,
    /// Nodes of a type we understand, top to bottom.
    pub nodes: Vec<TraitNode>,
    /// Every entry id in the feed, including those of nodes we skipped.
    known_ids: HashSet<u64>,
}

impl TraitTree {
    pub fn knows(&self, entry_id: u64) -> bool {
        self.known_ids.contains(&entry_id)
    }

    fn node_of(&self, entry_id: u64) -> Option<&TraitNode> {
        self.nodes
            .iter()
            .find(|node| node.entries.iter().any(|entry| entry.id == entry_id))
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub enum Availability {
    /// No usable data, so nothing can be said about the system.
    #[default]
    Unknown,
    /// The synced data no longer has the system.
    Gone,
    Available(Arc<TraitTree>),
}

static CURRENT: Lazy<RwLock<Availability>> = Lazy::new(|| RwLock::new(Availability::Unknown));

pub fn current() -> Availability {
    CURRENT
        .read()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone()
}

pub fn load(data_dir: &Path) {
    let next = read_availability(data_dir);
    *CURRENT
        .write()
        .unwrap_or_else(|poisoned| poisoned.into_inner()) = next;
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()
}

/// Whether the last complete sync still lists this file. `None` when that cannot be told.
///
/// A sync writes `metadata.json` last and only when every file arrived, so a failed or partial sync
/// keeps the previous answer. Files that left the feed stay on disk, so their presence means nothing.
pub fn feed_lists_file(data_dir: &Path, file_name: &str) -> Option<bool> {
    let metadata = read_json(&data_dir.join("metadata.json"))?;
    let files: HashSet<&str> = metadata
        .get("files")?
        .as_array()?
        .iter()
        .filter_map(Value::as_str)
        .collect();
    CORE_FEED_FILES
        .iter()
        .all(|core| files.contains(core))
        .then(|| files.contains(file_name))
}

fn read_availability(data_dir: &Path) -> Availability {
    match feed_lists_file(data_dir, FEED_FILE) {
        None => Availability::Unknown,
        Some(false) => Availability::Gone,
        Some(true) => read_json(&data_dir.join(FEED_FILE))
            .map(|raw| parse_tree(&raw))
            .unwrap_or_default(),
    }
}

fn text(value: &Value, key: &str) -> String {
    value
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim()
        .to_string()
}

fn parse_entry(raw: &Value) -> Option<TraitEntry> {
    let id = raw.get("id").and_then(Value::as_u64).filter(|id| *id > 0)?;
    let name = Some(text(raw, "name"))
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| format!("Choice {id}"));
    Some(TraitEntry {
        id,
        name,
        icon: text(raw, "icon"),
        spell_id: raw.get("spellId").and_then(Value::as_u64).unwrap_or(0),
        max_ranks: raw
            .get("maxRanks")
            .and_then(Value::as_u64)
            .unwrap_or(1)
            .max(1),
    })
}

fn parse_tree(raw: &Value) -> Availability {
    let Some(raw_nodes) = raw.get("nodes").and_then(Value::as_array) else {
        return Availability::Unknown;
    };
    if raw_nodes.is_empty() {
        return Availability::Gone;
    }

    let mut known_ids = HashSet::new();
    let mut placed = Vec::new();
    for raw_node in raw_nodes {
        let entries: Vec<TraitEntry> = raw_node
            .get("entries")
            .and_then(Value::as_array)
            .map(|entries| entries.iter().filter_map(parse_entry).collect())
            .unwrap_or_default();
        known_ids.extend(entries.iter().map(|entry| entry.id));

        let is_choice = match raw_node.get("type").and_then(Value::as_str) {
            Some("choice") => true,
            Some("single") => false,
            _ => continue,
        };
        let Some(id) = raw_node.get("id").and_then(Value::as_u64) else {
            continue;
        };
        if entries.is_empty() {
            continue;
        }
        let position = |key: &str| raw_node.get(key).and_then(Value::as_i64).unwrap_or(0);
        placed.push((
            (position("posY"), position("posX"), id),
            TraitNode {
                id,
                is_choice,
                entries,
            },
        ));
    }
    if known_ids.is_empty() {
        return Availability::Unknown;
    }
    placed.sort_by_key(|(position, _)| *position);

    Availability::Available(Arc::new(TraitTree {
        name: Some(text(raw, "name"))
            .filter(|name| !name.is_empty())
            .unwrap_or_else(|| FALLBACK_NAME.to_string()),
        nodes: placed.into_iter().map(|(_, node)| node).collect(),
        known_ids,
    }))
}

/// One `entry:rank` pair of the SimC option.
#[derive(Debug, Clone, PartialEq)]
struct OwnedTrait {
    entry_id: u64,
    rank: u64,
}

/// The active choices in an export that the tree knows. `None` when the export has no such line.
fn equipped_traits(tree: &TraitTree, simc_input: &str) -> Option<Vec<OwnedTrait>> {
    // SimC keeps the last value when an option is repeated.
    let (line, value) = simc_input
        .lines()
        .rev()
        .find_map(|line| Some((line, guard::option_value(line.trim())?)))?;
    // Names and lines in pieces cannot be read completely. A comparison would lose the rest.
    let has_name = |part: &str| {
        let id = part.split(':').next().unwrap_or_default().trim();
        id.parse::<u64>().is_err()
    };
    if line.contains("+=") || guard::split_value(value).any(has_name) {
        return None;
    }
    Some(
        guard::split_value(value)
            .filter_map(|part| {
                let (id, rank) = part.split_once(':').unwrap_or((part, "1"));
                Some(OwnedTrait {
                    entry_id: id.trim().parse().ok().filter(|id| tree.knows(*id))?,
                    rank: rank.trim().parse().unwrap_or(1).max(1),
                })
            })
            .collect(),
    )
}

/// What the player can compare, for the Top Gear setup.
pub fn describe_choices(availability: &Availability, simc_input: &str) -> Value {
    let Availability::Available(tree) = availability else {
        return json!({ "available": false });
    };
    let equipped = equipped_traits(tree, simc_input);
    let owned: HashSet<u64> = equipped
        .iter()
        .flatten()
        .map(|owned| owned.entry_id)
        .collect();
    let nodes: Vec<Value> = tree
        .nodes
        .iter()
        .filter(|node| node.is_choice && node.entries.len() > 1)
        .map(|node| {
            let equipped_entry = node.entries.iter().find(|entry| owned.contains(&entry.id));
            json!({
                "id": node.id,
                "equipped_entry_id": equipped_entry.map(|entry| entry.id),
                "entries": node.entries,
            })
        })
        .collect();
    if nodes.is_empty() {
        return json!({ "available": false });
    }
    json!({
        "available": true,
        "name": tree.name,
        "in_export": equipped.is_some_and(|equipped| !equipped.is_empty()),
        "nodes": nodes,
    })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub(crate) fn sample_feed() -> Value {
        json!({
            "systemId": 1,
            "nodes": [
                { "id": 30, "type": "choice", "posY": 300, "entries": [
                    { "id": 301, "name": "Haste", "spellId": 9301, "icon": "haste", "maxRanks": 1 },
                    { "id": 302, "name": "Crit", "spellId": 9302, "icon": "crit", "maxRanks": 1 },
                    { "id": 303, "name": "Mastery", "spellId": 9303, "icon": "mastery", "maxRanks": 1 }
                ]},
                { "id": 10, "type": "choice", "posY": 100, "entries": [
                    { "id": 101, "name": "Fire", "spellId": 9101, "icon": "fire", "maxRanks": 1 },
                    { "id": 102, "name": "Orbs", "spellId": 9102, "icon": "orbs", "maxRanks": 1 }
                ]},
                { "id": 20, "type": "single", "posY": 200, "entries": [
                    { "id": 201, "name": "Lingering", "spellId": 9201, "icon": "linger" }
                ]},
                { "id": 40, "type": "choice", "posY": 400, "entries": [
                    { "id": 401, "name": "Overload" }, { "id": 402, "name": "Echoes" }
                ]},
                { "id": 50, "type": "brand-new-type", "posY": 500, "entries": [
                    { "id": 501, "name": "Mystery" }
                ]}
            ]
        })
    }

    pub(crate) fn sample_tree() -> Arc<TraitTree> {
        match parse_tree(&sample_feed()) {
            Availability::Available(tree) => tree,
            other => panic!("expected a tree, got {other:?}"),
        }
    }

    fn write_feed(dir: &Path, files: &[&str], tree: Option<&str>) {
        std::fs::write(
            dir.join("metadata.json"),
            json!({ "files": files }).to_string(),
        )
        .expect("metadata");
        if let Some(tree) = tree {
            std::fs::write(dir.join(FEED_FILE), tree).expect("tree");
        }
    }

    const CORE: &[&str] = &["seasons.json", "instances.json"];
    const WITH_TREE: &[&str] = &["seasons.json", "instances.json", FEED_FILE];

    #[test]
    fn availability_follows_the_synced_file_list_and_not_leftover_files() {
        let dir = tempfile::tempdir().expect("data dir");
        let tree = sample_feed().to_string();

        std::fs::write(dir.path().join(FEED_FILE), &tree).expect("tree");
        assert_eq!(read_availability(dir.path()), Availability::Unknown);

        write_feed(dir.path(), WITH_TREE, Some(&tree));
        assert!(matches!(
            read_availability(dir.path()),
            Availability::Available(_)
        ));

        write_feed(dir.path(), CORE, None);
        assert!(dir.path().join(FEED_FILE).exists());
        assert_eq!(read_availability(dir.path()), Availability::Gone);
    }

    #[test]
    fn unusable_file_lists_and_trees_never_count_as_removed() {
        let dir = tempfile::tempdir().expect("data dir");
        for metadata in [
            "<html>",
            "{}",
            r#"{"files":[]}"#,
            r#"{"files":["items.json"]}"#,
        ] {
            std::fs::write(dir.path().join("metadata.json"), metadata).expect("metadata");
            assert_eq!(read_availability(dir.path()), Availability::Unknown);
        }

        write_feed(dir.path(), WITH_TREE, None);
        assert_eq!(read_availability(dir.path()), Availability::Unknown);
        for tree in ["404", "{}", r#"{"nodes":[{"id":1}]}"#, r#"{"nodes":"x"}"#] {
            write_feed(dir.path(), WITH_TREE, Some(tree));
            assert_eq!(read_availability(dir.path()), Availability::Unknown);
        }
    }

    #[test]
    fn a_published_tree_without_nodes_counts_as_removed() {
        let dir = tempfile::tempdir().expect("data dir");
        write_feed(dir.path(), WITH_TREE, Some(r#"{"nodes":[]}"#));
        assert_eq!(read_availability(dir.path()), Availability::Gone);
    }

    #[test]
    fn tree_skips_unknown_node_types_but_keeps_their_ids_valid() {
        let tree = sample_tree();
        let ids: Vec<u64> = tree.nodes.iter().map(|node| node.id).collect();
        assert_eq!(ids, vec![10, 20, 30, 40]);
        assert!(tree.knows(501));
        assert_eq!(tree.name, FALLBACK_NAME);

        let mut named = sample_feed();
        named["name"] = json!("Next Power");
        let Availability::Available(tree) = parse_tree(&named) else {
            panic!("tree expected");
        };
        assert_eq!(tree.name, "Next Power");
    }

    #[test]
    fn choices_mark_what_is_equipped_and_what_is_locked() {
        let available = Availability::Available(sample_tree());
        let info = describe_choices(&available, "omnium_talents=101:1/201:1/302:1");
        assert_eq!(info["in_export"], json!(true));
        assert_eq!(info["nodes"][0]["equipped_entry_id"], json!(101));
        assert_eq!(info["nodes"][1]["equipped_entry_id"], json!(302));
        assert_eq!(info["nodes"][2]["equipped_entry_id"], Value::Null);

        // A comparison would lose what cannot be read.
        for partly_read in [
            "omnium_talents=101:1/fire_rune:1",
            "omnium_talents=101:1\nomnium_talents+=/201:1",
        ] {
            let info = describe_choices(&available, partly_read);
            assert_eq!(info["in_export"], json!(false), "{partly_read}");
        }

        let no_line = describe_choices(&available, "# omnium_talents=101:1\nspec=fury");
        assert_eq!(no_line["in_export"], json!(false));

        for hidden in [Availability::Unknown, Availability::Gone] {
            assert_eq!(
                describe_choices(&hidden, "omnium_talents=101:1"),
                json!({ "available": false })
            );
        }
    }
}
