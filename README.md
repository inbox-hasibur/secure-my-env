<div align="center">

<img src="packages/vscode/media/icon.png" width="72" alt="SecureMyEnv Logo" />

# SecureMyEnv

[![Rust](https://img.shields.io/badge/Rust-Core-000000?logo=rust&logoColor=white)](crates/secure-my-env-core)
[![Crypto](https://img.shields.io/badge/Crypto-Argon2id%20%2B%20AES--256--GCM-10b981)](documentation/about_project.md)
[![WASM](https://img.shields.io/badge/WebAssembly-wasm--bindgen-654ff0?logo=webassembly&logoColor=white)](crates/secure-my-env-wasm)
[![npm](https://img.shields.io/badge/npm-secure--my--env-cb3837?logo=npm&logoColor=white)](packages/node)
[![PyPI](https://img.shields.io/badge/PyPI-secure--my--env-3776ab?logo=pypi&logoColor=white)](packages/python)
[![VS Code & Open VSX](https://img.shields.io/badge/IDE-VS%20Code%20%7C%20Open%20VSX-007acc?logo=visualstudiocode&logoColor=white)](packages/vscode)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

*Encrypt your `.env` with one memorable passphrase, commit `.env.enc` safely to GitHub, and unpack anywhere with smart merge.*  
*No cloud, no key files, zero lock-in.*

<br />

<img src="assets/preview.svg" alt="SecureMyEnv Preview" width="880" />

</div>

---

## ✨ Features

- 🔐 **Password-Only Rust Crypto:** Derives keys with `Argon2id` and encrypts locally using `AES-256-GCM` with fresh random salt, nonce, and header AAD per pack (`zeroize` memory wiping).
- 📋 **Auto-Read & Paste Fallback:** Automatically reads your local `.env`, or accepts direct copy-pasted variables via CLI (`secure-my-env pack "KEY=VALUE..."`) or the visual IDE drawer.
- 🔀 **Smart Interactive Merge:** Detects local `.env` conflicts on unpack and lets you **Merge (Add New Keys Only)**, **Overwrite**, or **Skip** without wiping local overrides.
- 🧩 **1-Click IDE Extension:** Works natively across **VS Code, Antigravity, Cursor, and Windsurf** via Activity Bar sidebar, Status Bar pill, and Explorer context menus.
- 🛡️ **Automatic `.gitignore` Guard:** Ensures `.env` and `.env.*` stay ignored while `!.env.enc` and `!.env.example` remain trackable in Git.

---

## 🚀 Quick Start

**Install on your favorite platform:**

- **VS Code / Antigravity / Cursor:** Search **`SecureMyEnv`** (`incodebd.secure-my-env`) in Extensions Marketplace or Open VSX
- **Node.js (npm):** `npm i -g secure-my-env` *(or zero-install: `npx secure-my-env pack`)*
- **Python (PyPI):** `pip install secure-my-env`
- **Rust (Cargo):** `cargo install secure-my-env-cli`

**Run anywhere in 3 commands:**

```bash
secure-my-env pack                         # Encrypt local .env -> .env.enc
secure-my-env pack "PORT=3000\nAPI_KEY=…"  # Pack directly from pasted secrets
secure-my-env unpack                       # Decrypt & Merge / Overwrite / Skip
```

> **Passphrase Tip:** Pick a strong passphrase you reliably remember (or store it in a password manager). Encryption is 100% local—lost passphrases cannot be recovered.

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
