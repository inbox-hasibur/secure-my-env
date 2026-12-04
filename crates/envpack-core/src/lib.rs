//! Core library for `envpack`: Argon2id + AES-256-GCM cryptography,
//! `.env` parsing, diff/merge engine, and `.gitignore` safety guard.

pub mod crypto;
pub mod error;
pub mod format;

pub use crypto::{decrypt, encrypt};
pub use error::EnvPackError;
pub use zeroize::Zeroizing;

/// Current crate version of `envpack-core`.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
