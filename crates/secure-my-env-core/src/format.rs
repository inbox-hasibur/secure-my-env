//! Versioned `.env.enc` binary container codec.
//!
//! Layout for format v1:
//! - `[0..8]`   Magic signature (`b"SMYENV1\0"`)
//! - `[8..9]`   Format version (`0x01`)
//! - `[9..25]`  Argon2id 16-byte random salt
//! - `[25..37]` AES-256-GCM 12-byte random nonce
//! - `[37..]`   AES-256-GCM ciphertext + 16-byte authentication tag

use crate::error::SecureMyEnvError;

/// Fixed 8-byte ASCII magic signature identifying a `secure-my-env` container.
pub const MAGIC: &[u8; 8] = b"SMYENV1\0";

/// Binary envelope format version 1.
pub const VERSION_V1: u8 = 0x01;

/// Length of the Argon2id salt in bytes.
pub const SALT_LEN: usize = 16;

/// Length of the AES-256-GCM nonce in bytes.
pub const NONCE_LEN: usize = 12;

/// Total length of the authenticated header prefix (`MAGIC || version || salt || nonce`).
pub const HEADER_LEN: usize = 37;

/// Length of the AES-256-GCM authentication tag in bytes.
pub const TAG_LEN: usize = 16;

/// Minimum valid `.env.enc` size in bytes (37-byte header + 16-byte tag for empty plaintext).
pub const MIN_FILE_LEN: usize = HEADER_LEN + TAG_LEN;

const VERSION_OFFSET: usize = MAGIC.len();
const SALT_OFFSET: usize = VERSION_OFFSET + 1;
const NONCE_OFFSET: usize = SALT_OFFSET + SALT_LEN;
const PAYLOAD_OFFSET: usize = HEADER_LEN;

/// Borrowed view over a validated `.env.enc` v1 envelope.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DecodedEnvelope<'a> {
    /// Envelope format version byte.
    pub version: u8,
    /// 16-byte Argon2id salt.
    pub salt: &'a [u8; SALT_LEN],
    /// 12-byte AES-256-GCM nonce.
    pub nonce: &'a [u8; NONCE_LEN],
    /// 37-byte header prefix bound as Additional Authenticated Data (AAD).
    pub header_aad: &'a [u8; HEADER_LEN],
    /// Ciphertext bytes followed by the 16-byte GCM authentication tag.
    pub ciphertext_and_tag: &'a [u8],
}

/// Builds the 37-byte v1 header prefix used both on disk and as AES-GCM AAD.
#[must_use]
pub fn build_header_aad(salt: &[u8; SALT_LEN], nonce: &[u8; NONCE_LEN]) -> [u8; HEADER_LEN] {
    let mut header = [0u8; HEADER_LEN];
    header[..MAGIC.len()].copy_from_slice(MAGIC);
    header[VERSION_OFFSET] = VERSION_V1;
    header[SALT_OFFSET..NONCE_OFFSET].copy_from_slice(salt);
    header[NONCE_OFFSET..HEADER_LEN].copy_from_slice(nonce);
    header
}

/// Encodes salt, nonce, and ciphertext+tag into a complete `.env.enc` v1 byte buffer.
#[must_use]
pub fn encode_envelope(
    salt: &[u8; SALT_LEN],
    nonce: &[u8; NONCE_LEN],
    ciphertext_and_tag: &[u8],
) -> Vec<u8> {
    let header = build_header_aad(salt, nonce);
    let mut out = Vec::with_capacity(HEADER_LEN + ciphertext_and_tag.len());
    out.extend_from_slice(&header);
    out.extend_from_slice(ciphertext_and_tag);
    out
}

/// Validates and borrows fields from a raw `.env.enc` byte buffer.
///
/// # Errors
/// - [`SecureMyEnvError::TruncatedPayload`] if `bytes.len() < MIN_FILE_LEN`.
/// - [`SecureMyEnvError::InvalidHeader`] if the leading 8 bytes do not match [`MAGIC`].
/// - [`SecureMyEnvError::UnsupportedVersion`] if the version byte is not [`VERSION_V1`].
pub fn decode_envelope(bytes: &[u8]) -> Result<DecodedEnvelope<'_>, SecureMyEnvError> {
    if bytes.len() < MIN_FILE_LEN {
        return Err(SecureMyEnvError::TruncatedPayload);
    }

    if &bytes[..MAGIC.len()] != MAGIC {
        return Err(SecureMyEnvError::InvalidHeader);
    }

    let version = bytes[VERSION_OFFSET];
    if version != VERSION_V1 {
        return Err(SecureMyEnvError::UnsupportedVersion(version));
    }

    let header_aad: &[u8; HEADER_LEN] = bytes[..HEADER_LEN]
        .try_into()
        .map_err(|_| SecureMyEnvError::TruncatedPayload)?;
    let salt: &[u8; SALT_LEN] = bytes[SALT_OFFSET..NONCE_OFFSET]
        .try_into()
        .map_err(|_| SecureMyEnvError::TruncatedPayload)?;
    let nonce: &[u8; NONCE_LEN] = bytes[NONCE_OFFSET..PAYLOAD_OFFSET]
        .try_into()
        .map_err(|_| SecureMyEnvError::TruncatedPayload)?;
    let ciphertext_and_tag = &bytes[PAYLOAD_OFFSET..];

    Ok(DecodedEnvelope {
        version,
        salt,
        nonce,
        header_aad,
        ciphertext_and_tag,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encode_and_decode_round_trip() {
        let salt = [0x11u8; SALT_LEN];
        let nonce = [0x22u8; NONCE_LEN];
        let payload = [0x33u8; TAG_LEN + 8];

        let encoded = encode_envelope(&salt, &nonce, &payload);
        assert_eq!(encoded.len(), HEADER_LEN + payload.len());
        assert_eq!(&encoded[..8], MAGIC);
        assert_eq!(encoded[8], VERSION_V1);

        let decoded = decode_envelope(&encoded).expect("valid envelope should decode");
        assert_eq!(decoded.version, VERSION_V1);
        assert_eq!(decoded.salt, &salt);
        assert_eq!(decoded.nonce, &nonce);
        assert_eq!(decoded.header_aad, &build_header_aad(&salt, &nonce));
        assert_eq!(decoded.ciphertext_and_tag, &payload);
    }

    #[test]
    fn rejects_bad_magic_bytes() {
        let mut bytes = encode_envelope(&[1u8; SALT_LEN], &[2u8; NONCE_LEN], &[3u8; TAG_LEN]);
        bytes[0] = b'X';
        assert_eq!(decode_envelope(&bytes), Err(SecureMyEnvError::InvalidHeader));
    }

    #[test]
    fn rejects_unsupported_version() {
        let mut bytes = encode_envelope(&[1u8; SALT_LEN], &[2u8; NONCE_LEN], &[3u8; TAG_LEN]);
        bytes[8] = 0x02;
        assert_eq!(
            decode_envelope(&bytes),
            Err(SecureMyEnvError::UnsupportedVersion(2))
        );
    }

    #[test]
    fn rejects_truncated_payload() {
        let bytes = encode_envelope(&[1u8; SALT_LEN], &[2u8; NONCE_LEN], &[3u8; TAG_LEN]);
        assert_eq!(
            decode_envelope(&bytes[..MIN_FILE_LEN - 1]),
            Err(SecureMyEnvError::TruncatedPayload)
        );
        assert_eq!(decode_envelope(b"short"), Err(SecureMyEnvError::TruncatedPayload));
        assert_eq!(decode_envelope(&[]), Err(SecureMyEnvError::TruncatedPayload));
    }
}
