/** Typed wrapper around `secure-my-env-wasm` (`--target nodejs`). */

export type MergeStrategy = "merge" | "overwrite" | "skip";

export interface KeyConflict {
  key: string;
  local_value: string;
  incoming_value: string;
}

export interface EnvDiff {
  added: string[];
  unchanged: string[];
  conflicting: KeyConflict[];
}

export interface MergeResult {
  content: string;
  applied: boolean;
  diff: EnvDiff;
}

export interface GitignoreUpdate {
  content: string;
  changed: boolean;
  added_rules: string[];
}

interface RawWasmModule {
  version(): string;
  passphrase_tip(): string;
  normalize_pasted(input: string): string;
  push_env(plaintext: string, passphrase: string): Uint8Array;
  pull_env(data: Uint8Array, passphrase: string): string;
  pack_env(plaintext: string, passphrase: string): Uint8Array;
  unpack_env(data: Uint8Array, passphrase: string): string;
  diff_env_json(local: string, incoming: string): string;
  merge_env_json(local: string, incoming: string, strategy: string): string;
  ensure_gitignore_json(existing?: string | null): string;
}

function loadWasm(): RawWasmModule {
  try {
    // Literal require path kept intact so esbuild preserves `--external:../pkg/secure_my_env_wasm.js`.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("../pkg/secure_my_env_wasm.js") as RawWasmModule;
  } catch (err: unknown) {
    const nodeErr = err as { code?: string; message?: string };
    if (
      nodeErr &&
      (nodeErr.code === "MODULE_NOT_FOUND" || /Cannot find module/i.test(String(nodeErr.message)))
    ) {
      throw new Error("SecureMyEnv WASM module not built. Run `npm run build:wasm` first.");
    }
    throw err;
  }
}

const wasm = loadWasm();

/** User-facing reminder displayed before setting a password during `push`. */
export const PASSPHRASE_TIP: string = wasm.passphrase_tip();

/** Password-focused reminder emphasizing using an existing memorable password. */
export const PASSWORD_TIP =
  "Tip: Use a memorable password you already trust (or save it in a password manager). Lost passwords cannot be recovered.";

/** Returns the `secure-my-env` core version string. */
export function version(): string {
  return wasm.version();
}

/** Normalizes pasted `.env` content (CRLF and single-line escaped `\n` sequences). */
export function normalizePasted(input: string): string {
  return wasm.normalize_pasted(input);
}

/** Encrypts plaintext `.env` content into a `.env.enc` v1 byte buffer. */
export function push(plaintext: string, passphrase: string): Uint8Array {
  return wasm.push_env(plaintext, passphrase);
}

/** Decrypts `.env.enc` bytes back into UTF-8 `.env` text. */
export function pull(bytes: Uint8Array, passphrase: string): string {
  return wasm.pull_env(bytes, passphrase);
}

/** Alias for `push`: encrypts plaintext `.env` content into a `.env.enc` v1 byte buffer. */
export function pack(plaintext: string, passphrase: string): Uint8Array {
  return push(plaintext, passphrase);
}

/** Alias for `pull`: decrypts `.env.enc` bytes back into UTF-8 `.env` text. */
export function unpack(bytes: Uint8Array, passphrase: string): string {
  return pull(bytes, passphrase);
}

/** Computes key-level differences between `local` and `incoming` `.env` strings. */
export function diffEnv(local: string, incoming: string): EnvDiff {
  return JSON.parse(wasm.diff_env_json(local, incoming)) as EnvDiff;
}

/** Applies `strategy` (`"merge"`, `"overwrite"`, or `"skip"`) to local and incoming `.env` text. */
export function mergeEnv(local: string, incoming: string, strategy: MergeStrategy): MergeResult {
  return JSON.parse(wasm.merge_env_json(local, incoming, strategy)) as MergeResult;
}

/** Ensures `.gitignore` content includes `.env`, `.env.*`, `!.env.enc`, and `!.env.example`. */
export function ensureGitignore(existing: string | null = null): GitignoreUpdate {
  return JSON.parse(wasm.ensure_gitignore_json(existing)) as GitignoreUpdate;
}

/** Counts unique parsed variable keys in a `.env` document via the core WASM parser. */
export function countKeys(envContent: string): number {
  return diffEnv("", envContent).added.length;
}
