//! Where the user's Modal connection comes from: the environment, or a private file in the data
//! folder of the app.

use super::budget;
use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};

const URL: &str = "WHYLOWDPS_MODAL_URL";
const KEY: &str = "WHYLOWDPS_MODAL_KEY";
const SECRET: &str = "WHYLOWDPS_MODAL_SECRET";
const CAP: &str = "WHYLOWDPS_MODAL_MONTHLY_CAP_USD";

const TEMPLATE: &str = "\
# WhyLowDps: your Modal connection. Keep this file private.
# Connect Modal in the settings of WhyLowDps fills it in. To do it by hand, create a proxy token
# on Modal (Settings > Proxy tokens), paste both parts after the = signs, and save this file.

# The address Modal shows after the WhyLowDps worker is deployed.
WHYLOWDPS_MODAL_URL=
# The token ID, which starts with wk-
WHYLOWDPS_MODAL_KEY=
# The token secret, which starts with ws-
WHYLOWDPS_MODAL_SECRET=

# WhyLowDps stops using Modal at this many dollars a month.
WHYLOWDPS_MODAL_MONTHLY_CAP_USD=30
";

#[derive(Clone)]
pub struct Settings {
    pub url: String,
    pub key: String,
    pub secret: String,
    pub monthly_cap_usd: f64,
}

/// What is set so far. Never holds the token itself, so it can go to the browser.
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct Overview {
    pub file_exists: bool,
    /// What the user still has to fill in, or filled in wrong.
    pub problems: Vec<String>,
    pub monthly_cap_usd: f64,
}

type Values = HashMap<String, String>;

/// `WHYLOWDPS_MODAL_FILE` moves the file, which the tests and a second install need.
pub fn file() -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("WHYLOWDPS_MODAL_FILE").filter(|path| !path.is_empty()) {
        return Some(path.into());
    }
    // Tests must never find the developer's own account.
    if cfg!(test) {
        return None;
    }
    let home = std::env::home_dir()?;
    let path = app_folder(&home).join("modal.env");
    move_old(&home.join(".whylowdps-modal.env"), &path);
    Some(path)
}

/// Where the desktop app keeps its data. The other ways to run it on this PC use the same account.
fn app_folder(home: &Path) -> PathBuf {
    let from = |name: &str| std::env::var_os(name).filter(|value| !value.is_empty());
    let data = if cfg!(target_os = "windows") {
        from("APPDATA").map_or_else(|| home.join("AppData/Roaming"), PathBuf::from)
    } else if cfg!(target_os = "macos") {
        home.join("Library/Application Support")
    } else {
        from("XDG_DATA_HOME").map_or_else(|| home.join(".local/share"), PathBuf::from)
    };
    data.join("com.whylowdps")
}

/// The file was in the home folder first. Never replaces a newer one.
fn move_old(old: &Path, new: &Path) {
    if new.exists() || !old.exists() {
        return;
    }
    if let Some(folder) = new.parent() {
        let _ = std::fs::create_dir_all(folder);
    }
    if let Err(error) = std::fs::rename(old, new) {
        eprintln!("Could not move {} to the app: {error}", old.display());
    }
}

fn parse(text: &str) -> Values {
    text.trim_start_matches('\u{feff}')
        .lines()
        .map(str::trim)
        .filter(|line| !line.starts_with('#'))
        .filter_map(|line| line.split_once('='))
        .map(|(key, value)| (key.trim(), value.trim().trim_matches(['"', '\'']).trim()))
        .filter(|(_, value)| !value.is_empty())
        .map(|(key, value)| (key.to_string(), value.to_string()))
        .collect()
}

fn from_environment() -> Values {
    [URL, KEY, SECRET, CAP]
        .into_iter()
        .filter_map(|key| Some((key.to_string(), std::env::var(key).ok()?.trim().to_string())))
        .filter(|(_, value)| !value.is_empty())
        .collect()
}

/// The address and token always come from one place, so a token never goes to an address that
/// was meant for another one.
fn combine(environment: Values, file: Values) -> Values {
    if [URL, KEY, SECRET]
        .iter()
        .any(|key| environment.contains_key(*key))
    {
        return environment;
    }
    let mut values = file;
    values.extend(environment);
    values
}

fn values() -> Values {
    let file = file()
        .and_then(|path| std::fs::read_to_string(path).ok())
        .map(|text| parse(&text))
        .unwrap_or_default();
    combine(from_environment(), file)
}

fn monthly_cap(values: &Values) -> f64 {
    match values.get(CAP) {
        // An unreadable limit must not turn into a higher one.
        Some(cap) => cap
            .trim_start_matches('$')
            .parse()
            .ok()
            .filter(|cap: &f64| cap.is_finite() && *cap >= 0.0)
            .unwrap_or(0.0),
        None => budget::DEFAULT_MONTHLY_CAP_USD,
    }
}

fn read(values: &Values) -> Option<Settings> {
    Some(Settings {
        url: values.get(URL)?.clone(),
        key: values.get(KEY)?.clone(),
        secret: values.get(SECRET)?.clone(),
        monthly_cap_usd: monthly_cap(values),
    })
}

pub fn settings() -> Option<Settings> {
    read(&values())
}

fn problems(values: &Values) -> Vec<String> {
    let mut found = Vec::new();
    for (key, name) in [
        (URL, "address"),
        (KEY, "token ID"),
        (SECRET, "token secret"),
    ] {
        if !values.contains_key(key) {
            found.push(format!("The {name} is missing."));
        }
    }
    // API tokens look alike, but they can do anything in the account and do not work here.
    let starts = |key: &str, prefix: &str| values.get(key).is_some_and(|v| v.starts_with(prefix));
    if starts(KEY, "ak-") || starts(SECRET, "as-") {
        found.push("This is an API token. WhyLowDps needs a proxy token.".into());
    } else if starts(KEY, "ws-") || starts(SECRET, "wk-") {
        found.push("The token ID and the token secret are swapped.".into());
    }
    found
}

pub fn overview() -> Overview {
    let values = values();
    Overview {
        file_exists: file().is_some_and(|path| path.exists()),
        problems: problems(&values),
        monthly_cap_usd: monthly_cap(&values),
    }
}

pub fn save_monthly_cap(path: &Path, cap_usd: f64) -> std::io::Result<()> {
    save(path, &[(CAP, &cap_usd.to_string())])
}

pub fn save_account(path: &Path, url: &str, key: &str, secret: &str) -> std::io::Result<()> {
    save(path, &[(URL, url), (KEY, key), (SECRET, secret)])
}

/// Sets these values. Everything else in the file stays as the user wrote it.
fn save(path: &Path, values: &[(&str, &str)]) -> std::io::Result<()> {
    create(path)?;
    let text = std::fs::read_to_string(path)?;
    let mut lines: Vec<String> = text.lines().map(str::to_string).collect();
    for (key, value) in values {
        let is_key = |line: &String| {
            line.trim_start_matches('\u{feff}')
                .split_once('=')
                .is_some_and(|(name, _)| name.trim() == *key)
        };
        let at = lines.iter().position(is_key).unwrap_or(lines.len());
        lines.retain(|line| !is_key(line));
        lines.insert(at, format!("{key}={value}"));
    }
    // Through a second file, so a full disk cannot cost the user their token.
    let temporary = path.with_extension("env.new");
    std::fs::copy(path, &temporary)?;
    let saved = std::fs::write(&temporary, lines.join("\n") + "\n")
        .and_then(|()| std::fs::rename(&temporary, path));
    if saved.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    saved
}

/// Whether the limit comes from the environment, where the app cannot change it.
pub fn cap_is_fixed() -> bool {
    !from_environment().is_empty()
}

/// Whether the address and the token come from the environment, which wins over the file.
pub fn account_is_fixed() -> bool {
    let environment = from_environment();
    [URL, KEY, SECRET]
        .iter()
        .any(|key| environment.contains_key(*key))
}

/// Creates the file for the user to fill in. Never touches one that is already there.
pub fn create(path: &Path) -> std::io::Result<()> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    match options.open(path) {
        Ok(mut file) => file.write_all(TEMPLATE.as_bytes()),
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => Ok(()),
        Err(error) => Err(error),
    }
}

/// Opens the file in a text editor. Windows has no app for `.env` files, so name one.
pub fn open(path: &Path) -> std::io::Result<()> {
    let mut command = if cfg!(target_os = "windows") {
        std::process::Command::new("notepad.exe")
    } else if cfg!(target_os = "macos") {
        let mut command = std::process::Command::new("open");
        command.arg("-t");
        command
    } else {
        std::process::Command::new("xdg-open")
    };
    command.arg(path).spawn().map(drop)
}

#[cfg(test)]
mod tests {
    use super::*;

    const FILLED: &str = "\u{feff}# note\r\nWHYLOWDPS_MODAL_URL = https://a.modal.run \r\n\
        WHYLOWDPS_MODAL_KEY=\"wk-1\"\r\nWHYLOWDPS_MODAL_SECRET=ws-2\r\n";

    #[test]
    fn a_new_file_asks_for_everything_and_keeps_the_default_cap() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("modal.env");
        create(&path).unwrap();
        let values = parse(&std::fs::read_to_string(&path).unwrap());
        assert_eq!(problems(&values).len(), 3);
        assert!(read(&values).is_none());
        assert_eq!(monthly_cap(&values), budget::DEFAULT_MONTHLY_CAP_USD);
    }

    #[test]
    fn the_old_file_moves_to_the_app_once() {
        let folder = tempfile::tempdir().unwrap();
        let (old, new) = (
            folder.path().join("old.env"),
            folder.path().join("app/modal.env"),
        );
        move_old(&old, &new);
        assert!(!new.exists());
        std::fs::write(&old, FILLED).unwrap();
        move_old(&old, &new);
        assert!(!old.exists());
        assert_eq!(std::fs::read_to_string(&new).unwrap(), FILLED);
        std::fs::write(&old, "other").unwrap();
        move_old(&old, &new);
        assert_eq!(std::fs::read_to_string(&new).unwrap(), FILLED);
    }

    #[test]
    fn creating_never_replaces_a_filled_file() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("modal.env");
        std::fs::write(&path, FILLED).unwrap();
        create(&path).unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), FILLED);
    }

    #[test]
    fn reads_what_windows_editors_save() {
        let settings = read(&parse(FILLED)).unwrap();
        assert_eq!(settings.url, "https://a.modal.run");
        assert_eq!((&*settings.key, &*settings.secret), ("wk-1", "ws-2"));
        assert!(problems(&parse(FILLED)).is_empty());
    }

    #[test]
    fn an_unreadable_cap_allows_nothing() {
        for (cap, expected) in [("$12.5", 12.5), ("lots", 0.0), ("-5", 0.0), ("inf", 0.0)] {
            assert_eq!(monthly_cap(&parse(&format!("{CAP}={cap}"))), expected);
        }
    }

    #[test]
    fn a_token_from_the_file_never_goes_to_an_address_from_the_environment() {
        let environment = parse("WHYLOWDPS_MODAL_URL=https://other.example");
        assert!(read(&combine(environment, parse(FILLED))).is_none());
        let only_cap = combine(parse(&format!("{CAP}=5")), parse(FILLED));
        assert_eq!(read(&only_cap).unwrap().monthly_cap_usd, 5.0);
    }

    #[test]
    fn saving_a_limit_changes_nothing_else() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("modal.env");
        std::fs::write(&path, format!("{CAP}=5\r\n{FILLED}{CAP} = 7\r\n")).unwrap();
        save_monthly_cap(&path, 12.5).unwrap();
        let text = std::fs::read_to_string(&path).unwrap();
        let settings = read(&parse(&text)).unwrap();
        assert_eq!(settings.monthly_cap_usd, 12.5);
        assert_eq!((&*settings.key, &*settings.secret), ("wk-1", "ws-2"));
        assert_eq!(text.matches(CAP).count(), 1);
        assert!(text.contains("# note"));
        assert_eq!(std::fs::read_dir(folder.path()).unwrap().count(), 1);

        // Before the account is connected, too.
        let path = folder.path().join("new.env");
        save_monthly_cap(&path, 0.0).unwrap();
        let values = parse(&std::fs::read_to_string(&path).unwrap());
        assert_eq!((monthly_cap(&values), problems(&values).len()), (0.0, 3));
    }

    #[test]
    fn saving_an_account_keeps_the_limit_and_the_notes() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("modal.env");
        std::fs::write(&path, format!("{FILLED}{CAP}=7\r\n")).unwrap();
        save_account(&path, "https://b.modal.run", "wk-3", "ws-4").unwrap();
        let text = std::fs::read_to_string(&path).unwrap();
        let settings = read(&parse(&text)).unwrap();
        assert_eq!(settings.url, "https://b.modal.run");
        assert_eq!((&*settings.key, &*settings.secret), ("wk-3", "ws-4"));
        assert_eq!(settings.monthly_cap_usd, 7.0);
        assert!(text.contains("# note") && !text.contains("wk-1"));

        let path = folder.path().join("new.env");
        save_account(&path, "https://b.modal.run", "wk-3", "ws-4").unwrap();
        assert!(read(&parse(&std::fs::read_to_string(&path).unwrap())).is_some());
    }

    #[test]
    fn names_the_wrong_kind_of_token() {
        let api = parse("WHYLOWDPS_MODAL_KEY=ak-1\nWHYLOWDPS_MODAL_SECRET=as-1");
        assert!(problems(&api).iter().any(|p| p.contains("proxy token")));
        let swapped = parse("WHYLOWDPS_MODAL_KEY=ws-1\nWHYLOWDPS_MODAL_SECRET=wk-1");
        assert!(problems(&swapped).iter().any(|p| p.contains("swapped")));
    }
}
