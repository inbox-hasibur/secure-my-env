# secure-my-env (`SecureMyEnv`) — Codebase Map

High-density architectural and file-level index of the `secure-my-env` monorepo by **Incode BD** (excluding `target/`, `node_modules/`, `.venv/`, and `.git/`).

---

## 1. System Dependency Graph

```mermaid
flowchart TD
    subgraph CoreModules["secure-my-env-core Modules"]
        CORE["crates/secure-my-env-core (lib)"]
        C_ERR["error.rs (SecureMyEnvError)"]
        C_FMT["format.rs (.env.enc v1 codec, SMYENV1\\0)"]
        C_CRY["crypto.rs (Argon2id + AES-256-GCM)"]
        C_PAR["parser.rs (lossless .env AST)"]
        C_MRG["merge.rs (diff & merge engine)"]
        C_GIT["gitignore.rs (.gitignore guard)"]
    end

    subgraph WorkspaceCrates["Downstream Workspace Crates"]
        CLI["crates/secure-my-env-cli (bin: secure-my-env)"]
        CLI_CMD["commands.rs (push, pull, aliases, prompts)"]
        CLI_INT["tests/cli_integration.rs (E2E binary tests)"]
        WASM["crates/secure-my-env-wasm (cdylib + rlib)"]
    end

    subgraph PlatformPackages["Platform Packages"]
        NODE["packages/node (npm: secure-my-env)"]
        NODE_API["src/index.js + index.d.ts"]
        NODE_CLI["bin/secure-my-env.js (Node CLI)"]
        NODE_TST["tests/node.test.mjs (API + cross-compat)"]
        VSCODE["packages/vscode (incodebd.secure-my-env)"]
        VSC_EXT["src/extension.ts (activate + Status Bar)"]
        VSC_SB["src/sidebarProvider.ts (Webview + CSP)"]
        VSC_CMD["src/commands.ts (QuickPick + InputBox UX)"]
        VSC_SVC["src/workspaceService.ts (pure FS ops)"]
        VSC_BRG["src/coreBridge.ts (typed WASM wrapper)"]
        VSC_TST["tests/vscode.test.mjs (suite + cross-compat)"]
        PYTHON["packages/python (PyPI: secure-my-env)"]
        PY_NAT["src/lib.rs (PyO3 _native cdylib)"]
        PY_PKG["python/secure_my_env/__init__.py (Python API)"]
        PY_CLI["python/secure_my_env/cli.py (Python CLI)"]
        PY_TST["tests/test_python.py (unittest + parity)"]
    end

    subgraph Automation["CI/CD Workflows (.github/workflows)"]
        WF_CI["ci.yml (rust, node, vscode, python)"]
        WF_REL["release.yml (GitHub, npm, PyPI, VSIX, Open VSX, Cargo)"]
    end

    subgraph ExternalCore["External Crates - Core"]
        AES["aes-gcm 0.11.1"]
        ARGON["argon2 0.6.0"]
        RAND["rand 0.10.4"]
        ZERO["zeroize 1.9.2"]
        ERR["thiserror 2.0.21"]
    end

    subgraph ExternalCLI["External Crates - CLI"]
        CLAP["clap 4.6.10"]
        DIALOG["dialoguer 0.12.0"]
        RPASS["rpassword 7.5.5"]
    end

    subgraph ExternalBridges["WASM, Node, VS Code & Python Tooling"]
        WB["wasm-bindgen 0.2.130"]
        SERDE["serde + serde_json 1"]
        GR_WASM["getrandom 0.4.3 (wasm_js)"]
        WP["wasm-pack (nodejs / bundler)"]
        NODEJS["Node.js >= 18"]
        VSC["VS Code Engine ^1.85.0"]
        MAT["Maturin >= 1.7 + PyO3"]
    end

    CORE --> C_ERR
    CORE --> C_FMT
    CORE --> C_CRY
    CORE --> C_PAR
    CORE --> C_MRG
    CORE --> C_GIT
    C_FMT --> C_ERR
    C_CRY --> C_ERR
    C_CRY --> C_FMT
    C_MRG --> C_PAR

    C_CRY --> AES
    C_CRY --> ARGON
    C_CRY --> RAND
    C_CRY --> ZERO
    C_ERR --> ERR

    CLI --> CLI_CMD
    CLI_INT -. "invokes binary" .-> CLI
    CLI_CMD --> CORE
    CLI_CMD --> DIALOG
    CLI_CMD --> RPASS
    CLI --> CLAP

    WASM --> CORE
    WASM --> WB
    WASM --> SERDE
    WASM -. "wasm32 target" .-> GR_WASM

    NODE --> NODE_API
    NODE_CLI --> NODE_API
    NODE_TST -. "tests" .-> NODE_API
    NODE_TST -. "tests" .-> NODE_CLI
    NODE_TST -. "cross-compat" .-> CLI
    NODE_API -. "loads pkg/" .-> WP
    WP -. "compiles" .-> WASM
    NODE --> NODEJS

    VSCODE --> VSC_EXT
    VSC_EXT --> VSC_SB
    VSC_EXT --> VSC_CMD
    VSC_EXT --> VSC_SVC
    VSC_SB --> VSC_CMD
    VSC_SB --> VSC_SVC
    VSC_SB --> VSC_BRG
    VSC_CMD --> VSC_SVC
    VSC_CMD --> VSC_BRG
    VSC_SVC --> VSC_BRG
    VSC_TST -. "tests bundle" .-> VSC_EXT
    VSC_TST -. "cross-compat" .-> NODE_API
    VSC_BRG -. "loads pkg/" .-> WP
    VSCODE --> VSC

    PYTHON --> PY_PKG
    PY_CLI --> PY_PKG
    PY_PKG --> PY_NAT
    PY_NAT --> CORE
    PY_NAT --> MAT
    PY_TST -. "tests" .-> PY_PKG
    PY_TST -. "tests" .-> PY_CLI
    PY_TST -. "cross-compat" .-> CLI

    WF_CI -. "validates" .-> CLI
    WF_CI -. "validates" .-> NODE
    WF_CI -. "validates" .-> VSCODE
    WF_CI -. "validates" .-> PYTHON
    WF_REL -. "publishes" .-> CLI
    WF_REL -. "publishes" .-> NODE
    WF_REL -. "publishes" .-> VSCODE
    WF_REL -. "publishes" .-> PYTHON
```

---

## 2. Crate & Package Role Table

| Member / Package | Kind | Entry / Manifest | Current State | Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| `crates/secure-my-env-core` | Rust library (`secure_my_env_core`) | `crates/secure-my-env-core/src/lib.rs` | Complete (pure crypto, codec `SMYENV1\0`, parser, merge, gitignore) | Argon2id + AES-256-GCM crypto, `.env.enc` v1 container codec, lossless `.env` parser, diff/merge engine, `.gitignore` guard |
| `crates/secure-my-env-cli` | Rust binary (`secure-my-env`) | `crates/secure-my-env-cli/src/main.rs` | Complete (CLI + E2E binary integration tests) | Native CLI for `push`, `push "<pasted>"`, `pull` (with `pack`/`unpack` aliases), passphrase UX, and merge prompts |
| `crates/secure-my-env-wasm` | Rust WASM crate (`cdylib`, `rlib`) | `crates/secure-my-env-wasm/src/lib.rs` | Complete (`wasm-bindgen` exports & `wasm32` build verified) | `wasm-bindgen` bridge (`secure_my_env_wasm`) powering Node.js and VS Code targets |
| `packages/node` | NPM package (`secure-my-env`) | `packages/node/package.json` | Complete (CLI + JS/TS API + cross-compat tests) | Node CLI (`./bin/secure-my-env.js`) and zero-dep JS/TS wrapper over `secure-my-env-wasm` (`nodejs` target) |
| `packages/python` | Python package (`secure-my-env` / `import secure_my_env`) | `packages/python/pyproject.toml` | Complete (PyO3 `_native`, Python API, CLI, tests, parity) | Native Python extension (`_native`), Python API, and `secure-my-env` CLI powered by `secure-my-env-core` |
| `packages/vscode` | VS Code extension (`incodebd.secure-my-env`) | `packages/vscode/package.json` | Complete (Sidebar webview, commands, tests, `.vsix` packaged) | `SecureMyEnv` Activity Bar panel, Status Bar pill, Explorer menus, and `secure-my-env.push` / `pushPaste` / `pull` / `quickMenu` powered by WASM |

---

## 3. Complete File & Module Index

### Root Configuration & Governance

| File | Purpose | Exports / Key Config | Internal & External Dependencies | Verification / Coverage |
| :--- | :--- | :--- | :--- | :--- |
| `Cargo.toml` | Root Cargo workspace manifest (`resolver = "2"`, `exclude = ["packages/python"]`) | Workspace members (`secure-my-env-core`, `secure-my-env-cli`, `secure-my-env-wasm`), `[workspace.package]` (`0.1.0`, `edition = "2024"`, `rust-version = "1.85"`, `authors = ["Incode BD <contact@incodebd.com>"]`, `repository = "https://github.com/inbox-hasibur/secure-my-env"`), `[workspace.dependencies]` | External crates: `aes-gcm 0.11.1`, `argon2 0.6.0`, `rand 0.10.4`, `zeroize 1.9.2`, `thiserror 2.0.21`, `clap 4.6.10`, `dialoguer 0.12.0`, `rpassword 7.5.5`, `wasm-bindgen 0.2.130` | `cargo test --workspace` (`38/38`); `cargo clippy --workspace --all-targets -- -D warnings` |
| `Cargo.lock` | Locked dependency graph across workspace & WASM crates | Exact resolved package checksums & versions | Generated by Cargo from `Cargo.toml` | Maintained by Cargo |
| `.gitignore` | Git secret safety and build artifact exclusions | Ignores `.env`, `.env.*` (except `!.env.enc`, `!.env.example`), `target/`, `node_modules/`, `pkg/`, `dist/`, `out/`, `*.vsix`, `.venv/`, `__pycache__/`, `*.py[cod]`, `*.so`, `*.dylib`, `*.pdb`, `*.whl`, OS junk | Git | Verified with `git check-ignore` on secret, tracked, and artifact patterns |
| `AGENTS.md` | AI agent operational rules and module lock registry | Natural 2–5 word commits, mandatory doc sync, locked `secure-my-env-core`, `secure-my-env-cli`, `secure-my-env-wasm`, `packages/node`, `packages/vscode`, `packages/python`, verification gate | Governs all workspace edits | Reviewed against repo policies |
| `LICENSE` | Open-source MIT license | `MIT License (Copyright (c) 2026 Incode BD <contact@incodebd.com>)` | Referenced by root repo, `Cargo.toml`, `packages/node`, `packages/python`, `packages/vscode` | Validated by file inspection |
| `README.md` | Visual GitHub showcase & quick-start | Centered hero (`assets/logo.png`), `# SecureMyEnv`, 7 `flat-square` Shields.io badges, `assets/showcase.svg`, 5 feature bullets, `Quick Start` (`push` / `pull` + `pack` / `unpack` aliases), collapsible `Tech Stack & Architecture` | Links to `documentation/*`, `assets/logo.png`, `assets/showcase.svg`, `LICENSE` | All 7 Shields.io badge URLs verified HTTP 200 XML |

### CI/CD Workflows & Showcase Assets (`.github/`, `assets/`)

| File | Purpose | Key Config / Contents | Dependencies / Targets | Verification / Coverage |
| :--- | :--- | :--- | :--- | :--- |
| `.github/workflows/ci.yml` | Multi-platform CI workflow | Jobs: `rust` (`ubuntu-latest`, `windows-latest`), `node`, `vscode`, `python` (creates `.venv` before `maturin develop`) | Pre-builds `secure-my-env-cli` binary & WASM targets for parity suites | `npx js-yaml` (`YAML_OK`) |
| `.github/workflows/release.yml` | Tag/manual multi-registry release pipeline | Jobs: `github-release`, `publish-npm`, `publish-pypi` (`ubuntu-latest`, `macos-latest`, `windows-latest`), `publish-vscode` (OIDC Trusted Publishing), `publish-openvsx`, `publish-crates` (`secure-my-env-core` + `secure-my-env-cli`) | Secret/OIDC gated per publish job | `YAML_OK` |
| `assets/logo.png` | Transparent 3D padlock brand logo (`512x512` RGBA PNG) | Amber-yellow padlock body, white shackle, royal-blue `****` pill badge on transparent canvas | Embedded in `README.md` | PIL dimension & format check (`(512, 512) PNG`) |
| `assets/favicon.png` | Web/docs transparent PNG favicon (`64x64` RGBA PNG) | Resized brand padlock + `****` badge | Derived from brand logo | PIL dimension & format check (`(64, 64) PNG`) |
| `assets/favicon.ico` | Multi-resolution `.ico` favicon (`16x16`–`64x64`) | Embedded `16x16`, `32x32`, `48x48`, `64x64` RGBA icon frames | Derived from brand logo | PIL ICO size verification |
| `assets/showcase.svg` | Light-mode GitHub showcase preview graphic | `1200x640` SVG depicting light/white-mode `SecureMyEnv` IDE Sidebar (`Push` / `Pull` / `Push Pasted Secrets`) + `secure-my-env` Terminal `push`/`pull` side-by-side | Embedded in `README.md` | XML parse check (`SVGS_AND_IMAGES_OK`) |

### Rust Workspace Crates (`crates/`)

| File | Purpose | Exports / Signatures / Config | Internal & External Dependencies | Verification / Coverage |
| :--- | :--- | :--- | :--- | :--- |
| `crates/secure-my-env-core/Cargo.toml` | Core library crate manifest | Package `secure-my-env-core` (inherits workspace metadata) | `aes-gcm`, `argon2`, `rand`, `zeroize`, `thiserror` via workspace | `cargo test -p secure-my-env-core`; `cargo clippy --workspace --all-targets` |
| `crates/secure-my-env-core/src/lib.rs` | Core library root module, facade & re-exports | `push`, `pull`, `pack`, `unpack`, `encrypt`, `decrypt`, `parse_env`, `normalize_pasted_env`, `diff_env`, `merge_env`, `ensure_gitignore_rules`, `EnvDocument`, `EnvLine`, `MergeStrategy`, `KeyConflict`, `EnvDiff`, `MergeResult`, `GitignoreUpdate`, `REQUIRED_RULES`, `SecureMyEnvError`, `Zeroizing`, `VERSION`, `PASSPHRASE_TIP` | Internal: `crypto`, `error`, `format`, `gitignore`, `merge`, `parser`; External: `zeroize::Zeroizing` | 2 end-to-end integration tests (`full_round_trip_pack_unpack_merge_and_gitignore`, `pack_normalizes_single_line_pasted_input_end_to_end`) + `cargo test --workspace` (`23/23` core tests) |
| `crates/secure-my-env-core/src/error.rs` | Core library error taxonomy | `pub enum SecureMyEnvError` (`EmptyPassphrase`, `InvalidHeader`, `UnsupportedVersion(u8)`, `TruncatedPayload`, `DecryptionFailed`, `InvalidUtf8`, `CryptoError(String)`, `ParseError(String)`) | External: `thiserror::Error` | Exercised by unit tests in `format.rs` and `crypto.rs` |
| `crates/secure-my-env-core/src/format.rs` | `.env.enc` v1 binary envelope codec (pure, no `std::fs`) | `MAGIC` (`b"SMYENV1\0"`), `VERSION_V1`, `SALT_LEN`, `NONCE_LEN`, `HEADER_LEN`, `TAG_LEN`, `MIN_FILE_LEN`, `pub struct DecodedEnvelope<'a>`, `pub fn build_header_aad`, `pub fn encode_envelope`, `pub fn decode_envelope` | Internal: `error::SecureMyEnvError` | 4 unit tests (`encode_and_decode_round_trip`, `rejects_bad_magic_bytes`, `rejects_unsupported_version`, `rejects_truncated_payload`) |
| `crates/secure-my-env-core/src/crypto.rs` | Pure Argon2id + AES-256-GCM encrypt/decrypt engine | `pub fn encrypt(plaintext: &str, passphrase: &str) -> Result<Vec<u8>, SecureMyEnvError>`, `pub fn decrypt(data: &[u8], passphrase: &str) -> Result<Zeroizing<String>, SecureMyEnvError>` | Internal: `error`, `format`; External: `aes_gcm`, `argon2`, `rand::rngs::SysRng`, `zeroize::Zeroizing` | 7 unit tests (round-trip unicode & empty, distinct ciphertexts, wrong passphrase, tampered AAD/nonce/ciphertext, malformed envelopes, invalid UTF-8) |
| `crates/secure-my-env-core/src/parser.rs` | Lossless `.env` AST parser & pasted-input normalizer (pure) | `EnvLine`, `EnvDocument` (`get`, `keys`, `to_env_string`), `parse_env`, `normalize_pasted_env` | `std::collections::HashSet` | 4 unit tests (comments/exports/quotes/inline `#`, multi-line values, pasted/CRLF normalization, malformed lines) |
| `crates/secure-my-env-core/src/merge.rs` | Key-level `.env` diff & merge engine (pure) | `MergeStrategy` (`Overwrite`, `MergeAddNewOnly`, `Skip`), `KeyConflict`, `EnvDiff`, `MergeResult`, `diff_env`, `merge_env` | Internal: `parser::parse_env`; `std::collections::HashSet` | 3 unit tests (added/unchanged/conflicting diff, `MergeAddNewOnly` comment/override preservation, `Overwrite`/`Skip`/identical) |
| `crates/secure-my-env-core/src/gitignore.rs` | Pure `.gitignore` auto-guard helper | `REQUIRED_RULES`, `GitignoreUpdate`, `ensure_gitignore_rules` (`SECTION_HEADER = "# secure-my-env"`) | `std::collections::HashSet` | 3 unit tests (missing/empty creation, partial append preserving existing lines, idempotency) |
| `crates/secure-my-env-cli/Cargo.toml` | CLI binary crate manifest | Package `secure-my-env-cli`, `[[bin]] name = "secure-my-env"` -> `src/main.rs`, `secure-my-env-core` (`version = "0.1.0"`) | Internal: `secure-my-env-core`; External: `clap`, `dialoguer`, `rpassword` | `cargo test --workspace`; `cargo clippy --workspace --all-targets -- -D warnings` |
| `crates/secure-my-env-cli/src/main.rs` | CLI `clap` derive router & entrypoint | `Cli` (`name = "secure-my-env"`), `Commands` (`Push` with alias `pack`, `Pull` with alias `unpack`), `run`, `main()` | Internal: `commands`, `secure_my_env_core::VERSION`; External: `clap` | 2 unit tests (`verify_clap_cli_definition`, `parses_push_pull_and_legacy_pack_unpack_aliases`) |
| `crates/secure-my-env-cli/src/commands.rs` | Interactive `push` and `pull` command handlers (`pack`/`unpack` aliases) | `PushArgs`, `PullArgs`, `CliStrategy`, `run_push`, `run_pull`, `.env`/`.env.local` detection, Git `"Pushed"` sync (`--no-git`), `Password` prompt helpers | Internal: `secure_my_env_core::{push, pull, parse_env, normalize_pasted_env, diff_env, merge_env, ensure_gitignore_rules, MergeStrategy, Zeroizing}`; External: `clap`, `dialoguer`, `rpassword` | 3 unit tests (`push_file_and_pull_round_trip_with_gitignore_guard`, `push_inline_paste_and_pull_merge_overwrite_skip_strategies`, `pull_errors_cleanly_when_encrypted_file_is_missing`) |
| `crates/secure-my-env-cli/tests/cli_integration.rs` | End-to-end binary integration test suite (`secure-my-env`) | 6 process-level integration tests via `std::process::Command` + `CARGO_BIN_EXE_secure-my-env` | Invokes compiled `secure-my-env` binary across isolated temp directories | 6 integration tests (`push_auto_reads_env_and_updates_gitignore`, `pull_into_clean_folder_and_legacy_pack_unpack_aliases`, `push_inline_paste_works_without_local_env_file`, `pull_merge_overwrite_and_skip_strategies_behave_accurately`, `pull_with_wrong_passphrase_exits_nonzero_without_modifying_local_env`, `password_env_flag_pushes_and_pulls_without_cli_secret_arg`) |
| `crates/secure-my-env-wasm/Cargo.toml` | WASM bridge crate manifest | Package `secure-my-env-wasm`, `[lib] crate-type = ["cdylib", "rlib"]`, `wasm32` `getrandom` `wasm_js` feature | Internal: `secure-my-env-core`; External: `wasm-bindgen`, `serde`, `serde_json`, `getrandom` (`wasm_js` on `wasm32`) | `wasm-pack build --target nodejs`; `cargo test --workspace`; `cargo clippy` |
| `crates/secure-my-env-wasm/src/lib.rs` | WASM exports root module & JSON bridge | `#[wasm_bindgen]` exports: `version`, `passphrase_tip`, `normalize_pasted`, `push_env`, `pull_env`, `pack_env`, `unpack_env`, `diff_env_json`, `merge_env_json`, `ensure_gitignore_json` | Internal: `secure_my_env_core`; External: `wasm_bindgen`, `serde`, `serde_json` | 4 native unit tests (`parses_valid_and_invalid_strategies`, `serializes_diff_and_merge_json_shapes`, `serializes_gitignore_update_json_shape`, `pure_version_tip_and_normalize_helpers_work`) |

### Platform Packages (`packages/`)

| File | Purpose | Exports / Key Config | Internal & External Dependencies | Verification / Coverage |
| :--- | :--- | :--- | :--- | :--- |
| `packages/node/package.json` | NPM CLI & library manifest (`secure-my-env`) | `"name": "secure-my-env"` (`0.2.0`), `"author": "Incode BD <contact@incodebd.com>"`, `"license": "MIT"`, `"main": "./src/index.js"`, `"types": "./src/index.d.ts"`, `"bin": { "secure-my-env": "bin/secure-my-env.js" }`, repo object, `build:wasm` removes `pkg/.gitignore` | Targets `crates/secure-my-env-wasm` via `wasm-pack --target nodejs`; runtime `node >= 18.0.0`, zero npm runtime deps | JSON check; `npm run build:wasm`; `npm test` (`9/9`); `npm pack --dry-run` |
| `packages/node/.npmignore` | NPM tarball ignore overrides | Excludes `tests/` and `pkg/.gitignore` while overriding root `.gitignore` `pkg/` rule so `pkg/` WASM files ship in npm tarball | Used by `npm pack` / `npm publish` | Verified via `npm pack --dry-run` |
| `packages/node/README.md` | NPM showcase README (`secure-my-env`) | Concise install, `push`/`pull` CLI & API usage, and security notes | Packaged in npm tarball alongside `src/` and `bin/` | Copy aligned with `push`/`pull` UX |
| `packages/node/src/index.js` | Zero-dep JS wrapper & file workflow API over WASM | `PASSPHRASE_TIP`, `version`, `normalizePasted`, `push`, `pull`, `pack`, `unpack`, `diffEnv`, `mergeEnv`, `ensureGitignore`, `countKeys`, `applyGitignoreGuard`, `pushFile`, `pullFile`, `packFile`, `unpackFile` | Loads `../pkg/secure_my_env_wasm.js` (`Run npm run build:wasm first` if missing); built-in `node:fs`, `node:path` | Exercised by `tests/node.test.mjs` (`Programmatic Node API` suite) |
| `packages/node/src/index.d.ts` | TypeScript declarations for `secure-my-env` Node API | `MergeStrategy`, `KeyConflict`, `EnvDiff`, `MergeResult`, `GitignoreUpdate`, `PushFileOptions`, `PullFileOptions` (`PackFileOptions` / `UnpackFileOptions` aliases), all function/const signatures | Mirrors `packages/node/src/index.js` | Verified against `src/index.js` exports |
| `packages/node/bin/secure-my-env.js` | Zero-dep Node CLI binary (`secure-my-env`) | `push [PASTE]` & `pull` CLI parity (plus `pack`/`unpack` aliases, `.env`/`.env.local` auto-detection, Git `"Pushed"` sync & `--no-git`, `--strategy`, `--password`, `--password-env`, `--no-gitignore`, `--help`, `--version`), `Password:` masked prompt | Internal: `../src/index.js`; built-in `node:child_process`, `node:fs`, `node:path`, `node:readline` | Exercised by `tests/node.test.mjs` (`Node CLI` & `Cross-Compatibility` suites) |
| `packages/node/tests/node.test.mjs` | Node `node:test` API, CLI & Rust↔WASM parity suite | 9 tests across 3 suites (programmatic API, `.env.local` & CLI flags/strategies, bidirectional Rust CLI ↔ Node WASM parity) | Built-in `node:test`, `node:assert/strict`, `node:child_process`; invokes compiled `target/debug/secure-my-env` binary | `npm test` (`9 passed, 0 failed`) |
| `packages/python/pyproject.toml` | Python Maturin/PyO3 package manifest (`secure-my-env`) | `[build-system]` (`maturin>=1.7,<2.0`), `[project]` (`name = "secure-my-env"`, `version = "0.2.0"`, `authors = [{ name = "Incode BD", email = "contact@incodebd.com" }]`, `requires-python = ">=3.9"`), `[project.scripts]` (`secure-my-env = "secure_my_env.cli:main"`), `[tool.maturin]` (`bindings = "pyo3"`, `python-source = "python"`, `module-name = "secure_my_env._native"`, `manifest-path = "Cargo.toml"`) | Built via `maturin` + `pyo3` (`0.30.1`) | `maturin develop` (`secure_my_env-0.2.0-cp39-abi3-win_amd64.whl`) |
| `packages/python/Cargo.toml` | Standalone PyO3 Rust crate manifest (`secure_my_env_py`) | `[lib] name = "_native"`, `version = "0.2.0"`, `crate-type = ["cdylib"]`, excluded from root workspace | Internal: `secure-my-env-core`; External: `pyo3 0.30.1` (`extension-module`, `abi3-py39`) | `maturin develop`; `cargo clippy --manifest-path packages/python/Cargo.toml --all-targets -- -D warnings` |
| `packages/python/Cargo.lock` | Locked Cargo dependency graph for `secure_my_env_py` | Resolved dependency graph for PyO3 build | Generated by Cargo / Maturin | Maintained by Cargo |
| `packages/python/src/lib.rs` | PyO3 native extension module (`secure_my_env._native`) | `version`, `passphrase_tip`, `normalize_pasted`, `push_env`, `pull_env`, `pack_env`, `unpack_env`, `diff_env`, `merge_env`, `ensure_gitignore`, `_native` `#[pymodule]` | Internal: `secure_my_env_core`; External: `pyo3` (`PyBytes`, `PyDict`, `PyValueError`) | Exercised by `tests/test_python.py` (`6/6` passed) |
| `packages/python/python/secure_my_env/__init__.py` | Python library API wrapping `secure_my_env._native` | `VERSION`, `__version__`, `PASSPHRASE_TIP`, `normalize_pasted`, `push`, `pull`, `pack`, `unpack`, `diff_env`, `merge_env`, `ensure_gitignore`, `count_keys`, `apply_gitignore_guard`, `push_file`, `pull_file`, `pack_file`, `unpack_file` | Internal: `._native`; stdlib `pathlib`, `typing` | Exercised by `tests/test_python.py` (`TestPythonApi`) |
| `packages/python/python/secure_my_env/cli.py` | Zero-dep Python CLI matching Rust & Node parity | `main()`, `argparse` `push [paste]` & `pull` subcommands (`.env`/`.env.local` auto-detection, Git `"Pushed"` sync & `--no-git`, `pack`/`unpack` aliases, `--strategy`, `--password`, `--password-env`, `--no-gitignore`, `--version`), `Password:` prompt | Internal: `secure_my_env` package; stdlib `argparse`, `getpass`, `os`, `pathlib`, `subprocess`, `sys` | Exercised by `tests/test_python.py` (`TestPythonCli` & `TestCrossCompatibilityRustAndPython`) |
| `packages/python/python/secure_my_env/__main__.py` | Python module execution entrypoint | Runs `secure_my_env.cli:main()` for `python -m secure_my_env` | Internal: `.cli.main` | Exercised by `tests/test_python.py` (`python -m secure_my_env`) |
| `packages/python/tests/test_python.py` | Python `unittest` API, CLI & Rust↔PyO3 parity suite | 6 tests across `TestPythonApi`, `TestPythonCli`, and `TestCrossCompatibilityRustAndPython` (bidirectional Rust CLI ↔ Python PyO3 parity) | Stdlib `unittest`, `subprocess`, `tempfile`; invokes `target/debug/secure-my-env` | `python -m unittest discover -s tests -v` (`Ran 6 tests -> OK`) |
| `packages/vscode/package.json` | VS Code Extension manifest (`incodebd.secure-my-env`) | `"name": "secure-my-env"`, `"version": "0.2.0"`, `"displayName": "SecureMyEnv"`, `"publisher": "incodebd"`, `"author": { "name": "Incode BD", "email": "contact@incodebd.com" }`, `"license": "MIT"`, Activity Bar container `secure-my-env`, `secure-my-env.panel` view, commands (`secure-my-env.push`, `pushPaste`, `pull`, `quickMenu`), Explorer menus (`.env`, `.env.local`, `.env.enc`), `build:wasm` (`nodejs`), `esbuild`, `vsce` scripts | Targets `crates/secure-my-env-wasm` via `wasm-pack --target nodejs`; engine `vscode ^1.85.0`; devDeps only | JSON check; `npm run build:wasm`; `npm run typecheck`; `npm run build`; `npm test` (`8/8`); `npm run package` (`secure-my-env-0.2.0.vsix`: 9 files, `80.78 KB`) |
| `packages/vscode/README.md` | Marketplace & Open VSX extension README | `SecureMyEnv` feature overview (`Push` / `Pull`), command reference, security & compatibility notes | Packaged inside `.vsix` | Packaged via `vsce package --no-dependencies` |
| `packages/vscode/package-lock.json` | Locked npm dependency tree for VS Code extension devDependencies | Package name `secure-my-env` (`0.2.0`); exact resolved versions for `typescript`, `esbuild`, `@types/vscode`, `@types/node`, `@vscode/vsce` | Generated by `npm install` | Verified via `npm run typecheck`, `npm run build`, and `npm run package` |
| `packages/vscode/tsconfig.json` | Strict TypeScript compiler configuration | `commonjs`, `ES2022`, `strict`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns` | `typescript ^5.7.0` | `npm run typecheck` (`tsc --noEmit`, `exit 0`) |
| `packages/vscode/.vscodeignore` | VSIX packaging whitelist/ignore rules | Packages `dist/**`, `pkg/secure_my_env_wasm.js`, `pkg/secure_my_env_wasm_bg.wasm`, `media/**`; excludes `src/**`, `tests/**`, `node_modules/**`, `*.ts` | Used by `@vscode/vsce` | Verified in `secure-my-env-0.1.0.vsix` (`9 files, 72.88 KB`) |
| `packages/vscode/media/secure-my-env-icon.svg` | Activity Bar monochrome padlock + `****` pill SVG icon | `24x24` `currentColor` SVG vector silhouette matching brand logo | Referenced by `viewsContainers.activitybar` | Included in VSIX & XML checked |
| `packages/vscode/media/icon.png` | Marketplace / Open VSX 128x128 RGBA PNG icon | Crisp `128x128` transparent RGBA PNG matching `assets/logo.png` | Referenced by `package.json` `"icon"` | Included in VSIX & PIL checked |
| `packages/vscode/src/coreBridge.ts` | Typed TypeScript wrapper over `secure-my-env-wasm` (`nodejs`) | `PASSWORD_TIP`, `PASSPHRASE_TIP`, `version`, `normalizePasted`, `push`, `pull`, `pack`, `unpack`, `diffEnv`, `mergeEnv`, `ensureGitignore`, `countKeys`, TS interfaces | External WASM: `../pkg/secure_my_env_wasm.js` (`--external` in esbuild) | Exercised by `tests/vscode.test.mjs` |
| `packages/vscode/src/workspaceService.ts` | Pure VS-Code-independent workspace filesystem & Git sync service | `detectEnvFileName`, `hasGitRemote`, `syncPushToGit`, `syncPullFromGit`, `getWorkspaceStatus`, `pushFromFile`, `pushFromPaste`, `previewPull`, `applyPull` | Internal: `./coreBridge`; built-in `node:child_process`, `node:fs`, `node:path` | Exercised by `tests/vscode.test.mjs` (`6/6` service/bridge/git tests) |
| `packages/vscode/src/sidebarProvider.ts` | Light-mode Activity Bar sidebar Webview provider | `SecureMyEnvSidebarProvider` (`secure-my-env.panel`), crisp white/slate surface, rectangular `[.env] -> [.env.enc] -> [GitHub]` flow buttons, bold `Password Insight` callout, Paste Secrets drawer, strict nonce CSP, XSS escaping | Internal: `./commands`, `./coreBridge`, `./workspaceService`; built-in `node:crypto`; `vscode` API | Exercised by `tests/vscode.test.mjs` (CSP nonce + XSS escaping + `retainContextWhenHidden: false`) |
| `packages/vscode/src/commands.ts` | Interactive VS Code commands (`push`, `pushPaste`, `pull`, `quickMenu`) | `Password` InputBoxes, QuickPick handlers, and direct Git `"Pushed"` sync / conflict-free fetch for `secure-my-env.{push,pushPaste,pull,quickMenu}` | Internal: `./coreBridge`, `./workspaceService`; `vscode` API | `tsc --noEmit`; bundled in `dist/extension.js` (`47.1kb`) |
| `packages/vscode/src/extension.ts` | Extension host entrypoint & re-exports | `activate`, `deactivate` (Sidebar registration, Status Bar pill `$(lock) SecureMyEnv`, `FileSystemWatcher` on `.env`/`.env.local`/`.env.enc`/`.gitignore`, 4 command registrations) | Internal: `./commands`, `./sidebarProvider`, `./workspaceService`, `./coreBridge`; `vscode` API | Exercised by `tests/vscode.test.mjs` (`activate` command & 4-command registration assertions) |
| `packages/vscode/tests/vscode.test.mjs` | Node `node:test` suite for compiled VS Code extension bundle | 8 tests across 2 suites (`workspaceService`, `.env.local` & Git `"Pushed"` E2E sync, cross-compat with `packages/node`, `renderSidebarHtml` CSP/escaping, `activate` registration) | Built-in `node:test`, `node:assert/strict`, `node:module`; tests `dist/extension.js` + `packages/node/src/index.js` | `npm test` (`8 passed, 0 failed`) |

### Documentation (`documentation/`)

| File | Purpose | Key Sections / Contents | Internal References | Verification / Coverage |
| :--- | :--- | :--- | :--- | :--- |
| `documentation/about_project.md` | Full architecture & `.env.enc` spec | Ecosystem architecture, `.env.enc` v1 byte layout (`SMYENV1\0`), security model, workflows, full repository ASCII file tree | Workspace crates, platform packages | Tree checked against disk layout |
| `documentation/backlog.md` | Feature inventory, 5-sprint roadmap & icebox | Feature matrix, Sprint 1–5 checklist (all `[x]`), future icebox | All crates, packages, CI/CD targets | Roadmap aligned with `AGENTS.md` Rule 2 |
| `documentation/changelog.md` | Chronological log of repo updates & checks | Dated entries with commit SHAs, file summaries, and verification commands | All repository milestones | Updated per `AGENTS.md` Rule 2 |
| `documentation/codebase_map.md` | Graph-style repository context map (this file) | Mermaid dependency graph, crate/package summary table, complete file & symbol index | Every tracked file in repo | Regenerated per `AGENTS.md` Rule 2 |
