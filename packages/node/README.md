# secure-my-env

**Zero-friction encrypted `.env` packer and smart merger powered by Rust & WebAssembly.**

Encrypt local `.env` files into GitHub-safe `.env.enc` bundles with `Argon2id` + `AES-256-GCM`, and unpack anywhere with interactive **Merge (Add New Keys Only)**, **Overwrite**, or **Skip** conflict resolution.

## Quick Start

```bash
# Install globally or run via npx
npm i -g secure-my-env
npx secure-my-env pack

# Pack local .env -> .env.enc (auto-protects .gitignore)
secure-my-env pack

# Pack directly from pasted variables without a .env file
secure-my-env pack "PORT=3000\nAPI_KEY=secret"

# Decrypt .env.enc -> .env with interactive Merge / Overwrite / Skip
secure-my-env unpack
```

## Programmatic API

```js
const { pack, unpack, diffEnv, mergeEnv, ensureGitignore } = require("secure-my-env");

const encrypted = pack("PORT=3000\nAPI_KEY=secret\n", "my-passphrase");
const plaintext = unpack(encrypted, "my-passphrase");
```

Full documentation and multi-platform tools: https://github.com/inbox-hasibur/secure-my-env
