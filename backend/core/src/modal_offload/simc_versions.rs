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
    tokio::spawn(async move {
        let ended = match bring(store.as_ref(), &settings, &target.1).await {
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

/// Has Modal build this version, and waits for it.
async fn bring(store: &dyn JobStorage, settings: &Settings, version: &str) -> Result<(), Stopped> {
    let client = ModalClient::new(&settings.url, &settings.key, &settings.secret)
        .map_err(Stopped::Failed)?;
    // Costs nothing, and often it is there already.
    let failed = |error: TransportError| Stopped::Failed(error.to_string());
    let revisions = client.check().await.map_err(failed)?;
    remember(store, &settings.url, &revisions);
    if find(&revisions, Some(version)).is_some() {
        return Ok(());
    }
    with_ledger(store, |ledger| {
        let most = budget::most_for_simc_build();
        ledger.reserve(&month(), settings.monthly_cap_usd, LEDGER_ID, most)
    })
    .map_err(|_| Stopped::Limit)?;

    let started = Instant::now();
    let result = wait_for_build(&client, version, started).await;
    // Without an answer from Modal, count the time that passed.
    let seconds = match &result {
        Ok((_, seconds)) => seconds.unwrap_or(0.0),
        Err(_) => started.elapsed().as_secs_f64(),
    };
    with_ledger(store, |ledger| {
        let cost = budget::simc_build_cost(seconds);
        ledger.settle(&month(), LEDGER_ID, cost)
    });
    let (revision, _) = result.map_err(Stopped::Failed)?;
    let mut revisions = revisions;
    revisions.insert(0, revision);
    remember(store, &settings.url, &revisions);
    Ok(())
}

async fn wait_for_build(
    client: &ModalClient,
    version: &str,
    started: Instant,
) -> Result<(String, Option<f64>), String> {
    // Modal stops a build at its time limit. It may also have waited for a machine.
    let patience = Duration::from_secs_f64(budget::BUILD_SECONDS * 2.0);
    loop {
        let problem = match client.prepare(version).await {
            Ok(Preparing::Ready { revision, seconds }) => return Ok((revision, seconds)),
            Ok(Preparing::Failed(error)) => return Err(error),
            Err(TransportError::Permanent(error)) => return Err(error),
            Ok(Preparing::Building) => "Modal did not finish in time".to_string(),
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
    fn another_worker_starts_without_versions() {
        let store = MemoryStorage::new();
        remember(&store, "https://a.modal.run", &["75d9aed5".to_string()]);
        assert_eq!(ready_on(&store, "https://a.modal.run").len(), 1);
        assert!(ready_on(&store, "https://b.modal.run").is_empty());
    }
}
