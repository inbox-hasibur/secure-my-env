# secure-my-env (`SecureMyEnv`) — Architecture & Technical Specification

## 1. Overview: "One Rust Core, Every Platform"

**`secure-my-env`** (**SecureMyEnv**, by **Incode BD**) is built around a single, memory-safe Rust engine (`secure-my-env-core`) that encapsulates all cryptography, `.env` parsing, diff/merge logic, and `.gitignore` protection. Every user-facing interface delegates to this single source of truth so encryption formats, merge behavior, and security guarantees stay identical across terminals, editors, and language ecosystems.

```text
                        +-----------------------------+
                        |     secure-my-env-core      |
                        |     Argon2id + AES-GCM      |
                        |     .env Parser & Merge     |
                        |     .gitignore Guard        |
                        +--------------+--------------+
                                       |
           +---------------------------+---------------------------+
           |                           |                           |
           v                           v                           v
+---------------------+    +-----------------------+    +---------------------+
|  secure-my-env-cli  |    |  secure-my-env-wasm   |    |    PyO3 Bindings    |
|  Native Rust CLI    |    |    (wasm-bindgen)     |    |      (Maturin)      |
+---------------------+    +-----------+-----------+    +----------+----------+
                                       |                           |
                           +-----------+-----------+               v
                           |                       |    +---------------------+
                           v                       v    |   packages/python   |
                +--------------------+   +------------+ | pip install         |
                |   packages/node    |   |packages/   | |   secure-my-env     |
                | npm i secure-my-env|   |   vscode   | +---------------------+
                +--------------------+   +------------+
```

### Layer Responsibilities

| Component | Path | Role |
| :--- | :--- | :--- |
| **Core Engine** | `crates/secure-my-env-core` | Argon2id key derivation, AES-256-GCM encryption/decryption, `.env` parser/serializer, key-level diff & merge engine, `.gitignore` safety guard |
| **Native CLI** | `crates/secure-my-env-cli` | Standalone `secure-my-env` binary (`secure-my-env push`, `secure-my-env push "<pasted>"`, `secure-my-env pull`, plus `pack`/`unpack` aliases) with interactive prompts and masked passphrase entry |
| **WASM Bridge** | `crates/secure-my-env-wasm` | Thin `wasm-bindgen` wrapper exposing `secure-my-env-core` functions to JavaScript/TypeScript (`cdylib` + `rlib`) |
| **Node.js / NPM** | `packages/node` | Cross-platform `secure-my-env` NPM CLI (`npx secure-my-env push`, `npm i -g secure-my-env`) powered by the compiled WASM module |
| **VS Code Extension** | `packages/vscode` | `SecureMyEnv` (`incodebd.secure-my-env`) — 1-click **Push** (`secure-my-env.push`) and **Pull** (`secure-my-env.pull`) commands, conflict resolution quick-picks, and paste fallback UI backed by `secure-my-env-wasm` |
| **Python Package** | `packages/python` | Native Python CLI/library built with Maturin + PyO3 (`pip install secure-my-env`, `import secure_my_env`) |

---

## 2. Versioned `.env.enc` Binary Format Specification

Every packed `.env.enc` file uses a compact, deterministic, self-identifying binary layout so future format upgrades remain backward-compatible and header metadata cannot be silently forged.

### Binary Byte Layout (Format Version `0x01`)

| Offset | Size (Bytes) | Field | Details |
| :--- | :--- | :--- | :--- |
| `0x00` | `8` | **Magic Header** | Fixed ASCII signature `SMYENV1\0` (`0x53 0x4D 0x59 0x45 0x4E 0x56 0x31 0x00`) |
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
   - Verify Magic Header equals `SMYENV1\0` and Version is supported (`0x01`).
   - Derive the 256-bit key from user passphrase and stored 16-byte Salt.
   - Authenticate and decrypt using stored 12-byte Nonce, 37-byte AAD, and trailing 16-byte GCM tag.
   - If authentication fails (wrong passphrase or corrupted/tampered file), fail immediately without writing or modifying any files on disk.

---

## 3. Security Guarantees

- **Memory Wiping (`zeroize`):** Passphrases, derived 256-bit encryption keys, and decrypted plaintext buffers are wrapped with `zeroize` / `Zeroizing` so sensitive material is scrubbed from RAM immediately after encryption or decryption completes or errors out.
- **No Nonce or Salt Reuse:** Every `secure-my-env push` invocation generates a brand-new 16-byte salt and 12-byte nonce from the OS CSPRNG (`rand` / `getrandom`). Re-pushing identical secrets with the same passphrase produces an entirely different ciphertext.
- **`.gitignore` Auto-Guard:** Before completing a `push` or `pull` workflow, `secure-my-env` inspects the project `.gitignore`. If missing or unprotected, it safely appends rules to ignore `.env` and `.env.*` while explicitly keeping `!.env.enc` and `!.env.example` tracked. Existing user ignore rules are preserved without overwriting.
- **Zero Cloud & Zero Recovery Backdoor:** All crypto executes 100% locally on the user's machine. No keys, salts, hashes, or secrets leave the workstation.

---

## 4. Workflows & UX Behavior

### 4.1 Auto-Read + Copy-Paste Fallback (`push`)

1. **Auto-Read Mode (Default):**
   - When `secure-my-env push` runs (CLI or VS Code), `secure-my-env` auto-detects `.env` or `.env.local` in the workspace/current directory.
   - If present and non-empty, it reads the file directly, runs the `.gitignore` safety guard, prompts for an encryption **Password**, writes `.env.enc`, and stages/commits ONLY `.env.enc` and `.gitignore` (`git commit --only -m "Pushed"`) + pushes to the Git remote if configured.
2. **Copy-Paste Fallback Mode:**
   - **CLI:** Users can pass raw `.env` text directly (`secure-my-env push "PORT=3000\nDATABASE_URL=postgres://..."`), or if no `.env`/`.env.local` exists, choose to paste multi-line variables interactively.
   - **VS Code Extension:** If no `.env` or `.env.local` file exists when clicking **Push** (or when invoking paste mode), VS Code opens a visual multi-line paste drawer where developers can paste secrets directly.
   - Pasted input is validated/normalized by the `.env` parser before encryption.

### 4.2 Interactive Merge Conflict Resolution (`pull`)

When running `secure-my-env pull` (or legacy alias `unpack`):

1. **Git Remote Sync:** If inside a Git repository with an upstream branch, `pull` quietly runs `git fetch` and updates local `.env.enc` from upstream without touching other code files.
2. **No local `.env` / `.env.local` exists:** Decrypts `.env.enc` and writes `.env` cleanly after verifying `.gitignore` protection.
3. **Local `.env` / `.env.local` already exists:**
   - `secure-my-env-core` parses both the local file and the decrypted `.env.enc` into key/entry ASTs.
   - Computes key-level differences: new keys in `.env.enc`, matching keys, and conflicting keys with different local values.
   - Prompts the user to choose one action:
     - **Overwrite:** Replace local env file completely with the decrypted `.env.enc` payload.
     - **Merge (Add New Keys Only):** Preserve all existing local keys, values, and comments untouched; append only keys present in `.env.enc` that are missing locally.
     - **Skip:** Cancel writing and leave local files untouched.

### 4.3 Password Insight UX

Before prompting for a password during `push`, both the CLI and VS Code extension display a highlighted reminder:

> **Password Insight:** Use a password you **always remember** (or already trust in a password manager) — lost passwords cannot be recovered.

During `push`, the user is asked to enter and confirm the password (masked input) to prevent accidental typos before creating `.env.enc`.

---

## 5. Repository File Tree

Complete file layout of the `secure-my-env` repository (excluding `target/`, `node_modules/`, and `.git/`):

```text
secure-my-env/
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
│   ├── favicon.ico
│   ├── favicon.png
│   ├── logo.png
│   └── showcase.svg
├── crates/
│   ├── secure-my-env-cli/
│   │   ├── Cargo.toml
│   │   ├── src/
│   │   │   ├── commands.rs
│   │   │   └── main.rs
│   │   └── tests/
│   │       └── cli_integration.rs
│   ├── secure-my-env-core/
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── crypto.rs
│   │       ├── error.rs
│   │       ├── format.rs
│   │       ├── gitignore.rs
│   │       ├── lib.rs
│   │       ├── merge.rs
│   │       └── parser.rs
│   └── secure-my-env-wasm/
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
    │   ├── .npmignore
    │   ├── README.md
    │   ├── bin/
    │   │   └── secure-my-env.js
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
    │   │   └── secure_my_env/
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
        │   ├── icon.png
        │   └── secure-my-env-icon.svg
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
