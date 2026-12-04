# Changelog

All notable repository milestones, changes, fixes, and verification results are recorded chronologically here.

---

## 2026-12-04

### Agent Governance, Changelog & Codebase Map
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
