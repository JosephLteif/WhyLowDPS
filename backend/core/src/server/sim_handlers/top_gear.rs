use super::*;
use crate::expansion_traits::{self, compare};

struct TopGearGeneration {
    generated_input: String,
    combo_count: usize,
    combo_metadata: HashMap<String, Vec<Value>>,
    /// Names of the compared expansion trait choices, when there are any.
    expansion_traits: Option<Value>,
}

fn top_gear_currency_metadata(
    combo_metadata: &HashMap<String, Vec<Value>>,
    simc_input: &str,
) -> HashMap<String, Value> {
    let mut currency_ids: HashSet<u64> = crate::addon_parser::parse_upgrade_currencies(simc_input)
        .keys()
        .copied()
        .collect();

    for items in combo_metadata.values() {
        for item in items {
            let Some(costs) = item.get("upgrade_costs").and_then(Value::as_object) else {
                continue;
            };
            currency_ids.extend(costs.keys().filter_map(|id| id.parse::<u64>().ok()));
        }
    }

    currency_ids
        .into_iter()
        .map(|cid| {
            let (name, icon) = crate::game_data::get_currency_info(cid).unwrap_or((
                format!("Currency {}", cid),
                "inv_misc_questionmark".to_string(),
            ));
            (
                cid.to_string(),
                json!({ "id": cid, "name": name, "icon": icon }),
            )
        })
        .collect()
}

fn generate_top_gear_profilesets(
    req: &TopGearRequest,
    include_profileset_input: bool,
) -> crate::error::Result<TopGearGeneration> {
    let mut simc_input = if req.max_upgrade {
        game_data::upgrade_simc_input(&req.simc_input)
    } else {
        req.simc_input.clone()
    };

    simc_input = apply_spec_override(
        &apply_talent_override(&simc_input, &req.options.talents),
        &req.options.spec_override,
    );
    simc_input = crate::talent_normalize::normalize_simc_talents(&simc_input);

    let parse_result = addon_parser::parse_simc_input(&simc_input);

    let currency_id_sim = crate::item_db::catalyst_currency_id();
    let catalyst_charges = req
        .catalyst_charges
        .or_else(|| crate::addon_parser::parse_catalyst_charges(&req.simc_input, currency_id_sim));

    let resolved = if req.catalyst || catalyst_charges.is_some() {
        gear_resolver::resolve_gear_with_catalyst(&parse_result, catalyst_charges)
    } else {
        gear_resolver::resolve_gear(&parse_result)
    };
    let base_profile = resolved.base_profile.clone();

    let mut items_by_slot: HashMap<String, Vec<crate::types::ResolvedItem>> =
        if let Some(ref ibs) = req.items_by_slot {
            ibs.clone()
        } else {
            resolve_to_items_by_slot(&resolved)
        };

    if req.max_upgrade {
        items_by_slot = game_data::upgrade_items_by_slot(items_by_slot);
    }

    if req.copy_enchants {
        items_by_slot = game_data::apply_copy_enchants_to_map(items_by_slot);
    }

    let talent_builds: Vec<(String, String)> = req
        .talent_builds
        .iter()
        .map(|tb| {
            let normalized = crate::talent_normalize::normalize_simc_talents(&format!(
                "talents={}",
                tb.talent_string
            ));
            let ts = normalized
                .strip_prefix("talents=")
                .unwrap_or(&tb.talent_string)
                .to_string();
            (tb.name.clone(), ts)
        })
        .collect();

    let consumables = top_gear_consumables_from_options(&req.options);
    let (generated_input, combo_count, combo_metadata) = if include_profileset_input {
        profileset_generator::generate_top_gear_input_with_talents(
            &base_profile,
            &items_by_slot,
            &req.selected_items,
            req.max_combinations,
            &talent_builds,
            catalyst_charges,
            consumables.as_ref(),
        )?
    } else {
        let combo_count = profileset_generator::count_top_gear_combinations_with_talents(
            &base_profile,
            &items_by_slot,
            &req.selected_items,
            &talent_builds,
            catalyst_charges,
            consumables.as_ref(),
        )?;
        (String::new(), combo_count, HashMap::new())
    };

    let availability = expansion_traits::current();
    if let Some(plan) = compare::plan(&availability, &simc_input, &req.expansion_trait_choices) {
        if combo_count == 0 && consumables.is_some() {
            return Err(crate::error::AppError::SimcError(format!(
                "Select at least one more item or talent build to compare consumables together with {}.",
                plan.name()
            )));
        }
        let (combos, names) = compare::expand(
            &plan,
            compare::GearCombos {
                input: generated_input,
                count: combo_count,
                metadata: combo_metadata,
            },
            &compare::BaseSetup {
                base_profile: &base_profile,
                items_by_slot: &items_by_slot,
                selected_items: &req.selected_items,
                talent_builds: &talent_builds,
            },
            req.max_combinations
                .unwrap_or(*profileset_generator::MAX_COMBINATIONS),
            include_profileset_input,
        )?;
        return Ok(TopGearGeneration {
            generated_input: combos.input,
            combo_count: combos.count,
            combo_metadata: combos.metadata,
            expansion_traits: Some(names),
        });
    }

    Ok(TopGearGeneration {
        generated_input,
        combo_count,
        combo_metadata,
        expansion_traits: None,
    })
}

pub(in crate::server) async fn create_top_gear_sim(
    http_req: HttpRequest,
    auth: web::Data<Arc<crate::server::auth_handlers::BlizzardAuthState>>,
    req: web::Json<TopGearRequest>,
    store: web::Data<Arc<dyn JobStorage>>,
    simc_path: web::Data<PathBuf>,
    log_buffer: web::Data<Arc<LogBuffer>>,
) -> HttpResponse {
    let owner_id = crate::server::auth_handlers::request_owner_id(
        &http_req,
        auth.get_ref(),
        store.get_ref().as_ref(),
    );
    let simc_input = if req.max_upgrade {
        game_data::upgrade_simc_input(&req.simc_input)
    } else {
        req.simc_input.clone()
    };

    if crate::types::class_data::detect_class(&simc_input).is_none() {
        return HttpResponse::BadRequest().json(json!({
            "detail": "Could not detect character class from SimC input. Ensure the input starts with a character name line (e.g. warrior=\"Name\")."
        }));
    }

    let TopGearGeneration {
        generated_input,
        combo_count,
        combo_metadata,
        expansion_traits,
    } = match generate_top_gear_profilesets(&req, true) {
        Ok(r) => r,
        Err(e) => {
            return HttpResponse::BadRequest().json(json!({"detail": e.to_string()}));
        }
    };

    if combo_count == 0 && req.talent_builds.len() <= 1 {
        return HttpResponse::BadRequest().json(json!({
            "detail": "No alternative items selected. Select at least one non-equipped item or multiple talent builds."
        }));
    }

    let currencies = top_gear_currency_metadata(&combo_metadata, &req.simc_input);

    let mut generated_input = inject_expert_fields(&generated_input, &req.options);
    generated_input = apply_shared_simc_options(&generated_input, &req.options, true);

    let resolved_threads = if req.options.threads == 0 {
        std::thread::available_parallelism()
            .map(|n| n.get() as u32)
            .unwrap_or(4)
    } else {
        req.options.threads
    };
    generated_input.push_str(&format!("\nthreads={}\n", resolved_threads));

    if let Some(resp) = validate_batch(&owner_id, &req.options.batch_id, store.get_ref().as_ref()) {
        return resp;
    }

    let launch = match launch_staged(&http_req, &req.options, "top_gear", simc_path.get_ref()) {
        Ok(launch) => launch,
        Err(refused) => return refused,
    };

    let mut job = Job::new(
        generated_input.clone(),
        "top_gear".to_string(),
        req.options.iterations,
        req.options.fight_style.clone(),
        req.options.target_error,
    );
    job.owner_id = owner_id;
    job.options = Some(launch.options.clone());
    let job_id = job.id.clone();
    let created_at = job.created_at.clone();

    let mut meta = json!({
        "_combo_metadata": combo_metadata,
        "_combo_count": combo_count,
        "currencies": currencies,
    });
    if let Some(names) = expansion_traits {
        meta[compare::METADATA_KEY] = names;
    }
    let meta_json = serde_json::to_string(&meta).unwrap_or_default();

    job.combo_metadata_json = Some(meta_json);
    job.batch_id = req.options.batch_id.clone();
    store.insert(job);

    let simc_binary = match launch.simc {
        Ok(path) => path,
        Err(detail) => return HttpResponse::BadRequest().json(json!({ "detail": detail })),
    };

    spawn_staged_sim(
        store.get_ref().clone(),
        auth.get_ref().clone(),
        simc_binary,
        launch.options,
        job_id.clone(),
        generated_input,
        combo_count,
        log_buffer.get_ref().clone(),
    );

    HttpResponse::Ok().json(SimResponse {
        id: job_id,
        status: "pending".to_string(),
        created_at,
    })
}

pub(in crate::server) async fn get_top_gear_combo_count(
    req: web::Json<TopGearRequest>,
) -> HttpResponse {
    match generate_top_gear_profilesets(&req, false) {
        Ok(generation) => {
            let limit = req
                .max_combinations
                .unwrap_or(*profileset_generator::MAX_COMBINATIONS);
            HttpResponse::Ok().json(json!({
                "combo_count": generation.combo_count,
                "limit_reached": generation.combo_count > limit
            }))
        }
        Err(e) => {
            let e_str = e.to_string();
            HttpResponse::Ok().json(json!({
                "combo_count": 0,
                "error": e_str,
                "limit_reached": false
            }))
        }
    }
}

/// The expansion trait choices this character can compare.
pub(in crate::server) async fn get_expansion_trait_choices(
    req: web::Json<ExpansionTraitChoicesRequest>,
) -> HttpResponse {
    HttpResponse::Ok().json(expansion_traits::describe_choices(
        &expansion_traits::current(),
        &req.simc_input,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::MemoryStorage;
    use actix_web::body::to_bytes;

    async fn create_top_gear_sim(
        req: web::Json<TopGearRequest>,
        store: web::Data<Arc<dyn JobStorage>>,
        simc_path: web::Data<PathBuf>,
        log_buffer: web::Data<Arc<LogBuffer>>,
    ) -> HttpResponse {
        super::create_top_gear_sim(
            actix_web::test::TestRequest::default().to_http_request(),
            web::Data::new(Arc::new(
                crate::server::auth_handlers::BlizzardAuthState::new(
                    None,
                    None,
                    "http://localhost/callback".to_string(),
                    "test-secret".to_string(),
                ),
            )),
            req,
            store,
            simc_path,
            log_buffer,
        )
        .await
    }

    fn top_gear_request(value: serde_json::Value) -> TopGearRequest {
        serde_json::from_value(value).expect("top gear request")
    }

    #[test]
    fn top_gear_currency_metadata_includes_cost_and_budget_currencies() {
        let combo_metadata = HashMap::from([(
            "Combo 1".to_string(),
            vec![json!({ "upgrade_costs": { "3008": 12 } })],
        )]);

        let currencies =
            top_gear_currency_metadata(&combo_metadata, "# upgrade_currencies = c:3009:45");

        assert_eq!(currencies["3008"]["id"].as_u64(), Some(3008));
        assert_eq!(currencies["3009"]["id"].as_u64(), Some(3009));
        assert!(currencies["3008"]["name"].is_string());
        assert!(currencies["3008"]["icon"].is_string());
    }

    #[actix_web::test]
    async fn create_top_gear_rejects_input_without_detectable_class() {
        let store: Arc<dyn JobStorage> = Arc::new(MemoryStorage::new());
        let req = top_gear_request(json!({
            "simc_input": "not a character profile",
            "selected_items": {},
            "items_by_slot": null
        }));

        let resp = create_top_gear_sim(
            web::Json(req),
            web::Data::new(store),
            web::Data::new(PathBuf::from("simc")),
            web::Data::new(Arc::new(LogBuffer::new())),
        )
        .await;

        assert_eq!(resp.status(), 400);
        let body = to_bytes(resp.into_body()).await.expect("response body");
        let payload: serde_json::Value = serde_json::from_slice(&body).expect("json body");
        assert!(payload
            .get("detail")
            .and_then(serde_json::Value::as_str)
            .unwrap_or_default()
            .contains("Could not detect character class"));
    }

    /// Combinations and the items in each one, for `(slot, item id, equipped, left out)` items.
    fn combos_leaving_out(items: &[(&str, u64, bool, bool)]) -> (usize, Vec<Vec<u64>>) {
        let mut by_slot: HashMap<&str, Vec<Value>> = HashMap::new();
        let mut selected: HashMap<&str, Vec<String>> = HashMap::new();
        for (slot, id, equipped, leave_out) in items {
            let origin = if *equipped { "equipped" } else { "bags" };
            let uid = format!("{id}::{origin}:{slot}");
            if !equipped {
                selected.entry(slot).or_default().push(uid.clone());
            }
            by_slot.entry(slot).or_default().push(json!({
                "uid": uid, "slot": slot, "item_id": id, "simc_string": format!(",id={id}"),
                "origin": origin, "bonus_ids": [], "name": "", "icon": "", "quality": 4,
                "leave_out": leave_out,
            }));
        }
        let worn: String = items
            .iter()
            .filter(|(_, _, equipped, _)| *equipped)
            .map(|(slot, id, _, _)| format!("\n{slot}=,id={id}"))
            .collect();
        let request = top_gear_request(json!({
            "simc_input": format!("mage=\"Tester\"\nspec=frost\ntalents=abc{worn}"),
            "selected_items": selected,
            "items_by_slot": by_slot,
        }));
        let generated = generate_top_gear_profilesets(&request, true).expect("combinations");
        let counted = generate_top_gear_profilesets(&request, false).expect("count");
        assert_eq!(counted.combo_count, generated.combo_count);
        assert!(generated.combo_metadata.contains_key("Currently Equipped"));
        for (slot, id, equipped, _) in items {
            if *equipped {
                let worn = format!("\n{slot}=,id={id}\n");
                assert!(generated.generated_input.contains(&worn));
            }
        }

        let mut combos: HashMap<&str, Vec<u64>> = HashMap::new();
        for line in generated.generated_input.lines() {
            if let Some((name, gear)) = line.split_once("\"+=") {
                let ids = combos.entry(name).or_default();
                ids.extend(
                    gear.split_once("id=")
                        .and_then(|(_, id)| id.parse::<u64>().ok()),
                );
            }
        }
        let mut combos: Vec<Vec<u64>> = combos.into_values().collect();
        combos.iter_mut().for_each(|ids| ids.sort());
        combos.sort();
        (generated.combo_count, combos)
    }

    #[test]
    fn a_left_out_equipped_item_is_in_no_combination() {
        let _guard = crate::item_db::state::TEST_STATE_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let slots = |leave_out| {
            combos_leaving_out(&[
                ("neck", 100, true, leave_out),
                ("neck", 101, false, false),
                ("neck", 102, false, false),
                ("back", 200, true, false),
                ("back", 201, false, false),
            ])
        };
        // Three necks and two backs, without the worn pair.
        assert_eq!(slots(false).1.len(), 5);
        let expected = [[101, 200], [101, 201], [102, 200], [102, 201]];
        assert_eq!(slots(true).1, expected);

        let (_, only) = combos_leaving_out(&[
            ("neck", 100, true, true),
            ("neck", 101, false, false),
            ("back", 200, true, false),
        ]);
        assert_eq!(only, [[101, 200]]);
    }

    #[test]
    fn leaving_out_a_ring_covers_both_ring_slots() {
        let _guard = crate::item_db::state::TEST_STATE_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let rings = |first, second| {
            combos_leaving_out(&[
                ("finger1", 1, true, first),
                ("finger1", 3, false, false),
                ("finger1", 4, false, false),
                ("finger2", 2, true, second),
                ("finger2", 3, false, false),
                ("finger2", 4, false, false),
            ])
            .1
        };
        assert_eq!(
            rings(false, false),
            [[1, 3], [1, 4], [2, 3], [2, 4], [3, 4]]
        );
        assert_eq!(rings(true, false), [[2, 3], [2, 4], [3, 4]]);
        assert_eq!(rings(true, true), [[3, 4]]);
    }

    #[test]
    fn a_weapon_is_in_both_hands_only_when_there_are_two() {
        let hands = |single_copy: bool| {
            let weapon = |slot: &str, id: u64, origin: &str| {
                json!({
                    "uid": format!("{id}::{origin}:{slot}"), "slot": slot, "item_id": id,
                    "simc_string": format!(",id={id}"), "origin": origin, "bonus_ids": [],
                    "name": "", "icon": "", "quality": 4,
                    "single_copy": single_copy && origin == "bags",
                })
            };
            let request = top_gear_request(json!({
                "simc_input": "rogue=\"Tester\"\nspec=outlaw\ntalents=abc\nmain_hand=,id=1\noff_hand=,id=2",
                "selected_items": {"main_hand": ["3::bags:main_hand"], "off_hand": ["3::bags:off_hand"]},
                "items_by_slot": {
                    "main_hand": [weapon("main_hand", 1, "equipped"), weapon("main_hand", 3, "bags")],
                    "off_hand": [weapon("off_hand", 2, "equipped"), weapon("off_hand", 3, "bags")],
                },
            }));
            let generated = generate_top_gear_profilesets(&request, true).expect("combinations");
            let counted = generate_top_gear_profilesets(&request, false).expect("count");
            assert_eq!(counted.combo_count, generated.combo_count);
            generated.combo_count
        };
        // The new weapon in either hand, and then also in both.
        assert_eq!(hands(false), hands(true) + 1);
    }

    #[test]
    fn a_left_out_weapon_can_be_replaced_by_a_two_hander() {
        let _guard = crate::item_db::state::TEST_STATE_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let staff = serde_json::from_value(json!({
            "id": 9001, "name": "", "icon": "", "quality": 4, "inventoryType": 17
        }))
        .expect("staff");
        let items = std::mem::replace(
            &mut *crate::item_db::state::ITEMS.write().unwrap(),
            Arc::new(HashMap::from([(9001, staff)])),
        );
        let weapons = |main, off| {
            combos_leaving_out(&[
                ("main_hand", 1, true, main),
                ("main_hand", 9001, false, false),
                ("off_hand", 2, true, off),
                ("off_hand", 3, false, false),
            ])
            .1
        };
        let found = [
            weapons(false, false),
            weapons(true, false),
            weapons(false, true),
        ];
        *crate::item_db::state::ITEMS.write().unwrap() = items;
        assert_eq!(found[0], [vec![1, 3], vec![9001]]);
        assert_eq!(found[1], [[9001]]);
        assert_eq!(found[2], [vec![1, 3], vec![9001]]);
    }

    #[test]
    fn an_equipped_item_stays_when_nothing_can_replace_it() {
        let _guard = crate::item_db::state::TEST_STATE_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let (_, combos) = combos_leaving_out(&[
            ("neck", 100, true, true),
            ("back", 200, true, false),
            ("back", 201, false, false),
        ]);
        assert_eq!(combos, [[100, 201]]);
    }

    fn trait_request(choices: Option<Value>) -> TopGearRequest {
        let mut request = json!({
            "simc_input": "warrior=\"Tester\"\nspec=fury\ntalents=abc\nomnium_talents=11:1/21:1\nhead=,id=1000",
            "selected_items": { "head": ["bag"] },
            "items_by_slot": { "head": [
                { "uid": "worn", "slot": "head", "item_id": 1000, "simc_string": ",id=1000",
                  "origin": "equipped", "bonus_ids": [], "name": "Worn", "icon": "", "quality": 4 },
                { "uid": "bag", "slot": "head", "item_id": 1001, "simc_string": ",id=1001",
                  "origin": "bags", "bonus_ids": [], "name": "Bag", "icon": "", "quality": 4 }
            ]}
        });
        if let Some(choices) = choices {
            request["expansion_trait_choices"] = choices;
        }
        top_gear_request(request)
    }

    #[test]
    fn expansion_traits_change_nothing_until_a_valid_choice_is_ticked() {
        let _guard = crate::item_db::state::TEST_STATE_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let data = tempfile::tempdir().expect("data dir");
        let empty = tempfile::tempdir().expect("empty data dir");
        std::fs::write(
            data.path().join("metadata.json"),
            r#"{"files":["seasons.json","instances.json","omnium-talents.json"]}"#,
        )
        .expect("metadata");
        std::fs::write(
            data.path().join("omnium-talents.json"),
            r#"{"nodes":[
                {"id":1,"type":"choice","entries":[{"id":11,"name":"A"},{"id":12,"name":"B"}]},
                {"id":2,"type":"single","entries":[{"id":21,"name":"C"}]}
            ]}"#,
        )
        .expect("tree");

        expansion_traits::load(empty.path());
        let before = generate_top_gear_profilesets(&trait_request(None), true).expect("before");

        expansion_traits::load(data.path());
        for choices in [None, Some(json!([])), Some(json!([11, 21, 999]))] {
            let same = generate_top_gear_profilesets(&trait_request(choices), true).expect("same");
            assert_eq!(same.generated_input, before.generated_input);
            assert_eq!(same.combo_count, before.combo_count);
            assert_eq!(same.combo_metadata, before.combo_metadata);
            assert!(same.expansion_traits.is_none());
        }

        let request = trait_request(Some(json!([12])));
        let compared = generate_top_gear_profilesets(&request, true).expect("compared");
        let counted = generate_top_gear_profilesets(&request, false).expect("counted");
        assert_eq!(compared.combo_count, before.combo_count * 2);
        assert_eq!(counted.combo_count, compared.combo_count);
        assert!(compared
            .generated_input
            .contains("+=omnium_talents=12:1/21:1"));
        assert!(compared.expansion_traits.is_some());

        let mut with_flasks = request;
        with_flasks.items_by_slot = Some(HashMap::new());
        with_flasks.selected_items = HashMap::new();
        with_flasks.options.consumable_matrix_flasks = vec!["a".to_string(), "b".to_string()];
        for include_input in [true, false] {
            let error = generate_top_gear_profilesets(&with_flasks, include_input)
                .err()
                .expect("the flasks would be ignored");
            assert!(error.to_string().contains("compare consumables together"));
        }

        expansion_traits::load(empty.path());
    }
}
