//! Core library for `secure-my-env`: Argon2id + AES-256-GCM cryptography,
//! `.env` parsing, diff/merge engine, and `.gitignore` safety guard.

pub mod crypto;
pub mod error;
pub mod format;
pub mod gitignore;
pub mod merge;
pub mod parser;

pub use crypto::{decrypt, encrypt};
pub use error::SecureMyEnvError;
pub use gitignore::{GitignoreUpdate, REQUIRED_RULES, ensure_gitignore_rules};
pub use merge::{EnvDiff, KeyConflict, MergeResult, MergeStrategy, diff_env, merge_env};
pub use parser::{EnvDocument, EnvLine, normalize_pasted_env, parse_env};
pub use zeroize::Zeroizing;

/// Current crate version of `secure-my-env-core`.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// User-facing reminder displayed prior to passphrase creation during `push`.
pub const PASSPHRASE_TIP: &str = "Tip: Use a strong passphrase you can reliably remember (or save it in a password manager). secure-my-env encrypts 100% locally — lost passphrases cannot be recovered.";

/// High-level push facade encrypting `.env` (or single-line pasted input) into `.env.enc`.
///
/// # Errors
/// Propagates [`SecureMyEnvError`] from [`encrypt`].
pub fn push(raw_env: &str, passphrase: &str) -> Result<Vec<u8>, SecureMyEnvError> {
    pack(raw_env, passphrase)
}

/// High-level pull facade decrypting a `.env.enc` byte buffer into a zeroizing UTF-8 string.
///
/// # Errors
/// Propagates [`SecureMyEnvError`] from [`decrypt`].
pub fn pull(encrypted: &[u8], passphrase: &str) -> Result<Zeroizing<String>, SecureMyEnvError> {
    unpack(encrypted, passphrase)
}

/// High-level pack facade normalizing single-line pasted `.env` input (when no raw newlines exist)
/// before encrypting into a `.env.enc` v1 byte buffer.
///
/// # Errors
/// Propagates [`SecureMyEnvError`] from [`encrypt`].
pub fn pack(raw_env: &str, passphrase: &str) -> Result<Vec<u8>, SecureMyEnvError> {
    if !raw_env.contains('\n') && !raw_env.contains('\r') && raw_env.contains("\\n") {
        let normalized = Zeroizing::new(normalize_pasted_env(raw_env));
        encrypt(&normalized, passphrase)
    } else {
        encrypt(raw_env, passphrase)
    }
}

/// High-level unpack facade decrypting a `.env.enc` byte buffer into a zeroizing UTF-8 string.
///
/// # Errors
/// Propagates [`SecureMyEnvError`] from [`decrypt`].
pub fn unpack(encrypted: &[u8], passphrase: &str) -> Result<Zeroizing<String>, SecureMyEnvError> {
    decrypt(encrypted, passphrase)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_round_trip_pack_unpack_merge_and_gitignore() {
        let team_env = "# Shared config\nPORT=3000\nAPI_URL=\"https://api.example.com\"\nNEW_FEATURE_FLAG=true\n";
        let local_env = "# Developer overrides\nPORT=4500\nAPI_URL=\"http://localhost:8000\"\n";
        let passphrase = "team-shared-passphrase";

        let packed = pack(team_env, passphrase).expect("pack should succeed");
        let unpacked = unpack(&packed, passphrase).expect("unpack should succeed");
        assert_eq!(&*unpacked, team_env);

        let merged = merge_env(local_env, &unpacked, MergeStrategy::MergeAddNewOnly);
        assert!(merged.applied);
        assert_eq!(merged.diff.added, vec!["NEW_FEATURE_FLAG"]);
        assert_eq!(merged.diff.conflicting.len(), 2);
        assert_eq!(
            merged.content,
            concat!(
                "# Developer overrides\n",
                "PORT=4500\n",
                "API_URL=\"http://localhost:8000\"\n",
                "NEW_FEATURE_FLAG=true\n",
            )
        );

        let gitignore = ensure_gitignore_rules(Some("target/\n"));
        assert!(gitignore.changed);
        assert!(gitignore.content.contains("!.env.enc"));
    }

    #[test]
    fn pack_normalizes_single_line_pasted_input_end_to_end() {
        let pasted = "PORT=3000\\nJWT_SECRET=\"alpha\\nbeta\"";
        let packed = pack(pasted, "paste-pass").expect("pasted pack should succeed");
        let unpacked = unpack(&packed, "paste-pass").expect("unpack should succeed");

        let parsed = parse_env(&unpacked);
        assert_eq!(parsed.get("PORT"), Some("3000"));
        assert_eq!(parsed.get("JWT_SECRET"), Some("alpha\nbeta"));
    }
}
