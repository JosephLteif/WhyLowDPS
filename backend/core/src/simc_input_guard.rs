//! Keeps text given to SimC from reading or writing files of its choosing.
//!
//! SimC splits each line on whitespace outside quotes and handles every part on its own, so
//! `optimal_raid=0 html=x.html` writes a file. A part without `=` is loaded as another options
//! file. The checks here follow the same rules (`option_db_t::parse_line` and `parse_token`).

/// Options that make SimC read or write a file, or change where it connects.
const BLOCKED: &[&str] = &[
    "html",
    "http_clear_cache",
    "input",
    "local_json",
    "output",
    "proxy",
    "reforge_plot_output_file",
    "spell_query_xml_output_file",
    "xml",
];

/// `json`, `json2` and any later version.
fn is_json_report(name: &str) -> bool {
    name.strip_prefix("json")
        .is_some_and(|version| version.chars().all(|c| c.is_ascii_digit()))
}

/// Split like SimC does: on whitespace outside quotes, with the quotes removed.
fn tokens(line: &str) -> Vec<String> {
    let mut out = vec![String::new()];
    let mut quoted = false;
    for c in line.chars() {
        match c {
            '"' => quoted = !quoted,
            ' ' | '\t' | '\r' | '\n' if !quoted => out.push(String::new()),
            // SimC skips a byte order mark at the start of the input.
            '\u{feff}' => {}
            _ => out.last_mut().expect("never empty").push(c),
        }
    }
    out.retain(|token| !token.is_empty());
    out
}

fn is_comment(line: &str) -> bool {
    line.trim_start_matches(['\u{feff}', ' ', '\t', '\r'])
        .starts_with('#')
}

/// The name of the blocked option in `token`, if it has one.
fn blocked_in_token(token: &str) -> Option<String> {
    let (name, value) = token.split_once('=')?;
    if name.starts_with("profileset.") {
        // A profileset wraps another option: `profileset.a+=html=x`. Parts after a space are checked
        // too, in case SimC ever splits them.
        return tokens(value).iter().find_map(|t| blocked_in_token(t));
    }
    if name.starts_with("$(") && name.ends_with(')') {
        return None; // Defines a variable.
    }
    let name = name.trim_end_matches('+').to_ascii_lowercase();
    // A name built from a variable could turn into any option.
    let blocked = name.contains("$(")
        || BLOCKED.contains(&name.as_str())
        || is_json_report(&name)
        // `save`, `save_gear`, `save_profiles` and so on.
        || name.starts_with("save");
    blocked.then_some(name)
}

/// The first part of `token` that SimC would load as a file.
fn file_in_token(token: &str) -> Option<String> {
    match token.split_once('=') {
        None => Some(token.to_string()),
        Some((name, value)) if name.starts_with("profileset.") => {
            // SimC keeps the value in one piece, also when it has spaces in quotes.
            let value = value.trim();
            (!value.is_empty()).then(|| file_in_token(value)).flatten()
        }
        Some(_) => None,
    }
}

/// Whether a line names an option that reads or writes a file. Lines `check` refuses for another
/// reason are not included, so they can be reported instead of dropped.
pub fn has_file_option(line: &str) -> bool {
    let names_file_option =
        |token: &String| blocked_in_token(token).is_some_and(|name| !name.contains("$("));
    !is_comment(line) && tokens(line).iter().any(names_file_option)
}

/// Check a complete SimC input. The error is written for the user.
pub fn check(input: &str) -> Result<(), String> {
    for line in input.lines().filter(|line| !is_comment(line)) {
        for token in tokens(line) {
            if let Some(name) = blocked_in_token(&token) {
                return Err(format!(
                    "The SimC text uses \"{name}\", which is not allowed because it can read or write files. Remove it and try again."
                ));
            }
            if let Some(word) = file_in_token(&token) {
                let word: String = word.chars().take(60).collect();
                return Err(format!(
                    "SimC cannot read \"{word}\" in the SimC text. Each option must look like name=value, and notes must start with #."
                ));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_every_way_to_name_a_file_option() {
        for line in [
            "html=x.html",
            "  JSON2 = x",
            "optimal_raid=0 html=x.html",
            "optimal_raid=0\tsave=x",
            "ht\"m\"l=x",
            "\u{feff}output=x",
            "html+=x",
            "save_gear=x",
            "input=other.simc",
            "local_json=x",
            "$(a)tml=x",
            "h$(a)=x",
            "profileset.\"A b\"+=html=x",
            "profileset.a+=\"talents=x html=y\"",
        ] {
            assert!(check(line).is_err(), "{line}");
        }
    }

    #[test]
    fn blocks_loading_another_file() {
        for line in [
            "other.simc",
            "a=1 other.simc",
            "-",
            "$(x)",
            "profileset.a+=$(x)",
        ] {
            assert!(check(line).is_err(), "{line}");
        }
    }

    #[test]
    fn allows_normal_input() {
        let input = "# html=note and words\r\n  # indented\n\nwarrior=\"Two Words\"\nspec=fury\n\
            $(target)=main\nactions+=/execute,if=buff.x.up&(a=1|b>2),target=$(target)\n\
            profileset.\"Combo 2\"+=off_hand=,\nprofileset.\"Combo 2\"+=talents=ABC=\n\
            main_hand=,id=1,bonus_id=2/3\noverride.bloodlust=1 optimal_raid=0\n\
            raid_events+=/adds,count=3,name=\"save me\"\n\
            profileset.\"Combo 3\"+=raid_events=\"/adds,name=Big Add\"\n";
        assert_eq!(check(input), Ok(()));
        assert_eq!(check("\u{feff}# SimC Addon 12.1"), Ok(()));
    }

    #[test]
    fn finds_blocked_options_but_leaves_other_mistakes_to_the_full_check() {
        assert!(has_file_option("a=1 html=x"));
        assert!(!has_file_option("# html=x"));
        assert!(!has_file_option("a typo"));
        assert!(!has_file_option("actions.$(list)+=/wait"));
        assert!(check("actions.$(list)+=/wait").is_err());
    }
}
