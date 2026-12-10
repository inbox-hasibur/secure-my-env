import * as path from "node:path";
import * as vscode from "vscode";
import { MergeStrategy, PASSWORD_TIP, normalizePasted } from "./coreBridge";
import {
  PushResult,
  applyPull,
  detectEnvFileName,
  getWorkspaceStatus,
  previewPull,
  pushFromFile,
  pushFromPaste,
  syncPullFromGit,
  syncPushToGit,
} from "./workspaceService";

export interface CommandOutcome {
  kind: "success" | "error";
  message: string;
}

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Resolves the target workspace folder from an Explorer resource URI or active workspace. */
export async function resolveWorkspaceDir(
  resourceUri?: vscode.Uri
): Promise<string | undefined> {
  if (resourceUri) {
    const folder = vscode.workspace.getWorkspaceFolder(resourceUri);
    if (folder) {
      return folder.uri.fsPath;
    }
    return path.dirname(resourceUri.fsPath);
  }

  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    void vscode.window.showWarningMessage("SecureMyEnv: Open a folder or workspace first.");
    return undefined;
  }

  if (folders.length === 1) {
    return folders[0].uri.fsPath;
  }

  const picked = await vscode.window.showWorkspaceFolderPick({
    placeHolder: "Select workspace folder for SecureMyEnv",
  });
  return picked?.uri.fsPath;
}

async function promptNewPassword(): Promise<string | undefined> {
  const first = await vscode.window.showInputBox({
    title: "SecureMyEnv: Set Encryption Password (1/2)",
    prompt: PASSWORD_TIP,
    placeHolder: "Enter a memorable password you trust",
    password: true,
    ignoreFocusOut: true,
    validateInput: (val) => (val.length === 0 ? "Password cannot be empty" : undefined),
  });
  if (first === undefined) {
    return undefined;
  }

  const second = await vscode.window.showInputBox({
    title: "SecureMyEnv: Confirm Password (2/2)",
    prompt: "Re-enter your password to confirm.",
    placeHolder: "Confirm password",
    password: true,
    ignoreFocusOut: true,
    validateInput: (val) => (val !== first ? "Passwords do not match" : undefined),
  });
  if (second === undefined) {
    return undefined;
  }

  return first;
}

async function promptExistingPassword(): Promise<string | undefined> {
  return vscode.window.showInputBox({
    title: "SecureMyEnv: Enter Password",
    prompt: "Enter the password used to encrypt .env.enc",
    placeHolder: "Password",
    password: true,
    ignoreFocusOut: true,
    validateInput: (val) => (val.length === 0 ? "Password cannot be empty" : undefined),
  });
}

function formatPushSummary(workspaceDir: string, result: PushResult): CommandOutcome {
  const giSuffix = result.gitignoreChanged
    ? ` and protected .gitignore (${result.addedGitignoreRules.join(", ")})`
    : "";
  const gitRes = syncPushToGit(workspaceDir);

  if (gitRes.pushed) {
    const summary = `Encrypted ${result.keyCount} key(s) into .env.enc, then pushed to GitHub${giSuffix}.`;
    void vscode.window.showInformationMessage(`SecureMyEnv: ${summary}`);
    return { kind: "success", message: summary };
  }

  const gitNote = gitRes.skippedReason ? ` (GitHub push skipped: ${gitRes.skippedReason})` : "";
  const summary = `Encrypted ${result.keyCount} key(s) into .env.enc (${result.bytesWritten} B)${giSuffix}${gitNote}.`;
  void vscode.window.showInformationMessage(`SecureMyEnv: ${summary}`);
  return { kind: "success", message: summary };
}

/** Handles `secure-my-env.push`: auto-reads `.env` or falls back to copy-paste flow. */
export async function pushCommand(
  resourceUri?: vscode.Uri,
  onStatusChanged?: () => void
): Promise<CommandOutcome | undefined> {
  const workspaceDir = await resolveWorkspaceDir(resourceUri);
  if (!workspaceDir) {
    return undefined;
  }

  const status = getWorkspaceStatus(workspaceDir);
  if (!status.hasEnv) {
    const choice = await vscode.window.showInformationMessage(
      "SecureMyEnv: No .env or .env.local file found in this workspace. Paste variables instead?",
      "Paste Secrets",
      "Open SecureMyEnv Sidebar"
    );
    if (choice === "Paste Secrets") {
      return pushPasteCommand(resourceUri, onStatusChanged);
    }
    if (choice === "Open SecureMyEnv Sidebar") {
      await vscode.commands.executeCommand("secure-my-env.panel.focus");
    }
    return undefined;
  }

  const password = await promptNewPassword();
  if (!password) {
    return undefined;
  }

  try {
    const result = pushFromFile(workspaceDir, password);
    const outcome = formatPushSummary(workspaceDir, result);
    onStatusChanged?.();
    return outcome;
  } catch (err: unknown) {
    const message = formatError(err);
    void vscode.window.showErrorMessage(`SecureMyEnv Push failed: ${message}`);
    return { kind: "error", message };
  }
}

/** Handles `secure-my-env.pushPaste`: prompts for pasted `.env` content (if not prefilled), encrypts, and pushes to Git. */
export async function pushPasteCommand(
  resourceUri?: vscode.Uri,
  onStatusChanged?: () => void,
  preFilledPaste?: string
): Promise<CommandOutcome | undefined> {
  const workspaceDir = await resolveWorkspaceDir(resourceUri);
  if (!workspaceDir) {
    return undefined;
  }

  let rawPaste = preFilledPaste;
  if (rawPaste === undefined) {
    rawPaste = await vscode.window.showInputBox({
      title: "SecureMyEnv: Paste & Push .env",
      prompt:
        "Paste .env variables (supports KEY=VALUE\\nKEY2=VALUE2; or use the SecureMyEnv Sidebar for a multi-line box).",
      placeHolder: "PORT=3000\\nAPI_KEY=secret",
      ignoreFocusOut: true,
      validateInput: (val) =>
        normalizePasted(val).length === 0 ? "Paste at least one variable" : undefined,
    });
    if (rawPaste === undefined) {
      return undefined;
    }
  } else if (normalizePasted(rawPaste).length === 0) {
    const message = "Pasted .env content is empty.";
    void vscode.window.showErrorMessage(`SecureMyEnv Paste & Push failed: ${message}`);
    return { kind: "error", message };
  }

  const password = await promptNewPassword();
  if (!password) {
    return undefined;
  }

  try {
    const result = pushFromPaste(workspaceDir, rawPaste, password);
    const outcome = formatPushSummary(workspaceDir, result);
    onStatusChanged?.();
    return outcome;
  } catch (err: unknown) {
    const message = formatError(err);
    void vscode.window.showErrorMessage(`SecureMyEnv Paste & Push failed: ${message}`);
    return { kind: "error", message };
  }
}

interface StrategyQuickPickItem extends vscode.QuickPickItem {
  strategy: MergeStrategy;
}

/** Handles `secure-my-env.pull`: fetches remote `.env.enc`, decrypts it, and offers Merge / Overwrite / Skip on conflicts. */
export async function pullCommand(
  resourceUri?: vscode.Uri,
  onStatusChanged?: () => void
): Promise<CommandOutcome | undefined> {
  const workspaceDir = await resolveWorkspaceDir(resourceUri);
  if (!workspaceDir) {
    return undefined;
  }

  const gitPull = syncPullFromGit(workspaceDir);

  const status = getWorkspaceStatus(workspaceDir);
  if (!status.hasEnvEnc) {
    const detail = gitPull.reason ? ` (${gitPull.reason})` : "";
    const message = `No .env.enc file found locally or on GitHub${detail}. Run Push first.`;
    void vscode.window.showWarningMessage(`SecureMyEnv: ${message}`);
    return { kind: "error", message };
  }

  const password = await promptExistingPassword();
  if (!password) {
    return undefined;
  }

  let preview;
  try {
    preview = previewPull(workspaceDir, password);
  } catch (err: unknown) {
    const message = formatError(err);
    void vscode.window.showErrorMessage(`SecureMyEnv Pull failed: ${message}`);
    return { kind: "error", message };
  }

  const targetFile = preview.targetFileName || ".env";
  let strategy: MergeStrategy = "overwrite";
  if (preview.hasLocalEnv && preview.diff) {
    const { added, conflicting, unchanged } = preview.diff;
    const items: StrategyQuickPickItem[] = [
      {
        label: `$(git-merge) Merge — Add +${added.length} new keys, keep local values`,
        description: `${conflicting.length} local override(s) preserved, ${unchanged.length} unchanged`,
        strategy: "merge",
      },
      {
        label: `$(replace-all) Overwrite — Replace local ${targetFile}`,
        description: `Replaces ${targetFile} with all ${preview.keyCount} key(s) from .env.enc`,
        strategy: "overwrite",
      },
      {
        label: "$(close) Skip — Leave unchanged",
        description: `Keep existing local ${targetFile} untouched`,
        strategy: "skip",
      },
    ];

    const picked = await vscode.window.showQuickPick(items, {
      title: `SecureMyEnv: Existing ${targetFile} detected (+${added.length} new, ~${conflicting.length} conflicting, =${unchanged.length} unchanged)`,
      placeHolder: "Choose how to pull .env.enc",
      ignoreFocusOut: true,
    });
    if (!picked) {
      return undefined;
    }
    strategy = picked.strategy;
  }

  try {
    const applied = applyPull(workspaceDir, preview.decrypted, strategy);
    onStatusChanged?.();

    const giNote = applied.gitignoreChanged
      ? ` (.gitignore updated: ${applied.addedGitignoreRules.join(", ")})`
      : "";

    let message: string;
    if (applied.action === "created") {
      message = `Decrypted ${applied.keyCount} key(s) into ${applied.targetFileName}${giNote}.`;
    } else if (applied.action === "merge") {
      message = applied.applied
        ? `Merged new keys into ${applied.targetFileName} (${applied.keyCount} total keys)${giNote}.`
        : `Local ${applied.targetFileName} already has all keys from .env.enc${giNote}.`;
    } else if (applied.action === "overwrite") {
      message = `Overwrote local ${applied.targetFileName} with ${applied.keyCount} key(s)${giNote}.`;
    } else {
      message = `Skipped updating ${applied.targetFileName}${giNote}.`;
    }
    if (gitPull.fetchedFromGit && !gitPull.reason) {
      message = `Pulled only .env.enc from GitHub (other code untouched) -> ${message}`;
    } else if (gitPull.reason === "local .env.enc has unpushed changes" || gitPull.reason === "local untracked .env.enc kept") {
      message = `Decrypted local .env.enc (${gitPull.reason}) -> ${message}`;
    }
    void vscode.window.showInformationMessage(`SecureMyEnv: ${message}`);
    return { kind: "success", message };
  } catch (err: unknown) {
    const message = formatError(err);
    void vscode.window.showErrorMessage(`SecureMyEnv Pull failed: ${message}`);
    return { kind: "error", message };
  }
}

/** Handles `secure-my-env.quickMenu`: opens the Status Bar Quick Actions picker. */
export async function quickMenuCommand(onStatusChanged?: () => void): Promise<void> {
  const workspaceDir = await resolveWorkspaceDir();
  if (!workspaceDir) {
    return;
  }

  const status = getWorkspaceStatus(workspaceDir);
  const envFile = detectEnvFileName(workspaceDir);
  const envBadge = status.hasEnv ? `${status.envKeyCount} key(s)` : "missing";
  const encBadge = status.hasEnvEnc ? `${status.envEncBytes} B` : "missing";
  const giBadge = status.gitignoreProtected ? "protected" : "needs rules";

  interface ActionItem extends vscode.QuickPickItem {
    commandId: string;
  }

  const actions: ActionItem[] = [
    {
      label: `$(lock) Push ${envFile} -> .env.enc -> GitHub`,
      description: status.hasEnv ? `Encrypt ${status.envKeyCount} key(s) & push` : `No ${envFile} (offers paste)`,
      commandId: "secure-my-env.push",
    },
    {
      label: "$(clippy) Paste & Push .env",
      description: "Paste secrets directly without a local env file",
      commandId: "secure-my-env.pushPaste",
    },
    {
      label: `$(unlock) Pull GitHub -> .env.enc -> ${envFile}`,
      description: "Fetch remote .env.enc & decrypt with Merge / Overwrite / Skip",
      commandId: "secure-my-env.pull",
    },
    {
      label: "$(layout-sidebar-left) Open SecureMyEnv Sidebar",
      description: "Visual panel with status & multi-line paste",
      commandId: "secure-my-env.panel.focus",
    },
  ];

  const picked = await vscode.window.showQuickPick(actions, {
    title: "SecureMyEnv Quick Actions",
    placeHolder: `${envFile}: ${envBadge} | .env.enc: ${encBadge} | .gitignore: ${giBadge}`,
  });

  if (!picked) {
    return;
  }

  const targetUri = vscode.Uri.file(workspaceDir);
  if (picked.commandId === "secure-my-env.push") {
    await pushCommand(targetUri, onStatusChanged);
  } else if (picked.commandId === "secure-my-env.pushPaste") {
    await pushPasteCommand(targetUri, onStatusChanged);
  } else if (picked.commandId === "secure-my-env.pull") {
    await pullCommand(targetUri, onStatusChanged);
  } else {
    await vscode.commands.executeCommand(picked.commandId);
  }
}
