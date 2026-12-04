//! Key-level `.env` diffing and conflict-safe merge strategies.

use std::collections::HashSet;

use crate::parser::parse_env;

/// Strategy chosen when unpacking `.env.enc` into an existing local `.env`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MergeStrategy {
    /// Replace the local `.env` completely with the incoming `.env.enc` payload.
    Overwrite,
    /// Preserve every existing local line and value; append only keys missing locally.
    MergeAddNewOnly,
    /// Leave the local `.env` untouched.
    Skip,
}

/// Represents a key present in both local and incoming `.env` files with differing values.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeyConflict {
    /// Environment variable key name.
    pub key: String,
    /// Current value in the local `.env`.
    pub local_value: String,
    /// Value decrypted from the incoming `.env.enc`.
    pub incoming_value: String,
}

/// Summary of key-level differences between local and incoming `.env` documents.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct EnvDiff {
    /// Keys present in `incoming` that do not exist in `local`.
    pub added: Vec<String>,
    /// Keys present in both with identical values.
    pub unchanged: Vec<String>,
    /// Keys present in both with different values.
    pub conflicting: Vec<KeyConflict>,
}

/// Output produced by [`merge_env`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MergeResult {
    /// Final `.env` text after applying the chosen strategy.
    pub content: String,
    /// Diff calculated between `local` and `incoming`.
    pub diff: EnvDiff,
    /// `true` if `content` reflects an update/write, `false` if skipped or nothing needed adding.
    pub applied: bool,
}

/// Computes key-level differences between `local` and `incoming` `.env` text.
#[must_use]
pub fn diff_env(local: &str, incoming: &str) -> EnvDiff {
    let local_doc = parse_env(local);
    let incoming_doc = parse_env(incoming);
    let mut diff = EnvDiff::default();

    for (key, incoming_value, _) in incoming_doc.effective_entries() {
        match local_doc.get(key) {
            None => diff.added.push(key.to_string()),
            Some(local_value) if local_value == incoming_value => {
                diff.unchanged.push(key.to_string());
            }
            Some(local_value) => diff.conflicting.push(KeyConflict {
                key: key.to_string(),
                local_value: local_value.to_string(),
                incoming_value: incoming_value.to_string(),
            }),
        }
    }

    diff
}

/// Applies `strategy` to merge `incoming` `.env` content with an existing `local` `.env`.
#[must_use]
pub fn merge_env(local: &str, incoming: &str, strategy: MergeStrategy) -> MergeResult {
    let diff = diff_env(local, incoming);

    match strategy {
        MergeStrategy::Overwrite => MergeResult {
            content: incoming.to_string(),
            diff,
            applied: true,
        },
        MergeStrategy::Skip => MergeResult {
            content: local.to_string(),
            diff,
            applied: false,
        },
        MergeStrategy::MergeAddNewOnly => {
            if diff.added.is_empty() {
                return MergeResult {
                    content: local.to_string(),
                    diff,
                    applied: false,
                };
            }

            let incoming_doc = parse_env(incoming);
            let added_set: HashSet<&str> = diff.added.iter().map(String::as_str).collect();
            let mut out = local.to_string();

            if !out.is_empty() && !out.ends_with('\n') {
                out.push('\n');
            }

            for (key, _, raw_line) in incoming_doc.effective_entries() {
                if added_set.contains(key) {
                    out.push_str(raw_line);
                    out.push('\n');
                }
            }

            MergeResult {
                content: out,
                diff,
                applied: true,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn diff_identifies_added_unchanged_and_conflicting_keys() {
        let local = "KEEP=same\nPORT=4000\nLOCAL_ONLY=1\n";
        let incoming = "KEEP=same\nPORT=3000\nNEW_KEY=hello\n";

        let diff = diff_env(local, incoming);
        assert_eq!(diff.added, vec!["NEW_KEY"]);
        assert_eq!(diff.unchanged, vec!["KEEP"]);
        assert_eq!(
            diff.conflicting,
            vec![KeyConflict {
                key: "PORT".to_string(),
                local_value: "4000".to_string(),
                incoming_value: "3000".to_string(),
            }]
        );
    }

    #[test]
    fn merge_add_new_only_preserves_comments_and_local_values() {
        let local = "# My local overrides\nPORT=4000\n# Keep this comment\nSAME=ok\n";
        let incoming = "PORT=3000\nSAME=ok\nNEW_API=secret\nMULTILINE=\"a\nb\"\n";

        let merged = merge_env(local, incoming, MergeStrategy::MergeAddNewOnly);
        assert!(merged.applied);
        assert_eq!(
            merged.content,
            concat!(
                "# My local overrides\n",
                "PORT=4000\n",
                "# Keep this comment\n",
                "SAME=ok\n",
                "NEW_API=secret\n",
                "MULTILINE=\"a\nb\"\n",
            )
        );
    }

    #[test]
    fn merge_overwrite_and_skip_and_identical_files() {
        let local = "A=1\nB=2\n";
        let incoming = "A=9\nC=3\n";

        let overwritten = merge_env(local, incoming, MergeStrategy::Overwrite);
        assert!(overwritten.applied);
        assert_eq!(overwritten.content, incoming);

        let skipped = merge_env(local, incoming, MergeStrategy::Skip);
        assert!(!skipped.applied);
        assert_eq!(skipped.content, local);

        let identical = merge_env(local, local, MergeStrategy::MergeAddNewOnly);
        assert!(!identical.applied);
        assert_eq!(identical.content, local);
        assert!(identical.diff.added.is_empty());
        assert!(identical.diff.conflicting.is_empty());
        assert_eq!(identical.diff.unchanged, vec!["A", "B"]);
    }
}
