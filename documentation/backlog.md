# envpack — Feature List, Roadmap & Backlog

---

## Section 1: Complete Feature List

### Core Engine (`crates/envpack-core`)
- **Argon2id Key Derivation:** Memory-hard password-based key derivation (`256-bit` key) using fresh 16-byte random salt per pack.
- **AES-256-GCM Authenticated Encryption:** Per-pack 12-byte random nonce, 37-byte header AAD binding (`ENVPACK\0` + version + salt + nonce), and 16-byte authentication tag verification.
- **Versioned Binary Container (`.env.enc`):** Self-identifying binary header (`Magic + Version + Salt + Nonce + Ciphertext + Tag`) for forward-compatible format evolution.
- **Lossless `.env` Parser & Serializer:** Parses `KEY=VALUE` pairs, comments, blank lines, `export ` prefixes, single/double-quoted values, and multi-line entries cleanly.
- **Diff & Smart Merge Engine:** Detects added, unchanged, and conflicting keys between `.env.enc` and local `.env`; supports **Overwrite**, **Merge (Add New Keys Only)**, and **Skip**.
- **`.gitignore` Safety Guard:** Automatically verifies or appends `.env` and `.env.*` ignore rules while preserving `!.env.enc` and `!.env.example` exceptions.
- **Zero-Exposure Error & Memory Handling:** Strongly typed `thiserror` error model and automatic `zeroize` wiping of passphrases, derived keys, and plaintext buffers.

### Native CLI (`crates/envpack-cli`)
- **`envpack pack`:** Auto-reads local `.env`, runs `.gitignore` guard, shows passphrase reminder tip, confirms masked passphrase, and writes `.env.enc`.
- **`envpack pack "<pasted>"`:** Direct inline copy-paste mode for packing variables without an existing `.env` file on disk.
- **`envpack unpack`:** Reads `.env.enc`, verifies passphrase, detects local `.env` conflicts, and presents interactive **Overwrite / Merge / Skip** selection.
- **Interactive Terminal UX:** Masked password entry (`rpassword`), clean selection prompts (`dialoguer`), and structured CLI help/flags (`clap`).

### VS Code Extension (`packages/vscode`)
- **One-Click Status Bar / Command Actions:** `[🔒 Pack Env]` (`envpack.pack`) and `[🔓 Unpack Env]` (`envpack.unpack`) commands directly inside VS Code.
- **Visual Paste Fallback:** Multi-line input/editor prompt when `.env` is absent so users can paste secrets directly and pack to `.env.enc`.
- **Conflict Resolution Quick-Pick:** Interactive VS Code QuickPick dialog when unpacking over an existing `.env` (**Overwrite**, **Merge**, **Skip**).
- **Passphrase Reminder & Confirmation Input:** Password-masked VS Code input boxes with reminder tooltip prior to locking `.env.enc`.
- **Zero Native Binary Dependencies:** Powered in-process by `envpack-wasm` across Windows, macOS, and Linux.

### NPM Package (`packages/node`)
- **Universal Node CLI (`npx envpack` / `npm i -g envpack`):** Exposes `./bin/envpack.js` backed by compiled `envpack-wasm` (`--target nodejs`).
- **Command Parity:** Supports `pack`, `pack "<pasted>"`, and `unpack` with identical `.env.enc` format and interactive merge behavior.
- **Programmatic JS/TS API:** Exports clean Promise-based helpers for tooling and build-script integrations.

### Python Package (`packages/python`)
- **Native PyO3 Extension (`pip install envpack`):** Built with Maturin so Python developers get native Rust speed without a separate toolchain install.
- **Python CLI Entry Point:** Registers `envpack` console script supporting `pack`, `pack "<pasted>"`, and `unpack`.
- **Python API:** Exposes clean `pack()` and `unpack()` helpers for Python automation and project setup scripts.

### Security & CI/CD Publishing
- **Cross-Platform Test Matrix:** Automated `cargo test`, WASM builds, Node tests, Python wheel tests, and VS Code extension smoke checks on Linux, macOS, and Windows.
- **Automated Release Pipelines:** GitHub Actions workflows for tagged releases to crates.io, npm registry, PyPI (via Maturin wheels), and Visual Studio Code Marketplace (`.vsix`).

---

## Section 2: Major Milestone Sprints Roadmap

### Sprint 1 — Monorepo Initialization & Core Rust Crypto/Merge Engine (`envpack-core`)
- [x] Initialize Cargo workspace (`resolver = "2"`), `.gitignore` safety rules, crate skeletons, platform manifests (`node`, `python`, `vscode`), and project documentation
- [x] Implement `.env.enc` v1 binary header codec (`ENVPACK\0`, version, 16-byte salt, 12-byte nonce, AAD) and `Argon2id` + `AES-256-GCM` encrypt/decrypt with `zeroize`
- [x] Build `.env` parser, serializer, key-level diff engine, and merge modes (`Overwrite`, `MergeAddNewOnly`, `Skip`)
- [x] Implement `.gitignore` auto-guard helper and comprehensive unit/round-trip test suite in `envpack-core`

### Sprint 2 — Interactive Rust CLI (`envpack-cli`)
- [x] Implement `clap` command routing for `envpack pack`, `envpack pack "<pasted>"`, and `envpack unpack`
- [x] Add passphrase reminder UX, masked password + confirmation prompts (`rpassword`), and interactive conflict resolution menu (`dialoguer`)
- [x] Wire automatic `.gitignore` protection into CLI workflows and add end-to-end CLI integration tests

### Sprint 3 — WebAssembly Bridge (`envpack-wasm`) & NPM Package (`npm i envpack`)
- [x] Expose `pack`, `unpack`, diff preview, and `.gitignore` guard helpers in `crates/envpack-wasm` via `wasm-bindgen`
- [x] Build `packages/node` CLI wrapper (`./bin/envpack.js`) and TypeScript/JS bindings consuming the `nodejs` WASM target
- [x] Validate `npx envpack pack` and `npx envpack unpack` parity with native Rust CLI across OS platforms

### Sprint 4 — Visual One-Click VS Code Extension (`packages/vscode`)
- [x] Integrate `envpack-wasm` (`nodejs` target) into `packages/vscode` extension host with TypeScript bridge, Status Bar pill, Explorer context menus, and interactive commands
- [x] Implement **`[🔒 Pack Env]`** (`envpack.pack`) with auto-read `.env`, visual copy-paste fallback box, passphrase reminder, and `.gitignore` guard
- [x] Implement **`[🔓 Unpack Env]`** (`envpack.unpack`) with conflict detection and QuickPick (**Overwrite**, **Merge (Add New Keys Only)**, **Skip**)
- [x] Package extension (`.vsix`) and verify workflow inside VS Code Extension Development Host

### Sprint 5 — Python Package (`PyO3` / `pip install envpack-cli`) & Automated GitHub Actions Publishing
- [x] Create PyO3 bindings wrapping `envpack-core` and wire `packages/python/pyproject.toml` Maturin build + Python CLI entry point
- [ ] Add GitHub Actions CI workflows for Rust, WASM, Node, Python wheels, and VS Code extension validation
- [ ] Configure automated release publishing pipelines to crates.io, npm, PyPI, and VS Code Marketplace

---

## Section 3: Future Backlog / Icebox

- [ ] **Multi-Environment Profiles:** Support packing and unpacking environment-specific bundles such as `.env.staging.enc` and `.env.prod.enc` (`--env staging`, `--env prod`).
- [ ] **Keyfile & `age` Encryption Support:** Optional asymmetric public-key or keyfile authentication (including `age`-compatible recipient lists) so teams can onboard/offboard developers without rotating a shared passphrase.
- [ ] **JetBrains IDE Plugin:** Native IntelliJ / WebStorm / PyCharm plugin offering one-click Pack/Unpack actions backed by `envpack-core`.
- [ ] **Template Sync (`.env.example`):** Optional `--update-example` flag during `pack` to keep `.env.example` keys synchronized with stripped values automatically.
