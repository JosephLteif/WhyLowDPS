//! Which Raidbots data set the app uses.
//!
//! `RAIDBOTS_CHANNEL` selects live data (the default) or a public test realm.
//! Test data gets its own folder, so trying an upcoming season never replaces
//! the live files.

use std::path::{Path, PathBuf};

const CHANNEL_ENV: &str = "RAIDBOTS_CHANNEL";

fn parse_channel(value: Option<&str>) -> Result<&'static str, String> {
    let value = value.unwrap_or_default().trim().to_ascii_lowercase();
    match value.as_str() {
        "" | "live" => Ok("live"),
        "ptr" => Ok("ptr"),
        "xptr" => Ok("xptr"),
        _ => Err(format!(
            "unknown {CHANNEL_ENV} '{value}'; expected live, ptr or xptr"
        )),
    }
}

/// The configured channel. An invalid value falls back to live data.
pub fn channel() -> &'static str {
    parse_channel(std::env::var(CHANNEL_ENV).ok().as_deref()).unwrap_or_else(|error| {
        eprintln!("{error}; using live data");
        "live"
    })
}

fn base_url_for(channel: &str) -> String {
    format!("https://www.raidbots.com/static/data/{channel}")
}

pub fn base_url() -> String {
    base_url_for(channel())
}

fn data_dir_for(base: &Path, channel: &str) -> PathBuf {
    if channel == "live" {
        base.to_path_buf()
    } else {
        base.join("channels").join(channel)
    }
}

/// Game data folder for a server. Test data stays inside the base folder, so a
/// mounted Docker volume also holds it.
pub fn server_data_dir(base: &Path) -> PathBuf {
    data_dir_for(base, channel())
}

fn desktop_dir_name(channel: &str) -> String {
    if channel == "live" {
        "data".to_string()
    } else {
        format!("data-{channel}")
    }
}

/// Game data folder for the desktop app. Test data sits next to the live
/// folder, because the parent folder also holds app settings.
pub fn desktop_data_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(desktop_dir_name(channel()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn channel_defaults_to_live_and_accepts_test_realms() {
        assert_eq!(parse_channel(None), Ok("live"));
        assert_eq!(parse_channel(Some("  ")), Ok("live"));
        assert_eq!(parse_channel(Some("PTR")), Ok("ptr"));
        assert_eq!(parse_channel(Some(" xptr ")), Ok("xptr"));
    }

    #[test]
    fn unknown_channels_are_rejected_instead_of_reaching_the_url_or_path() {
        for value in ["beta", "../live", "live/../../x"] {
            assert!(parse_channel(Some(value)).is_err(), "{value}");
        }
    }

    #[test]
    fn test_channels_use_a_separate_folder() {
        let base = Path::new("data");
        assert_eq!(data_dir_for(base, "live"), base);
        assert_eq!(
            data_dir_for(base, "xptr"),
            base.join("channels").join("xptr")
        );
        assert_eq!(desktop_dir_name("live"), "data");
        assert_eq!(desktop_dir_name("xptr"), "data-xptr");
        assert_eq!(
            base_url_for("xptr"),
            "https://www.raidbots.com/static/data/xptr"
        );
    }
}
