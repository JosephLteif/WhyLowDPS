use crate::types::class_data::{self, ARMOR_SLOTS, GEAR_SLOTS, UNIQUE_SLOT_PAIRS};
use crate::types::{ItemOrigin, ResolvedItem};
use crate::{game_data, profileset::validation};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

pub fn build_slot_candidates(
    base_profile: &str,
    items_by_slot: &HashMap<String, Vec<ResolvedItem>>,
    selected_items: &HashMap<String, Vec<String>>,
) -> HashMap<String, Vec<ResolvedItem>> {
    let mut slot_item_lists = HashMap::new();
    let bundle_anchor_slots = global_affix_bundle_anchor_slots(items_by_slot);
    for slot in GEAR_SLOTS {
        let slot_str = slot.to_string();
        let slot_items = match items_by_slot.get(&slot_str) {
            Some(items) => items,
            None => continue,
        };
        let selected_uids: HashSet<String> = selected_items
            .get(&slot_str)
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .collect();
        let exact_selection_uids: HashSet<String> = slot_items
            .iter()
            .filter(|item| item.exact_selection_only && selected_uids.contains(&item.uid))
            .map(|item| item.uid.clone())
            .collect();
        let mut selected_identities: HashSet<String> =
            selected_uids.iter().map(|uid| uid_identity(uid)).collect();
        let mut selected_core_keys: HashSet<String> = selected_uids
            .iter()
            .filter(|uid| !exact_selection_uids.contains(*uid))
            .filter(|uid| !uid_has_redirected_base_stats(uid))
            .filter_map(|uid| uid_core_key(uid))
            .collect();
        if let Some(paired) = class_data::paired_slot(&slot_str) {
            if let Some(p_uids) = selected_items.get(paired) {
                selected_identities.extend(p_uids.iter().map(|uid| uid_identity(uid)));
                if let Some(paired_items) = items_by_slot.get(paired) {
                    let paired_exact_selection_uids: HashSet<String> = paired_items
                        .iter()
                        .filter(|item| item.exact_selection_only && p_uids.contains(&item.uid))
                        .map(|item| item.uid.clone())
                        .collect();
                    selected_core_keys.extend(
                        p_uids
                            .iter()
                            .filter(|uid| !paired_exact_selection_uids.contains(*uid))
                            .filter(|uid| !uid_has_redirected_base_stats(uid))
                            .filter_map(|uid| uid_core_key(uid)),
                    );
                } else {
                    selected_core_keys.extend(
                        p_uids
                            .iter()
                            .filter(|uid| !uid_has_redirected_base_stats(uid))
                            .filter_map(|uid| uid_core_key(uid)),
                    );
                }
            }
        }

        let mut candidates = Vec::new();
        for item in slot_items {
            let uid = &item.uid;
            let identity = uid_identity(uid);
            let core_key = item_core_key(item);
            let bundle_id = item.global_affix_bundle_id.trim();
            if !bundle_id.is_empty()
                && bundle_anchor_slots
                    .get(bundle_id)
                    .is_some_and(|anchor| anchor != &slot_str)
            {
                continue;
            }
            if selected_uids.contains(uid)
                || selected_identities.contains(&identity)
                || (selected_core_keys.contains(&core_key)
                    && !item.simc_string.contains(",redirected_base_stats="))
            {
                candidates.push(item.clone());
            }
        }

        if let Some(eq) = slot_items
            .iter()
            .find(|it| it.origin == ItemOrigin::Equipped)
        {
            if !candidates
                .iter()
                .any(|c| c.item_id == eq.item_id && c.origin == ItemOrigin::Equipped)
            {
                candidates.insert(0, eq.clone());
            }
        }
        // A slot cannot stay empty, so its only item is always used.
        if candidates.iter().all(|item| item.leave_out) {
            for item in &mut candidates {
                item.leave_out = false;
            }
        }
        if !candidates.is_empty() {
            slot_item_lists.insert(slot_str, candidates);
        }
    }
    apply_armor_filtering(base_profile, &mut slot_item_lists);
    slot_item_lists
}

pub fn generate_cartesian_product(option_lists: &[&Vec<ResolvedItem>]) -> Vec<Vec<usize>> {
    let mut all = vec![vec![]];
    for opts in option_lists {
        let mut new = Vec::new();
        for combo in &all {
            for i in 0..opts.len() {
                let mut c = combo.clone();
                c.push(i);
                new.push(c);
            }
        }
        all = new;
    }
    all
}

pub fn filter_valid_combos(
    all_combos: &[Vec<usize>],
    varying_slots: &[String],
    option_lists: &[&Vec<ResolvedItem>],
    slot_item_lists: &HashMap<String, Vec<ResolvedItem>>,
    spec: &str,
    catalyst_charges: Option<u32>,
) -> Vec<HashMap<String, ResolvedItem>> {
    let mut valid = Vec::new();
    let mut seen = HashSet::new();
    let item_limit_category_cache = build_item_limit_category_cache(slot_item_lists);
    for indices in all_combos {
        let gear_set =
            build_gear_set_from_combo(indices, varying_slots, option_lists, slot_item_lists, spec);
        if is_valid_gear_set_with_cache(
            &gear_set,
            spec,
            catalyst_charges,
            &item_limit_category_cache,
        ) && !is_baseline_gear_set(&gear_set)
            && !has_left_out_item(&gear_set)
        {
            let key = gear_set_identity_key(&gear_set);
            if seen.insert(key) {
                valid.push(gear_set);
            }
        }
    }
    valid
}

fn visit_cartesian_product<F>(
    index: usize,
    indices: &mut Vec<usize>,
    option_lists: &[&Vec<ResolvedItem>],
    visit: &mut F,
) -> bool
where
    F: FnMut(&[usize]) -> bool,
{
    if index == option_lists.len() {
        return visit(indices);
    }

    for option_index in 0..option_lists[index].len() {
        indices.push(option_index);
        let should_stop = visit_cartesian_product(index + 1, indices, option_lists, visit);
        indices.pop();
        if should_stop {
            return true;
        }
    }
    false
}

pub struct LimitedComboResult {
    pub valid_combos: Vec<HashMap<String, ResolvedItem>>,
    pub exceeded_limit: bool,
}

pub fn filter_valid_combos_limited(
    varying_slots: &[String],
    option_lists: &[&Vec<ResolvedItem>],
    slot_item_lists: &HashMap<String, Vec<ResolvedItem>>,
    spec: &str,
    catalyst_charges: Option<u32>,
    max_valid_combos: usize,
) -> LimitedComboResult {
    let mut valid_combos = Vec::new();
    let mut indices = Vec::with_capacity(option_lists.len());
    let mut seen = HashSet::new();
    let item_limit_category_cache = build_item_limit_category_cache(slot_item_lists);
    let mut partial_state =
        PartialComboState::new(varying_slots, slot_item_lists, &item_limit_category_cache);
    let exceeded_limit = visit_cartesian_product_pruned(
        0,
        &mut indices,
        varying_slots,
        option_lists,
        &item_limit_category_cache,
        &mut partial_state,
        &mut |indices| {
            let gear_set = build_gear_set_from_combo(
                indices,
                varying_slots,
                option_lists,
                slot_item_lists,
                spec,
            );
            if is_valid_gear_set_with_cache(
                &gear_set,
                spec,
                catalyst_charges,
                &item_limit_category_cache,
            ) && !is_baseline_gear_set(&gear_set)
                && !has_left_out_item(&gear_set)
            {
                let key = gear_set_identity_key(&gear_set);
                if seen.insert(key) {
                    valid_combos.push(gear_set);
                    return valid_combos.len() > max_valid_combos;
                }
            }
            false
        },
    );

    LimitedComboResult {
        valid_combos,
        exceeded_limit,
    }
}

pub fn count_valid_combos(
    varying_slots: &[String],
    option_lists: &[&Vec<ResolvedItem>],
    slot_item_lists: &HashMap<String, Vec<ResolvedItem>>,
    spec: &str,
    catalyst_charges: Option<u32>,
) -> usize {
    let mut count: usize = 0;
    let mut indices = Vec::with_capacity(option_lists.len());
    let mut seen = HashSet::new();
    let item_limit_category_cache = build_item_limit_category_cache(slot_item_lists);
    let mut partial_state =
        PartialComboState::new(varying_slots, slot_item_lists, &item_limit_category_cache);
    visit_cartesian_product_pruned(
        0,
        &mut indices,
        varying_slots,
        option_lists,
        &item_limit_category_cache,
        &mut partial_state,
        &mut |indices| {
            let gear_set = build_gear_set_from_combo(
                indices,
                varying_slots,
                option_lists,
                slot_item_lists,
                spec,
            );
            if is_valid_gear_set_with_cache(
                &gear_set,
                spec,
                catalyst_charges,
                &item_limit_category_cache,
            ) && !is_baseline_gear_set(&gear_set)
                && !has_left_out_item(&gear_set)
            {
                let key = gear_set_identity_key(&gear_set);
                if seen.insert(key) {
                    count = count.saturating_add(1);
                }
            }
            false
        },
    );
    count
}

pub fn has_item_limit_only_blockers(
    varying_slots: &[String],
    option_lists: &[&Vec<ResolvedItem>],
    slot_item_lists: &HashMap<String, Vec<ResolvedItem>>,
    spec: &str,
    catalyst_charges: Option<u32>,
) -> bool {
    let mut indices = Vec::with_capacity(option_lists.len());
    let item_limit_category_cache = build_item_limit_category_cache(slot_item_lists);
    visit_cartesian_product(0, &mut indices, option_lists, &mut |indices| {
        let gear_set =
            build_gear_set_from_combo(indices, varying_slots, option_lists, slot_item_lists, spec);
        let passes_non_limit_checks = !has_left_out_item(&gear_set)
            && validation::validate_unique_equipped(&gear_set)
            && validation::validate_vault_constraint(&gear_set)
            && validation::validate_weapon_constraint(&gear_set, spec)
            && catalyst_charges
                .is_none_or(|c| validation::validate_catalyst_constraint(&gear_set, c));
        passes_non_limit_checks
            && !validation::validate_item_limits_with_cache(&gear_set, &item_limit_category_cache)
    })
}

fn build_item_limit_category_cache(
    slot_item_lists: &HashMap<String, Vec<ResolvedItem>>,
) -> HashMap<Vec<u64>, HashMap<u64, u64>> {
    let mut cache = HashMap::new();
    for items in slot_item_lists.values() {
        for item in items {
            cache
                .entry(item.bonus_ids.clone())
                .or_insert_with(|| game_data::get_item_limit_categories(&item.bonus_ids));
        }
    }
    cache
}

struct PartialComboState<'a> {
    items_by_slot: Vec<Option<&'a ResolvedItem>>,
    category_counts: HashMap<u64, u64>,
    category_limits: HashMap<u64, u64>,
}

impl<'a> PartialComboState<'a> {
    fn new(
        varying_slots: &[String],
        slot_item_lists: &'a HashMap<String, Vec<ResolvedItem>>,
        category_cache: &HashMap<Vec<u64>, HashMap<u64, u64>>,
    ) -> Self {
        let varying_slot_indexes: HashSet<usize> = varying_slots
            .iter()
            .filter_map(|slot| gear_slot_index(slot))
            .collect();
        let mut state = Self {
            items_by_slot: vec![None; GEAR_SLOTS.len()],
            category_counts: HashMap::new(),
            category_limits: HashMap::new(),
        };

        for (slot_index, slot) in GEAR_SLOTS.iter().enumerate() {
            if varying_slot_indexes.contains(&slot_index) || *slot == "off_hand" {
                continue;
            }
            let Some(items) = slot_item_lists.get(*slot) else {
                continue;
            };
            let item = items
                .iter()
                .find(|item| item.origin == ItemOrigin::Equipped)
                .unwrap_or(&items[0]);
            state.items_by_slot[slot_index] = Some(item);
            state.add_item_limit_categories(item, category_cache);
        }

        state
    }

    fn set_item(
        &mut self,
        slot: &str,
        item: &'a ResolvedItem,
        category_cache: &HashMap<Vec<u64>, HashMap<u64, u64>>,
    ) -> bool {
        let Some(slot_index) = gear_slot_index(slot) else {
            return true;
        };
        self.items_by_slot[slot_index] = Some(item);
        if slot != "off_hand" {
            self.add_item_limit_categories(item, category_cache);
        }
        // A two-hander can still take the place of an off hand, so that is only checked at the end.
        let left_out = item.leave_out && slot != "off_hand";
        !left_out && !self.has_unique_conflict() && !self.has_item_limit_conflict()
    }

    fn unset_item(
        &mut self,
        slot: &str,
        item: &'a ResolvedItem,
        category_cache: &HashMap<Vec<u64>, HashMap<u64, u64>>,
    ) {
        let Some(slot_index) = gear_slot_index(slot) else {
            return;
        };
        self.items_by_slot[slot_index] = None;
        if slot != "off_hand" {
            self.remove_item_limit_categories(item, category_cache);
        }
    }

    fn add_item_limit_categories(
        &mut self,
        item: &ResolvedItem,
        category_cache: &HashMap<Vec<u64>, HashMap<u64, u64>>,
    ) {
        if let Some(categories) = category_cache.get(&item.bonus_ids) {
            for (&category_id, &limit) in categories {
                *self.category_counts.entry(category_id).or_insert(0) += 1;
                self.category_limits.insert(category_id, limit);
            }
        }
    }

    fn remove_item_limit_categories(
        &mut self,
        item: &ResolvedItem,
        category_cache: &HashMap<Vec<u64>, HashMap<u64, u64>>,
    ) {
        if let Some(categories) = category_cache.get(&item.bonus_ids) {
            for &category_id in categories.keys() {
                let Some(count) = self.category_counts.get_mut(&category_id) else {
                    continue;
                };
                *count = count.saturating_sub(1);
                if *count == 0 {
                    self.category_counts.remove(&category_id);
                    self.category_limits.remove(&category_id);
                }
            }
        }
    }

    fn has_unique_conflict(&self) -> bool {
        UNIQUE_SLOT_PAIRS.iter().any(|(slot1, slot2)| {
            let item1 = self.items_by_slot[gear_slot_index(slot1).unwrap()];
            let item2 = self.items_by_slot[gear_slot_index(slot2).unwrap()];
            item1.is_some_and(|item1| {
                item2.is_some_and(|item2| item1.item_id != 0 && item1.item_id == item2.item_id)
            })
        })
    }

    fn has_item_limit_conflict(&self) -> bool {
        self.category_counts.iter().any(|(category_id, count)| {
            self.category_limits
                .get(category_id)
                .is_some_and(|limit| count > limit)
        })
    }
}

fn gear_slot_index(slot: &str) -> Option<usize> {
    GEAR_SLOTS.iter().position(|candidate| *candidate == slot)
}

fn visit_cartesian_product_pruned<'a, F>(
    index: usize,
    indices: &mut Vec<usize>,
    varying_slots: &[String],
    option_lists: &[&'a Vec<ResolvedItem>],
    category_cache: &HashMap<Vec<u64>, HashMap<u64, u64>>,
    partial_state: &mut PartialComboState<'a>,
    visit: &mut F,
) -> bool
where
    F: FnMut(&[usize]) -> bool,
{
    if index == option_lists.len() {
        return visit(indices);
    }

    let slot = &varying_slots[index];
    for option_index in 0..option_lists[index].len() {
        let item = &option_lists[index][option_index];
        indices.push(option_index);
        let can_descend = partial_state.set_item(slot, item, category_cache);
        let should_stop = can_descend
            && visit_cartesian_product_pruned(
                index + 1,
                indices,
                varying_slots,
                option_lists,
                category_cache,
                partial_state,
                visit,
            );
        partial_state.unset_item(slot, item, category_cache);
        indices.pop();
        if should_stop {
            return true;
        }
    }
    false
}

pub fn build_gear_set_from_combo(
    indices: &[usize],
    varying_slots: &[String],
    option_lists: &[&Vec<ResolvedItem>],
    slot_item_lists: &HashMap<String, Vec<ResolvedItem>>,
    spec: &str,
) -> HashMap<String, ResolvedItem> {
    let mut gear_set = HashMap::new();
    for slot in GEAR_SLOTS {
        let s_str = slot.to_string();
        if let Some(items) = slot_item_lists.get(&s_str) {
            let d = items
                .iter()
                .find(|it| it.origin == ItemOrigin::Equipped)
                .unwrap_or(&items[0]);
            gear_set.insert(s_str, d.clone());
        }
    }
    for (i, slot) in varying_slots.iter().enumerate() {
        gear_set.insert(slot.clone(), option_lists[i][indices[i]].clone());
    }
    if let Some(bundle_id) = active_global_affix_bundle_id(&gear_set).map(str::to_string) {
        for slot in GEAR_SLOTS {
            let s_str = slot.to_string();
            let Some(items) = slot_item_lists.get(&s_str) else {
                continue;
            };
            let Some(current_item) = gear_set.get(&s_str) else {
                continue;
            };
            let current_identity = bundle_item_identity(current_item);
            if let Some(bundle_item) = items.iter().find(|item| {
                item.global_affix_bundle_id.trim() == bundle_id.as_str()
                    && bundle_item_identity(item) == current_identity
            }) {
                gear_set.insert(s_str, bundle_item.clone());
            }
        }
    }
    if validation::main_hand_is_two_hand(&gear_set, spec) {
        gear_set.remove("off_hand");
    }
    gear_set
}

pub fn is_valid_gear_set(
    gs: &HashMap<String, ResolvedItem>,
    spec: &str,
    catalyst: Option<u32>,
) -> bool {
    validation::validate_unique_equipped(gs)
        && validation::validate_vault_constraint(gs)
        && validation::validate_weapon_constraint(gs, spec)
        && validation::validate_item_limits(gs)
        && validate_global_affix_bundle(gs)
        && catalyst.is_none_or(|c| validation::validate_catalyst_constraint(gs, c))
}

fn is_valid_gear_set_with_cache(
    gs: &HashMap<String, ResolvedItem>,
    spec: &str,
    catalyst: Option<u32>,
    item_limit_category_cache: &HashMap<Vec<u64>, HashMap<u64, u64>>,
) -> bool {
    validation::validate_unique_equipped(gs)
        && validation::validate_vault_constraint(gs)
        && validation::validate_weapon_constraint(gs, spec)
        && validation::validate_item_limits_with_cache(gs, item_limit_category_cache)
        && validate_global_affix_bundle(gs)
        && catalyst.is_none_or(|c| validation::validate_catalyst_constraint(gs, c))
}

fn validate_global_affix_bundle(gs: &HashMap<String, ResolvedItem>) -> bool {
    let mut seen_bundle: Option<&str> = None;
    for item in gs.values() {
        let bundle_id = item.global_affix_bundle_id.trim();
        if bundle_id.is_empty() {
            continue;
        }
        match seen_bundle {
            Some(existing) if existing != bundle_id => return false,
            Some(_) => {}
            None => seen_bundle = Some(bundle_id),
        }
    }
    true
}

fn global_affix_bundle_anchor_slots(
    items_by_slot: &HashMap<String, Vec<ResolvedItem>>,
) -> HashMap<String, String> {
    let mut anchors = HashMap::new();
    for slot in GEAR_SLOTS {
        let slot_str = slot.to_string();
        let Some(items) = items_by_slot.get(&slot_str) else {
            continue;
        };
        for item in items {
            let bundle_id = item.global_affix_bundle_id.trim();
            if bundle_id.is_empty() {
                continue;
            }
            anchors
                .entry(bundle_id.to_string())
                .or_insert_with(|| slot_str.clone());
        }
    }
    anchors
}

fn active_global_affix_bundle_id(gs: &HashMap<String, ResolvedItem>) -> Option<&str> {
    gs.values().find_map(|item| {
        let bundle_id = item.global_affix_bundle_id.trim();
        if bundle_id.is_empty() {
            None
        } else {
            Some(bundle_id)
        }
    })
}

fn has_left_out_item(gs: &HashMap<String, ResolvedItem>) -> bool {
    gs.values().any(|item| item.leave_out)
}

pub fn is_baseline_gear_set(gs: &HashMap<String, ResolvedItem>) -> bool {
    GEAR_SLOTS.iter().all(|slot| {
        gs.get(*slot)
            .is_none_or(|i| i.origin == ItemOrigin::Equipped)
    })
}

pub fn gear_set_identity_key(gs: &HashMap<String, ResolvedItem>) -> String {
    let mut parts: Vec<String> = Vec::new();

    // Group paired slots together to make identity position-independent
    let mut finger_items: Vec<String> = Vec::new();
    let mut trinket_items: Vec<String> = Vec::new();

    for slot in GEAR_SLOTS {
        if let Some(i) = gs.get(*slot) {
            let mut bids = i.bonus_ids.clone();
            bids.sort();
            let b_key = bids
                .iter()
                .map(|b| b.to_string())
                .collect::<Vec<_>>()
                .join(":");
            let item_key = format!(
                "{}:{}:i{}:e{}:g{}",
                i.item_id, b_key, i.ilevel, i.enchant_id, i.gem_id
            );

            match *slot {
                "finger1" | "finger2" => finger_items.push(item_key),
                "trinket1" | "trinket2" => trinket_items.push(item_key),
                _ => parts.push(format!("{}={}", slot, item_key)),
            }
        } else {
            match *slot {
                "finger1" | "finger2" => finger_items.push("none".to_string()),
                "trinket1" | "trinket2" => trinket_items.push("none".to_string()),
                _ => parts.push(format!("{}=none", slot)),
            }
        }
    }

    finger_items.sort();
    trinket_items.sort();

    parts.push(format!("finger={}", finger_items.join(",")));
    parts.push(format!("trinket={}", trinket_items.join(",")));

    parts.sort();
    parts.join("|")
}

fn apply_armor_filtering(profile: &str, slot_item_lists: &mut HashMap<String, Vec<ResolvedItem>>) {
    if let Some(class) = class_data::detect_class(profile) {
        if let Some(max) = class_data::class_max_armor(class.as_str()) {
            for slot in ARMOR_SLOTS {
                let s_str = slot.to_string();
                if let Some(items) = slot_item_lists.get_mut(&s_str) {
                    items.retain(|i| {
                        if i.origin == ItemOrigin::Equipped {
                            return true;
                        }
                        if i.item_id == 0 {
                            return true;
                        }
                        game_data::get_item_armor_subclass(i.item_id)
                            .is_none_or(|s| s <= max || s == 0)
                    });
                }
            }
        }
    }
}

pub fn uid_identity(uid: &str) -> String {
    uid.rsplit_once(':')
        .map(|(prefix, _)| prefix.to_string())
        .unwrap_or_else(|| uid.to_string())
}

fn uid_has_redirected_base_stats(uid: &str) -> bool {
    uid.split(':').any(|part| {
        part.strip_prefix('r')
            .is_some_and(|id| !id.is_empty() && id.chars().all(|ch| ch.is_ascii_digit()))
    })
}

fn uid_core_key(uid: &str) -> Option<String> {
    let parts: Vec<&str> = uid.split(':').collect();
    let item_id = parts.first()?.parse::<u64>().ok()?;
    let origin = parts
        .iter()
        .copied()
        .find(|part| matches!(*part, "equipped" | "bags" | "vault"))?;
    Some(format!("{}:{}", item_id, origin))
}

fn item_core_key(item: &ResolvedItem) -> String {
    format!("{}:{}", item.item_id, item.origin.as_str())
}

fn bundle_item_identity(item: &ResolvedItem) -> String {
    let mut bonus_ids = item.bonus_ids.clone();
    bonus_ids.sort();
    let bonus_key = bonus_ids
        .iter()
        .map(|bonus_id| bonus_id.to_string())
        .collect::<Vec<_>>()
        .join(":");
    format!("{}:{}:{}", item.item_id, bonus_key, item.ilevel)
}

pub struct UpgradeCombo {
    pub choices: Vec<(String, usize)>,
}
pub struct UpgradeDfsCtx<'a> {
    pub slots: &'a [String],
    pub options: &'a HashMap<String, Vec<Value>>,
    pub budget: &'a HashMap<u64, u64>,
    pub limit: usize,
    pub best_spend: u64,
    pub retained: Vec<UpgradeCombo>,
    pub spent: HashMap<u64, u64>,
    pub current: Vec<(String, usize)>,
    pub retain_all: bool,
    pub count_only: bool,
    pub count: usize,
}

impl UpgradeDfsCtx<'_> {
    fn within_budget(&self, cost: &HashMap<u64, u64>) -> bool {
        cost.iter().all(|(cid, amount)| {
            self.spent.get(cid).copied().unwrap_or(0) + amount
                <= self.budget.get(cid).copied().unwrap_or(0)
        })
    }

    pub fn dfs(&mut self, idx: usize) {
        if idx == self.slots.len() {
            if self.count_only {
                let is_baseline = self.current.iter().all(|(_, choice)| *choice == 0);
                if self.retain_all {
                    if !is_baseline {
                        self.count = self.count.saturating_add(1);
                    }
                } else {
                    let total: u64 = self.spent.values().sum();
                    if total > self.best_spend {
                        self.best_spend = total;
                        self.count = 0;
                    }
                    if total == self.best_spend && !is_baseline {
                        self.count = self.count.saturating_add(1);
                    }
                }
                return;
            }
            if self.retain_all {
                self.retained.push(UpgradeCombo {
                    choices: self.current.clone(),
                });
            } else {
                let total: u64 = self.spent.values().sum();
                if total > self.best_spend {
                    self.best_spend = total;
                    self.retained.clear();
                }
                if total >= self.best_spend {
                    self.retained.push(UpgradeCombo {
                        choices: self.current.clone(),
                    });
                }
            }
            return;
        }

        let slot = self.slots[idx].clone();
        let slot_opts = self.options.get(&slot).unwrap();

        self.current.push((slot.clone(), 0));
        self.dfs(idx + 1);
        self.current.pop();

        for (i, opt) in slot_opts.iter().enumerate() {
            let costs: HashMap<u64, u64> = opt
                .get("upgrade_costs")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();
            if !self.within_budget(&costs) {
                continue;
            }
            for (cid, amount) in &costs {
                *self.spent.entry(*cid).or_insert(0) += amount;
            }
            self.current.push((slot.clone(), i + 1));
            self.dfs(idx + 1);
            self.current.pop();
            for (cid, amount) in &costs {
                let e = self.spent.entry(*cid).or_insert(0);
                *e = e.saturating_sub(*amount);
            }
            if !self.count_only && self.retained.len() > self.limit * 2 {
                return;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn make_item(
        uid: &str,
        slot: &str,
        item_id: u64,
        origin: ItemOrigin,
        enchant_id: u64,
        gem_id: u64,
        bundle_id: &str,
    ) -> ResolvedItem {
        ResolvedItem {
            uid: uid.to_string(),
            slot: slot.to_string(),
            item_id,
            origin,
            enchant_id,
            gem_id,
            global_affix_bundle_id: bundle_id.to_string(),
            quality: 4,
            sockets: if gem_id > 0 { 1 } else { 0 },
            ..ResolvedItem::default()
        }
    }

    #[test]
    fn global_affix_bundles_keep_distinct_ring_pairings() {
        let platinum = make_item(
            "plat-eq",
            "finger1",
            1001,
            ItemOrigin::Equipped,
            501,
            701,
            "",
        );
        let loa = make_item(
            "loa-eq",
            "finger2",
            1002,
            ItemOrigin::Equipped,
            502,
            702,
            "",
        );

        let mut finger1_items = vec![
            platinum.clone(),
            make_item("loa-alt", "finger2", 1002, ItemOrigin::Bags, 502, 702, ""),
        ];
        let mut finger2_items = vec![
            loa.clone(),
            make_item("plat-alt", "finger1", 1001, ItemOrigin::Bags, 501, 701, ""),
        ];

        let mut bundle_index = 1;
        for enchant_id in [601_u64, 602, 603] {
            for gem_id in [801_u64, 802, 803] {
                let bundle_id = bundle_index.to_string();
                let purloined_variant = make_item(
                    &format!("purloined-{bundle_id}"),
                    "finger2",
                    1003,
                    ItemOrigin::Bags,
                    enchant_id,
                    gem_id,
                    &bundle_id,
                );
                finger2_items.push(purloined_variant.clone());
                finger1_items.push(purloined_variant);
                bundle_index += 1;
            }
        }

        let slot_item_lists = HashMap::from([
            ("finger1".to_string(), finger1_items),
            ("finger2".to_string(), finger2_items),
        ]);
        let varying_slots = vec!["finger1".to_string(), "finger2".to_string()];
        let option_lists = vec![
            slot_item_lists.get("finger1").unwrap(),
            slot_item_lists.get("finger2").unwrap(),
        ];
        let all_combos = generate_cartesian_product(&option_lists);
        let valid = filter_valid_combos(
            &all_combos,
            &varying_slots,
            &option_lists,
            &slot_item_lists,
            "arcane",
            None,
        );

        assert_eq!(valid.len(), 19);
    }

    #[test]
    fn cartesian_product_generates_expected_shape() {
        let head = vec![
            make_item("h-eq", "head", 1, ItemOrigin::Equipped, 0, 0, ""),
            make_item("h-alt", "head", 2, ItemOrigin::Bags, 0, 0, ""),
        ];
        let neck = vec![
            make_item("n-eq", "neck", 10, ItemOrigin::Equipped, 0, 0, ""),
            make_item("n-alt", "neck", 11, ItemOrigin::Bags, 0, 0, ""),
            make_item("n-alt2", "neck", 12, ItemOrigin::Bags, 0, 0, ""),
        ];
        let options = vec![&head, &neck];
        let product = generate_cartesian_product(&options);
        assert_eq!(product.len(), 6);
        assert!(product.iter().all(|combo| combo.len() == 2));
    }

    #[test]
    fn limited_filter_stops_after_valid_combo_limit() {
        let head = vec![
            make_item("h-eq", "head", 1, ItemOrigin::Equipped, 0, 0, ""),
            make_item("h-alt", "head", 2, ItemOrigin::Bags, 0, 0, ""),
            make_item("h-alt2", "head", 3, ItemOrigin::Bags, 0, 0, ""),
        ];
        let neck = vec![
            make_item("n-eq", "neck", 10, ItemOrigin::Equipped, 0, 0, ""),
            make_item("n-alt", "neck", 11, ItemOrigin::Bags, 0, 0, ""),
            make_item("n-alt2", "neck", 12, ItemOrigin::Bags, 0, 0, ""),
        ];
        let slot_item_lists =
            HashMap::from([("head".to_string(), head), ("neck".to_string(), neck)]);
        let varying_slots = vec!["head".to_string(), "neck".to_string()];
        let option_lists = vec![
            slot_item_lists.get("head").unwrap(),
            slot_item_lists.get("neck").unwrap(),
        ];

        let result = filter_valid_combos_limited(
            &varying_slots,
            &option_lists,
            &slot_item_lists,
            "arcane",
            None,
            2,
        );

        assert!(result.exceeded_limit);
        assert_eq!(result.valid_combos.len(), 3);
    }

    #[test]
    fn limited_filter_prunes_duplicate_unique_equipped_pairs() {
        let finger1 = vec![
            make_item("f1-eq", "finger1", 101, ItemOrigin::Equipped, 0, 0, ""),
            make_item("f1-alt", "finger1", 201, ItemOrigin::Bags, 0, 0, ""),
        ];
        let finger2 = vec![
            make_item("f2-eq", "finger2", 102, ItemOrigin::Equipped, 0, 0, ""),
            make_item("f2-alt", "finger2", 201, ItemOrigin::Bags, 0, 0, ""),
        ];
        let slot_item_lists = HashMap::from([
            ("finger1".to_string(), finger1),
            ("finger2".to_string(), finger2),
        ]);
        let varying_slots = vec!["finger1".to_string(), "finger2".to_string()];
        let option_lists = vec![
            slot_item_lists.get("finger1").unwrap(),
            slot_item_lists.get("finger2").unwrap(),
        ];

        let result = filter_valid_combos_limited(
            &varying_slots,
            &option_lists,
            &slot_item_lists,
            "arcane",
            None,
            10,
        );

        assert!(!result.exceeded_limit);
        assert_eq!(result.valid_combos.len(), 2);
    }

    #[test]
    fn baseline_gear_set_detection_works() {
        let mut gs = HashMap::new();
        gs.insert(
            "head".to_string(),
            make_item("h-eq", "head", 1, ItemOrigin::Equipped, 0, 0, ""),
        );
        assert!(is_baseline_gear_set(&gs));

        gs.insert(
            "neck".to_string(),
            make_item("n-bag", "neck", 2, ItemOrigin::Bags, 0, 0, ""),
        );
        assert!(!is_baseline_gear_set(&gs));
    }

    #[test]
    fn gear_set_identity_is_position_independent_for_rings_and_trinkets() {
        let ring_a = make_item("r1", "finger1", 101, ItemOrigin::Bags, 0, 0, "");
        let ring_b = make_item("r2", "finger2", 102, ItemOrigin::Bags, 0, 0, "");
        let trinket_a = make_item("t1", "trinket1", 201, ItemOrigin::Bags, 0, 0, "");
        let trinket_b = make_item("t2", "trinket2", 202, ItemOrigin::Bags, 0, 0, "");

        let mut left = HashMap::new();
        left.insert("finger1".to_string(), ring_a.clone());
        left.insert("finger2".to_string(), ring_b.clone());
        left.insert("trinket1".to_string(), trinket_a.clone());
        left.insert("trinket2".to_string(), trinket_b.clone());

        let mut right = HashMap::new();
        right.insert("finger1".to_string(), ring_b);
        right.insert("finger2".to_string(), ring_a);
        right.insert("trinket1".to_string(), trinket_b);
        right.insert("trinket2".to_string(), trinket_a);

        assert_eq!(gear_set_identity_key(&left), gear_set_identity_key(&right));
    }

    #[test]
    fn global_affix_bundle_validation_rejects_mixed_bundle_ids() {
        let mut gs = HashMap::new();
        gs.insert(
            "head".to_string(),
            make_item("a", "head", 1, ItemOrigin::Bags, 0, 0, "bundle-a"),
        );
        gs.insert(
            "neck".to_string(),
            make_item("b", "neck", 2, ItemOrigin::Bags, 0, 0, "bundle-b"),
        );
        assert!(!validate_global_affix_bundle(&gs));

        gs.insert(
            "neck".to_string(),
            make_item("b2", "neck", 2, ItemOrigin::Bags, 0, 0, "bundle-a"),
        );
        assert!(validate_global_affix_bundle(&gs));
    }

    fn find_two_hand_item_id() -> Option<u64> {
        (1_u64..=450_000_u64).find(|&item_id| game_data::get_inventory_type(item_id) == Some(17))
    }

    #[test]
    fn build_gear_set_removes_offhand_for_two_hand_main_hand() {
        let Some(two_hand_id) = find_two_hand_item_id() else {
            // Test environments without loaded item-db weapon inventory metadata
            // cannot validate this path deterministically.
            return;
        };
        let off_hand_id = 1_u64;

        let slot_item_lists = HashMap::from([
            (
                "main_hand".to_string(),
                vec![make_item(
                    "mh-eq",
                    "main_hand",
                    two_hand_id,
                    ItemOrigin::Equipped,
                    0,
                    0,
                    "",
                )],
            ),
            (
                "off_hand".to_string(),
                vec![make_item(
                    "oh-eq",
                    "off_hand",
                    off_hand_id,
                    ItemOrigin::Equipped,
                    0,
                    0,
                    "",
                )],
            ),
        ]);
        let varying_slots: Vec<String> = Vec::new();
        let option_lists: Vec<&Vec<ResolvedItem>> = Vec::new();
        let combo: Vec<usize> = Vec::new();

        let built = build_gear_set_from_combo(
            &combo,
            &varying_slots,
            &option_lists,
            &slot_item_lists,
            "arcane",
        );
        assert!(!built.contains_key("off_hand"));

        let mut invalid = HashMap::new();
        invalid.insert(
            "main_hand".to_string(),
            make_item(
                "mh-eq",
                "main_hand",
                two_hand_id,
                ItemOrigin::Equipped,
                0,
                0,
                "",
            ),
        );
        invalid.insert(
            "off_hand".to_string(),
            make_item("oh", "off_hand", off_hand_id, ItemOrigin::Bags, 0, 0, ""),
        );
        assert!(!validation::validate_weapon_constraint(&invalid, "arcane"));
    }

    fn run_upgrade_dfs<'a>(
        slots: &'a [String],
        options: &'a HashMap<String, Vec<Value>>,
        budget: &'a HashMap<u64, u64>,
        limit: usize,
        retain_all: bool,
    ) -> UpgradeDfsCtx<'a> {
        let mut ctx = UpgradeDfsCtx {
            slots,
            options,
            budget,
            limit,
            best_spend: 0,
            retained: Vec::new(),
            spent: HashMap::new(),
            current: Vec::new(),
            retain_all,
            count_only: false,
            count: 0,
        };
        ctx.dfs(0);
        ctx
    }

    fn total_spent_for_choice(
        choice: &[(String, usize)],
        options: &HashMap<String, Vec<Value>>,
    ) -> HashMap<u64, u64> {
        let mut totals = HashMap::new();
        for (slot, idx) in choice {
            if *idx == 0 {
                continue;
            }
            if let Some(opt) = options.get(slot).and_then(|opts| opts.get(*idx - 1)) {
                let costs: HashMap<u64, u64> = opt
                    .get("upgrade_costs")
                    .and_then(|v| serde_json::from_value(v.clone()).ok())
                    .unwrap_or_default();
                for (currency_id, amount) in costs {
                    *totals.entry(currency_id).or_insert(0) += amount;
                }
            }
        }
        totals
    }

    #[test]
    fn upgrade_dfs_respects_multi_currency_budget() {
        let slots = vec!["head".to_string()];
        let options = HashMap::from([(
            "head".to_string(),
            vec![
                json!({"upgrade_costs": {"3008": 8, "3009": 1}}),
                json!({"upgrade_costs": {"3008": 4, "3009": 2}}),
            ],
        )]);
        let budget = HashMap::from([(3008_u64, 5_u64), (3009_u64, 3_u64)]);
        let ctx = run_upgrade_dfs(&slots, &options, &budget, 20, true);

        assert!(ctx.retained.iter().any(|combo| combo
            .choices
            .iter()
            .any(|(slot, idx)| slot == "head" && *idx == 2)));
        assert!(!ctx.retained.iter().any(|combo| combo
            .choices
            .iter()
            .any(|(slot, idx)| slot == "head" && *idx == 1)));
    }

    #[test]
    fn upgrade_dfs_keeps_only_best_spend_when_retain_all_disabled() {
        let slots = vec!["head".to_string(), "chest".to_string()];
        let options = HashMap::from([
            (
                "head".to_string(),
                vec![
                    json!({"upgrade_costs": {"3008": 2}}),
                    json!({"upgrade_costs": {"3008": 5}}),
                ],
            ),
            (
                "chest".to_string(),
                vec![json!({"upgrade_costs": {"3008": 3}})],
            ),
        ]);
        let budget = HashMap::from([(3008_u64, 5_u64)]);

        let ctx = run_upgrade_dfs(&slots, &options, &budget, 40, false);
        assert_eq!(ctx.best_spend, 5);
        assert!(!ctx.retained.is_empty());

        for retained in &ctx.retained {
            let total: u64 = total_spent_for_choice(&retained.choices, &options)
                .values()
                .copied()
                .sum();
            assert_eq!(total, 5);
        }
    }

    #[test]
    fn upgrade_dfs_retain_all_includes_all_budget_valid_paths() {
        let slots = vec!["head".to_string()];
        let options = HashMap::from([(
            "head".to_string(),
            vec![
                json!({"upgrade_costs": {"3008": 1}}),
                json!({"upgrade_costs": {"3008": 2}}),
            ],
        )]);
        let budget = HashMap::from([(3008_u64, 10_u64)]);

        let ctx = run_upgrade_dfs(&slots, &options, &budget, 20, true);
        assert_eq!(ctx.retained.len(), 3);
    }

    #[test]
    fn upgrade_dfs_stops_early_when_limit_guard_is_hit() {
        let slots = vec!["head".to_string(), "chest".to_string(), "legs".to_string()];
        let options = HashMap::from([
            (
                "head".to_string(),
                vec![
                    json!({"upgrade_costs": {"3008": 1}}),
                    json!({"upgrade_costs": {"3008": 1}}),
                    json!({"upgrade_costs": {"3008": 1}}),
                    json!({"upgrade_costs": {"3008": 1}}),
                ],
            ),
            (
                "chest".to_string(),
                vec![
                    json!({"upgrade_costs": {"3008": 1}}),
                    json!({"upgrade_costs": {"3008": 1}}),
                    json!({"upgrade_costs": {"3008": 1}}),
                    json!({"upgrade_costs": {"3008": 1}}),
                ],
            ),
            (
                "legs".to_string(),
                vec![
                    json!({"upgrade_costs": {"3008": 1}}),
                    json!({"upgrade_costs": {"3008": 1}}),
                    json!({"upgrade_costs": {"3008": 1}}),
                    json!({"upgrade_costs": {"3008": 1}}),
                ],
            ),
        ]);
        let budget = HashMap::from([(3008_u64, 99_u64)]);

        let ctx = run_upgrade_dfs(&slots, &options, &budget, 1, true);
        assert!(ctx.retained.len() < 125);
    }
}
