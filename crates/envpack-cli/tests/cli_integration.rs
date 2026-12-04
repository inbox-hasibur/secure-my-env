//! End-to-end integration tests driving the compiled `envpack` CLI binary.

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
            "envpack_int_{name}_{}_{seq}_{nanos}",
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

fn run_envpack(cwd: &Path, args: &[&str], envs: &[(&str, &str)]) -> Output {
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_envpack"));
    cmd.current_dir(cwd).args(args);
    for &(key, val) in envs {
        cmd.env(key, val);
    }
    cmd.output().expect("execute envpack binary")
}

#[test]
fn pack_auto_reads_env_and_updates_gitignore() {
    let dir = TempDir::new("pack_auto_read");
    let env_content = "# Service config\nPORT=8080\nDATABASE_URL=\"postgres://localhost/db\"\n";
    fs::write(dir.path().join(".env"), env_content).unwrap();

    let output = run_envpack(dir.path(), &["pack", "--password", "pack-pass"], &[]);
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
fn pack_inline_paste_works_without_local_env_file() {
    let dir = TempDir::new("pack_inline_paste");
    assert!(!dir.path().join(".env").exists());

    let pack_out = run_envpack(
        dir.path(),
        &["pack", "PORT=3000\\nSECRET=hello", "--password", "paste-pw"],
        &[],
    );
    assert!(
        pack_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&pack_out.stderr)
    );
    assert!(dir.path().join(".env.enc").exists());
    assert!(!dir.path().join(".env").exists());

    let unpack_out = run_envpack(dir.path(), &["unpack", "--password", "paste-pw"], &[]);
    assert!(
        unpack_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&unpack_out.stderr)
    );
    assert_eq!(
        fs::read_to_string(dir.path().join(".env")).unwrap(),
        "PORT=3000\nSECRET=hello"
    );
}

#[test]
fn unpack_into_clean_folder_restores_exact_env_and_gitignore() {
    let source = TempDir::new("unpack_clean_src");
    let target = TempDir::new("unpack_clean_dst");
    let original = "# Team defaults\nAPP_ENV=development\nAPI_KEY=\"val with # hash\"\n";

    fs::write(source.path().join(".env"), original).unwrap();
    let pack_out = run_envpack(source.path(), &["pack", "--password", "clean-pw"], &[]);
    assert!(pack_out.status.success());

    fs::copy(
        source.path().join(".env.enc"),
        target.path().join(".env.enc"),
    )
    .unwrap();

    let unpack_out = run_envpack(target.path(), &["unpack", "--password", "clean-pw"], &[]);
    assert!(
        unpack_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&unpack_out.stderr)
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
fn unpack_merge_overwrite_and_skip_strategies_behave_accurately() {
    let dir = TempDir::new("merge_strategies");
    let incoming = "PORT=3000\nSAME=unchanged\nNEW_KEY=from_bundle\n";
    let local_initial = "# Preserve comment\nPORT=9000\nSAME=unchanged\nLOCAL_ONLY=keep\n";

    fs::write(dir.path().join(".env"), incoming).unwrap();
    let pack_out = run_envpack(dir.path(), &["pack", "--password", "merge-pw"], &[]);
    assert!(pack_out.status.success());

    // Skip preserves local .env byte-for-byte
    fs::write(dir.path().join(".env"), local_initial).unwrap();
    let skip_out = run_envpack(
        dir.path(),
        &["unpack", "--strategy", "skip", "--password", "merge-pw"],
        &[],
    );
    assert!(skip_out.status.success());
    assert_eq!(
        fs::read(dir.path().join(".env")).unwrap(),
        local_initial.as_bytes()
    );

    // Merge preserves local comments/values and appends only NEW_KEY
    let merge_out = run_envpack(
        dir.path(),
        &["unpack", "--strategy", "merge", "--password", "merge-pw"],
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
    let overwrite_out = run_envpack(
        dir.path(),
        &[
            "unpack",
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
fn unpack_with_wrong_passphrase_exits_nonzero_without_modifying_local_env() {
    let dir = TempDir::new("wrong_passphrase");
    fs::write(dir.path().join(".env"), "SECRET=incoming\n").unwrap();
    let pack_out = run_envpack(dir.path(), &["pack", "--password", "correct-pw"], &[]);
    assert!(pack_out.status.success());

    let local_bytes = b"# Do not touch\nSECRET=local_value\n";
    fs::write(dir.path().join(".env"), local_bytes).unwrap();

    let unpack_out = run_envpack(
        dir.path(),
        &[
            "unpack",
            "--strategy",
            "overwrite",
            "--password",
            "wrong-pw",
        ],
        &[],
    );
    assert!(!unpack_out.status.success());
    assert!(
        !unpack_out.stderr.is_empty(),
        "expected error message on stderr"
    );
    assert_eq!(fs::read(dir.path().join(".env")).unwrap(), local_bytes);
}

#[test]
fn password_env_flag_packs_and_unpacks_without_cli_secret_arg() {
    let dir = TempDir::new("password_env");
    let expected = "TOKEN=via_env_var\n";
    fs::write(dir.path().join(".env"), expected).unwrap();

    let pack_out = run_envpack(
        dir.path(),
        &["pack", "--password-env", "ENVPACK_TEST_SECRET"],
        &[("ENVPACK_TEST_SECRET", "env-secret-pass")],
    );
    assert!(
        pack_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&pack_out.stderr)
    );

    fs::remove_file(dir.path().join(".env")).unwrap();

    let unpack_out = run_envpack(
        dir.path(),
        &["unpack", "--password-env", "ENVPACK_TEST_SECRET"],
        &[("ENVPACK_TEST_SECRET", "env-secret-pass")],
    );
    assert!(
        unpack_out.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&unpack_out.stderr)
    );
    assert_eq!(
        fs::read_to_string(dir.path().join(".env")).unwrap(),
        expected
    );

    let missing_env = run_envpack(
        dir.path(),
        &["unpack", "--password-env", "ENVPACK_UNSET_SECRET_XYZ"],
        &[],
    );
    assert!(!missing_env.status.success());
}
