# envpack — Codebase Map

High-density architectural and file-level index of the `envpack` monorepo (excluding `target/`, `node_modules/`, and `.git/`).

---

## 1. System Dependency Graph

```mermaid
flowchart TD
    subgraph CoreModules["envpack-core Modules"]
        CORE["crates/envpack-core (lib)"]
        C_ERR["error.rs (EnvPackError)"]
        C_FMT["format.rs (.env.enc v1 codec)"]
        C_CRY["crypto.rs (Argon2id + AES-256-GCM)"]
        C_PAR["parser.rs (lossless .env AST)"]
        C_MRG["merge.rs (diff & merge engine)"]
        C_GIT["gitignore.rs (.gitignore guard)"]
    end

    subgraph WorkspaceCrates["Downstream Workspace Crates"]
        CLI["crates/envpack-cli (bin: envpack)"]
        CLI_CMD["commands.rs (pack, unpack, prompts)"]
        CLI_INT["tests/cli_integration.rs (E2E binary tests)"]
        WASM["crates/envpack-wasm (cdylib + rlib)"]
    end

    subgraph PlatformPackages["Platform Packages"]
        NODE["packages/node (npm: envpack-cli)"]
        NODE_API["src/index.js + index.d.ts"]
        NODE_CLI["bin/envpack.js (Node CLI)"]
        NODE_TST["tests/node.test.mjs (API + cross-compat)"]
        VSCODE["packages/vscode (VS Code Ext)"]
        VSC_EXT["src/extension.ts (activate + Status Bar)"]
        VSC_SB["src/sidebarProvider.ts (Webview + CSP)"]
        VSC_CMD["src/commands.ts (QuickPick + InputBox UX)"]
        VSC_SVC["src/workspaceService.ts (pure FS ops)"]
        VSC_BRG["src/coreBridge.ts (typed WASM wrapper)"]
        VSC_TST["tests/vscode.test.mjs (suite + cross-compat)"]
        PYTHON["packages/python (PyPI: envpack-cli)"]
        PY_NAT["src/lib.rs (PyO3 _native cdylib)"]
        PY_PKG["python/envpack/__init__.py (Python API)"]
        PY_CLI["python/envpack/cli.py (Python CLI)"]
        PY_TST["tests/test_python.py (unittest + parity)"]
    end

    subgraph Automation["CI/CD Workflows (.github/workflows)"]
        WF_CI["ci.yml (rust, node, vscode, python)"]
        WF_REL["release.yml (GitHub, npm, PyPI, VSIX, Cargo)"]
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
| `crates/envpack-core` | Rust library | `crates/envpack-core/src/lib.rs` | Sprint 1 complete (pure crypto, codec, parser, merge, gitignore) | Argon2id + AES-256-GCM crypto, `.env.enc` v1 container codec, lossless `.env` parser, diff/merge engine, `.gitignore` guard |
| `crates/envpack-cli` | Rust binary (`envpack`) | `crates/envpack-cli/src/main.rs` | Sprint 2 complete (CLI + E2E binary integration tests) | Native CLI for `pack`, `pack "<pasted>"`, `unpack`, passphrase UX, and merge prompts |
| `crates/envpack-wasm` | Rust WASM crate (`cdylib`, `rlib`) | `crates/envpack-wasm/src/lib.rs` | `wasm-bindgen` exports & `wasm32` build verified | `wasm-bindgen` bridge powering Node.js and VS Code targets |
| `packages/node` | NPM package (`envpack-cli`, bin `envpack`) | `packages/node/package.json` | Sprint 3 complete (CLI + JS/TS API + cross-compat tests) | Node CLI (`./bin/envpack.js`) and zero-dep JS/TS wrapper over `envpack-wasm` (`nodejs` target) |
| `packages/python` | Python package (`envpack-cli` / `import envpack`) | `packages/python/pyproject.toml` | PyO3 + Maturin implementation complete (API, CLI, tests, parity) | Native Python extension (`_native`), Python API, and `envpack` CLI powered by `envpack-core` |
| `packages/vscode` | VS Code extension (`envpack`) | `packages/vscode/package.json` | Sprint 4 complete (Sidebar webview, commands, tests, `.vsix` packaged) | One-click Activity Bar panel, Status Bar pill, Explorer menus, and `envpack.pack` / `envpack.packPaste` / `envpack.unpack` / `envpack.quickMenu` powered by `envpack-wasm` (`nodejs` target) |

---

## 3. Complete File & Module Index

### Root Configuration & Governance

| File | Purpose | Exports / Key Config | Internal & External Dependencies | Verification / Coverage |
| :--- | :--- | :--- | :--- | :--- |
| `Cargo.toml` | Root Cargo workspace manifest (`resolver = "2"`, `exclude = ["packages/python"]`) | Workspace members (`envpack-core`, `envpack-cli`, `envpack-wasm`), `[workspace.package]` (`0.1.0`, `edition = "2024"`, `rust-version = "1.85"`), `[workspace.dependencies]` | External crates: `aes-gcm 0.11.1`, `argon2 0.6.0`, `rand 0.10.4`, `zeroize 1.9.2`, `thiserror 2.0.21`, `clap 4.6.10`, `dialoguer 0.12.0`, `rpassword 7.5.5`, `wasm-bindgen 0.2.130` | `cargo test --workspace` (`38/38`); `tomllib` parse check |
| `Cargo.lock` | Locked dependency graph across workspace & WASM crates | Exact resolved package checksums & versions | Generated by Cargo from `Cargo.toml` | Maintained by Cargo |
| `.gitignore` | Git secret safety and build artifact exclusions | Ignores `.env`, `.env.*` (except `!.env.enc`, `!.env.example`), `target/`, `node_modules/`, `pkg/`, `dist/`, `out/`, `*.vsix`, `.venv/`, `__pycache__/`, `*.py[cod]`, `*.so`, `*.dylib`, `*.pdb`, `*.whl`, OS junk | Git | Verified with `git check-ignore` on secret, tracked, and artifact patterns |
| `AGENTS.md` | AI agent operational rules and module lock registry | Natural 2–5 word commits, mandatory doc sync, locked `envpack-core`, `envpack-cli`, `envpack-wasm`, `packages/node`, `packages/vscode`, `packages/python`, verification gate | Governs all workspace edits | Reviewed against repo policies |
| `LICENSE` | Open-source MIT license | `MIT License (Copyright (c) 2026 EnvPack)` | Referenced by root repo, `packages/node`, `packages/vscode` | Validated by file inspection |
| `README.md` | Visual GitHub showcase & quick-start | Centered hero (`packages/vscode/media/icon.png`), 7 Shields.io badges, `assets/preview.svg`, 5 feature bullets, `Quick Start`, collapsible `Tech Stack & Architecture` | Links to `documentation/about_project.md`, `documentation/backlog.md`, `assets/preview.svg` | Verified SVG/links |

### CI/CD Workflows & Showcase Assets (`.github/`, `assets/`)

| File | Purpose | Key Config / Contents | Dependencies / Targets | Verification / Coverage |
| :--- | :--- | :--- | :--- | :--- |
| `.github/workflows/ci.yml` | Multi-platform CI workflow | Jobs: `rust` (`ubuntu-latest`, `windows-latest`), `node`, `vscode`, `python` | Pre-builds `envpack` binary & WASM targets for parity suites | `npx js-yaml` (`YAML_OK`) |
| `.github/workflows/release.yml` | Tag/manual multi-registry release pipeline | Jobs: `github-release`, `publish-npm`, `publish-pypi` (`ubuntu-latest`, `macos-latest`, `windows-latest`), `publish-vscode`, `publish-openvsx`, `publish-crates` | Secret presence gated (`secrets.*` check per publish job) | `npx js-yaml` (`YAML_OK`) |
| `assets/preview.svg` | Dark-mode GitHub showcase preview graphic | `1200x630` SVG depicting IDE Sidebar + Terminal `pack`/`unpack` side-by-side | Embedded in `README.md` | XML parse check (`SVG_AND_JSON_OK`) |

### Rust Workspace Crates (`crates/`)

| File | Purpose | Exports / Signatures / Config | Internal & External Dependencies | Verification / Coverage |
| :--- | :--- | :--- | :--- | :--- |
| `crates/envpack-core/Cargo.toml` | Core library crate manifest | Package `envpack-core` (inherits workspace metadata) | `aes-gcm`, `argon2`, `rand`, `zeroize`, `thiserror` via workspace | `cargo test -p envpack-core`; `cargo clippy --workspace --all-targets` |
| `crates/envpack-core/src/lib.rs` | Core library root module, facade & re-exports | `pack`, `unpack`, `encrypt`, `decrypt`, `parse_env`, `normalize_pasted_env`, `diff_env`, `merge_env`, `ensure_gitignore_rules`, `EnvDocument`, `EnvLine`, `MergeStrategy`, `KeyConflict`, `EnvDiff`, `MergeResult`, `GitignoreUpdate`, `REQUIRED_RULES`, `EnvPackError`, `Zeroizing`, `VERSION`, `PASSPHRASE_TIP` | Internal: `crypto`, `error`, `format`, `gitignore`, `merge`, `parser`; External: `zeroize::Zeroizing` | 2 end-to-end integration tests (`full_round_trip_pack_unpack_merge_and_gitignore`, `pack_normalizes_single_line_pasted_input_end_to_end`) + `cargo test --workspace` |
| `crates/envpack-core/src/error.rs` | Core library error taxonomy | `pub enum EnvPackError` (`EmptyPassphrase`, `InvalidHeader`, `UnsupportedVersion(u8)`, `TruncatedPayload`, `DecryptionFailed`, `InvalidUtf8`, `CryptoError(String)`, `ParseError(String)`) | External: `thiserror::Error` | Exercised by unit tests in `format.rs` and `crypto.rs` |
| `crates/envpack-core/src/format.rs` | `.env.enc` v1 binary envelope codec (pure, no `std::fs`) | `MAGIC`, `VERSION_V1`, `SALT_LEN`, `NONCE_LEN`, `HEADER_LEN`, `TAG_LEN`, `MIN_FILE_LEN`, `pub struct DecodedEnvelope<'a>`, `pub fn build_header_aad`, `pub fn encode_envelope`, `pub fn decode_envelope` | Internal: `error::EnvPackError` | 4 unit tests (`encode_and_decode_round_trip`, `rejects_bad_magic_bytes`, `rejects_unsupported_version`, `rejects_truncated_payload`) |
| `crates/envpack-core/src/crypto.rs` | Pure Argon2id + AES-256-GCM encrypt/decrypt engine | `pub fn encrypt(plaintext: &str, passphrase: &str) -> Result<Vec<u8>, EnvPackError>`, `pub fn decrypt(data: &[u8], passphrase: &str) -> Result<Zeroizing<String>, EnvPackError>` | Internal: `error`, `format`; External: `aes_gcm`, `argon2`, `rand::rngs::SysRng`, `zeroize::Zeroizing` | 7 unit tests (round-trip unicode & empty, distinct ciphertexts, wrong passphrase, tampered AAD/nonce/ciphertext, malformed envelopes, invalid UTF-8) |
| `crates/envpack-core/src/parser.rs` | Lossless `.env` AST parser & pasted-input normalizer (pure) | `EnvLine`, `EnvDocument` (`get`, `keys`, `to_env_string`), `parse_env`, `normalize_pasted_env` | `std::collections::HashSet` | 4 unit tests (comments/exports/quotes/inline `#`, multi-line values, pasted/CRLF normalization, malformed lines) |
| `crates/envpack-core/src/merge.rs` | Key-level `.env` diff & merge engine (pure) | `MergeStrategy` (`Overwrite`, `MergeAddNewOnly`, `Skip`), `KeyConflict`, `EnvDiff`, `MergeResult`, `diff_env`, `merge_env` | Internal: `parser::parse_env`; `std::collections::HashSet` | 3 unit tests (added/unchanged/conflicting diff, `MergeAddNewOnly` comment/override preservation, `Overwrite`/`Skip`/identical) |
| `crates/envpack-core/src/gitignore.rs` | Pure `.gitignore` auto-guard helper | `REQUIRED_RULES`, `GitignoreUpdate`, `ensure_gitignore_rules` | `std::collections::HashSet` | 3 unit tests (missing/empty creation, partial append preserving existing lines, idempotency) |
| `crates/envpack-cli/Cargo.toml` | CLI binary crate manifest | Package `envpack-cli`, `[[bin]] name = "envpack"` -> `src/main.rs` | Internal: `envpack-core`; External: `clap`, `dialoguer`, `rpassword` | `cargo test --workspace`; `cargo clippy --workspace --all-targets -- -D warnings` |
| `crates/envpack-cli/src/main.rs` | CLI `clap` derive router & entrypoint | `Cli`, `Commands` (`Pack`, `Unpack`), `run`, `main()` | Internal: `commands`, `envpack_core::VERSION`; External: `clap` | 2 unit tests (`verify_clap_cli_definition`, `parses_pack_with_inline_paste_and_unpack_with_strategy`) |
| `crates/envpack-cli/src/commands.rs` | Interactive `pack` and `unpack` command handlers | `PackArgs`, `UnpackArgs`, `CliStrategy`, `run_pack`, `run_unpack`, passphrase/paste/merge/`.gitignore` guard helpers | Internal: `envpack_core::{pack, unpack, parse_env, normalize_pasted_env, diff_env, merge_env, ensure_gitignore_rules, MergeStrategy, PASSPHRASE_TIP, Zeroizing}`; External: `clap`, `dialoguer`, `rpassword` | 3 unit tests (`pack_file_and_unpack_round_trip_with_gitignore_guard`, `pack_inline_paste_and_unpack_merge_overwrite_skip_strategies`, `unpack_errors_cleanly_when_encrypted_file_is_missing`) |
| `crates/envpack-cli/tests/cli_integration.rs` | End-to-end binary integration test suite (`envpack`) | 6 process-level integration tests via `std::process::Command` + `CARGO_BIN_EXE_envpack` | Invokes compiled `envpack` binary across isolated temp directories | 6 integration tests (auto-read + `.gitignore`, inline paste without `.env`, clean unpack, `merge`/`overwrite`/`skip` strategies, wrong-passphrase safety, `--password-env`) |
| `crates/envpack-wasm/Cargo.toml` | WASM bridge crate manifest | Package `envpack-wasm`, `[lib] crate-type = ["cdylib", "rlib"]`, `wasm32` `getrandom` `wasm_js` feature | Internal: `envpack-core`; External: `wasm-bindgen`, `serde`, `serde_json`, `getrandom` (`wasm_js` on `wasm32`) | `cargo check -p envpack-wasm --target wasm32-unknown-unknown`; `wasm-pack build --target nodejs`; `cargo clippy` |
| `crates/envpack-wasm/src/lib.rs` | WASM exports root module & JSON bridge | `#[wasm_bindgen]` exports: `version`, `passphrase_tip`, `normalize_pasted`, `pack_env`, `unpack_env`, `diff_env_json`, `merge_env_json`, `ensure_gitignore_json` | Internal: `envpack_core`; External: `wasm_bindgen`, `serde`, `serde_json` | 4 native unit tests (`parses_valid_and_invalid_strategies`, `serializes_diff_and_merge_json_shapes`, `serializes_gitignore_update_json_shape`, `pure_version_tip_and_normalize_helpers_work`) + Node v26 WASM smoke test |

### Platform Packages (`packages/`)

| File | Purpose | Exports / Key Config | Internal & External Dependencies | Verification / Coverage |
| :--- | :--- | :--- | :--- | :--- |
| `packages/node/package.json` | NPM CLI & library manifest (`envpack-cli`) | `"name": "envpack-cli"`, `"license": "MIT"`, `"main": "./src/index.js"`, `"types": "./src/index.d.ts"`, `"bin": { "envpack": "./bin/envpack.js" }`, repo/homepage links, `"prepublishOnly"` copies `README.md` | Targets `crates/envpack-wasm` via `wasm-pack --target nodejs`; runtime `node >= 18.0.0`, zero npm runtime deps | JSON check; `npm run build:wasm`; `npm test` (`8/8` passed) |
| `packages/node/README.md` | NPM showcase README (`envpack-cli`) | Concise install, CLI/API usage, and security notes | Packaged in npm tarball alongside `src/` and `bin/` | File verified |
| `packages/node/src/index.js` | Zero-dep JS wrapper & file workflow API over WASM | `PASSPHRASE_TIP`, `version`, `normalizePasted`, `pack`, `unpack`, `diffEnv`, `mergeEnv`, `ensureGitignore`, `countKeys`, `applyGitignoreGuard`, `packFile`, `unpackFile` | Loads `../pkg/envpack_wasm.js` (`Run npm run build:wasm first` if missing); built-in `node:fs`, `node:path` | Exercised by `tests/node.test.mjs` (`Programmatic Node API` suite) |
| `packages/node/src/index.d.ts` | TypeScript declarations for `envpack` Node API | `MergeStrategy`, `KeyConflict`, `EnvDiff`, `MergeResult`, `GitignoreUpdate`, `PackFileOptions`, `UnpackFileOptions`, all function/const signatures | Mirrors `packages/node/src/index.js` | Verified against `src/index.js` exports |
| `packages/node/bin/envpack.js` | Zero-dep Node CLI binary (`envpack`) | `pack [PASTE]` & `unpack` CLI parity (`--input`, `--output`, `--strategy`, `--password`, `--password-env`, `--no-gitignore`, `--help`, `--version`), TTY `*` masked prompt, piped stdin fallback | Internal: `../src/index.js`; built-in `node:fs`, `node:path`, `node:readline` | Exercised by `tests/node.test.mjs` (`Node CLI` & `Cross-Compatibility` suites) |
| `packages/node/tests/node.test.mjs` | Node `node:test` API, CLI & Rust↔WASM parity suite | 8 tests across 3 suites (programmatic API, CLI flags/interactive paste/strategies, bidirectional Rust CLI ↔ Node WASM parity) | Built-in `node:test`, `node:assert/strict`, `node:child_process`; invokes compiled `target/debug/envpack` binary | `npm test` (`8 passed, 0 failed`) |
| `packages/python/pyproject.toml` | Python Maturin/PyO3 package manifest (`envpack-cli`) | `[build-system]` (`maturin>=1.7,<2.0`), `[project]` (`name = "envpack-cli"`, `requires-python = ">=3.9"`), `[project.scripts]` (`envpack = "envpack.cli:main"`), `[tool.maturin]` (`bindings = "pyo3"`, `python-source = "python"`, `module-name = "envpack._native"`, `manifest-path = "Cargo.toml"`) | Built via `maturin` + `pyo3` (`0.30.1`) | `maturin develop` (`envpack_cli-0.1.0-cp39-abi3-win_amd64.whl`) |
| `packages/python/Cargo.toml` | Standalone PyO3 Rust crate manifest (`envpack_py`) | `[lib] name = "_native"`, `crate-type = ["cdylib"]`, excluded from root workspace | Internal: `envpack-core`; External: `pyo3 0.30.1` (`extension-module`, `abi3-py39`) | `maturin develop`; `cargo clippy --manifest-path packages/python/Cargo.toml --all-targets -- -D warnings` |
| `packages/python/Cargo.lock` | Locked Cargo dependency graph for `envpack_py` | Resolved 49 crates for PyO3 build | Generated by Cargo / Maturin | Maintained by Cargo |
| `packages/python/src/lib.rs` | PyO3 native extension module (`envpack._native`) | `version`, `passphrase_tip`, `normalize_pasted`, `pack_env`, `unpack_env`, `diff_env`, `merge_env`, `ensure_gitignore`, `_native` `#[pymodule]` | Internal: `envpack_core`; External: `pyo3` (`PyBytes`, `PyDict`, `PyValueError`) | Exercised by `tests/test_python.py` (`6/6` passed) |
| `packages/python/python/envpack/__init__.py` | Python library API wrapping `envpack._native` | `VERSION`, `__version__`, `PASSPHRASE_TIP`, `normalize_pasted`, `pack`, `unpack`, `diff_env`, `merge_env`, `ensure_gitignore`, `count_keys`, `apply_gitignore_guard`, `pack_file`, `unpack_file` | Internal: `._native`; stdlib `pathlib`, `typing` | Exercised by `tests/test_python.py` (`TestPythonApi`) |
| `packages/python/python/envpack/cli.py` | Zero-dep Python CLI matching Rust & Node parity | `main()`, `_build_parser()`, `_run_pack()`, `_run_unpack()` (`pack [paste]`, `unpack`, `--strategy`, `--password`, `--password-env`, `--no-gitignore`, `--version`, TTY `getpass` + piped stdin fallback) | Internal: `envpack` package; stdlib `argparse`, `getpass`, `os`, `pathlib`, `sys` | Exercised by `tests/test_python.py` (`TestPythonCli` & `TestCrossCompatibilityRustAndPython`) |
| `packages/python/python/envpack/__main__.py` | Python module execution entrypoint | Runs `envpack.cli:main()` for `python -m envpack` | Internal: `.cli.main` | Exercised by `tests/test_python.py` (`python -m envpack`) |
| `packages/python/tests/test_python.py` | Python `unittest` API, CLI & Rust↔PyO3 parity suite | 6 tests across `TestPythonApi`, `TestPythonCli`, and `TestCrossCompatibilityRustAndPython` (bidirectional Rust CLI ↔ Python PyO3 parity) | Stdlib `unittest`, `subprocess`, `tempfile`; invokes `target/debug/envpack` | `python -m unittest discover -s tests -v` (`Ran 6 tests -> OK`) |
| `packages/vscode/package.json` | VS Code Extension manifest (`envpack`) | `"license": "MIT"`, repo/homepage links, Activity Bar container, `envpack.panel` view, commands (`envpack.pack`, `envpack.packPaste`, `envpack.unpack`, `envpack.quickMenu`), Explorer menus, `build:wasm` (`nodejs`), `esbuild`, `vsce` scripts | Targets `crates/envpack-wasm` via `wasm-pack --target nodejs`; engine `vscode ^1.85.0`; devDeps only | JSON check; `npm run build:wasm`; `npm run typecheck`; `npm run build`; `npm test` (`7/7`); `npm run package` |
| `packages/vscode/README.md` | Marketplace & Open VSX extension README | Feature overview, command reference, security & compatibility notes | Packaged inside `.vsix` | Packaged via `vsce package --no-dependencies` |
| `packages/vscode/package-lock.json` | Locked npm dependency tree for VS Code extension devDependencies | Exact resolved versions for `typescript`, `esbuild`, `@types/vscode`, `@types/node`, `@vscode/vsce` | Generated by `npm install` | Verified via `npm run typecheck`, `npm run build`, and `npm run package` |
| `packages/vscode/tsconfig.json` | Strict TypeScript compiler configuration | `commonjs`, `ES2022`, `strict`, `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns` | `typescript ^5.7.0` | `npm run typecheck` (`tsc --noEmit`, `exit 0`) |
| `packages/vscode/.vscodeignore` | VSIX packaging whitelist/ignore rules | Packages `dist/**`, `pkg/envpack_wasm.js`, `pkg/envpack_wasm_bg.wasm`, `media/**`; excludes `src/**`, `tests/**`, `node_modules/**`, `*.ts` | Used by `@vscode/vsce` | Verified in `envpack-0.1.0.vsix` (`9 files, 65.28 KB`) |
| `packages/vscode/media/envpack-icon.svg` | Activity Bar monochrome shield/lock SVG icon | `24x24` `currentColor` SVG vector icon | Referenced by `viewsContainers.activitybar` | Included in VSIX |
| `packages/vscode/media/icon.png` | Marketplace / Open VSX 128x128 RGBA PNG icon | Generated 128x128 shield+padlock PNG (`1904` bytes) | Referenced by `package.json` `"icon"` | Included in VSIX |
| `packages/vscode/src/coreBridge.ts` | Typed TypeScript wrapper over `envpack-wasm` (`nodejs`) | `PASSPHRASE_TIP`, `version`, `normalizePasted`, `pack`, `unpack`, `diffEnv`, `mergeEnv`, `ensureGitignore`, `countKeys`, TS interfaces | External WASM: `../pkg/envpack_wasm.js` (`--external` in esbuild) | Exercised by `tests/vscode.test.mjs` |
| `packages/vscode/src/workspaceService.ts` | Pure VS-Code-independent workspace filesystem service | `getWorkspaceStatus`, `packFromFile`, `packFromPaste`, `previewUnpack`, `applyUnpack` | Internal: `./coreBridge`; built-in `node:fs`, `node:path` | Exercised by `tests/vscode.test.mjs` (`5/5` service/bridge tests) |
| `packages/vscode/src/sidebarProvider.ts` | Theme-native Activity Bar sidebar Webview provider | `EnvPackSidebarProvider` (`envpack.panel`), `renderSidebarHtml`, `escapeHtml` (strict 16-byte nonce CSP, VS Code CSS vars, paste fallback drawer, inline feedback) | Internal: `./commands`, `./coreBridge`, `./workspaceService`; built-in `node:crypto`; `vscode` API | Exercised by `tests/vscode.test.mjs` (CSP nonce + XSS escaping + `retainContextWhenHidden: false`) |
| `packages/vscode/src/commands.ts` | Interactive VS Code commands (`pack`, `packPaste`, `unpack`, `quickMenu`) | `resolveWorkspaceDir`, `packCommand`, `packPasteCommand`, `unpackCommand`, `quickMenuCommand`, `CommandOutcome` | Internal: `./coreBridge`, `./workspaceService`; `vscode` API | `tsc --noEmit`; bundled in `dist/extension.js` (`33.2kb`) |
| `packages/vscode/src/extension.ts` | Extension host entrypoint & re-exports | `activate`, `deactivate` (Sidebar registration, Status Bar pill `$(lock) EnvPack`, `FileSystemWatcher` on `.env`/`.env.enc`/`.gitignore`, command registration) | Internal: `./commands`, `./sidebarProvider`, `./workspaceService`, `./coreBridge`; `vscode` API | Exercised by `tests/vscode.test.mjs` (`activate` command & webview assertions) |
| `packages/vscode/tests/vscode.test.mjs` | Node `node:test` suite for compiled VS Code extension bundle | 7 tests across 2 suites (`workspaceService` & `coreBridge`, cross-compat with `packages/node`, `renderSidebarHtml` CSP/escaping, `activate` registration) | Built-in `node:test`, `node:assert/strict`, `node:module`; tests `dist/extension.js` + `packages/node/src/index.js` | `npm test` (`7 passed, 0 failed`) |

### Documentation (`documentation/`)

| File | Purpose | Key Sections / Contents | Internal References | Verification / Coverage |
| :--- | :--- | :--- | :--- | :--- |
| `documentation/about_project.md` | Full architecture & `.env.enc` spec | Ecosystem architecture, `.env.enc` v1 byte layout, security model, workflows, full repository ASCII file tree | Workspace crates, platform packages | Tree checked against disk layout |
| `documentation/backlog.md` | Feature inventory, 5-sprint roadmap & icebox | Feature matrix, Sprint 1–5 checklist (all `[x]`), future icebox | All crates, packages, CI/CD targets | Roadmap aligned with `AGENTS.md` Rule 2 |
| `documentation/changelog.md` | Chronological log of repo updates & checks | Dated entries with commit SHAs, file summaries, and verification commands | All repository milestones | Updated per `AGENTS.md` Rule 2 |
| `documentation/codebase_map.md` | Graph-style repository context map (this file) | Mermaid dependency graph, crate/package summary table, complete file & symbol index | Every tracked file in repo | Regenerated per `AGENTS.md` Rule 2 |
