# Changelog

All notable repository milestones, changes, fixes, and verification results are recorded chronologically here.

---

## 2026-12-10

### `v0.2.1` Unified Pull Availability, Scope Messaging & Encrypt-Then-Push Copy
- Enabled the **Pull** button in [packages/vscode/src/sidebarProvider.ts](packages/vscode/src/sidebarProvider.ts) whenever any workspace folder is open (even after local `.env.enc` deletion) and added a clear inline note confirming Pull fetches and decrypts **only `.env.enc`** while leaving all other repository code untouched.
- Added `origin/<branch>` / `origin/HEAD` fallback in `syncPullFromGit` across [packages/vscode/src/workspaceService.ts](packages/vscode/src/workspaceService.ts), [packages/node/bin/secure-my-env.js](packages/node/bin/secure-my-env.js), [crates/secure-my-env-cli/src/commands.rs](crates/secure-my-env-cli/src/commands.rs), and [packages/python/python/secure_my_env/cli.py](packages/python/python/secure_my_env/cli.py) when no upstream tracking branch is configured, plus explicit *"Pulled only .env.enc from GitHub (other code untouched)"* messaging.
- Updated `push` confirmation copy across [packages/vscode/src/commands.ts](packages/vscode/src/commands.ts) and all 3 CLIs to state *"Encrypted ... into `.env.enc`, then pushed to GitHub"* so local encryption precedes remote push clarity.
- Added deleted-local-`.env.enc` recovery assertion in [packages/vscode/tests/vscode.test.mjs](packages/vscode/tests/vscode.test.mjs), bumped all package versions uniformly to **`0.2.1`** per **Rule 5**, and synced [documentation/codebase_map.md](documentation/codebase_map.md).
- **Checks:** `cargo test --workspace` (`38 passed, 0 failed`), `cargo clippy --workspace --all-targets -- -D warnings` (`0 warnings`), `packages/node` `build:wasm` + `npm test` (`9 passed, 0 failed`) + `npm pack --dry-run` (`10 files, 62.4 kB`), `packages/vscode` `build:wasm` + `typecheck` + `build` (`dist/extension.js` `48.4kb`) + `npm test` (`8 passed, 0 failed`) + `vsce package` (`secure-my-env-0.2.1.vsix`: 9 files, `81 KB`), and `packages/python` `maturin develop` (`0.2.1` wheel) + `unittest` (`Ran 6 tests -> OK`) + `cargo clippy` (`0 warnings`).

---

## 2026-12-09

### Unified Release Governance Rule & `v0.2.0` Live Public E2E Verification
- Added **Rule 5 — Unified Version Releases** to [AGENTS.md](AGENTS.md) requiring agents to bump all monorepo manifests together and push the matching `vX.Y.Z` tag so GitHub Releases and all 5 registries update simultaneously.
- Tagged and pushed `v0.2.0` (`https://github.com/inbox-hasibur/secure-my-env/releases/tag/v0.2.0`) and synced [documentation/codebase_map.md](documentation/codebase_map.md).
- **Checks:** Live `v0.2.0` public-user E2E verification (`V020_ALL_LIVE_TESTS_OK`): `npx secure-my-env@0.2.0 push` on `.env.local` with 15 dirty files created commit `"Pushed"` while preserving all 15 dirty files (`DIRTY_FILES_LEFT=15`), and `pip install secure-my-env==0.2.0` + `cargo install secure-my-env-cli --version 0.2.0` both fetched and decrypted `.env.enc` across fresh clones cleanly.

---

## 2026-12-06

### `v0.2.0` Real-World UX Upgrade: `.env.local`, Git `"Pushed"` Sync, `Password` Insight & Visual Flow Buttons
- Added automatic `.env` / `.env.local` detection (`Next.js` / `Vite` compatibility) across [packages/vscode/src/workspaceService.ts](packages/vscode/src/workspaceService.ts), [packages/node/bin/secure-my-env.js](packages/node/bin/secure-my-env.js), [crates/secure-my-env-cli/src/commands.rs](crates/secure-my-env-cli/src/commands.rs), and [packages/python/python/secure_my_env/cli.py](packages/python/python/secure_my_env/cli.py), plus Explorer context menu support for `.env.local` in [packages/vscode/package.json](packages/vscode/package.json) and `FileSystemWatcher` in [packages/vscode/src/extension.ts](packages/vscode/src/extension.ts).
- Integrated clean, zero-conflict Git sync: `push` automatically stages/commits ONLY `.env.enc` and `.gitignore` (`git commit --only -m "Pushed"`) and pushes to the remote while leaving all other dirty/staged code untouched; `pull` quietly runs `git fetch` and updates `.env.enc` from upstream without touching code files (CLI `--no-git` flag supported).
- Renamed user-facing `"Passphrase"` prompts to **`"Password"`** with highlighted **`Password Insight`** copy across [packages/vscode/src/coreBridge.ts](packages/vscode/src/coreBridge.ts), [packages/vscode/src/commands.ts](packages/vscode/src/commands.ts), [packages/vscode/src/sidebarProvider.ts](packages/vscode/src/sidebarProvider.ts), and all 3 CLIs.
- Redesigned [packages/vscode/src/sidebarProvider.ts](packages/vscode/src/sidebarProvider.ts) action buttons with rectangular `[.env] -> [.env.enc] -> [GitHub]` / `[GitHub] -> [.env.enc] -> [.env]` visual flow chips and an amber `Password Insight` callout, and synced [assets/showcase.svg](assets/showcase.svg).
- Bumped all crates/packages uniformly to **`0.2.0`** ([Cargo.toml](Cargo.toml), [crates/secure-my-env-cli/Cargo.toml](crates/secure-my-env-cli/Cargo.toml), [packages/node/package.json](packages/node/package.json), [packages/python/Cargo.toml](packages/python/Cargo.toml), [packages/python/pyproject.toml](packages/python/pyproject.toml), [packages/vscode/package.json](packages/vscode/package.json), [packages/vscode/package-lock.json](packages/vscode/package-lock.json)).
- Synced [documentation/about_project.md](documentation/about_project.md) and [documentation/codebase_map.md](documentation/codebase_map.md).
- **Checks:** `cargo test --workspace` (`38 passed, 0 failed`), `cargo clippy --workspace --all-targets -- -D warnings` (`0 warnings`), `packages/node` `npm.cmd run build:wasm` + `npm.cmd test` (`9 passed, 0 failed`) + `npm.cmd pack --dry-run` (`10 files, 62.1 kB`), `packages/vscode` `npm.cmd run build:wasm` + `typecheck` + `build` (`dist/extension.js` `47.1kb`) + `npm.cmd test` (`8 passed, 0 failed`) + `vsce package --no-dependencies` (`secure-my-env-0.2.0.vsix`: 9 files, `80.78 KB`), `packages/python` `maturin develop` (`secure_my_env-0.2.0-cp39-abi3-win_amd64.whl`) + `unittest` (`Ran 6 tests -> OK`), and XML parse check on [assets/showcase.svg](assets/showcase.svg) (`ALL_CHECKS_OK`).

### Fix npm Tarball Missing `pkg/` WASM Bundle (`0.1.1`) & Public Registry Verification
- Verified published `0.1.0` packages as a public user: **PyPI** (`pip install secure-my-env==0.1.0` + `push`) and **crates.io** (`cargo install secure-my-env-cli --version 0.1.0` + `pull` cross-compat) passed end-to-end; **VS Code Marketplace** (`HTTP 200`) and **Open VSX** (`downloadable=True`) live with `pkg/` inside `.vsix`.
- Caught missing `pkg/` WASM files in `secure-my-env@0.1.0` on **npm** caused by `wasm-pack` generating `pkg/.gitignore` (`*`) and root `.gitignore` ignoring `pkg/`.
- Fixed [packages/node/package.json](packages/node/package.json) (`version` bumped to `0.1.1`, `build:wasm` removes `pkg/.gitignore`, normalized `bin` and `repository` object, kept Node-specific `README.md` in `prepublishOnly`) and added [packages/node/.npmignore](packages/node/.npmignore).
- Synced [documentation/about_project.md](documentation/about_project.md) and [documentation/codebase_map.md](documentation/codebase_map.md).
- **Checks:** Public E2E test (`PYPI_AND_CRATES_PUBLIC_OK`), `packages/node` `npm.cmd run build:wasm`, `npm.cmd test` (`8 passed, 0 failed`), and `npm.cmd pack --dry-run` (`10 files, 60.8 kB`, including `pkg/secure_my_env_wasm_bg.wasm` and `pkg/secure_my_env_wasm.js`).

### Remove Unsupported `--release` Flag from `maturin publish`
- Removed `--release` from `publish-pypi` `args` in [.github/workflows/release.yml](.github/workflows/release.yml) because `maturin publish` (`v1.16.0`) builds release artifacts by default and rejects `--release`.
- **Checks:** `npx.cmd --yes js-yaml .github/workflows/release.yml` (`YAML_OK`).

### Fix PyPI `maturin publish` Command & Release Idempotency
- Switched `publish-pypi` in [.github/workflows/release.yml](.github/workflows/release.yml) from `command: upload` (which expected pre-built files and exited 0 without uploading) to `command: publish` with `manylinux: "2_28"` on Linux and `--non-interactive --skip-existing --release` across Linux, macOS, and Windows.
- Added idempotent already-published version checks for `publish-npm`, `publish-vscode` (`--skip-duplicate`), `publish-openvsx`, and `publish-crates` so re-running `Release` skips already-live versions cleanly.
- **Checks:** `npx.cmd --yes js-yaml .github/workflows/release.yml` (`YAML_OK`).

### Fix Ubuntu PyPI `maturin upload` Arguments
- Removed unsupported `--manylinux 2_28 --sdist` flags from `publish-pypi` (`ubuntu-latest`) in [.github/workflows/release.yml](.github/workflows/release.yml) so `maturin upload` matches `macos-latest` and `windows-latest`.
- **Checks:** `npx.cmd --yes js-yaml .github/workflows/release.yml` (`YAML_OK`).

### VS Code Marketplace OIDC Trusted Publishing
- Updated `publish-vscode` in [.github/workflows/release.yml](.github/workflows/release.yml) to use GitHub OIDC Trusted Publishing (`permissions: contents: read, id-token: write` and `npx --yes @vscode/vsce@^4 publish --oidc --no-dependencies`), removing the Azure DevOps `VSCE_PAT` dependency.
- Synced [documentation/codebase_map.md](documentation/codebase_map.md).
- **Checks:** `npx.cmd --yes @vscode/vsce@^4 --version` (`4.1.1`) and YAML syntax check (`YAML_OK`).

### Light-Mode Showcase Terminal & `crates.io` Publish Version Fix
- Updated the right-hand terminal panel in [assets/showcase.svg](assets/showcase.svg) to crisp light/white mode (`#ffffff` background, `#f8fafc` window chrome, high-contrast slate/blue/emerald terminal output) to match the light-mode IDE sidebar.
- Added explicit `version = "0.1.0"` alongside `path = "../secure-my-env-core"` in [crates/secure-my-env-cli/Cargo.toml](crates/secure-my-env-cli/Cargo.toml) so `cargo package` / `cargo publish -p secure-my-env-cli` satisfies crates.io dependency version requirements.
- Synced [documentation/codebase_map.md](documentation/codebase_map.md).
- **Checks:** `cargo package -p secure-my-env-core --allow-dirty` (`Packaged 11 files, 14.7KiB compressed`), `cargo test --workspace` (`38 passed, 0 failed`), `cargo clippy --workspace --all-targets -- -D warnings` (`0 warnings`), and XML parse check on [assets/showcase.svg](assets/showcase.svg) (`SHOWCASE_SVG_XML_OK`).

### Brand Logo, Favicon & Light-Mode Extension UI Refresh
- Replaced brand logo and icon assets using the new 3D amber-yellow/blue `****` padlock icon: generated centered transparent [assets/logo.png](assets/logo.png) (`512x512`), [assets/favicon.png](assets/favicon.png) (`64x64`), multi-size [assets/favicon.ico](assets/favicon.ico) (`16x16`–`64x64`), and [packages/vscode/media/icon.png](packages/vscode/media/icon.png) (`128x128`), and updated [packages/vscode/media/secure-my-env-icon.svg](packages/vscode/media/secure-my-env-icon.svg) to a matching monochrome Activity Bar silhouette (removed old `assets/logo.svg`).
- Redesigned [packages/vscode/src/sidebarProvider.ts](packages/vscode/src/sidebarProvider.ts) (`UNLOCK packages/vscode/src/**` authorized by user) into a crisp white/light-mode UI (`#ffffff` canvas, `#f8fafc` status/drawer cards, `#2563eb` primary & `#f59e0b` brand accents, pill status badges, brand header with `Argon2id` badge, and preserved nonce CSP + HTML escaping).
- Updated [assets/showcase.svg](assets/showcase.svg) (`1200x640`) to showcase the new light-mode IDE sidebar alongside the `secure-my-env` terminal workflow, and updated [README.md](README.md) hero logo to `assets/logo.png`.
- Synced [documentation/about_project.md](documentation/about_project.md) repository file tree and [documentation/codebase_map.md](documentation/codebase_map.md).
- **Checks:** `packages/vscode` `npm.cmd run build:wasm`, `npm.cmd ci`, `npm.cmd run typecheck` (`tsc --noEmit`), `npm.cmd run build` (`dist/extension.js` `38.1kb`), `npm.cmd test` (`7 passed, 0 failed`), `npx.cmd vsce package --no-dependencies` (`secure-my-env-0.1.0.vsix`: 9 files, `78.89 KB`), and Python XML/Pillow verification (`SVGS_AND_IMAGES_OK`).

---

## 2026-12-04

### Python CI Virtualenv Fix, Copy Alignment & `v0.1.0` Release Tag
- Fixed [.github/workflows/ci.yml](.github/workflows/ci.yml) `Python PyO3 & Maturin` job to create and activate `.venv` (`python -m venv .venv && source .venv/bin/activate`) before running `maturin develop`, resolving the Ubuntu runner virtualenv failure.
- Aligned remaining `push`/`pull` copy in [crates/secure-my-env-cli/Cargo.toml](crates/secure-my-env-cli/Cargo.toml), [packages/node/README.md](packages/node/README.md), and [packages/vscode/README.md](packages/vscode/README.md); synced [documentation/codebase_map.md](documentation/codebase_map.md) and prepared `v0.1.0` GitHub release tag.
- **Checks:** `cargo test --workspace` (`38 passed, 0 failed`), `cargo clippy --workspace --all-targets -- -D warnings` (`0 warnings`), `cargo clippy --manifest-path packages/python/Cargo.toml --all-targets -- -D warnings` (`0 warnings`), `packages/node` `npm run build:wasm` + `npm test` (`8 passed, 0 failed`), `packages/vscode` `npm ci` + `build:wasm` + `typecheck` + `build` + `npm test` (`7 passed, 0 failed`) + `vsce package` (`secure-my-env-0.1.0.vsix`: 9 files, `72.9 KB`), `npx js-yaml` on both workflows (`YAML_OK`), and `packages/python` `.venv` + `maturin develop` + `unittest` (`Ran 6 tests -> OK`).

### Clean Logo, Fixed Badges, Showcase SVG & `push` / `pull` UX Upgrade (`56a908d`)
- Designed clean transparent vector logo [assets/logo.svg](assets/logo.svg) and regenerated matching supersampled `128x128` transparent [packages/vscode/media/icon.png](packages/vscode/media/icon.png) (`8.96 KB`).
- Replaced cached `assets/preview.svg` with cache-busted [assets/showcase.svg](assets/showcase.svg) showing `SecureMyEnv` and `secure-my-env push` / `secure-my-env pull` workflows side-by-side.
- Fixed [README.md](README.md) Shields.io badges (`style=flat-square`, verified working `rust`, `webassembly`, `nodedotjs`, `python`, and `vscodium` icon slugs — replacing broken `visualstudiocode` and pipe characters).
- Upgraded primary commands from `pack`/`unpack` to **`push`/`pull`** (while preserving `pack`/`unpack` as backward-compatible aliases) across `crates/secure-my-env-core` (`push`, `pull`), `crates/secure-my-env-cli` (`Push`/`Pull` with `alias = "pack"/"unpack"`, `PushArgs`, `PullArgs`, `run_push`, `run_pull`), `crates/secure-my-env-wasm` (`push_env`, `pull_env`), `packages/node` (`push`, `pull`, `pushFile`, `pullFile`, `bin/secure-my-env.js`), `packages/python` (`push_env`, `pull_env`, `push`, `pull`, `push_file`, `pull_file`, `cli.py` `argparse` aliases), and `packages/vscode` (`secure-my-env.push`, `pushPaste`, `pull`, `quickMenu`, Sidebar UI buttons, notification messages).
- Restored files stranded during user's OneDrive -> `C:\Users\inbox\Documents\GitHub\envpack` relocation, ran `npm ci` in `packages/vscode`, synced `documentation/about_project.md`, `documentation/backlog.md`, and `documentation/codebase_map.md`, and re-locked all modules in `AGENTS.md`.
- **Checks:** `cargo test --workspace` (`38 passed, 0 failed`), `cargo clippy --workspace --all-targets -- -D warnings` (`0 warnings`), `packages/node` `npm run build:wasm` + `npm test` (`8 passed, 0 failed`), `packages/vscode` `npm ci` + `build:wasm` + `typecheck` + `build` + `npm test` (`7 passed, 0 failed`) + `vsce package` (`secure-my-env-0.1.0.vsix`: 9 files, `72.88 KB`), `packages/python` `maturin develop` (`secure_my_env-0.1.0-cp39-abi3-win_amd64.whl`) + `secure-my-env.exe --version` + `unittest` (`Ran 6 tests -> OK`), XML check (`SVGS_XML_OK`), and live HTTP `200 XML_OK` verification on all 7 Shields.io badges.

### Full Brand & Package Rename (`envpack` -> `secure-my-env` / `SecureMyEnv` / `Incode BD`) (`6a0b709`)
- Executed full rebrand across all crates, packages, tests, assets, CI/CD, and documentation after `UNLOCK ALL` permission:
  - Renamed workspace crates (`crates/envpack-core`, `crates/envpack-cli`, `crates/envpack-wasm` -> `crates/secure-my-env-core`, `crates/secure-my-env-cli`, `crates/secure-my-env-wasm`), binary name (`secure-my-env`), error type (`SecureMyEnvError`), `.gitignore` header (`# secure-my-env`), `.env.enc` v1 magic signature (`b"SMYENV1\0"`), and workspace `authors`/`repository` (`Incode BD <contact@incodebd.com>`, `https://github.com/inbox-hasibur/secure-my-env`).
  - Updated `packages/node` (`"name": "secure-my-env"`, `bin/secure-my-env.js`, WASM glue import `secure_my_env_wasm.js`, `packages/node/README.md`, `tests/node.test.mjs`).
  - Updated `packages/vscode` (`"name": "secure-my-env"`, `"displayName": "SecureMyEnv"`, `"publisher": "incodebd"`, `author` Incode BD, `media/secure-my-env-icon.svg`, view/command IDs `secure-my-env.*`, `SecureMyEnvSidebarProvider`, `.vscodeignore`, `package-lock.json`, `README.md`, `tests/vscode.test.mjs`).
  - Updated `packages/python` (`secure_my_env_py`, PyPI `name = "secure-my-env"`, `[project.scripts] secure-my-env`, `python/secure_my_env/`, `src/lib.rs`, `tests/test_python.py`).
  - Updated `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `LICENSE` (`Incode BD <contact@incodebd.com>`), `assets/preview.svg`, `README.md`, `documentation/about_project.md`, `documentation/backlog.md`, `documentation/codebase_map.md`, and re-locked all renamed modules in `AGENTS.md`.
- **Checks:** `cargo test --workspace` (`38 passed, 0 failed`), `cargo clippy --workspace --all-targets -- -D warnings` (`0 warnings`), `cargo clippy --manifest-path packages/python/Cargo.toml --all-targets -- -D warnings` (`0 warnings`), `packages/node` `npm run build:wasm` + `npm test` (`8 passed, 0 failed`), `packages/vscode` `npm run build:wasm` + `typecheck` + `build` + `npm test` (`7 passed, 0 failed`) + `vsce package` (`secure-my-env-0.1.0.vsix`: 9 files, `65.42 KB`), `packages/python` `maturin develop` (`secure_my_env-0.1.0-cp39-abi3-win_amd64.whl`) + `secure-my-env.exe --version` (`secure-my-env 0.1.0`) + `unittest` (`Ran 6 tests -> OK`), SVG XML + JSON + `js-yaml` validation (`SVG_AND_JSON_OK`, `YAML_OK`).

### Showcase README, Package Alignment & Automated CI/Release Workflows (`2f9d179`)
- Added MIT `LICENSE` (`Copyright (c) 2026 EnvPack`) and `assets/preview.svg` (`1200x630` dark-mode showcase graphic illustrating the EnvPack IDE Sidebar + Terminal `pack`/`unpack` side-by-side).
- Overhauled `README.md` with a centered hero banner (`packages/vscode/media/icon.png`, Shields.io badges, `assets/preview.svg`), concise feature highlights, cross-platform `Quick Start` (`envpack-cli` on npm/PyPI/Cargo, `envpack` on VS Code Marketplace/Open VSX), and collapsible `Tech Stack & Architecture`.
- Aligned package metadata: updated `packages/node/package.json` (`"name": "envpack-cli"`, `"license": "MIT"`, GitHub repository/homepage links, `prepublishOnly` syncing root `README.md`), added `packages/node/README.md`, and updated `packages/vscode/package.json` (`"license": "MIT"`, repository/homepage links).
- Added `.github/workflows/ci.yml` (`rust` `[ubuntu-latest, windows-latest]`, `node`, `vscode`, `python` jobs) and `.github/workflows/release.yml` (`github-release`, `publish-npm`, `publish-pypi` `[ubuntu-latest, macos-latest, windows-latest]`, `publish-vscode`, `publish-openvsx`, `publish-crates` with `secrets.*` step gating).
- Synced `documentation/backlog.md` (marked Sprint 5 complete `[x]`), `documentation/about_project.md`, and `documentation/codebase_map.md`.
- **Checks:** `npm test` in `packages/node` (`8 passed, 0 failed`), `npm test` in `packages/vscode` (`7 passed, 0 failed`), `cargo test --workspace` (`38 passed, 0 failed`), SVG XML parse check, JSON parse checks, and `js-yaml` validation on `.github/workflows/ci.yml` and `.github/workflows/release.yml` (`exit 0`).

### Native Python Package & PyO3 Bindings (`packages/python`)
- Excluded `packages/python` from root `Cargo.toml` (`exclude = ["packages/python"]`) so `cargo test --workspace` stays decoupled from Python linker targets.
- Added `packages/python/Cargo.toml` (`envpack_py` -> `_native` `cdylib` with `pyo3 0.30.1` `extension-module` + `abi3-py39`), `packages/python/Cargo.lock`, and `packages/python/src/lib.rs` (`#[pymodule] _native` exposing `version`, `passphrase_tip`, `normalize_pasted`, `pack_env` via `PyBytes`, `unpack_env`, `diff_env`, `merge_env`, and `ensure_gitignore` via `PyDict`).
- Updated `packages/python/pyproject.toml` (`name = "envpack-cli"`, `[project.scripts] envpack = "envpack.cli:main"`, `[tool.maturin]` settings) and `README.md` (`pip install envpack-cli`).
- Added `packages/python/python/envpack/__init__.py`, `cli.py`, `__main__.py`, and `packages/python/tests/test_python.py` implementing Python API + zero-external-dep CLI parity (`pack`, `pack "<paste>"`, interactive paste, `getpass` + piped stdin fallback, `unpack` Merge/Overwrite/Skip, `.gitignore` guard) and bidirectional Rust CLI ↔ Python PyO3 parity tests.
- Updated `.gitignore` to ignore `*.so`, `*.dylib`, `*.pdb`, and `*.whl` compiled Python extension artifacts.
- Locked `packages/python/src/**` and `packages/python/python/**` in `AGENTS.md` and synced `documentation/backlog.md` (marked Sprint 5 item 1 `[x]`), `documentation/about_project.md`, and `documentation/codebase_map.md`.
- **Checks:** `maturin develop` (`maturin 1.16.0`), `envpack.exe --version` (`envpack 0.1.0`), `python -m unittest discover -s tests -v` (`Ran 6 tests -> OK`), `cargo clippy --manifest-path packages/python/Cargo.toml --all-targets -- -D warnings` (`exit 0`), `cargo test --workspace` (`38 passed, 0 failed`), and `cargo clippy --workspace --all-targets -- -D warnings` (`exit 0`, zero warnings).

### VS Code Sidebar Webview, Tests & VSIX Packaging (`3699535`)
- Added `packages/vscode/src/sidebarProvider.ts` implementing theme-native `EnvPackSidebarProvider` (`envpack.panel`, `retainContextWhenHidden: false`, 16-byte nonce CSP, HTML escaping, 3-row status card, Pack/Unpack buttons, toggleable Paste Secrets drawer, and inline dismissible status banner) plus pure `renderSidebarHtml` helper.
- Updated `packages/vscode/src/extension.ts` and `packages/vscode/src/commands.ts` to wire `EnvPackSidebarProvider`, refresh sidebar + Status Bar on file watcher and command events, support pre-filled sidebar paste payloads, and re-export helpers for testing.
- Added Marketplace/Open VSX `packages/vscode/README.md` and `packages/vscode/tests/vscode.test.mjs` covering `workspaceService`, `coreBridge`, cross-compatibility with `packages/node`, `renderSidebarHtml` CSP/escaping, and `activate` registrations.
- Locked `packages/vscode/src/**` in `AGENTS.md` and synced `documentation/backlog.md` (marked all Sprint 4 items `[x]`), `documentation/about_project.md`, and `documentation/codebase_map.md`.
- **Checks:** `npm run build:wasm`, `npm run typecheck`, `npm run build` (`dist/extension.js` `33.2kb`), `npm test` in `packages/vscode` (`7 passed, 0 failed`), `npm run package` (`envpack-0.1.0.vsix`: 9 files, `65.28 KB`), and `cargo test --workspace` (`38 passed, 0 failed`).

### VS Code Extension Core Foundation (`fba281d`)
- Configured `packages/vscode/package.json` (Activity Bar container, `envpack.panel` webview view, `envpack.pack` / `envpack.packPaste` / `envpack.unpack` / `envpack.quickMenu` commands, Explorer context menus for `.env` and `.env.enc`, `wasm-pack --target nodejs`, `esbuild`, `tsc`, `vsce` scripts, and minimal devDependencies only).
- Added `packages/vscode/tsconfig.json`, `packages/vscode/.vscodeignore`, monochrome `packages/vscode/media/envpack-icon.svg`, and 128x128 RGBA `packages/vscode/media/icon.png` (generated cleanly via Node `zlib`).
- Implemented modular TypeScript architecture: `src/coreBridge.ts` (typed wrapper over `envpack-wasm`), `src/workspaceService.ts` (pure VS-Code-independent filesystem & diff/merge service), `src/commands.ts` (passphrase reminder + masked confirmation InputBoxes, paste prompt fallback, diff-badged Merge/Overwrite/Skip QuickPick, Quick Actions menu), and `src/extension.ts` (Status Bar pill + `FileSystemWatcher`).
- Synced `documentation/backlog.md` (marked Sprint 4 item 1 `[x]`), `documentation/about_project.md`, and `documentation/codebase_map.md`.
- **Checks:** `npm install` (`292` dev packages), `npm run build:wasm` (`wasm-pack 0.15.1`, `--target nodejs`), `npm run typecheck` (`tsc --noEmit`, `exit 0`), `npm run build` (`esbuild` -> `dist/extension.js` `17.5kb`), and Node activation smoke test (`VSCODE_BUNDLE_SMOKE_OK`).

### NPM Package & Node.js CLI (`aed6cd6`)
- Updated `packages/node/package.json` (`main: ./src/index.js`, `types: ./src/index.d.ts`, `bin: { envpack: ./bin/envpack.js }`, `files`, `prepublishOnly`, `test`) with zero external npm runtime dependencies.
- Added `packages/node/src/index.js` and `packages/node/src/index.d.ts` exporting `version`, `PASSPHRASE_TIP`, `normalizePasted`, `pack`, `unpack`, `diffEnv`, `mergeEnv`, `ensureGitignore`, `countKeys`, `applyGitignoreGuard`, `packFile`, and `unpackFile` over `packages/node/pkg/envpack_wasm.js`.
- Added `packages/node/bin/envpack.js` providing full CLI parity with `envpack-cli` (`pack [PASTE]`, interactive paste fallback, TTY raw-mode `*` masked passphrase prompt with confirmation, piped stdin fallback, `unpack` with Merge/Overwrite/Skip conflict prompt, `--password`, `--password-env`, `--no-gitignore`, `--version`, `--help`).
- Added `packages/node/tests/node.test.mjs` using `node:test` + `node:assert/strict`, including bidirectional Rust CLI ↔ Node WASM byte-for-byte cross-compatibility verification.
- Installed `wasm-pack` (`0.15.1`) globally via npm, locked `packages/node/src/**` and `packages/node/bin/**` in `AGENTS.md`, and synced `documentation/backlog.md`, `documentation/about_project.md`, and `documentation/codebase_map.md`.
- **Checks:** `npm run build:wasm` (`wasm-pack 0.15.1`), `npm test` in `packages/node` (8 passed, 0 failed across 3 suites), and `cargo test --workspace` (38 passed, 0 failed).

### WebAssembly Bridge (`7affe02`)
- Updated `crates/envpack-wasm/Cargo.toml` adding `serde` (`derive`), `serde_json`, and target-gated `getrandom = { version = "0.4.3", features = ["wasm_js"] }` for `wasm32-unknown-unknown` (no `.cargo/config.toml` needed).
- Implemented full `#[wasm_bindgen]` API in `crates/envpack-wasm/src/lib.rs`: `version`, `passphrase_tip`, `normalize_pasted`, `pack_env`, `unpack_env`, `diff_env_json`, `merge_env_json`, and `ensure_gitignore_json`, plus 4 native unit tests covering strategy parsing and JSON shapes.
- Installed `wasm32-unknown-unknown` target via `rustup`, built Node WASM output into gitignored `packages/node/pkg` via `npx wasm-pack` (`0.15.1`), and ran a Node.js `v26.13.0` end-to-end smoke test.
- Locked `crates/envpack-wasm/src/**` in `AGENTS.md` and synced `documentation/backlog.md` (marked Sprint 3 item 1 `[x]`) and `documentation/codebase_map.md`.
- **Checks:** `cargo check -p envpack-wasm --target wasm32-unknown-unknown` (`exit 0`), `wasm-pack build --target nodejs` + Node.js smoke script (`NODE_WASM_SMOKE_OK`), `cargo test --workspace` (38 passed: 23 in `envpack-core`, 5 unit + 6 integration in `envpack-cli`, 4 in `envpack-wasm`), and strict `cargo clippy` (`-D warnings`) on both host workspace and `wasm32-unknown-unknown` (`exit 0`, zero warnings).

### CLI Binary Integration Tests (`a2cb46d`)
- Added `crates/envpack-cli/tests/cli_integration.rs` with 6 end-to-end integration tests running the real compiled `envpack` binary (`CARGO_BIN_EXE_envpack`) inside isolated RAII temporary directories: auto-read `pack` + `.gitignore` update, inline pasted `pack` without local `.env`, clean-folder `unpack`, `--strategy merge|overwrite|skip`, wrong-passphrase non-zero exit preserving existing `.env`, and `--password-env`.
- Locked `crates/envpack-cli/src/**` under `## Locked Completed Modules (DO NOT MODIFY)` in `AGENTS.md`.
- Synced `documentation/backlog.md` (marked all Sprint 2 items `[x]`), `documentation/about_project.md`, and `documentation/codebase_map.md`.
- **Checks:** `cargo test --workspace` (34 passed: 23 in `envpack-core`, 5 unit + 6 integration in `envpack-cli`) and `cargo clippy --workspace --all-targets -- -D warnings` (`exit 0`, zero warnings across the workspace).

### Interactive Rust CLI (`91d9399`)
- Locked `crates/envpack-core/src/**` under `## Locked Completed Modules (DO NOT MODIFY)` in `AGENTS.md`.
- Implemented `clap` derive routing in `crates/envpack-cli/src/main.rs` (`pack [PASTE]` and `unpack` subcommands) with 2 CLI parsing/definition tests.
- Added `crates/envpack-cli/src/commands.rs` implementing `run_pack` (inline paste arg, `.env` file auto-read, interactive `dialoguer::Confirm` + multi-line stdin paste fallback ending on `END`/EOF, `PASSPHRASE_TIP`, `rpassword` masked + confirmed passphrase prompt, `--password`, `--password-env`, `--no-gitignore`, and `.gitignore` auto-guard) and `run_unpack` (missing file checks, non-destructive wrong-passphrase failure, diff counts, `dialoguer::Select` Merge/Overwrite/Skip conflict prompt or `--strategy`, `.gitignore` auto-guard) with 3 unit tests.
- Synced `documentation/backlog.md` (marked first two Sprint 2 items `[x]`), `documentation/about_project.md`, and `documentation/codebase_map.md`.
- **Checks:** `cargo test --workspace` (28 passed: 23 in `envpack-core`, 5 in `envpack-cli`) and `cargo clippy --workspace --all-targets -- -D warnings` (`exit 0`, zero warnings across the workspace).

### Lossless `.env` Parser, Diff/Merge Engine & `.gitignore` Auto-Guard (`db099ef`)
- Added `crates/envpack-core/src/parser.rs` implementing lossless `EnvLine` / `EnvDocument` parsing (comments, blank lines, `export ` prefix, unquoted inline `#` stripping, single/double quotes, escapes, multi-line values) and `normalize_pasted_env` with 4 unit tests.
- Added `crates/envpack-core/src/merge.rs` implementing `diff_env`, `merge_env`, `MergeStrategy` (`Overwrite`, `MergeAddNewOnly`, `Skip`), `KeyConflict`, `EnvDiff`, and `MergeResult` with 3 unit tests.
- Added `crates/envpack-core/src/gitignore.rs` implementing pure `ensure_gitignore_rules` (`REQUIRED_RULES`: `.env`, `.env.*`, `!.env.enc`, `!.env.example`) with 3 unit tests.
- Updated `crates/envpack-core/src/lib.rs` with full public re-exports, `PASSPHRASE_TIP`, `pack`/`unpack` facade functions, and 2 end-to-end integration tests.
- Synced `documentation/backlog.md` (marked all Sprint 1 tasks `[x]`), `documentation/about_project.md`, and `documentation/codebase_map.md`.
- **Checks:** `cargo test --workspace` (23 passed, 0 failed in `envpack-core`) and `cargo clippy --workspace --all-targets` (`exit 0`, zero warnings in `envpack-core` and `envpack-wasm`).

### `.env.enc` v1 Binary Codec & Argon2id + AES-256-GCM Engine (`0394954`)
- Added `crates/envpack-core/src/error.rs` defining `EnvPackError` (`EmptyPassphrase`, `InvalidHeader`, `UnsupportedVersion(u8)`, `TruncatedPayload`, `DecryptionFailed`, `InvalidUtf8`, `CryptoError(String)`, `ParseError(String)`).
- Added `crates/envpack-core/src/format.rs` implementing pure `.env.enc` v1 binary envelope encoding/decoding (`ENVPACK\0` magic, `0x01` version, 16-byte salt, 12-byte nonce, 37-byte header AAD, 53-byte minimum length) with 4 unit tests.
- Added `crates/envpack-core/src/crypto.rs` implementing pure `encrypt` and `decrypt` using deterministic Argon2id (`v0x13`, `m_cost = 65536`, `t_cost = 3`, `p_cost = 1`, 32-byte key), OS CSPRNG salt/nonce via `rand::rngs::SysRng`, AES-256-GCM with 37-byte header AAD binding, and `zeroize::Zeroizing` RAM wiping with 7 unit tests.
- Updated `crates/envpack-core/src/lib.rs` to export `crypto`, `error`, `format`, `encrypt`, `decrypt`, `EnvPackError`, and `Zeroizing`.
- Installed and activated `stable-x86_64-pc-windows-msvc` (`rustc 1.100.1`) so Windows native linking works with Visual Studio 2022 MSVC and Windows SDK `10.0.26100.0` (the default `x86_64-pc-windows-gnu` lacked MinGW `as.exe` for `getrandom` `raw-dylib`).
- Synced `documentation/backlog.md`, `documentation/about_project.md`, and `documentation/codebase_map.md`.
- **Checks:** `cargo test -p envpack-core` (11 passed, 0 failed) and `cargo clippy --workspace --all-targets` (`exit 0`, zero warnings in `envpack-core` and `envpack-wasm`).

### Agent Governance, Changelog & Codebase Map (`0e28ccb`)
- Added [AGENTS.md](../AGENTS.md) defining strict natural 2–5 word commit rules, mandatory post-execution documentation sync, locked module regression prevention, and verification gates.
- Created `documentation/changelog.md` to track chronological project updates and check results.
- Created `documentation/codebase_map.md` with a Mermaid dependency graph, workspace crate/package role summary, and complete file-by-file module index.
- Refreshed the repository ASCII File Tree in `documentation/about_project.md` to include `AGENTS.md`, `documentation/changelog.md`, and `documentation/codebase_map.md`.
- **Checks:** Verified file tree accuracy against disk layout and confirmed no Rust/JS/Python application code files were altered.

### Core Project Documentation (`b5f3482`)
- Created root `README.md` with hero summary, problem statement, key features, cross-platform usage table, and team workflow.
- Created `documentation/about_project.md` specifying the "One Rust Core, Every Platform" architecture, `.env.enc` v1 binary header/cipher format, `zeroize` and `.gitignore` security guarantees, pack/merge/passphrase workflows, and repository file tree.
- Created `documentation/backlog.md` with the complete feature inventory, 5-sprint delivery roadmap, and future icebox; removed temporary `documentation/.gitkeep`.

### Monorepo Workspace Scaffolding (`312d816`)
- Initialized root Rust workspace `Cargo.toml` (`resolver = "2"`, edition `2024`, MSRV `1.85`) and `.gitignore` ignoring `.env` / `.env.*` (except `!.env.enc` and `!.env.example`), build artifacts, and OS junk.
- Scaffolded `crates/envpack-core`, `crates/envpack-cli` (binary `envpack`), and `crates/envpack-wasm` (`cdylib` + `rlib`) with minimal compiling version placeholders.
- Added starter manifests for `packages/node/package.json`, `packages/python/pyproject.toml`, and `packages/vscode/package.json`.
- **Checks:** `cargo check --workspace` exited `0` (`cargo 1.100.1`, `node v26.13.0`), `git check-ignore` verified `.gitignore` rules, and JSON/TOML manifest syntax checks passed.
