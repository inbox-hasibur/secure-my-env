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

export interface GitignoreGuardResult {
  path: string;
  changed: boolean;
  added_rules: string[];
}

export interface PackFileOptions {
  inputPath?: string;
  outputPath?: string;
  pasted?: string;
  passphrase: string;
  updateGitignore?: boolean;
}

export interface PackFileResult {
  keyCount: number;
  outputPath: string;
  bytesWritten: number;
  gitignore: GitignoreGuardResult | null;
}

export interface UnpackFileOptions {
  inputPath?: string;
  outputPath?: string;
  passphrase: string;
  strategy?: MergeStrategy;
  updateGitignore?: boolean;
}

export interface UnpackFileResult {
  action: MergeStrategy | "created";
  applied: boolean;
  keyCount: number;
  outputPath: string;
  diff: EnvDiff | null;
  gitignore: GitignoreGuardResult | null;
}

export type PushFileOptions = PackFileOptions;
export type PushFileResult = PackFileResult;
export type PullFileOptions = UnpackFileOptions;
export type PullFileResult = UnpackFileResult;

export const PASSPHRASE_TIP: string;

export function version(): string;
export function normalizePasted(input: string): string;
export function push(plaintext: string, passphrase: string): Uint8Array;
export function pull(bytes: Uint8Array, passphrase: string): string;
export function pack(plaintext: string, passphrase: string): Uint8Array;
export function unpack(bytes: Uint8Array, passphrase: string): string;
export function diffEnv(local: string, incoming: string): EnvDiff;
export function mergeEnv(local: string, incoming: string, strategy: MergeStrategy): MergeResult;
export function ensureGitignore(existing?: string | null): GitignoreUpdate;
export function countKeys(envContent: string): number;
export function applyGitignoreGuard(targetFilePath: string): GitignoreGuardResult;
export function pushFile(options: PushFileOptions): PushFileResult;
export function pullFile(options: PullFileOptions): PullFileResult;
export function packFile(options: PackFileOptions): PackFileResult;
export function unpackFile(options: UnpackFileOptions): UnpackFileResult;
