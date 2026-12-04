//! Command handlers for the `secure-my-env` CLI (`pack` and `unpack`).

use std::{
    fs,
    io::{self, BufRead, ErrorKind},
    path::{Path, PathBuf},
};

use clap::{Args, ValueEnum};
use dialoguer::{Confirm, Select};
use secure_my_env_core::{
    MergeStrategy, PASSPHRASE_TIP, Zeroizing, diff_env, ensure_gitignore_rules, merge_env,
    normalize_pasted_env, pack, parse_env, unpack,
};

/// Arguments for `secure-my-env pack`.
#[derive(Debug, Args)]
pub struct PackArgs {
    /// Optional inline `.env` content to encrypt directly instead of reading a file.
    #[arg(value_name = "PASTE")]
    pub paste: Option<String>,

    /// Path to the plaintext `.env` input file.
    #[arg(short, long, default_value = ".env", value_name = "PATH")]
    pub input: PathBuf,

    /// Path to write the encrypted `.env.enc` output file.
    #[arg(short, long, default_value = ".env.enc", value_name = "PATH")]
    pub output: PathBuf,

    /// Supply the encryption passphrase directly (useful for automation/CI).
    #[arg(long, value_name = "PASS", conflicts_with = "password_env")]
    pub password: Option<String>,

    /// Read the encryption passphrase from the named environment variable.
    #[arg(long, value_name = "ENV_VAR")]
    pub password_env: Option<String>,

    /// Skip checking or updating `.gitignore` in the output directory.
    #[arg(long)]
    pub no_gitignore: bool,
}

/// Strategy flag for `secure-my-env unpack`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, ValueEnum)]
pub enum CliStrategy {
    /// Replace local `.env` completely with decrypted content.
    Overwrite,
    /// Preserve local keys/comments and append only missing keys.
    Merge,
    /// Leave existing local `.env` unchanged.
    Skip,
}

impl From<CliStrategy> for MergeStrategy {
    fn from(value: CliStrategy) -> Self {
        match value {
            CliStrategy::Overwrite => Self::Overwrite,
            CliStrategy::Merge => Self::MergeAddNewOnly,
            CliStrategy::Skip => Self::Skip,
        }
    }
}

/// Arguments for `secure-my-env unpack`.
#[derive(Debug, Args)]
pub struct UnpackArgs {
    /// Path to the encrypted `.env.enc` input file.
    #[arg(short, long, default_value = ".env.enc", value_name = "PATH")]
    pub input: PathBuf,

    /// Path to write or merge the decrypted `.env` file.
    #[arg(short, long, default_value = ".env", value_name = "PATH")]
    pub output: PathBuf,

    /// Non-interactive conflict strategy when local `.env` already exists.
    #[arg(short, long, value_enum)]
    pub strategy: Option<CliStrategy>,

    /// Supply the decryption passphrase directly (useful for automation/CI).
    #[arg(long, value_name = "PASS", conflicts_with = "password_env")]
    pub password: Option<String>,

    /// Read the decryption passphrase from the named environment variable.
    #[arg(long, value_name = "ENV_VAR")]
    pub password_env: Option<String>,

    /// Skip checking or updating `.gitignore` in the output directory.
    #[arg(long)]
    pub no_gitignore: bool,
}

/// Executes `secure-my-env pack`.
///
/// # Errors
/// Returns a user-facing error message if input resolution, passphrase input,
/// encryption, or file writes fail.
pub fn run_pack(args: PackArgs) -> Result<(), String> {
    let content = resolve_pack_input(&args)?;
    let key_count = parse_env(&content).keys().len();
    let passphrase = resolve_passphrase(
        args.password.as_deref(),
        args.password_env.as_deref(),
        true,
    )?;

    let encrypted = pack(&content, &passphrase).map_err(|err| err.to_string())?;
    write_bytes_ensuring_parent(&args.output, &encrypted)?;

    let gitignore_status = if args.no_gitignore {
        "skipped (--no-gitignore)".to_string()
    } else {
        apply_gitignore_guard(&args.output)?
    };

    println!(
        "Packed {key_count} key(s) -> {} (.gitignore: {gitignore_status})",
        args.output.display()
    );
    Ok(())
}

/// Executes `secure-my-env unpack`.
///
/// # Errors
/// Returns a user-facing error message if the encrypted file is missing,
/// decryption fails, or file writes fail.
pub fn run_unpack(args: UnpackArgs) -> Result<(), String> {
    let encrypted = match fs::read(&args.input) {
        Ok(bytes) => bytes,
        Err(err) if err.kind() == ErrorKind::NotFound => {
            return Err(format!(
                "encrypted file '{}' not found (run `secure-my-env pack` first)",
                args.input.display()
            ));
        }
        Err(err) => {
            return Err(format!(
                "failed to read '{}': {err}",
                args.input.display()
            ));
        }
    };

    let passphrase = resolve_passphrase(
        args.password.as_deref(),
        args.password_env.as_deref(),
        false,
    )?;
    let incoming = unpack(&encrypted, &passphrase).map_err(|err| err.to_string())?;

    let summary_action = if args.output.exists() {
        let local_raw = fs::read_to_string(&args.output)
            .map_err(|err| format!("failed to read '{}': {err}", args.output.display()))?;
        let local = Zeroizing::new(local_raw);

        let diff = diff_env(&local, &incoming);
        println!(
            "Existing {} detected: +{} new, ~{} conflicting, ={} unchanged",
            args.output.display(),
            diff.added.len(),
            diff.conflicting.len(),
            diff.unchanged.len()
        );

        let strategy = match args.strategy {
            Some(cli_strategy) => MergeStrategy::from(cli_strategy),
            None => prompt_merge_strategy()?,
        };

        let merged = merge_env(&local, &incoming, strategy);
        if merged.applied {
            write_bytes_ensuring_parent(&args.output, merged.content.as_bytes())?;
        }

        match strategy {
            MergeStrategy::MergeAddNewOnly if merged.applied => {
                format!("merged (+{} new key(s))", merged.diff.added.len())
            }
            MergeStrategy::MergeAddNewOnly => "up to date (no new keys to add)".to_string(),
            MergeStrategy::Overwrite => "overwritten".to_string(),
            MergeStrategy::Skip => "skipped (local .env unchanged)".to_string(),
        }
    } else {
        let key_count = parse_env(&incoming).keys().len();
        write_bytes_ensuring_parent(&args.output, incoming.as_bytes())?;
        format!("created ({key_count} key(s))")
    };

    let gitignore_status = if args.no_gitignore {
        "skipped (--no-gitignore)".to_string()
    } else {
        apply_gitignore_guard(&args.output)?
    };

    println!(
        "Unpacked {} -> {} [{summary_action}] (.gitignore: {gitignore_status})",
        args.input.display(),
        args.output.display()
    );
    Ok(())
}

fn resolve_pack_input(args: &PackArgs) -> Result<Zeroizing<String>, String> {
    if let Some(pasted) = &args.paste {
        let normalized = Zeroizing::new(normalize_pasted_env(pasted));
        if normalized.is_empty() {
            return Err("pasted .env content is empty".to_string());
        }
        return Ok(normalized);
    }

    if args.input.exists() {
        let raw = fs::read_to_string(&args.input)
            .map_err(|err| format!("failed to read '{}': {err}", args.input.display()))?;
        return Ok(Zeroizing::new(raw));
    }

    let wants_paste = Confirm::new()
        .with_prompt(format!(
            "No '{}' found. Paste .env content interactively now?",
            args.input.display()
        ))
        .default(true)
        .interact()
        .map_err(|err| format!("interactive prompt failed: {err}"))?;

    if !wants_paste {
        return Err(format!(
            "aborted: '{}' does not exist and no pasted input was provided",
            args.input.display()
        ));
    }

    println!("Paste your .env content below. Type END on its own line (or EOF) when finished:");
    let stdin = io::stdin();
    let mut buffer = Zeroizing::new(String::new());

    for line_result in stdin.lock().lines() {
        let line = line_result.map_err(|err| format!("failed reading stdin: {err}"))?;
        if line.trim() == "END" {
            break;
        }
        if !buffer.is_empty() {
            buffer.push('\n');
        }
        buffer.push_str(&line);
    }

    let normalized = Zeroizing::new(normalize_pasted_env(&buffer));
    if normalized.is_empty() {
        return Err("no .env content was pasted".to_string());
    }
    Ok(normalized)
}

fn resolve_passphrase(
    password_flag: Option<&str>,
    password_env: Option<&str>,
    confirm: bool,
) -> Result<Zeroizing<String>, String> {
    if let Some(password) = password_flag {
        if password.is_empty() {
            return Err("passphrase must not be empty".to_string());
        }
        return Ok(Zeroizing::new(password.to_string()));
    }

    if let Some(var_name) = password_env {
        let value = std::env::var(var_name)
            .map_err(|_| format!("environment variable '{var_name}' is not set"))?;
        if value.is_empty() {
            return Err(format!("environment variable '{var_name}' is empty"));
        }
        return Ok(Zeroizing::new(value));
    }

    if confirm {
        println!("{PASSPHRASE_TIP}");
        let first = Zeroizing::new(
            rpassword::prompt_password("Passphrase: ")
                .map_err(|err| format!("failed to read passphrase: {err}"))?,
        );
        if first.is_empty() {
            return Err("passphrase must not be empty".to_string());
        }
        let second = Zeroizing::new(
            rpassword::prompt_password("Confirm passphrase: ")
                .map_err(|err| format!("failed to read passphrase confirmation: {err}"))?,
        );
        if *first != *second {
            return Err("passphrases do not match".to_string());
        }
        Ok(first)
    } else {
        let pass = Zeroizing::new(
            rpassword::prompt_password("Passphrase: ")
                .map_err(|err| format!("failed to read passphrase: {err}"))?,
        );
        if pass.is_empty() {
            return Err("passphrase must not be empty".to_string());
        }
        Ok(pass)
    }
}

fn prompt_merge_strategy() -> Result<MergeStrategy, String> {
    let choices = [
        "Merge (Add New Keys Only — keep local values)",
        "Overwrite (Replace local .env completely)",
        "Skip (Leave local .env unchanged)",
    ];

    let selection = Select::new()
        .with_prompt("Choose how to handle existing local .env")
        .items(choices)
        .default(0)
        .interact()
        .map_err(|err| format!("selection prompt failed: {err}"))?;

    Ok(match selection {
        0 => MergeStrategy::MergeAddNewOnly,
        1 => MergeStrategy::Overwrite,
        _ => MergeStrategy::Skip,
    })
}

fn apply_gitignore_guard(target_file: &Path) -> Result<String, String> {
    let gitignore_path = match target_file.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent.join(".gitignore"),
        _ => PathBuf::from(".gitignore"),
    };

    let existing = match fs::read_to_string(&gitignore_path) {
        Ok(content) => Some(content),
        Err(err) if err.kind() == ErrorKind::NotFound => None,
        Err(err) => {
            return Err(format!(
                "failed to read '{}': {err}",
                gitignore_path.display()
            ));
        }
    };

    let update = ensure_gitignore_rules(existing.as_deref());
    if update.changed {
        write_bytes_ensuring_parent(&gitignore_path, update.content.as_bytes())?;
        Ok(format!(
            "updated {} (added: {})",
            gitignore_path.display(),
            update.added_rules.join(", ")
        ))
    } else {
        Ok(format!("{} already protected", gitignore_path.display()))
    }
}

fn write_bytes_ensuring_parent(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent)
            .map_err(|err| format!("failed to create directory '{}': {err}", parent.display()))?;
    }
    fs::write(path, bytes).map_err(|err| format!("failed to write '{}': {err}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    struct TempDir {
        path: PathBuf,
    }

    impl TempDir {
        fn new(label: &str) -> Self {
            let nanos = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .expect("system clock after epoch")
                .as_nanos();
            let path = std::env::temp_dir().join(format!(
                "secure_my_env_cli_test_{label}_{}_{nanos}",
                std::process::id()
            ));
            fs::create_dir_all(&path).expect("create temp test dir");
            Self { path }
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn pack_file_and_unpack_round_trip_with_gitignore_guard() {
        let dir = TempDir::new("file_round_trip");
        let env_path = dir.path.join(".env");
        let enc_path = dir.path.join(".env.enc");
        let unpacked_path = dir.path.join("out/.env");

        fs::write(&env_path, "PORT=3000\nAPI_KEY=secret123\n").unwrap();

        run_pack(PackArgs {
            paste: None,
            input: env_path,
            output: enc_path.clone(),
            password: Some("cli-test-pass".to_string()),
            password_env: None,
            no_gitignore: false,
        })
        .expect("pack from .env file should succeed");

        assert!(enc_path.exists());
        let root_gitignore = fs::read_to_string(dir.path.join(".gitignore")).unwrap();
        assert!(root_gitignore.contains("!.env.enc"));

        run_unpack(UnpackArgs {
            input: enc_path,
            output: unpacked_path.clone(),
            strategy: None,
            password: Some("cli-test-pass".to_string()),
            password_env: None,
            no_gitignore: false,
        })
        .expect("unpack to missing .env should succeed");

        assert_eq!(
            fs::read_to_string(&unpacked_path).unwrap(),
            "PORT=3000\nAPI_KEY=secret123\n"
        );
        assert!(dir.path.join("out/.gitignore").exists());
    }

    #[test]
    fn pack_inline_paste_and_unpack_merge_overwrite_skip_strategies() {
        let dir = TempDir::new("strategies");
        let enc_path = dir.path.join(".env.enc");
        let local_path = dir.path.join(".env");

        run_pack(PackArgs {
            paste: Some("PORT=3000\\nNEW_KEY=added_val".to_string()),
            input: dir.path.join("missing.env"),
            output: enc_path.clone(),
            password: Some("secret-pw".to_string()),
            password_env: None,
            no_gitignore: true,
        })
        .expect("inline paste pack should succeed");

        assert!(!dir.path.join(".gitignore").exists());

        fs::write(&local_path, "# Local\nPORT=9000\n").unwrap();

        // Wrong password must error without modifying local .env
        let wrong = run_unpack(UnpackArgs {
            input: enc_path.clone(),
            output: local_path.clone(),
            strategy: Some(CliStrategy::Overwrite),
            password: Some("wrong-pw".to_string()),
            password_env: None,
            no_gitignore: true,
        });
        assert!(wrong.is_err());
        assert_eq!(fs::read_to_string(&local_path).unwrap(), "# Local\nPORT=9000\n");

        // Skip strategy preserves local .env
        run_unpack(UnpackArgs {
            input: enc_path.clone(),
            output: local_path.clone(),
            strategy: Some(CliStrategy::Skip),
            password: Some("secret-pw".to_string()),
            password_env: None,
            no_gitignore: true,
        })
        .expect("skip strategy should succeed");
        assert_eq!(fs::read_to_string(&local_path).unwrap(), "# Local\nPORT=9000\n");

        // Merge strategy keeps local PORT=9000 and appends NEW_KEY
        run_unpack(UnpackArgs {
            input: enc_path.clone(),
            output: local_path.clone(),
            strategy: Some(CliStrategy::Merge),
            password: Some("secret-pw".to_string()),
            password_env: None,
            no_gitignore: true,
        })
        .expect("merge strategy should succeed");
        assert_eq!(
            fs::read_to_string(&local_path).unwrap(),
            "# Local\nPORT=9000\nNEW_KEY=added_val\n"
        );

        // Overwrite strategy replaces local .env completely
        run_unpack(UnpackArgs {
            input: enc_path,
            output: local_path.clone(),
            strategy: Some(CliStrategy::Overwrite),
            password: Some("secret-pw".to_string()),
            password_env: None,
            no_gitignore: true,
        })
        .expect("overwrite strategy should succeed");
        assert_eq!(
            fs::read_to_string(&local_path).unwrap(),
            "PORT=3000\nNEW_KEY=added_val"
        );
    }

    #[test]
    fn unpack_errors_cleanly_when_encrypted_file_is_missing() {
        let dir = TempDir::new("missing_enc");
        let err = run_unpack(UnpackArgs {
            input: dir.path.join("does_not_exist.env.enc"),
            output: dir.path.join(".env"),
            strategy: None,
            password: Some("pw".to_string()),
            password_env: None,
            no_gitignore: true,
        })
        .expect_err("missing .env.enc should return clear error");
        assert!(err.contains("not found"));
    }
}
