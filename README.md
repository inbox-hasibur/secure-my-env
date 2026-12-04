<div align="center">

<img src="assets/logo.svg" width="84" alt="SecureMyEnv Logo" />

# SecureMyEnv

[![Rust](https://img.shields.io/badge/Rust-Core-181717?style=flat-square&logo=rust&logoColor=white)](crates/secure-my-env-core)
[![Crypto](https://img.shields.io/badge/Crypto-Argon2id_%2B_AES--256--GCM-10b981?style=flat-square)](documentation/about_project.md)
[![WASM](https://img.shields.io/badge/WASM-wasm--bindgen-654ff0?style=flat-square&logo=webassembly&logoColor=white)](crates/secure-my-env-wasm)
[![npm](https://img.shields.io/badge/npm-secure--my--env-cb3837?style=flat-square&logo=nodedotjs&logoColor=white)](packages/node)
[![PyPI](https://img.shields.io/badge/PyPI-secure--my--env-3776ab?style=flat-square&logo=python&logoColor=white)](packages/python)
[![VS Code & Open VSX](https://img.shields.io/badge/IDE-VS_Code_%26_Open_VSX-007acc?style=flat-square&logo=vscodium&logoColor=white)](packages/vscode)
[![License: MIT](https://img.shields.io/badge/License-MIT-0284c7?style=flat-square)](LICENSE)

*Encrypt your `.env` with one memorable passphrase, commit `.env.enc` safely to GitHub, and restore anywhere with smart merge.*  
*No cloud, no key files, zero lock-in.*

<br />

<img src="assets/showcase.svg" alt="SecureMyEnv Showcase" width="880" />

</div>

---

## ✨ Features

- 🔐 **Password-Only Rust Crypto:** Derives keys with `Argon2id` and encrypts locally using `AES-256-GCM` with fresh random salt, nonce, and header AAD (`zeroize` memory wiping).
- 📋 **Auto-Read & Paste Fallback:** `push` reads your local `.env` automatically, or accepts pasted secrets via CLI (`secure-my-env push "KEY=VALUE..."`) or the IDE sidebar drawer.
- 🔀 **Smart Interactive Merge:** `pull` detects local `.env` conflicts and lets you **Merge (Add New Keys Only)**, **Overwrite**, or **Skip** without losing local overrides.
- 🧩 **1-Click IDE Extension:** Works natively across **VS Code, Antigravity, Cursor, and Windsurf** via Activity Bar sidebar, Status Bar pill, and Explorer context menus.
- 🛡️ **Automatic `.gitignore` Guard:** Ensures `.env` and `.env.*` stay ignored while `!.env.enc` and `!.env.example` remain trackable in Git.

---

## 🚀 Quick Start

**Install on your favorite platform:**

- **VS Code / Antigravity / Cursor:** Search **`SecureMyEnv`** (`incodebd.secure-my-env`) in Extensions Marketplace or Open VSX
- **Node.js (npm):** `npm i -g secure-my-env` *(or zero-install: `npx secure-my-env push`)*
- **Python (PyPI):** `pip install secure-my-env`
- **Rust (Cargo):** `cargo install secure-my-env-cli`

**Run anywhere in 3 commands:**

```bash
secure-my-env push                         # Encrypt local .env -> .env.enc
secure-my-env push "PORT=3000\nAPI_KEY=…"  # Push directly from pasted secrets
secure-my-env pull                         # Decrypt & Merge / Overwrite / Skip
```

> **Tip:** Both `push` / `pull` and legacy aliases `pack` / `unpack` are supported. Encryption is 100% local—pick a strong passphrase you reliably remember, as lost passphrases cannot be recovered.

---

<details>
<summary><strong>🏗️ Tech Stack &amp; Architecture</strong></summary>

<br />

**One Rust Core, Every Platform:** All cryptography, `.env` parsing, diff/merge rules, and `.gitignore` protection live inside [`secure-my-env-core`](crates/secure-my-env-core) and compile natively to CLI, PyO3, and WebAssembly.

```text
secure-my-env-core (Argon2id + AES-256-GCM + Parser + Diff/Merge + .gitignore Guard)
  ├── secure-my-env-cli   (Native Rust CLI -> `secure-my-env`)
  ├── secure-my-env-wasm  (wasm-bindgen -> packages/node & packages/vscode)
  └── secure_my_env_py    (PyO3 + Maturin -> packages/python)
```

| Package | Target | Mechanism | Location |
| :--- | :--- | :--- | :--- |
| `secure-my-env-core` | Rust library | Pure `no-fs` Rust engine | [`crates/secure-my-env-core`](crates/secure-my-env-core) |
| `secure-my-env-cli` | Rust binary (`secure-my-env`) | Native `clap` + `rpassword` + `dialoguer` | [`crates/secure-my-env-cli`](crates/secure-my-env-cli) |
| `secure-my-env-wasm` | WebAssembly bridge | `wasm-bindgen` (`nodejs`) | [`crates/secure-my-env-wasm`](crates/secure-my-env-wasm) |
| `secure-my-env` (npm) | Node.js `>=18` | Zero-dep JS CLI over WASM | [`packages/node`](packages/node) |
| `secure-my-env` (PyPI) | Python `>=3.9` | PyO3 `_native` + Maturin wheel | [`packages/python`](packages/python) |
| `incodebd.secure-my-env` | VS Code / Antigravity / Cursor | Activity Bar Webview + Status Bar + WASM | [`packages/vscode`](packages/vscode) |

**Deep-Dive Docs:** [Architecture & `.env.enc` Binary Format](documentation/about_project.md) · [Roadmap & Backlog](documentation/backlog.md) · [Codebase Map](documentation/codebase_map.md) · [Changelog](documentation/changelog.md) · Maintained by [Incode BD](mailto:contact@incodebd.com)

</details>
