# envpack

**Zero-friction encrypted `.env` packer for GitHub — one core engine for CLI, VS Code, Node.js, and Python.**

---

## Why envpack?

Cloning a repository from GitHub shouldn't mean getting blocked by missing `.env` files—or asking teammates to paste database passwords and API keys into Slack, Discord, or WhatsApp.

`envpack` turns your local `.env` into a single encrypted `.env.enc` file that is safe to commit right next to your code. Anyone on your team who pulls the repo and knows the shared passphrase can unpack their environment in seconds.

---

## Key Features

- **Auto-Read or Copy-Paste:** Automatically reads your local `.env` file, or accepts direct copy-pasted variables (`envpack pack "KEY=VALUE..."` in the terminal or a visual paste box in VS Code).
- **Military-Grade Local Encryption:** Derives keys with **Argon2id** and encrypts with **AES-256-GCM** using a fresh random salt and nonce on every pack—producing a commit-safe `.env.enc` bundle with zero cloud servers or telemetry.
- **Smart Interactive Unpack:** Detects if you already have a local `.env` and lets you choose **Overwrite**, **Merge (Add New Keys Only)**, or **Skip** so local overrides are never wiped by accident.
- **Automatic `.gitignore` Safety Guard:** Checks and updates `.gitignore` automatically so plaintext `.env` secrets are ignored while `!.env.enc` and `!.env.example` stay tracked.
- **Passphrase Reminder Before Locking:** Displays a clear reminder before encrypting to pick a strong passphrase you reliably remember—because everything stays 100% local, lost passphrases cannot be recovered.

---

## Quick Usage

| Platform | Install / Access | Pack (`.env` -> `.env.enc`) | Unpack (`.env.enc` -> `.env`) |
| :--- | :--- | :--- | :--- |
| **VS Code Extension** | Install **EnvPack** from Marketplace | Click **`[🔒 Pack Env]`** (or paste secrets in prompt) | Click **`[🔓 Unpack Env]`** & pick Overwrite / Merge / Skip |
| **NPM (Node.js)** | `npm i -g envpack` or `npx envpack` | `npx envpack pack` | `npx envpack unpack` |
| **Python (PyPI)** | `pip install envpack-cli` | `envpack pack` | `envpack unpack` |
| **Rust CLI** | `cargo install envpack-cli` | `envpack pack` or `envpack pack "KEY=VAL"` | `envpack unpack` |

---

## Typical Team Workflow

1. **Pack once:** Run `envpack pack` (or click **Pack Env** in VS Code), enter your passphrase, and commit `.env.enc` + `.gitignore` to GitHub.
2. **Pull & unpack:** A teammate clones the repo, runs `envpack unpack`, enters the passphrase, and gets a working `.env` immediately.
3. **Update safely:** When new keys are added to `.env.enc`, teammates run `envpack unpack` and pick **Merge (Add New Keys Only)** to pull new variables without overwriting their local settings.

---

## Project Documentation

- [Architecture & Specification](documentation/about_project.md) — Monorepo design, `.env.enc` binary format, security model, and repository file tree.
- [Feature List & Roadmap](documentation/backlog.md) — Complete capability checklist, 5-sprint delivery plan, and future icebox.
