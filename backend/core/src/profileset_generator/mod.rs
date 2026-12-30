use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::collections::HashMap;

use crate::error::Result;
use crate::types::ResolvedItem;

pub mod combinator;
pub mod parser;
pub mod writer;

fn prune_equipped_limit_overflow_candidates(
    slot_item_lists: &HashMap<String, Vec<ResolvedItem>>,
) -> HashMap<String, Vec<ResolvedItem>> {
    let mut equipped_counts: HashMap<u64, u64> = HashMap::new();
    let mut category_limits: HashMap<u64, u64> = HashMap::new();

    for item in slot_item_lists
        .values()
        .flat_map(|items| items.iter())
        .filter(|item| item.origin == crate::types::ItemOrigin::Equipped && !item.leave_out)
    {
        for (cat_id, limit) in crate::game_data::get_item_limit_categories(&item.bonus_ids) {
            *equipped_counts.entry(cat_id).or_insert(0) += 1;
            category_limits.insert(cat_id, limit);
        }
    }

    let mut pruned = HashMap::new();
    for (slot, items) in slot_item_lists {
        let filtered = items
            .iter()
            .filter(|item| {
                if item.origin == crate::types::ItemOrigin::Equipped {
                    return true;
                }
                let categories = crate::game_data::get_item_limit_categories(&item.bonus_ids);
                !categories.into_iter().any(|(cat_id, limit)| {
                    let effective_limit = category_limits.get(&cat_id).copied().unwrap_or(limit);
                    equipped_counts.get(&cat_id).copied().unwrap_or(0) >= effective_limit
                })
            })
            .cloned()
            .collect::<Vec<_>>();
        if !filtered.is_empty() {
            pruned.insert(slot.clone(), filtered);
        }
    }

    pruned
}

type ProfilesetResult = Result<(String, usize, HashMap<String, Vec<Value>>)>;

#[derive(Debug, Clone, Default)]
pub struct TopGearConsumableMatrix {
    pub flasks: Vec<String>,
    pub foods: Vec<String>,
    pub potions: Vec<String>,
    pub augmentations: Vec<String>,
    pub temporary_enchants: Vec<String>,
}

pub static MAX_COMBINATIONS: Lazy<usize> = Lazy::new(|| {
    if let Ok(val) = std::env::var("MAX_COMBINATIONS") {
        if let Ok(n) = val.parse() {
            return n;
        }
    }
    500
});

pub fn generate_top_gear_input(
    base_profile: &str,
    items_by_slot: &HashMap<String, Vec<ResolvedItem>>,
    selected_items: &HashMap<String, Vec<String>>,
    max_combos_override: Option<usize>,
) -> ProfilesetResult {
    generate_top_gear_input_with_talents(
        base_profile,
        items_by_slot,
        selected_items,
        max_combos_override,
        &[],
        None,
        None,
    )
}

pub fn generate_top_gear_input_with_talents(
    base_profile: &str,
    items_by_slot: &HashMap<String, Vec<ResolvedItem>>,
    selected_items: &HashMap<String, Vec<String>>,
    max_combos_override: Option<usize>,
    talent_builds: &[(String, String)],
    catalyst_charges: Option<u32>,
    consumables: Option<&TopGearConsumableMatrix>,
) -> ProfilesetResult {
    generate_top_gear_input_with_talents_mode(
        base_profile,
        items_by_slot,
        selected_items,
        max_combos_override,
        talent_builds,
        catalyst_charges,
        consumables,
        true,
    )
}

pub fn count_top_gear_combinations_with_talents(
    base_profile: &str,
    items_by_slot: &HashMap<String, Vec<ResolvedItem>>,
    selected_items: &HashMap<String, Vec<String>>,
    talent_builds: &[(String, String)],
    catalyst_charges: Option<u32>,
    consumables: Option<&TopGearConsumableMatrix>,
) -> crate::error::Result<usize> {
    let (_, combo_count, _) = generate_top_gear_input_with_talents_mode(
        base_profile,
        items_by_slot,
        selected_items,
        None,
        talent_builds,
        catalyst_charges,
        consumables,
        false,
    )?;
    Ok(combo_count)
}

fn generate_top_gear_input_with_talents_mode(
    base_profile: &str,
    items_by_slot: &HashMap<String, Vec<ResolvedItem>>,
    selected_items: &HashMap<String, Vec<String>>,
    max_combos_override: Option<usize>,
    talent_builds: &[(String, String)],
    catalyst_charges: Option<u32>,
    consumables: Option<&TopGearConsumableMatrix>,
    include_profileset_input: bool,
) -> ProfilesetResult {
    let (base_lines, equipped_gear, talents_string, spec) =
        parser::parse_base_profile(base_profile);
    let mut slot_item_lists =
        combinator::build_slot_candidates(base_profile, items_by_slot, selected_items);
    let varying_slots = get_varying_slots(&slot_item_lists);

    if varying_slots.is_empty() && talent_builds.len() <= 1 {
        return Ok((base_profile.to_string(), 0, HashMap::new()));
    }

    let option_lists: Vec<&Vec<ResolvedItem>> = varying_slots
        .iter()
        .map(|slot| slot_item_lists.get(slot).unwrap())
        .collect();
    let effective_talents = get_effective_talents(talent_builds, &talents_string);
    let consumable_scenarios = build_consumable_scenarios(consumables);
    let consumable_factor = consumable_scenarios.len().max(1);
    let scenario_factor = effective_talents
        .len()
        .max(1)
        .saturating_mul(consumable_factor);
    let limit = max_combos_override.unwrap_or(*MAX_COMBINATIONS);
    let max_valid_gear_combos = limit
        .checked_div(scenario_factor)
        .unwrap_or(0)
        .saturating_sub(1);
    let (mut valid_combos, mut gear_combo_count) = if include_profileset_input {
        let limited_result = combinator::filter_valid_combos_limited(
            &varying_slots,
            &option_lists,
            &slot_item_lists,
            &spec,
            catalyst_charges,
            max_valid_gear_combos,
        );
        if limited_result.exceeded_limit {
            let total_combo_count = limited_result
                .valid_combos
                .len()
                .saturating_add(1)
                .saturating_mul(scenario_factor);
            return Err(crate::error::AppError::SimcError(format!(
                "Too many combinations ({}). Maximum is {}. Please deselect some items.",
                total_combo_count, limit
            )));
        }
        let gear_combo_count = limited_result.valid_combos.len();
        (limited_result.valid_combos, gear_combo_count)
    } else {
        let gear_combo_count = combinator::count_valid_combos(
            &varying_slots,
            &option_lists,
            &slot_item_lists,
            &spec,
            catalyst_charges,
        );
        (Vec::new(), gear_combo_count)
    };

    if gear_combo_count == 0
        && !varying_slots.is_empty()
        && combinator::has_item_limit_only_blockers(
            &varying_slots,
            &option_lists,
            &slot_item_lists,
            &spec,
            catalyst_charges,
        )
    {
        let pruned_slot_item_lists = prune_equipped_limit_overflow_candidates(&slot_item_lists);
        let pruned_varying_slots = get_varying_slots(&pruned_slot_item_lists);
        if !pruned_varying_slots.is_empty() {
            let pruned_option_lists: Vec<&Vec<ResolvedItem>> = pruned_varying_slots
                .iter()
                .map(|slot| pruned_slot_item_lists.get(slot).unwrap())
                .collect();
            if include_profileset_input {
                let pruned_result = combinator::filter_valid_combos_limited(
                    &pruned_varying_slots,
                    &pruned_option_lists,
                    &pruned_slot_item_lists,
                    &spec,
                    catalyst_charges,
                    max_valid_gear_combos,
                );

                if pruned_result.exceeded_limit {
                    let total_combo_count = pruned_result
                        .valid_combos
                        .len()
                        .saturating_add(1)
                        .saturating_mul(scenario_factor);
                    return Err(crate::error::AppError::SimcError(format!(
                        "Too many combinations ({}). Maximum is {}. Please deselect some items.",
                        total_combo_count, limit
                    )));
                }

                if !pruned_result.valid_combos.is_empty() {
                    slot_item_lists = pruned_slot_item_lists;
                    valid_combos = pruned_result.valid_combos;
                    gear_combo_count = valid_combos.len();
                }
            } else {
                let pruned_gear_combo_count = combinator::count_valid_combos(
                    &pruned_varying_slots,
                    &pruned_option_lists,
                    &pruned_slot_item_lists,
                    &spec,
                    catalyst_charges,
                );
                if pruned_gear_combo_count > 0 {
                    slot_item_lists = pruned_slot_item_lists;
                    gear_combo_count = pruned_gear_combo_count;
                }
            }
        }

        if gear_combo_count == 0 {
            return Err(crate::error::AppError::SimcError(
                "No valid combinations: too many limited-effect crafted modifiers are selected (only 2 embellished items can be equipped).".to_string(),
            ));
        }
    }

    let total_combo_count =
        calculate_total_profileset_count(gear_combo_count, effective_talents.len())
            .saturating_mul(consumable_factor);

    if include_profileset_input && total_combo_count > limit {
        return Err(crate::error::AppError::SimcError(format!(
            "Too many combinations ({}). Maximum is {}. Please deselect some items.",
            total_combo_count, limit
        )));
    }

    if gear_combo_count == 0 && effective_talents.len() <= 1 {
        return Ok((base_profile.to_string(), 0, HashMap::new()));
    }

    if !include_profileset_input {
        return Ok((String::new(), total_combo_count, HashMap::new()));
    }

    let mut lines = Vec::new();
    let mut combo_metadata = HashMap::new();

    let base_actor_spec = writer::write_base_actor(
        &mut lines,
        &mut combo_metadata,
        &base_lines,
        &equipped_gear,
        &effective_talents,
        &spec,
        &slot_item_lists,
    );
    writer::write_all_profilesets(
        writer::ProfilesetWriterContext {
            lines: &mut lines,
            combo_metadata: &mut combo_metadata,
            talents: &effective_talents,
            equipped_gear: &equipped_gear,
            slot_item_lists: &slot_item_lists,
            original_spec: &spec,
            base_actor_spec: &base_actor_spec,
        },
        &valid_combos,
    );

    if !consumable_scenarios.is_empty() {
        apply_consumable_profilesets(&mut lines, &mut combo_metadata, &consumable_scenarios);
    }

    Ok((lines.join("\n"), total_combo_count, combo_metadata))
}

#[derive(Debug, Clone, Default)]
struct ConsumableScenario {
    flask: String,
    food: String,
    potion: String,
    augmentation: String,
    temporary_enchant: String,
}

fn build_consumable_scenarios(
    consumables: Option<&TopGearConsumableMatrix>,
) -> Vec<ConsumableScenario> {
    let Some(c) = consumables else {
        return Vec::new();
    };
    let flasks = if c.flasks.is_empty() {
        vec![String::new()]
    } else {
        c.flasks.clone()
    };
    let foods = if c.foods.is_empty() {
        vec![String::new()]
    } else {
        c.foods.clone()
    };
    let potions = if c.potions.is_empty() {
        vec![String::new()]
    } else {
        c.potions.clone()
    };
    let augmentations = if c.augmentations.is_empty() {
        vec![String::new()]
    } else {
        c.augmentations.clone()
    };
    let temporary_enchants = if c.temporary_enchants.is_empty() {
        vec![String::new()]
    } else {
        c.temporary_enchants.clone()
    };

    let mut out = Vec::new();
    for flask in &flasks {
        for food in &foods {
            for potion in &potions {
                for augmentation in &augmentations {
                    for temporary_enchant in &temporary_enchants {
                        if flask.is_empty()
                            && food.is_empty()
                            && potion.is_empty()
                            && augmentation.is_empty()
                            && temporary_enchant.is_empty()
                        {
                            continue;
                        }
                        out.push(ConsumableScenario {
                            flask: flask.clone(),
                            food: food.clone(),
                            potion: potion.clone(),
                            augmentation: augmentation.clone(),
                            temporary_enchant: temporary_enchant.clone(),
                        });
                    }
                }
            }
        }
    }
    out
}

fn apply_consumable_profilesets(
    lines: &mut Vec<String>,
    combo_metadata: &mut HashMap<String, Vec<Value>>,
    scenarios: &[ConsumableScenario],
) {
    if scenarios.is_empty() {
        return;
    }

    let mut header_positions: Vec<usize> = lines
        .iter()
        .enumerate()
        .filter_map(|(idx, line)| line.strip_prefix("### ").map(|_| idx))
        .collect();
    if header_positions.is_empty() {
        return;
    }

    let mut new_lines: Vec<String> = Vec::new();
    new_lines.extend(lines.iter().take(header_positions[0]).cloned());

    // Keep non-combo metadata (e.g. "Currently Equipped") and rebuild combo keys.
    let mut rebuilt_metadata: HashMap<String, Vec<Value>> = combo_metadata
        .iter()
        .filter(|(key, _)| !key.starts_with("Combo "))
        .map(|(key, value)| (key.clone(), value.clone()))
        .collect();

    header_positions.push(lines.len());
    let mut next_combo_number = 1usize;

    for w in header_positions.windows(2) {
        let start = w[0];
        let end = w[1];
        let Some(header_text) = lines[start]
            .strip_prefix("### ")
            .map(|s| s.trim().to_string())
        else {
            continue;
        };
        let section_body = &lines[start + 1..end];

        if !header_text.starts_with("Combo ") {
            new_lines.push(lines[start].clone());
            new_lines.extend(section_body.iter().cloned());
            continue;
        }

        for scenario in scenarios {
            let new_combo_name = format!("Combo {}", next_combo_number);
            let old_token = format!("profileset.\"{}\"", header_text);
            let new_token = format!("profileset.\"{}\"", new_combo_name);

            new_lines.push(format!("### {}", new_combo_name));
            for body_line in section_body {
                new_lines.push(body_line.replace(&old_token, &new_token));
            }
            if !scenario.flask.is_empty() {
                new_lines.push(format!(
                    "profileset.\"{}\"+=flask={}",
                    new_combo_name, scenario.flask
                ));
            }
            if !scenario.food.is_empty() {
                new_lines.push(format!(
                    "profileset.\"{}\"+=food={}",
                    new_combo_name, scenario.food
                ));
            }
            if !scenario.potion.is_empty() {
                new_lines.push(format!(
                    "profileset.\"{}\"+=potion={}",
                    new_combo_name, scenario.potion
                ));
            }
            if !scenario.augmentation.is_empty() {
                new_lines.push(format!(
                    "profileset.\"{}\"+=augmentation={}",
                    new_combo_name, scenario.augmentation
                ));
            }
            if !scenario.temporary_enchant.is_empty() {
                new_lines.push(format!(
                    "profileset.\"{}\"+=temporary_enchant={}",
                    new_combo_name, scenario.temporary_enchant
                ));
            }
            new_lines.push(String::new());

            let mut new_meta = combo_metadata
                .get(&header_text)
                .cloned()
                .unwrap_or_default();
            writer::append_consumable_metadata(
                &mut rebuilt_metadata,
                &new_combo_name,
                &scenario.flask,
                &scenario.food,
                &scenario.potion,
                &scenario.augmentation,
                &scenario.temporary_enchant,
            );
            if !new_meta.is_empty() {
                let mut combined = rebuilt_metadata.remove(&new_combo_name).unwrap_or_default();
                let mut out = Vec::with_capacity(new_meta.len() + combined.len());
                out.append(&mut new_meta);
                out.append(&mut combined);
                rebuilt_metadata.insert(new_combo_name.clone(), out);
            }

            next_combo_number += 1;
        }
    }

    *lines = new_lines;
    *combo_metadata = rebuilt_metadata;
}

pub fn generate_droptimizer_input(
    base_profile: &str,
    drop_items: &[ResolvedItem],
    copy_enchants: bool,
) -> (String, usize, HashMap<String, Value>) {
    fn normalize_sim_slot_label(slot: &str) -> Option<&'static str> {
        let normalized = slot
            .trim()
            .to_ascii_lowercase()
            .replace(['-', '_'], " ")
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        match normalized.as_str() {
            "head" => Some("head"),
            "neck" => Some("neck"),
            "shoulder" | "shoulders" => Some("shoulder"),
            "back" => Some("back"),
            "chest" => Some("chest"),
            "wrist" | "wrists" => Some("wrist"),
            "hands" | "hand" => Some("hands"),
            "waist" => Some("waist"),
            "legs" | "leg" => Some("legs"),
            "feet" | "foot" => Some("feet"),
            "finger1" | "finger 1" => Some("finger1"),
            "finger2" | "finger 2" => Some("finger2"),
            "trinket1" | "trinket 1" => Some("trinket1"),
            "trinket2" | "trinket 2" => Some("trinket2"),
            "main hand" => Some("main_hand"),
            "off hand" => Some("off_hand"),
            _ => None,
        }
    }

    fn parse_first_numeric(value: &str) -> u64 {
        let first = value.split(['/', ':']).next().unwrap_or("").trim();
        first.parse::<u64>().unwrap_or(0)
    }

    fn parse_affix_ids(simc: &str) -> (u64, u64) {
        let mut enchant_id = 0;
        let mut gem_id = 0;
        for part in simc.split(',') {
            let p = part.trim();
            if enchant_id == 0 {
                if let Some(raw) = p.strip_prefix("enchant_id=") {
                    enchant_id = parse_first_numeric(raw);
                }
            }
            if gem_id == 0 {
                if let Some(raw) = p.strip_prefix("gem_id=") {
                    gem_id = parse_first_numeric(raw);
                }
            }
            if enchant_id > 0 && gem_id > 0 {
                break;
            }
        }
        (enchant_id, gem_id)
    }

    fn parse_equipped_item_id_ilevel(simc: &str) -> (u64, i64) {
        let mut item_id = 0;
        let mut ilevel = 0;
        for part in simc.split(',') {
            let p = part.trim();
            if item_id == 0 {
                if let Some(raw) = p.strip_prefix("id=") {
                    item_id = raw.trim().parse::<u64>().unwrap_or(0);
                    continue;
                }
            }
            if ilevel == 0 {
                if let Some(raw) = p.strip_prefix("ilevel=") {
                    ilevel = raw.trim().parse::<i64>().unwrap_or(0);
                }
            }
            if item_id > 0 && ilevel > 0 {
                break;
            }
        }
        (item_id, ilevel)
    }

    fn build_item_simc_string(item: &ResolvedItem) -> String {
        let mut simc = if !item.simc_string.trim().is_empty() {
            let raw = item.simc_string.trim().to_string();
            if raw.starts_with(',') {
                raw
            } else {
                format!(",{}", raw)
            }
        } else {
            if item.item_id == 0 {
                return String::new();
            }
            if item.bonus_ids.is_empty() {
                format!(",id={}", item.item_id)
            } else {
                let joined = item
                    .bonus_ids
                    .iter()
                    .map(|b| b.to_string())
                    .collect::<Vec<_>>()
                    .join("/");
                format!(",id={},bonus_id={}", item.item_id, joined)
            }
        };

        // Enforce the resolved ilvl from drop finder so SimC does not downgrade
        // items that lack explicit ilvl in their serialized form.
        if item.ilevel > 0 && !simc.contains("ilevel=") {
            simc.push_str(&format!(",ilevel={}", item.ilevel));
        }
        simc
    }

    let (base_lines, equipped_gear, talents, spec) = parser::parse_base_profile(base_profile);
    let class_name = crate::types::class_data::detect_class(base_profile);
    let class_id = class_name
        .as_deref()
        .and_then(crate::types::class_data::class_wow_id);
    let mut lines = Vec::new();
    let mut combo_metadata = HashMap::new();

    lines.push("# Base Actor".to_string());
    lines.extend(base_lines);
    lines.push("### Combo 1".to_string());
    for slot in crate::types::class_data::GEAR_SLOTS {
        if let Some(gear) = equipped_gear.get(*slot) {
            lines.push(format!("{}={}", slot, gear));
        } else if *slot == "off_hand" {
            lines.push("off_hand=,".to_string());
        }
    }
    if !talents.is_empty() {
        lines.push(format!("talents={}", talents));
    }
    lines.push(String::new());

    let has_2h = {
        let oh = equipped_gear.get("off_hand").map(|s| s.trim());
        oh.is_none() || oh == Some("") || oh == Some(",")
    };

    let equipped_set: HashMap<String, ResolvedItem> = equipped_gear
        .iter()
        .map(|(slot, simc)| {
            let bonus_ids = simc
                .split(',')
                .find_map(|part| part.trim().strip_prefix("bonus_id="))
                .map(|raw| {
                    raw.split(['/', ':'])
                        .filter_map(|id| id.trim().parse().ok())
                        .collect()
                })
                .unwrap_or_default();
            let item = ResolvedItem {
                bonus_ids,
                ..ResolvedItem::default()
            };
            (slot.to_string(), item)
        })
        .collect();
    let equipped_is_valid = crate::profileset::validation::validate_item_limits(&equipped_set);

    let mut combo_idx = 2;
    for item in drop_items {
        let mut candidates: Vec<(String, ResolvedItem)> = Vec::new();
        let mut slots: Vec<String> = Vec::new();
        if let Some(slot) = normalize_sim_slot_label(&item.slot) {
            slots.push(slot.to_string());
        } else {
            slots = crate::types::class_data::inv_type_to_slots(
                item.inventory_type as u64,
                class_name.as_deref(),
                &spec,
            )
            .into_iter()
            .map(std::string::ToString::to_string)
            .collect();
        }

        if has_2h && !(spec == "fury" && item.inventory_type == 17) {
            slots.retain(|s| s != "off_hand");
        }

        if !slots.is_empty() {
            for slot in slots {
                candidates.push((slot, item.clone()));
            }
        } else if let Some(cid) = class_id {
            // Tier tokens cannot be worn. Sim the tier pieces they are exchanged for.
            for inv_type in crate::item_db::token_inventory_types(item.item_id) {
                let slots = crate::types::class_data::inv_type_to_slots(
                    inv_type,
                    class_name.as_deref(),
                    &spec,
                );
                let Some(slot) = slots.first() else { continue };
                let Some(tier_info) = crate::item_db::catalyst_tier_item(cid, inv_type) else {
                    continue;
                };
                // A token from an earlier season does not give this season's tier.
                if !crate::item_db::token_gives(item.item_id, tier_info.item_id) {
                    continue;
                }
                let converted = crate::gear_resolver::build_catalyst_item(item, &tier_info, slot);
                candidates.push((slot.to_string(), converted));
            }
        }

        for (slot, candidate_item) in candidates {
            if let Some(current_equipped) = equipped_gear.get(slot.as_str()) {
                let (equipped_id, equipped_ilevel) =
                    parse_equipped_item_id_ilevel(current_equipped);
                if equipped_id > 0
                    && equipped_id == candidate_item.item_id
                    && (candidate_item.ilevel <= 0 || equipped_ilevel >= candidate_item.ilevel)
                {
                    continue;
                }
            }

            if let Some(paired_slot) = crate::types::class_data::paired_slot(&slot) {
                if let Some(paired_equipped) = equipped_gear.get(paired_slot) {
                    if paired_equipped
                        .split(',')
                        .find_map(|p| p.trim().strip_prefix("id="))
                        .and_then(|raw| raw.trim().parse::<u64>().ok())
                        .is_some_and(|equipped_id| {
                            equipped_id == candidate_item.item_id && equipped_id > 0
                        })
                    {
                        continue;
                    }
                }
            }

            // Skip an item that would go over an equip limit, such as a third embellishment.
            let removes_off_hand =
                candidate_item.inventory_type == 17 && slot == "main_hand" && spec != "fury";
            let mut worn = equipped_set.clone();
            worn.insert(slot.clone(), candidate_item.clone());
            if removes_off_hand {
                worn.remove("off_hand");
            }
            if equipped_is_valid && !crate::profileset::validation::validate_item_limits(&worn) {
                continue;
            }

            let mut simc = build_item_simc_string(&candidate_item);
            if simc.is_empty() {
                continue;
            }
            if copy_enchants {
                if let Some(eq) = equipped_gear.get(slot.as_str()) {
                    // Restore only enchant/gem IDs from equipped gear.
                    // Do NOT append the whole suffix because it may include old bonus_id values.
                    for part in eq.split(',') {
                        let p = part.trim();
                        if p.starts_with("enchant_id=") || p.starts_with("gem_id=") {
                            simc.push(',');
                            simc.push_str(p);
                        }
                    }
                }
            }
            let (parsed_enchant_id, parsed_gem_id) = parse_affix_ids(&simc);
            let enchant_id = if parsed_enchant_id > 0 {
                parsed_enchant_id
            } else {
                candidate_item.enchant_id
            };
            let gem_id = if parsed_gem_id > 0 {
                parsed_gem_id
            } else {
                candidate_item.gem_id
            };

            let c_name = format!("Combo {}", combo_idx);
            lines.push(format!("### {}", c_name));
            lines.push(format!("profileset.\"{}\"+={}={}", c_name, slot, simc));
            if removes_off_hand {
                lines.push(format!("profileset.\"{}\"+=off_hand=,", c_name));
            }
            if !talents.is_empty() {
                lines.push(format!("profileset.\"{}\"+=talents={}", c_name, talents));
            }
            lines.push(String::new());

            combo_metadata.insert(
                c_name,
                json!([{
                    "slot": slot,
                    "item_id": candidate_item.item_id,
                    // Differs from item_id for tier tokens, which are simmed as the tier piece.
                    "drop_item_id": item.item_id,
                    "ilevel": candidate_item.ilevel,
                    "name": candidate_item.name,
                    "tag": candidate_item.tag,
                    "upgrade": if candidate_item.upgrade.trim().is_empty() {
                        crate::item_db::describe_upgrade_from_bonus_ids(&candidate_item.bonus_ids).unwrap_or_default()
                    } else {
                        candidate_item.upgrade.clone()
                    },
                    "bonus_ids": candidate_item.bonus_ids,
                    "enchant_id": enchant_id,
                    "gem_id": gem_id,
                    "is_kept": false,
                    "removes_off_hand": removes_off_hand,
                    "origin": "bags",
                    "encounter": candidate_item.encounter,
                    "encounter_id": candidate_item.encounter_id,
                    "instance_name": candidate_item.instance_name,
                    "instance_id": candidate_item.instance_id,
                    "source_type": candidate_item.source_type
                }]),
            );
            combo_idx += 1;
        }
    }

    (lines.join("\n"), combo_idx - 2, combo_metadata)
}

pub fn count_upgrade_compare_combinations(
    upgraded_options_by_slot: &HashMap<String, Vec<ResolvedItem>>,
    upgrade_budget: &HashMap<u64, u64>,
    budget_mode: &str,
) -> crate::error::Result<usize> {
    let mut slots: Vec<String> = upgraded_options_by_slot
        .keys()
        .filter(|s| !upgraded_options_by_slot[*s].is_empty())
        .cloned()
        .collect();
    slots.sort();
    if slots.is_empty() {
        return Err(crate::error::AppError::SimcError(
            "No upgradeable items were selected.".to_string(),
        ));
    }

    let mut options_with_costs = HashMap::new();
    for (slot, opts) in upgraded_options_by_slot {
        let opts_v: Vec<Value> = opts
            .iter()
            .map(|o| serde_json::to_value(o).unwrap())
            .collect();
        options_with_costs.insert(slot.clone(), opts_v);
    }

    let mut ctx = combinator::UpgradeDfsCtx {
        slots: &slots,
        options: &options_with_costs,
        budget: upgrade_budget,
        limit: usize::MAX,
        best_spend: 0,
        retained: Vec::new(),
        spent: HashMap::new(),
        current: Vec::new(),
        retain_all: budget_mode != "max_affordability",
        count_only: true,
        count: 0,
    };
    ctx.dfs(0);
    Ok(ctx.count)
}

pub fn generate_upgrade_compare_input(
    base_profile: &str,
    upgraded_options_by_slot: &HashMap<String, Vec<ResolvedItem>>,
    upgrade_budget: &HashMap<u64, u64>,
    max_combos_override: Option<usize>,
    _upgrade_depth: &str,
    budget_mode: &str,
) -> ProfilesetResult {
    let (base_lines, equipped_gear, talents_string, _spec) =
        parser::parse_base_profile(base_profile);
    let mut slots: Vec<String> = upgraded_options_by_slot
        .keys()
        .filter(|s| !upgraded_options_by_slot[*s].is_empty())
        .cloned()
        .collect();
    slots.sort();
    if slots.is_empty() {
        return Err(crate::error::AppError::SimcError(
            "No upgradeable items were selected.".to_string(),
        ));
    }

    let limit = max_combos_override.unwrap_or(*MAX_COMBINATIONS);

    // Filter out options without upgrade costs for DFS
    let mut options_with_costs = HashMap::new();
    for (slot, opts) in upgraded_options_by_slot {
        let opts_v: Vec<Value> = opts
            .iter()
            .map(|o| serde_json::to_value(o).unwrap())
            .collect();
        options_with_costs.insert(slot.clone(), opts_v);
    }

    let mut ctx = combinator::UpgradeDfsCtx {
        slots: &slots,
        options: &options_with_costs,
        budget: upgrade_budget,
        limit,
        best_spend: 0,
        retained: Vec::new(),
        spent: HashMap::new(),
        current: Vec::new(),
        retain_all: budget_mode != "max_affordability",
        count_only: false,
        count: 0,
    };
    ctx.dfs(0);

    let retained = ctx.retained;
    if retained.len() > limit {
        return Err(crate::error::AppError::SimcError(format!(
            "Too many upgrade combinations ({}). Maximum is {}. Please deselect some items.",
            retained.len(),
            limit
        )));
    }

    let mut lines = Vec::new();
    let mut combo_metadata = HashMap::new();

    lines.push("# Base Actor".to_string());
    lines.extend(base_lines);
    lines.push("### Combo 1".to_string());
    for slot in crate::types::class_data::GEAR_SLOTS {
        if let Some(gear) = equipped_gear.get(*slot) {
            lines.push(format!("{}={}", slot, gear));
        } else if *slot == "off_hand" {
            lines.push("off_hand=,".to_string());
        }
    }
    if !talents_string.is_empty() {
        lines.push(format!("talents={}", talents_string));
    }
    lines.push(String::new());

    let mut combo_idx = 2;
    for combo in &retained {
        if combo.choices.iter().all(|(_, idx)| *idx == 0) {
            continue;
        }
        let c_name = format!("Combo {}", combo_idx);
        let mut items_meta = Vec::new();
        let mut total_costs: HashMap<u64, u64> = HashMap::new();

        lines.push(format!("### {}", c_name));
        for (slot, c_idx) in &combo.choices {
            if *c_idx == 0 {
                continue;
            }
            let opt = &upgraded_options_by_slot[slot][*c_idx - 1];
            lines.push(format!(
                "profileset.\"{}\"+={}={}",
                c_name, slot, opt.simc_string
            ));

            for (&cid, &amt) in &opt.upgrade_costs {
                *total_costs.entry(cid).or_default() += amt;
            }

            let mut m = writer::item_meta(opt, slot);
            // Upgrade items are never "kept" in the sense of being currently equipped baseline
            m["is_kept"] = json!(false);
            items_meta.push(m);
        }

        // Add a special entry for total costs in metadata
        if !total_costs.is_empty() {
            items_meta.push(json!({
                "__kind": "total_upgrade_costs",
                "costs": total_costs
            }));
        }

        if !talents_string.is_empty() {
            lines.push(format!(
                "profileset.\"{}\"+=talents={}",
                c_name, talents_string
            ));
        }
        lines.push(String::new());
        combo_metadata.insert(c_name, items_meta);
        combo_idx += 1;
    }

    Ok((lines.join("\n"), combo_idx - 2, combo_metadata))
}

fn get_varying_slots(slot_item_lists: &HashMap<String, Vec<ResolvedItem>>) -> Vec<String> {
    let mut varying = slot_item_lists
        .iter()
        .filter(|(_, items)| items.len() > 1)
        .map(|(s, _)| s.clone())
        .collect::<Vec<_>>();
    varying.sort();
    varying
}

fn get_effective_talents(
    talent_builds: &[(String, String)],
    base_talents: &str,
) -> Vec<(String, String)> {
    if talent_builds.is_empty() {
        vec![("".to_string(), base_talents.to_string())]
    } else {
        talent_builds.to_vec()
    }
}

fn calculate_total_profileset_count(gear_combo_count: usize, talent_count: usize) -> usize {
    gear_combo_count
        .saturating_add(1)
        .saturating_mul(talent_count.max(1))
}

#[cfg(test)]
mod droptimizer_tests {
    use super::*;
    use crate::item_db::state;
    use std::sync::Arc;

    #[test]
    fn drops_that_exceed_an_equip_limit_are_left_out() {
        let _guard = state::TEST_STATE_LOCK
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        let previous = state::ITEM_LIMIT_CATS.read().unwrap().clone();
        *state::ITEM_LIMIT_CATS.write().unwrap() = Arc::new(HashMap::from([(77, (9, 2))]));

        let profile = "mage=\"T\"\nspec=fire\nhead=,id=1,bonus_id=77\nchest=,id=2,bonus_id=5/77\n\
                       legs=,id=3,bonus_id=5\n";
        let crafted = |id: u64, slot: &str| ResolvedItem {
            item_id: id,
            slot: slot.to_string(),
            ilevel: 300,
            bonus_ids: vec![77],
            simc_string: format!(",id={id},bonus_id=77,crafted_stats=36/49"),
            ..ResolvedItem::default()
        };
        // A third embellishment is not allowed; replacing one of the two is.
        let (input, count, _) =
            generate_droptimizer_input(profile, &[crafted(10, "legs"), crafted(11, "head")], false);
        // A staff takes the off-hand away, and its embellishment with it.
        let mut staff = crafted(12, "main_hand");
        staff.inventory_type = 17;
        let (with_staff, _, _) = generate_droptimizer_input(
            "mage=\"T\"\nspec=fire\nhead=,id=1,bonus_id=77\nmain_hand=,id=4\noff_hand=,id=5,bonus_id=77\n",
            &[staff],
            false,
        );
        *state::ITEM_LIMIT_CATS.write().unwrap() = previous;

        assert!(with_staff.contains("+=main_hand=,id=12"), "{with_staff}");
        assert_eq!(count, 1);
        assert!(input.contains("head=,id=11,bonus_id=77,crafted_stats=36/49,ilevel=300"));
        assert!(!input.contains("id=10"));
    }
}
