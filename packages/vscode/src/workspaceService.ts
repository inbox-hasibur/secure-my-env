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

export interface PushResult {
  keyCount: number;
  bytesWritten: number;
  outputPath: string;
  gitignoreChanged: boolean;
  addedGitignoreRules: string[];
}

export type PackResult = PushResult;

export interface PullPreview {
  decrypted: string;
  keyCount: number;
  hasLocalEnv: boolean;
  diff: EnvDiff | null;
}

export type UnpackPreview = PullPreview;

export interface PullApplyResult {
  action: MergeStrategy | "created";
  applied: boolean;
  keyCount: number;
  outputPath: string;
  gitignoreChanged: boolean;
  addedGitignoreRules: string[];
}

export type UnpackApplyResult = PullApplyResult;

function resolvePaths(workspaceDir: string) {
  return {
    envPath: path.join(workspaceDir, ".env"),
    encPath: path.join(workspaceDir, ".env.enc"),
    gitignorePath: path.join(workspaceDir, ".gitignore"),
  };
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
  updateGitignore: boolean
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
    gitignoreChanged: gi.changed,
    addedGitignoreRules: gi.addedRules,
  };
}

/** Inspects `.env`, `.env.enc`, and `.gitignore` state inside `workspaceDir`. */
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

/** Reads `.env` inside `workspaceDir`, encrypts it into `.env.enc`, and updates `.gitignore`. */
export function pushFromFile(
  workspaceDir: string,
  passphrase: string,
  updateGitignore = true
): PushResult {
  const { envPath } = resolvePaths(workspaceDir);
  if (!fs.existsSync(envPath)) {
    throw new Error(`No .env file found in ${workspaceDir}`);
  }
  const content = fs.readFileSync(envPath, "utf8");
  return encryptAndWrite(workspaceDir, content, passphrase, updateGitignore);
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
  return encryptAndWrite(workspaceDir, normalized, passphrase, updateGitignore);
}

/**
 * Decrypts `.env.enc` in memory and computes key differences against any existing `.env`
 * without modifying files on disk.
 */
export function previewPull(workspaceDir: string, passphrase: string): PullPreview {
  const { envPath, encPath } = resolvePaths(workspaceDir);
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
    diff,
  };
}

/** Writes or merges previously decrypted `.env` content into `.env` and updates `.gitignore`. */
export function applyPull(
  workspaceDir: string,
  decrypted: string,
  strategy: MergeStrategy,
  updateGitignore = true
): PullApplyResult {
  const { envPath, gitignorePath } = resolvePaths(workspaceDir);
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
    gitignoreChanged: gi.changed,
    addedGitignoreRules: gi.addedRules,
  };
}

export const packFromFile = pushFromFile;
export const packFromPaste = pushFromPaste;
export const previewUnpack = previewPull;
export const applyUnpack = applyPull;
