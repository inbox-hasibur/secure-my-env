# SecureMyEnv for VS Code, Antigravity & Cursor

**Zero-friction encrypted `.env` push/pull and smart merging right inside your editor.**

Stop getting stuck after cloning a GitHub repository without `.env` secrets—or pasting database credentials into chat apps. **SecureMyEnv** encrypts your `.env` locally with **Argon2id + AES-256-GCM** into a commit-safe `.env.enc` file powered by Rust & WebAssembly.

---

## Features

- **Activity Bar Sidebar Panel:** Live status card for `.env`, `.env.enc`, and `.gitignore`, plus one-click **Push** and **Pull** buttons.
- **Visual Paste Fallback:** No `.env` file on disk? Toggle **Paste .env instead** right inside the sidebar and push pasted secrets directly to `.env.enc`.
- **Smart Interactive Pull:** Detects existing local `.env` files and shows key-level diff counts with **Merge (Add New Keys Only)**, **Overwrite**, or **Skip**.
- **Explorer Context Menus & Status Bar Pill:** Right-click `.env` or `.env.enc` in Explorer, or click `$(lock) SecureMyEnv` in the Status Bar for Quick Actions.
- **Automatic `.gitignore` Safety Guard:** Keeps `.env` and `.env.*` ignored while explicitly tracking `!.env.enc` and `!.env.example`.
- **100% Local & Cross-Platform Compatible:** Zero cloud servers or recovery backdoors. `.env.enc` files are byte-for-byte compatible with the `secure-my-env` Rust CLI and `npx secure-my-env push`.

---

## Commands

| Command | Action |
| :--- | :--- |
| `SecureMyEnv: Push .env` (`secure-my-env.push`) | Encrypt local `.env` into `.env.enc` (or prompt to paste if missing) |
| `SecureMyEnv: Paste & Push .env` (`secure-my-env.pushPaste`) | Paste `.env` variables directly and encrypt to `.env.enc` |
| `SecureMyEnv: Pull .env.enc` (`secure-my-env.pull`) | Decrypt `.env.enc` with Merge / Overwrite / Skip prompt |
| `SecureMyEnv: Quick Actions` (`secure-my-env.quickMenu`) | Open Status Bar menu with workspace summary |

---

## Security

- **Key Derivation:** Argon2id (`v0x13`, 64 MiB, 3 iterations, 1 lane) with a fresh 16-byte random salt per encryption.
- **Encryption:** AES-256-GCM with a fresh 12-byte random nonce and 37-byte authenticated header prefix (AAD).
- **Passphrase Reminder:** Choose a strong passphrase you reliably remember—lost passphrases cannot be recovered.
