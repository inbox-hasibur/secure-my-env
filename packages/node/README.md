# secure-my-env

**Zero-friction encrypted `.env` push/pull CLI and smart merger powered by Rust & WebAssembly.**

Encrypt local `.env` files into GitHub-safe `.env.enc` bundles with `Argon2id` + `AES-256-GCM`, and pull anywhere with interactive **Merge (Add New Keys Only)**, **Overwrite**, or **Skip** conflict resolution.

## Quick Start

```bash
# Install globally or run via npx
npm i -g secure-my-env
npx secure-my-env push

# Push local .env -> .env.enc (auto-protects .gitignore)
secure-my-env push

# Push directly from pasted variables without a .env file
secure-my-env push "PORT=3000\nAPI_KEY=secret"

# Pull .env.enc -> .env with interactive Merge / Overwrite / Skip
secure-my-env pull
```

## Programmatic API

```js
const { push, pull, diffEnv, mergeEnv, ensureGitignore } = require("secure-my-env");

const encrypted = push("PORT=3000\nAPI_KEY=secret\n", "my-passphrase");
const plaintext = pull(encrypted, "my-passphrase");
```

Full documentation and multi-platform tools: https://github.com/inbox-hasibur/secure-my-env
