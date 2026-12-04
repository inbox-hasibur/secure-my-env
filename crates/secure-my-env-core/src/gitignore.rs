//! Pure `.gitignore` safety-guard helper ensuring plaintext `.env` secrets stay ignored
//! while encrypted `.env.enc` bundles and `.env.example` templates remain trackable.

use std::collections::HashSet;

/// Required `.gitignore` lines enforced by `secure-my-env`.
pub const REQUIRED_RULES: [&str; 4] = [".env", ".env.*", "!.env.enc", "!.env.example"];

const SECTION_HEADER: &str = "# secure-my-env";

/// Result of inspecting and optionally updating `.gitignore` contents.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GitignoreUpdate {
    /// Resulting `.gitignore` text.
    pub content: String,
    /// `true` if any missing rules were appended.
    pub changed: bool,
    /// List of rules that were added (empty when already protected).
    pub added_rules: Vec<String>,
}

/// Ensures `.env`, `.env.*`, `!.env.enc`, and `!.env.example` are present in `.gitignore`.
///
/// Never duplicates already-present trimmed rules and preserves all existing user rules.
#[must_use]
pub fn ensure_gitignore_rules(existing: Option<&str>) -> GitignoreUpdate {
    let original = existing.unwrap_or_default();
    let existing_lines: HashSet<&str> = original.lines().map(str::trim).collect();

    let added_rules: Vec<String> = REQUIRED_RULES
        .iter()
        .filter(|&&rule| !existing_lines.contains(rule))
        .map(|&rule| rule.to_string())
        .collect();

    if added_rules.is_empty() {
        return GitignoreUpdate {
            content: original.to_string(),
            changed: false,
            added_rules,
        };
    }

    let mut out = original.to_string();
    if !out.is_empty() && !out.ends_with('\n') {
        out.push('\n');
    }
    if !out.trim().is_empty() && !out.ends_with("\n\n") && !out.ends_with("\r\n\r\n") {
        out.push('\n');
    }

    if !existing_lines.contains(SECTION_HEADER) {
        out.push_str(SECTION_HEADER);
        out.push('\n');
    }

    for rule in &added_rules {
        out.push_str(rule);
        out.push('\n');
    }

    GitignoreUpdate {
        content: out,
        changed: true,
        added_rules,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_rules_when_gitignore_is_missing_or_empty() {
        let missing = ensure_gitignore_rules(None);
        assert!(missing.changed);
        assert_eq!(
            missing.added_rules,
            vec![".env", ".env.*", "!.env.enc", "!.env.example"]
        );
        assert_eq!(
            missing.content,
            "# secure-my-env\n.env\n.env.*\n!.env.enc\n!.env.example\n"
        );

        let empty = ensure_gitignore_rules(Some(""));
        assert!(empty.changed);
        assert_eq!(empty.content, missing.content);
    }

    #[test]
    fn appends_only_missing_rules_preserving_existing_entries() {
        let existing = "target/\n.env\nnode_modules/";
        let updated = ensure_gitignore_rules(Some(existing));

        assert!(updated.changed);
        assert_eq!(
            updated.added_rules,
            vec![".env.*", "!.env.enc", "!.env.example"]
        );
        assert_eq!(
            updated.content,
            "target/\n.env\nnode_modules/\n\n# secure-my-env\n.env.*\n!.env.enc\n!.env.example\n"
        );
    }

    #[test]
    fn idempotent_when_all_required_rules_already_exist() {
        let existing = "target/\n  .env  \n.env.*\n!.env.enc\n!.env.example\n";
        let updated = ensure_gitignore_rules(Some(existing));

        assert!(!updated.changed);
        assert!(updated.added_rules.is_empty());
        assert_eq!(updated.content, existing);
    }
}
