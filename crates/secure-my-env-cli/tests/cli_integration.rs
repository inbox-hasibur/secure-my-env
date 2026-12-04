//! End-to-end integration tests driving the compiled `secure-my-env` CLI binary.

use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Output},
    sync::atomic::{AtomicUsize, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

static COUNTER: AtomicUsize = AtomicUsize::new(0);

struct TempDir {
    path: PathBuf,
}

impl TempDir {
    fn new(name: &str) -> Self {
        let seq = COUNTER.fetch_add(1, Ordering::Relaxed);
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock after epoch")
            .as_nanos();
        let path = std::env::temp_dir().join(format!(
            "secure_my_env_int_{name}_{}_{seq}_{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&path).expect("create integration test temp directory");
        Self { path }
    }

    fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

fn run_cli(cwd: &Path, args: &[&str], envs: &[(&str, &str)]) -> Output {
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_secure-my-env"));
    cmd.current_dir(cwd).args(args);
    for &(key, val) in envs {
        cmd.env(key, val);
    }
    cmd.output().expect("execute secure-my-env binary")
}

#[test]
fn push_auto_reads_env_and_updates_gitignore() {
    let dir = TempDir::new("push_auto_read");
    let env_content = "# Service config\nPORT=8080\nDATABASE_URL=\"postgres://localhost/db\"\n";
    fs::write(dir.path().join(".env"), env_content).unwrap();

    let output = run_cli(dir.path(), &["push", "--password", "push-pass"], &[]);
    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert!(dir.path().join(".env.enc").exists());

    let gitignore = fs::read_to_string(dir.path().join(".gitignore")).unwrap();
    let lines: Vec<&str> = gitignore.lines().map(str::trim).collect();
    assert!(lines.contains(&".env"));
    assert!(lines.contains(&".env.*"));
    assert!(lines.contains(&"!.env.enc"));
    assert!(lines.contains(&"!.env.example"));
}

#[test]
fn push_inline_paste_works_without_local_env_file() {
    let dir = TempDir::new("push_inline_paste");
    assert!(!dir.path().join(".env").exists());

    let push_out = run_cli(
        dir.path(),
        &["push", "PORT=3000\\nSECRET=hello", "--password", "paste-pw"],
        &[],
    );
    assert!(
        push_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&push_out.stderr)
    );
    assert!(dir.path().join(".env.enc").exists());
    assert!(!dir.path().join(".env").exists());

    let pull_out = run_cli(dir.path(), &["pull", "--password", "paste-pw"], &[]);
    assert!(
        pull_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&pull_out.stderr)
    );
    assert_eq!(
        fs::read_to_string(dir.path().join(".env")).unwrap(),
        "PORT=3000\nSECRET=hello"
    );
}

#[test]
fn pull_into_clean_folder_and_legacy_pack_unpack_aliases() {
    let source = TempDir::new("pull_clean_src");
    let target = TempDir::new("pull_clean_dst");
    let original = "# Team defaults\nAPP_ENV=development\nAPI_KEY=\"val with # hash\"\n";

    fs::write(source.path().join(".env"), original).unwrap();
    let push_out = run_cli(source.path(), &["pack", "--password", "clean-pw"], &[]);
    assert!(push_out.status.success());

    fs::copy(
        source.path().join(".env.enc"),
        target.path().join(".env.enc"),
    )
    .unwrap();

    let pull_out = run_cli(target.path(), &["unpack", "--password", "clean-pw"], &[]);
    assert!(
        pull_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&pull_out.stderr)
    );
    assert_eq!(
        fs::read_to_string(target.path().join(".env")).unwrap(),
        original
    );

    let gitignore = fs::read_to_string(target.path().join(".gitignore")).unwrap();
    assert!(gitignore.contains(".env\n"));
    assert!(gitignore.contains("!.env.enc\n"));
}

#[test]
fn pull_merge_overwrite_and_skip_strategies_behave_accurately() {
    let dir = TempDir::new("merge_strategies");
    let incoming = "PORT=3000\nSAME=unchanged\nNEW_KEY=from_bundle\n";
    let local_initial = "# Preserve comment\nPORT=9000\nSAME=unchanged\nLOCAL_ONLY=keep\n";

    fs::write(dir.path().join(".env"), incoming).unwrap();
    let push_out = run_cli(dir.path(), &["push", "--password", "merge-pw"], &[]);
    assert!(push_out.status.success());

    // Skip preserves local .env byte-for-byte
    fs::write(dir.path().join(".env"), local_initial).unwrap();
    let skip_out = run_cli(
        dir.path(),
        &["pull", "--strategy", "skip", "--password", "merge-pw"],
        &[],
    );
    assert!(skip_out.status.success());
    assert_eq!(
        fs::read(dir.path().join(".env")).unwrap(),
        local_initial.as_bytes()
    );

    // Merge preserves local comments/values and appends only NEW_KEY
    let merge_out = run_cli(
        dir.path(),
        &["pull", "--strategy", "merge", "--password", "merge-pw"],
        &[],
    );
    assert!(
        merge_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&merge_out.stderr)
    );
    assert_eq!(
        fs::read_to_string(dir.path().join(".env")).unwrap(),
        concat!(
            "# Preserve comment\n",
            "PORT=9000\n",
            "SAME=unchanged\n",
            "LOCAL_ONLY=keep\n",
            "NEW_KEY=from_bundle\n",
        )
    );

    // Overwrite replaces local .env completely
    let overwrite_out = run_cli(
        dir.path(),
        &[
            "pull",
            "--strategy",
            "overwrite",
            "--password",
            "merge-pw",
        ],
        &[],
    );
    assert!(overwrite_out.status.success());
    assert_eq!(
        fs::read_to_string(dir.path().join(".env")).unwrap(),
        incoming
    );
}

#[test]
fn pull_with_wrong_passphrase_exits_nonzero_without_modifying_local_env() {
    let dir = TempDir::new("wrong_passphrase");
    fs::write(dir.path().join(".env"), "SECRET=incoming\n").unwrap();
    let push_out = run_cli(dir.path(), &["push", "--password", "correct-pw"], &[]);
    assert!(push_out.status.success());

    let local_bytes = b"# Do not touch\nSECRET=local_value\n";
    fs::write(dir.path().join(".env"), local_bytes).unwrap();

    let pull_out = run_cli(
        dir.path(),
        &[
            "pull",
            "--strategy",
            "overwrite",
            "--password",
            "wrong-pw",
        ],
        &[],
    );
    assert!(!pull_out.status.success());
    assert!(
        !pull_out.stderr.is_empty(),
        "expected error message on stderr"
    );
    assert_eq!(fs::read(dir.path().join(".env")).unwrap(), local_bytes);
}

#[test]
fn password_env_flag_pushes_and_pulls_without_cli_secret_arg() {
    let dir = TempDir::new("password_env");
    let expected = "TOKEN=via_env_var\n";
    fs::write(dir.path().join(".env"), expected).unwrap();

    let push_out = run_cli(
        dir.path(),
        &["push", "--password-env", "SECURE_MY_ENV_TEST_SECRET"],
        &[("SECURE_MY_ENV_TEST_SECRET", "env-secret-pass")],
    );
    assert!(
        push_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&push_out.stderr)
    );

    fs::remove_file(dir.path().join(".env")).unwrap();

    let pull_out = run_cli(
        dir.path(),
        &["pull", "--password-env", "SECURE_MY_ENV_TEST_SECRET"],
        &[("SECURE_MY_ENV_TEST_SECRET", "env-secret-pass")],
    );
    assert!(
        pull_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&pull_out.stderr)
    );
    assert_eq!(
        fs::read_to_string(dir.path().join(".env")).unwrap(),
        expected
    );

    let missing_env = run_cli(
        dir.path(),
        &["pull", "--password-env", "SECURE_MY_ENV_UNSET_SECRET_XYZ"],
        &[],
    );
    assert!(!missing_env.status.success());
}
