//! Puts the worker into the user's Modal account, after they sign in on Modal's website.
//!
//! Modal's deploy tool needs Python. The app gets both into a temporary folder, runs
//! `backend/modal/setup_worker.py` there and removes the folder again.

use super::client::{ModalClient, TOKEN_REFUSED};
use super::{connection, simc_versions, TransportError};
use crate::storage::JobStorage;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufRead, AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use tokio::sync::Notify;

const SCRIPT: &str = include_str!("../../../modal/setup_worker.py");
const WORKER: &str = include_str!("../../../modal/whylowdps_modal.py");
const REQUIREMENTS: &str = include_str!("../../../modal/requirements.txt");

/// <https://github.com/astral-sh/uv>, which brings its own Python. It checks what it downloads.
const UV_VERSION: &str = "0.13.17";
const PYTHON_VERSION: &str = "3.12";
const FOLDER_PREFIX: &str = "whylowdps-modal-setup-";
/// A new worker or key can take a moment until Modal knows it everywhere.
const CHECK_FOR: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Step {
    Tools,
    SignIn,
    Worker,
    Key,
    Check,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum State {
    Running,
    Done,
    Failed,
}

/// What the settings page shows. Never holds a token.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Progress {
    pub state: State,
    /// The one that runs, or that failed.
    pub step: Step,
    pub detail: Option<String>,
    /// Modal's page to sign in, and the code it can ask for.
    pub sign_in_url: Option<String>,
    pub sign_in_code: Option<String>,
    pub error: Option<String>,
}

impl Progress {
    fn at(step: Step) -> Self {
        Self {
            state: State::Running,
            step,
            detail: None,
            sign_in_url: None,
            sign_in_code: None,
            error: None,
        }
    }
}

struct Setup {
    progress: Progress,
    cancel: Arc<Notify>,
}

static SETUP: Mutex<Option<Setup>> = Mutex::new(None);

fn lock() -> std::sync::MutexGuard<'static, Option<Setup>> {
    SETUP.lock().unwrap_or_else(|error| error.into_inner())
}

pub fn progress() -> Option<Progress> {
    lock().as_ref().map(|setup| setup.progress.clone())
}

/// The setup that the page shows. One that was cancelled can no longer report.
#[derive(Clone)]
struct Reporter(Arc<Notify>);

impl Reporter {
    fn report(&self, progress: Progress) {
        if let Some(setup) = lock()
            .as_mut()
            .filter(|setup| Arc::ptr_eq(&setup.cancel, &self.0))
        {
            setup.progress = progress;
        }
    }

    fn detail(&self, step: Step, detail: String) {
        self.report(Progress {
            detail: Some(detail),
            ..Progress::at(step)
        });
    }
}

/// Starts the setup in the background, unless one runs already.
pub fn start(store: Arc<dyn JobStorage>) -> Result<(), String> {
    if connection::account_is_fixed() {
        return Err(
            "The Modal account is set in the environment of the server. Change it there.".into(),
        );
    }
    let file = connection::file().ok_or("Your home folder could not be found.")?;
    let cancel = Arc::new(Notify::new());
    {
        let mut setup = lock();
        if setup
            .as_ref()
            .is_some_and(|setup| setup.progress.state == State::Running)
        {
            return Ok(());
        }
        *setup = Some(Setup {
            progress: Progress::at(Step::Tools),
            cancel: cancel.clone(),
        });
    }
    let reporter = Reporter(cancel);
    tokio::spawn(async move {
        let result = run(&reporter, &file, store.as_ref()).await;
        let last = lock()
            .as_ref()
            .filter(|setup| Arc::ptr_eq(&setup.cancel, &reporter.0))
            .map(|setup| setup.progress.step);
        let Some(step) = last else { return };
        reporter.report(match result {
            Ok(()) => Progress {
                state: State::Done,
                ..Progress::at(step)
            },
            Err(error) => Progress {
                state: State::Failed,
                error: Some(error),
                ..Progress::at(step)
            },
        });
    });
    Ok(())
}

/// Stops a running setup, or forgets one that ended.
pub fn cancel() {
    if let Some(setup) = lock().take() {
        setup.cancel.notify_one();
    }
}

async fn run(reporter: &Reporter, file: &Path, store: &dyn JobStorage) -> Result<(), String> {
    remove_old_folders();
    let folder = tempfile::Builder::new()
        .prefix(FOLDER_PREFIX)
        .tempdir()
        .map_err(|error| format!("Could not create a temporary folder: {error}"))?;
    let result = tokio::select! {
        prepared = async { tokio::join!(tools(reporter, folder.path()), known_account()) } => {
            match prepared {
                (Ok(python), known) => deploy(reporter, folder.path(), &python, known).await,
                (Err(error), _) => Err(error),
            }
        }
        () = reporter.0.notified() => Err("Cancelled".into()),
    };
    let result = match result {
        Ok(account) => finish(reporter, file, store, &account).await,
        Err(error) => Err(error),
    };
    // Windows can hold on to a program for a moment after it ended.
    let path = folder.keep();
    for _ in 0..5 {
        if tokio::fs::remove_dir_all(&path).await.is_ok() {
            break;
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    result
}

/// Folders stay behind when the app closes during a setup.
fn remove_old_folders() {
    let Ok(entries) = std::fs::read_dir(std::env::temp_dir()) else {
        return;
    };
    for entry in entries.flatten() {
        let ours = entry
            .file_name()
            .to_string_lossy()
            .starts_with(FOLDER_PREFIX);
        let old = entry
            .metadata()
            .and_then(|data| data.modified())
            .is_ok_and(|time| {
                time.elapsed()
                    .is_ok_and(|age| age > Duration::from_secs(3600))
            });
        if ours && old {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
}

/// The account in the file, if its token may be used again. Setting up again then adds no key.
async fn known_account() -> Option<connection::Settings> {
    let settings = connection::settings()?;
    let client = ModalClient::new(&settings.url, &settings.key, &settings.secret).ok()?;
    match client.check().await {
        Err(TransportError::Permanent(error)) if error == TOKEN_REFUSED => None,
        _ => Some(settings),
    }
}

/// The name of the download for this PC, and its SHA-256.
fn uv_download() -> Option<(&'static str, &'static str)> {
    Some(match (std::env::consts::OS, std::env::consts::ARCH) {
        ("windows", "x86_64") => (
            "uv-x86_64-pc-windows-msvc.zip",
            "36f0b1614657755db8782842a627bc56f293a6275cfc5d14fa2d62b215646a55",
        ),
        ("windows", "aarch64") => (
            "uv-aarch64-pc-windows-msvc.zip",
            "7f95115162af9e345304e9b4e3c7a24e0d0e1601220103b4fbffb7c1dd6adfe9",
        ),
        ("macos", "x86_64") => (
            "uv-x86_64-apple-darwin.tar.gz",
            "eb37547e938896bcaa35fb0d7e52b41cb5f62cf4e41f5ea5cc676216e8ef25ff",
        ),
        ("macos", "aarch64") => (
            "uv-aarch64-apple-darwin.tar.gz",
            "12d7e5283a4107716389940d8b7b9eff3e5e8152edf3cf51b26d3a7b6736b4ab",
        ),
        ("linux", "x86_64") => (
            "uv-x86_64-unknown-linux-musl.tar.gz",
            "fc144c577172cbfa374cba6d7c5495007e9d176cc8eea57b028797e8cce817d5",
        ),
        ("linux", "aarch64") => (
            "uv-aarch64-unknown-linux-musl.tar.gz",
            "3dbbf7b37a9d0af4522ac710a56b76217ee99679f4aded4b1ceb6f72ee37d825",
        ),
        _ => return None,
    })
}

/// Gets uv, Python and Modal's tool. Returns the Python to use.
async fn tools(reporter: &Reporter, folder: &Path) -> Result<PathBuf, String> {
    let (name, sha256) = uv_download().ok_or("The setup does not support this kind of PC.")?;
    let url = format!("https://github.com/astral-sh/uv/releases/download/{UV_VERSION}/{name}");
    let archive = folder.join(name);
    let bytes = download(reporter, &url)
        .await
        .map_err(|error| format!("Could not download the setup tool: {error}"))?;
    if hex::encode(Sha256::digest(&bytes)) != sha256 {
        return Err(
            "The downloaded setup tool is not the expected one, so it was not used.".into(),
        );
    }
    std::fs::write(&archive, bytes)
        .and_then(|()| std::fs::write(folder.join("setup_worker.py"), SCRIPT))
        .and_then(|()| std::fs::write(folder.join("whylowdps_modal.py"), WORKER))
        .and_then(|()| std::fs::write(folder.join("requirements.txt"), REQUIREMENTS))
        .map_err(|error| format!("Could not save the setup tool: {error}"))?;
    let uv = unpack(&archive, folder).await?;

    reporter.detail(Step::Tools, "Getting Python".into());
    let env = folder.join("env");
    let mut command = tool(&uv, folder);
    command
        .args(["venv", "--managed-python", "--python", PYTHON_VERSION])
        .arg(&env);
    finished(command, "Could not get Python").await?;

    reporter.detail(Step::Tools, "Getting Modal's deploy tool".into());
    let mut command = tool(&uv, folder);
    command
        .args(["pip", "install", "--require-hashes", "-r"])
        .arg(folder.join("requirements.txt"))
        .arg("--python")
        .arg(&env);
    finished(command, "Could not get Modal's deploy tool").await?;
    Ok(if cfg!(windows) {
        env.join("Scripts").join("python.exe")
    } else {
        env.join("bin").join("python")
    })
}

async fn download(reporter: &Reporter, url: &str) -> Result<Vec<u8>, reqwest::Error> {
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(60))
        .build()?;
    let response = client.get(url).send().await?.error_for_status()?;
    let total = response.content_length();
    let mut bytes = Vec::new();
    let mut shown = None;
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        bytes.extend_from_slice(&chunk?);
        let megabytes = bytes.len() / 1_000_000;
        if shown != Some(megabytes) {
            shown = Some(megabytes);
            let of = total.map_or(String::new(), |total| {
                format!(" of {}", total.div_ceil(1_000_000))
            });
            reporter.detail(
                Step::Tools,
                format!("Downloading the setup tool, {megabytes}{of} MB"),
            );
        }
    }
    Ok(bytes)
}

async fn unpack(archive: &Path, folder: &Path) -> Result<PathBuf, String> {
    let failed = |error: String| format!("Could not unpack the setup tool: {error}");
    if !cfg!(windows) {
        let mut command = Command::new("tar");
        command
            .args(["--strip-components=1", "-xzf"])
            .arg(archive)
            .arg("-C")
            .arg(folder);
        finished(command, "Could not unpack the setup tool").await?;
        return Ok(folder.join("uv"));
    }
    let (archive, uv) = (archive.to_path_buf(), folder.join("uv.exe"));
    tokio::task::spawn_blocking(move || {
        let file = std::fs::File::open(archive).map_err(|error| error.to_string())?;
        let mut zip = zip::ZipArchive::new(file).map_err(|error| error.to_string())?;
        let mut entry = zip.by_name("uv.exe").map_err(|error| error.to_string())?;
        let mut out = std::fs::File::create(&uv).map_err(|error| error.to_string())?;
        std::io::copy(&mut entry, &mut out).map_err(|error| error.to_string())?;
        Ok(uv)
    })
    .await
    .map_err(|error| failed(error.to_string()))?
    .map_err(failed)
}

/// A program that keeps everything in the temporary folder and ignores the user's own Python,
/// uv and Modal settings.
fn tool(program: &Path, folder: &Path) -> Command {
    let mut command = Command::new(program);
    for (name, _) in std::env::vars_os() {
        let text = name.to_string_lossy().to_uppercase();
        if ["UV_", "MODAL_", "PYTHON", "VIRTUAL_ENV"]
            .iter()
            .any(|prefix| text.starts_with(prefix))
        {
            command.env_remove(&name);
        }
    }
    command
        .current_dir(folder)
        .env("UV_NO_CONFIG", "1")
        .env("UV_CACHE_DIR", folder.join("cache"))
        .env("UV_PYTHON_INSTALL_DIR", folder.join("python"))
        .env("UV_PYTHON_INSTALL_BIN", "0")
        .env("UV_PYTHON_INSTALL_REGISTRY", "0")
        .env("MODAL_CONFIG_PATH", folder.join("modal.toml"));
    #[cfg(windows)]
    // No console window.
    command.creation_flags(0x0800_0000);
    command
}

fn last_line(text: &str) -> &str {
    text.lines()
        .map(str::trim)
        .rfind(|line| !line.is_empty())
        .unwrap_or("it gave no reason")
}

async fn finished(mut command: Command, problem: &str) -> Result<(), String> {
    let output = command
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output()
        .await
        .map_err(|error| format!("{problem}: {error}"))?;
    if output.status.success() {
        return Ok(());
    }
    let errors = String::from_utf8_lossy(&output.stderr);
    Err(format!("{problem}: {}", last_line(&errors)))
}

#[derive(Deserialize)]
#[serde(tag = "event", rename_all = "snake_case")]
enum Event {
    SignIn {
        url: String,
        code: Option<String>,
    },
    Worker,
    Key,
    Done {
        url: String,
        key: String,
        /// Only for a new key. Modal never shows the secret of an old one.
        secret: Option<String>,
    },
    Error {
        message: String,
    },
}

struct Account {
    url: String,
    key: String,
    secret: String,
}

/// Reads what the script says until it is done. `None` when it ended without a result.
async fn follow(
    output: impl AsyncBufRead + Unpin,
    mut report: impl FnMut(Progress),
) -> Option<Result<(String, String, Option<String>), String>> {
    let mut lines = output.lines();
    while let Ok(Some(line)) = lines.next_line().await {
        match serde_json::from_str(&line) {
            Ok(Event::SignIn { url, code }) => report(Progress {
                // It becomes a link on the settings page.
                sign_in_url: Some(url).filter(|url| url.starts_with("https://")),
                sign_in_code: code,
                ..Progress::at(Step::SignIn)
            }),
            Ok(Event::Worker) => report(Progress::at(Step::Worker)),
            Ok(Event::Key) => report(Progress::at(Step::Key)),
            Ok(Event::Done { url, key, secret }) => return Some(Ok((url, key, secret))),
            Ok(Event::Error { message }) => return Some(Err(message)),
            Err(_) => {}
        }
    }
    None
}

async fn deploy(
    reporter: &Reporter,
    folder: &Path,
    python: &Path,
    known: Option<connection::Settings>,
) -> Result<Account, String> {
    reporter.detail(Step::SignIn, "Asking Modal for a sign-in page".into());
    let failed = |error: std::io::Error| format!("Could not start the setup: {error}");
    let log = folder.join("setup.log");
    let mut child = tool(python, folder)
        .args(["-u", "-X", "utf8", "setup_worker.py"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(std::fs::File::create(&log).map_err(failed)?)
        .spawn()
        .map_err(failed)?;
    let (Some(mut input), Some(output)) = (child.stdin.take(), child.stdout.take()) else {
        return Err("Could not start the setup.".into());
    };
    let account = known
        .as_ref()
        .map(|known| serde_json::json!({ "url": known.url, "key": known.key }))
        .unwrap_or_else(|| serde_json::json!({}));
    input
        .write_all(format!("{account}\n").as_bytes())
        .await
        .map_err(failed)?;
    let result = tokio::select! {
        result = follow(BufReader::new(output), |progress| reporter.report(progress)) => result,
        () = reporter.0.notified() => Some(Err("Cancelled".into())),
    };
    // The script then deletes the sign-in on Modal and ends.
    drop(input);
    if tokio::time::timeout(Duration::from_secs(20), child.wait())
        .await
        .is_err()
    {
        let _ = child.kill().await;
    }
    let (url, key, secret) = result.unwrap_or_else(|| {
        let log = std::fs::read(&log).unwrap_or_default();
        let log = String::from_utf8_lossy(&log);
        Err(format!("The setup stopped: {}", last_line(&log)))
    })?;
    let secret = secret
        .or_else(|| known.filter(|known| known.key == key).map(|k| k.secret))
        .ok_or("Modal did not send the secret of the new key.")?;
    Ok(Account { url, key, secret })
}

/// Saves the account once the worker answers.
async fn finish(
    reporter: &Reporter,
    file: &Path,
    store: &dyn JobStorage,
    account: &Account,
) -> Result<(), String> {
    reporter.report(Progress::at(Step::Check));
    let client = ModalClient::new(&account.url, &account.key, &account.secret)?;
    let started = Instant::now();
    let answer = async {
        loop {
            match client.check().await {
                Err(_) if started.elapsed() < CHECK_FOR => {
                    tokio::time::sleep(Duration::from_secs(3)).await;
                }
                answer => break answer,
            }
        }
    };
    let revisions = tokio::select! {
        answer = answer => answer.map_err(|error| error.to_string())?,
        () = reporter.0.notified() => return Err("Cancelled".into()),
    };
    connection::save_account(file, &account.url, &account.key, &account.secret)
        .map_err(|error| format!("Could not save {}: {error}", file.display()))?;
    simc_versions::remember(store, &account.url, &revisions);
    simc_versions::forget_failure();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn told(output: &str) -> (Vec<Progress>, Option<Result<String, String>>) {
        let mut seen = Vec::new();
        let result = follow(output.as_bytes(), |progress| seen.push(progress)).await;
        (seen, result.map(|result| result.map(|(_, key, _)| key)))
    }

    #[tokio::test]
    async fn follows_the_script_step_by_step() {
        let (seen, result) = told(concat!(
            r#"{"event":"sign_in","url":"https://modal.com/x","code":"AB"}"#,
            "\nnoise\n",
            r#"{"event":"worker"}"#,
            "\n",
            r#"{"event":"key"}"#,
            "\n",
            r#"{"event":"done","url":"https://a.modal.run","key":"wk-1","secret":null}"#,
        ))
        .await;
        let steps: Vec<Step> = seen.iter().map(|progress| progress.step).collect();
        assert_eq!(steps, [Step::SignIn, Step::Worker, Step::Key]);
        assert_eq!(seen[0].sign_in_url.as_deref(), Some("https://modal.com/x"));
        assert_eq!(seen[0].sign_in_code.as_deref(), Some("AB"));
        assert_eq!(seen[1].sign_in_url, None);
        assert_eq!(result, Some(Ok("wk-1".into())));
    }

    #[tokio::test]
    async fn a_failed_or_lost_script_is_not_a_success() {
        let (_, result) = told(r#"{"event":"error","message":"no card"}"#).await;
        assert_eq!(result, Some(Err("no card".into())));
        assert_eq!(told("").await.1, None);
        let (seen, _) = told(r#"{"event":"sign_in","url":"javascript:x","code":null}"#).await;
        assert_eq!(seen[0].sign_in_url, None);
    }

    #[test]
    fn a_cancelled_setup_no_longer_reports() {
        let old = Reporter(Arc::new(Notify::new()));
        let current = Arc::new(Notify::new());
        *lock() = Some(Setup {
            progress: Progress::at(Step::Tools),
            cancel: current.clone(),
        });
        old.report(Progress::at(Step::Key));
        assert_eq!(progress().unwrap().step, Step::Tools);
        Reporter(current).report(Progress::at(Step::Worker));
        assert_eq!(progress().unwrap().step, Step::Worker);
        cancel();
        assert_eq!(progress(), None);
    }

    #[test]
    fn this_pc_has_a_download_and_the_files_fit_together() {
        assert!(uv_download().is_some());
        assert!(SCRIPT.contains("import whylowdps_modal as worker"));
        assert!(REQUIREMENTS.contains("\nmodal==") && REQUIREMENTS.contains("--hash=sha256:"));
    }
}
