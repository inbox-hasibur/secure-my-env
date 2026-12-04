# secure-my-env (`SecureMyEnv`) — Feature List, Roadmap & Backlog

---

## Section 1: Complete Feature List

### Core Engine (`crates/secure-my-env-core`)
- **Argon2id Key Derivation:** Memory-hard password-based key derivation (`256-bit` key) using fresh 16-byte random salt per pack.
- **AES-256-GCM Authenticated Encryption:** Per-pack 12-byte random nonce, 37-byte header AAD binding (`SMYENV1\0` + version + salt + nonce), and 16-byte authentication tag verification.
- **Versioned Binary Container (`.env.enc`):** Self-identifying binary header (`Magic + Version + Salt + Nonce + Ciphertext + Tag`) for forward-compatible format evolution.
- **Lossless `.env` Parser & Serializer:** Parses `KEY=VALUE` pairs, comments, blank lines, `export ` prefixes, single/double-quoted values, and multi-line entries cleanly.
- **Diff & Smart Merge Engine:** Detects added, unchanged, and conflicting keys between `.env.enc` and local `.env`; supports **Overwrite**, **Merge (Add New Keys Only)**, and **Skip**.
- **`.gitignore` Safety Guard:** Automatically verifies or appends `.env` and `.env.*` ignore rules while preserving `!.env.enc` and `!.env.example` exceptions.
- **Zero-Exposure Error & Memory Handling:** Strongly typed `thiserror` error model (`SecureMyEnvError`) and automatic `zeroize` wiping of passphrases, derived keys, and plaintext buffers.

### Native CLI (`crates/secure-my-env-cli`)
- **`secure-my-env push` (alias `pack`):** Auto-reads local `.env`, runs `.gitignore` guard, shows passphrase reminder tip, confirms masked passphrase, and writes `.env.enc`.
- **`secure-my-env push "<pasted>"`:** Direct inline copy-paste mode for encrypting variables without an existing `.env` file on disk.
- **`secure-my-env pull` (alias `unpack`):** Reads `.env.enc`, verifies passphrase, detects local `.env` conflicts, and presents interactive **Overwrite / Merge / Skip** selection.
- **Interactive Terminal UX:** Masked password entry (`rpassword`), clean selection prompts (`dialoguer`), and structured CLI help/flags (`clap`).

### VS Code Extension (`packages/vscode` — `incodebd.secure-my-env`)
- **One-Click Status Bar / Command Actions:** `SecureMyEnv: Push .env` (`secure-my-env.push`) and `SecureMyEnv: Pull .env.enc` (`secure-my-env.pull`) commands directly inside VS Code, Antigravity, and Cursor.
- **Visual Paste Fallback:** Multi-line input/editor drawer when `.env` is absent so users can paste secrets directly and push to `.env.enc`.
- **Conflict Resolution Quick-Pick:** Interactive VS Code QuickPick dialog when pulling over an existing `.env` (**Overwrite**, **Merge**, **Skip**).
- **Passphrase Reminder & Confirmation Input:** Password-masked VS Code input boxes with reminder tooltip prior to locking `.env.enc`.
- **Zero Native Binary Dependencies:** Powered in-process by `secure-my-env-wasm` across Windows, macOS, and Linux.

### NPM Package (`packages/node`)
- **Universal Node CLI (`npx secure-my-env push` / `npm i -g secure-my-env`):** Exposes `./bin/secure-my-env.js` backed by compiled `secure-my-env-wasm` (`--target nodejs`).
- **Command Parity:** Supports `push`, `push "<pasted>"`, and `pull` (plus `pack`/`unpack` aliases) with identical `.env.enc` format and interactive merge behavior.
- **Programmatic JS/TS API:** Exports clean `push`/`pull` and `pack`/`unpack` helpers for tooling and build-script integrations.

### Python Package (`packages/python`)
- **Native PyO3 Extension (`pip install secure-my-env` / `import secure_my_env`):** Built with Maturin so Python developers get native Rust speed without a separate toolchain install.
- **Python CLI Entry Point:** Registers `secure-my-env` console script supporting `push`, `push "<pasted>"`, and `pull` (plus `pack`/`unpack` aliases).
- **Python API:** Exposes clean `push()`, `pull()`, `push_file()`, `pull_file()` (and `pack`/`unpack` aliases) for Python automation and setup scripts.

### Security & CI/CD Publishing
- **Cross-Platform Test Matrix:** Automated `cargo test`, WASM builds, Node tests, Python wheel tests, and VS Code extension smoke checks on Linux, macOS, and Windows.
- **Automated Release Pipelines:** GitHub Actions workflows for tagged releases to crates.io, npm registry, PyPI (via Maturin wheels), Open VSX, and Visual Studio Code Marketplace (`.vsix`).

---

## Section 2: Major Milestone Sprints Roadmap

### Sprint 1 — Monorepo Initialization & Core Rust Crypto/Merge Engine (`secure-my-env-core`)
- [x] Initialize Cargo workspace (`resolver = "2"`), `.gitignore` safety rules, crate skeletons, platform manifests (`node`, `python`, `vscode`), and project documentation
- [x] Implement `.env.enc` v1 binary header codec (`SMYENV1\0`, version, 16-byte salt, 12-byte nonce, AAD) and `Argon2id` + `AES-256-GCM` encrypt/decrypt with `zeroize`
- [x] Build `.env` parser, serializer, key-level diff engine, and merge modes (`Overwrite`, `MergeAddNewOnly`, `Skip`)
- [x] Implement `.gitignore` auto-guard helper and comprehensive unit/round-trip test suite in `secure-my-env-core`

### Sprint 2 — Interactive Rust CLI (`secure-my-env-cli`)
- [x] Implement `clap` command routing for `secure-my-env push`, `secure-my-env push "<pasted>"`, and `secure-my-env pull` (with `pack`/`unpack` aliases)
- [x] Add passphrase reminder UX, masked password + confirmation prompts (`rpassword`), and interactive conflict resolution menu (`dialoguer`)
- [x] Wire automatic `.gitignore` protection into CLI workflows and add end-to-end CLI integration tests

### Sprint 3 — WebAssembly Bridge (`secure-my-env-wasm`) & NPM Package (`npm i secure-my-env`)
- [x] Expose `push`/`pull` (`pack`/`unpack`), diff preview, and `.gitignore` guard helpers in `crates/secure-my-env-wasm` via `wasm-bindgen`
- [x] Build `packages/node` CLI wrapper (`./bin/secure-my-env.js`) and TypeScript/JS bindings consuming the `nodejs` WASM target
- [x] Validate `npx secure-my-env push` and `npx secure-my-env pull` parity with native Rust CLI across OS platforms

### Sprint 4 — Visual One-Click VS Code Extension (`packages/vscode`)
- [x] Integrate `secure-my-env-wasm` (`nodejs` target) into `packages/vscode` extension host with TypeScript bridge, Status Bar pill, Explorer context menus, and interactive commands
- [x] Implement **`[🔒 Push .env]`** (`secure-my-env.push`) with auto-read `.env`, visual copy-paste fallback box, passphrase reminder, and `.gitignore` guard
- [x] Implement **`[🔓 Pull .env.enc]`** (`secure-my-env.pull`) with conflict detection and QuickPick (**Overwrite**, **Merge (Add New Keys Only)**, **Skip**)
- [x] Package extension (`.vsix`) and verify workflow inside VS Code Extension Development Host

### Sprint 5 — Python Package (`PyO3` / `pip install secure-my-env`) & Automated GitHub Actions Publishing
- [x] Create PyO3 bindings wrapping `secure-my-env-core` and wire `packages/python/pyproject.toml` Maturin build + Python CLI entry point
- [x] Add GitHub Actions CI workflows for Rust, WASM, Node, Python wheels, and VS Code extension validation
- [x] Configure automated release publishing pipelines to crates.io, npm, PyPI, Open VSX, and VS Code Marketplace

---

## Section 3: Future Backlog / Icebox

- [ ] **Multi-Environment Profiles:** Support packing and unpacking environment-specific bundles such as `.env.staging.enc` and `.env.prod.enc` (`--env staging`, `--env prod`).
- [ ] **Keyfile & `age` Encryption Support:** Optional asymmetric public-key or keyfile authentication (including `age`-compatible recipient lists) so teams can onboard/offboard developers without rotating a shared passphrase.
- [ ] **JetBrains IDE Plugin:** Native IntelliJ / WebStorm / PyCharm plugin offering one-click Pack/Unpack actions backed by `secure-my-env-core`.
- [ ] **Template Sync (`.env.example`):** Optional `--update-example` flag during `pack` to keep `.env.example` keys synchronized with stripped values automatically.
