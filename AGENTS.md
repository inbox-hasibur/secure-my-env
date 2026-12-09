# AI Agent Governance Rules — `secure-my-env`

Every AI coding agent operating in this repository **MUST** strictly follow all rules below.

---

## Rule 1 — Natural Git Commits (STRICT)

- Every git commit message **MUST** be **2 to 5 words in plain natural language**.
  - Valid examples: `initialize secure-my-env monorepo`, `add core encryption logic`, `login and registration`
- **NEVER** use colons (`:`), Conventional Commit prefixes (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `style:`, `test:`), ticket/issue IDs, or robotic AI phrasing.
- Always push verified commits to `origin main`.

---

## Rule 2 — Mandatory Post-Execution Documentation Sync

After **EVERY** code change or task execution, the agent **MUST** always:

1. Regenerate or update affected entries and the dependency graph in `documentation/codebase_map.md`.
2. Append a concise dated entry to `documentation/changelog.md` describing what changed and which checks passed.
3. Update `documentation/about_project.md` (and refresh its ASCII File Tree) whenever files are added, removed, moved, or product behavior changes.
4. Mark completed milestone items `[x]` in `documentation/backlog.md` — **NEVER** invent micro-bugfix sprints (`Sprint 6, 7, 8...`) inside `backlog.md`; all fixes and granular steps belong strictly in `documentation/changelog.md`.

---

## Rule 3 — Locked Completed Modules (Regression Prevention)

- Never modify any module listed under **Locked Completed Modules** below unless the user explicitly writes `UNLOCK <module>`.
- Modules are added to this list only after being implemented, tested, and explicitly verified by the user.

## Locked Completed Modules (DO NOT MODIFY)

- `crates/secure-my-env-core/src/**` (Sprint 1 pure core engine: crypto, format codec `SMYENV1\0`, parser, diff/merge, gitignore guard, `push`/`pull`/`pack`/`unpack`)
- `crates/secure-my-env-cli/src/**` (Sprint 2 interactive Rust CLI: `push`, `push "<pasted>"`, `pull`, `pack`/`unpack` aliases, prompts, `.gitignore` guard)
- `crates/secure-my-env-wasm/src/**` (Sprint 3 WebAssembly bridge: `wasm-bindgen` exports, JSON diff/merge/gitignore helpers, `wasm32` `getrandom` config)
- `packages/node/src/**` (Sprint 3 NPM programmatic API & TypeScript declarations over `secure-my-env-wasm`)
- `packages/node/bin/**` (Sprint 3 NPM CLI `secure-my-env` with `push`/`pull` + aliases, TTY masking, interactive paste/merge prompts, `.gitignore` guard)
- `packages/vscode/src/**` (Sprint 4 VS Code Extension TypeScript bridge, pure workspace service, `push`/`pull` commands, Activity Bar sidebar webview, and Status Bar integration)
- `packages/python/src/**` (Sprint 5 PyO3 `_native` Rust extension bindings wrapping `secure-my-env-core`)
- `packages/python/python/**` (Sprint 5 Python API `secure_my_env` and zero-dependency `secure-my-env` `push`/`pull` CLI)

---

## Rule 4 — Verification Gate

- Before committing and pushing any change, run the relevant compiler, linter, and test checks for every touched package (e.g., `cargo check --workspace`, `cargo test --workspace`, `cargo clippy --workspace --all-targets`, `npm run lint`, `pytest`, etc.).
- Never commit broken builds or unverified edits, and report only checks that actually ran after the final edit.

---

## Rule 5 — Unified Version Releases

- Whenever releasing a new version, bump the version consistently across `Cargo.toml`, `crates/secure-my-env-cli/Cargo.toml` (`secure-my-env-core` dependency version), `packages/node/package.json`, `packages/python/Cargo.toml`, `packages/python/pyproject.toml`, `packages/vscode/package.json`, and `packages/vscode/package-lock.json`.
- After pushing verified commits to `origin main`, also create and push the matching annotated or lightweight Git tag (`git tag vX.Y.Z && git push origin vX.Y.Z`) so `.github/workflows/release.yml` creates the GitHub Release and publishes all 5 registries together.
