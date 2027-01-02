use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::RwLock;
use std::time::{Duration, Instant};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;

/// Must match `SIMC_RELEASES` in `backend/modal/whylowdps_modal.py`.
const DEFAULT_MANIFEST_BASE_URL: &str =
    "https://github.com/JosephLteif/whylowdps-simc-runtime/releases/download";
const MANIFEST_FILE: &str = "simc-metadata.json";
const MANIFEST_PLATFORM_RETRY_ATTEMPTS: usize = 3;
const MANIFEST_PLATFORM_RETRY_DELAY: Duration = Duration::from_secs(2);
const PROMOTE_RETRY_TIMEOUT: Duration = Duration::from_secs(10);
const PROMOTE_RETRY_DELAY: Duration = Duration::from_millis(50);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SimcChannel {
    Weekly,
    Nightly,
}

impl SimcChannel {
    pub fn parse(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "nightly" => Self::Nightly,
            _ => Self::Weekly,
        }
    }

    pub fn try_parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "weekly" => Some(Self::Weekly),
            "nightly" => Some(Self::Nightly),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Weekly => "weekly",
            Self::Nightly => "nightly",
        }
    }
}

impl fmt::Display for SimcChannel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[derive(Debug, Clone)]
pub struct SimcRuntimeConfig {
    pub channel: SimcChannel,
    pub manifest_base_url: String,
    pub install_dir: PathBuf,
    pub release_tag: Option<String>,
}

impl SimcRuntimeConfig {
    pub fn new(channel: SimcChannel, install_dir: PathBuf) -> Self {
        let manifest_base_url = std::env::var("SIMC_RUNTIME_MANIFEST_BASE_URL")
            .unwrap_or_else(|_| DEFAULT_MANIFEST_BASE_URL.to_string());

        Self {
            channel,
            manifest_base_url,
            install_dir,
            release_tag: None,
        }
    }

    pub fn with_release_tag(mut self, release_tag: Option<String>) -> Self {
        self.release_tag = release_tag.and_then(|tag| {
            let trimmed = tag.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        });
        self
    }

    pub fn manifest_url(&self) -> String {
        let release_tag = self
            .release_tag
            .as_deref()
            .unwrap_or_else(|| self.channel.as_str());
        format!(
            "{}/{}/manifest.json",
            self.manifest_base_url.trim_end_matches('/'),
            release_tag
        )
    }

    pub fn simc_path(&self) -> PathBuf {
        self.install_dir.join(simc_binary_name())
    }

    fn metadata_path(&self) -> PathBuf {
        self.install_dir.join(MANIFEST_FILE)
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SimcManifest {
    pub channel: String,
    pub version: String,
    pub published_at: String,
    pub assets: Vec<SimcManifestAsset>,
}

impl SimcManifest {
    pub fn asset_for_platform(&self, platform: &str) -> Option<&SimcManifestAsset> {
        self.assets.iter().find(|asset| asset.platform == platform)
    }
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SimcManifestAsset {
    pub platform: String,
    pub url: String,
    pub sha256: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SimcCachedMetadata {
    pub channel: String,
    pub version: String,
    pub sha256: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SimcRuntimeResolution {
    pub simc_path: PathBuf,
    pub channel: String,
    pub version: String,
    pub updated: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SimcRuntimeStatus {
    pub channel: String,
    pub version: Option<String>,
    pub updated: bool,
}

/// Shared runtime state for hosted deployments. The binary path stays stable
/// so existing simulation handlers can keep using their current path while a
/// newly selected channel is downloaded into it.
pub struct SimcRuntimeState {
    config: SimcRuntimeConfig,
    channel: RwLock<SimcChannel>,
    update_lock: Mutex<()>,
}

impl SimcRuntimeState {
    pub fn new(config: SimcRuntimeConfig) -> Self {
        let channel = config.channel;
        Self {
            config,
            channel: RwLock::new(channel),
            update_lock: Mutex::new(()),
        }
    }

    pub fn channel(&self) -> SimcChannel {
        *self.channel.read().expect("SimC channel lock poisoned")
    }

    pub fn simc_path(&self) -> PathBuf {
        self.config.simc_path()
    }

    pub fn status(&self) -> SimcRuntimeStatus {
        let channel = self.channel();
        let version = read_cached_metadata(&self.config.metadata_path())
            .filter(|metadata| metadata.channel.eq_ignore_ascii_case(channel.as_str()))
            .map(|metadata| metadata.version);
        SimcRuntimeStatus {
            channel: channel.to_string(),
            version,
            updated: false,
        }
    }

    pub async fn update(&self, channel: SimcChannel) -> Result<SimcRuntimeStatus, String> {
        let _guard = self.update_lock.lock().await;
        let config = SimcRuntimeConfig {
            channel,
            ..self.config.clone()
        };
        let resolution = resolve_simc_runtime(&config).await?;
        let resolved_channel = SimcChannel::try_parse(&resolution.channel).unwrap_or(channel);
        *self.channel.write().expect("SimC channel lock poisoned") = resolved_channel;
        Ok(SimcRuntimeStatus {
            channel: resolved_channel.to_string(),
            version: Some(resolution.version),
            updated: resolution.updated,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SimcDownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub elapsed_ms: u64,
    pub speed_bytes_per_sec: u64,
    pub eta_seconds: Option<u64>,
}

impl SimcDownloadProgress {
    pub fn new(downloaded_bytes: u64, total_bytes: Option<u64>, elapsed: Duration) -> Self {
        let elapsed_ms = elapsed.as_millis() as u64;
        let speed_bytes_per_sec = downloaded_bytes
            .saturating_mul(1000)
            .checked_div(elapsed_ms)
            .unwrap_or(0);
        let eta_seconds = match (total_bytes, speed_bytes_per_sec) {
            (Some(total), speed) if speed > 0 && downloaded_bytes < total => {
                Some((total - downloaded_bytes).div_ceil(speed))
            }
            _ => None,
        };

        Self {
            downloaded_bytes,
            total_bytes,
            elapsed_ms,
            speed_bytes_per_sec,
            eta_seconds,
        }
    }
}

pub fn needs_update(
    current: Option<&SimcCachedMetadata>,
    channel: &str,
    version: &str,
    asset: &SimcManifestAsset,
) -> bool {
    current
        .map(|metadata| {
            metadata.channel != channel
                || metadata.version != version
                || metadata.sha256 != asset.sha256
        })
        .unwrap_or(true)
}

pub fn simc_binary_name() -> &'static str {
    if cfg!(windows) {
        "simc.exe"
    } else {
        "simc"
    }
}

pub fn validate_simc_binary(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Err(format!("simc binary not found at: {}", path.display()));
    }
    if !path.is_file() {
        return Err(format!(
            "simc binary path is not a file: {}",
            path.display()
        ));
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;

        let mode = fs::metadata(path)
            .map_err(|error| format!("failed to inspect SimC binary {}: {error}", path.display()))?
            .permissions()
            .mode();
        if mode & 0o111 == 0 {
            return Err(format!(
                "simc binary is not executable at: {}",
                path.display()
            ));
        }
    }

    let output = quiet_command(path)
        .arg("display_build=2")
        .output()
        .map_err(|error| format!("failed to start SimC at {}: {error}", path.display()))?;
    if output.status.success() {
        return Ok(());
    }

    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let detail = if !stderr.is_empty() { stderr } else { stdout };
    if detail.is_empty() {
        Err(format!(
            "SimC validation failed at {} with status {}",
            path.display(),
            output.status
        ))
    } else {
        Err(format!(
            "SimC validation failed at {} with status {}: {}",
            path.display(),
            output.status,
            detail
        ))
    }
}

fn quiet_command(path: &Path) -> Command {
    let mut command = Command::new(path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        command.creation_flags(0x08000000 | 0x00004000);
    }
    command
}

/// The commit this SimC was built from, as short as SimC shows it.
pub fn git_revision(path: &Path) -> Option<String> {
    // SimC names its commit only when it gets a character, and then stops because this one has
    // no gear.
    let character = ["warrior=build", "level=80", "spec=arms"];
    let output = quiet_command(path)
        .args(character)
        .args(["iterations=1", "threads=1"])
        .output()
        .ok()?;
    revision_in(&String::from_utf8_lossy(&output.stdout))
}

/// Such as `git build midnight 75d9aed)`.
fn revision_in(text: &str) -> Option<String> {
    let (_, build) = text.split_once("git build ")?;
    let revision: String = build
        .split_whitespace()
        .nth(1)?
        .chars()
        .take_while(char::is_ascii_hexdigit)
        .collect();
    (revision.len() >= 7).then_some(revision)
}

pub fn current_platform() -> &'static str {
    if cfg!(windows) {
        "win64"
    } else if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
        "linux-x64"
    } else if cfg!(all(target_os = "linux", target_arch = "aarch64")) {
        "linux-arm64"
    } else if cfg!(target_os = "linux") {
        "linux-unsupported"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        std::env::consts::OS
    }
}

/// Runs a file operation on the SimC binary until it succeeds. Security and
/// process-monitoring tools can briefly hold a Windows executable open right
/// after it is written or run, and an old SimC may still be finishing, so
/// "file in use" errors are retried until `timeout` elapses.
async fn retry_while_in_use<T>(
    action: &str,
    source: &Path,
    target: &Path,
    timeout: Duration,
    mut operation: impl FnMut() -> io::Result<T>,
) -> Result<T, String> {
    let started_at = Instant::now();
    loop {
        let error = match operation() {
            Ok(value) => return Ok(value),
            Err(error) => error,
        };
        if !is_file_in_use(&error, target) {
            return Err(format!("Failed to {action} SimC binary: {error}"));
        }
        if started_at.elapsed() >= timeout {
            return Err(format!(
                "Failed to {action} SimC binary: {} or {} could not be changed for more than \
                 {:.1}s, most likely because it is still in use. Close anything using the file \
                 (such as a running simulation, another WhyLowDps instance or a security scan) \
                 and try again: {error}",
                source.display(),
                target.display(),
                timeout.as_secs_f32()
            ));
        }
        tokio::time::sleep(PROMOTE_RETRY_DELAY).await;
    }
}

/// Moves the validated binary into place.
async fn promote_simc_binary(
    staged: &Path,
    target: &Path,
    timeout: Duration,
) -> Result<(), String> {
    retry_while_in_use("promote", staged, target, timeout, || {
        replace_file(staged, target)
    })
    .await
}

#[cfg(windows)]
fn replace_file(staged: &Path, target: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::{
        MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
    };

    let staged_w = staged
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect::<Vec<_>>();
    let target_w = target
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect::<Vec<_>>();
    unsafe {
        MoveFileExW(
            PCWSTR(staged_w.as_ptr()),
            PCWSTR(target_w.as_ptr()),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    }
    // The low 16 bits of the HRESULT are the Win32 error code.
    .map_err(|error| io::Error::from_raw_os_error(error.code().0 & 0xFFFF))
}

#[cfg(not(windows))]
fn replace_file(staged: &Path, target: &Path) -> io::Result<()> {
    fs::rename(staged, target)
}

/// Windows reports a held source as a sharing violation, but a held or running
/// destination as "access denied".
#[cfg(windows)]
fn is_file_in_use(error: &io::Error, target: &Path) -> bool {
    use windows::Win32::Foundation::{ERROR_ACCESS_DENIED, ERROR_SHARING_VIOLATION};

    let code = error.raw_os_error().map(|code| code as u32);
    code == Some(ERROR_SHARING_VIOLATION.0)
        || (code == Some(ERROR_ACCESS_DENIED.0) && target.is_file())
}

#[cfg(not(windows))]
fn is_file_in_use(_error: &io::Error, _target: &Path) -> bool {
    false
}

#[cfg(unix)]
fn mark_executable(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;

    let mut permissions = fs::metadata(path)
        .map_err(|error| format!("Failed to inspect SimC binary: {error}"))?
        .permissions();
    permissions.set_mode(0o755);
    fs::set_permissions(path, permissions)
        .map_err(|error| format!("Failed to mark SimC binary executable: {error}"))
}

#[cfg(not(unix))]
fn mark_executable(_path: &Path) -> Result<(), String> {
    Ok(())
}

pub fn read_cached_metadata(path: &Path) -> Option<SimcCachedMetadata> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

/// The release that this SimC was installed from, such as `weekly-202612210927`.
pub fn installed_version(simc: &Path) -> Option<String> {
    read_cached_metadata(&simc.with_file_name(MANIFEST_FILE)).map(|metadata| metadata.version)
}

pub async fn resolve_simc_runtime(
    config: &SimcRuntimeConfig,
) -> Result<SimcRuntimeResolution, String> {
    resolve_simc_runtime_with_progress(config, |_| {}).await
}

pub async fn resolve_simc_runtime_with_progress<F>(
    config: &SimcRuntimeConfig,
    mut on_progress: F,
) -> Result<SimcRuntimeResolution, String>
where
    F: FnMut(SimcDownloadProgress) + Send,
{
    fs::create_dir_all(&config.install_dir)
        .map_err(|e| format!("Failed to create SimC runtime dir: {e}"))?;

    let cached_metadata = read_cached_metadata(&config.metadata_path());
    let cached_path = config.simc_path();

    let manifest_url = config.manifest_url();
    let mut manifest = match fetch_manifest(&manifest_url).await {
        Ok(manifest) => manifest,
        Err(err) if cached_path.exists() => {
            validate_simc_binary(&cached_path).map_err(|validation| {
                format!("{err}; cached SimC validation failed: {validation}")
            })?;
            let metadata = cached_metadata.unwrap_or(SimcCachedMetadata {
                channel: config.channel.as_str().to_string(),
                version: "cached".to_string(),
                sha256: String::new(),
            });
            eprintln!("Failed to update SimC runtime, using cached binary: {err}");
            return Ok(SimcRuntimeResolution {
                simc_path: cached_path,
                channel: metadata.channel,
                version: metadata.version,
                updated: false,
            });
        }
        Err(err) => return Err(err),
    };

    let platform = current_platform();
    if manifest.asset_for_platform(platform).is_none() {
        for attempt in 0..MANIFEST_PLATFORM_RETRY_ATTEMPTS {
            tokio::time::sleep(MANIFEST_PLATFORM_RETRY_DELAY).await;
            if let Ok(candidate) = fetch_manifest(&manifest_url).await {
                let has_platform_asset = candidate.asset_for_platform(platform).is_some();
                manifest = candidate;
                if has_platform_asset {
                    break;
                }
            }
            eprintln!(
                "SimC manifest has no {platform} asset yet; retrying ({}/{})",
                attempt + 1,
                MANIFEST_PLATFORM_RETRY_ATTEMPTS
            );
        }
    }
    let asset = manifest.asset_for_platform(platform).ok_or_else(|| {
        let available_platforms = manifest
            .assets
            .iter()
            .map(|asset| asset.platform.as_str())
            .collect::<Vec<_>>()
            .join(", ");
        format!(
            "SimC runtime manifest has no asset for platform {platform} (available: {available_platforms})"
        )
    })?;

    if cached_path.exists()
        && !needs_update(
            cached_metadata.as_ref(),
            &manifest.channel,
            &manifest.version,
            asset,
        )
    {
        validate_simc_binary(&cached_path)?;
        return Ok(SimcRuntimeResolution {
            simc_path: cached_path,
            channel: manifest.channel,
            version: manifest.version,
            updated: false,
        });
    }

    let download_path = config.install_dir.join("simc-download.zip");
    download_asset(asset, &download_path, &mut on_progress).await?;
    verify_sha256(&download_path, &asset.sha256)?;

    let extract_dir = config.install_dir.join("next");
    if extract_dir.exists() {
        fs::remove_dir_all(&extract_dir)
            .map_err(|e| format!("Failed to clear SimC staging dir: {e}"))?;
    }
    fs::create_dir_all(&extract_dir)
        .map_err(|e| format!("Failed to create SimC staging dir: {e}"))?;
    extract_simc_binary(&download_path, &extract_dir)?;

    let staged_simc = find_file_named(&extract_dir, simc_binary_name()).ok_or_else(|| {
        format!(
            "Downloaded SimC archive did not contain {}",
            simc_binary_name()
        )
    })?;

    let next_simc = config
        .install_dir
        .join(format!("{}.next", simc_binary_name()));
    retry_while_in_use(
        "stage",
        &staged_simc,
        &next_simc,
        PROMOTE_RETRY_TIMEOUT,
        || fs::copy(&staged_simc, &next_simc),
    )
    .await?;
    mark_executable(&next_simc)?;
    validate_simc_binary(&next_simc)
        .map_err(|error| format!("Downloaded SimC binary failed validation: {error}"))?;

    promote_simc_binary(&next_simc, &cached_path, PROMOTE_RETRY_TIMEOUT).await?;

    let metadata = SimcCachedMetadata {
        channel: manifest.channel.clone(),
        version: manifest.version.clone(),
        sha256: asset.sha256.clone(),
    };
    let metadata_json = serde_json::to_string_pretty(&metadata)
        .map_err(|e| format!("Failed to serialize SimC metadata: {e}"))?;
    fs::write(config.metadata_path(), metadata_json)
        .map_err(|e| format!("Failed to write SimC metadata: {e}"))?;

    let _ = fs::remove_file(download_path);
    let _ = fs::remove_dir_all(extract_dir);

    Ok(SimcRuntimeResolution {
        simc_path: cached_path,
        channel: manifest.channel,
        version: manifest.version,
        updated: true,
    })
}

async fn fetch_manifest(url: &str) -> Result<SimcManifest, String> {
    reqwest::get(url)
        .await
        .map_err(|e| format!("Failed to request SimC manifest: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Failed to download SimC manifest: {e}"))?
        .json::<SimcManifest>()
        .await
        .map_err(|e| format!("Failed to parse SimC manifest: {e}"))
}

async fn download_asset<F>(
    asset: &SimcManifestAsset,
    path: &Path,
    on_progress: &mut F,
) -> Result<(), String>
where
    F: FnMut(SimcDownloadProgress) + Send,
{
    let mut response = reqwest::get(&asset.url)
        .await
        .map_err(|e| format!("Failed to request SimC asset: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Failed to download SimC asset: {e}"))?;
    let total_bytes = response.content_length();
    let started_at = Instant::now();
    let mut downloaded_bytes = 0_u64;
    let mut file = tokio::fs::File::create(path)
        .await
        .map_err(|e| format!("Failed to write SimC asset: {e}"))?;

    on_progress(SimcDownloadProgress::new(
        0,
        total_bytes,
        started_at.elapsed(),
    ));
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|e| format!("Failed to read SimC asset: {e}"))?
    {
        downloaded_bytes += chunk.len() as u64;
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Failed to write SimC asset: {e}"))?;
        on_progress(SimcDownloadProgress::new(
            downloaded_bytes,
            total_bytes,
            started_at.elapsed(),
        ));
    }

    file.flush()
        .await
        .map_err(|e| format!("Failed to finalize SimC asset: {e}"))
}

fn verify_sha256(path: &Path, expected: &str) -> Result<(), String> {
    let bytes = fs::read(path).map_err(|e| format!("Failed to read SimC archive: {e}"))?;
    let actual = hex::encode(Sha256::digest(&bytes));
    if actual.eq_ignore_ascii_case(expected.trim()) {
        Ok(())
    } else {
        Err(format!(
            "SimC archive checksum mismatch: expected {}, got {}",
            expected, actual
        ))
    }
}

fn extract_simc_binary(zip_path: &Path, target_dir: &Path) -> Result<(), String> {
    let file = fs::File::open(zip_path).map_err(|e| format!("Failed to open SimC archive: {e}"))?;
    let mut archive =
        zip::ZipArchive::new(file).map_err(|e| format!("Failed to read SimC archive: {e}"))?;

    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|e| format!("Failed to read SimC archive entry: {e}"))?;
        if !file.is_file() {
            continue;
        }

        let Some(name) = file.enclosed_name().map(|name| name.to_path_buf()) else {
            continue;
        };
        let output = target_dir.join(name);
        if let Some(parent) = output.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create SimC extract dir: {e}"))?;
        }
        let mut out =
            fs::File::create(&output).map_err(|e| format!("Failed to extract SimC file: {e}"))?;
        io::copy(&mut file, &mut out).map_err(|e| format!("Failed to write SimC file: {e}"))?;
    }

    Ok(())
}

fn find_file_named(root: &Path, name: &str) -> Option<PathBuf> {
    let entries = fs::read_dir(root).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() && path.file_name().is_some_and(|file_name| file_name == name) {
            return Some(path);
        }
        if path.is_dir() {
            if let Some(found) = find_file_named(&path, name) {
                return Some(found);
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::Write;
    use std::path::PathBuf;
    use std::time::Duration;

    #[test]
    fn reads_the_commit_of_a_build() {
        let line = "SimulationCraft 1210-01 for World of Warcraft 12.1.7.71586 Live \
                    (hotfix 2026-12-18/71586, git build midnight 75d9aed)";
        assert_eq!(revision_in(line).as_deref(), Some("75d9aed"));
        assert_eq!(revision_in("SimulationCraft 1210-01"), None);
    }

    #[test]
    fn channel_parsing_accepts_supported_values_and_defaults_to_weekly() {
        assert_eq!(SimcChannel::parse("nightly"), SimcChannel::Nightly);
        assert_eq!(SimcChannel::parse(" WEEKLY "), SimcChannel::Weekly);
        assert_eq!(SimcChannel::parse("stable"), SimcChannel::Weekly);
        assert_eq!(SimcChannel::parse(""), SimcChannel::Weekly);
        assert_eq!(
            SimcChannel::try_parse(" NIGHTLY "),
            Some(SimcChannel::Nightly)
        );
        assert_eq!(SimcChannel::try_parse("stable"), None);
        assert_eq!(SimcChannel::Nightly.to_string(), "nightly");
        assert_eq!(SimcChannel::Weekly.to_string(), "weekly");
    }

    #[test]
    fn runtime_state_reports_selected_channel_and_matching_cached_version() {
        let dir = tempfile::tempdir().expect("tempdir");
        let config = SimcRuntimeConfig::new(SimcChannel::Nightly, dir.path().to_path_buf());
        fs::write(
            dir.path().join(MANIFEST_FILE),
            r#"{"channel":"nightly","version":"nightly-202608210100","sha256":"abc"}"#,
        )
        .expect("cached metadata");

        let state = SimcRuntimeState::new(config);
        assert_eq!(state.status().channel, "nightly");
        assert_eq!(
            state.status().version.as_deref(),
            Some("nightly-202608210100")
        );
    }

    #[test]
    fn runtime_config_new_and_release_tag_helpers_trim_and_build_paths() {
        let original = std::env::var("SIMC_RUNTIME_MANIFEST_BASE_URL").ok();
        std::env::set_var(
            "SIMC_RUNTIME_MANIFEST_BASE_URL",
            "https://runtime.example/releases/download/",
        );

        let config = SimcRuntimeConfig::new(SimcChannel::Weekly, PathBuf::from("runtime"))
            .with_release_tag(Some("  pinned-release  ".to_string()));

        assert_eq!(
            config.manifest_base_url,
            "https://runtime.example/releases/download/"
        );
        assert_eq!(config.release_tag.as_deref(), Some("pinned-release"));
        assert_eq!(
            config.simc_path(),
            PathBuf::from("runtime").join(simc_binary_name())
        );
        assert_eq!(
            config.metadata_path(),
            PathBuf::from("runtime").join("simc-metadata.json")
        );

        let config = config.with_release_tag(Some("   ".to_string()));
        assert_eq!(config.release_tag, None);

        match original {
            Some(value) => std::env::set_var("SIMC_RUNTIME_MANIFEST_BASE_URL", value),
            None => std::env::remove_var("SIMC_RUNTIME_MANIFEST_BASE_URL"),
        }
    }

    #[tokio::test]
    async fn staged_simc_binary_replaces_existing_target_without_a_missing_path_window() {
        let dir = tempfile::tempdir().expect("tempdir");
        let staged = dir.path().join("simc.next");
        let target = dir.path().join(simc_binary_name());
        fs::write(&staged, b"new binary").expect("staged binary");
        fs::write(&target, b"old binary").expect("old binary");

        promote_simc_binary(&staged, &target, PROMOTE_RETRY_TIMEOUT)
            .await
            .expect("promote binary");

        assert_eq!(fs::read(&target).expect("target binary"), b"new binary");
        assert!(!staged.exists());
    }

    #[cfg(windows)]
    fn open_without_delete_sharing(path: &Path) -> fs::File {
        use std::os::windows::fs::OpenOptionsExt;
        use windows::Win32::Storage::FileSystem::FILE_SHARE_READ;

        fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ.0)
            .open(path)
            .expect("hold staged binary open")
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn promotion_waits_for_a_briefly_held_staged_binary() {
        let dir = tempfile::tempdir().expect("tempdir");
        let staged = dir.path().join("simc.next");
        let target = dir.path().join(simc_binary_name());
        fs::write(&staged, b"new binary").expect("staged binary");

        let holder = open_without_delete_sharing(&staged);
        let release = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(500));
            drop(holder);
        });

        promote_simc_binary(&staged, &target, PROMOTE_RETRY_TIMEOUT)
            .await
            .expect("promote once released");

        release.join().expect("release thread");
        assert_eq!(fs::read(&target).expect("target binary"), b"new binary");
        assert!(!staged.exists());
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn promotion_reports_a_clear_error_when_the_staged_binary_stays_held() {
        let dir = tempfile::tempdir().expect("tempdir");
        let staged = dir.path().join("simc.next");
        let target = dir.path().join(simc_binary_name());
        fs::write(&staged, b"new binary").expect("staged binary");
        fs::write(&target, b"old binary").expect("old binary");
        let _holder = open_without_delete_sharing(&staged);

        let error = promote_simc_binary(&staged, &target, Duration::from_millis(200))
            .await
            .expect_err("a held binary cannot be promoted");

        assert!(error.contains("still in use"), "{error}");
        assert!(error.contains(&staged.display().to_string()), "{error}");
        assert!(error.contains("os error 32"), "{error}");
        assert_eq!(fs::read(&target).expect("target binary"), b"old binary");
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn promotion_waits_for_a_briefly_held_target_binary() {
        let dir = tempfile::tempdir().expect("tempdir");
        let staged = dir.path().join("simc.next");
        let target = dir.path().join(simc_binary_name());
        fs::write(&staged, b"new binary").expect("staged binary");
        fs::write(&target, b"old binary").expect("old binary");

        let holder = open_without_delete_sharing(&target);
        let release = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(500));
            drop(holder);
        });

        promote_simc_binary(&staged, &target, PROMOTE_RETRY_TIMEOUT)
            .await
            .expect("promote once the old binary is released");

        release.join().expect("release thread");
        assert_eq!(fs::read(&target).expect("target binary"), b"new binary");
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn promotion_does_not_retry_when_access_is_denied_for_another_reason() {
        let dir = tempfile::tempdir().expect("tempdir");
        let staged = dir.path().join("simc.next");
        let target = dir.path().join(simc_binary_name());
        fs::write(&staged, b"new binary").expect("staged binary");
        fs::create_dir(&target).expect("folder in the way");

        let error = promote_simc_binary(&staged, &target, PROMOTE_RETRY_TIMEOUT)
            .await
            .expect_err("a folder cannot be replaced");

        assert!(!error.contains("still in use"), "{error}");
    }

    #[cfg(unix)]
    #[test]
    fn mark_executable_sets_owner_execute_permission() {
        use std::os::unix::fs::PermissionsExt;

        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("simc");
        fs::write(&path, b"simc").expect("write binary");
        let mut permissions = fs::metadata(&path).expect("metadata").permissions();
        permissions.set_mode(0o644);
        fs::set_permissions(&path, permissions).expect("set initial permissions");

        mark_executable(&path).expect("mark executable");

        assert_ne!(
            fs::metadata(path)
                .expect("executable metadata")
                .permissions()
                .mode()
                & 0o100,
            0
        );
    }

    #[test]
    fn read_cached_metadata_returns_none_for_missing_or_invalid_files() {
        let dir = tempfile::tempdir().expect("temp dir");
        let missing = dir.path().join("missing.json");
        assert!(read_cached_metadata(&missing).is_none());

        let invalid = dir.path().join("invalid.json");
        fs::write(&invalid, "{not json").expect("invalid metadata");
        assert!(read_cached_metadata(&invalid).is_none());

        let valid = dir.path().join("valid.json");
        fs::write(
            &valid,
            r#"{"channel":"weekly","version":"2026.06.30","sha256":"abc"}"#,
        )
        .expect("valid metadata");

        let cached = read_cached_metadata(&valid).expect("cached metadata");
        assert_eq!(cached.channel, "weekly");
        assert_eq!(cached.version, "2026.06.30");
        assert_eq!(cached.sha256, "abc");
    }

    #[test]
    fn current_platform_and_binary_name_are_non_empty() {
        assert!(!current_platform().is_empty());
        assert!(!simc_binary_name().is_empty());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn linux_platform_matches_compiled_architecture() {
        let expected = if cfg!(target_arch = "x86_64") {
            "linux-x64"
        } else if cfg!(target_arch = "aarch64") {
            "linux-arm64"
        } else {
            "linux-unsupported"
        };

        assert_eq!(current_platform(), expected);
    }

    #[test]
    fn validate_simc_binary_reports_missing_path() {
        let dir = tempfile::tempdir().expect("tempdir");
        let missing = dir.path().join(simc_binary_name());

        let error = validate_simc_binary(&missing).expect_err("missing binary should fail");

        assert_eq!(
            error,
            format!("simc binary not found at: {}", missing.display())
        );
    }

    #[cfg(unix)]
    #[test]
    fn validate_simc_binary_surfaces_process_errors() {
        use std::os::unix::fs::PermissionsExt;

        let dir = tempfile::tempdir().expect("tempdir");
        let script = dir.path().join("simc");
        fs::write(
            &script,
            b"#!/bin/sh\nprintf 'loader failure\\n' >&2\nexit 127\n",
        )
        .expect("write fake SimC");
        fs::set_permissions(&script, fs::Permissions::from_mode(0o755))
            .expect("make fake SimC executable");

        let error = validate_simc_binary(&script).expect_err("failed binary should fail");

        assert!(error.contains("loader failure"));
    }

    #[test]
    fn manifest_url_uses_stable_channel_release_asset() {
        let config = SimcRuntimeConfig {
            channel: SimcChannel::Nightly,
            manifest_base_url: "https://github.com/acme/whylowdps-simc-runtime/releases/download"
                .to_string(),
            install_dir: PathBuf::from("runtime"),
            release_tag: None,
        };

        assert_eq!(
            config.manifest_url(),
            "https://github.com/acme/whylowdps-simc-runtime/releases/download/nightly/manifest.json"
        );
    }

    #[test]
    fn manifest_url_uses_pinned_release_tag_when_selected() {
        let config = SimcRuntimeConfig {
            channel: SimcChannel::Nightly,
            manifest_base_url: "https://github.com/acme/whylowdps-simc-runtime/releases/download"
                .to_string(),
            install_dir: PathBuf::from("runtime"),
            release_tag: Some("weekly-202606240100".to_string()),
        };

        assert_eq!(
            config.manifest_url(),
            "https://github.com/acme/whylowdps-simc-runtime/releases/download/weekly-202606240100/manifest.json"
        );
    }

    #[test]
    fn manifest_requires_matching_platform_asset() {
        let manifest = SimcManifest {
            channel: "weekly".to_string(),
            version: "20260622".to_string(),
            published_at: "2026-06-22T00:00:00Z".to_string(),
            assets: vec![
                SimcManifestAsset {
                    platform: "win64".to_string(),
                    url: "https://example.invalid/simc-win64.zip".to_string(),
                    sha256: "a".repeat(64),
                },
                SimcManifestAsset {
                    platform: "linux-arm64".to_string(),
                    url: "https://example.invalid/simc-linux-arm64.zip".to_string(),
                    sha256: "b".repeat(64),
                },
            ],
        };

        assert!(manifest.asset_for_platform("win64").is_some());
        assert!(manifest.asset_for_platform("linux-x64").is_none());
        assert!(manifest.asset_for_platform("linux-arm64").is_some());
    }

    #[test]
    fn cached_metadata_detects_changed_channel_version_or_checksum() {
        let current = SimcCachedMetadata {
            channel: "weekly".to_string(),
            version: "old".to_string(),
            sha256: "old-hash".to_string(),
        };
        let asset = SimcManifestAsset {
            platform: "win64".to_string(),
            url: "https://example.invalid/simc-win64.zip".to_string(),
            sha256: "new-hash".to_string(),
        };

        assert!(needs_update(Some(&current), "weekly", "old", &asset));
        assert!(needs_update(Some(&current), "nightly", "old", &asset));
        assert!(needs_update(Some(&current), "weekly", "new", &asset));

        let current = SimcCachedMetadata {
            sha256: "new-hash".to_string(),
            ..current
        };
        assert!(!needs_update(Some(&current), "weekly", "old", &asset));
        assert!(needs_update(None, "weekly", "old", &asset));
    }

    #[test]
    fn simc_download_progress_calculates_elapsed_speed_and_eta() {
        let progress = SimcDownloadProgress::new(4_096, Some(8_192), Duration::from_secs(2));

        assert_eq!(progress.downloaded_bytes, 4_096);
        assert_eq!(progress.total_bytes, Some(8_192));
        assert_eq!(progress.elapsed_ms, 2_000);
        assert_eq!(progress.speed_bytes_per_sec, 2_048);
        assert_eq!(progress.eta_seconds, Some(2));
    }

    #[test]
    fn verify_sha256_accepts_matching_digest_and_rejects_mismatch() {
        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("simc.zip");
        fs::write(&path, b"runtime-bytes").expect("runtime bytes");

        let expected = hex::encode(Sha256::digest(b"runtime-bytes")).to_uppercase();
        assert!(verify_sha256(&path, &expected).is_ok());

        let err = verify_sha256(&path, "deadbeef").expect_err("checksum mismatch");
        assert!(err.contains("checksum mismatch"));
    }

    #[test]
    fn extract_simc_binary_and_find_file_named_handle_nested_archives() {
        let dir = tempfile::tempdir().expect("temp dir");
        let zip_path = dir.path().join("simc.zip");
        let extract_dir = dir.path().join("extract");

        let file = fs::File::create(&zip_path).expect("zip file");
        let mut archive = zip::ZipWriter::new(file);
        let options: zip::write::FileOptions<'_, '_, ()> = zip::write::FileOptions::default();
        archive
            .add_directory("nested/", options)
            .expect("nested dir entry");
        archive
            .start_file(format!("nested/{}", simc_binary_name()), options)
            .expect("binary entry");
        archive.write_all(b"simc-binary").expect("binary bytes");
        archive.finish().expect("finish archive");

        extract_simc_binary(&zip_path, &extract_dir).expect("extract archive");

        let extracted = find_file_named(&extract_dir, simc_binary_name()).expect("find binary");
        assert_eq!(
            fs::read(&extracted).expect("read extracted"),
            b"simc-binary"
        );
        assert!(extracted.ends_with(Path::new("nested").join(simc_binary_name())));
    }
}
