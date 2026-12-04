//! WebAssembly bindings exposing `secure-my-env-core` to JavaScript and TypeScript.

use secure_my_env_core::{
    EnvDiff, GitignoreUpdate, KeyConflict, MergeResult, MergeStrategy, PASSPHRASE_TIP, VERSION,
    diff_env, ensure_gitignore_rules, merge_env, normalize_pasted_env, pack, pull, push, unpack,
};
use serde::Serialize;
use wasm_bindgen::prelude::*;

#[derive(Debug, Serialize)]
struct KeyConflictDto {
    key: String,
    local_value: String,
    incoming_value: String,
}

impl From<KeyConflict> for KeyConflictDto {
    fn from(value: KeyConflict) -> Self {
        Self {
            key: value.key,
            local_value: value.local_value,
            incoming_value: value.incoming_value,
        }
    }
}

#[derive(Debug, Serialize)]
struct EnvDiffDto {
    added: Vec<String>,
    unchanged: Vec<String>,
    conflicting: Vec<KeyConflictDto>,
}

impl From<EnvDiff> for EnvDiffDto {
    fn from(value: EnvDiff) -> Self {
        Self {
            added: value.added,
            unchanged: value.unchanged,
            conflicting: value
                .conflicting
                .into_iter()
                .map(KeyConflictDto::from)
                .collect(),
        }
    }
}

#[derive(Debug, Serialize)]
struct MergeResultDto {
    content: String,
    applied: bool,
    diff: EnvDiffDto,
}

impl From<MergeResult> for MergeResultDto {
    fn from(value: MergeResult) -> Self {
        Self {
            content: value.content,
            applied: value.applied,
            diff: EnvDiffDto::from(value.diff),
        }
    }
}

#[derive(Debug, Serialize)]
struct GitignoreUpdateDto {
    content: String,
    changed: bool,
    added_rules: Vec<String>,
}

impl From<GitignoreUpdate> for GitignoreUpdateDto {
    fn from(value: GitignoreUpdate) -> Self {
        Self {
            content: value.content,
            changed: value.changed,
            added_rules: value.added_rules,
        }
    }
}

fn parse_strategy(strategy: &str) -> Result<MergeStrategy, String> {
    match strategy.trim().to_ascii_lowercase().as_str() {
        "overwrite" => Ok(MergeStrategy::Overwrite),
        "merge" => Ok(MergeStrategy::MergeAddNewOnly),
        "skip" => Ok(MergeStrategy::Skip),
        other => Err(format!(
            "invalid merge strategy '{other}': expected 'overwrite', 'merge', or 'skip'"
        )),
    }
}

fn diff_env_to_json(local: &str, incoming: &str) -> Result<String, String> {
    let dto = EnvDiffDto::from(diff_env(local, incoming));
    serde_json::to_string(&dto).map_err(|err| format!("failed to serialize diff: {err}"))
}

fn merge_env_to_json(local: &str, incoming: &str, strategy: &str) -> Result<String, String> {
    let parsed_strategy = parse_strategy(strategy)?;
    let dto = MergeResultDto::from(merge_env(local, incoming, parsed_strategy));
    serde_json::to_string(&dto).map_err(|err| format!("failed to serialize merge result: {err}"))
}

fn ensure_gitignore_to_json(existing: Option<&str>) -> Result<String, String> {
    let dto = GitignoreUpdateDto::from(ensure_gitignore_rules(existing));
    serde_json::to_string(&dto)
        .map_err(|err| format!("failed to serialize gitignore update: {err}"))
}

/// Returns the current `secure-my-env` crate version.
#[wasm_bindgen]
pub fn version() -> String {
    VERSION.to_string()
}

/// Returns the user-facing passphrase reminder displayed prior to locking `.env.enc`.
#[wasm_bindgen]
pub fn passphrase_tip() -> String {
    PASSPHRASE_TIP.to_string()
}

/// Normalizes pasted `.env` content (line endings and single-line escaped `\n` sequences).
#[wasm_bindgen]
pub fn normalize_pasted(input: &str) -> String {
    normalize_pasted_env(input)
}

/// Encrypts `.env` plaintext into a `.env.enc` v1 binary buffer.
///
/// # Errors
/// Returns a JavaScript `Error` if `passphrase` is empty or encryption fails.
#[wasm_bindgen]
pub fn push_env(plaintext: &str, passphrase: &str) -> Result<Vec<u8>, JsError> {
    push(plaintext, passphrase).map_err(|err| JsError::new(&err.to_string()))
}

/// Decrypts a `.env.enc` binary buffer into UTF-8 `.env` text.
///
/// # Errors
/// Returns a JavaScript `Error` if the passphrase is wrong, header is invalid, or payload is corrupted.
#[wasm_bindgen]
pub fn pull_env(data: &[u8], passphrase: &str) -> Result<String, JsError> {
    let decrypted = pull(data, passphrase).map_err(|err| JsError::new(&err.to_string()))?;
    Ok(decrypted.to_string())
}

/// Legacy alias for [`push_env`]: encrypts `.env` plaintext into `.env.enc`.
///
/// # Errors
/// Returns a JavaScript `Error` if `passphrase` is empty or encryption fails.
#[wasm_bindgen]
pub fn pack_env(plaintext: &str, passphrase: &str) -> Result<Vec<u8>, JsError> {
    pack(plaintext, passphrase).map_err(|err| JsError::new(&err.to_string()))
}

/// Decrypts a `.env.enc` binary buffer into UTF-8 `.env` text.
///
/// # Errors
/// Returns a JavaScript `Error` if the passphrase is wrong, header is invalid, or payload is corrupted.
#[wasm_bindgen]
pub fn unpack_env(data: &[u8], passphrase: &str) -> Result<String, JsError> {
    let decrypted = unpack(data, passphrase).map_err(|err| JsError::new(&err.to_string()))?;
    Ok(decrypted.to_string())
}

/// Computes key-level differences between `local` and `incoming` `.env` text as JSON:
/// `{ added, unchanged, conflicting }`.
///
/// # Errors
/// Returns a JavaScript `Error` if JSON serialization fails.
#[wasm_bindgen]
pub fn diff_env_json(local: &str, incoming: &str) -> Result<String, JsError> {
    diff_env_to_json(local, incoming).map_err(|err| JsError::new(&err))
}

/// Applies `strategy` (`"overwrite"`, `"merge"`, or `"skip"`) and returns JSON:
/// `{ content, applied, diff }`.
///
/// # Errors
/// Returns a JavaScript `Error` if `strategy` is unknown or JSON serialization fails.
#[wasm_bindgen]
pub fn merge_env_json(local: &str, incoming: &str, strategy: &str) -> Result<String, JsError> {
    merge_env_to_json(local, incoming, strategy).map_err(|err| JsError::new(&err))
}

/// Ensures `.gitignore` contains `.env`, `.env.*`, `!.env.enc`, and `!.env.example` and returns JSON:
/// `{ content, changed, added_rules }`.
///
/// # Errors
/// Returns a JavaScript `Error` if JSON serialization fails.
#[wasm_bindgen]
pub fn ensure_gitignore_json(existing: Option<String>) -> Result<String, JsError> {
    ensure_gitignore_to_json(existing.as_deref()).map_err(|err| JsError::new(&err))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[test]
    fn parses_valid_and_invalid_strategies() {
        assert_eq!(parse_strategy("overwrite"), Ok(MergeStrategy::Overwrite));
        assert_eq!(parse_strategy("MERGE"), Ok(MergeStrategy::MergeAddNewOnly));
        assert_eq!(parse_strategy(" skip "), Ok(MergeStrategy::Skip));
        assert!(parse_strategy("invalid").is_err());
    }

    #[test]
    fn serializes_diff_and_merge_json_shapes() {
        let local = "# local\nPORT=4000\nSAME=1\n";
        let incoming = "PORT=3000\nSAME=1\nNEW_KEY=abc\n";

        let diff_json = diff_env_to_json(local, incoming).expect("diff json");
        let diff_val: Value = serde_json::from_str(&diff_json).expect("valid diff json");
        assert_eq!(diff_val["added"], serde_json::json!(["NEW_KEY"]));
        assert_eq!(diff_val["unchanged"], serde_json::json!(["SAME"]));
        assert_eq!(diff_val["conflicting"][0]["key"], "PORT");
        assert_eq!(diff_val["conflicting"][0]["local_value"], "4000");
        assert_eq!(diff_val["conflicting"][0]["incoming_value"], "3000");

        let merge_json = merge_env_to_json(local, incoming, "merge").expect("merge json");
        let merge_val: Value = serde_json::from_str(&merge_json).expect("valid merge json");
        assert_eq!(merge_val["applied"], true);
        assert_eq!(
            merge_val["content"],
            "# local\nPORT=4000\nSAME=1\nNEW_KEY=abc\n"
        );
        assert_eq!(merge_val["diff"]["added"], serde_json::json!(["NEW_KEY"]));
    }

    #[test]
    fn serializes_gitignore_update_json_shape() {
        let created_json = ensure_gitignore_to_json(None).expect("gitignore json");
        let created_val: Value = serde_json::from_str(&created_json).expect("valid gitignore json");
        assert_eq!(created_val["changed"], true);
        assert_eq!(
            created_val["added_rules"],
            serde_json::json!([".env", ".env.*", "!.env.enc", "!.env.example"])
        );

        let unchanged_json = ensure_gitignore_to_json(Some(
            created_val["content"].as_str().expect("content string"),
        ))
        .expect("idempotent gitignore json");
        let unchanged_val: Value =
            serde_json::from_str(&unchanged_json).expect("valid unchanged json");
        assert_eq!(unchanged_val["changed"], false);
        assert_eq!(unchanged_val["added_rules"], serde_json::json!([]));
    }

    #[test]
    fn pure_version_tip_and_normalize_helpers_work() {
        assert!(!version().is_empty());
        assert!(passphrase_tip().contains("passphrase"));
        assert_eq!(normalize_pasted("A=1\\nB=2"), "A=1\nB=2");
    }
}
