import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  EnvDiff,
  MergeStrategy,
  countKeys,
  diffEnv,
  ensureGitignore,
  mergeEnv,
  normalizePasted,
  pull,
  push,
} from "./coreBridge";

export interface WorkspaceStatus {
  hasEnv: boolean;
  envKeyCount: number;
  hasEnvEnc: boolean;
  envEncBytes: number;
  gitignoreProtected: boolean;
}

export interface GitPushSyncResult {
  pushed: boolean;
  committed: boolean;
  skippedReason?: string;
}

export interface GitPullSyncResult {
  fetchedFromGit: boolean;
  updated: boolean;
  reason?: string;
}

export interface PushResult {
  keyCount: number;
  bytesWritten: number;
  outputPath: string;
  sourceFileName: string;
  gitignoreChanged: boolean;
  addedGitignoreRules: string[];
}

export type PackResult = PushResult;

export interface PullPreview {
  decrypted: string;
  keyCount: number;
  hasLocalEnv: boolean;
  targetFileName: string;
  diff: EnvDiff | null;
}

export type UnpackPreview = PullPreview;

export interface PullApplyResult {
  action: MergeStrategy | "created";
  applied: boolean;
  keyCount: number;
  outputPath: string;
  targetFileName: string;
  gitignoreChanged: boolean;
  addedGitignoreRules: string[];
}

export type UnpackApplyResult = PullApplyResult;

const ENV_CANDIDATES = [".env", ".env.local"] as const;

/** Detects `.env` or `.env.local` in `workspaceDir` (defaults to `.env` when neither exists). */
export function detectEnvFileName(workspaceDir: string): string {
  for (const candidate of ENV_CANDIDATES) {
    if (fs.existsSync(path.join(workspaceDir, candidate))) {
      return candidate;
    }
  }
  return ".env";
}

function resolvePaths(workspaceDir: string) {
  const envFileName = detectEnvFileName(workspaceDir);
  return {
    envFileName,
    envPath: path.join(workspaceDir, envFileName),
    encPath: path.join(workspaceDir, ".env.enc"),
    gitignorePath: path.join(workspaceDir, ".gitignore"),
  };
}

function runGit(workspaceDir: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd: workspaceDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function runGitBuffer(workspaceDir: string, args: string[]): Buffer {
  return execFileSync("git", args, {
    cwd: workspaceDir,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function formatGitError(err: unknown): string {
  const rec = err as { stderr?: Buffer | string; message?: string };
  if (rec?.stderr) {
    const text = Buffer.isBuffer(rec.stderr) ? rec.stderr.toString("utf8") : String(rec.stderr);
    const firstLine = text.trim().split(/\r?\n/)[0]?.trim();
    if (firstLine) {
      return firstLine;
    }
  }
  return err instanceof Error ? err.message : String(err);
}

/** Returns `true` when `workspaceDir` is inside a Git repo with at least one remote. */
export function hasGitRemote(workspaceDir: string): boolean {
  try {
    if (runGit(workspaceDir, ["rev-parse", "--is-inside-work-tree"]) !== "true") {
      return false;
    }
    return runGit(workspaceDir, ["remote"]).length > 0;
  } catch {
    return false;
  }
}

/**
 * Safely commits ONLY `.env.enc` (and `.gitignore`) with `"Pushed"` and pushes to the remote,
 * leaving all other modified/staged developer code untouched.
 */
export function syncPushToGit(workspaceDir: string): GitPushSyncResult {
  try {
    let insideWorkTree = false;
    try {
      insideWorkTree = runGit(workspaceDir, ["rev-parse", "--is-inside-work-tree"]) === "true";
    } catch {
      insideWorkTree = false;
    }
    if (!insideWorkTree) {
      return { pushed: false, committed: false, skippedReason: "not a Git repository" };
    }
    const remotes = runGit(workspaceDir, ["remote"]);
    if (!remotes) {
      return { pushed: false, committed: false, skippedReason: "no Git remote configured" };
    }

    const targets = [".env.enc"];
    if (fs.existsSync(path.join(workspaceDir, ".gitignore"))) {
      targets.push(".gitignore");
    }

    runGit(workspaceDir, ["add", "--", ...targets]);
    const statusOut = runGit(workspaceDir, ["status", "--porcelain", "--", ...targets]);
    let committed = false;
    if (statusOut.length > 0) {
      runGit(workspaceDir, ["commit", "--only", "-m", "Pushed", "--", ...targets]);
      committed = true;
    }

    let hasUpstream = false;
    try {
      runGit(workspaceDir, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
      hasUpstream = true;
    } catch {
      hasUpstream = false;
    }

    if (hasUpstream) {
      runGit(workspaceDir, ["push"]);
    } else {
      const remoteList = remotes.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
      const targetRemote = remoteList.includes("origin") ? "origin" : remoteList[0];
      runGit(workspaceDir, ["push", "-u", targetRemote, "HEAD"]);
    }

    return { pushed: true, committed };
  } catch (err: unknown) {
    return { pushed: false, committed: false, skippedReason: formatGitError(err) };
  }
}

/**
 * Quietly fetches upstream `.env.enc` without modifying any other code files on disk.
 */
export function syncPullFromGit(workspaceDir: string): GitPullSyncResult {
  try {
    let insideWorkTree = false;
    try {
      insideWorkTree = runGit(workspaceDir, ["rev-parse", "--is-inside-work-tree"]) === "true";
    } catch {
      insideWorkTree = false;
    }
    if (!insideWorkTree) {
      return { fetchedFromGit: false, updated: false, reason: "not a Git repository" };
    }

    let remoteRef = "";
    try {
      remoteRef = runGit(workspaceDir, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
    } catch {
      // Fallback to origin/<current-branch> or origin/HEAD if tracking upstream isn't set.
      try {
        const remotes = runGit(workspaceDir, ["remote"])
          .split(/\r?\n/)
          .map((r) => r.trim())
          .filter(Boolean);
        if (remotes.length > 0) {
          const targetRemote = remotes.includes("origin") ? "origin" : remotes[0];
          const branch = runGit(workspaceDir, ["rev-parse", "--abbrev-ref", "HEAD"]);
          remoteRef = branch && branch !== "HEAD" ? `${targetRemote}/${branch}` : `${targetRemote}/HEAD`;
        }
      } catch {
        remoteRef = "";
      }
    }
    if (!remoteRef) {
      return { fetchedFromGit: false, updated: false, reason: "no Git remote configured" };
    }

    runGit(workspaceDir, ["fetch", "--quiet"]);

    const encPath = path.join(workspaceDir, ".env.enc");
    let remoteBytes: Buffer;
    try {
      remoteBytes = runGitBuffer(workspaceDir, ["show", `${remoteRef}:.env.enc`]);
    } catch {
      return { fetchedFromGit: true, updated: false, reason: `no .env.enc on ${remoteRef}` };
    }

    const localExists = fs.existsSync(encPath);
    if (localExists) {
      const localBytes = fs.readFileSync(encPath);
      if (localBytes.equals(remoteBytes)) {
        return { fetchedFromGit: true, updated: false };
      }
      // Only overwrite local .env.enc if it matches HEAD (not an unpushed local re-encryption).
      try {
        const headBytes = runGitBuffer(workspaceDir, ["show", "HEAD:.env.enc"]);
        if (!localBytes.equals(headBytes)) {
          return {
            fetchedFromGit: true,
            updated: false,
            reason: "local .env.enc has unpushed changes",
          };
        }
      } catch {
        // Untracked local .env.enc exists; do not silently overwrite it.
        return { fetchedFromGit: true, updated: false, reason: "local untracked .env.enc kept" };
      }
    }

    fs.writeFileSync(encPath, remoteBytes);
    return { fetchedFromGit: true, updated: true };
  } catch (err: unknown) {
    return { fetchedFromGit: false, updated: false, reason: formatGitError(err) };
  }
}

function applyGitignoreGuard(
  gitignorePath: string,
  enabled: boolean
): { changed: boolean; addedRules: string[] } {
  if (!enabled) {
    return { changed: false, addedRules: [] };
  }
  const existing = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, "utf8") : null;
  const update = ensureGitignore(existing);
  if (update.changed) {
    fs.writeFileSync(gitignorePath, update.content, "utf8");
  }
  return { changed: update.changed, addedRules: update.added_rules };
}

function encryptAndWrite(
  workspaceDir: string,
  plaintext: string,
  passphrase: string,
  updateGitignore: boolean,
  sourceFileName: string
): PushResult {
  const { encPath, gitignorePath } = resolvePaths(workspaceDir);
  const keyCount = countKeys(plaintext);
  const encrypted = push(plaintext, passphrase);
  fs.writeFileSync(encPath, encrypted);

  const gi = applyGitignoreGuard(gitignorePath, updateGitignore);
  return {
    keyCount,
    bytesWritten: encrypted.length,
    outputPath: encPath,
    sourceFileName,
    gitignoreChanged: gi.changed,
    addedGitignoreRules: gi.addedRules,
  };
}

/** Inspects `.env`/`.env.local`, `.env.enc`, and `.gitignore` state inside `workspaceDir`. */
export function getWorkspaceStatus(workspaceDir: string): WorkspaceStatus {
  const { envPath, encPath, gitignorePath } = resolvePaths(workspaceDir);

  const hasEnv = fs.existsSync(envPath);
  const envKeyCount = hasEnv ? countKeys(fs.readFileSync(envPath, "utf8")) : 0;

  const hasEnvEnc = fs.existsSync(encPath);
  const envEncBytes = hasEnvEnc ? fs.statSync(encPath).size : 0;

  const existingGitignore = fs.existsSync(gitignorePath)
    ? fs.readFileSync(gitignorePath, "utf8")
    : null;
  const gitignoreProtected = !ensureGitignore(existingGitignore).changed;

  return {
    hasEnv,
    envKeyCount,
    hasEnvEnc,
    envEncBytes,
    gitignoreProtected,
  };
}

/** Reads `.env` (or `.env.local`) inside `workspaceDir`, encrypts it into `.env.enc`, and updates `.gitignore`. */
export function pushFromFile(
  workspaceDir: string,
  passphrase: string,
  updateGitignore = true
): PushResult {
  const { envFileName, envPath } = resolvePaths(workspaceDir);
  if (!fs.existsSync(envPath)) {
    throw new Error(`No .env or .env.local file found in ${workspaceDir}`);
  }
  const content = fs.readFileSync(envPath, "utf8");
  return encryptAndWrite(workspaceDir, content, passphrase, updateGitignore, envFileName);
}

/** Normalizes pasted `.env` text, encrypts it into `.env.enc`, and updates `.gitignore`. */
export function pushFromPaste(
  workspaceDir: string,
  rawText: string,
  passphrase: string,
  updateGitignore = true
): PushResult {
  const normalized = normalizePasted(rawText);
  if (!normalized) {
    throw new Error("Pasted .env content is empty.");
  }
  return encryptAndWrite(workspaceDir, normalized, passphrase, updateGitignore, "pasted");
}

/**
 * Decrypts `.env.enc` in memory and computes key differences against any existing `.env` or `.env.local`
 * without modifying files on disk.
 */
export function previewPull(workspaceDir: string, passphrase: string): PullPreview {
  const { envFileName, envPath, encPath } = resolvePaths(workspaceDir);
  if (!fs.existsSync(encPath)) {
    throw new Error(`No .env.enc file found in ${workspaceDir}`);
  }

  const encrypted = fs.readFileSync(encPath);
  const decrypted = pull(encrypted, passphrase);
  const keyCount = countKeys(decrypted);

  const hasLocalEnv = fs.existsSync(envPath);
  const diff = hasLocalEnv ? diffEnv(fs.readFileSync(envPath, "utf8"), decrypted) : null;

  return {
    decrypted,
    keyCount,
    hasLocalEnv,
    targetFileName: envFileName,
    diff,
  };
}

/** Writes or merges previously decrypted `.env` content into `.env` (or `.env.local`) and updates `.gitignore`. */
export function applyPull(
  workspaceDir: string,
  decrypted: string,
  strategy: MergeStrategy,
  updateGitignore = true
): PullApplyResult {
  const { envFileName, envPath, gitignorePath } = resolvePaths(workspaceDir);
  const hasLocalEnv = fs.existsSync(envPath);

  let action: MergeStrategy | "created";
  let applied: boolean;
  let finalContent: string;

  if (hasLocalEnv) {
    const local = fs.readFileSync(envPath, "utf8");
    const merged = mergeEnv(local, decrypted, strategy);
    action = strategy;
    applied = merged.applied;
    finalContent = merged.content;
    if (merged.applied) {
      fs.writeFileSync(envPath, merged.content, "utf8");
    }
  } else {
    action = "created";
    applied = true;
    finalContent = decrypted;
    fs.writeFileSync(envPath, decrypted, "utf8");
  }

  const gi = applyGitignoreGuard(gitignorePath, updateGitignore);
  return {
    action,
    applied,
    keyCount: countKeys(finalContent),
    outputPath: envPath,
    targetFileName: envFileName,
    gitignoreChanged: gi.changed,
    addedGitignoreRules: gi.addedRules,
  };
}

export const packFromFile = pushFromFile;
export const packFromPaste = pushFromPaste;
export const previewUnpack = previewPull;
export const applyUnpack = applyPull;
