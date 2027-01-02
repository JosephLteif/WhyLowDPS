//! Connecting the user's Modal account. Only from the PC that runs WhyLowDps, because the
//! connection belongs to its owner and sims there cost money.

use crate::modal_offload::budget::{reserve_for, Speed};
use crate::modal_offload::client::ModalClient;
use crate::modal_offload::learned::{Expected, SimSpeed};
use crate::modal_offload::this_pc::pc_cores;
use crate::modal_offload::{connection, run, setup, simc_versions};
use crate::storage::JobStorage;
use actix_web::{web, HttpRequest, HttpResponse};
use serde::Deserialize;
use serde_json::{json, Value};
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::sync::Arc;

pub(super) const ONLY_HERE: &str =
    "Modal can only be used on the PC that runs WhyLowDps, not from other devices.";

fn is_local_host(host: &str) -> bool {
    let name = match host.strip_prefix('[') {
        Some(rest) => rest.split(']').next().unwrap_or_default(),
        None => host.split(':').next().unwrap_or_default(),
    };
    name.eq_ignore_ascii_case("localhost")
        || name
            .parse()
            .is_ok_and(|address: IpAddr| address.is_loopback())
}

/// Behind the Next.js server every request comes from this PC. It does not pass on the visitor's
/// address, only the host they asked for, and a browser on another device cannot fake that.
pub(super) fn is_this_pc(req: &HttpRequest) -> bool {
    let is_local = |address: IpAddr| address.to_canonical().is_loopback();
    let every = |name: &str, accept: &dyn Fn(&str) -> bool| {
        req.headers().get_all(name).all(|value| {
            value
                .to_str()
                .is_ok_and(|value| value.split(',').all(|part| accept(part.trim())))
        })
    };
    !super::auth_handlers::hosted_private_deployment()
        && req.peer_addr().is_some_and(|peer| is_local(peer.ip()))
        && !req.headers().contains_key("forwarded")
        && every("x-forwarded-for", &|part| part.parse().is_ok_and(is_local))
        && every("x-forwarded-host", &is_local_host)
}

fn refused() -> HttpResponse {
    HttpResponse::Forbidden().json(json!({ "detail": ONLY_HERE }))
}

/// Also brings SimC on Modal up to date.
fn status_json(store: &Arc<dyn JobStorage>, simc: &Path) -> Value {
    let mut status = json!(connection::overview());
    status["available"] = json!(true);
    status["path"] = json!(connection::file());
    status["setup"] = json!(setup::progress());
    status["spent_usd"] = json!(run::spent_this_month(store.as_ref()));
    status["simc"] =
        json!(connection::settings().map(|settings| simc_versions::sync(store, &settings, simc)));
    status
}

pub async fn get_status(
    req: HttpRequest,
    store: web::Data<Arc<dyn JobStorage>>,
    simc_path: web::Data<PathBuf>,
) -> HttpResponse {
    if !is_this_pc(&req) {
        return HttpResponse::Ok().json(json!({ "available": false }));
    }
    HttpResponse::Ok().json(status_json(store.get_ref(), simc_path.get_ref()))
}

/// Creates the connection file when there is none, and opens it. The JSON body makes browsers
/// ask first, so another website cannot call this.
pub async fn connect(
    req: HttpRequest,
    _body: web::Json<Value>,
    store: web::Data<Arc<dyn JobStorage>>,
    simc_path: web::Data<PathBuf>,
) -> HttpResponse {
    if !is_this_pc(&req) {
        return refused();
    }
    let failed =
        |detail: String| HttpResponse::InternalServerError().json(json!({ "detail": detail }));
    let Some(path) = connection::file() else {
        return failed("Your home folder could not be found.".into());
    };
    if let Err(error) = connection::create(&path) {
        return failed(format!("Could not create {}: {error}", path.display()));
    }
    let opened = connection::open(&path).is_ok();
    let mut status = status_json(store.get_ref(), simc_path.get_ref());
    status["opened"] = json!(opened);
    HttpResponse::Ok().json(status)
}

/// Puts the worker into the user's account. They sign in on Modal's website, which opens.
pub async fn start_setup(
    req: HttpRequest,
    _body: web::Json<Value>,
    store: web::Data<Arc<dyn JobStorage>>,
    simc_path: web::Data<PathBuf>,
) -> HttpResponse {
    if !is_this_pc(&req) {
        return refused();
    }
    if let Err(detail) = setup::start(store.get_ref().clone()) {
        return HttpResponse::BadRequest().json(json!({ "detail": detail }));
    }
    HttpResponse::Ok().json(status_json(store.get_ref(), simc_path.get_ref()))
}

pub async fn cancel_setup(
    req: HttpRequest,
    _body: web::Json<Value>,
    store: web::Data<Arc<dyn JobStorage>>,
    simc_path: web::Data<PathBuf>,
) -> HttpResponse {
    if !is_this_pc(&req) {
        return refused();
    }
    setup::cancel();
    HttpResponse::Ok().json(status_json(store.get_ref(), simc_path.get_ref()))
}

#[derive(Deserialize)]
pub struct Limit {
    monthly_cap_usd: f64,
}

pub async fn set_limit(
    req: HttpRequest,
    body: web::Json<Limit>,
    store: web::Data<Arc<dyn JobStorage>>,
    simc_path: web::Data<PathBuf>,
) -> HttpResponse {
    if !is_this_pc(&req) {
        return refused();
    }
    let bad = |detail: String| HttpResponse::BadRequest().json(json!({ "detail": detail }));
    let cap = (body.monthly_cap_usd * 100.0).round() / 100.0;
    if !(0.0..=100_000.0).contains(&cap) {
        return bad("Enter an amount of 0 or more.".into());
    }
    if connection::cap_is_fixed() {
        return bad("The limit is set in the environment of the server. Change it there.".into());
    }
    let Some(path) = connection::file() else {
        return bad("Your home folder could not be found.".into());
    };
    if let Err(error) = connection::save_monthly_cap(&path, cap) {
        return HttpResponse::InternalServerError()
            .json(json!({ "detail": format!("Could not save {}: {error}", path.display()) }));
    }
    simc_versions::forget_failure();
    HttpResponse::Ok().json(status_json(store.get_ref(), simc_path.get_ref()))
}

/// The sims that one press of the launch button would start.
#[derive(Deserialize)]
pub struct EstimateRequest {
    setups: usize,
    /// How many trinkets this PC tests first, to pick the ones to pair.
    #[serde(default)]
    quick_tests: usize,
    /// The sim settings of each fight.
    runs: Vec<Value>,
    /// The lines with the class and spec.
    #[serde(default)]
    character: String,
}

/// How long the sims would take here and on Modal, and what Modal would cost.
pub async fn estimate(
    req: HttpRequest,
    body: web::Json<EstimateRequest>,
    store: web::Data<Arc<dyn JobStorage>>,
    simc_path: web::Data<PathBuf>,
) -> HttpResponse {
    let all_storage = store.get_ref();
    let store = all_storage.as_ref();
    let setups = body.setups.min(100_000);
    let quick_tests = body.quick_tests.min(1_000);
    let runs = &body.runs[..body.runs.len().min(100)];
    let sims: Vec<(&Value, f64, SimSpeed)> = runs
        .iter()
        .map(|options| {
            (
                options,
                pc_cores(crate::simc_runner::resolve_threads(options)),
                SimSpeed::of(store, &body.character, options),
            )
        })
        .collect();
    let all = |one: &dyn Fn(&Value, f64, &SimSpeed) -> Expected| {
        sims.iter()
            .map(|(options, cores, speed)| {
                one(options, *cores, speed) + speed.quick_test(quick_tests, options, *cores)
            })
            .fold(Expected::default(), |sum, sim| sum + sim)
    };
    let pc = all(&|options, cores, known| known.on_this_pc(setups, options, cores));
    let this_pc = is_this_pc(&req);
    let modal = connection::settings().filter(|_| this_pc).map(|settings| {
        let left = run::left_this_month(store, settings.monthly_cap_usd);
        let with_room = |expected: Expected| {
            let mut answer = json!(expected);
            answer["fits"] = json!(reserve_for(expected.usd) <= left);
            answer
        };
        let on_modal = |speed: Speed| {
            with_room(all(&|options, _, known| {
                known.on_modal(setups, options, speed, None)
            }))
        };
        let on_both = |speed: Speed| {
            with_room(all(&|options, cores, known| {
                known.on_modal(setups, options, speed, Some(cores))
            }))
        };
        json!({
            "standard": on_modal(Speed::Standard),
            "fast": on_modal(Speed::Fast),
            "both": {
                "standard": on_both(Speed::Standard),
                "fast": on_both(Speed::Fast),
            },
            "simc": simc_versions::sync(all_storage, &settings, simc_path.get_ref()),
            "spent_usd": run::spent_this_month(store),
            "monthly_cap_usd": settings.monthly_cap_usd,
        })
    });
    // Shows what connecting an account would bring.
    let offer = (this_pc && modal.is_none())
        .then(|| all(&|options, _, known| known.on_modal(setups, options, Speed::Standard, None)));
    HttpResponse::Ok().json(json!({
        "this_pc": this_pc,
        "pc": { "seconds": pc.seconds, "seconds_range": pc.seconds_range },
        "offer": offer,
        "modal": modal,
    }))
}

/// Asks the worker for its version. Runs no sim.
pub async fn test_connection(
    req: HttpRequest,
    _body: web::Json<Value>,
    store: web::Data<Arc<dyn JobStorage>>,
) -> HttpResponse {
    if !is_this_pc(&req) {
        return refused();
    }
    let bad = |detail: String| HttpResponse::BadRequest().json(json!({ "detail": detail }));
    let Some(settings) = connection::settings() else {
        return bad(connection::overview().problems.join(" "));
    };
    let client = match ModalClient::new(&settings.url, &settings.key, &settings.secret) {
        Ok(client) => client,
        Err(error) => return bad(error),
    };
    match client.check().await {
        Ok(revisions) => {
            simc_versions::remember(store.get_ref().as_ref(), &settings.url, &revisions);
            simc_versions::forget_failure();
            HttpResponse::Ok().json(json!({ "simc_revisions": revisions }))
        }
        Err(error) => bad(error.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use actix_web::http::StatusCode;
    use actix_web::test::TestRequest;

    fn request(peer: &str, forwarded: Option<&str>) -> HttpRequest {
        let request = TestRequest::default().peer_addr(peer.parse().unwrap());
        match forwarded {
            Some(from) => request.insert_header(("x-forwarded-for", from)),
            None => request,
        }
        .to_http_request()
    }

    #[test]
    fn only_this_pc_counts_as_local() {
        for (peer, forwarded, expected) in [
            ("127.0.0.1:1", None, true),
            ("[::1]:1", Some("::ffff:127.0.0.1"), true),
            ("192.168.1.20:1", None, false),
            ("127.0.0.1:1", Some("192.168.1.20"), false),
            ("127.0.0.1:1", Some("127.0.0.1, 192.168.1.20"), false),
            ("127.0.0.1:1", Some("unknown"), false),
            ("192.168.1.20:1", Some("127.0.0.1"), false),
        ] {
            assert_eq!(
                is_this_pc(&request(peer, forwarded)),
                expected,
                "{peer} {forwarded:?}"
            );
        }
    }

    #[test]
    fn the_web_server_gives_away_other_devices() {
        for (host, expected) in [
            ("localhost:3000", true),
            ("127.0.0.1:3000", true),
            ("[::1]:3000", true),
            ("192.168.1.20:3000", false),
            ("my-pc.local:3000", false),
            ("localhost.evil.example", false),
            ("localhost, 192.168.1.20", false),
            ("", false),
        ] {
            let request = TestRequest::default()
                .peer_addr("127.0.0.1:1".parse().unwrap())
                .insert_header(("x-forwarded-host", host))
                .to_http_request();
            assert_eq!(is_this_pc(&request), expected, "{host}");
        }
    }

    #[actix_web::test]
    async fn other_devices_cannot_connect_or_test() {
        let store: Arc<dyn JobStorage> = Arc::new(crate::storage::MemoryStorage::new());
        let lan = || request("192.168.1.20:1", None);
        let simc = || web::Data::new(PathBuf::new());
        let answer = connect(lan(), web::Json(json!({})), web::Data::new(store), simc()).await;
        assert_eq!(answer.status(), StatusCode::FORBIDDEN);
        let store: Arc<dyn JobStorage> = Arc::new(crate::storage::MemoryStorage::new());
        let answer =
            test_connection(lan(), web::Json(json!({})), web::Data::new(store.clone())).await;
        assert_eq!(answer.status(), StatusCode::FORBIDDEN);
        let limit = web::Json(Limit {
            monthly_cap_usd: 99.0,
        });
        let answer = set_limit(lan(), limit, web::Data::new(store.clone()), simc()).await;
        assert_eq!(answer.status(), StatusCode::FORBIDDEN);
        let (body, data) = (|| web::Json(json!({})), || web::Data::new(store.clone()));
        let answer = start_setup(lan(), body(), data(), simc()).await;
        assert_eq!(answer.status(), StatusCode::FORBIDDEN);
        let answer = cancel_setup(lan(), body(), data(), simc()).await;
        assert_eq!(answer.status(), StatusCode::FORBIDDEN);
    }
}
