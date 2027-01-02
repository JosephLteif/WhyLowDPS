//! Keeps SimC on Modal at the version this PC has. Another version gives other numbers.

use super::budget;
use super::client::{ModalClient, Preparing};
use super::connection::Settings;
use super::run::{month, with_ledger};
use super::TransportError;
use crate::storage::JobStorage;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

const READY_KEY: &str = "modal_simc_versions";
/// What an update is called in the ledger, next to the jobs.
const LEDGER_ID: &str = "simc-update";
const ASK_EVERY: Duration = Duration::from_secs(10);
/// Modal stops a download after 3 minutes. It may also have waited for a machine.
const DOWNLOAD_PATIENCE: Duration = Duration::from_secs(6 * 60);
/// The worker starts a failed build again on the next day at most.
const RETRY_AFTER: Duration = Duration::from_secs(6 * 60 * 60);

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum State {
    /// Modal has the version of this PC.
    Ready,
    Updating,
    /// The monthly limit leaves no room for an update.
    Limit,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Status {
    pub state: State,
    /// The SimC commit on this PC, if it could be read.
    pub pc: Option<String>,
    /// Whether Modal has any version, so sims can run there.
    pub usable: bool,
    pub error: Option<String>,
}

/// What a worker had when the app last asked.
#[derive(Default, Serialize, Deserialize)]
struct Ready {
    url: String,
    /// Newest first.
    revisions: Vec<String>,
}

/// The update that runs, or the last one that did not work.
struct Update {
    /// The worker and the SimC version.
    target: (String, String),
    started: Instant,
    ended: Option<(State, Option<String>)>,
}

static UPDATE: Mutex<Option<Update>> = Mutex::new(None);

/// The version on Modal that equals this one. SimC only shows the start of its commit.
pub fn find<'a>(revisions: &'a [String], pc: Option<&str>) -> Option<&'a String> {
    let pc = pc.filter(|pc| pc.len() >= 7)?;
    revisions.iter().find(|revision| revision.starts_with(pc))
}

/// Asks SimC only when its file changed.
pub fn on_this_pc(simc: &Path) -> Option<String> {
    type Known = (PathBuf, SystemTime, Option<String>);
    static KNOWN: Mutex<Option<Known>> = Mutex::new(None);
    let changed = std::fs::metadata(simc).ok()?.modified().ok()?;
    let mut known = KNOWN.lock().unwrap_or_else(|error| error.into_inner());
    match known.as_ref() {
        Some((path, time, build)) if path == simc && *time == changed => build.clone(),
        _ => {
            let build = crate::simc_runtime::git_revision(simc);
            *known = Some((simc.to_path_buf(), changed, build.clone()));
            build
        }
    }
}

/// The WhyLowDps release that the SimC of this PC came from, such as `weekly-202612210927`.
fn release_on_this_pc(simc: &Path) -> Option<String> {
    let release = crate::simc_runtime::installed_version(simc)?;
    // The worker refuses other names.
    let (channel, time) = release.split_once('-')?;
    let known = matches!(channel, "weekly" | "nightly")
        && time.len() == 12
        && time.bytes().all(|byte| byte.is_ascii_digit());
    known.then_some(release)
}

pub fn remember(store: &dyn JobStorage, url: &str, revisions: &[String]) {
    let ready = Ready {
        url: url.to_string(),
        revisions: revisions.to_vec(),
    };
    if let Ok(raw) = serde_json::to_string(&ready) {
        store.set_cache(READY_KEY, raw);
    }
}

fn ready_on(store: &dyn JobStorage, url: &str) -> Vec<String> {
    store
        .get_cache(READY_KEY)
        .and_then(|raw| serde_json::from_str::<Ready>(&raw).ok())
        .filter(|ready| ready.url == url)
        .map(|ready| ready.revisions)
        .unwrap_or_default()
}

/// Lets the next `sync` try again, such as after the user fixed the connection or raised the limit.
pub fn forget_failure() {
    let mut update = UPDATE.lock().unwrap_or_else(|error| error.into_inner());
    if update.as_ref().is_some_and(|update| update.ended.is_some()) {
        *update = None;
    }
}

/// Where the version of this PC stands on Modal. Starts an update in the background when it is
/// missing there.
pub fn sync(store: &Arc<dyn JobStorage>, settings: &Settings, simc: &Path) -> Status {
    let pc = on_this_pc(simc);
    let revisions = ready_on(store.as_ref(), &settings.url);
    let status = |state, error: Option<String>| Status {
        state,
        pc: pc.clone(),
        usable: !revisions.is_empty(),
        error,
    };
    if find(&revisions, pc.as_deref()).is_some() {
        return status(State::Ready, None);
    }
    let Some(version) = pc.clone() else {
        let error = "The version of SimC on this PC could not be read.";
        return status(State::Failed, Some(error.into()));
    };
    let target = (settings.url.clone(), version);
    let mut update = UPDATE.lock().unwrap_or_else(|error| error.into_inner());
    if let Some(last) = update.as_ref().filter(|last| last.target == target) {
        match &last.ended {
            None => return status(State::Updating, None),
            // Money can come free when a sim ends, and looking again costs nothing.
            Some((State::Failed, error)) if last.started.elapsed() < RETRY_AFTER => {
                return status(State::Failed, error.clone());
            }
            Some((State::Limit, _)) if last.started.elapsed() < Duration::from_secs(60) => {
                return status(State::Limit, None);
            }
            Some(_) => {}
        }
    } else if update.as_ref().is_some_and(|last| last.ended.is_none()) {
        // One at a time. The next look starts this one.
        return status(State::Updating, None);
    }
    *update = Some(Update {
        target: target.clone(),
        started: Instant::now(),
        ended: None,
    });
    drop(update);

    let (store, settings) = (store.clone(), settings.clone());
    let release = release_on_this_pc(simc);
    tokio::spawn(async move {
        let found = bring(store.as_ref(), &settings, &target.1, release.as_deref()).await;
        let ended = match found {
            Ok(()) => (State::Ready, None),
            Err(Stopped::Limit) => (State::Limit, None),
            Err(Stopped::Failed(error)) => {
                eprintln!("SimC update on Modal failed: {error}");
                (State::Failed, Some(error))
            }
        };
        let mut update = UPDATE.lock().unwrap_or_else(|error| error.into_inner());
        if let Some(update) = update.as_mut().filter(|update| update.target == target) {
            update.ended = Some(ended);
        }
    });
    status(State::Updating, None)
}

#[derive(Debug)]
enum Stopped {
    Limit,
    Failed(String),
}

/// Has Modal download this version, or build it when there is no file for it, and waits for it.
async fn bring(
    store: &dyn JobStorage,
    settings: &Settings,
    version: &str,
    release: Option<&str>,
) -> Result<(), Stopped> {
    let client = ModalClient::new(&settings.url, &settings.key, &settings.secret)
        .map_err(Stopped::Failed)?;
    // Costs nothing, and often it is there already.
    let failed = |error: TransportError| Stopped::Failed(error.to_string());
    let revisions = client.check().await.map_err(failed)?;
    remember(store, &settings.url, &revisions);
    if find(&revisions, Some(version)).is_some() {
        return Ok(());
    }
    let ready = |revision: String| {
        let mut revisions = revisions.clone();
        revisions.insert(0, revision);
        remember(store, &settings.url, &revisions);
    };
    if release.is_some() {
        // Costs next to nothing, so it also works at the limit.
        let found = wait_for_simc(&client, version, release, DOWNLOAD_PATIENCE).await;
        if let Some((revision, _)) = found.map_err(Stopped::Failed)? {
            ready(revision);
            return Ok(());
        }
    }
    with_ledger(store, |ledger| {
        let most = budget::most_for_simc_build();
        ledger.reserve(&month(), settings.monthly_cap_usd, LEDGER_ID, most)
    })
    .map_err(|_| Stopped::Limit)?;

    let started = Instant::now();
    // Modal stops a build at its time limit. It may also have waited for a machine.
    let patience = Duration::from_secs_f64(budget::BUILD_SECONDS * 2.0);
    let result = wait_for_simc(&client, version, None, patience).await;
    // Without an answer from Modal, count the time that passed.
    let seconds = match &result {
        Ok(built) => built
            .as_ref()
            .and_then(|(_, seconds)| *seconds)
            .unwrap_or(0.0),
        Err(_) => started.elapsed().as_secs_f64(),
    };
    with_ledger(store, |ledger| {
        let cost = budget::simc_build_cost(seconds);
        ledger.settle(&month(), LEDGER_ID, cost)
    });
    let built = result.map_err(Stopped::Failed)?;
    let (revision, _) = built.ok_or_else(|| Stopped::Failed("Modal built no SimC".into()))?;
    ready(revision);
    Ok(())
}

/// The whole commit and the seconds of a build. None when the release cannot provide it.
async fn wait_for_simc(
    client: &ModalClient,
    version: &str,
    release: Option<&str>,
    patience: Duration,
) -> Result<Option<(String, Option<f64>)>, String> {
    let started = Instant::now();
    loop {
        let problem = match client.prepare(version, release).await {
            Ok(Preparing::Ready { revision, seconds }) => return Ok(Some((revision, seconds))),
            Ok(Preparing::NoDownload) => return Ok(None),
            Ok(Preparing::Failed(error)) if release.is_some() => {
                eprintln!("Modal could not download SimC, so it builds it: {error}");
                return Ok(None);
            }
            Ok(Preparing::Failed(error)) => return Err(error),
            Err(TransportError::Permanent(error)) => return Err(error),
            Ok(Preparing::Working) => "Modal did not finish in time".to_string(),
            Err(TransportError::Temporary(error)) => error,
        };
        if started.elapsed() > patience {
            return Err(problem);
        }
        tokio::time::sleep(ASK_EVERY).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::MemoryStorage;

    #[test]
    fn only_the_same_version_counts() {
        let revisions = vec!["75d9aed5cea43212684dc3a05ee7f008ae2c40b7".to_string()];
        assert!(find(&revisions, Some("75d9aed")).is_some());
        assert!(find(&revisions, Some("0cf5cba")).is_none());
        assert!(find(&revisions, Some("")).is_none());
        assert!(find(&revisions, None).is_none());
    }

    #[test]
    fn only_names_releases_that_the_worker_accepts() {
        let folder = tempfile::tempdir().unwrap();
        let simc = folder.path().join("simc.exe");
        let release = |version: &str| {
            let metadata = format!(r#"{{"channel":"weekly","version":"{version}","sha256":""}}"#);
            std::fs::write(folder.path().join("simc-metadata.json"), metadata).unwrap();
            release_on_this_pc(&simc)
        };
        assert_eq!(release_on_this_pc(&simc), None);
        let weekly = "weekly-202612210927";
        assert_eq!(release(weekly).as_deref(), Some(weekly));
        for other in ["cached", "weekly", "weekly-2026", "other-202612210927"] {
            assert_eq!(release(other), None);
        }
    }

    /// Answers each request with the next of these and returns the requested paths.
    async fn modal(answers: Vec<&'static str>) -> (Settings, tokio::task::JoinHandle<Vec<String>>) {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let settings = Settings {
            url: format!("http://{}", listener.local_addr().unwrap()),
            key: "k".into(),
            secret: "s".into(),
            monthly_cap_usd: 30.0,
        };
        let asked = tokio::spawn(async move {
            let mut asked = Vec::new();
            for answer in answers {
                let (mut stream, _) = listener.accept().await.unwrap();
                let mut request = [0; 4096];
                let size = stream.read(&mut request).await.unwrap();
                let request = String::from_utf8_lossy(&request[..size]).to_string();
                asked.push(request.split(' ').nth(1).unwrap().to_string());
                let size = answer.len();
                let answer = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {size}\r\nConnection: close\r\n\r\n{answer}"
                );
                stream.write_all(answer.as_bytes()).await.unwrap();
            }
            asked
        });
        (settings, asked)
    }

    const VERSION: &str = r#"{"protocol":3,"simc_revisions":[]}"#;
    const RELEASE: &str = "weekly-202612210927";

    fn spent(store: &MemoryStorage) -> f64 {
        with_ledger(store, |ledger| ledger.spent(&month()))
    }

    #[tokio::test]
    async fn a_download_costs_nothing_and_works_at_the_limit() {
        let ready = r#"{"status":"ready","revision":"75d9aed5","seconds":0}"#;
        let (mut settings, asked) = modal(vec![VERSION, ready]).await;
        settings.monthly_cap_usd = 0.0;
        let store = MemoryStorage::new();
        bring(&store, &settings, "75d9aed", Some(RELEASE))
            .await
            .unwrap();
        let path = format!("/simc/75d9aed?release={RELEASE}");
        assert_eq!(asked.await.unwrap(), ["/version".to_string(), path]);
        assert_eq!(ready_on(&store, &settings.url), ["75d9aed5"]);
        assert_eq!(spent(&store), 0.0);
    }

    #[tokio::test]
    async fn builds_and_pays_when_the_release_cannot_provide_it() {
        let built = r#"{"status":"ready","revision":"75d9aed5","seconds":100}"#;
        for answer in [
            r#"{"status":"no_download"}"#,
            r#"{"status":"failed","error":"404"}"#,
        ] {
            let (settings, asked) = modal(vec![VERSION, answer, built]).await;
            let store = MemoryStorage::new();
            bring(&store, &settings, "75d9aed", Some(RELEASE))
                .await
                .unwrap();
            assert_eq!(asked.await.unwrap()[2], "/simc/75d9aed");
            assert!(spent(&store) > 0.0);
        }
    }

    #[tokio::test]
    async fn a_build_needs_room_under_the_limit() {
        let (mut settings, asked) = modal(vec![VERSION, r#"{"status":"no_download"}"#]).await;
        settings.monthly_cap_usd = 0.01;
        let stopped = bring(&MemoryStorage::new(), &settings, "75d9aed", Some(RELEASE)).await;
        assert!(matches!(stopped, Err(Stopped::Limit)));
        assert_eq!(asked.await.unwrap().len(), 2);
    }

    #[test]
    fn another_worker_starts_without_versions() {
        let store = MemoryStorage::new();
        remember(&store, "https://a.modal.run", &["75d9aed5".to_string()]);
        assert_eq!(ready_on(&store, "https://a.modal.run").len(), 1);
        assert!(ready_on(&store, "https://b.modal.run").is_empty());
    }
}
