//! Error types returned by `envpack-core`.

use thiserror::Error;

/// Unified error type for `envpack-core` encryption, container decoding, and parsing.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum EnvPackError {
    /// Provided passphrase was empty.
    #[error("passphrase must not be empty")]
    EmptyPassphrase,

    /// Input bytes did not begin with the expected `ENVPACK\0` magic header.
    #[error("invalid .env.enc header: missing ENVPACK magic signature")]
    InvalidHeader,

    /// Container version byte is not supported by this build.
    #[error("unsupported .env.enc format version: {0}")]
    UnsupportedVersion(u8),

    /// Input buffer was shorter than the minimum valid `.env.enc` envelope size.
    #[error("truncated .env.enc payload")]
    TruncatedPayload,

    /// Authenticated decryption failed due to a wrong passphrase or modified data.
    #[error("decryption failed: wrong passphrase or tampered .env.enc file")]
    DecryptionFailed,

    /// Decrypted payload was not valid UTF-8.
    #[error("decrypted payload is not valid UTF-8")]
    InvalidUtf8,

    /// Internal cryptographic primitive configuration or RNG failure.
    #[error("cryptographic error: {0}")]
    CryptoError(String),

    /// `.env` syntax or line parsing failure.
    #[error("parse error: {0}")]
    ParseError(String),
}
