//! Argon2id key derivation and AES-256-GCM authenticated encryption for `.env.enc`.

use aes_gcm::{
    Aes256Gcm, Nonce,
    aead::{Aead, KeyInit, Payload},
};
use argon2::{Algorithm, Argon2, Params, Version};
use rand::{TryRng, rngs::SysRng};
use zeroize::Zeroizing;

use crate::{
    error::SecureMyEnvError,
    format::{
        NONCE_LEN, SALT_LEN, build_header_aad, decode_envelope, encode_envelope,
    },
};

/// Argon2id memory cost in KiB (64 MiB).
const ARGON2_M_COST_KIB: u32 = 65_536;

/// Argon2id iteration count.
const ARGON2_T_COST: u32 = 3;

/// Argon2id parallelism (single lane for identical native and WASM execution).
const ARGON2_P_COST: u32 = 1;

/// AES-256 key size in bytes.
const KEY_LEN: usize = 32;

/// Derives a 256-bit symmetric key from a passphrase and 16-byte salt using Argon2id v0x13.
fn derive_key(
    passphrase: &[u8],
    salt: &[u8; SALT_LEN],
) -> Result<Zeroizing<[u8; KEY_LEN]>, SecureMyEnvError> {
    let params = Params::new(
        ARGON2_M_COST_KIB,
        ARGON2_T_COST,
        ARGON2_P_COST,
        Some(KEY_LEN),
    )
    .map_err(|err| SecureMyEnvError::CryptoError(err.to_string()))?;

    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = Zeroizing::new([0u8; KEY_LEN]);
    argon2
        .hash_password_into(passphrase, salt, &mut *key)
        .map_err(|err| SecureMyEnvError::CryptoError(err.to_string()))?;
    Ok(key)
}

/// Encrypts UTF-8 `.env` plaintext into a versioned `.env.enc` v1 byte envelope.
///
/// Generates a fresh 16-byte salt and 12-byte nonce from the OS CSPRNG on every call
/// and binds the 37-byte header prefix as AES-256-GCM Additional Authenticated Data (AAD).
///
/// # Errors
/// - [`SecureMyEnvError::EmptyPassphrase`] if `passphrase` is empty.
/// - [`SecureMyEnvError::CryptoError`] if the OS RNG, KDF, or cipher initialization fails.
pub fn encrypt(plaintext: &str, passphrase: &str) -> Result<Vec<u8>, SecureMyEnvError> {
    if passphrase.is_empty() {
        return Err(SecureMyEnvError::EmptyPassphrase);
    }

    let passphrase_bytes = Zeroizing::new(passphrase.as_bytes().to_vec());

    let mut salt = [0u8; SALT_LEN];
    let mut nonce = [0u8; NONCE_LEN];
    let mut rng = SysRng;
    rng.try_fill_bytes(&mut salt)
        .map_err(|err| SecureMyEnvError::CryptoError(err.to_string()))?;
    rng.try_fill_bytes(&mut nonce)
        .map_err(|err| SecureMyEnvError::CryptoError(err.to_string()))?;

    let key = derive_key(&passphrase_bytes, &salt)?;
    let cipher = Aes256Gcm::new_from_slice(&*key)
        .map_err(|err| SecureMyEnvError::CryptoError(err.to_string()))?;

    let header_aad = build_header_aad(&salt, &nonce);
    let gcm_nonce = Nonce::from(nonce);
    let ciphertext_and_tag = cipher
        .encrypt(
            &gcm_nonce,
            Payload {
                msg: plaintext.as_bytes(),
                aad: &header_aad,
            },
        )
        .map_err(|err| SecureMyEnvError::CryptoError(err.to_string()))?;

    Ok(encode_envelope(&salt, &nonce, &ciphertext_and_tag))
}

/// Validates and decrypts a `.env.enc` byte envelope back into a zeroizing UTF-8 string.
///
/// # Errors
/// - [`SecureMyEnvError::EmptyPassphrase`] if `passphrase` is empty.
/// - [`SecureMyEnvError::TruncatedPayload`], [`SecureMyEnvError::InvalidHeader`], or
///   [`SecureMyEnvError::UnsupportedVersion`] if the container envelope is malformed.
/// - [`SecureMyEnvError::DecryptionFailed`] if the passphrase is wrong or header/ciphertext was tampered with.
/// - [`SecureMyEnvError::InvalidUtf8`] if the decrypted payload is not valid UTF-8.
pub fn decrypt(data: &[u8], passphrase: &str) -> Result<Zeroizing<String>, SecureMyEnvError> {
    if passphrase.is_empty() {
        return Err(SecureMyEnvError::EmptyPassphrase);
    }

    let envelope = decode_envelope(data)?;
    let passphrase_bytes = Zeroizing::new(passphrase.as_bytes().to_vec());

    let key = derive_key(&passphrase_bytes, envelope.salt)?;
    let cipher = Aes256Gcm::new_from_slice(&*key)
        .map_err(|err| SecureMyEnvError::CryptoError(err.to_string()))?;

    let gcm_nonce = Nonce::from(*envelope.nonce);
    let mut plaintext_bytes = Zeroizing::new(
        cipher
            .decrypt(
                &gcm_nonce,
                Payload {
                    msg: envelope.ciphertext_and_tag,
                    aad: envelope.header_aad,
                },
            )
            .map_err(|_| SecureMyEnvError::DecryptionFailed)?,
    );

    if core::str::from_utf8(&plaintext_bytes).is_err() {
        return Err(SecureMyEnvError::InvalidUtf8);
    }

    let owned = core::mem::take(&mut *plaintext_bytes);
    let plaintext = String::from_utf8(owned).map_err(|_| SecureMyEnvError::InvalidUtf8)?;
    Ok(Zeroizing::new(plaintext))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::format::{HEADER_LEN, MAGIC, MIN_FILE_LEN};

    #[test]
    fn encrypt_decrypt_round_trip_multiline_and_unicode() {
        let env_text = "# App config\nPORT=8080\nGREETING=\"হ্যালো secure-my-env 🔐\"\nMULTILINE=\"line1\\nline2\"\n";
        let passphrase = "correct-horse-battery-staple";

        let packed = encrypt(env_text, passphrase).expect("encryption should succeed");
        assert!(packed.len() >= MIN_FILE_LEN);
        assert_eq!(&packed[..8], MAGIC);

        let unpacked = decrypt(&packed, passphrase).expect("decryption should succeed");
        assert_eq!(&*unpacked, env_text);
    }

    #[test]
    fn encrypt_decrypt_round_trip_empty_plaintext() {
        let passphrase = "strong-passphrase";
        let packed = encrypt("", passphrase).expect("empty plaintext encryption should succeed");
        assert_eq!(packed.len(), MIN_FILE_LEN);

        let unpacked = decrypt(&packed, passphrase).expect("empty plaintext decryption should succeed");
        assert_eq!(&*unpacked, "");
    }

    #[test]
    fn identical_inputs_produce_distinct_ciphertexts() {
        let env_text = "SECRET_KEY=super_secret_value\n";
        let passphrase = "same-passphrase";

        let first = encrypt(env_text, passphrase).expect("first pack should succeed");
        let second = encrypt(env_text, passphrase).expect("second pack should succeed");

        assert_ne!(first, second);
        assert_eq!(&*decrypt(&first, passphrase).unwrap(), env_text);
        assert_eq!(&*decrypt(&second, passphrase).unwrap(), env_text);
    }

    #[test]
    fn wrong_passphrase_returns_decryption_failed() {
        let packed = encrypt("API_TOKEN=abc123", "right-pass").expect("pack should succeed");
        let err = decrypt(&packed, "wrong-pass").expect_err("wrong passphrase must fail");
        assert_eq!(err, SecureMyEnvError::DecryptionFailed);
    }

    #[test]
    fn tampered_header_aad_or_ciphertext_returns_decryption_failed() {
        let packed = encrypt("DB_URL=postgres://localhost/app", "my-pass").expect("pack should succeed");

        // Flip 1 bit inside the 37-byte header AAD (salt byte at offset 12)
        let mut tampered_aad = packed.clone();
        tampered_aad[12] ^= 0x01;
        assert_eq!(
            decrypt(&tampered_aad, "my-pass"),
            Err(SecureMyEnvError::DecryptionFailed)
        );

        // Flip 1 bit inside the nonce byte in the 37-byte header AAD (offset 28)
        let mut tampered_nonce = packed.clone();
        tampered_nonce[28] ^= 0x80;
        assert_eq!(
            decrypt(&tampered_nonce, "my-pass"),
            Err(SecureMyEnvError::DecryptionFailed)
        );

        // Flip 1 bit inside the ciphertext/tag payload
        let mut tampered_ciphertext = packed;
        tampered_ciphertext[HEADER_LEN] ^= 0x01;
        assert_eq!(
            decrypt(&tampered_ciphertext, "my-pass"),
            Err(SecureMyEnvError::DecryptionFailed)
        );
    }

    #[test]
    fn malformed_envelope_and_empty_passphrase_errors() {
        assert_eq!(encrypt("A=1", ""), Err(SecureMyEnvError::EmptyPassphrase));
        assert_eq!(
            decrypt(&[0u8; MIN_FILE_LEN], ""),
            Err(SecureMyEnvError::EmptyPassphrase)
        );

        let mut bad_magic = encrypt("A=1", "pass").unwrap();
        bad_magic[3] ^= 0xff;
        assert_eq!(decrypt(&bad_magic, "pass"), Err(SecureMyEnvError::InvalidHeader));

        let mut bad_version = encrypt("A=1", "pass").unwrap();
        bad_version[8] = 0x02;
        assert_eq!(
            decrypt(&bad_version, "pass"),
            Err(SecureMyEnvError::UnsupportedVersion(2))
        );

        let short = encrypt("A=1", "pass").unwrap();
        assert_eq!(
            decrypt(&short[..MIN_FILE_LEN - 1], "pass"),
            Err(SecureMyEnvError::TruncatedPayload)
        );
    }

    #[test]
    fn rejects_invalid_utf8_plaintext() {
        let salt = [0x42u8; SALT_LEN];
        let nonce = [0x24u8; NONCE_LEN];
        let passphrase = "utf8-test-passphrase";

        let key = derive_key(passphrase.as_bytes(), &salt).unwrap();
        let cipher = Aes256Gcm::new_from_slice(&*key).unwrap();
        let header_aad = build_header_aad(&salt, &nonce);
        let ciphertext_and_tag = cipher
            .encrypt(
                &Nonce::from(nonce),
                Payload {
                    msg: &[0xff, 0xfe, 0x80],
                    aad: &header_aad,
                },
            )
            .unwrap();

        let packed = encode_envelope(&salt, &nonce, &ciphertext_and_tag);
        assert_eq!(decrypt(&packed, passphrase), Err(SecureMyEnvError::InvalidUtf8));
    }
}
