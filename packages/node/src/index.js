"use strict";

const fs = require("node:fs");
const path = require("node:path");

function loadWasm() {
  try {
    return require("../pkg/secure_my_env_wasm.js");
  } catch (err) {
    if (
      err &&
      (err.code === "MODULE_NOT_FOUND" || /Cannot find module/i.test(String(err.message)))
    ) {
      throw new Error("Run npm run build:wasm first");
    }
    throw err;
  }
}

const wasm = loadWasm();

/** User-facing reminder displayed before creating a passphrase during `push`. */
const PASSPHRASE_TIP = wasm.passphrase_tip();

/** Returns the `secure-my-env` core version string. */
function version() {
  return wasm.version();
}

/** Normalizes pasted `.env` content (CRLF and single-line escaped `\n`). */
function normalizePasted(input) {
  return wasm.normalize_pasted(String(input ?? ""));
}

/** Encrypts `.env` plaintext into a `.env.enc` v1 `Uint8Array`. */
function push(plaintext, passphrase) {
  return wasm.push_env(String(plaintext ?? ""), String(passphrase ?? ""));
}

/** Decrypts `.env.enc` bytes back into UTF-8 `.env` text. */
function pull(bytes, passphrase) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return wasm.pull_env(input, String(passphrase ?? ""));
}

/** Alias for `push`: encrypts `.env` plaintext into a `.env.enc` v1 `Uint8Array`. */
function pack(plaintext, passphrase) {
  return push(plaintext, passphrase);
}

/** Alias for `pull`: decrypts `.env.enc` bytes back into UTF-8 `.env` text. */
function unpack(bytes, passphrase) {
  return pull(bytes, passphrase);
}

/** Computes key-level differences between `local` and `incoming` `.env` strings. */
function diffEnv(local, incoming) {
  return JSON.parse(wasm.diff_env_json(String(local ?? ""), String(incoming ?? "")));
}

/** Applies `strategy` (`"merge"`, `"overwrite"`, or `"skip"`) to local and incoming `.env` strings. */
function mergeEnv(local, incoming, strategy) {
  return JSON.parse(
    wasm.merge_env_json(String(local ?? ""), String(incoming ?? ""), String(strategy ?? ""))
  );
}

/** Ensures `.gitignore` content includes `.env`, `.env.*`, `!.env.enc`, and `!.env.example`. */
function ensureGitignore(existing = null) {
  return JSON.parse(wasm.ensure_gitignore_json(existing ?? null));
}

/** Counts unique parsed variable keys in a `.env` document using the core parser. */
function countKeys(envContent) {
  return diffEnv("", envContent).added.length;
}

/** Ensures `.gitignore` in the directory of `targetFilePath` includes `secure-my-env` safety rules. */
function applyGitignoreGuard(targetFilePath) {
  const dir = path.dirname(path.resolve(targetFilePath));
  const gitignorePath = path.join(dir, ".gitignore");
  const existing = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, "utf8") : null;
  const update = ensureGitignore(existing);
  if (update.changed) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(gitignorePath, update.content, "utf8");
  }
  return {
    path: gitignorePath,
    changed: update.changed,
    added_rules: update.added_rules,
  };
}

function writeFileEnsuringParent(filePath, data) {
  const dir = path.dirname(path.resolve(filePath));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, data);
}

/**
 * Encrypts `.env` file content (or inline `pasted` text) to `outputPath` (`.env.enc`).
 */
function pushFile(options = {}) {
  const {
    inputPath = ".env",
    outputPath = ".env.enc",
    pasted,
    passphrase,
    updateGitignore = true,
  } = options;

  let content;
  if (pasted !== undefined && pasted !== null) {
    content = normalizePasted(pasted);
    if (!content) {
      throw new Error("pasted .env content is empty");
    }
  } else {
    if (!fs.existsSync(inputPath)) {
      throw new Error(`input file '${inputPath}' does not exist`);
    }
    content = fs.readFileSync(inputPath, "utf8");
  }

  const keyCount = countKeys(content);
  const encrypted = push(content, passphrase);
  writeFileEnsuringParent(outputPath, encrypted);

  const gitignore = updateGitignore ? applyGitignoreGuard(outputPath) : null;
  return {
    keyCount,
    outputPath,
    bytesWritten: encrypted.length,
    gitignore,
  };
}

/**
 * Decrypts `inputPath` (`.env.enc`) and writes or merges into `outputPath` (`.env`).
 */
function pullFile(options = {}) {
  const {
    inputPath = ".env.enc",
    outputPath = ".env",
    passphrase,
    strategy,
    updateGitignore = true,
  } = options;

  if (!fs.existsSync(inputPath)) {
    throw new Error(`encrypted file '${inputPath}' not found (run secure-my-env push first)`);
  }

  const encrypted = fs.readFileSync(inputPath);
  const incoming = pull(encrypted, passphrase);

  let action;
  let applied = true;
  let diff = null;
  let keyCount = countKeys(incoming);

  if (fs.existsSync(outputPath)) {
    const local = fs.readFileSync(outputPath, "utf8");
    diff = diffEnv(local, incoming);
    if (!strategy) {
      throw new Error(
        `Existing '${outputPath}' detected; specify strategy ('merge', 'overwrite', or 'skip')`
      );
    }
    const merged = mergeEnv(local, incoming, strategy);
    applied = merged.applied;
    if (merged.applied) {
      writeFileEnsuringParent(outputPath, merged.content);
    }
    action = strategy;
    keyCount = countKeys(merged.content);
  } else {
    writeFileEnsuringParent(outputPath, incoming);
    action = "created";
  }

  const gitignore = updateGitignore ? applyGitignoreGuard(outputPath) : null;
  return {
    action,
    applied,
    keyCount,
    outputPath,
    diff,
    gitignore,
  };
}

/** Legacy alias for `pushFile`. */
function packFile(options = {}) {
  return pushFile(options);
}

/** Legacy alias for `pullFile`. */
function unpackFile(options = {}) {
  return pullFile(options);
}

module.exports = {
  PASSPHRASE_TIP,
  version,
  normalizePasted,
  push,
  pull,
  pack,
  unpack,
  diffEnv,
  mergeEnv,
  ensureGitignore,
  countKeys,
  applyGitignoreGuard,
  pushFile,
  pullFile,
  packFile,
  unpackFile,
};
