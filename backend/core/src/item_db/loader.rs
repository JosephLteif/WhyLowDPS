use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use super::loot_source_rules;
use super::state;
use super::state::*;
use crate::types::class_data;
use crate::types::{class_data::ClassDef, class_data::SpecDef, BonusData, EnchantData, GameItem};
use std::sync::Arc;

pub fn load_items(data_dir: &Path) {
    let compact = data_dir.join("equippable-items.json");
    let full = data_dir.join("equippable-items-full.json");
    let path = if compact.exists() {
        compact
    } else if full.exists() {
        full
    } else {
        return;
    };

    let file = match fs::File::open(&path) {
        Ok(f) => f,
        Err(e) => {
            eprintln!("Failed to open items file {}: {}", path.display(), e);
            return;
        }
    };

    let data: Vec<GameItem> = serde_json::from_reader(std::io::BufReader::new(file))
        .unwrap_or_else(|e| {
            eprintln!("Failed to deserialize items JSON: {}", e);
            Vec::new()
        });

    let map: HashMap<u64, GameItem> = data.into_iter().map(|v| (v.id, v)).collect();
    println!("Loaded {} items", map.len());
    *ITEMS.write().unwrap() = Arc::new(map);
}

pub fn load_enchants(data_dir: &Path) {
    let path = data_dir.join("enchantments.json");
    if !path.exists() {
        return;
    }

    let file = match fs::File::open(&path) {
        Ok(f) => f,
        Err(_) => return,
    };

    let data: Vec<EnchantData> =
        serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default();

    let by_id: HashMap<u64, EnchantData> = data.iter().map(|v| (v.id, v.clone())).collect();

    let by_item_id: HashMap<u64, EnchantData> = data
        .into_iter()
        .filter_map(|v| {
            let item_id = v.item_id?;
            Some((item_id, v))
        })
        .collect();

    println!("Loaded {} enchants", by_id.len());
    *ENCHANTS.write().unwrap() = Arc::new(by_id);
    *ENCHANTS_BY_ITEM_ID.write().unwrap() = Arc::new(by_item_id);
}

pub fn load_bonuses(data_dir: &Path) {
    let path = data_dir.join("bonuses.json");
    if !path.exists() {
        return;
    }

    let file = match fs::File::open(&path) {
        Ok(f) => f,
        Err(_) => return,
    };

    let raw: HashMap<String, BonusData> =
        serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default();

    let map: HashMap<u64, BonusData> = raw
        .into_iter()
        .filter_map(|(k, v)| {
            let id = k.parse::<u64>().ok()?;
            Some((id, v))
        })
        .collect();

    let mut groups: HashMap<u64, Vec<(u64, u64)>> = HashMap::new();
    let mut max_season_id: u64 = 0;

    for (bid, bonus) in &map {
        if let Some(upgrade) = &bonus.upgrade {
            if let (Some(group), Some(level)) = (upgrade.group, upgrade.level) {
                groups.entry(group).or_default().push((*bid, level));
            }
            if let Some(sid) = upgrade.season_id {
                if sid > max_season_id {
                    max_season_id = sid;
                }
            }
        }
    }

    let active_season_id =
        active_season_value(data_dir).and_then(|season| season.get("id").and_then(Value::as_u64));
    *CURRENT_SEASON_ID.write().unwrap() = active_season_id.unwrap_or(max_season_id);
    let mut upgrade_max: HashMap<u64, u64> = HashMap::new();
    for members in groups.values() {
        let max_bonus_id = members
            .iter()
            .max_by_key(|(_, level)| *level)
            .map(|(id, _)| *id)
            .unwrap_or(0);
        for (bid, _) in members {
            upgrade_max.insert(*bid, max_bonus_id);
        }
    }

    println!(
        "Loaded {} bonuses, {} upgrade groups",
        map.len(),
        groups.len()
    );
    *BONUSES.write().unwrap() = Arc::new(map);
    *UPGRADE_MAX.write().unwrap() = Arc::new(upgrade_max);
}

pub fn load_bus_and_seasons(data_dir: &Path) {
    let bus_path = data_dir.join("bonus-upgrade-sets.json");
    let seasons_path = data_dir.join("seasons.json");
    if !bus_path.exists() {
        return;
    }

    let bus_file = match fs::File::open(&bus_path) {
        Ok(f) => f,
        Err(_) => return,
    };

    let bus_raw: HashMap<String, Vec<Value>> =
        serde_json::from_reader(std::io::BufReader::new(bus_file)).unwrap_or_default();

    let mut active_groups: Option<Vec<u64>> = None;
    if seasons_path.exists() {
        let s_file = match fs::File::open(&seasons_path) {
            Ok(f) => f,
            Err(_) => {
                *BONUSES.write().unwrap() = Arc::new(HashMap::new());
                return;
            }
        };
        let seasons: Vec<Value> =
            serde_json::from_reader(std::io::BufReader::new(s_file)).unwrap_or_default();

        if let Some(active) = seasons
            .iter()
            .find(|s| s.get("active").and_then(|a| a.as_bool()).unwrap_or(false))
        {
            let groups: Vec<u64> = active
                .get("bonusListGroups")
                .and_then(|g| g.as_array())
                .map(|arr| arr.iter().filter_map(|v| v.as_u64()).collect())
                .unwrap_or_default();
            active_groups = Some(groups);
        }
    }

    let bonuses_map = BONUSES.read().unwrap();
    let mut tracks: HashMap<UpgradeTrackKey, UpgradeTrackValue> = HashMap::new();
    let mut step_costs: HashMap<u64, HashMap<u64, u64>> = HashMap::new();
    let mut currencies: HashMap<u64, (String, String)> = HashMap::new();

    for (group_id_str, entries) in &bus_raw {
        let group_id: u64 = group_id_str.parse().unwrap_or(0);
        let is_active_group = active_groups
            .as_ref()
            .is_none_or(|groups| groups.contains(&group_id));
        for entry in entries {
            let name = entry.get("name").and_then(|n| n.as_str()).unwrap_or("");
            let level = entry.get("level").and_then(|l| l.as_u64()).unwrap_or(0);
            let max_level = entry.get("max").and_then(|m| m.as_u64()).unwrap_or(0);
            let ilvl = entry.get("itemLevel").and_then(|i| i.as_u64()).unwrap_or(0);
            let bonus_id = entry.get("bonusId").and_then(|b| b.as_u64()).unwrap_or(0);

            let quality = bonuses_map
                .get(&bonus_id)
                .and_then(|b| b.quality)
                .unwrap_or(4);

            // Keep the shared track index scoped to the active season. Other
            // consumers use it for current-season item generation, while the
            // upgrade comparer resolves item-specific values from BONUSES.
            if is_active_group && !name.is_empty() && level > 0 && max_level > 0 && ilvl > 0 {
                tracks.insert(
                    (name.to_string(), level, max_level),
                    (ilvl, bonus_id, quality),
                );
            }

            if bonus_id > 0 {
                if let Some(currency) = entry.get("currency") {
                    let cid = currency.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
                    let amount = currency.get("amount").and_then(|v| v.as_u64()).unwrap_or(0);
                    if cid > 0 && amount > 0 {
                        step_costs.entry(bonus_id).or_default().insert(cid, amount);
                        currencies.entry(cid).or_insert_with(|| {
                            let n = currency
                                .get("name")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let i = currency
                                .get("icon")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            (n, i)
                        });
                    }
                }
            }
        }
    }

    // Keep currency metadata available even when a data version omits the
    // legacy entry.currency object from bonus-upgrade-sets.
    let currency_types_path = data_dir.join("currency-types.json");
    if let Ok(file) = fs::File::open(currency_types_path) {
        let currency_types: HashMap<String, Value> =
            serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default();
        for (id, entry) in currency_types {
            let Ok(cid) = id.parse::<u64>() else {
                continue;
            };
            let name = entry
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let icon = entry
                .get("icon")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            if name.is_empty() && icon.is_empty() {
                continue;
            }
            let metadata = currencies.entry(cid).or_default();
            if metadata.0.is_empty() {
                metadata.0 = name;
            }
            if metadata.1.is_empty() {
                metadata.1 = icon;
            }
        }
    }

    println!("Indexed {} upgrade track entries", tracks.len());
    *UPGRADE_TRACKS.write().unwrap() = Arc::new(tracks);
    *UPGRADE_STEP_COSTS.write().unwrap() = Arc::new(step_costs);
    *CURRENCY_INFO.write().unwrap() = Arc::new(currencies);
}

pub fn load_instances(data_dir: &Path) {
    let raidbots_instances = read_json_array(&data_dir.join("instances.json"));
    let wow_instances = crate::game_data::instance_drops::load_instances_from_wow_content(data_dir);
    let active_season_name = read_active_season_metadata(data_dir).0;
    let instances = reconcile_instance_sources(
        raidbots_instances,
        wow_instances,
        active_season_name.as_deref(),
    );
    if !instances.is_empty() {
        *INSTANCES.write().unwrap() = instances;
        return;
    }
}

fn read_json_array(path: &Path) -> Vec<Value> {
    let Ok(file) = fs::File::open(path) else {
        return Vec::new();
    };
    serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default()
}

fn read_json_object(path: &Path) -> Value {
    let Ok(file) = fs::File::open(path) else {
        return json!({});
    };
    serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_else(|_| json!({}))
}

fn reconcile_instance_sources(
    primary: Vec<Value>,
    fallback: Vec<Value>,
    active_season_name: Option<&str>,
) -> Vec<Value> {
    let (mplus_ids, normal_dungeon_ids, raid_ids) =
        primary_current_instance_pools(&primary, active_season_name);
    let mut fallback_by_id = HashMap::new();
    let mut fallback_order = Vec::new();
    for row in fallback {
        if let Some(id) = row.get("id").and_then(Value::as_i64) {
            fallback_order.push(id);
            fallback_by_id.insert(id, row);
        }
    }

    let mut rows = Vec::new();
    let mut seen_ids = HashSet::new();

    for row in primary {
        let Some(id) = row.get("id").and_then(Value::as_i64) else {
            continue;
        };
        seen_ids.insert(id);
        rows.push(apply_primary_season_metadata(
            merge_instance_rows(fallback_by_id.remove(&id), row),
            &mplus_ids,
            &normal_dungeon_ids,
            &raid_ids,
        ));
    }

    for id in fallback_order {
        let Some(row) = fallback_by_id.remove(&id) else {
            continue;
        };
        let Some(id) = row.get("id").and_then(Value::as_i64) else {
            continue;
        };
        if seen_ids.insert(id) {
            rows.push(apply_primary_season_metadata(
                row,
                &mplus_ids,
                &normal_dungeon_ids,
                &raid_ids,
            ));
        }
    }

    rows
}

fn instance_pool_ids(primary: &[Value], pool_id: i64) -> HashSet<i64> {
    let Some(pool) = primary
        .iter()
        .find(|row| row.get("id").and_then(Value::as_i64) == Some(pool_id))
    else {
        return HashSet::new();
    };

    pool.get("encounters")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|encounter| encounter.get("id").and_then(Value::as_i64))
        .collect()
}

fn primary_current_instance_pools(
    primary: &[Value],
    active_season_name: Option<&str>,
) -> (HashSet<i64>, HashSet<i64>, HashSet<i64>) {
    let mplus_ids = instance_pool_ids(primary, -1);
    let normal_dungeon_ids = instance_pool_ids(primary, -32);

    let active_raid_encounter_ids = active_season_name
        .and_then(|season_name| {
            let season_name = season_name.to_ascii_lowercase();
            primary.iter().find_map(|row| {
                let name = row.get("name").and_then(Value::as_str)?;
                let pool_name = name.strip_suffix(" Raids")?;
                if season_name.contains(&pool_name.to_ascii_lowercase()) {
                    Some(
                        row.get("encounters")
                            .and_then(Value::as_array)
                            .into_iter()
                            .flatten()
                            .filter_map(|encounter| encounter.get("id").and_then(Value::as_i64))
                            .collect::<HashSet<_>>(),
                    )
                } else {
                    None
                }
            })
        })
        .unwrap_or_default();

    let mut raid_ids: HashSet<i64> = primary
        .iter()
        .filter(|row| {
            row.get("id")
                .and_then(Value::as_i64)
                .is_some_and(|id| id > 0)
                && row.get("type").and_then(Value::as_str) == Some("raid")
        })
        .filter(|row| {
            row.get("encounters")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .any(|encounter| {
                    encounter
                        .get("id")
                        .and_then(Value::as_i64)
                        .is_some_and(|id| active_raid_encounter_ids.contains(&id))
                })
        })
        .filter_map(|row| row.get("id").and_then(Value::as_i64))
        .collect();

    if raid_ids.is_empty() {
        raid_ids.extend(primary.iter().filter_map(|row| {
            let id = row.get("id").and_then(Value::as_i64)?;
            if id > 0
                && row.get("type").and_then(Value::as_str) == Some("raid")
                && row.get("current_season").and_then(Value::as_bool) == Some(true)
            {
                Some(id)
            } else {
                None
            }
        }));
    }

    (mplus_ids, normal_dungeon_ids, raid_ids)
}

fn apply_primary_season_metadata(
    mut row: Value,
    mplus_ids: &HashSet<i64>,
    normal_dungeon_ids: &HashSet<i64>,
    raid_ids: &HashSet<i64>,
) -> Value {
    let Some(id) = row.get("id").and_then(Value::as_i64) else {
        return row;
    };
    if id <= 0 {
        return row;
    }

    let Some(obj) = row.as_object_mut() else {
        return row;
    };
    match obj.get("type").and_then(Value::as_str) {
        Some("dungeon") if !mplus_ids.is_empty() || !normal_dungeon_ids.is_empty() => {
            obj.insert(
                "active_rotation".to_string(),
                json!(mplus_ids.contains(&id)),
            );
            obj.insert(
                "current_season".to_string(),
                json!(mplus_ids.contains(&id) || normal_dungeon_ids.contains(&id)),
            );
        }
        Some("raid") if !raid_ids.is_empty() => {
            let is_current_world_boss =
                obj.get("name").and_then(Value::as_str).is_some_and(|name| {
                    name.to_ascii_lowercase().contains("world boss")
                        && obj.get("current_season").and_then(Value::as_bool) == Some(true)
                });
            obj.insert(
                "current_season".to_string(),
                json!(raid_ids.contains(&id) || is_current_world_boss),
            );
        }
        _ => {}
    }
    row
}

fn merge_instance_rows(fallback: Option<Value>, primary: Value) -> Value {
    let Some(Value::Object(mut fallback)) = fallback else {
        return primary;
    };
    let Some(primary) = primary.as_object() else {
        return Value::Object(fallback);
    };

    for (key, value) in primary {
        if key == "encounters"
            && value
                .as_array()
                .is_some_and(|encounters| encounters.is_empty())
            && fallback
                .get(key)
                .and_then(Value::as_array)
                .is_some_and(|encounters| !encounters.is_empty())
        {
            continue;
        }
        if value.is_null()
            && fallback
                .get(key)
                .is_some_and(|fallback_value| !fallback_value.is_null())
        {
            continue;
        }
        fallback.insert(key.clone(), value.clone());
    }
    Value::Object(fallback)
}

pub fn load_encounter_drops() {
    let mut drops: HashMap<i64, Vec<GameItem>> = HashMap::new();
    let items_map = ITEMS.read().unwrap();
    for item in items_map.values() {
        if let Some(sources) = &item.sources {
            for src in sources {
                if let Some(eid) = src.encounter_id {
                    drops.entry(eid).or_default().push(item.clone());
                }
            }
        }
    }
    *DROPS_BY_ENCOUNTER.write().unwrap() = Arc::new(drops);
}

fn inferred_season_label() -> String {
    if let Some(name) = get_runtime_metadata()
        .get("season_name")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return name.to_string();
    }

    let season_id = *CURRENT_SEASON_ID.read().unwrap();
    if season_id > 0 {
        format!("Season {}", season_id)
    } else {
        "Current Season".to_string()
    }
}

fn read_active_season_metadata(data_dir: &Path) -> (Option<String>, Option<u64>, Option<u64>) {
    let active = active_season_value(data_dir);

    let season_name = active
        .as_ref()
        .and_then(|s| s.get("name"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let catalyst_currency = active
        .as_ref()
        .and_then(|s| s.get("itemConversionCurrency"))
        .and_then(|v| v.as_u64());
    let conversion_group_id = active
        .as_ref()
        .and_then(|s| s.get("itemConversionId"))
        .and_then(|v| v.as_u64());

    (season_name, catalyst_currency, conversion_group_id)
}

fn read_conversion_bonus_id(data_dir: &Path, preferred_group_id: Option<u64>) -> Option<u64> {
    let path = data_dir.join("item-conversions.json");
    if !path.exists() {
        return None;
    }
    let file = fs::File::open(&path).ok()?;
    let data: HashMap<String, Value> =
        serde_json::from_reader(std::io::BufReader::new(file)).ok()?;

    let selected_group = preferred_group_id.and_then(|id| data.get(&id.to_string()))?;

    selected_group
        .get("bonusIds")
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.iter().find_map(|v| v.as_u64()))
}

fn track_rank_index(name: &str) -> usize {
    TRACK_RANKS
        .iter()
        .position(|rank| rank.eq_ignore_ascii_case(name))
        .unwrap_or(usize::MAX / 2)
}

fn available_track_names() -> Vec<String> {
    let tracks = UPGRADE_TRACKS.read().unwrap();
    let mut seen = HashSet::<String>::new();
    let mut names: Vec<String> = tracks
        .keys()
        .filter_map(|(name, _, _)| {
            let key = name.to_ascii_lowercase();
            if seen.insert(key) {
                Some(name.clone())
            } else {
                None
            }
        })
        .collect();
    names.sort_by_key(|name| track_rank_index(name));
    names
}

fn pick_track_name(preferred: &str, available_tracks: &[String]) -> String {
    if let Some(exact) = available_tracks
        .iter()
        .find(|name| name.eq_ignore_ascii_case(preferred))
    {
        return exact.clone();
    }
    if available_tracks.is_empty() {
        return preferred.to_string();
    }

    let preferred_rank = track_rank_index(preferred);
    available_tracks
        .iter()
        .min_by_key(|name| track_rank_index(name).abs_diff(preferred_rank))
        .cloned()
        .unwrap_or_else(|| preferred.to_string())
}

fn track_max_level(track_name: &str) -> u64 {
    let tracks = UPGRADE_TRACKS.read().unwrap();
    tracks
        .keys()
        .filter(|(name, _, _)| name.eq_ignore_ascii_case(track_name))
        .map(|(_, _, max)| *max)
        .max()
        .unwrap_or(0)
}

fn clamp_level(level: u64, max_level: u64) -> u64 {
    if max_level == 0 {
        level
    } else {
        level.clamp(1, max_level)
    }
}

fn slugify_key(label: &str) -> String {
    label
        .trim()
        .to_ascii_lowercase()
        .replace([' ', '_'], "-")
        .replace("--", "-")
}

fn localized_or_string(value: &Value) -> Option<String> {
    if let Some(s) = value.as_str() {
        let trimmed = s.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    let obj = value.as_object()?;
    if let Some(en) = obj.get("en_US").and_then(|v| v.as_str()) {
        let trimmed = en.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    obj.values().find_map(|v| {
        v.as_str().and_then(|s| {
            let trimmed = s.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        })
    })
}

fn parse_u64_flexible(value: &Value) -> Option<u64> {
    if let Some(v) = value.as_u64() {
        return Some(v);
    }
    let s = value.as_str()?.trim();
    if s.is_empty() {
        return None;
    }
    let head = s.split('/').next().unwrap_or("").trim();
    if !head.is_empty() {
        if let Ok(v) = head.parse::<u64>() {
            return Some(v);
        }
    }
    let digits: String = s.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() {
        None
    } else {
        digits.parse::<u64>().ok()
    }
}

fn runtime_track_name(value: &Value) -> Option<String> {
    if let Some(s) = localized_or_string(value) {
        return Some(s);
    }
    let obj = value.as_object()?;
    if let Some(name) = obj.get("name").and_then(localized_or_string) {
        return Some(name);
    }
    if let Some(label) = obj.get("label").and_then(localized_or_string) {
        return Some(label);
    }
    obj.get("track").and_then(localized_or_string)
}

fn parse_runtime_difficulty_entry(
    entry: &Value,
    idx: usize,
    available_tracks: &[String],
) -> Option<Value> {
    let obj = entry.as_object()?;
    let label = obj
        .get("label")
        .or_else(|| obj.get("name"))
        .or_else(|| obj.get("difficultyLabel"))
        .and_then(localized_or_string)
        .unwrap_or_default();
    let key = obj
        .get("key")
        .and_then(localized_or_string)
        .or_else(|| {
            obj.get("id")
                .and_then(parse_u64_flexible)
                .map(|n| n.to_string())
        })
        .unwrap_or_else(|| {
            if label.is_empty() {
                format!("runtime-{}", idx)
            } else {
                slugify_key(&label)
            }
        });
    let label = if label.is_empty() { key.clone() } else { label };

    let track_raw = [
        "track",
        "trackName",
        "track_name",
        "upgradeTrack",
        "upgrade_track",
        "upgradeTrackName",
        "upgrade_track_name",
    ]
    .iter()
    .find_map(|k| obj.get(*k).and_then(runtime_track_name))
    .unwrap_or_default();
    if track_raw.trim().is_empty() {
        return None;
    }
    let track = pick_track_name(track_raw.trim(), available_tracks);
    let max_level = track_max_level(&track);
    let requested_level = [
        "level",
        "upgradeLevel",
        "upgrade_level",
        "trackLevel",
        "track_level",
    ]
    .iter()
    .find_map(|k| obj.get(*k).and_then(parse_u64_flexible))
    .unwrap_or(1);
    let level = clamp_level(requested_level.max(1), max_level);
    let sort_order = ["sortOrder", "sort_order", "order", "position"]
        .iter()
        .find_map(|k| obj.get(*k).and_then(parse_u64_flexible))
        .unwrap_or(100 + idx as u64);

    let mut out = serde_json::Map::new();
    out.insert("key".to_string(), json!(key));
    out.insert("label".to_string(), json!(label));
    out.insert("track".to_string(), json!(track));
    out.insert("level".to_string(), json!(level));
    out.insert("sortOrder".to_string(), json!(sort_order));
    if let Some(v) = obj.get("fixedIlvl").and_then(parse_u64_flexible) {
        out.insert("fixedIlvl".to_string(), json!(v));
    }
    if let Some(v) = obj.get("fixedQuality").and_then(parse_u64_flexible) {
        out.insert("fixedQuality".to_string(), json!(v));
    }
    Some(Value::Object(out))
}

fn parse_runtime_difficulty_entries(entries: &[Value], available_tracks: &[String]) -> Vec<Value> {
    entries
        .iter()
        .enumerate()
        .filter_map(|(idx, entry)| parse_runtime_difficulty_entry(entry, idx, available_tracks))
        .collect()
}

fn parse_runtime_difficulty_map(
    entries: &Map<String, Value>,
    available_tracks: &[String],
) -> Vec<Value> {
    entries
        .iter()
        .enumerate()
        .filter_map(|(idx, (key, value))| {
            let mut entry_obj = value.as_object().cloned()?;
            entry_obj
                .entry("key".to_string())
                .or_insert_with(|| json!(key.clone()));
            parse_runtime_difficulty_entry(&Value::Object(entry_obj), idx, available_tracks)
        })
        .collect()
}

fn is_difficulty_container_key(key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    k.contains("dungeon_difficult")
        || k.contains("mplus_difficult")
        || k.contains("keystone_difficult")
        || k == "difficulty_overrides"
        || k == "dungeon_difficulty_overrides"
        || k == "mplusdifficultyoverrides"
}

fn collect_runtime_difficulty_entries(
    container: &Value,
    available_tracks: &[String],
    out: &mut Vec<Value>,
    depth: usize,
) {
    if depth > 8 {
        return;
    }
    let Some(obj) = container.as_object() else {
        return;
    };

    for (key, value) in obj {
        if is_difficulty_container_key(key) {
            if let Some(arr) = value.as_array() {
                out.extend(parse_runtime_difficulty_entries(arr, available_tracks));
            }
            if let Some(map) = value.as_object() {
                out.extend(parse_runtime_difficulty_map(map, available_tracks));
            }
        }
        collect_runtime_difficulty_entries(value, available_tracks, out, depth + 1);
    }
}

fn runtime_mplus_difficulty_overrides(available_tracks: &[String]) -> Vec<Value> {
    let runtime = get_runtime_metadata();
    let mut collected: Vec<Value> = Vec::new();
    collect_runtime_difficulty_entries(&runtime, available_tracks, &mut collected, 0);
    collected
}

fn merge_mplus_difficulties(base: Vec<Value>, overrides: Vec<Value>) -> Vec<Value> {
    let mut merged: HashMap<String, Value> = HashMap::new();
    for entry in base {
        if let Some(key) = entry.get("key").and_then(|v| v.as_str()) {
            merged.insert(key.to_string(), entry);
        }
    }
    for entry in overrides {
        if let Some(key) = entry.get("key").and_then(|v| v.as_str()) {
            merged.insert(key.to_string(), entry);
        }
    }

    let mut values: Vec<Value> = merged.into_values().collect();
    values.sort_by(|a, b| {
        let sa = a.get("sortOrder").and_then(|v| v.as_u64()).unwrap_or(999);
        let sb = b.get("sortOrder").and_then(|v| v.as_u64()).unwrap_or(999);
        sa.cmp(&sb).then_with(|| {
            a.get("key")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .cmp(b.get("key").and_then(|v| v.as_str()).unwrap_or(""))
        })
    });
    values
}

/// Highest item level offset above the top track that still counts as this
/// season's loot. Neighbouring seasons are about 45 item levels apart.
const ABOVE_TRACK_ILVL_WINDOW: u64 = 15;

/// Find the bonus used for Mythic drops above the top upgrade track.
///
/// The feed does not name it, but it is the highest plain epic item level bonus
/// just above the track cap. Boosts are tagged, tracks carry `upgrade`, and
/// older or placeholder rows have a non-zero priority.
fn above_track_drop(top_track: &str) -> Value {
    let top_ilvl = UPGRADE_TRACKS
        .read()
        .unwrap()
        .iter()
        .filter(|((name, _, _), _)| name == top_track)
        .map(|(_, (ilvl, _, _))| *ilvl)
        .max();
    let Some(top_ilvl) = top_ilvl else {
        return Value::Null;
    };
    BONUSES
        .read()
        .unwrap()
        .iter()
        .filter(|(_, bonus)| {
            bonus.quality == Some(4) && bonus.upgrade.is_none() && bonus.tag.is_none()
        })
        .filter_map(|(id, bonus)| {
            let ilevel = bonus.ilevel.as_ref()?;
            let amount = ilevel.amount?;
            let in_window = amount > top_ilvl && amount <= top_ilvl + ABOVE_TRACK_ILVL_WINDOW;
            (ilevel.priority.unwrap_or(0) == 0 && in_window).then_some((amount, *id))
        })
        .max()
        .map(|(ilvl, bonus_id)| json!({ "ilvl": ilvl, "bonus_id": bonus_id, "quality": 4 }))
        .unwrap_or(Value::Null)
}

fn generated_season_config(data_dir: &Path) -> Value {
    let (season_name_from_file, catalyst_currency_from_file, conversion_group_id) =
        read_active_season_metadata(data_dir);
    let season_name = season_name_from_file.unwrap_or_else(inferred_season_label);
    let catalyst_currency_id = catalyst_currency_from_file.unwrap_or(0);
    let tier_set_bonus_id = read_conversion_bonus_id(data_dir, conversion_group_id).unwrap_or(0);

    let available_tracks = available_track_names();
    let upgrade_rules_available = ["Adventurer", "Veteran", "Champion", "Hero", "Myth"]
        .iter()
        .all(|name| {
            UPGRADE_TRACKS
                .read()
                .unwrap()
                .keys()
                .any(|(track, _, max_rank)| track == name && *max_rank > 0)
        });
    let adventurer_track = pick_track_name("Adventurer", &available_tracks);
    let veteran_track = pick_track_name("Veteran", &available_tracks);
    let champion_track = pick_track_name("Champion", &available_tracks);
    let hero_track = pick_track_name("Hero", &available_tracks);
    let myth_track = pick_track_name("Myth", &available_tracks);

    let adventurer_max = track_max_level(&adventurer_track);
    let champion_max = track_max_level(&champion_track);
    let hero_max = track_max_level(&hero_track);
    let myth_max = track_max_level(&myth_track);

    let (world_boss_rule_track, world_boss_rule_level) =
        loot_source_rules::default_rank(loot_source_rules::WORLD_BOSSES).unwrap_or(("Champion", 1));
    let world_boss_track = pick_track_name(world_boss_rule_track, &available_tracks);
    let world_boss_level = clamp_level(world_boss_rule_level, track_max_level(&world_boss_track));

    let heroic_level = clamp_level(4, adventurer_max);
    let mythic_zero_level = clamp_level(1, champion_max);
    let mplus2_level = clamp_level(2, champion_max);
    let mplus4_level = clamp_level(3, champion_max);
    let mplus5_level = clamp_level(4, champion_max);
    let mplus6_level = clamp_level(1, hero_max);
    let mplus7_level = clamp_level(1, hero_max);
    let mplus8_level = clamp_level(2, hero_max);
    let mplus10_level = clamp_level(3, hero_max);
    let vault0_level = clamp_level(4, champion_max);
    let vault2_level = clamp_level(1, hero_max);
    let vault4_level = clamp_level(2, hero_max);
    let vault6_level = clamp_level(3, hero_max);
    let vault79_level = clamp_level(4, hero_max);
    let vault10_level = clamp_level(1, myth_max);
    let base_mplus_difficulties = vec![
        json!({ "key": "heroic",    "label": "Heroic",     "track": adventurer_track, "level": heroic_level, "sortOrder": 1 }),
        json!({ "key": "mythic",    "label": "Mythic 0",   "track": champion_track,   "level": mythic_zero_level, "sortOrder": 2 }),
        json!({ "key": "mythic+2",  "label": "+2",         "track": champion_track,   "level": mplus2_level, "sortOrder": 3 }),
        json!({ "key": "mythic+3",  "label": "+3",         "track": champion_track,   "level": mplus2_level, "sortOrder": 4 }),
        json!({ "key": "mythic+4",  "label": "+4",         "track": champion_track,   "level": mplus4_level, "sortOrder": 5 }),
        json!({ "key": "mythic+5",  "label": "+5",         "track": champion_track,   "level": mplus5_level, "sortOrder": 6 }),
        json!({ "key": "mythic+6",  "label": "+6",         "track": hero_track,       "level": mplus6_level, "sortOrder": 7 }),
        json!({ "key": "mythic+7",  "label": "+7",         "track": hero_track,       "level": mplus7_level, "sortOrder": 8 }),
        json!({ "key": "mythic+8",  "label": "+8",         "track": hero_track,       "level": mplus8_level, "sortOrder": 9 }),
        json!({ "key": "mythic+9",  "label": "+9",         "track": hero_track,       "level": mplus8_level, "sortOrder": 10 }),
        json!({ "key": "mythic+10", "label": "+10",        "track": hero_track,       "level": mplus10_level, "sortOrder": 11 }),
        json!({ "key": "vault+0",   "label": "Vault M0",   "track": champion_track,   "level": vault0_level, "sortOrder": 12 }),
        json!({ "key": "vault+2-3", "label": "Vault +2-3", "track": hero_track,       "level": vault2_level, "sortOrder": 13 }),
        json!({ "key": "vault+4-5", "label": "Vault +4-5", "track": hero_track,       "level": vault4_level, "sortOrder": 14 }),
        json!({ "key": "vault+6",   "label": "Vault +6",   "track": hero_track,       "level": vault6_level, "sortOrder": 15 }),
        json!({ "key": "vault+7-9", "label": "Vault +7-9", "track": hero_track,       "level": vault79_level, "sortOrder": 16 }),
        json!({ "key": "vault+10",  "label": "Vault +10",  "track": myth_track,       "level": vault10_level, "sortOrder": 17 }),
    ];
    let runtime_overrides = runtime_mplus_difficulty_overrides(&available_tracks);
    let mplus_difficulties = merge_mplus_difficulties(base_mplus_difficulties, runtime_overrides);
    let default_mplus_difficulty = if mplus_difficulties
        .iter()
        .any(|d| d.get("key").and_then(|v| v.as_str()) == Some("mythic+10"))
    {
        "mythic+10".to_string()
    } else {
        mplus_difficulties
            .first()
            .and_then(|v| v.get("key"))
            .and_then(|v| v.as_str())
            .unwrap_or("mythic")
            .to_string()
    };

    let mut dungeon_difficulty_tracks = serde_json::Map::new();
    for difficulty in &mplus_difficulties {
        let Some(key) = difficulty.get("key").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(track) = difficulty.get("track").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(level) = difficulty.get("level").and_then(|v| v.as_u64()) else {
            continue;
        };
        dungeon_difficulty_tracks
            .insert(key.to_string(), json!({ "track": track, "level": level }));
    }

    json!({
      "season": season_name,
      "raidDifficulties": [
        { "key": "lfr",    "label": "Raid Finder", "track": veteran_track,  "level": 1, "sortOrder": 1 },
        { "key": "normal", "label": "Normal",      "track": champion_track, "level": 2, "sortOrder": 2 },
        { "key": "heroic", "label": "Heroic",      "track": hero_track,     "level": 3, "sortOrder": 3 },
        { "key": "mythic", "label": "Mythic",      "track": myth_track,     "level": 4, "sortOrder": 4 }
      ],
      "dungeonCategories": [
        {
          "key": "mplus",
          "label": "Mythic+",
          "poolInstanceId": -1,
          "defaultDifficulty": default_mplus_difficulty,
          "difficulties": mplus_difficulties
        },
        {
          "key": "normal-dungeons",
          "label": "Dungeons",
          "poolInstanceId": -32,
          "defaultDifficulty": "heroic",
          "difficulties": [
            { "key": "normal", "label": "Normal", "track": null, "level": 0, "sortOrder": 1, "fixedIlvl": 0, "fixedQuality": 3 },
            { "key": "heroic", "label": "Heroic", "track": adventurer_track, "level": heroic_level, "sortOrder": 2 },
            { "key": "mythic", "label": "Mythic", "track": champion_track, "level": mythic_zero_level, "sortOrder": 3 }
          ]
        }
      ],
      "aboveTrackDrop": above_track_drop(&myth_track),
      "encounterOverrides": [],
      "instanceOverrides": [],
      "raidDifficultyTracks": {
        "lfr": veteran_track,
        "normal": champion_track,
        "heroic": hero_track,
        "mythic": myth_track
      },
      "encounterUpgradeLevel": {},
      "dungeonNormal": { "ilvl": 0, "quality": 3 },
      "dungeonDifficultyTracks": dungeon_difficulty_tracks,
      "upgradeRulesAvailable": upgrade_rules_available,
      "worldBossTrack": world_boss_track,
      "worldBossLevel": world_boss_level,
      "sourceTracks": loot_source_rules::source_tracks(&available_tracks, track_max_level),
      "tierSetBonusId": tier_set_bonus_id,
      "catalyst_currency_id": catalyst_currency_id
    })
}

pub fn load_season_config(data_dir: &Path) {
    *SEASON_CONFIG.write().unwrap() = generated_season_config(data_dir);
}

fn read_seasons(data_dir: &Path) -> Vec<Value> {
    fs::File::open(data_dir.join("seasons.json"))
        .ok()
        .and_then(|file| serde_json::from_reader(std::io::BufReader::new(file)).ok())
        .unwrap_or_default()
}

fn active_season_value(data_dir: &Path) -> Option<Value> {
    let mut active = read_seasons(data_dir)
        .into_iter()
        .filter(|season| season.get("active").and_then(Value::as_bool) == Some(true));
    let first = active.next()?;
    if active.next().is_some() {
        return None;
    }
    Some(first)
}

fn active_short_name(season: &Value) -> Option<String> {
    season
        .get("shortName")
        .or_else(|| season.get("short_name"))
        .and_then(Value::as_str)
        .map(str::to_ascii_lowercase)
        .filter(|value| !value.is_empty())
}

/// Late-season item boosts (Voidforged, Venomforged, ...) published for a season.
/// Seasons that have not published any return an empty list.
fn season_item_boosts(season: &Value, bonuses: &HashMap<u64, BonusData>) -> Vec<Value> {
    let label = season
        .get("boostLabel")
        .and_then(Value::as_str)
        .unwrap_or_default();
    season
        .get("boostUpgrades")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|boost| {
            let item_id = boost.get("id").and_then(Value::as_u64)?;
            let bonus_id = boost.get("bonusId").and_then(Value::as_u64)?;
            let item_level = boost.get("itemLevel").and_then(Value::as_u64)?;
            let group = boost.get("upgradeGroup").and_then(Value::as_u64);
            let top_rank = group.and_then(|group| {
                bonuses
                    .values()
                    .filter_map(|bonus| bonus.upgrade.as_ref())
                    .filter(|upgrade| upgrade.group == Some(group))
                    .max_by_key(|upgrade| upgrade.level)
            });
            // An older season can use the same track name, so the item's own bonus
            // IDs decide whether it belongs to the track this boost extends.
            let mut track_bonus_ids: Vec<u64> = bonuses
                .iter()
                .filter(|(_, bonus)| {
                    group.is_some()
                        && bonus.upgrade.as_ref().and_then(|upgrade| upgrade.group) == group
                })
                .map(|(id, _)| *id)
                .collect();
            track_bonus_ids.sort_unstable();
            Some(json!({
                "item_id": item_id,
                "item_name": boost.get("itemName").and_then(Value::as_str).unwrap_or(label),
                "item_icon": boost.get("itemIcon").and_then(Value::as_str).unwrap_or_default(),
                "label": label,
                "bonus_id": bonus_id,
                "item_level": item_level,
                "slots": boost.get("slots").cloned().unwrap_or_else(|| json!([])),
                "track": top_rank.and_then(|upgrade| upgrade.name.clone()),
                "base_item_level": top_rank.and_then(|upgrade| upgrade.ilevel),
                "track_bonus_ids": track_bonus_ids,
                "crafted": boost.get("sparkId").is_some(),
                "active": season.get("active").and_then(Value::as_bool).unwrap_or(false),
            }))
        })
        .collect()
}

/// The number in "Season 2", or None when the text names no season.
fn season_number(text: &str) -> Option<u64> {
    let mut words = text.split(|c: char| !c.is_ascii_alphanumeric());
    while let Some(word) = words.next() {
        if word.eq_ignore_ascii_case("season") {
            return words.next()?.parse().ok();
        }
    }
    None
}

/// Crafted pools are published per expansion and item quality, for example
/// `professionMidnightEpic`. `quality` is the lowercase ending.
fn profession_pool(instances: &[Value], season: &Value, quality: &str) -> Option<i64> {
    let expansion: String = season
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_ascii_lowercase()
        .split(" season")
        .next()
        .unwrap_or_default()
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .collect();
    let rows: Vec<(i64, String)> = instances
        .iter()
        .filter_map(|row| {
            let kind = row.get("type")?.as_str()?.to_ascii_lowercase();
            let group = kind.strip_prefix("profession")?.strip_suffix(quality)?;
            Some((row.get("id")?.as_i64()?, group.to_string()))
        })
        .collect();
    if let [(id, _)] = rows.as_slice() {
        return Some(*id);
    }
    let mut matching = rows.iter().filter(|(_, group)| *group == expansion);
    let first = matching.next()?;
    matching.next().is_none().then_some(first.0)
}

/// Bonus rolls need both a currency and a loot pool in the active season.
fn bonus_roll_pool(instances: &[Value], season: &Value) -> Option<i64> {
    season
        .get("bonusRollCurrency")?
        .get("id")?
        .as_u64()
        .filter(|id| *id > 0)?;
    let pool_id = season.get("bonusRollGroupId")?.as_i64()?;
    instances
        .iter()
        .any(|row| row.get("id").and_then(Value::as_i64) == Some(pool_id))
        .then_some(pool_id)
}

fn seasonal_pool(instances: &[Value], season: &Value, category: &str) -> Option<i64> {
    match category {
        "bonus_roll" => return bonus_roll_pool(instances, season),
        "crafted_epic" => return profession_pool(instances, season, "epic"),
        "crafted_rare" => return profession_pool(instances, season, "rare"),
        "crafted_pvp" => return profession_pool(instances, season, "pvp"),
        _ => {}
    }
    let short_name = active_short_name(season);
    let active_number = season
        .get("name")
        .and_then(Value::as_str)
        .and_then(season_number);
    let candidates = instances.iter().filter_map(|row| {
        let id = row.get("id").and_then(Value::as_i64)?;
        let kind = row.get("type").and_then(Value::as_str).unwrap_or_default();
        let matches = match category {
            "delves" => kind.starts_with("delve-") || kind == "delve",
            "prey" => kind.starts_with("prey-") || kind == "prey",
            "catalyst" => kind == "catalyst",
            // Conquest is the headline PvP pool; the others stay addressable.
            "pvp" | "pvp_conquest" => kind == "pvp-conquest",
            "pvp_honor" => kind == "pvp-honor",
            "pvp_world" => kind == "pvp-world",
            "raids" => kind == "raid" && id < 0,
            _ => false,
        };
        if !matches {
            return None;
        }
        let name = row
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_ascii_lowercase();
        let type_matches = short_name
            .as_deref()
            .is_some_and(|short| kind.contains(short) || name.contains(short));
        let pool_number = season_number(&name);
        // Types such as `prey-mid2` name their season; its number alone repeats every expansion.
        let names_season = short_name.is_some()
            && kind
                .split_once('-')
                .is_some_and(|(_, suffix)| suffix.ends_with(|c: char| c.is_ascii_digit()));
        let season_matches = !names_season && pool_number.is_some() && pool_number == active_number;
        // A pool that names another season must not stand in for a missing one.
        let other_season = !matches!(category, "raids" | "catalyst")
            && (names_season || (pool_number.is_some() && active_number.is_some()));
        Some((id, type_matches, season_matches, other_season))
    });

    let rows: Vec<(i64, bool, bool, bool)> = candidates.collect();
    if let [(id, type_matches, season_matches, other_season)] = rows.as_slice() {
        return (*type_matches || *season_matches || !*other_season).then_some(*id);
    }
    // The short name is exact; "Season 1" also exists in earlier expansions.
    let by_type: Vec<i64> = rows.iter().filter(|row| row.1).map(|row| row.0).collect();
    let matching: Vec<i64> = if by_type.is_empty() {
        rows.iter().filter(|row| row.2).map(|row| row.0).collect()
    } else {
        by_type
    };
    if matching.len() == 1 {
        matching.first().copied()
    } else {
        None
    }
}

fn resolved_option_expansion() -> Option<i64> {
    let catalogs = [
        state::FLASK_OPTIONS_RAW.read().unwrap().clone(),
        state::FOOD_OPTIONS_RAW.read().unwrap().clone(),
        state::POTION_OPTIONS_RAW.read().unwrap().clone(),
        state::AUGMENT_OPTIONS_RAW.read().unwrap().clone(),
        state::TEMP_ENCHANT_OPTIONS_RAW.read().unwrap().clone(),
    ];
    let mut counts: HashMap<i64, usize> = HashMap::new();
    for catalog in catalogs.iter().filter(|catalog| !catalog.is_empty()) {
        let mut expansions = catalog
            .iter()
            .filter_map(|entry| entry.get("expansion").and_then(Value::as_i64))
            .collect::<Vec<_>>();
        expansions.sort_unstable();
        expansions.dedup();
        if let Some(expansion) = expansions.last() {
            *counts.entry(*expansion).or_default() += 1;
        }
    }
    counts
        .into_iter()
        .filter(|(_, count)| *count >= 3)
        .max_by_key(|(expansion, _)| *expansion)
        .map(|(expansion, _)| expansion)
}

pub fn load_game_context(data_dir: &Path) {
    let Some(season) = active_season_value(data_dir) else {
        *state::GAME_CONTEXT.write().unwrap() = json!({
            "schema_version": 1,
            "capabilities": { "season": { "status": "unavailable", "reason": "expected exactly one active season" } }
        });
        return;
    };

    let season_id = season.get("id").and_then(Value::as_u64);
    let season_name = season.get("name").and_then(Value::as_str).unwrap_or("");
    let short_name = active_short_name(&season);
    // Past seasons stay listed so older results keep their labels.
    let item_boosts: Vec<Value> = {
        let bonuses = BONUSES.read().unwrap();
        read_seasons(data_dir)
            .iter()
            .flat_map(|entry| season_item_boosts(entry, &bonuses))
            .collect()
    };
    let instances = state::INSTANCES.read().unwrap().clone();
    let mut pools = serde_json::Map::new();
    if instances
        .iter()
        .any(|instance| instance.get("id").and_then(Value::as_i64) == Some(-1))
    {
        pools.insert("mplus".to_string(), json!(-1));
    }
    if instances
        .iter()
        .any(|instance| instance.get("id").and_then(Value::as_i64) == Some(-32))
    {
        pools.insert("normal_dungeons".to_string(), json!(-32));
    }
    for category in [
        "raids",
        "delves",
        "prey",
        "pvp",
        "pvp_conquest",
        "pvp_honor",
        "pvp_world",
        "catalyst",
        "crafted_epic",
        "crafted_rare",
        "crafted_pvp",
        "bonus_roll",
    ] {
        if let Some(id) = seasonal_pool(&instances, &season, category) {
            pools.insert(category.to_string(), json!(id));
        }
    }
    let pool_members = pools
        .iter()
        .filter_map(|(category, pool_id)| {
            let pool_id = pool_id.as_i64()?;
            let members = instances
                .iter()
                .find(|instance| instance.get("id").and_then(Value::as_i64) == Some(pool_id))
                .and_then(|instance| instance.get("encounters"))
                .and_then(Value::as_array)
                .map(|entries| {
                    entries
                        .iter()
                        .filter_map(|entry| entry.get("id").and_then(Value::as_i64))
                        .map(Value::from)
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            Some((category.clone(), Value::Array(members)))
        })
        .collect::<serde_json::Map<_, _>>();

    let classes = class_data::CLASSES
        .read()
        .unwrap()
        .iter()
        .map(|class| {
            json!({
                "name": class.name,
                "aliases": class.aliases,
                "wow_id": class_data::class_wow_id(&class.name),
                "specs": class.specs.iter().map(|spec| json!({
                    "name": spec.name,
                    "id": spec.id,
                })).collect::<Vec<_>>(),
            })
        })
        .collect::<Vec<_>>();

    let mut warnings = Vec::new();
    let option_expansion = resolved_option_expansion();
    if option_expansion.is_none() {
        warnings.push("consumable expansion could not be resolved from live catalogs".to_string());
    }
    if !pools.contains_key("raids") {
        warnings.push("active raid pool could not be selected unambiguously".to_string());
    }
    let classes_available = !classes.is_empty();
    let talents_available = !state::TALENT_TREES.read().unwrap().is_empty();

    let metadata = read_json_object(&data_dir.join("metadata.json"));
    let runtime = get_runtime_metadata();
    let season_periods = runtime
        .get("period_details")
        .filter(|periods| periods.as_array().is_some_and(|items| !items.is_empty()))
        .cloned()
        .or_else(|| {
            runtime
                .get("season_api_data")
                .and_then(|data| data.get("periods"))
                .cloned()
        })
        .unwrap_or_else(|| json!([]));
    let context = json!({
        "schema_version": 1,
        "active_season": {
            "id": season_id,
            "name": season_name,
            "short_name": short_name,
            "periods": season_periods,
        },
        "pools": pools,
        "pool_members": pool_members,
        "current_expansion": { "number": option_expansion },
        "classes": classes,
        "rules": {
            "catalyst_currency_id": season.get("itemConversionCurrency").and_then(Value::as_u64).unwrap_or(0),
            "item_conversion_id": season.get("itemConversionId").and_then(Value::as_u64),
            "item_boosts": item_boosts,
            "dps_enchant_slots": season.get("dpsEnchantSlots").cloned().unwrap_or_else(|| json!([])),
            "upgrade_track_fingerprint": state::UPGRADE_TRACKS.read().unwrap().keys().map(|(name, _, max)| format!("{name}:{max}")).collect::<Vec<_>>(),
            "upgrade_rules_available": crate::item_db::season_cfg().get("upgradeRulesAvailable").and_then(Value::as_bool).unwrap_or(false),
        },
        "source": {
            "environment": metadata.get("environment"),
            "raidbots_build": metadata.get("wowBuild"),
            "raidbots_content_hash": metadata.get("contentHash"),
            "raidbots_generated_at": metadata.get("generatedAt"),
            "runtime_last_sync": runtime.get("last_sync"),
        },
        "capabilities": {
            "season": { "status": "ready" },
            "mplus": { "status": if pools.contains_key("mplus") { "ready" } else { "unavailable" } },
            "normal_dungeons": { "status": if pools.contains_key("normal_dungeons") { "ready" } else { "unavailable" } },
            "raids": { "status": if pools.contains_key("raids") { "ready" } else { "unavailable" } },
            "delves": { "status": if pools.contains_key("delves") { "ready" } else { "unavailable" } },
            "prey": { "status": if pools.contains_key("prey") { "ready" } else { "unavailable" } },
            "pvp": { "status": if pools.contains_key("pvp") { "ready" } else { "unavailable" } },
            "consumables": { "status": if option_expansion.is_some() { "ready" } else { "degraded" } },
            "catalyst": { "status": if season.get("itemConversionCurrency").and_then(Value::as_u64).unwrap_or(0) > 0 { "ready" } else { "unavailable" } },
            "classes": { "status": if classes_available { "ready" } else { "unavailable" } },
            "talents": { "status": if talents_available { "ready" } else { "unavailable" } },
            "upgrade_rules": { "status": if crate::item_db::season_cfg().get("upgradeRulesAvailable").and_then(Value::as_bool) == Some(true) { "ready" } else { "unavailable" } },
        },
        "warnings": warnings,
    });
    *state::GAME_CONTEXT.write().unwrap() = context;
}

pub fn load_item_limit_categories(data_dir: &Path) {
    // Start with crafting-derived limit categories (embellishments, tinker-like effects).
    let mut lookup: HashMap<u64, (u64, u64)> = super::crafting::get_crafting_limit_categories();

    let path = data_dir.join("item-limit-categories.json");
    if path.exists() {
        let file = match fs::File::open(&path) {
            Ok(f) => f,
            Err(_) => {
                *ITEM_LIMIT_CATS.write().unwrap() = Arc::new(lookup);
                return;
            }
        };
        let raw: HashMap<String, Value> =
            serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default();

        let cats: HashMap<u64, u64> = raw
            .into_iter()
            .filter_map(|(k, v): (String, Value)| {
                let id = k.parse::<u64>().ok()?;
                let qty = v.get("quantity")?.as_u64()?;
                Some((id, qty))
            })
            .collect();

        let bonuses = BONUSES.read().unwrap();
        for (bid, bonus) in bonuses.iter() {
            if let Some(cat_id) = bonus.item_limit_category {
                if let Some(&qty) = cats.get(&cat_id) {
                    lookup.insert(*bid, (cat_id, qty));
                }
            }
        }
    }

    *ITEM_LIMIT_CATS.write().unwrap() = Arc::new(lookup);
}

pub fn load_talents(data_dir: &Path) {
    let path = data_dir.join("talents.json");
    if !path.exists() {
        return;
    }

    let file = match fs::File::open(&path) {
        Ok(f) => f,
        Err(_) => return,
    };
    let data: Vec<Value> =
        serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default();

    let map: HashMap<u64, Value> = data
        .into_iter()
        .filter_map(|v| {
            let spec_id = v.get("specId")?.as_u64()?;
            Some((spec_id, v))
        })
        .collect();
    *TALENT_TREES.write().unwrap() = Arc::new(map);
}

pub fn load_squish_data(data_dir: &Path) {
    let era_path = data_dir.join("item-squish-era.json");
    if era_path.exists() {
        let file = match fs::File::open(&era_path) {
            Ok(f) => f,
            Err(_) => return,
        };
        let data: Vec<Value> =
            serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default();
        let map: HashMap<u64, u64> = data
            .iter()
            .filter_map(|entry| {
                let id = entry.get("id")?.as_u64()?;
                let curve_id = entry.get("curveId")?.as_u64()?;
                if curve_id > 0 {
                    Some((id, curve_id))
                } else {
                    None
                }
            })
            .collect();
        *SQUISH_ERAS.write().unwrap() = Arc::new(map);
    }

    let curve_path = data_dir.join("item-curves.json");
    if curve_path.exists() {
        let file = match fs::File::open(&curve_path) {
            Ok(f) => f,
            Err(_) => return,
        };
        let data: HashMap<String, Value> =
            serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default();
        let map: HashMap<u64, Vec<(u64, u64)>> = data
            .into_iter()
            .filter_map(|(key, val)| {
                let curve_id = key.parse::<u64>().ok()?;
                let points = val.get("points")?.as_array()?;
                let mut pts: Vec<(u64, u64)> = points
                    .iter()
                    .filter_map(|p| {
                        let old = p.get("playerLevel")?.as_u64()?;
                        let new = p.get("itemLevel")?.as_u64()?;
                        Some((old, new))
                    })
                    .collect();
                pts.sort_by_key(|(old, _)| *old);
                Some((curve_id, pts))
            })
            .collect();
        *ITEM_CURVES.write().unwrap() = Arc::new(map);
    }
}

pub fn load_catalyst_conversions(data_dir: &Path) {
    *CATALYST.write().unwrap() = Arc::new(CatalystData::default());
    let path = data_dir.join("item-conversions.json");
    if !path.exists() {
        return;
    }

    let file = match fs::File::open(&path) {
        Ok(f) => f,
        Err(_) => return,
    };
    let data: HashMap<String, Value> =
        serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default();

    let (_, _, preferred_group_id) = read_active_season_metadata(data_dir);
    let selected_group_id = preferred_group_id
        .filter(|id| data.contains_key(&id.to_string()))
        .or_else(|| data.keys().filter_map(|k| k.parse::<u64>().ok()).max());

    if let Some(group_id) = selected_group_id {
        if let Some(group) = data.get(&group_id.to_string()) {
            let mut tier_items: HashMap<(u64, u64), CatalystTierItem> = HashMap::new();
            let mut tier_item_ids: HashSet<u64> = HashSet::new();

            if let Some(items) = group.get("items").and_then(|v| v.as_array()) {
                // For now, we'll keep catalyst items as Value in the internal loop
                // but we should eventually type them too if they map to GameItem.
                // Catalyst data is often a subset or different shape.
                for item in items {
                    let item_id = match item.get("id").and_then(|v| v.as_u64()) {
                        Some(id) => id,
                        None => continue,
                    };
                    let mut inv_type = match item.get("inventoryType").and_then(|v| v.as_u64()) {
                        Some(t) => t,
                        None => continue,
                    };
                    if inv_type == 20 {
                        inv_type = 5;
                    }
                    let has_set = item.get("itemSetId").and_then(|v| v.as_u64()).is_some();
                    if has_set {
                        tier_item_ids.insert(item_id);
                    }
                    let bonus_ids: Vec<u64> = item
                        .get("bonusLists")
                        .and_then(|v| v.as_array())
                        .map(|arr| arr.iter().filter_map(|v| v.as_u64()).collect())
                        .unwrap_or_default();

                    let tier_item = CatalystTierItem {
                        item_id,
                        name: item
                            .get("name")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string(),
                        icon: item
                            .get("icon")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string(),
                        has_set,
                        bonus_ids,
                    };

                    let classes = item
                        .get("allowableClasses")
                        .and_then(|v| v.as_array())
                        .map(|arr| arr.iter().filter_map(|v| v.as_u64()).collect::<Vec<_>>())
                        .unwrap_or_default();

                    for class_id in &classes {
                        tier_items.insert((*class_id, inv_type), tier_item.clone());
                    }
                }
            }

            let catalyst_currency_id = super::season_cfg()
                .get("catalyst_currency_id")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);

            *CATALYST.write().unwrap() = Arc::new(CatalystData {
                tier_items,
                tier_item_ids,
                catalyst_currency_id,
            });
        }
    }
}

pub fn load_classes(data_dir: &Path) {
    class_data::set_class_trait_spec_ids(HashMap::new());
    class_data::set_class_wow_ids(HashMap::new());
    class_data::set_spec_to_wow_class(HashMap::new());

    // Primary source: class-traits.json (contains authoritative class -> spec ID mapping).
    let traits_path = data_dir.join("class-traits.json");
    let mut class_id_map: HashMap<String, u64> = HashMap::new();
    let mut spec_class_map: HashMap<u64, u64> = HashMap::new();
    let trait_map: HashMap<String, Vec<u64>> = if traits_path.exists() {
        fs::read_to_string(&traits_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
            .and_then(|root| root.as_array().cloned())
            .map(|rows| {
                let mut out: HashMap<String, Vec<u64>> = HashMap::new();
                for row in rows {
                    let class_id = row.get("classId").and_then(|v| v.as_u64()).unwrap_or(0);
                    let class_name = row
                        .get("className")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_lowercase().replace(' ', "_"));
                    let Some(class_name) = class_name else {
                        continue;
                    };
                    let specs = row
                        .get("specs")
                        .and_then(|v| v.as_array())
                        .map(|arr| arr.iter().filter_map(|v| v.as_u64()).collect::<Vec<_>>())
                        .unwrap_or_default();
                    if specs.is_empty() {
                        continue;
                    }
                    if class_id > 0 {
                        class_id_map.insert(class_name.clone(), class_id);
                        for sid in &specs {
                            spec_class_map.insert(*sid, class_id);
                        }
                    }
                    let entry = out.entry(class_name).or_default();
                    for spec_id in specs {
                        if !entry.contains(&spec_id) {
                            entry.push(spec_id);
                        }
                    }
                }
                out
            })
            .unwrap_or_default()
    } else {
        HashMap::new()
    };
    if !trait_map.is_empty() || !class_id_map.is_empty() || !spec_class_map.is_empty() {
        println!(
            "Loaded class trait spec map for {} classes",
            trait_map.len()
        );
        class_data::set_class_trait_spec_ids(trait_map);
        class_data::set_class_wow_ids(class_id_map);
        class_data::set_spec_to_wow_class(spec_class_map);
    }

    // Enrich with spec names from talents.json to avoid hardcoded class/spec tables.
    let mut spec_name_by_id: HashMap<u64, String> = HashMap::new();
    if let Ok(file) = fs::File::open(data_dir.join("talents.json")) {
        let data: Vec<Value> =
            serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default();
        for row in data {
            let sid = row.get("specId").and_then(|v| v.as_u64()).unwrap_or(0);
            let sname = row
                .get("specName")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            if sid > 0 && !sname.is_empty() {
                spec_name_by_id.insert(sid, sname.to_string());
            }
        }
    }

    let mut classes: Vec<ClassDef> = Vec::new();
    for (class_name, spec_ids) in class_data::CLASS_TRAIT_SPEC_IDS.read().unwrap().iter() {
        let mut specs: Vec<SpecDef> = spec_ids
            .iter()
            .map(|sid| SpecDef {
                name: spec_name_by_id
                    .get(sid)
                    .cloned()
                    .unwrap_or_else(|| format!("spec_{}", sid)),
                id: *sid,
                weapon_subclasses: Vec::new(),
                primary_stats: Vec::new(),
                can_dual_wield: false,
                can_use_shield: false,
                can_use_offhand: false,
            })
            .collect();
        specs.sort_by_key(|s| s.id);

        let aliases = match class_name.as_str() {
            "death_knight" => vec!["deathknight".to_string()],
            "demon_hunter" => vec!["demonhunter".to_string()],
            _ => Vec::new(),
        };

        classes.push(ClassDef {
            name: class_name.clone(),
            aliases,
            max_armor: 0,
            weapons: Vec::new(),
            specs,
        });
    }
    classes.sort_by(|a, b| a.name.cmp(&b.name));
    *class_data::CLASSES.write().unwrap() = Arc::new(classes);
}

pub fn derive_class_profiles_from_items() {
    let items = ITEMS.read().unwrap().clone();
    if items.is_empty() {
        return;
    }

    let mut classes = class_data::CLASSES.read().unwrap().as_ref().clone();
    if classes.is_empty() {
        return;
    }

    let mut class_idx_by_id: HashMap<u64, usize> = HashMap::new();
    for (idx, class_def) in classes.iter().enumerate() {
        if let Some(cid) = class_data::class_wow_id(&class_def.name) {
            class_idx_by_id.insert(cid, idx);
        }
    }
    if class_idx_by_id.is_empty() {
        return;
    }

    let mut spec_idx_by_id: HashMap<u64, (usize, usize)> = HashMap::new();
    for (ci, class_def) in classes.iter().enumerate() {
        for (si, spec) in class_def.specs.iter().enumerate() {
            spec_idx_by_id.insert(spec.id, (ci, si));
        }
    }

    let mut class_weapon_sets: Vec<HashSet<u64>> = vec![HashSet::new(); classes.len()];
    let mut class_primary_counts: Vec<HashMap<u64, u64>> = vec![HashMap::new(); classes.len()];
    let mut class_max_armor: Vec<u64> = vec![0; classes.len()];
    let mut spec_weapon_sets: Vec<Vec<HashSet<u64>>> = classes
        .iter()
        .map(|c| (0..c.specs.len()).map(|_| HashSet::new()).collect())
        .collect();
    let mut spec_primary_counts: Vec<Vec<HashMap<u64, u64>>> = classes
        .iter()
        .map(|c| (0..c.specs.len()).map(|_| HashMap::new()).collect())
        .collect();
    let mut spec_can_shield: Vec<Vec<bool>> = classes
        .iter()
        .map(|c| (0..c.specs.len()).map(|_| false).collect())
        .collect();
    let mut spec_can_offhand: Vec<Vec<bool>> = classes
        .iter()
        .map(|c| (0..c.specs.len()).map(|_| false).collect())
        .collect();
    let mut spec_can_dual: Vec<Vec<bool>> = classes
        .iter()
        .map(|c| (0..c.specs.len()).map(|_| false).collect())
        .collect();

    for item in items.values() {
        let inv_type = item.inventory_type.unwrap_or(0) as u64;
        let item_class = item.class.unwrap_or(0) as u64;
        let sub = item.subclass.unwrap_or(0) as u64;
        let item_primary_stats: HashSet<u64> = item
            .stats
            .as_ref()
            .map(|stats| {
                let mut out = HashSet::<u64>::new();
                for stat in stats {
                    if matches!(stat.id, 3..=5) {
                        out.insert(stat.id);
                    }
                }
                out
            })
            .unwrap_or_default();

        let mut explicit_class_ids: HashSet<u64> = item
            .classes
            .as_ref()
            .map(|v| v.iter().copied().collect())
            .unwrap_or_default();
        if let Some(specs) = &item.specs {
            for id in specs {
                if *id > 0 && *id <= 13 {
                    explicit_class_ids.insert(*id);
                }
            }
        }

        for class_id in explicit_class_ids {
            if let Some(&ci) = class_idx_by_id.get(&class_id) {
                if item_class == 2 {
                    class_weapon_sets[ci].insert(sub);
                }
                for primary in &item_primary_stats {
                    *class_primary_counts[ci].entry(*primary).or_insert(0) += 1;
                }
                if item_class == 4
                    && class_data::ARMOR_INVENTORY_TYPES.contains(&inv_type)
                    && inv_type != 2
                    && sub > 0
                {
                    class_max_armor[ci] = class_max_armor[ci].max(sub);
                }
            }
        }

        if let Some(specs) = &item.specs {
            for spec_id in specs.iter().copied().filter(|sid| *sid > 13) {
                if let Some(&(ci, si)) = spec_idx_by_id.get(&spec_id) {
                    if item_class == 2 {
                        class_weapon_sets[ci].insert(sub);
                        spec_weapon_sets[ci][si].insert(sub);
                        if inv_type == 22 {
                            spec_can_dual[ci][si] = true;
                        }
                    }
                    for primary in &item_primary_stats {
                        *class_primary_counts[ci].entry(*primary).or_insert(0) += 1;
                        *spec_primary_counts[ci][si].entry(*primary).or_insert(0) += 1;
                    }
                    if inv_type == 14 {
                        spec_can_shield[ci][si] = true;
                    }
                    if inv_type == 23 {
                        spec_can_offhand[ci][si] = true;
                    }
                }
            }
        }
    }

    let dominant_primary_stats = |counts: &HashMap<u64, u64>| -> Vec<u64> {
        let max_count = counts.values().copied().max().unwrap_or(0);
        if max_count == 0 {
            return Vec::new();
        }
        let mut out: Vec<u64> = counts
            .iter()
            .filter_map(|(stat, count)| {
                if *count == max_count {
                    Some(*stat)
                } else {
                    None
                }
            })
            .collect();
        out.sort_unstable();
        out
    };

    for ci in 0..classes.len() {
        let mut class_weapons: Vec<u64> = class_weapon_sets[ci].iter().copied().collect();
        class_weapons.sort_unstable();
        classes[ci].weapons = class_weapons;
        classes[ci].max_armor = class_max_armor[ci];

        for si in 0..classes[ci].specs.len() {
            let mut spec_weapons: Vec<u64> = spec_weapon_sets[ci][si].iter().copied().collect();
            spec_weapons.sort_unstable();
            classes[ci].specs[si].weapon_subclasses = spec_weapons;

            let spec_primaries: Vec<u64> = if spec_primary_counts[ci][si].is_empty() {
                dominant_primary_stats(&class_primary_counts[ci])
            } else {
                dominant_primary_stats(&spec_primary_counts[ci][si])
            };
            classes[ci].specs[si].primary_stats = spec_primaries;

            classes[ci].specs[si].can_use_shield = spec_can_shield[ci][si];
            classes[ci].specs[si].can_use_offhand = spec_can_offhand[ci][si];
            classes[ci].specs[si].can_dual_wield = spec_can_dual[ci][si];
        }
    }

    *class_data::CLASSES.write().unwrap() = Arc::new(classes);
}

pub fn load_consumables(data_dir: &Path) {
    fn read_array(path: &Path) -> Vec<Value> {
        if !path.exists() {
            return Vec::new();
        }
        let file = match fs::File::open(path) {
            Ok(f) => f,
            Err(_) => return Vec::new(),
        };
        serde_json::from_reader(std::io::BufReader::new(file)).unwrap_or_default()
    }

    let flasks = read_array(&data_dir.join("flasks.json"));
    let foods = read_array(&data_dir.join("foods.json"));
    let potions = read_array(&data_dir.join("potions.json"));
    let augments = read_array(&data_dir.join("augments.json"));
    let temp_enchants = read_array(&data_dir.join("temp-enchants.json"));

    *FLASK_OPTIONS_RAW.write().unwrap() = Arc::new(flasks);
    *FOOD_OPTIONS_RAW.write().unwrap() = Arc::new(foods);
    *POTION_OPTIONS_RAW.write().unwrap() = Arc::new(potions);
    *AUGMENT_OPTIONS_RAW.write().unwrap() = Arc::new(augments);
    *TEMP_ENCHANT_OPTIONS_RAW.write().unwrap() = Arc::new(temp_enchants);
}

pub fn get_runtime_metadata() -> Value {
    use crate::item_db::state::RUNTIME_DATA;
    RUNTIME_DATA.read().unwrap().clone()
}

pub fn set_runtime_data(data: Value) {
    use crate::item_db::state::RUNTIME_DATA;
    *RUNTIME_DATA.write().unwrap() = data;
}

pub fn hydrate_runtime_metadata(runtime_path: &Path) {
    if !runtime_path.exists() {
        set_runtime_data(json!({}));
        return;
    }
    let data: Value = match fs::read_to_string(runtime_path) {
        Ok(s) => serde_json::from_str(&s).unwrap_or_else(|_| json!({})),
        Err(_) => {
            set_runtime_data(json!({}));
            return;
        }
    };

    // Store for later access
    set_runtime_data(data.clone());

    if let Some(media_map) = data.get("instance_media_urls").and_then(|v| v.as_object()) {
        let mut inst = INSTANCES.write().unwrap();
        for instance in inst.iter_mut() {
            let Some(id) = instance.get("id").and_then(|v| v.as_i64()) else {
                continue;
            };
            if let Some(url) = media_map
                .get(&id.to_string())
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
            {
                if let Some(obj) = instance.as_object_mut() {
                    obj.insert("image_url".to_string(), Value::String(url));
                }
            }
        }
    }

    if let Some(mplus) = data.get("mplus_rotation").and_then(|v| v.as_array()) {
        let rotation_ids: Vec<i64> = mplus.iter().filter_map(|v| v.as_i64()).collect();
        // Update instances with 'active_rotation' flag in memory
        let mut inst = INSTANCES.write().unwrap();
        for dungeon in inst.iter_mut() {
            if let Some(id) = dungeon.get("id").and_then(|v| v.as_i64()) {
                if rotation_ids.contains(&id) {
                    dungeon
                        .as_object_mut()
                        .map(|obj| obj.insert("active_rotation".to_string(), Value::Bool(true)));
                } else if dungeon.get("type") == Some(&Value::String("dungeon".to_string())) {
                    dungeon
                        .as_object_mut()
                        .map(|obj| obj.insert("active_rotation".to_string(), Value::Bool(false)));
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::item_db::state::{
        BONUSES, CRAFTING_LIMIT_CATS, CURRENCY_INFO, CURRENT_SEASON_ID, ITEM_LIMIT_CATS,
        RUNTIME_DATA, UPGRADE_STEP_COSTS, UPGRADE_TRACKS,
    };
    use crate::types::BonusData;
    use std::sync::Arc;

    type UpgradeTracks = Arc<HashMap<(String, u64, u64), (u64, u64, u64)>>;

    const SOURCE_POOLS: [&str; 9] = [
        "delves",
        "prey",
        "pvp_conquest",
        "pvp_honor",
        "pvp_world",
        "crafted_epic",
        "crafted_rare",
        "crafted_pvp",
        "bonus_roll",
    ];

    fn source_pools(instances: &[Value], season: &Value) -> Vec<Option<i64>> {
        SOURCE_POOLS
            .iter()
            .map(|category| seasonal_pool(instances, season, category))
            .collect()
    }

    #[test]
    fn loot_source_pools_follow_the_active_season_in_real_feeds() {
        let feeds: Value =
            serde_json::from_str(include_str!("testdata/season-pools.json")).expect("feed samples");
        let resolve = |channel: &str| {
            let season = feeds[channel]["seasons"]
                .as_array()
                .and_then(|rows| rows.iter().find(|row| row["active"] == true))
                .expect("active season");
            source_pools(feeds[channel]["instances"].as_array().unwrap(), season)
        };
        let ids = |ids: [i64; 9]| ids.map(|id| (id != 0).then_some(id)).to_vec();
        assert_eq!(
            resolve("live"),
            ids([-98, -99, -95, -94, -96, -88, -89, -90, -101])
        );
        // The next season has no War Mode pool, and its bonus roll pool is not linked yet.
        assert_eq!(
            resolve("xptr"),
            ids([-105, -106, -108, -107, 0, -88, -89, -90, 0])
        );
    }

    #[test]
    fn loot_source_pools_need_no_code_change_for_an_unknown_season() {
        let season = json!({
            "id": 999, "active": true, "name": "Far Realm Season 1", "shortName": "zzz9",
            "bonusRollCurrency": {"id": 777}, "bonusRollGroupId": -900
        });
        let mut instances = vec![
            json!({"id": -800, "type": "delve-abc1", "name": "Delves Season 1"}),
            json!({"id": -801, "type": "delve-zzz9", "name": "Delves Season 1"}),
            // Only last season's Prey is left: it must not be offered as current.
            json!({"id": -802, "type": "prey-abc1", "name": "Prey Season 1"}),
            json!({"id": -803, "type": "pvp-honor", "name": "PVP Season 10 (Honor)"}),
            json!({"id": -804, "type": "pvp-honor", "name": "PVP Season 1 (Honor)"}),
            json!({"id": -805, "type": "professionOldWorldEpic", "name": "Epic"}),
            json!({"id": -806, "type": "professionFarRealmEpic", "name": "Epic"}),
            json!({"id": -807, "type": "moon-fishing-zzz9", "name": "Moon Fishing"}),
            json!({"id": -900, "type": "bonus-roll", "name": "Bonus Rolls"}),
            json!({"type": "prey-zzz9"}),
            json!("malformed"),
        ];
        let expected = |ids: [i64; 9]| ids.map(|id| (id != 0).then_some(id)).to_vec();
        assert_eq!(
            source_pools(&instances, &season),
            expected([-801, 0, 0, -804, 0, -806, 0, 0, -900])
        );

        instances.retain(|row| row["type"] != "bonus-roll");
        assert_eq!(seasonal_pool(&instances, &season, "bonus_roll"), None);
        assert_eq!(source_pools(&[], &season), expected([0; 9]));
        assert_eq!(source_pools(&instances, &json!({}))[8], None);
    }

    #[test]
    fn seasonal_pool_selection_uses_active_short_name_and_rejects_ambiguity() {
        let season = json!({
            "id": 37,
            "name": "Midnight Season 2",
            "shortName": "mid2",
            "active": true
        });
        let instances = vec![
            json!({"id": -1, "type": "dungeon", "name": "Mythic+ Dungeons"}),
            json!({"id": -98, "type": "delve-mid2", "name": "Delves Season 2"}),
            json!({"id": -99, "type": "prey-mid2", "name": "Prey Season 2"}),
            json!({"id": -102, "type": "raid", "name": "Season 2 Raids"}),
        ];
        assert_eq!(active_short_name(&season).as_deref(), Some("mid2"));
        assert_eq!(seasonal_pool(&instances, &season, "delves"), Some(-98));
        assert_eq!(seasonal_pool(&instances, &season, "prey"), Some(-99));
        assert_eq!(seasonal_pool(&instances, &season, "raids"), Some(-102));

        let mut ambiguous = instances.clone();
        ambiguous.push(json!({"id": -103, "type": "delve-mid2", "name": "Duplicate"}));
        assert_eq!(seasonal_pool(&ambiguous, &season, "delves"), None);
    }

    struct StateSnapshot {
        bonuses: Arc<HashMap<u64, crate::types::BonusData>>,
        crafting_limit_cats: Arc<HashMap<u64, (u64, u64)>>,
        item_limit_cats: Arc<HashMap<u64, (u64, u64)>>,
        upgrade_tracks: UpgradeTracks,
        upgrade_step_costs: Arc<HashMap<u64, HashMap<u64, u64>>>,
        currency_info: Arc<HashMap<u64, (String, String)>>,
        current_season_id: u64,
        runtime_data: Value,
    }

    impl StateSnapshot {
        fn capture() -> Self {
            Self {
                bonuses: BONUSES.read().unwrap().clone(),
                crafting_limit_cats: CRAFTING_LIMIT_CATS.read().unwrap().clone(),
                item_limit_cats: ITEM_LIMIT_CATS.read().unwrap().clone(),
                upgrade_tracks: UPGRADE_TRACKS.read().unwrap().clone(),
                upgrade_step_costs: UPGRADE_STEP_COSTS.read().unwrap().clone(),
                currency_info: CURRENCY_INFO.read().unwrap().clone(),
                current_season_id: *CURRENT_SEASON_ID.read().unwrap(),
                runtime_data: RUNTIME_DATA.read().unwrap().clone(),
            }
        }

        fn restore(self) {
            *BONUSES.write().unwrap() = self.bonuses;
            *CRAFTING_LIMIT_CATS.write().unwrap() = self.crafting_limit_cats;
            *ITEM_LIMIT_CATS.write().unwrap() = self.item_limit_cats;
            *UPGRADE_TRACKS.write().unwrap() = self.upgrade_tracks;
            *UPGRADE_STEP_COSTS.write().unwrap() = self.upgrade_step_costs;
            *CURRENCY_INFO.write().unwrap() = self.currency_info;
            *CURRENT_SEASON_ID.write().unwrap() = self.current_season_id;
            *RUNTIME_DATA.write().unwrap() = self.runtime_data;
        }
    }

    fn install_tracks() {
        *UPGRADE_TRACKS.write().unwrap() = Arc::new(HashMap::from([
            (
                ("Explorer".to_string(), 1_u64, 8_u64),
                (597_u64, 1001_u64, 2_u64),
            ),
            (
                ("Adventurer".to_string(), 1_u64, 8_u64),
                (610_u64, 1002_u64, 3_u64),
            ),
            (
                ("Veteran".to_string(), 1_u64, 8_u64),
                (623_u64, 1003_u64, 3_u64),
            ),
            (
                ("Champion".to_string(), 1_u64, 8_u64),
                (636_u64, 1004_u64, 4_u64),
            ),
            (
                ("Champion".to_string(), 5_u64, 8_u64),
                (649_u64, 1005_u64, 4_u64),
            ),
            (
                ("Hero".to_string(), 1_u64, 6_u64),
                (652_u64, 1006_u64, 4_u64),
            ),
            (
                ("Hero".to_string(), 4_u64, 6_u64),
                (665_u64, 1007_u64, 4_u64),
            ),
            (
                ("Myth".to_string(), 1_u64, 6_u64),
                (678_u64, 1008_u64, 4_u64),
            ),
        ]));
    }

    #[test]
    fn reconcile_instance_sources_prefers_raidbots_rows_and_keeps_fallback_rows() {
        let rows = reconcile_instance_sources(
            vec![serde_json::json!({
                "id": 1307,
                "name": "The Voidspire",
                "type": "raid",
                "encounters": []
            })],
            vec![
                serde_json::json!({
                    "id": 1307,
                    "name": "Stale Voidspire",
                    "type": "raid",
                    "image_url": "/api/data/images/instance/1307",
                    "encounters": [{"id": 2733}]
                }),
                serde_json::json!({
                    "id": 78,
                    "name": "Firelands",
                    "type": "raid"
                }),
            ],
            None,
        );

        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0]["name"], "The Voidspire");
        assert_eq!(rows[0]["image_url"], "/api/data/images/instance/1307");
        assert_eq!(rows[0]["encounters"][0]["id"], 2733);
        assert_eq!(rows[1]["id"], 78);
    }

    #[test]
    fn reconcile_instance_sources_uses_active_primary_season_pools() {
        let primary = vec![
            serde_json::json!({
                "id": -1,
                "name": "Mythic+ Dungeons",
                "encounters": [{"id": 20}]
            }),
            serde_json::json!({
                "id": -32,
                "name": "Normal Dungeons",
                "encounters": [{"id": 21}]
            }),
            serde_json::json!({
                "id": -102,
                "name": "Season 2 Raids",
                "encounters": [{"id": 100}]
            }),
            serde_json::json!({
                "id": 20,
                "name": "Current M+ Dungeon",
                "type": "dungeon"
            }),
            serde_json::json!({
                "id": 21,
                "name": "Current Normal Dungeon",
                "type": "dungeon"
            }),
            serde_json::json!({
                "id": 22,
                "name": "Historical Dungeon",
                "type": "dungeon"
            }),
            serde_json::json!({
                "id": 30,
                "name": "Current Raid",
                "type": "raid",
                "encounters": [{"id": 100}]
            }),
            serde_json::json!({
                "id": 31,
                "name": "Historical Raid",
                "type": "raid",
                "encounters": [{"id": 200}]
            }),
        ];
        let fallback = vec![
            serde_json::json!({
                "id": 20,
                "name": "Current M+ Dungeon",
                "type": "dungeon",
                "current_season": true,
                "active_rotation": false
            }),
            serde_json::json!({
                "id": 21,
                "name": "Current Normal Dungeon",
                "type": "dungeon",
                "current_season": false,
                "active_rotation": false
            }),
            serde_json::json!({
                "id": 22,
                "name": "Historical Dungeon",
                "type": "dungeon",
                "current_season": true,
                "active_rotation": true
            }),
            serde_json::json!({
                "id": 30,
                "name": "Current Raid",
                "type": "raid",
                "current_season": false
            }),
            serde_json::json!({
                "id": 31,
                "name": "Historical Raid",
                "type": "raid",
                "current_season": true
            }),
        ];

        let rows = reconcile_instance_sources(primary, fallback, Some("Midnight Season 2"));
        let row = |id| {
            rows.iter()
                .find(|row| row["id"] == id)
                .expect("instance row")
        };

        assert_eq!(row(20)["current_season"], true);
        assert_eq!(row(20)["active_rotation"], true);
        assert_eq!(row(21)["current_season"], true);
        assert_eq!(row(21)["active_rotation"], false);
        assert_eq!(row(22)["current_season"], false);
        assert_eq!(row(22)["active_rotation"], false);
        assert_eq!(row(30)["current_season"], true);
        assert_eq!(row(31)["current_season"], false);
    }

    #[test]
    fn season_label_and_metadata_readers_prefer_runtime_and_active_entries() {
        let _lock = crate::item_db::state::TEST_STATE_LOCK.lock().unwrap();
        let snapshot = StateSnapshot::capture();
        let dir = tempfile::tempdir().expect("temp dir");

        *RUNTIME_DATA.write().unwrap() = json!({ "season_name": "  Season of Tests  " });
        *CURRENT_SEASON_ID.write().unwrap() = 12;
        assert_eq!(inferred_season_label(), "Season of Tests");

        *RUNTIME_DATA.write().unwrap() = json!({});
        assert_eq!(inferred_season_label(), "Season 12");
        *CURRENT_SEASON_ID.write().unwrap() = 0;
        assert_eq!(inferred_season_label(), "Current Season");

        fs::write(
            dir.path().join("seasons.json"),
            serde_json::to_string(&vec![
                json!({
                    "name": "Inactive",
                    "active": false,
                    "itemConversionCurrency": 1111,
                    "itemConversionId": 7
                }),
                json!({
                    "name": "Active",
                    "active": true,
                    "itemConversionCurrency": 2222,
                    "itemConversionId": 9
                }),
            ])
            .expect("seasons json"),
        )
        .expect("write seasons");

        assert_eq!(
            read_active_season_metadata(dir.path()),
            (Some("Active".to_string()), Some(2222), Some(9))
        );

        snapshot.restore();
    }

    #[test]
    fn load_bus_keeps_upgrade_costs_and_currencies_for_all_seasons() {
        let _lock = crate::item_db::state::TEST_STATE_LOCK.lock().unwrap();
        let snapshot = StateSnapshot::capture();
        let dir = tempfile::tempdir().expect("temp dir");

        fs::write(
            dir.path().join("bonus-upgrade-sets.json"),
            serde_json::to_string(&json!({
                "100": [{
                    "name": "Hero",
                    "level": 1,
                    "max": 4,
                    "itemLevel": 600,
                    "bonusId": 1001,
                    "currency": {
                        "id": 3008,
                        "amount": 10,
                        "name": "Old Crest",
                        "icon": "old_crest"
                    }
                }],
                "200": [{
                    "name": "Hero",
                    "level": 1,
                    "max": 8,
                    "itemLevel": 700,
                    "bonusId": 2001,
                    "currency": {
                        "id": 4000,
                        "amount": 12,
                        "name": "New Crest",
                        "icon": "new_crest"
                    }
                }]
            }))
            .expect("upgrade sets json"),
        )
        .expect("write upgrade sets");
        fs::write(
            dir.path().join("seasons.json"),
            serde_json::to_string(&vec![json!({
                "active": true,
                "bonusListGroups": [100]
            })])
            .expect("seasons json"),
        )
        .expect("write seasons");
        fs::write(
            dir.path().join("currency-types.json"),
            serde_json::to_string(&json!({
                "4001": {
                    "name": "Catalog Crest",
                    "icon": "inv_121_crest_catalog"
                }
            }))
            .expect("currency types json"),
        )
        .expect("write currency types");

        load_bus_and_seasons(dir.path());

        assert!(UPGRADE_TRACKS
            .read()
            .unwrap()
            .contains_key(&("Hero".to_string(), 1, 4)));
        assert!(!UPGRADE_TRACKS
            .read()
            .unwrap()
            .contains_key(&("Hero".to_string(), 1, 8)));
        assert_eq!(
            UPGRADE_STEP_COSTS
                .read()
                .unwrap()
                .get(&2001)
                .and_then(|costs| costs.get(&4000)),
            Some(&12)
        );
        assert_eq!(
            CURRENCY_INFO.read().unwrap().get(&4000),
            Some(&("New Crest".to_string(), "new_crest".to_string()))
        );
        assert_eq!(
            CURRENCY_INFO.read().unwrap().get(&4001),
            Some(&(
                "Catalog Crest".to_string(),
                "inv_121_crest_catalog".to_string()
            ))
        );

        snapshot.restore();
    }

    #[test]
    fn conversion_bonus_and_runtime_entry_parsing_handle_fallbacks() {
        let _lock = crate::item_db::state::TEST_STATE_LOCK.lock().unwrap();
        let snapshot = StateSnapshot::capture();
        let dir = tempfile::tempdir().expect("temp dir");
        install_tracks();

        fs::write(
            dir.path().join("item-conversions.json"),
            serde_json::to_string(&json!({
                "7": { "bonusIds": [70, 71] },
                "9": { "bonusIds": [90, 91] }
            }))
            .expect("conversions json"),
        )
        .expect("write conversions");

        assert_eq!(read_conversion_bonus_id(dir.path(), Some(7)), Some(70));
        assert_eq!(read_conversion_bonus_id(dir.path(), Some(999)), None);
        assert_eq!(track_rank_index("Hero"), 4);
        assert_eq!(track_rank_index("Unknown"), usize::MAX / 2);
        assert_eq!(
            pick_track_name("champion", &available_track_names()),
            "Champion"
        );
        assert_eq!(pick_track_name("Mythic", &available_track_names()), "Myth");
        assert_eq!(clamp_level(0, 6), 1);
        assert_eq!(clamp_level(9, 6), 6);
        assert_eq!(slugify_key("  Mythic__Plus  "), "mythic-plus");
        assert_eq!(
            localized_or_string(&json!({"fr_FR":"", "en_US":"  Heroic  "})),
            Some("Heroic".to_string())
        );
        assert_eq!(parse_u64_flexible(&json!("8/12")), Some(8));
        assert_eq!(parse_u64_flexible(&json!("10 items")), Some(10));
        assert_eq!(
            runtime_track_name(&json!({"label": {"en_US": "Hero"}})),
            Some("Hero".to_string())
        );

        let parsed = parse_runtime_difficulty_entry(
            &json!({
                "difficultyLabel": { "en_US": "Mythic Override" },
                "trackName": { "en_US": "Mythic" },
                "upgradeLevel": "9/9",
                "sortOrder": "5",
                "fixedIlvl": "678",
                "fixedQuality": 4
            }),
            0,
            &available_track_names(),
        )
        .expect("parsed override");

        assert_eq!(parsed["key"], "mythic-override");
        assert_eq!(parsed["label"], "Mythic Override");
        assert_eq!(parsed["track"], "Myth");
        assert_eq!(parsed["level"], 6);
        assert_eq!(parsed["sortOrder"], 5);
        assert_eq!(parsed["fixedIlvl"], 678);
        assert_eq!(parsed["fixedQuality"], 4);

        snapshot.restore();
    }

    #[test]
    fn generated_season_config_uses_runtime_overrides_and_file_metadata() {
        let _lock = crate::item_db::state::TEST_STATE_LOCK.lock().unwrap();
        let snapshot = StateSnapshot::capture();
        let dir = tempfile::tempdir().expect("temp dir");
        install_tracks();
        *CURRENT_SEASON_ID.write().unwrap() = 15;
        *RUNTIME_DATA.write().unwrap() = json!({
            "season_name": "Runtime Season",
            "nested": {
                "difficulty_overrides": [
                    {
                        "key": "mythic+12",
                        "label": "Mythic +12",
                        "track": "Myth",
                        "level": 2,
                        "sortOrder": 14
                    }
                ]
            }
        });

        fs::write(
            dir.path().join("seasons.json"),
            serde_json::to_string(&vec![json!({
                "name": "File Season",
                "active": true,
                "itemConversionCurrency": 4444,
                "itemConversionId": 11
            })])
            .expect("season json"),
        )
        .expect("write seasons");
        fs::write(
            dir.path().join("item-conversions.json"),
            serde_json::to_string(&json!({
                "11": { "bonusIds": [1234] }
            }))
            .expect("conversion json"),
        )
        .expect("write conversions");

        let season_config = generated_season_config(dir.path());

        assert_eq!(season_config["season"], "File Season");
        assert_eq!(season_config["catalyst_currency_id"], 4444);
        assert_eq!(season_config["tierSetBonusId"], 1234);
        assert_eq!(season_config["raidDifficultyTracks"]["lfr"], "Veteran");
        assert_eq!(
            season_config["dungeonDifficultyTracks"]["mythic+10"]["track"],
            "Hero"
        );

        let mplus = season_config["dungeonCategories"][0]["difficulties"]
            .as_array()
            .expect("mplus difficulties");
        assert!(mplus.iter().any(|entry| entry["key"] == "mythic+12"));
        assert_eq!(
            season_config["dungeonCategories"][0]["defaultDifficulty"],
            "mythic+10"
        );

        snapshot.restore();
    }

    #[test]
    fn load_item_limit_categories_merges_crafting_and_bonus_category_mappings() {
        let _lock = crate::item_db::state::TEST_STATE_LOCK.lock().unwrap();
        let snapshot = StateSnapshot::capture();
        let dir = tempfile::tempdir().expect("temp dir");

        *CRAFTING_LIMIT_CATS.write().unwrap() =
            Arc::new(HashMap::from([(900_u64, (77_u64, 1_u64))]));
        *BONUSES.write().unwrap() = Arc::new(HashMap::from([
            (
                100_u64,
                BonusData {
                    item_limit_category: Some(55),
                    ..BonusData::default()
                },
            ),
            (
                101_u64,
                BonusData {
                    item_limit_category: Some(56),
                    ..BonusData::default()
                },
            ),
        ]));

        fs::write(
            dir.path().join("item-limit-categories.json"),
            serde_json::to_string(&json!({
                "55": { "quantity": 2 },
                "99": { "quantity": 5 }
            }))
            .expect("limit json"),
        )
        .expect("write limit categories");

        load_item_limit_categories(dir.path());
        let loaded = ITEM_LIMIT_CATS.read().unwrap().clone();

        assert_eq!(loaded.get(&900), Some(&(77, 1)));
        assert_eq!(loaded.get(&100), Some(&(55, 2)));
        assert_eq!(loaded.get(&101), None);

        snapshot.restore();
    }

    #[test]
    fn season_config_matches_live_dungeon_and_vault_reward_ranks() {
        let _lock = crate::item_db::state::TEST_STATE_LOCK.lock().unwrap();
        let snapshot = StateSnapshot::capture();
        let dir = tempfile::tempdir().expect("temp dir");
        install_tracks();
        *RUNTIME_DATA.write().unwrap() = json!({});

        let config = generated_season_config(dir.path());
        let tracks = &config["dungeonDifficultyTracks"];
        for (key, track, level) in [
            ("heroic", "Adventurer", 4),
            ("mythic+5", "Champion", 4),
            ("mythic+6", "Hero", 1),
            ("mythic+7", "Hero", 1),
            ("vault+0", "Champion", 4),
            ("vault+2-3", "Hero", 1),
            ("vault+4-5", "Hero", 2),
            ("vault+6", "Hero", 3),
            ("vault+7-9", "Hero", 4),
            ("vault+10", "Myth", 1),
        ] {
            assert_eq!(tracks[key]["track"], track, "{key} track");
            assert_eq!(tracks[key]["level"], level, "{key} level");
        }

        snapshot.restore();
    }

    #[test]
    fn season_config_finds_the_highest_untracked_drop_bonus_above_the_top_track() {
        let _lock = crate::item_db::state::TEST_STATE_LOCK.lock().unwrap();
        let snapshot = StateSnapshot::capture();
        let dir = tempfile::tempdir().expect("temp dir");
        *UPGRADE_TRACKS.write().unwrap() = Arc::new(HashMap::from([(
            ("Myth".to_string(), 6_u64, 6_u64),
            (334_u64, 12854_u64, 4_u64),
        )]));
        let bonuses: HashMap<u64, BonusData> = serde_json::from_value(json!({
            "12855": {"quality": 4, "itemLevel": {"amount": 337, "priority": 0}},
            "12856": {"quality": 4, "itemLevel": {"amount": 341, "priority": 0}, "tag": "Boosted"},
            "13848": {"quality": 4, "itemLevel": {"amount": 344, "priority": 0}},
            "12864": {"quality": 2, "itemLevel": {"amount": 346, "priority": 9999}},
            "12868": {"quality": 4, "itemLevel": {"amount": 346, "priority": 9999},
                "upgrade": {"group": 626, "level": 4, "max": 8}},
            "9372": {"quality": 4, "itemLevel": {"amount": 345, "priority": 1}},
            "9999": {"quality": 4, "itemLevel": {"amount": 678, "priority": 0}}
        }))
        .expect("bonuses");
        *BONUSES.write().unwrap() = Arc::new(bonuses);

        let config = generated_season_config(dir.path());
        assert_eq!(config["aboveTrackDrop"]["ilvl"], 344);
        assert_eq!(config["aboveTrackDrop"]["bonus_id"], 13848);

        *BONUSES.write().unwrap() = Arc::new(HashMap::new());
        assert!(generated_season_config(dir.path())["aboveTrackDrop"].is_null());

        snapshot.restore();
    }

    #[test]
    fn pvp_reward_pools_resolve_by_source_for_the_active_season() {
        let season = json!({"name": "Midnight Season 2", "shortName": "mid2", "active": true});
        let instances = vec![
            json!({"id": -84, "type": "pvp-honor", "name": "PVP Season 1 (Honor)"}),
            json!({"id": -94, "type": "pvp-honor", "name": "PVP Season 2 (Honor)"}),
            json!({"id": -95, "type": "pvp-conquest", "name": "PVP Season 2 (Conquest)"}),
            json!({"id": -96, "type": "pvp-world", "name": "PVP Season 2 (Bloody Tokens)"}),
        ];
        assert_eq!(seasonal_pool(&instances, &season, "pvp_honor"), Some(-94));
        assert_eq!(
            seasonal_pool(&instances, &season, "pvp_conquest"),
            Some(-95)
        );
        assert_eq!(seasonal_pool(&instances, &season, "pvp_world"), Some(-96));
        assert_eq!(seasonal_pool(&instances, &season, "pvp"), Some(-95));
    }

    #[test]
    fn item_boosts_come_from_the_active_season_feed() {
        let season = json!({
            "active": true,
            "boostLabel": "Venomforged",
            "boostUpgrades": [
                {"id": 280562, "itemName": "Ascendant Venomstone", "itemIcon": "green",
                 "slots": ["main_hand", "off_hand", "trinket", "neck"],
                 "upgradeGroup": 618, "bonusId": 12856, "itemLevel": 341},
                {"id": 280562, "itemName": "Ascendant Venomstone", "itemIcon": "green",
                 "slots": ["main_hand"], "sparkId": 274476, "bonusId": 13852, "itemLevel": 337}
            ]
        });
        let bonuses: HashMap<u64, BonusData> = serde_json::from_value(json!({
            "13446": {"upgrade": {"group": 518, "level": 8, "max": 8, "name": "Myth", "itemLevel": 170}},
            "12853": {"upgrade": {"group": 618, "level": 5, "max": 6, "name": "Myth", "itemLevel": 331}},
            "12854": {"upgrade": {"group": 618, "level": 6, "max": 6, "name": "Myth", "itemLevel": 334}}
        }))
        .expect("bonuses");

        let boosts = season_item_boosts(&season, &bonuses);
        assert_eq!(boosts.len(), 2);
        assert_eq!(boosts[0]["track"], "Myth");
        assert_eq!(boosts[0]["base_item_level"], 334);
        assert_eq!(boosts[0]["item_level"], 341);
        assert_eq!(boosts[0]["track_bonus_ids"], json!([12853, 12854]));
        assert_eq!(boosts[1]["track_bonus_ids"], json!([]));
        assert_eq!(boosts[0]["label"], "Venomforged");
        assert_eq!(boosts[0]["active"], true);
        assert_eq!(boosts[1]["crafted"], true);
        assert!(season_item_boosts(&json!({"name": "Season 3"}), &bonuses).is_empty());
    }
}
