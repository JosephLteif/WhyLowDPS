use super::*;
use crate::trinket_scout::{
    build_pairs, every_pair, pair_count, profileset_lines, PairTrinket, ScoutPlan,
    MAX_PAIRED_TRINKETS,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub(super) enum TrinketRolePool {
    Dps,
    Tank,
    Healer,
}

pub(super) fn spec_id_to_role_pool(spec_id: u64) -> TrinketRolePool {
    match spec_id {
        66 | 73 | 104 | 250 | 268 | 581 => TrinketRolePool::Tank,
        65 | 105 | 257 | 264 | 270 | 1468 => TrinketRolePool::Healer,
        _ => TrinketRolePool::Dps,
    }
}

fn class_id_supports_role_pool(class_id: u64, role: TrinketRolePool) -> bool {
    match class_id {
        1 => matches!(role, TrinketRolePool::Dps | TrinketRolePool::Tank),
        2 => true,
        3 => matches!(role, TrinketRolePool::Dps),
        4 => matches!(role, TrinketRolePool::Dps),
        5 => matches!(role, TrinketRolePool::Dps | TrinketRolePool::Healer),
        6 => matches!(role, TrinketRolePool::Dps | TrinketRolePool::Tank),
        7 => matches!(role, TrinketRolePool::Dps | TrinketRolePool::Healer),
        8 => matches!(role, TrinketRolePool::Dps),
        9 => matches!(role, TrinketRolePool::Dps),
        10 => true,
        11 => true,
        12 => matches!(role, TrinketRolePool::Dps | TrinketRolePool::Tank),
        13 => matches!(role, TrinketRolePool::Dps | TrinketRolePool::Healer),
        _ => true,
    }
}

pub(super) fn selected_heatmap_role_pools(
    role_pools: &str,
    active_spec_id: Option<u64>,
) -> HashSet<TrinketRolePool> {
    let mut explicit: HashSet<TrinketRolePool> = HashSet::new();
    let mut has_auto = false;
    for token in role_pools.split(',') {
        match token.trim().to_lowercase().as_str() {
            "all" | "any" => {
                explicit.insert(TrinketRolePool::Dps);
                explicit.insert(TrinketRolePool::Tank);
                explicit.insert(TrinketRolePool::Healer);
            }
            "dps" => {
                explicit.insert(TrinketRolePool::Dps);
            }
            "tank" => {
                explicit.insert(TrinketRolePool::Tank);
            }
            "healer" | "heal" => {
                explicit.insert(TrinketRolePool::Healer);
            }
            "auto" | "" => {
                has_auto = true;
            }
            _ => {}
        }
    }
    if !explicit.is_empty() {
        return explicit;
    }
    if has_auto {
        return HashSet::from([spec_id_to_role_pool(active_spec_id.unwrap_or(0))]);
    }
    HashSet::from([
        TrinketRolePool::Dps,
        TrinketRolePool::Tank,
        TrinketRolePool::Healer,
    ])
}

pub(super) fn mplus_rotation_instance_ids() -> HashSet<i64> {
    crate::item_db::instances()
        .into_iter()
        .find(|inst| inst.get("id").and_then(|v| v.as_i64()) == Some(-1))
        .and_then(|inst| inst.get("encounters").and_then(|v| v.as_array()).cloned())
        .unwrap_or_default()
        .into_iter()
        .filter_map(|e| e.get("id").and_then(|v| v.as_i64()))
        .collect()
}

pub(super) fn item_has_mplus_rotation_source(
    item: &crate::types::GameItem,
    mplus_ids: &HashSet<i64>,
) -> bool {
    item.sources.as_ref().is_some_and(|sources| {
        sources.iter().any(|src| {
            src.instance_id == Some(-1)
                || src.instance_id.is_some_and(|iid| mplus_ids.contains(&iid))
        })
    })
}

pub(super) fn item_specs_match_role_pools(
    specs: &[u64],
    selected_pools: &HashSet<TrinketRolePool>,
) -> bool {
    if selected_pools.is_empty() || specs.is_empty() {
        return true;
    }

    let spec_entries: Vec<u64> = specs.iter().copied().filter(|id| *id > 13).collect();
    if !spec_entries.is_empty() {
        return spec_entries
            .iter()
            .any(|sid| selected_pools.contains(&spec_id_to_role_pool(*sid)));
    }

    let known_class_ids = crate::types::class_data::known_wow_class_ids();
    let class_entries: Vec<u64> = specs
        .iter()
        .copied()
        .filter(|id| (*id >= 1 && *id <= 13) || known_class_ids.contains(id))
        .collect();
    if class_entries.is_empty() {
        return true;
    }

    class_entries.iter().any(|class_id| {
        selected_pools
            .iter()
            .any(|pool| class_id_supports_role_pool(*class_id, *pool))
    })
}

pub(super) fn item_specs_match_active_spec(
    specs: &[u64],
    active_spec_id: Option<u64>,
    ignore_spec_restrictions: bool,
) -> bool {
    if ignore_spec_restrictions {
        return true;
    }
    if specs.is_empty() {
        return true;
    }
    let spec_entries: Vec<u64> = specs.iter().copied().filter(|id| *id > 13).collect();
    if !spec_entries.is_empty() {
        return active_spec_id.is_some_and(|id| spec_entries.contains(&id));
    }

    let known_class_ids = crate::types::class_data::known_wow_class_ids();
    let class_entries: Vec<u64> = specs
        .iter()
        .copied()
        .filter(|id| (*id >= 1 && *id <= 13) || known_class_ids.contains(id))
        .collect();
    if class_entries.is_empty() {
        return true;
    }

    active_spec_id.is_some_and(|sid| {
        crate::types::class_data::spec_id_to_wow_class_id(sid)
            .is_some_and(|cid| class_entries.contains(&cid))
    })
}

pub(super) fn trinket_json_matches_active_spec(
    trinket: &Value,
    active_spec_id: Option<u64>,
    ignore_spec_restrictions: bool,
    selected_role_pools: &HashSet<TrinketRolePool>,
) -> bool {
    let Some(specs) = trinket.get("specs").and_then(|v| v.as_array()) else {
        return true;
    };
    if specs.is_empty() {
        return true;
    }
    let parsed_specs: Vec<u64> = specs.iter().filter_map(|v| v.as_u64()).collect();
    if parsed_specs.len() != specs.len() {
        return true;
    }
    item_specs_match_active_spec(&parsed_specs, active_spec_id, ignore_spec_restrictions)
        && item_specs_match_role_pools(&parsed_specs, selected_role_pools)
}

pub(super) fn item_id_matches_active_spec(
    item_id: u64,
    active_spec_id: Option<u64>,
    ignore_spec_restrictions: bool,
) -> bool {
    if ignore_spec_restrictions {
        return true;
    }
    let Some(raw) = crate::item_db::get_raw_item(item_id) else {
        return true;
    };
    let item_specs = raw.restriction_ids();
    item_specs_match_active_spec(&item_specs, active_spec_id, ignore_spec_restrictions)
}

pub(super) fn item_id_matches_active_spec_with_lookup(
    item_id: u64,
    active_spec_id: Option<u64>,
    drop_specs_by_item: &HashMap<u64, Vec<u64>>,
    ignore_spec_restrictions: bool,
    selected_role_pools: &HashSet<TrinketRolePool>,
) -> bool {
    if let Some(specs) = drop_specs_by_item.get(&item_id) {
        return item_specs_match_active_spec(specs, active_spec_id, ignore_spec_restrictions)
            && item_specs_match_role_pools(specs, selected_role_pools);
    }
    item_id_matches_active_spec(item_id, active_spec_id, ignore_spec_restrictions)
}

pub(super) fn selected_heatmap_source_types(scope: &str) -> Vec<&'static str> {
    let mut picked: HashSet<&'static str> = HashSet::new();
    for token in scope.split(',') {
        match token.trim().to_lowercase().as_str() {
            "all" => {
                picked.insert("raid");
                picked.insert("dungeon");
                picked.insert("mythic0");
                picked.insert("delve");
                picked.insert("pvp");
                picked.insert("profession");
            }
            "raid" | "raids" => {
                picked.insert("raid");
            }
            "dungeon" | "dungeons" => {
                picked.insert("dungeon");
            }
            "mythic0" => {
                picked.insert("mythic0");
            }
            "delve" | "delves" => {
                picked.insert("delve");
            }
            "pvp" => {
                picked.insert("pvp");
            }
            "profession" | "professions" => {
                picked.insert("profession");
            }
            _ => {}
        }
    }
    if picked.is_empty() {
        picked.insert("raid");
        picked.insert("dungeon");
        picked.insert("mythic0");
        picked.insert("delve");
        picked.insert("pvp");
        picked.insert("profession");
    }
    let mut out: Vec<&'static str> = picked.into_iter().collect();
    out.sort_unstable();
    out
}

fn normalized_target_ilevel(target_ilevel: i64) -> i64 {
    if target_ilevel > 0 {
        target_ilevel
    } else {
        289
    }
}

pub(super) fn normalized_locked_trinket_slot(raw: &str) -> Option<&'static str> {
    match raw.trim().to_lowercase().as_str() {
        "trinket1" => Some("trinket1"),
        "trinket2" => Some("trinket2"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::item_db::state;
    use crate::types::class_data::{self, ClassDef, SpecDef};
    use crate::types::{GameItem, ItemSource};
    use serde_json::json;
    use std::sync::Arc;

    struct StateSnapshot {
        instances: Vec<Value>,
        items: Arc<HashMap<u64, GameItem>>,
        drops_by_encounter: Arc<state::DropMap>,
        catalyst: Arc<state::CatalystData>,
    }

    impl StateSnapshot {
        fn capture() -> Self {
            Self {
                instances: state::INSTANCES.read().unwrap().clone(),
                items: state::ITEMS.read().unwrap().clone(),
                drops_by_encounter: state::DROPS_BY_ENCOUNTER.read().unwrap().clone(),
                catalyst: state::CATALYST.read().unwrap().clone(),
            }
        }

        fn restore(self) {
            *state::INSTANCES.write().unwrap() = self.instances;
            *state::ITEMS.write().unwrap() = self.items;
            *state::DROPS_BY_ENCOUNTER.write().unwrap() = self.drops_by_encounter;
            *state::CATALYST.write().unwrap() = self.catalyst;
        }
    }

    struct ClassSnapshot {
        classes: Arc<Vec<ClassDef>>,
        trait_spec_ids: HashMap<String, Vec<u64>>,
        class_wow_ids: HashMap<String, u64>,
        spec_to_wow_class: HashMap<u64, u64>,
    }

    impl ClassSnapshot {
        fn capture() -> Self {
            Self {
                classes: class_data::CLASSES.read().unwrap().clone(),
                trait_spec_ids: class_data::CLASS_TRAIT_SPEC_IDS.read().unwrap().clone(),
                class_wow_ids: class_data::CLASS_WOW_IDS.read().unwrap().clone(),
                spec_to_wow_class: class_data::SPEC_TO_WOW_CLASS.read().unwrap().clone(),
            }
        }

        fn restore(self) {
            *class_data::CLASSES.write().unwrap() = self.classes;
            *class_data::CLASS_TRAIT_SPEC_IDS.write().unwrap() = self.trait_spec_ids;
            *class_data::CLASS_WOW_IDS.write().unwrap() = self.class_wow_ids;
            *class_data::SPEC_TO_WOW_CLASS.write().unwrap() = self.spec_to_wow_class;
        }
    }

    fn test_item(id: u64, specs: Option<Vec<u64>>, sources: Option<Vec<ItemSource>>) -> GameItem {
        GameItem {
            id,
            name: format!("Item {id}"),
            icon: "inv_misc_questionmark".to_string(),
            quality: 4,
            base_ilevel: Some(639),
            class: Some(4),
            subclass: Some(0),
            inventory_type: Some(12),
            set_id: None,
            has_sockets: false,
            socket_info: None,
            classes: None,
            specs,
            stats: None,
            bonus_lists: Vec::new(),
            sources,
            profession: None,
            contains: Vec::new(),
        }
    }

    fn install_warrior_fixture() {
        *class_data::CLASSES.write().unwrap() = Arc::new(vec![ClassDef {
            name: "warrior".to_string(),
            aliases: Vec::new(),
            max_armor: 1,
            weapons: vec![4],
            specs: vec![
                SpecDef {
                    name: "fury".to_string(),
                    id: 72,
                    weapon_subclasses: vec![4],
                    primary_stats: vec![4],
                    can_dual_wield: true,
                    can_use_shield: false,
                    can_use_offhand: false,
                },
                SpecDef {
                    name: "protection".to_string(),
                    id: 73,
                    weapon_subclasses: vec![4],
                    primary_stats: vec![4],
                    can_dual_wield: false,
                    can_use_shield: true,
                    can_use_offhand: true,
                },
            ],
        }]);
        class_data::set_class_trait_spec_ids(HashMap::from([(
            "warrior".to_string(),
            vec![72, 73],
        )]));
        class_data::set_class_wow_ids(HashMap::from([("warrior".to_string(), 1)]));
        class_data::set_spec_to_wow_class(HashMap::from([(72, 1), (73, 1)]));
    }

    #[test]
    fn role_pool_and_scope_selection_normalize_tokens_and_defaults() {
        assert_eq!(spec_id_to_role_pool(66), TrinketRolePool::Tank);
        assert_eq!(spec_id_to_role_pool(1468), TrinketRolePool::Healer);
        assert_eq!(spec_id_to_role_pool(71), TrinketRolePool::Dps);

        assert_eq!(
            selected_heatmap_role_pools("tank, heal", Some(66)),
            HashSet::from([TrinketRolePool::Tank, TrinketRolePool::Healer])
        );
        assert_eq!(
            selected_heatmap_role_pools("auto", Some(65)),
            HashSet::from([TrinketRolePool::Healer])
        );
        assert_eq!(
            selected_heatmap_role_pools("", None),
            HashSet::from([TrinketRolePool::Dps])
        );

        assert_eq!(
            selected_heatmap_source_types("raid, professions, raid"),
            vec!["profession", "raid"]
        );
        assert_eq!(
            selected_heatmap_source_types(""),
            vec!["delve", "dungeon", "mythic0", "profession", "pvp", "raid"]
        );
        assert_eq!(
            normalized_locked_trinket_slot(" Trinket2 "),
            Some("trinket2")
        );
        assert_eq!(normalized_locked_trinket_slot("both"), None);
    }

    #[test]
    fn spec_and_role_matching_cover_spec_class_and_ignore_paths() {
        let dps_only = HashSet::from([TrinketRolePool::Dps]);
        let healer_only = HashSet::from([TrinketRolePool::Healer]);

        assert!(item_specs_match_role_pools(&[577], &dps_only));
        assert!(!item_specs_match_role_pools(&[577], &healer_only));
        assert!(item_specs_match_role_pools(&[2], &healer_only));
        assert!(!item_specs_match_role_pools(&[3], &healer_only));

        assert!(item_specs_match_active_spec(&[577], Some(577), false));
        assert!(!item_specs_match_active_spec(&[577], Some(581), false));
        assert!(item_specs_match_active_spec(&[], Some(62), false));
        assert!(item_specs_match_active_spec(&[577], Some(581), true));

        assert!(trinket_json_matches_active_spec(
            &json!({ "specs": [577] }),
            Some(577),
            false,
            &dps_only
        ));
        assert!(!trinket_json_matches_active_spec(
            &json!({ "specs": [577] }),
            Some(577),
            false,
            &healer_only
        ));
        assert!(trinket_json_matches_active_spec(
            &json!({ "specs": ["bad"] }),
            Some(577),
            false,
            &dps_only
        ));
    }

    #[test]
    fn mplus_and_item_lookup_helpers_use_runtime_state_and_drop_lookup() {
        let _guard = state::TEST_STATE_LOCK
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        let snapshot = StateSnapshot::capture();

        *state::INSTANCES.write().unwrap() = vec![json!({
            "id": -1,
            "encounters": [{ "id": 2001 }, { "id": 2002 }]
        })];

        let item = test_item(
            9001,
            Some(vec![577]),
            Some(vec![
                ItemSource {
                    encounter_id: Some(1),
                    instance_id: Some(2002),
                    very_rare: false,
                },
                ItemSource {
                    encounter_id: Some(2),
                    instance_id: Some(3000),
                    very_rare: false,
                },
            ]),
        );
        let no_rotation_item = test_item(
            9002,
            Some(vec![577]),
            Some(vec![ItemSource {
                encounter_id: Some(3),
                instance_id: Some(4000),
                very_rare: false,
            }]),
        );
        *state::ITEMS.write().unwrap() = Arc::new(HashMap::from([
            (9001_u64, item.clone()),
            (9002_u64, no_rotation_item.clone()),
        ]));

        let mplus_ids = mplus_rotation_instance_ids();
        assert_eq!(mplus_ids, HashSet::from([2001_i64, 2002_i64]));
        assert!(item_has_mplus_rotation_source(&item, &mplus_ids));
        assert!(!item_has_mplus_rotation_source(
            &no_rotation_item,
            &mplus_ids
        ));

        assert!(item_id_matches_active_spec(9001, Some(577), false));
        assert!(!item_id_matches_active_spec(9001, Some(581), false));

        let role_pools = HashSet::from([TrinketRolePool::Dps]);
        let lookup = HashMap::from([(9002_u64, vec![581_u64])]);
        assert!(!item_id_matches_active_spec_with_lookup(
            9002,
            Some(577),
            &lookup,
            false,
            &role_pools
        ));
        assert!(item_id_matches_active_spec_with_lookup(
            9001,
            Some(577),
            &HashMap::new(),
            false,
            &role_pools
        ));

        snapshot.restore();
    }

    #[test]
    fn fixed_drops_also_offer_the_track_level_they_replace() {
        let info = json!({
            "heroic": {"ilvl": 315, "bonus_id": 12844},
            "mythic": {"ilvl": 344, "bonus_id": 13848, "fixed": true,
                "replaces": {"ilvl": 328, "bonus_id": 12852}}
        });
        let levels: Vec<i64> = difficulty_entries(info.as_object().expect("object"))
            .iter()
            .filter_map(|entry| entry.get("ilvl")?.as_i64())
            .collect();
        assert_eq!(levels, vec![315, 328, 344]);
    }

    #[test]
    fn build_heatmap_profileset_input_generates_locked_trinket_matrix_from_fallback_drops() {
        let _state_guard = state::TEST_STATE_LOCK
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        let _class_guard = class_data::TEST_CLASS_DATA_LOCK
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        let state_snapshot = StateSnapshot::capture();
        let class_snapshot = ClassSnapshot::capture();

        install_warrior_fixture();

        let mut fixed_one = test_item(9000, Some(vec![72]), None);
        fixed_one.name = "Equipped Lock".to_string();
        fixed_one.base_ilevel = Some(619);

        let mut fixed_two = test_item(9003, Some(vec![72]), None);
        fixed_two.name = "Second Equipped".to_string();
        fixed_two.base_ilevel = Some(615);

        let mut candidate_one = test_item(9101, Some(vec![72]), None);
        candidate_one.name = "Raid Trinket Alpha".to_string();

        let mut candidate_two = test_item(9102, Some(vec![72]), None);
        candidate_two.name = "Raid Trinket Beta".to_string();

        let mut candidate_three = test_item(9103, Some(vec![72]), None);
        candidate_three.name = "Base-Only Trinket".to_string();
        candidate_three.base_ilevel = Some(108);

        *state::ITEMS.write().unwrap() = Arc::new(HashMap::from([
            (9000_u64, fixed_one),
            (9003_u64, fixed_two),
            (9101_u64, candidate_one.clone()),
            (9102_u64, candidate_two.clone()),
            (9103_u64, candidate_three.clone()),
        ]));
        *state::INSTANCES.write().unwrap() = vec![
            json!({
                "id": 7001,
                "type": "raid",
                "current_season": true,
                "encounters": [{ "id": 8001 }]
            }),
            json!({
                "id": 7002,
                "type": "raid",
                "current_season": false,
                "encounters": [{ "id": 8002 }]
            }),
        ];
        *state::DROPS_BY_ENCOUNTER.write().unwrap() = Arc::new(HashMap::from([
            (8001_i64, vec![candidate_one, candidate_three]),
            (8002_i64, vec![candidate_two]),
        ]));

        let HeatmapBuild {
            input: generated_input,
            combo_count,
            combo_metadata,
            ..
        } = build_heatmap_profileset_input(
            "warrior=\"Tester\"\nspec=fury\ntrinket1=id=9000,ilevel=619\ntrinket2=id=9003,ilevel=615\n",
            "warrior",
            true,
            false,
            620,
            "raid",
            "trinket1",
            "auto",
            false,
            false,
        )
        .expect("trinket heatmap input");

        assert_eq!(combo_count, 2);
        assert_eq!(combo_metadata.len(), 2);
        assert!(generated_input.contains("profileset.\"Heatmap Trinket 1"));
        assert!(generated_input.contains("trinket2=,id=9101,ilevel=639"));
        assert!(generated_input.contains("trinket2=,id=9103,ilevel=620"));
        assert!(!generated_input.contains("trinket2=,id=9102,ilevel=639"));
        assert!(combo_metadata.values().all(|meta| {
            meta.iter().any(|entry| {
                entry.get("heatmap_kind") == Some(&Value::String("trinket".to_string()))
            })
        }));
        assert!(combo_metadata.values().all(|meta| {
            meta.iter()
                .filter(|entry| entry.get("slot").and_then(Value::as_str).is_some())
                .filter(|entry| {
                    entry
                        .get("slot")
                        .and_then(Value::as_str)
                        .is_some_and(|slot| slot.starts_with("trinket"))
                })
                .filter(|entry| entry.get("origin").and_then(Value::as_str) != Some("equipped"))
                .all(|entry| entry.get("current_season").and_then(Value::as_bool) == Some(true))
        }));

        let HeatmapBuild {
            combo_count: legacy_combo_count,
            combo_metadata: legacy_metadata,
            ..
        } = build_heatmap_profileset_input(
            "warrior=\"Tester\"\nspec=fury\ntrinket1=id=9000,ilevel=619\ntrinket2=id=9003,ilevel=615\n",
            "warrior",
            true,
            false,
            620,
            "raid",
            "trinket1",
            "auto",
            false,
            true,
        )
        .expect("trinket heatmap input with legacy sources");
        assert_eq!(legacy_combo_count, 3);
        assert_eq!(legacy_metadata.len(), 3);

        class_snapshot.restore();
        state_snapshot.restore();
    }

    const WARRIOR: &str =
        "warrior=\"Tester\"\nspec=fury\ntrinket1=id=9000,ilevel=619\ntrinket2=id=9100,ilevel=619\n";

    /// Runs with a worn trinket (9000) and the given instances, each with its own trinkets.
    fn with_trinkets<T>(instances: Vec<(Value, Vec<u64>)>, run: impl FnOnce() -> T) -> T {
        let _state_guard = state::TEST_STATE_LOCK
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        let _class_guard = class_data::TEST_CLASS_DATA_LOCK
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        let state_snapshot = StateSnapshot::capture();
        let class_snapshot = ClassSnapshot::capture();
        let game_context = state::GAME_CONTEXT.read().unwrap().clone();
        install_warrior_fixture();

        let mut items = HashMap::from([(9000, test_item(9000, Some(vec![72]), None))]);
        let mut drops = HashMap::new();
        let mut rows = Vec::new();
        for (index, (mut instance, ids)) in instances.into_iter().enumerate() {
            let encounter = 8001 + index as i64;
            instance["name"] = json!(format!("Instance {index}"));
            instance["encounters"] = json!([{ "id": encounter, "name": "Boss" }]);
            let trinkets: Vec<GameItem> = ids
                .into_iter()
                .map(|id| {
                    let source = ItemSource {
                        encounter_id: Some(encounter),
                        instance_id: instance["id"].as_i64(),
                        very_rare: false,
                    };
                    let mut item = test_item(id, Some(vec![72]), Some(vec![source]));
                    item.name = format!("Trinket {id}");
                    item
                })
                .collect();
            items.extend(trinkets.iter().map(|item| (item.id, item.clone())));
            drops.insert(encounter, trinkets);
            rows.push(instance);
        }
        *state::ITEMS.write().unwrap() = Arc::new(items);
        *state::DROPS_BY_ENCOUNTER.write().unwrap() = Arc::new(drops);
        *state::INSTANCES.write().unwrap() = rows;
        *state::GAME_CONTEXT.write().unwrap() =
            json!({ "pools": { "delves": -2, "pvp_conquest": -4 } });

        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(run));
        *state::GAME_CONTEXT.write().unwrap() = game_context;
        class_snapshot.restore();
        state_snapshot.restore();
        result.unwrap_or_else(|panic| std::panic::resume_unwind(panic))
    }

    /// Builds the sim and checks that the form's preview says the same.
    fn build_matrix(locked_slot: &str) -> (HeatmapBuild, Value) {
        build_matrix_for(WARRIOR, locked_slot)
    }

    fn build_matrix_for(simc_input: &str, locked_slot: &str) -> (HeatmapBuild, Value) {
        let request: SimRequest = serde_json::from_value(json!({
            "simc_input": "",
            "heatmap_target_ilevel": 700,
            "heatmap_trinket_sources": "raid",
            "heatmap_lock_trinket_slot": locked_slot,
        }))
        .expect("request");
        let build = build_heatmap_profileset_input(
            simc_input,
            "warrior",
            true,
            false,
            700,
            "raid",
            locked_slot,
            "auto",
            false,
            false,
        )
        .expect("matrix");
        let preview = preview_trinket_matrix(simc_input, &request.options).expect("preview");
        assert_eq!(preview["combo_count"], json!(build.combo_count));
        assert_eq!(
            preview["above_target"].as_array().unwrap().len(),
            build.trinkets_above_target.len()
        );
        (build, preview)
    }

    fn raid(trinkets: u64) -> Vec<(Value, Vec<u64>)> {
        vec![(
            json!({"id": 7001, "type": "raid"}),
            (9100..9100 + trinkets).collect(),
        )]
    }

    #[test]
    fn a_locked_slot_sims_every_trinket_however_many_there_are() {
        with_trinkets(raid(60), || {
            let (build, preview) = build_matrix("trinket1");
            assert_eq!(build.combo_count, 60);
            assert!(build.scout.is_none());
            assert!(build.input.contains("trinket2=,id=9159,"));
            assert_eq!(preview["needs_quick_test"], json!(false));
            // The worn trinket is not compared with itself.
            assert_eq!(build_matrix("trinket2").0.combo_count, 59);
        });
    }

    #[test]
    fn trinkets_with_the_wrong_main_stat_are_never_simmed() {
        with_trinkets(raid(5), || {
            let mut items = (**state::ITEMS.read().unwrap()).clone();
            // Intellect, Agility or Intellect, Strength, Agility or Strength. The last has none.
            for (id, stat) in [(9100, 5), (9101, 73), (9102, 4), (9103, 72)] {
                items.get_mut(&id).unwrap().stats = Some(vec![crate::types::GameItemStat {
                    id: stat,
                    alloc: None,
                }]);
            }
            *state::ITEMS.write().unwrap() = Arc::new(items);

            // "AgEA" are talents for Fury, for an export without a spec line.
            for (spec, talents, ignore_spec_restrictions) in
                [("fury", "", false), ("fury", "", true), ("", "AgEA", true)]
            {
                let found = collect_trinket_candidates(
                    "warrior",
                    spec,
                    talents,
                    &TrinketQuery {
                        target_ilevel: 700,
                        sources: "raid",
                        locked_slot: None,
                        role_pools: "all",
                        ignore_spec_restrictions,
                        include_legacy: false,
                    },
                )
                .expect("trinkets");
                let mut ids: Vec<u64> = found.trinkets.iter().map(|t| t.item.item_id).collect();
                ids.sort_unstable();
                assert_eq!(ids, [9102, 9103, 9104]);
            }
        });
    }

    #[test]
    fn the_worn_first_trinket_is_always_paired() {
        with_trinkets(raid(33), || {
            // Trinket 1 is part of the pool, so it cannot be simmed next to itself.
            let input = WARRIOR.replace("trinket1=id=9000", "trinket1=id=9105");
            let (build, _) =
                build_matrix_for(&input.replace("trinket2=id=9100", "trinket2=id=9000"), "");
            let plan = build.scout.expect("quick test");
            let worn = plan.always_paired.clone().expect("worn trinket");
            assert!(worn.starts_with("Heatmap Quick Test 9105 "), "{worn}");
            assert!(!build.input.contains(&worn));
            assert_eq!(build.input.matches("### Heatmap Quick Test ").count(), 32);
            assert_eq!(plan.tested_names().len(), 32);
            assert_eq!(build.combo_count, 496);

            // A worn trinket from outside the pool takes no place.
            assert!(build_matrix("")
                .0
                .scout
                .expect("quick test")
                .always_paired
                .is_none());
        });
    }

    #[test]
    fn every_pair_is_simmed_up_to_the_limit() {
        with_trinkets(raid(32), || {
            let (build, _) = build_matrix("");
            assert_eq!(build.combo_count, 496);
            assert_eq!(build.combo_metadata.len(), 496);
            assert!(build.scout.is_none());
        });
    }

    #[test]
    fn with_more_trinkets_each_one_is_tested_before_pairing() {
        with_trinkets(raid(33), || {
            let (build, preview) = build_matrix("");
            assert_eq!(preview["trinket_count"], json!(33));
            assert_eq!(preview["needs_quick_test"], json!(true));
            assert_eq!(build.combo_count, 496);
            assert_eq!(build.scout.expect("quick test").trinkets.len(), 33);
            for id in 9100..9133 {
                assert!(build.input.contains(&format!("+=trinket2=,id={id},")));
            }
            assert!(!build.input.contains("+=trinket1="));
        });
    }

    #[test]
    fn mythic0_trinkets_do_not_get_the_levels_of_other_sources() {
        let mut trinket = json!({
            "mplus_rotation": false,
            "difficulty_info": { "mythic": { "ilvl": 318, "bonus_id": 1 } },
            "dungeon_info": {
                "mythic": { "ilvl": 292, "bonus_id": 2 },
                "vault+10": { "ilvl": 318, "bonus_id": 1 }
            }
        });
        limit_to_mythic0(&mut trinket);
        assert_eq!(
            trinket,
            json!({ "dungeon_info": { "mythic": { "ilvl": 292, "bonus_id": 2 } } })
        );
    }

    #[test]
    fn delve_and_pvp_trinkets_of_the_current_season_are_simmed() {
        let instances = vec![
            (json!({"id": -1002, "type": "delve-old1"}), vec![9201, 9202]),
            (json!({"id": -2, "type": "delve-new2"}), vec![9203, 9204]),
            (json!({"id": -4, "type": "pvp-conquest"}), vec![9205, 9206]),
        ];
        with_trinkets(instances, || {
            let ids = |source: &str, include_legacy: bool| {
                let mut ids: Vec<u64> = source_trinkets(source, "warrior", include_legacy)
                    .iter()
                    .filter_map(|trinket| trinket.get("item_id")?.as_u64())
                    .collect();
                ids.sort_unstable();
                ids
            };
            assert_eq!(ids("delve", false), vec![9203, 9204]);
            assert_eq!(ids("pvp", false), vec![9205, 9206]);
            assert_eq!(ids("delve", true), vec![9201, 9202, 9203, 9204]);
        });
    }

    #[test]
    fn trinkets_above_the_target_are_reported_instead_of_simmed() {
        with_trinkets(raid(4), || {
            let mut drops = state::DROPS_BY_ENCOUNTER.read().unwrap().as_ref().clone();
            let mut items = state::ITEMS.read().unwrap().as_ref().clone();
            for item in items.values_mut().chain(drops.values_mut().flatten()) {
                if item.id == 9103 {
                    item.base_ilevel = Some(720);
                }
            }
            *state::ITEMS.write().unwrap() = Arc::new(items);
            *state::DROPS_BY_ENCOUNTER.write().unwrap() = Arc::new(drops);

            let (build, preview) = build_matrix("");
            assert_eq!(build.combo_count, 3);
            assert_eq!(build.trinkets_above_target[0]["item_id"], json!(9103));
            assert_eq!(
                preview["above_target"],
                json!([{"item_id": 9103, "name": "Trinket 9103", "ilevel": 720}])
            );
        });
    }

    #[test]
    fn build_heatmap_profileset_input_generates_tier_piece_combinations() {
        let _state_guard = state::TEST_STATE_LOCK
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        let _class_guard = class_data::TEST_CLASS_DATA_LOCK
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        let state_snapshot = StateSnapshot::capture();
        let class_snapshot = ClassSnapshot::capture();

        install_warrior_fixture();
        *state::ITEMS.write().unwrap() = Arc::new(HashMap::from([
            (1001_u64, {
                let mut item = test_item(1001, Some(vec![72]), None);
                item.name = "Helm of Trials".to_string();
                item.inventory_type = Some(1);
                item.base_ilevel = Some(620);
                item
            }),
            (1002_u64, {
                let mut item = test_item(1002, Some(vec![72]), None);
                item.name = "Chest of Trials".to_string();
                item.inventory_type = Some(5);
                item.base_ilevel = Some(618);
                item
            }),
        ]));
        *state::CATALYST.write().unwrap() = Arc::new(state::CatalystData {
            tier_items: HashMap::from([
                (
                    (1_u64, 1_u64),
                    state::CatalystTierItem {
                        item_id: 99001,
                        name: "Tier Helm".to_string(),
                        icon: "inv_helmet".to_string(),
                        has_set: false,
                        bonus_ids: Vec::new(),
                    },
                ),
                (
                    (1_u64, 5_u64),
                    state::CatalystTierItem {
                        item_id: 99005,
                        name: "Tier Chest".to_string(),
                        icon: "inv_chest".to_string(),
                        has_set: false,
                        bonus_ids: Vec::new(),
                    },
                ),
            ]),
            tier_item_ids: HashSet::from([99001_u64, 99005_u64]),
            catalyst_currency_id: 0,
        });

        let HeatmapBuild {
            input: generated_input,
            combo_count,
            combo_metadata,
            ..
        } = build_heatmap_profileset_input(
            "warrior=\"Tester\"\nspec=fury\nhead=id=1001,ilevel=620\nchest=id=1002,ilevel=618\n",
            "warrior",
            false,
            true,
            0,
            "",
            "",
            "auto",
            false,
            false,
        )
        .expect("tier heatmap input");

        assert_eq!(combo_count, 3);
        assert_eq!(combo_metadata.len(), 3);
        assert!(generated_input.contains("profileset.\"Heatmap Tier 1 | 1p\"+=head=,id=99001"));
        assert!(generated_input.contains("profileset.\"Heatmap Tier 2 | 1p\"+=chest=,id=99005"));
        assert!(generated_input.contains("profileset.\"Heatmap Tier 3 | 2p\"+=head=,id=99001"));
        assert!(generated_input.contains("profileset.\"Heatmap Tier 3 | 2p\"+=chest=,id=99005"));
        assert!(combo_metadata.values().all(|meta| {
            meta.iter()
                .any(|entry| entry.get("heatmap_kind") == Some(&Value::String("tier".to_string())))
        }));

        class_snapshot.restore();
        state_snapshot.restore();
    }
}

#[derive(Clone)]
struct HeatmapTrinketVariant {
    label: String,
    item: crate::types::ResolvedItem,
}

fn append_fallback_trinkets_from_encounter_drops(
    merged_drop_trinkets: &mut Vec<Value>,
    active_spec_id: Option<u64>,
    source_scope: &str,
    target_ilevel: i64,
    include_legacy_trinkets: bool,
    ignore_spec_restrictions: bool,
    selected_role_pools: &HashSet<TrinketRolePool>,
) {
    let selected_sources = selected_heatmap_source_types(source_scope);
    let include_raid = selected_sources.contains(&"raid");
    let include_dungeon = selected_sources.contains(&"dungeon");
    if !include_raid && !include_dungeon {
        return;
    }

    let instances = crate::item_db::instances();
    let mut raid_dungeon_encounters: HashSet<i64> = HashSet::new();
    let mut encounter_is_dungeon: HashMap<i64, bool> = HashMap::new();
    let mut encounter_instance_ids: HashMap<i64, i64> = HashMap::new();
    let mut resolved_trinkets_by_instance: HashMap<i64, Vec<Value>> = HashMap::new();
    let mplus_ids = mplus_rotation_instance_ids();
    for inst in &instances {
        let itype = inst.get("type").and_then(|v| v.as_str()).unwrap_or("");
        if itype != "raid" && itype != "dungeon" {
            continue;
        }
        if itype == "raid" && !include_raid {
            continue;
        }
        if itype == "dungeon" && !include_dungeon {
            continue;
        }
        if let Some(encs) = inst.get("encounters").and_then(|v| v.as_array()) {
            for enc in encs {
                if let Some(eid) = enc.get("id").and_then(|v| v.as_i64()) {
                    raid_dungeon_encounters.insert(eid);
                    encounter_is_dungeon.insert(eid, itype == "dungeon");
                    if let Some(instance_id) = inst.get("id").and_then(|v| v.as_i64()) {
                        encounter_instance_ids.insert(eid, instance_id);
                    }
                }
            }
        }
    }

    let mut seen_item_ids: HashSet<u64> = merged_drop_trinkets
        .iter()
        .filter_map(|v| v.get("item_id").and_then(|id| id.as_u64()))
        .collect();

    let drops_by_encounter = crate::item_db::drops_by_encounter();
    for eid in raid_dungeon_encounters {
        let Some(items) = drops_by_encounter.get(&eid) else {
            continue;
        };
        for item in items {
            if item.inventory_type.unwrap_or(0) != 12 {
                continue;
            }
            if encounter_is_dungeon.get(&eid).copied().unwrap_or(false)
                && !item_has_mplus_rotation_source(item, &mplus_ids)
            {
                continue;
            }
            let current_season = encounter_instance_ids
                .get(&eid)
                .and_then(|instance_id| {
                    instances
                        .iter()
                        .find(|inst| inst.get("id").and_then(|v| v.as_i64()) == Some(*instance_id))
                })
                .and_then(|inst| inst.get("current_season"))
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            if !include_legacy_trinkets && !current_season {
                continue;
            }
            if !seen_item_ids.insert(item.id) {
                continue;
            }
            let resolved_item = encounter_instance_ids.get(&eid).and_then(|instance_id| {
                let trinkets = resolved_trinkets_by_instance
                    .entry(*instance_id)
                    .or_insert_with(|| {
                        crate::game_data::get_instance_drops(*instance_id, None, None)
                            .and_then(|drops| {
                                drops
                                    .get("Trinket")
                                    .and_then(|value| value.as_array())
                                    .cloned()
                            })
                            .unwrap_or_default()
                    });
                trinkets
                    .iter()
                    .find(|candidate| {
                        candidate.get("item_id").and_then(|v| v.as_u64()) == Some(item.id)
                    })
                    .cloned()
            });
            let specs = item.restriction_ids();
            if !item_specs_match_active_spec(&specs, active_spec_id, ignore_spec_restrictions) {
                continue;
            }
            if !item_specs_match_role_pools(&specs, selected_role_pools) {
                continue;
            }
            let mut fallback = resolved_item.unwrap_or_else(|| {
                json!({
                    "item_id": item.id,
                    "name": item.name,
                    "icon": item.icon,
                    "quality": item.quality,
                    "ilevel": item.base_ilevel.unwrap_or(0),
                    "specs": specs,
                })
            });
            let has_upgrade_metadata = ["difficulty_info", "dungeon_info"].iter().any(|key| {
                fallback
                    .get(*key)
                    .and_then(|value| value.as_object())
                    .is_some_and(|entries| !entries.is_empty())
            });
            if !has_upgrade_metadata
                && target_ilevel > fallback.get("ilevel").and_then(|v| v.as_i64()).unwrap_or(0)
            {
                fallback["ilevel"] = json!(target_ilevel);
            }
            fallback["current_season"] = json!(current_season);
            merged_drop_trinkets.push(fallback);
        }
    }
}

fn pair_trinket(variant: &HeatmapTrinketVariant) -> PairTrinket {
    PairTrinket {
        scout_name: format!(
            "Heatmap Quick Test {} | {}",
            variant.item.item_id, variant.label
        ),
        label: variant.label.clone(),
        simc_string: variant.item.simc_string.clone(),
        meta: profileset_generator::writer::item_meta(&variant.item, ""),
    }
}

/// The trinkets of a source. The data names seasonal sources after their season, such as
/// `delve-mid2` or `pvp-conquest`.
fn source_trinkets(source: &str, class_name: &str, include_legacy: bool) -> Vec<Value> {
    let drops = match source {
        "delve" => seasonal_drops(&["delve", "prey"], class_name, include_legacy),
        "pvp" => seasonal_drops(&["pvp"], class_name, include_legacy),
        "mythic0" => game_data::get_drops_by_type("expansion-dungeon", Some(class_name), None),
        _ => game_data::get_drops_by_type(source, Some(class_name), None),
    };
    let mut trinkets = drops
        .as_ref()
        .and_then(|drops| drops.get("Trinket"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    if source == "mythic0" {
        trinkets.iter_mut().for_each(limit_to_mythic0);
    }
    trinkets
}

fn seasonal_drops(
    kinds: &[&str],
    class_name: &str,
    include_legacy: bool,
) -> Option<serde_json::Map<String, Value>> {
    let context = crate::item_db::game_context();
    let current: HashSet<i64> = context
        .get("pools")
        .and_then(Value::as_object)
        .map(|pools| pools.values().filter_map(Value::as_i64).collect())
        .unwrap_or_default();
    let ids: Vec<(i64, bool)> = crate::item_db::instances()
        .iter()
        .filter_map(|instance| {
            let kind = instance.get("type")?.as_str()?.to_lowercase();
            let id = instance.get("id")?.as_i64()?;
            kinds
                .iter()
                .any(|prefix| kind.starts_with(prefix))
                .then_some((id, current.contains(&id)))
        })
        .collect();
    // Without season data it is better to sim too much than to leave everything out.
    let use_all = include_legacy || !ids.iter().any(|(_, is_current)| *is_current);
    let ids: Vec<i64> = ids
        .into_iter()
        .filter(|(_, is_current)| use_all || *is_current)
        .map(|(id, _)| id)
        .collect();
    game_data::get_drops_by_instances(&ids, Some(class_name), None)
}

/// The data also lists levels for these drops that only Mythic+ and the vault give.
fn limit_to_mythic0(trinket: &mut Value) {
    let Some(mythic) = trinket.pointer("/dungeon_info/mythic").cloned() else {
        return;
    };
    if let Some(trinket) = trinket.as_object_mut() {
        trinket.remove("difficulty_info");
        // Every one of these dungeons has a Mythic difficulty, in the rotation or not.
        trinket.remove("mplus_rotation");
        trinket.insert("dungeon_info".to_string(), json!({ "mythic": mythic }));
    }
}

/// Which trinkets a Trinket Matrix compares. The form's count and the sim both use this.
struct TrinketQuery<'a> {
    target_ilevel: i64,
    sources: &'a str,
    locked_slot: Option<&'static str>,
    role_pools: &'a str,
    ignore_spec_restrictions: bool,
    include_legacy: bool,
}

struct TrinketCandidates {
    trinkets: Vec<HeatmapTrinketVariant>,
    /// Trinkets that only exist above the target item level, which are not simmed.
    above_target: Vec<HeatmapTrinketVariant>,
    max_ilevels: HashMap<u64, i64>,
}

fn collect_trinket_candidates(
    class_name: &str,
    spec_name: &str,
    talents: &str,
    query: &TrinketQuery,
) -> Result<TrinketCandidates, String> {
    let target_ilevel = query.target_ilevel;
    let mut trinket_variants: Vec<HeatmapTrinketVariant> = Vec::new();
    let mut seen_variant = HashSet::new();

    let mut merged_drop_trinkets: Vec<Value> = Vec::new();
    let class_spec_ids = crate::types::class_data::class_spec_ids(class_name, None);
    let spec_from_name = resolve_active_spec_id(class_name, spec_name);
    let spec_from_talents =
        crate::profileset_generator::parser::extract_spec_id_from_talent_string(talents)
            .filter(|sid| class_spec_ids.contains(sid));
    let active_spec_id = spec_from_name.or(spec_from_talents);
    if active_spec_id.is_none() {
        return Err(
            "Could not resolve active spec ID from SimC input; cannot safely filter trinkets."
                .to_string(),
        );
    }
    let selected_role_pools = selected_heatmap_role_pools(query.role_pools, active_spec_id);

    for source in selected_heatmap_source_types(query.sources) {
        merged_drop_trinkets.extend(source_trinkets(source, class_name, query.include_legacy));
    }
    append_fallback_trinkets_from_encounter_drops(
        &mut merged_drop_trinkets,
        active_spec_id,
        query.sources,
        target_ilevel,
        query.include_legacy,
        query.ignore_spec_restrictions,
        &selected_role_pools,
    );

    // Drops are listed per class, and many trinkets have no spec list. A main stat
    // the active spec cannot use rules a trinket out, whoever it should be usable by.
    let main_stats: HashSet<u64> = active_spec_id
        .map(crate::types::class_data::spec_id_primary_stats)
        .unwrap_or_default()
        .into_iter()
        .collect();
    merged_drop_trinkets.retain(|trinket| {
        trinket
            .get("item_id")
            .and_then(Value::as_u64)
            .and_then(crate::item_db::get_raw_item)
            .is_none_or(|item| game_data::item_matches_primary_stats(&item, &main_stats))
    });

    if !query.include_legacy {
        merged_drop_trinkets.retain(|trinket| {
            trinket
                .get("current_season")
                .and_then(|value| value.as_bool())
                .unwrap_or(true)
        });
    }

    let current_season_by_item: HashMap<u64, bool> = merged_drop_trinkets
        .iter()
        .filter_map(|trinket| {
            let item_id = trinket.get("item_id").and_then(|value| value.as_u64())?;
            let current_season = trinket
                .get("current_season")
                .and_then(|value| value.as_bool())?;
            Some((item_id, current_season))
        })
        .fold(HashMap::new(), |mut seasons, (item_id, current_season)| {
            seasons
                .entry(item_id)
                .and_modify(|known| *known |= current_season)
                .or_insert(current_season);
            seasons
        });

    let mut drop_specs_by_item: HashMap<u64, Vec<u64>> = HashMap::new();
    for trinket in &merged_drop_trinkets {
        let item_id = trinket.get("item_id").and_then(|v| v.as_u64()).unwrap_or(0);
        if item_id == 0 {
            continue;
        }
        let Some(specs_arr) = trinket.get("specs").and_then(|v| v.as_array()) else {
            continue;
        };
        let parsed_specs: Vec<u64> = specs_arr.iter().filter_map(|v| v.as_u64()).collect();
        if parsed_specs.len() != specs_arr.len() {
            continue;
        }
        let entry = drop_specs_by_item.entry(item_id).or_default();
        for spec_id in parsed_specs {
            if !entry.contains(&spec_id) {
                entry.push(spec_id);
            }
        }
    }

    if cfg!(debug_assertions) {
        let eligible_drop_count = merged_drop_trinkets
            .iter()
            .filter(|t| {
                trinket_json_matches_active_spec(
                    t,
                    active_spec_id,
                    query.ignore_spec_restrictions,
                    &selected_role_pools,
                )
            })
            .count();
        println!(
            "[heatmap] class={} spec={} active_spec_id={:?} merged_drops={} eligible_drops={}",
            class_name,
            spec_name,
            active_spec_id,
            merged_drop_trinkets.len(),
            eligible_drop_count
        );
    }

    let mut add_variant = |item: crate::types::ResolvedItem| {
        if item.item_id == 0 || item.ilevel <= 0 {
            return;
        }
        if !item_id_matches_active_spec_with_lookup(
            item.item_id,
            active_spec_id,
            &drop_specs_by_item,
            query.ignore_spec_restrictions,
            &selected_role_pools,
        ) {
            return;
        }
        let bonus_key = if item.bonus_ids.is_empty() {
            "0".to_string()
        } else {
            item.bonus_ids
                .iter()
                .map(|b| b.to_string())
                .collect::<Vec<_>>()
                .join("-")
        };
        let key = format!("{}:{}:{}", item.item_id, item.ilevel, bonus_key);
        if !seen_variant.insert(key) {
            return;
        }
        trinket_variants.push(HeatmapTrinketVariant {
            label: format!("{} ({})", item.name, item.ilevel),
            item,
        });
    };

    // Intentionally do NOT inject owned/equipped trinkets into this pool.
    // Upgrade Trinkets should reflect the selected drop-source pool only.

    for trinket in merged_drop_trinkets {
        if !trinket_json_matches_active_spec(
            &trinket,
            active_spec_id,
            query.ignore_spec_restrictions,
            &selected_role_pools,
        ) {
            continue;
        }
        let item_id = trinket.get("item_id").and_then(|v| v.as_u64()).unwrap_or(0);
        if item_id == 0 {
            continue;
        }
        let item_name = trinket
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown Trinket")
            .to_string();
        let item_icon = trinket
            .get("icon")
            .and_then(|v| v.as_str())
            .unwrap_or("inv_misc_questionmark")
            .to_string();
        let source_type = trinket
            .get("source_type")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_lowercase();
        let mut item_quality = trinket.get("quality").and_then(|v| v.as_i64()).unwrap_or(4);
        if source_type.contains("profession") {
            item_quality = 5;
        }
        let is_mplus_rotation = trinket
            .get("mplus_rotation")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
        if (source_type == "dungeon" || source_type == "expansion-dungeon") && !is_mplus_rotation {
            continue;
        }
        let instance_name = trinket
            .get("instance_name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_lowercase();
        let is_world_boss_source = instance_name.contains("world boss")
            || source_type == "world_boss"
            || source_type == "world-boss";

        let difficulty_info = trinket.get("difficulty_info").and_then(|v| v.as_object());
        let dungeon_info = trinket.get("dungeon_info").and_then(|v| v.as_object());
        let mut added_for_item = false;
        let mut add_from_entry = |entry: &serde_json::Map<String, Value>| {
            let ilvl = entry.get("ilvl").and_then(|v| v.as_i64()).unwrap_or(0);
            let bonus_id = entry.get("bonus_id").and_then(|v| v.as_u64()).unwrap_or(0);
            if ilvl <= 0 {
                return;
            }
            let entry_quality = entry
                .get("quality")
                .and_then(|v| v.as_i64())
                .unwrap_or(item_quality);
            let mut item = make_resolved_item(
                "trinket",
                item_id,
                ResolvedItemSeed {
                    name: item_name.clone(),
                    icon: item_icon.clone(),
                    quality: entry_quality,
                    ilevel: ilvl,
                    bonus_ids: if bonus_id > 0 { vec![bonus_id] } else { vec![] },
                },
                crate::types::ItemOrigin::Bags,
                12,
            );
            item.current_season = current_season_by_item
                .get(&item_id)
                .copied()
                .or_else(|| trinket.get("current_season").and_then(|v| v.as_bool()));
            add_variant(item);

            // Also add a "max-upgraded" variant for this drop bonus when applicable.
            // World boss drops are intentionally capped and should not be promoted.
            if bonus_id > 0 && !is_world_boss_source {
                let max_bonus = crate::item_db::upgrade_bonus_ids_to_max(&[bonus_id]);
                if max_bonus.len() == 1 && max_bonus[0] != bonus_id {
                    let max_ilvl = crate::item_db::get_item_info(item_id, Some(&max_bonus))
                        .map(|i| i.ilevel)
                        .unwrap_or(ilvl);
                    let mut upgraded = make_resolved_item(
                        "trinket",
                        item_id,
                        ResolvedItemSeed {
                            name: item_name.clone(),
                            icon: item_icon.clone(),
                            quality: item_quality,
                            ilevel: max_ilvl,
                            bonus_ids: max_bonus,
                        },
                        crate::types::ItemOrigin::Bags,
                        12,
                    );
                    upgraded.current_season = current_season_by_item
                        .get(&item_id)
                        .copied()
                        .or_else(|| trinket.get("current_season").and_then(|v| v.as_bool()));
                    add_variant(upgraded);
                }
            }
            added_for_item = true;
        };

        if let Some(diff_obj) = difficulty_info {
            for entry in difficulty_entries(diff_obj) {
                add_from_entry(entry);
            }
        }
        if let Some(dungeon_obj) = dungeon_info {
            let mut entries: Vec<&serde_json::Map<String, Value>> =
                dungeon_obj.values().filter_map(|v| v.as_object()).collect();
            entries.sort_by_key(|entry| entry.get("ilvl").and_then(|v| v.as_i64()).unwrap_or(0));
            for entry in entries {
                add_from_entry(entry);
            }
        }

        if !added_for_item {
            let ilvl = trinket.get("ilevel").and_then(|v| v.as_i64()).unwrap_or(0);
            if ilvl <= 0 {
                continue;
            }
            let mut item = make_resolved_item(
                "trinket",
                item_id,
                ResolvedItemSeed {
                    name: item_name.clone(),
                    icon: item_icon.clone(),
                    quality: item_quality,
                    ilevel: ilvl,
                    bonus_ids: vec![],
                },
                crate::types::ItemOrigin::Bags,
                12,
            );
            item.current_season = current_season_by_item
                .get(&item_id)
                .copied()
                .or_else(|| trinket.get("current_season").and_then(|v| v.as_bool()));
            add_variant(item);
        }
    }

    // Hard safety pass: nothing reaches SimC unless it matches the active spec.
    let pre_retain_count = trinket_variants.len();
    trinket_variants.retain(|variant| {
        item_id_matches_active_spec_with_lookup(
            variant.item.item_id,
            active_spec_id,
            &drop_specs_by_item,
            query.ignore_spec_restrictions,
            &selected_role_pools,
        )
    });
    if cfg!(debug_assertions) {
        println!(
            "[heatmap] variants_pre_retain={} variants_post_retain={}",
            pre_retain_count,
            trinket_variants.len()
        );
    }

    // Keep one variant per item ID based on target ilvl.
    // Rule: use exact target ilvl when available;
    // else use highest available <= target;
    // else use lowest available > target.
    let mut max_ilevels: HashMap<u64, i64> = HashMap::new();
    for variant in &trinket_variants {
        let max = max_ilevels.entry(variant.item.item_id).or_default();
        *max = (*max).max(variant.item.ilevel);
    }
    let mut best_by_item: HashMap<u64, HeatmapTrinketVariant> = HashMap::new();
    for variant in trinket_variants.drain(..) {
        let item_id = variant.item.item_id;
        match best_by_item.get(&item_id) {
            None => {
                best_by_item.insert(item_id, variant);
            }
            Some(current) => {
                let cand_ilvl = variant.item.ilevel;
                let curr_ilvl = current.item.ilevel;

                let cand_exact = cand_ilvl == target_ilevel;
                let curr_exact = curr_ilvl == target_ilevel;
                let cand_under = cand_ilvl <= target_ilevel;
                let curr_under = curr_ilvl <= target_ilevel;

                let pick_candidate = if cand_exact != curr_exact {
                    cand_exact
                } else if cand_under != curr_under {
                    cand_under
                } else if cand_under {
                    // both <= target: prefer higher ilvl
                    cand_ilvl > curr_ilvl
                } else {
                    // both > target: prefer lower ilvl
                    cand_ilvl < curr_ilvl
                };
                if pick_candidate {
                    best_by_item.insert(item_id, variant);
                }
            }
        }
    }
    trinket_variants = best_by_item.into_values().collect();

    // The target is an upper bound, unless that leaves too little to compare.
    let min_trinkets = if query.locked_slot.is_some() { 1 } else { 2 };
    let (within, above): (Vec<_>, Vec<_>) = trinket_variants
        .iter()
        .cloned()
        .partition(|variant| variant.item.ilevel <= target_ilevel);
    let mut above_target = Vec::new();
    if within.len() >= 2 {
        trinket_variants = within;
        above_target = above;
    }
    if trinket_variants.len() < min_trinkets {
        return Err(
            "Not enough trinket variants were found for a heatmap with this character input."
                .to_string(),
        );
    }

    let by_ilevel_and_name = |a: &HeatmapTrinketVariant, b: &HeatmapTrinketVariant| {
        b.item
            .ilevel
            .cmp(&a.item.ilevel)
            .then_with(|| a.item.name.cmp(&b.item.name))
            .then_with(|| a.item.item_id.cmp(&b.item.item_id))
    };
    trinket_variants.sort_by(by_ilevel_and_name);
    above_target.sort_by(by_ilevel_and_name);

    Ok(TrinketCandidates {
        trinkets: trinket_variants,
        above_target,
        max_ilevels,
    })
}

/// Every level a trinket can drop at. A fixed drop above the track hides the
/// normal one, which is still the right pick for a lower target item level.
fn difficulty_entries(
    difficulty_info: &serde_json::Map<String, Value>,
) -> Vec<&serde_json::Map<String, Value>> {
    ["lfr", "normal", "heroic", "mythic"]
        .iter()
        .filter_map(|key| difficulty_info.get(*key)?.as_object())
        .flat_map(|entry| {
            [
                entry.get("replaces").and_then(Value::as_object),
                Some(entry),
            ]
        })
        .flatten()
        .collect()
}

#[derive(Debug)]
struct HeatmapBuild {
    input: String,
    combo_count: usize,
    combo_metadata: ComboMetadata,
    scout: Option<ScoutPlan>,
    trinkets_above_target: Vec<Value>,
}

#[allow(clippy::too_many_arguments)]
fn build_heatmap_profileset_input(
    simc_input: &str,
    class_name: &str,
    include_trinket_matrix: bool,
    include_tier_matrix: bool,
    heatmap_target_ilevel: i64,
    heatmap_trinket_sources: &str,
    heatmap_lock_trinket_slot: &str,
    heatmap_role_pools: &str,
    heatmap_ignore_spec_restrictions: bool,
    heatmap_include_legacy_trinkets: bool,
) -> Result<HeatmapBuild, String> {
    let parse_result = addon_parser::parse_simc_input(simc_input);
    let base_profile = parse_result.base_profile.clone();
    let resolved = gear_resolver::resolve_gear(&parse_result);

    let mut spec_name = parse_result
        .character
        .spec
        .as_deref()
        .unwrap_or_default()
        .to_string();
    if spec_name.is_empty() {
        spec_name = crate::types::class_data::detect_spec(simc_input).unwrap_or_default();
    }

    let (base_lines, equipped_gear, talents, _spec) =
        crate::profileset_generator::parser::parse_base_profile(&base_profile);

    let mut lines: Vec<String> = Vec::new();
    let mut combo_metadata: ComboMetadata = HashMap::new();

    lines.push("# Base Actor".to_string());
    lines.extend(base_lines);
    // Heatmap baseline must be the actual equipped setup from the input profile.
    // This keeps matrix deltas aligned with Top Gear expectations.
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

    let mut combo_index: usize = 2;
    let mut scout = None;
    let mut above_target = Vec::new();

    let query = TrinketQuery {
        target_ilevel: normalized_target_ilevel(heatmap_target_ilevel),
        sources: heatmap_trinket_sources,
        locked_slot: normalized_locked_trinket_slot(heatmap_lock_trinket_slot),
        role_pools: heatmap_role_pools,
        ignore_spec_restrictions: heatmap_ignore_spec_restrictions,
        include_legacy: heatmap_include_legacy_trinkets,
    };

    // ---------- Trinket matrix ----------
    if include_trinket_matrix {
        let candidates = collect_trinket_candidates(class_name, &spec_name, &talents, &query)?;
        above_target = candidates
            .above_target
            .iter()
            .map(|variant| profileset_generator::writer::item_meta(&variant.item, ""))
            .collect();
        let trinkets: Vec<PairTrinket> = candidates.trinkets.iter().map(pair_trinket).collect();

        if let Some(slot) = query.locked_slot {
            let Some(fixed_item) = resolved
                .slots
                .get(slot)
                .and_then(|slot_res| slot_res.equipped.clone())
            else {
                return Err(format!(
                    "Could not resolve equipped {} for locked-slot trinket simulation.",
                    slot
                ));
            };
            let fixed_id = fixed_item.item_id;
            let fixed = pair_trinket(&HeatmapTrinketVariant {
                label: format!("{} ({})", fixed_item.name, fixed_item.ilevel),
                item: fixed_item,
            });
            let pairs = build_pairs(
                trinkets
                    .iter()
                    .zip(&candidates.trinkets)
                    .filter(|(_, variant)| variant.item.item_id != fixed_id)
                    .map(|(trinket, _)| match slot {
                        "trinket1" => (&fixed, trinket),
                        _ => (trinket, &fixed),
                    }),
                &talents,
            );
            combo_index += pairs.metadata.len();
            lines.extend(pairs.lines);
            combo_metadata.extend(pairs.metadata);
        } else if trinkets.len() > MAX_PAIRED_TRINKETS {
            let worn_id = resolved
                .slots
                .get("trinket1")
                .and_then(|slot| slot.equipped.as_ref())
                .map(|item| item.item_id);
            let always_paired = trinkets
                .iter()
                .zip(&candidates.trinkets)
                .find(|(_, variant)| Some(variant.item.item_id) == worn_id)
                .map(|(trinket, _)| trinket.scout_name.clone());
            for trinket in &trinkets {
                if Some(&trinket.scout_name) != always_paired.as_ref() {
                    lines.extend(profileset_lines(
                        &trinket.scout_name,
                        &[("trinket2", trinket)],
                        &talents,
                    ));
                }
            }
            combo_index += pair_count(MAX_PAIRED_TRINKETS);
            scout = Some(ScoutPlan {
                talents: talents.clone(),
                trinkets,
                always_paired,
            });
        } else {
            let pairs = build_pairs(every_pair(&trinkets.iter().collect::<Vec<_>>()), &talents);
            combo_index += pairs.metadata.len();
            lines.extend(pairs.lines);
            combo_metadata.extend(pairs.metadata);
        }
    }

    // ---------- Tier set matrix ----------
    if include_tier_matrix {
        let class_id = crate::types::class_data::class_wow_id(class_name).unwrap_or(0);
        if class_id > 0 {
            let tier_slots = ["head", "shoulder", "chest", "hands", "legs"];
            let mut tier_options: Vec<(String, crate::types::ResolvedItem)> = Vec::new();

            for slot in tier_slots {
                let Some(slot_res) = resolved.slots.get(slot) else {
                    continue;
                };
                let Some(equipped) = slot_res.equipped.as_ref() else {
                    continue;
                };
                let inv_type = gear_resolver::slot_to_inv_type(slot).unwrap_or(0);
                if inv_type == 0 {
                    continue;
                }
                let Some(tier_info) = crate::item_db::catalyst_tier_item(class_id, inv_type) else {
                    continue;
                };
                let mut converted = gear_resolver::build_catalyst_item(equipped, &tier_info, slot);
                converted.origin = crate::types::ItemOrigin::Bags;
                if converted.item_id == 0 || converted.simc_string.is_empty() {
                    continue;
                }
                tier_options.push((slot.to_string(), converted));
            }

            let n = tier_options.len();
            if n > 0 {
                for mask in 1..(1usize << n) {
                    if combo_index > 320 {
                        break;
                    }
                    let mut changed_meta: Vec<Value> = Vec::new();
                    let mut changed_slots: Vec<String> = Vec::new();
                    let piece_count = mask.count_ones();
                    let combo_name = format!("Heatmap Tier {} | {}p", combo_index - 1, piece_count);
                    lines.push(format!("### {}", combo_name));

                    for (idx, (slot, item)) in tier_options.iter().enumerate() {
                        if (mask & (1usize << idx)) == 0 {
                            continue;
                        }
                        changed_slots.push(slot.clone());
                        lines.push(format!(
                            "profileset.\"{}\"+={}={}",
                            combo_name, slot, item.simc_string
                        ));
                        changed_meta
                            .push(crate::profileset_generator::writer::item_meta(item, slot));
                    }
                    if !talents.is_empty() {
                        lines.push(format!(
                            "profileset.\"{}\"+=talents={}",
                            combo_name, talents
                        ));
                    }
                    lines.push(String::new());

                    changed_meta.push(json!({
                        "heatmap_kind":"tier",
                        "tier_pieces": piece_count,
                        "tier_slots": changed_slots,
                    }));
                    combo_metadata.insert(combo_name.clone(), changed_meta);
                    combo_index += 1;
                }
            }
        }
    }

    let combo_count = combo_index.saturating_sub(2);
    if combo_count == 0 {
        return Err("No heatmap combinations could be generated for this character.".to_string());
    }

    Ok(HeatmapBuild {
        input: lines.join("\n"),
        combo_count,
        combo_metadata,
        scout,
        trinkets_above_target: above_target,
    })
}

/// How many trinkets and pairs a Trinket Matrix sims, and what it leaves out.
fn preview_trinket_matrix(simc_input: &str, options: &SimOptions) -> Result<Value, String> {
    let class_name = crate::types::class_data::detect_class(simc_input)
        .ok_or("Could not detect character class from SimC input.")?;
    let parse_result = addon_parser::parse_simc_input(simc_input);
    let (_, equipped, talents, _) =
        profileset_generator::parser::parse_base_profile(&parse_result.base_profile);
    let spec_name = parse_result
        .character
        .spec
        .filter(|spec| !spec.is_empty())
        .or_else(|| crate::types::class_data::detect_spec(simc_input))
        .unwrap_or_default();
    let query = TrinketQuery {
        target_ilevel: normalized_target_ilevel(options.heatmap_target_ilevel),
        sources: &options.heatmap_trinket_sources,
        locked_slot: normalized_locked_trinket_slot(&options.heatmap_lock_trinket_slot),
        role_pools: &options.heatmap_role_pools,
        ignore_spec_restrictions: options.heatmap_ignore_spec_restrictions,
        include_legacy: options.heatmap_include_legacy_trinkets,
    };
    let candidates = collect_trinket_candidates(&class_name, &spec_name, &talents, &query)?;

    let count = candidates.trinkets.len();
    let combos = match query.locked_slot {
        Some(slot) => {
            let worn = equipped.get(slot).and_then(|item| gear_item_id(item));
            candidates
                .trinkets
                .iter()
                .filter(|variant| Some(variant.item.item_id) != worn)
                .count()
        }
        None => pair_count(count.min(MAX_PAIRED_TRINKETS)),
    };
    let describe = |variant: &HeatmapTrinketVariant, ilevel: i64| {
        json!({
            "item_id": variant.item.item_id,
            "name": variant.item.name,
            "ilevel": ilevel,
        })
    };
    let below_target: Vec<Value> = candidates
        .trinkets
        .iter()
        .filter_map(|variant| {
            let max = *candidates.max_ilevels.get(&variant.item.item_id)?;
            (max < query.target_ilevel).then(|| describe(variant, max))
        })
        .collect();
    let above_target: Vec<Value> = candidates
        .above_target
        .iter()
        .map(|variant| describe(variant, variant.item.ilevel))
        .collect();
    Ok(json!({
        "trinket_count": count,
        "combo_count": combos,
        "max_paired": MAX_PAIRED_TRINKETS,
        "needs_quick_test": query.locked_slot.is_none() && count > MAX_PAIRED_TRINKETS,
        "below_target": below_target,
        "above_target": above_target,
    }))
}

pub(in crate::server) async fn get_trinket_matrix_preview(
    req: web::Json<SimRequest>,
) -> HttpResponse {
    let preview = web::block(move || {
        let input = apply_talent_override(&req.simc_input, &req.options.talents);
        let input = apply_spec_override(&input, &req.options.spec_override);
        preview_trinket_matrix(&input, &req.options)
    })
    .await;
    match preview {
        Ok(Ok(preview)) => HttpResponse::Ok().json(preview),
        Ok(Err(detail)) => HttpResponse::BadRequest().json(json!({ "detail": detail })),
        Err(error) => {
            HttpResponse::InternalServerError().json(json!({ "detail": error.to_string() }))
        }
    }
}

pub(super) async fn create_trinket_tier_heatmap_sim(
    owner_id: String,
    auth: Arc<crate::server::auth_handlers::BlizzardAuthState>,
    simc_input: String,
    class_name: String,
    matrix_flags: (bool, bool),
    options: &SimOptions,
    store: web::Data<Arc<dyn JobStorage>>,
    simc_path: web::Data<PathBuf>,
    log_buffer: web::Data<Arc<LogBuffer>>,
) -> HttpResponse {
    let (include_trinket_matrix, include_tier_matrix) = matrix_flags;
    if !include_trinket_matrix && !include_tier_matrix {
        return HttpResponse::BadRequest().json(json!({
            "detail": "Enable at least one matrix option (Trinkets or Tier Sets)."
        }));
    }
    let build = match build_heatmap_profileset_input(
        &simc_input,
        &class_name,
        include_trinket_matrix,
        include_tier_matrix,
        options.heatmap_target_ilevel,
        &options.heatmap_trinket_sources,
        &options.heatmap_lock_trinket_slot,
        &options.heatmap_role_pools,
        options.heatmap_ignore_spec_restrictions,
        options.heatmap_include_legacy_trinkets,
    ) {
        Ok(v) => v,
        Err(detail) => return HttpResponse::BadRequest().json(json!({ "detail": detail })),
    };

    let mut generated_input = inject_expert_fields(&build.input, options);
    generated_input = apply_shared_simc_options(&generated_input, options, true);

    let resolved_threads = if options.threads == 0 {
        std::thread::available_parallelism()
            .map(|n| n.get() as u32)
            .unwrap_or(4)
    } else {
        options.threads
    };
    generated_input.push_str(&format!("\nthreads={}\n", resolved_threads));

    if let Some(resp) = validate_batch(&owner_id, &options.batch_id, store.get_ref().as_ref()) {
        return resp;
    }

    let mut job = Job::new(
        generated_input.clone(),
        "trinket_tier_heatmap".to_string(),
        options.iterations,
        options.fight_style.clone(),
        options.target_error,
    );
    job.owner_id = owner_id;
    job.options = Some(options.to_json_with_sim_type("trinket_tier_heatmap"));
    job.batch_id = options.batch_id.clone();
    let job_id = job.id.clone();
    let created_at = job.created_at.clone();

    let mut metadata = json!({
        "_combo_metadata": build.combo_metadata,
        "_combo_count": build.combo_count,
        "trinkets_above_target": build.trinkets_above_target,
    });
    if let Some(scout) = build.scout {
        metadata[ScoutPlan::METADATA_KEY] = json!(scout);
    }
    let meta_json = serde_json::to_string(&metadata).unwrap_or_default();
    job.combo_metadata_json = Some(meta_json);
    store.insert(job);

    let simc_binary = match resolve_simc_binary_for_request(simc_path.get_ref()) {
        Ok(path) => path,
        Err(detail) => return HttpResponse::BadRequest().json(json!({ "detail": detail })),
    };

    spawn_staged_sim(
        store.get_ref().clone(),
        auth,
        simc_binary,
        options.to_json_with_sim_type("trinket_tier_heatmap"),
        job_id.clone(),
        generated_input,
        build.combo_count,
        log_buffer.get_ref().clone(),
    );

    HttpResponse::Ok().json(SimResponse {
        id: job_id,
        status: "pending".to_string(),
        created_at,
    })
}
