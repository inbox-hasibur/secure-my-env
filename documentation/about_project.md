# envpack — Architecture & Technical Specification

## 1. Overview: "One Rust Core, Every Platform"

**envpack** is built around a single, memory-safe Rust engine (`envpack-core`) that encapsulates all cryptography, `.env` parsing, diff/merge logic, and `.gitignore` protection. Every user-facing interface delegates to this single source of truth so encryption formats, merge behavior, and security guarantees stay identical across terminals, editors, and language ecosystems.

```text
                        +------------------------+
                        |      envpack-core      |
                        |  Argon2id + AES-GCM    |
                        |  .env Parser & Merge   |
                        |  .gitignore Guard      |
                        +-----------+------------+
                                    |
          +-------------------------+-------------------------+
          |                         |                         |
          v                         v                         v
+-------------------+    +---------------------+    +-------------------+
|    envpack-cli    |    |    envpack-wasm     |    |   PyO3 Bindings   |
|  Native Rust CLI  |    |   (wasm-bindgen)    |    |     (Maturin)     |
+-------------------+    +----------+----------+    +---------+---------+
                                    |                         |
                          +---------+---------+               v
                          |                   |     +-------------------+
                          v                   v     |  packages/python  |
                +-----------------+ +--------------+ | pip install envpack|
                |  packages/node  | |packages/vscode| +-------------------+
                | npm i envpack   | |VS Code Ext.  |
                +-----------------+ +--------------+
```

### Layer Responsibilities

| Component | Path | Role |
| :--- | :--- | :--- |
| **Core Engine** | `crates/envpack-core` | Argon2id key derivation, AES-256-GCM encryption/decryption, `.env` parser/serializer, key-level diff & merge engine, `.gitignore` safety guard |
| **Native CLI** | `crates/envpack-cli` | Standalone `envpack` binary (`envpack pack`, `envpack pack "<pasted>"`, `envpack unpack`) with interactive prompts and masked passphrase entry |
| **WASM Bridge** | `crates/envpack-wasm` | Thin `wasm-bindgen` wrapper exposing `envpack-core` functions to JavaScript/TypeScript (`cdylib` + `rlib`) |
| **Node.js / NPM** | `packages/node` | Cross-platform `envpack` NPM CLI (`npx envpack`, `npm i -g envpack`) powered by the compiled WASM module |
| **VS Code Extension** | `packages/vscode` | Visual 1-click `[🔒 Pack Env]` and `[🔓 Unpack Env]` commands, conflict resolution quick-picks, and paste fallback UI backed by `envpack-wasm` |
| **Python Package** | `packages/python` | Native Python CLI/library built with Maturin + PyO3 (`pip install envpack`) |

---

## 2. Versioned `.env.enc` Binary Format Specification

Every packed `.env.enc` file uses a compact, deterministic, self-identifying binary layout so future format upgrades remain backward-compatible and header metadata cannot be silently forged.

### Binary Byte Layout (Format Version `0x01`)

| Offset | Size (Bytes) | Field | Details |
| :--- | :--- | :--- | :--- |
| `0x00` | `8` | **Magic Header** | Fixed ASCII signature `ENVPACK\0` (`0x45 0x4E 0x56 0x50 0x41 0x43 0x4B 0x00`) |
| `0x08` | `1` | **Format Version** | Unsigned 8-bit integer (`0x01` for v1) |
| `0x09` | `16` | **Salt** | 128-bit cryptographically random salt generated per pack for Argon2id |
| `0x19` | `12` | **Nonce** | 96-bit cryptographically random nonce generated per pack for AES-256-GCM |
| `0x25` | `N + 16` | **Ciphertext + Auth Tag** | AES-256-GCM encrypted UTF-8 `.env` payload followed immediately by the 16-byte GCM authentication tag |

**Minimum valid file size:** `8 + 1 + 16 + 12 + 16 = 53` bytes (for an empty payload).

### Cryptographic Construction

1. **Key Derivation (`Argon2id`):**
   - Variant: Argon2id (`v0x13`).
   - Input: User passphrase (UTF-8 bytes) + fresh 16-byte random Salt.
   - Output: 32-byte (256-bit) symmetric encryption key.
   - Baseline parameters (v1): Memory-hard configuration aligned with OWASP recommendations (`m_cost = 65536` KiB / 64 MiB, `t_cost = 3` iterations, `p_cost = 1` lane for identical native and WASM execution).
2. **Authenticated Encryption (`AES-256-GCM`):**
   - Key: 256-bit key derived from Argon2id.
   - Nonce: Fresh 12-byte random nonce per pack.
   - **Additional Authenticated Data (AAD):** The 37-byte header prefix (`Magic Header || Version || Salt || Nonce`) is passed as AAD so any tampering with header bytes, version byte, salt, or nonce fails GCM verification.
   - Plaintext: UTF-8 encoded `.env` contents.
3. **Validation on Unpack:**
   - Verify Magic Header equals `ENVPACK\0` and Version is supported (`0x01`).
   - Derive the 256-bit key from user passphrase and stored 16-byte Salt.
   - Authenticate and decrypt using stored 12-byte Nonce, 37-byte AAD, and trailing 16-byte GCM tag.
   - If authentication fails (wrong passphrase or corrupted/tampered file), fail immediately without writing or modifying any files on disk.

---

## 3. Security Guarantees

- **Memory Wiping (`zeroize`):** Passphrases, derived 256-bit encryption keys, and decrypted plaintext buffers are wrapped with `zeroize` / `Zeroizing` so sensitive material is scrubbed from RAM immediately after encryption or decryption completes or errors out.
- **No Nonce or Salt Reuse:** Every `envpack pack` invocation generates a brand-new 16-byte salt and 12-byte nonce from the OS CSPRNG (`rand` / `getrandom`). Re-packing identical secrets with the same passphrase produces an entirely different ciphertext.
- **`.gitignore` Auto-Guard:** Before completing a `pack` or `unpack` workflow, `envpack` inspects the project `.gitignore`. If missing or unprotected, it safely appends rules to ignore `.env` and `.env.*` while explicitly keeping `!.env.enc` and `!.env.example` tracked. Existing user ignore rules are preserved without overwriting.
- **Zero Cloud & Zero Recovery Backdoor:** All crypto executes 100% locally on the user's machine. No keys, salts, hashes, or secrets leave the workstation.

---

## 4. Workflows & UX Behavior

### 4.1 Auto-Read + Copy-Paste Fallback (`pack`)

1. **Auto-Read Mode (Default):**
   - When `envpack pack` runs (CLI or VS Code), `envpack` checks for `.env` in the workspace/current directory.
   - If `.env` exists and is non-empty, it reads the file directly, runs the `.gitignore` safety guard, prompts for a passphrase, and writes `.env.enc`.
2. **Copy-Paste Fallback Mode:**
   - **CLI:** Users can pass raw `.env` text directly (`envpack pack "PORT=3000\nDATABASE_URL=postgres://..."`), or if `.env` is missing, choose to paste multi-line variables interactively.
   - **VS Code Extension:** If no `.env` file exists when clicking **`[🔒 Pack Env]`** (or when invoking paste mode), VS Code opens a visual multi-line paste prompt/editor box where developers can paste `.env` content directly.
   - Pasted input is validated/normalized by the `.env` parser before encryption (and optionally written to local `.env` if desired).

### 4.2 Interactive Merge Conflict Resolution (`unpack`)

When running `envpack unpack`:

1. **No local `.env` exists:** Decrypts `.env.enc` and writes `.env` cleanly after verifying `.gitignore` protection.
2. **Local `.env` already exists:**
   - `envpack-core` parses both the local `.env` and the decrypted `.env.enc` into key/entry ASTs.
   - Computes key-level differences: new keys in `.env.enc`, matching keys, and conflicting keys with different local values.
   - Prompts the user to choose one action:
     - **Overwrite:** Replace local `.env` completely with the decrypted `.env.enc` payload.
     - **Merge (Add New Keys Only):** Preserve all existing local keys, values, and comments untouched; append only keys present in `.env.enc` that are missing locally.
     - **Skip:** Cancel writing to `.env` and leave local files untouched.

### 4.3 Passphrase Reminder UX

Before prompting for a passphrase during `pack`, both the CLI and VS Code extension display a concise reminder:

> *Tip: Use a strong passphrase you can reliably remember (or save it in a password manager). `envpack` encrypts 100% locally — lost passphrases cannot be recovered.*

During `pack`, the user is asked to enter and confirm the passphrase (masked input) to prevent accidental typos before creating `.env.enc`.

---

## 5. Repository File Tree

Complete file layout of the `envpack` repository (excluding `target/`, `node_modules/`, and `.git/`):

```text
envpack/
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── release.yml
├── .gitignore
├── AGENTS.md
├── Cargo.lock
├── Cargo.toml
├── LICENSE
├── README.md
├── assets/
│   └── preview.svg
├── crates/
│   ├── envpack-cli/
│   │   ├── Cargo.toml
│   │   ├── src/
│   │   │   ├── commands.rs
│   │   │   └── main.rs
│   │   └── tests/
│   │       └── cli_integration.rs
│   ├── envpack-core/
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── crypto.rs
│   │       ├── error.rs
│   │       ├── format.rs
│   │       ├── gitignore.rs
│   │       ├── lib.rs
│   │       ├── merge.rs
│   │       └── parser.rs
│   └── envpack-wasm/
│       ├── Cargo.toml
│       └── src/
│           └── lib.rs
├── documentation/
│   ├── about_project.md
│   ├── backlog.md
│   ├── changelog.md
│   └── codebase_map.md
└── packages/
    ├── node/
    │   ├── README.md
    │   ├── bin/
    │   │   └── envpack.js
    │   ├── package.json
    │   ├── src/
    │   │   ├── index.d.ts
    │   │   └── index.js
    │   └── tests/
    │       └── node.test.mjs
    ├── python/
    │   ├── Cargo.lock
    │   ├── Cargo.toml
    │   ├── pyproject.toml
    │   ├── python/
    │   │   └── envpack/
    │   │       ├── __init__.py
    │   │       ├── __main__.py
    │   │       └── cli.py
    │   ├── src/
    │   │   └── lib.rs
    │   └── tests/
    │       └── test_python.py
    └── vscode/
        ├── .vscodeignore
        ├── README.md
        ├── media/
        │   ├── envpack-icon.svg
        │   └── icon.png
        ├── package-lock.json
        ├── package.json
        ├── src/
        │   ├── commands.ts
        │   ├── coreBridge.ts
        │   ├── extension.ts
        │   ├── sidebarProvider.ts
        │   └── workspaceService.ts
        ├── tests/
        │   └── vscode.test.mjs
        └── tsconfig.json
```
