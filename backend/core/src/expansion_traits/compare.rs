//! Compares the choices of the trait tree in Top Gear.

use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};

use super::{equipped_traits, Availability, OwnedTrait, TraitEntry, TraitNode, SIMC_OPTION};
use crate::error::{AppError, Result};
use crate::profileset_generator::parser::parse_base_profile;
use crate::profileset_generator::{combinator, writer};
use crate::types::ResolvedItem;

/// Where a job keeps the names of the choices, so old results outlive the game data.
pub const METADATA_KEY: &str = "_expansion_traits";
/// The profileset name results use for the equipped setup.
const BASELINE_ROW: &str = "Combo 1";

/// An unlocked choice node with the equipped entry first, then the ticked ones.
struct NodeOptions<'a> {
    node: &'a TraitNode,
    options: Vec<&'a TraitEntry>,
}

struct Setup<'a> {
    /// Same order as the plan's nodes.
    picks: Vec<&'a TraitEntry>,
}

/// Which setups to compare with the equipped one.
pub struct ComparePlan<'a> {
    name: &'a str,
    equipped: Vec<OwnedTrait>,
    nodes: Vec<NodeOptions<'a>>,
}

/// `None` when nothing valid is ticked. The generated input must then stay exactly as it was.
///
/// Only nodes in the export are used: a missing node is one the character has not unlocked yet.
pub fn plan<'a>(
    availability: &'a Availability,
    simc_input: &str,
    ticked: &[u64],
) -> Option<ComparePlan<'a>> {
    let Availability::Available(tree) = availability else {
        return None;
    };
    if ticked.is_empty() {
        return None;
    }
    let mut seen_nodes = HashSet::new();
    let equipped: Vec<OwnedTrait> = equipped_traits(tree, simc_input)?
        .into_iter()
        .filter(|owned| {
            tree.node_of(owned.entry_id)
                .is_none_or(|node| seen_nodes.insert(node.id))
        })
        .collect();
    let ticked: HashSet<u64> = ticked.iter().copied().collect();
    let nodes: Vec<NodeOptions> = tree
        .nodes
        .iter()
        .filter(|node| node.is_choice)
        .filter_map(|node| {
            let worn = node
                .entries
                .iter()
                .find(|entry| equipped.iter().any(|owned| owned.entry_id == entry.id))?;
            let others = node
                .entries
                .iter()
                .filter(|entry| entry.id != worn.id && ticked.contains(&entry.id));
            Some(NodeOptions {
                node,
                options: std::iter::once(worn).chain(others).collect(),
            })
        })
        .collect();

    nodes
        .iter()
        .any(|node| node.options.len() > 1)
        .then_some(ComparePlan {
            name: &tree.name,
            equipped,
            nodes,
        })
}

impl ComparePlan<'_> {
    pub fn name(&self) -> &str {
        self.name
    }

    /// How many setups there are, the equipped one included.
    pub fn setup_count(&self) -> usize {
        self.nodes
            .iter()
            .fold(1, |count, node| count.saturating_mul(node.options.len()))
    }

    /// Every setup, the equipped one first.
    fn setups(&self) -> Vec<Setup<'_>> {
        let mut setups = vec![Vec::new()];
        for node in &self.nodes {
            setups = setups
                .iter()
                .flat_map(|picks: &Vec<&TraitEntry>| {
                    node.options.iter().map(move |entry| {
                        let mut next = picks.clone();
                        next.push(*entry);
                        next
                    })
                })
                .collect();
        }
        setups.into_iter().map(|picks| Setup { picks }).collect()
    }

    /// The SimC value: the player's own line with the picked entry in place of the equipped one.
    fn simc_value(&self, setup: &Setup) -> String {
        self.equipped
            .iter()
            .map(|owned| {
                let pick = self
                    .nodes
                    .iter()
                    .zip(&setup.picks)
                    .find(|(node, _)| node.options[0].id == owned.entry_id)
                    .map(|(_, pick)| pick);
                match pick {
                    Some(pick) if pick.id != owned.entry_id => {
                        format!("{}:{}", pick.id, owned.rank.min(pick.max_ranks))
                    }
                    _ => format!("{}:{}", owned.entry_id, owned.rank),
                }
            })
            .collect::<Vec<_>>()
            .join("/")
    }

    fn describe(&self, setup: &Setup) -> Value {
        self.nodes
            .iter()
            .zip(&setup.picks)
            .map(|(node, pick)| {
                json!({
                    "node_id": node.node.id,
                    "entry_id": pick.id,
                    "name": pick.name,
                    "icon": pick.icon,
                    "spell_id": pick.spell_id,
                    "changed": pick.id != node.options[0].id,
                })
            })
            .collect()
    }
}

/// The Top Gear input before the trait setups are added.
pub struct GearCombos {
    pub input: String,
    pub count: usize,
    pub metadata: HashMap<String, Vec<Value>>,
}

/// Inputs needed to write the equipped setup when no gear or talents are compared.
pub struct BaseSetup<'a> {
    pub base_profile: &'a str,
    pub items_by_slot: &'a HashMap<String, Vec<ResolvedItem>>,
    pub selected_items: &'a HashMap<String, Vec<String>>,
    pub talent_builds: &'a [(String, String)],
}

fn write_base(setup: &BaseSetup) -> GearCombos {
    let (base_lines, equipped_gear, talents, spec) = parse_base_profile(setup.base_profile);
    let slots = combinator::build_slot_candidates(
        setup.base_profile,
        setup.items_by_slot,
        setup.selected_items,
    );
    let talents = match setup.talent_builds {
        [] => vec![(String::new(), talents)],
        builds => builds.to_vec(),
    };
    let mut lines = Vec::new();
    let mut metadata = HashMap::new();
    writer::write_base_actor(
        &mut lines,
        &mut metadata,
        &base_lines,
        &equipped_gear,
        &talents,
        &spec,
        &slots,
    );
    GearCombos {
        input: lines.join("\n"),
        count: 1,
        metadata,
    }
}

fn combo_number(name: &str) -> Option<usize> {
    name.strip_prefix("Combo ")?.parse().ok()
}

/// The generated comparisons in order, as name and settings.
fn existing_combos(input: &str) -> Vec<(String, Vec<String>)> {
    let mut combos: Vec<(String, Vec<String>)> = Vec::new();
    for line in input.lines() {
        let Some((name, setting)) = line
            .strip_prefix("profileset.\"")
            .and_then(|rest| rest.split_once("\"+="))
        else {
            continue;
        };
        match combos.last_mut() {
            Some((last, settings)) if last == name => settings.push(setting.to_string()),
            _ => combos.push((name.to_string(), vec![setting.to_string()])),
        }
    }
    combos
}

fn baseline_items(metadata: &HashMap<String, Vec<Value>>) -> Vec<Value> {
    let mut items = metadata
        .iter()
        .find(|(name, _)| name.starts_with("Currently Equipped"))
        .map(|(_, items)| items.clone())
        .unwrap_or_default();
    // An empty list would make the row look like the equipped setup.
    if items.is_empty() {
        items.push(json!({ "item_id": 0 }));
    }
    for item in &mut items {
        item["is_kept"] = json!(true);
    }
    items
}

/// Repeat every combination for every ticked setup. Returns the names to store with the job.
///
/// `limit` is only enforced when the input is written, like the gear generator does.
pub fn expand(
    plan: &ComparePlan,
    combos: GearCombos,
    base: &BaseSetup,
    limit: usize,
    include_input: bool,
) -> Result<(GearCombos, Value)> {
    let total = combos.count.max(1).saturating_mul(plan.setup_count());
    if !include_input {
        return Ok((
            GearCombos {
                input: String::new(),
                count: total,
                metadata: HashMap::new(),
            },
            Value::Null,
        ));
    }
    if total > limit {
        return Err(AppError::SimcError(format!(
            "Too many combinations ({total}). Maximum is {limit}. Please deselect some items."
        )));
    }

    let mut combos = if combos.count == 0 {
        write_base(base)
    } else {
        combos
    };
    let existing = existing_combos(&combos.input);
    // With consumables the generator already writes the equipped gear as comparisons of their own.
    let with_plain_base = existing.len() < combos.count;
    let mut next_number = existing
        .iter()
        .filter_map(|(name, _)| combo_number(name))
        .max()
        .unwrap_or(1)
        + 1;

    let setups = plan.setups();
    let mut rows = Map::new();
    let equipped = plan.describe(&setups[0]);
    rows.insert(BASELINE_ROW.to_string(), equipped.clone());
    for (name, _) in &existing {
        rows.insert(name.clone(), equipped.clone());
    }

    // The settings and items of every combination to repeat, the plain equipped gear first.
    let mut repeated: Vec<(Vec<String>, Vec<Value>)> = Vec::new();
    if with_plain_base {
        repeated.push((Vec::new(), baseline_items(&combos.metadata)));
    }
    for (name, settings) in existing {
        let items = combos.metadata.get(&name).cloned().unwrap_or_default();
        repeated.push((settings, items));
    }

    let mut added = Vec::new();
    for setup in &setups[1..] {
        let value = plan.simc_value(setup);
        let choices = plan.describe(setup);
        for (settings, items) in &repeated {
            let name = format!("Combo {next_number}");
            next_number += 1;
            added.push(format!("### {name}"));
            for setting in settings {
                added.push(format!("profileset.\"{name}\"+={setting}"));
            }
            added.push(format!("profileset.\"{name}\"+={SIMC_OPTION}={value}"));
            added.push(String::new());
            combos.metadata.insert(name.clone(), items.clone());
            rows.insert(name, choices.clone());
        }
    }
    combos.input = format!("{}\n\n{}", combos.input.trim_end(), added.join("\n"));
    combos.count = total;
    Ok((combos, json!({ "name": plan.name, "rows": rows })))
}

/// Put the stored choices on the result rows. Anything malformed is skipped.
pub(super) fn attach_choices(parsed: &mut Value, stored: &Value) {
    let Some(rows) = stored.get("rows").and_then(Value::as_object) else {
        return;
    };
    let Some(results) = parsed.get_mut("results").and_then(Value::as_array_mut) else {
        return;
    };
    for result in results {
        let choices = result
            .get("profileset_name")
            .and_then(Value::as_str)
            .and_then(|name| rows.get(name))
            .filter(|choices| choices.is_array())
            .cloned();
        if let (Some(choices), Some(row)) = (choices, result.as_object_mut()) {
            row.insert(
                "expansion_traits".to_string(),
                json!({ "name": stored.get("name"), "choices": choices }),
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::sample_tree;
    use super::*;

    const EXPORT: &str =
        "mage=\"A\"\nspec=fire\ntalents=ABC\nomnium_talents=101:1/201:1/302:1\nhead=,id=1";

    fn available() -> Availability {
        Availability::Available(sample_tree())
    }

    fn item(uid: &str, equipped: bool) -> ResolvedItem {
        serde_json::from_value(json!({
            "uid": uid, "slot": "head", "item_id": if equipped { 1 } else { 2 },
            "simc_string": if equipped { ",id=1" } else { ",id=2" },
            "origin": if equipped { "equipped" } else { "bags" },
            "bonus_ids": [], "name": uid, "icon": "", "quality": 4
        }))
        .expect("item")
    }

    fn run(
        ticked: &[u64],
        pick_gear: bool,
        limit: usize,
        include_input: bool,
    ) -> Result<(GearCombos, Value)> {
        let availability = available();
        let plan = plan(&availability, EXPORT, ticked).expect("plan");
        let items = HashMap::from([(
            "head".to_string(),
            vec![item("worn", true), item("bag", false)],
        )]);
        let selected = if pick_gear {
            HashMap::from([("head".to_string(), vec!["bag".to_string()])])
        } else {
            HashMap::new()
        };
        let (input, count, metadata) =
            crate::profileset_generator::generate_top_gear_input(EXPORT, &items, &selected, None)?;
        expand(
            &plan,
            GearCombos {
                input,
                count,
                metadata,
            },
            &BaseSetup {
                base_profile: EXPORT,
                items_by_slot: &items,
                selected_items: &selected,
                talent_builds: &[],
            },
            limit,
            include_input,
        )
    }

    #[test]
    fn nothing_is_planned_without_a_valid_new_choice() {
        let available = available();
        assert!(plan(&available, EXPORT, &[]).is_none());
        // Equipped, stale, single-node, unknown-type and locked choices.
        assert!(plan(&available, EXPORT, &[101, 302, 99999, 201, 501, 401, 402]).is_none());
        assert!(plan(&available, "mage=\"A\"\n# omnium_talents=101:1", &[102]).is_none());
        assert!(plan(&Availability::Gone, EXPORT, &[102]).is_none());
        assert!(plan(&Availability::Unknown, EXPORT, &[102]).is_none());
    }

    #[test]
    fn setups_hold_one_entry_per_choice_node_and_keep_the_rest() {
        let available = available();
        let plan = plan(&available, EXPORT, &[102, 301, 303, 401]).expect("plan");
        assert_eq!(plan.setup_count(), 6);
        let values: Vec<String> = plan
            .setups()
            .iter()
            .map(|setup| plan.simc_value(setup))
            .collect();
        assert_eq!(
            values,
            vec![
                "101:1/201:1/302:1",
                "101:1/201:1/301:1",
                "101:1/201:1/303:1",
                "102:1/201:1/302:1",
                "102:1/201:1/301:1",
                "102:1/201:1/303:1",
            ]
        );
    }

    #[test]
    fn choices_alone_can_be_compared() {
        let (combos, stored) = run(&[102], false, 500, true).expect("combos");
        assert_eq!(combos.count, 2);
        assert!(combos.input.contains("# Base Actor"));
        assert!(combos.input.contains("omnium_talents=101:1/201:1/302:1"));
        assert!(combos
            .input
            .contains("### Combo 2\nprofileset.\"Combo 2\"+=omnium_talents=102:1/201:1/302:1"));
        assert_eq!(combos.metadata["Combo 2"][0]["is_kept"], json!(true));
        assert_eq!(stored["rows"]["Combo 1"][0]["name"], "Fire");
        assert_eq!(stored["rows"]["Combo 2"][0]["name"], "Orbs");
        assert_eq!(stored["rows"]["Combo 2"][0]["changed"], json!(true));
        assert_eq!(stored["rows"]["Combo 2"][1]["changed"], json!(false));
    }

    #[test]
    fn choices_multiply_the_gear_combinations_and_match_the_count() {
        let (combos, stored) = run(&[102, 301], true, 500, true).expect("combos");
        assert_eq!(combos.count, 8);
        assert_eq!(existing_combos(&combos.input).len(), 7);
        assert_eq!(combos.metadata.len(), 8);
        assert_eq!(stored["rows"]["Combo 2"][0]["name"], "Fire");

        let (counted, _) = run(&[102, 301], true, 1, false).expect("count");
        assert_eq!(counted.count, 8);
        let error = run(&[102, 301], true, 7, true).err().expect("limit");
        assert!(error.to_string().contains("Too many combinations (8)"));
    }

    #[test]
    fn malformed_stored_choices_leave_results_alone() {
        let original = json!({ "results": [{ "profileset_name": "Combo 1" }, 5] });
        for stored in [
            json!(null),
            json!({ "rows": [] }),
            json!({ "rows": { "Combo 1": "x" } }),
        ] {
            let mut parsed = original.clone();
            attach_choices(&mut parsed, &stored);
            assert_eq!(parsed, original);
        }
    }
}
