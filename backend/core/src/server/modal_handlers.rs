//! Connecting the user's Modal account. Only from the PC that runs WhyLowDps, because the
//! connection belongs to its owner and sims there cost money.

use crate::modal_offload::client::ModalClient;
use crate::modal_offload::{connection, run};
use crate::storage::JobStorage;
use actix_web::{web, HttpRequest, HttpResponse};
use serde_json::{json, Value};
use std::net::IpAddr;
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

fn status_json(store: &dyn JobStorage) -> Value {
    let mut status = json!(connection::overview());
    status["available"] = json!(true);
    status["path"] = json!(connection::file());
    status["spent_usd"] = json!(run::spent_this_month(store));
    status
}

pub async fn get_status(req: HttpRequest, store: web::Data<Arc<dyn JobStorage>>) -> HttpResponse {
    if !is_this_pc(&req) {
        return HttpResponse::Ok().json(json!({ "available": false }));
    }
    HttpResponse::Ok().json(status_json(store.get_ref().as_ref()))
}

/// Creates the connection file when there is none, and opens it. The JSON body makes browsers
/// ask first, so another website cannot call this.
pub async fn connect(
    req: HttpRequest,
    _body: web::Json<Value>,
    store: web::Data<Arc<dyn JobStorage>>,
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
    let mut status = status_json(store.get_ref().as_ref());
    status["opened"] = json!(opened);
    HttpResponse::Ok().json(status)
}

/// Asks the worker for its version. Runs no sim.
pub async fn test_connection(req: HttpRequest, _body: web::Json<Value>) -> HttpResponse {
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
        Ok(revision) => HttpResponse::Ok().json(json!({ "simc_revision": revision })),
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
        let answer = connect(lan(), web::Json(json!({})), web::Data::new(store)).await;
        assert_eq!(answer.status(), StatusCode::FORBIDDEN);
        let answer = test_connection(lan(), web::Json(json!({}))).await;
        assert_eq!(answer.status(), StatusCode::FORBIDDEN);
    }
}
