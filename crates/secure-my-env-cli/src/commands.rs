//! Command handlers for the `secure-my-env` CLI (`push` and `pull`, plus `pack`/`unpack` aliases).

use std::{
    fs,
    io::{self, BufRead, ErrorKind},
    path::{Path, PathBuf},
    process::Command,
};

use clap::{Args, ValueEnum};
use dialoguer::{Confirm, Select};
use secure_my_env_core::{
    MergeStrategy, Zeroizing, diff_env, ensure_gitignore_rules, merge_env, normalize_pasted_env,
    parse_env, pull, push,
};

const PASSWORD_TIP: &str = "Password Insight: Use a password you always remember (or already trust in a password manager) — lost passwords cannot be recovered.";

fn detect_env_file() -> PathBuf {
    for candidate in [".env", ".env.local"] {
        let p = PathBuf::from(candidate);
        if p.exists() {
            return p;
        }
    }
    PathBuf::from(".env")
}

/// Arguments for `secure-my-env push`.
#[derive(Debug, Args)]
pub struct PushArgs {
    /// Optional inline `.env` content to encrypt directly instead of reading a file.
    #[arg(value_name = "PASTE")]
    pub paste: Option<String>,

    /// Path to the plaintext env input file (defaults to `.env` or `.env.local`).
    #[arg(short, long, value_name = "PATH")]
    pub input: Option<PathBuf>,

    /// Path to write the encrypted `.env.enc` output file.
    #[arg(short, long, default_value = ".env.enc", value_name = "PATH")]
    pub output: PathBuf,

    /// Supply the encryption password directly (useful for automation/CI).
    #[arg(long, value_name = "PASS", conflicts_with = "password_env")]
    pub password: Option<String>,

    /// Read the encryption password from the named environment variable.
    #[arg(long, value_name = "ENV_VAR")]
    pub password_env: Option<String>,

    /// Skip checking or updating `.gitignore` in the output directory.
    #[arg(long)]
    pub no_gitignore: bool,

    /// Skip committing and pushing `.env.enc` to Git remote.
    #[arg(long)]
    pub no_git: bool,
}

/// Strategy flag for `secure-my-env pull`.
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

/// Arguments for `secure-my-env pull`.
#[derive(Debug, Args)]
pub struct PullArgs {
    /// Path to the encrypted `.env.enc` input file.
    #[arg(short, long, default_value = ".env.enc", value_name = "PATH")]
    pub input: PathBuf,

    /// Path to write or merge the decrypted env file (defaults to `.env` or `.env.local`).
    #[arg(short, long, value_name = "PATH")]
    pub output: Option<PathBuf>,

    /// Non-interactive conflict strategy when local env file already exists.
    #[arg(short, long, value_enum)]
    pub strategy: Option<CliStrategy>,

    /// Supply the decryption password directly (useful for automation/CI).
    #[arg(long, value_name = "PASS", conflicts_with = "password_env")]
    pub password: Option<String>,

    /// Read the decryption password from the named environment variable.
    #[arg(long, value_name = "ENV_VAR")]
    pub password_env: Option<String>,

    /// Skip checking or updating `.gitignore` in the output directory.
    #[arg(long)]
    pub no_gitignore: bool,

    /// Skip fetching remote `.env.enc` from Git.
    #[arg(long)]
    pub no_git: bool,
}

/// Executes `secure-my-env push`.
///
/// # Errors
/// Returns a user-facing error message if input resolution, password input,
/// encryption, or file writes fail.
pub fn run_push(args: PushArgs) -> Result<(), String> {
    let content = resolve_push_input(&args)?;
    let key_count = parse_env(&content).keys().len();
    let passphrase = resolve_passphrase(
        args.password.as_deref(),
        args.password_env.as_deref(),
        true,
    )?;

    let encrypted = push(&content, &passphrase).map_err(|err| err.to_string())?;
    write_bytes_ensuring_parent(&args.output, &encrypted)?;

    let gitignore_status = if args.no_gitignore {
        "skipped (--no-gitignore)".to_string()
    } else {
        apply_gitignore_guard(&args.output)?
    };

    if args.no_git {
        println!(
            "Encrypted {key_count} key(s) -> {} (.gitignore: {gitignore_status})",
            args.output.display()
        );
    } else if let Some(msg) = sync_push_to_git(&args.output) {
        println!(
            "Encrypted {key_count} key(s) -> {}, {msg} (.gitignore: {gitignore_status})",
            args.output.display()
        );
    } else {
        println!(
            "Encrypted {key_count} key(s) -> {} (.gitignore: {gitignore_status})",
            args.output.display()
        );
    }
    Ok(())
}

/// Executes `secure-my-env pull`.
///
/// # Errors
/// Returns a user-facing error message if the encrypted file is missing,
/// decryption fails, or file writes fail.
pub fn run_pull(args: PullArgs) -> Result<(), String> {
    let fetched_from_git = if args.no_git {
        false
    } else {
        sync_pull_from_git(&args.input)
    };

    let encrypted = match fs::read(&args.input) {
        Ok(bytes) => bytes,
        Err(err) if err.kind() == ErrorKind::NotFound => {
            return Err(format!(
                "encrypted file '{}' not found locally or on GitHub (run `secure-my-env push` first)",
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
    let incoming = pull(&encrypted, &passphrase).map_err(|err| err.to_string())?;

    let output_path = args.output.unwrap_or_else(detect_env_file);
    let summary_action = if output_path.exists() {
        let local_raw = fs::read_to_string(&output_path)
            .map_err(|err| format!("failed to read '{}': {err}", output_path.display()))?;
        let local = Zeroizing::new(local_raw);

        let diff = diff_env(&local, &incoming);
        println!(
            "Existing {} detected: +{} new, ~{} conflicting, ={} unchanged",
            output_path.display(),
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
            write_bytes_ensuring_parent(&output_path, merged.content.as_bytes())?;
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
        write_bytes_ensuring_parent(&output_path, incoming.as_bytes())?;
        format!("created ({key_count} key(s))")
    };

    let gitignore_status = if args.no_gitignore {
        "skipped (--no-gitignore)".to_string()
    } else {
        apply_gitignore_guard(&output_path)?
    };

    if fetched_from_git {
        println!("Pulled only .env.enc from GitHub (other repository code untouched).");
    }
    println!(
        "Pulled {} -> {} [{summary_action}] (.gitignore: {gitignore_status})",
        args.input.display(),
        output_path.display()
    );
    Ok(())
}

fn resolve_push_input(args: &PushArgs) -> Result<Zeroizing<String>, String> {
    if let Some(pasted) = &args.paste {
        let normalized = Zeroizing::new(normalize_pasted_env(pasted));
        if normalized.is_empty() {
            return Err("pasted .env content is empty".to_string());
        }
        return Ok(normalized);
    }

    let input_path = args.input.clone().unwrap_or_else(detect_env_file);
    if input_path.exists() {
        let raw = fs::read_to_string(&input_path)
            .map_err(|err| format!("failed to read '{}': {err}", input_path.display()))?;
        return Ok(Zeroizing::new(raw));
    }

    let wants_paste = Confirm::new()
        .with_prompt(format!(
            "No '{}' found. Paste .env content interactively now?",
            input_path.display()
        ))
        .default(true)
        .interact()
        .map_err(|err| format!("interactive prompt failed: {err}"))?;

    if !wants_paste {
        return Err(format!(
            "aborted: '{}' does not exist and no pasted input was provided",
            input_path.display()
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
        println!("{PASSWORD_TIP}");
        let first = Zeroizing::new(
            rpassword::prompt_password("Password: ")
                .map_err(|err| format!("failed to read password: {err}"))?,
        );
        if first.is_empty() {
            return Err("password must not be empty".to_string());
        }
        let second = Zeroizing::new(
            rpassword::prompt_password("Confirm password: ")
                .map_err(|err| format!("failed to read password confirmation: {err}"))?,
        );
        if *first != *second {
            return Err("passwords do not match".to_string());
        }
        Ok(first)
    } else {
        let pass = Zeroizing::new(
            rpassword::prompt_password("Password: ")
                .map_err(|err| format!("failed to read password: {err}"))?,
        );
        if pass.is_empty() {
            return Err("password must not be empty".to_string());
        }
        Ok(pass)
    }
}

fn git_cmd_output(dir: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    let out = Command::new("git")
        .args(args)
        .current_dir(dir)
        .output()
        .map_err(|err| err.to_string())?;
    if !out.status.success() {
        let err_text = String::from_utf8_lossy(&out.stderr);
        let first_line = err_text.trim().lines().next().unwrap_or("git command failed");
        return Err(first_line.to_string());
    }
    Ok(out.stdout)
}

fn resolve_target_dir_and_name(target_file: &Path) -> (PathBuf, String) {
    let abs = if target_file.is_absolute() {
        target_file.to_path_buf()
    } else {
        std::env::current_dir()
            .unwrap_or_else(|_| PathBuf::from("."))
            .join(target_file)
    };
    let dir = abs
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."))
        .to_path_buf();
    let name = abs
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(".env.enc")
        .to_string();
    (dir, name)
}

fn sync_push_to_git(target_file: &Path) -> Option<String> {
    let (dir, enc_name) = resolve_target_dir_and_name(target_file);
    let inside = git_cmd_output(&dir, &["rev-parse", "--is-inside-work-tree"])
        .map(|b| String::from_utf8_lossy(&b).trim() == "true")
        .unwrap_or(false);
    if !inside {
        return None;
    }
    let remotes = match git_cmd_output(&dir, &["remote"]) {
        Ok(b) => String::from_utf8_lossy(&b).trim().to_string(),
        Err(_) => return None,
    };
    if remotes.is_empty() {
        return None;
    }

    let mut targets = vec![enc_name.as_str()];
    let has_gi = dir.join(".gitignore").exists();
    if has_gi {
        targets.push(".gitignore");
    }

    let mut add_args = vec!["add", "--"];
    add_args.extend_from_slice(&targets);
    if let Err(err) = git_cmd_output(&dir, &add_args) {
        return Some(format!("git push skipped ({err})"));
    }

    let mut status_args = vec!["status", "--porcelain", "--"];
    status_args.extend_from_slice(&targets);
    let dirty = match git_cmd_output(&dir, &status_args) {
        Ok(b) => !String::from_utf8_lossy(&b).trim().is_empty(),
        Err(_) => false,
    };

    let mut committed = false;
    if dirty {
        let mut commit_args = vec!["commit", "--only", "-m", "Pushed", "--"];
        commit_args.extend_from_slice(&targets);
        if let Err(err) = git_cmd_output(&dir, &commit_args) {
            return Some(format!("git push skipped ({err})"));
        }
        committed = true;
    }

    let has_upstream = git_cmd_output(
        &dir,
        &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
    )
    .is_ok();

    let push_res = if has_upstream {
        git_cmd_output(&dir, &["push"])
    } else {
        let remote_list: Vec<&str> = remotes.lines().map(str::trim).filter(|s| !s.is_empty()).collect();
        let remote = if remote_list.contains(&"origin") {
            "origin"
        } else {
            remote_list[0]
        };
        git_cmd_output(&dir, &["push", "-u", remote, "HEAD"])
    };

    match push_res {
        Ok(_) if committed => Some("then pushed to GitHub (commit \"Pushed\")".to_string()),
        Ok(_) => Some("then pushed to GitHub".to_string()),
        Err(err) => Some(format!("git push skipped ({err})")),
    }
}

fn sync_pull_from_git(target_file: &Path) -> bool {
    let (dir, enc_name) = resolve_target_dir_and_name(target_file);
    let inside = git_cmd_output(&dir, &["rev-parse", "--is-inside-work-tree"])
        .map(|b| String::from_utf8_lossy(&b).trim() == "true")
        .unwrap_or(false);
    if !inside {
        return false;
    }
    let upstream = match git_cmd_output(
        &dir,
        &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
    ) {
        Ok(b) => String::from_utf8_lossy(&b).trim().to_string(),
        Err(_) => {
            let remotes = git_cmd_output(&dir, &["remote"])
                .map(|b| String::from_utf8_lossy(&b).trim().to_string())
                .unwrap_or_default();
            let list: Vec<&str> = remotes.lines().map(str::trim).filter(|s| !s.is_empty()).collect();
            if list.is_empty() {
                String::new()
            } else {
                let remote = if list.contains(&"origin") { "origin" } else { list[0] };
                let branch = git_cmd_output(&dir, &["rev-parse", "--abbrev-ref", "HEAD"])
                    .map(|b| String::from_utf8_lossy(&b).trim().to_string())
                    .unwrap_or_default();
                if !branch.is_empty() && branch != "HEAD" {
                    format!("{remote}/{branch}")
                } else {
                    format!("{remote}/HEAD")
                }
            }
        }
    };
    if upstream.is_empty() || git_cmd_output(&dir, &["fetch", "--quiet"]).is_err() {
        return false;
    }

    let remote_spec = format!("{upstream}:{enc_name}");
    let Ok(remote_bytes) = git_cmd_output(&dir, &["show", &remote_spec]) else {
        return false;
    };

    let target_abs = dir.join(&enc_name);
    if target_abs.exists() {
        let Ok(local_bytes) = fs::read(&target_abs) else {
            return true;
        };
        if local_bytes == remote_bytes {
            return true;
        }
        let head_spec = format!("HEAD:{enc_name}");
        let Ok(head_bytes) = git_cmd_output(&dir, &["show", &head_spec]) else {
            return true;
        };
        if local_bytes != head_bytes {
            return true;
        }
    }

    let _ = write_bytes_ensuring_parent(&target_abs, &remote_bytes);
    true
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
    fn push_file_and_pull_round_trip_with_gitignore_guard() {
        let dir = TempDir::new("file_round_trip");
        let env_path = dir.path.join(".env");
        let enc_path = dir.path.join(".env.enc");
        let pulled_path = dir.path.join("out/.env");

        fs::write(&env_path, "PORT=3000\nAPI_KEY=secret123\n").unwrap();

        run_push(PushArgs {
            paste: None,
            input: Some(env_path),
            output: enc_path.clone(),
            password: Some("cli-test-pass".to_string()),
            password_env: None,
            no_gitignore: false,
            no_git: true,
        })
        .expect("push from .env file should succeed");

        assert!(enc_path.exists());
        let root_gitignore = fs::read_to_string(dir.path.join(".gitignore")).unwrap();
        assert!(root_gitignore.contains("!.env.enc"));

        run_pull(PullArgs {
            input: enc_path,
            output: Some(pulled_path.clone()),
            strategy: None,
            password: Some("cli-test-pass".to_string()),
            password_env: None,
            no_gitignore: false,
            no_git: true,
        })
        .expect("pull to missing .env should succeed");

        assert_eq!(
            fs::read_to_string(&pulled_path).unwrap(),
            "PORT=3000\nAPI_KEY=secret123\n"
        );
        assert!(dir.path.join("out/.gitignore").exists());
    }

    #[test]
    fn push_inline_paste_and_pull_merge_overwrite_skip_strategies() {
        let dir = TempDir::new("strategies");
        let enc_path = dir.path.join(".env.enc");
        let local_path = dir.path.join(".env");

        run_push(PushArgs {
            paste: Some("PORT=3000\\nNEW_KEY=added_val".to_string()),
            input: Some(dir.path.join("missing.env")),
            output: enc_path.clone(),
            password: Some("secret-pw".to_string()),
            password_env: None,
            no_gitignore: true,
            no_git: true,
        })
        .expect("inline paste push should succeed");

        assert!(!dir.path.join(".gitignore").exists());

        fs::write(&local_path, "# Local\nPORT=9000\n").unwrap();

        // Wrong password must error without modifying local .env
        let wrong = run_pull(PullArgs {
            input: enc_path.clone(),
            output: Some(local_path.clone()),
            strategy: Some(CliStrategy::Overwrite),
            password: Some("wrong-pw".to_string()),
            password_env: None,
            no_gitignore: true,
            no_git: true,
        });
        assert!(wrong.is_err());
        assert_eq!(fs::read_to_string(&local_path).unwrap(), "# Local\nPORT=9000\n");

        // Skip strategy preserves local .env
        run_pull(PullArgs {
            input: enc_path.clone(),
            output: Some(local_path.clone()),
            strategy: Some(CliStrategy::Skip),
            password: Some("secret-pw".to_string()),
            password_env: None,
            no_gitignore: true,
            no_git: true,
        })
        .expect("skip strategy should succeed");
        assert_eq!(fs::read_to_string(&local_path).unwrap(), "# Local\nPORT=9000\n");

        // Merge strategy keeps local PORT=9000 and appends NEW_KEY
        run_pull(PullArgs {
            input: enc_path.clone(),
            output: Some(local_path.clone()),
            strategy: Some(CliStrategy::Merge),
            password: Some("secret-pw".to_string()),
            password_env: None,
            no_gitignore: true,
            no_git: true,
        })
        .expect("merge strategy should succeed");
        assert_eq!(
            fs::read_to_string(&local_path).unwrap(),
            "# Local\nPORT=9000\nNEW_KEY=added_val\n"
        );

        // Overwrite strategy replaces local .env completely
        run_pull(PullArgs {
            input: enc_path,
            output: Some(local_path.clone()),
            strategy: Some(CliStrategy::Overwrite),
            password: Some("secret-pw".to_string()),
            password_env: None,
            no_gitignore: true,
            no_git: true,
        })
        .expect("overwrite strategy should succeed");
        assert_eq!(
            fs::read_to_string(&local_path).unwrap(),
            "PORT=3000\nNEW_KEY=added_val"
        );
    }

    #[test]
    fn pull_errors_cleanly_when_encrypted_file_is_missing() {
        let dir = TempDir::new("missing_enc");
        let err = run_pull(PullArgs {
            input: dir.path.join("does_not_exist.env.enc"),
            output: Some(dir.path.join(".env")),
            strategy: None,
            password: Some("pw".to_string()),
            password_env: None,
            no_gitignore: true,
            no_git: true,
        })
        .expect_err("missing .env.enc should return clear error");
        assert!(err.contains("not found"));
    }
}
