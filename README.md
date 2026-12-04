<div align="center">

<img src="packages/vscode/media/icon.png" width="72" alt="EnvPack Logo" />

# EnvPack

[![Rust](https://img.shields.io/badge/Rust-Core-000000?logo=rust&logoColor=white)](crates/envpack-core)
[![Crypto](https://img.shields.io/badge/Crypto-Argon2id%20%2B%20AES--256--GCM-10b981)](documentation/about_project.md)
[![WASM](https://img.shields.io/badge/WebAssembly-wasm--bindgen-654ff0?logo=webassembly&logoColor=white)](crates/envpack-wasm)
[![npm](https://img.shields.io/badge/npm-envpack--cli-cb3837?logo=npm&logoColor=white)](packages/node)
[![PyPI](https://img.shields.io/badge/PyPI-envpack--cli-3776ab?logo=pypi&logoColor=white)](packages/python)
[![VS Code & Open VSX](https://img.shields.io/badge/IDE-VS%20Code%20%7C%20Open%20VSX-007acc?logo=visualstudiocode&logoColor=white)](packages/vscode)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

*Encrypt your `.env` with one memorable passphrase, commit `.env.enc` safely to GitHub, and unpack anywhere with smart merge.*  
*No cloud, no key files, zero lock-in.*

<br />

<img src="assets/preview.svg" alt="EnvPack Preview" width="880" />

</div>

---

## ✨ Features

- 🔐 **Password-Only Rust Crypto:** Derives keys with `Argon2id` and encrypts locally using `AES-256-GCM` with fresh random salt, nonce, and header AAD per pack (`zeroize` memory wiping).
- 📋 **Auto-Read & Paste Fallback:** Automatically reads your local `.env`, or accepts direct copy-pasted variables via CLI (`envpack pack "KEY=VALUE..."`) or the visual IDE drawer.
- 🔀 **Smart Interactive Merge:** Detects local `.env` conflicts on unpack and lets you **Merge (Add New Keys Only)**, **Overwrite**, or **Skip** without wiping local overrides.
- 🧩 **1-Click IDE Extension:** Works natively across **VS Code, Antigravity, Cursor, and Windsurf** via Activity Bar sidebar, Status Bar pill, and Explorer context menus.
- 🛡️ **Automatic `.gitignore` Guard:** Ensures `.env` and `.env.*` stay ignored while `!.env.enc` and `!.env.example` remain trackable in Git.

---

## 🚀 Quick Start

**Install on your favorite platform:**

- **VS Code / Antigravity / Cursor:** Search **`EnvPack`** in Extensions Marketplace or Open VSX
- **Node.js (npm):** `npm i -g envpack-cli` *(or zero-install: `npx envpack-cli pack`)*
- **Python (PyPI):** `pip install envpack-cli`
- **Rust (Cargo):** `cargo install envpack-cli`

**Run anywhere in 3 commands:**

```bash
envpack pack                         # Encrypt local .env -> .env.enc
envpack pack "PORT=3000\nAPI_KEY=…"  # Pack directly from pasted secrets
envpack unpack                       # Decrypt & Merge / Overwrite / Skip
```

> **Passphrase Tip:** Pick a strong passphrase you reliably remember (or store it in a password manager). Encryption is 100% local—lost passphrases cannot be recovered.

---

<details>
<summary><strong>🏗️ Tech Stack &amp; Architecture</strong></summary>

<br />

**One Rust Core, Every Platform:** All cryptography, `.env` parsing, diff/merge rules, and `.gitignore` protection live inside [`envpack-core`](crates/envpack-core) and compile natively to CLI, PyO3, and WebAssembly.

```text
envpack-core (Argon2id + AES-256-GCM + Parser + Diff/Merge + .gitignore Guard)
  ├── envpack-cli   (Native Rust CLI)
  ├── envpack-wasm  (wasm-bindgen -> packages/node & packages/vscode)
  └── envpack_py    (PyO3 + Maturin -> packages/python)
```

| Package | Target | Mechanism | Location |
| :--- | :--- | :--- | :--- |
| `envpack-core` | Rust library | Pure `no-fs` Rust engine | [`crates/envpack-core`](crates/envpack-core) |
| `envpack-cli` | Rust binary (`envpack`) | Native `clap` + `rpassword` + `dialoguer` | [`crates/envpack-cli`](crates/envpack-cli) |
| `envpack-wasm` | WebAssembly bridge | `wasm-bindgen` (`nodejs`) | [`crates/envpack-wasm`](crates/envpack-wasm) |
| `envpack-cli` (npm) | Node.js `>=18` | Zero-dep JS CLI over WASM | [`packages/node`](packages/node) |
| `envpack-cli` (PyPI) | Python `>=3.9` | PyO3 `_native` + Maturin wheel | [`packages/python`](packages/python) |
| `envpack` (VSIX) | VS Code / Antigravity / Cursor | Activity Bar Webview + Status Bar + WASM | [`packages/vscode`](packages/vscode) |

**Deep-Dive Docs:** [Architecture & `.env.enc` Binary Format](documentation/about_project.md) · [Roadmap & Backlog](documentation/backlog.md) · [Codebase Map](documentation/codebase_map.md) · [Changelog](documentation/changelog.md)

</details>
