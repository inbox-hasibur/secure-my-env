import * as path from "node:path";
import * as vscode from "vscode";
import { MergeStrategy, PASSPHRASE_TIP, normalizePasted } from "./coreBridge";
import {
  PackResult,
  applyUnpack,
  getWorkspaceStatus,
  packFromFile,
  packFromPaste,
  previewUnpack,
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

async function promptNewPassphrase(): Promise<string | undefined> {
  const first = await vscode.window.showInputBox({
    title: "SecureMyEnv: Set Passphrase (1/2)",
    prompt: PASSPHRASE_TIP,
    placeHolder: "Enter a strong passphrase",
    password: true,
    ignoreFocusOut: true,
    validateInput: (val) => (val.length === 0 ? "Passphrase cannot be empty" : undefined),
  });
  if (first === undefined) {
    return undefined;
  }

  const second = await vscode.window.showInputBox({
    title: "SecureMyEnv: Confirm Passphrase (2/2)",
    prompt: "Re-enter your passphrase to verify there are no typos.",
    placeHolder: "Confirm passphrase",
    password: true,
    ignoreFocusOut: true,
    validateInput: (val) => (val !== first ? "Passphrases do not match" : undefined),
  });
  if (second === undefined) {
    return undefined;
  }

  return first;
}

async function promptExistingPassphrase(): Promise<string | undefined> {
  return vscode.window.showInputBox({
    title: "SecureMyEnv: Enter Passphrase",
    prompt: "Enter the passphrase used to encrypt .env.enc",
    placeHolder: "Passphrase",
    password: true,
    ignoreFocusOut: true,
    validateInput: (val) => (val.length === 0 ? "Passphrase cannot be empty" : undefined),
  });
}

function formatPackSummary(result: PackResult): string {
  const giSuffix = result.gitignoreChanged
    ? ` and updated .gitignore (${result.addedGitignoreRules.join(", ")})`
    : "";
  return `Packed ${result.keyCount} key(s) into .env.enc (${result.bytesWritten} bytes)${giSuffix}.`;
}

function showPackNotification(result: PackResult): CommandOutcome {
  const summary = formatPackSummary(result);
  void vscode.window.showInformationMessage(`SecureMyEnv: ${summary}`);
  return { kind: "success", message: summary };
}

/** Handles `secure-my-env.pack`: auto-reads `.env` or falls back to copy-paste flow. */
export async function packCommand(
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
      "SecureMyEnv: No .env file found in this workspace. Paste .env variables instead?",
      "Paste Secrets",
      "Open SecureMyEnv Sidebar"
    );
    if (choice === "Paste Secrets") {
      return packPasteCommand(resourceUri, onStatusChanged);
    }
    if (choice === "Open SecureMyEnv Sidebar") {
      await vscode.commands.executeCommand("secure-my-env.panel.focus");
    }
    return undefined;
  }

  const passphrase = await promptNewPassphrase();
  if (!passphrase) {
    return undefined;
  }

  try {
    const result = packFromFile(workspaceDir, passphrase);
    onStatusChanged?.();
    return showPackNotification(result);
  } catch (err: unknown) {
    const message = formatError(err);
    void vscode.window.showErrorMessage(`SecureMyEnv Pack failed: ${message}`);
    return { kind: "error", message };
  }
}

/** Handles `secure-my-env.packPaste`: prompts for pasted `.env` content (if not prefilled) and encrypts. */
export async function packPasteCommand(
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
      title: "SecureMyEnv: Paste & Pack .env",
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
    void vscode.window.showErrorMessage(`SecureMyEnv Paste & Pack failed: ${message}`);
    return { kind: "error", message };
  }

  const passphrase = await promptNewPassphrase();
  if (!passphrase) {
    return undefined;
  }

  try {
    const result = packFromPaste(workspaceDir, rawPaste, passphrase);
    onStatusChanged?.();
    return showPackNotification(result);
  } catch (err: unknown) {
    const message = formatError(err);
    void vscode.window.showErrorMessage(`SecureMyEnv Paste & Pack failed: ${message}`);
    return { kind: "error", message };
  }
}

interface StrategyQuickPickItem extends vscode.QuickPickItem {
  strategy: MergeStrategy;
}

/** Handles `secure-my-env.unpack`: decrypts `.env.enc` and offers Merge / Overwrite / Skip on conflicts. */
export async function unpackCommand(
  resourceUri?: vscode.Uri,
  onStatusChanged?: () => void
): Promise<CommandOutcome | undefined> {
  const workspaceDir = await resolveWorkspaceDir(resourceUri);
  if (!workspaceDir) {
    return undefined;
  }

  const status = getWorkspaceStatus(workspaceDir);
  if (!status.hasEnvEnc) {
    const message = "No .env.enc file found in this workspace. Run Pack first.";
    void vscode.window.showWarningMessage(`SecureMyEnv: ${message}`);
    return { kind: "error", message };
  }

  const passphrase = await promptExistingPassphrase();
  if (!passphrase) {
    return undefined;
  }

  let preview;
  try {
    preview = previewUnpack(workspaceDir, passphrase);
  } catch (err: unknown) {
    const message = formatError(err);
    void vscode.window.showErrorMessage(`SecureMyEnv Unpack failed: ${message}`);
    return { kind: "error", message };
  }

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
        label: "$(replace-all) Overwrite — Replace local .env",
        description: `Replaces .env with all ${preview.keyCount} key(s) from .env.enc`,
        strategy: "overwrite",
      },
      {
        label: "$(close) Skip — Leave unchanged",
        description: "Keep existing local .env untouched",
        strategy: "skip",
      },
    ];

    const picked = await vscode.window.showQuickPick(items, {
      title: `SecureMyEnv: Existing .env detected (+${added.length} new, ~${conflicting.length} conflicting, =${unchanged.length} unchanged)`,
      placeHolder: "Choose how to unpack .env.enc",
      ignoreFocusOut: true,
    });
    if (!picked) {
      return undefined;
    }
    strategy = picked.strategy;
  }

  try {
    const applied = applyUnpack(workspaceDir, preview.decrypted, strategy);
    onStatusChanged?.();

    const giNote = applied.gitignoreChanged
      ? ` (.gitignore updated: ${applied.addedGitignoreRules.join(", ")})`
      : "";

    let message: string;
    if (applied.action === "created") {
      message = `Unpacked ${applied.keyCount} key(s) into .env${giNote}.`;
    } else if (applied.action === "merge") {
      message = applied.applied
        ? `Merged new keys into .env (${applied.keyCount} total keys)${giNote}.`
        : `Local .env already has all keys from .env.enc${giNote}.`;
    } else if (applied.action === "overwrite") {
      message = `Overwrote local .env with ${applied.keyCount} key(s)${giNote}.`;
    } else {
      message = `Skipped updating .env${giNote}.`;
    }
    void vscode.window.showInformationMessage(`SecureMyEnv: ${message}`);
    return { kind: "success", message };
  } catch (err: unknown) {
    const message = formatError(err);
    void vscode.window.showErrorMessage(`SecureMyEnv Unpack failed: ${message}`);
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
  const envBadge = status.hasEnv ? `${status.envKeyCount} key(s)` : "missing";
  const encBadge = status.hasEnvEnc ? `${status.envEncBytes} B` : "missing";
  const giBadge = status.gitignoreProtected ? "protected" : "needs rules";

  interface ActionItem extends vscode.QuickPickItem {
    commandId: string;
  }

  const actions: ActionItem[] = [
    {
      label: "$(lock) Pack .env -> .env.enc",
      description: status.hasEnv ? `Encrypt ${status.envKeyCount} key(s)` : "No .env (offers paste)",
      commandId: "secure-my-env.pack",
    },
    {
      label: "$(clippy) Paste & Pack .env",
      description: "Paste secrets directly without a .env file",
      commandId: "secure-my-env.packPaste",
    },
    {
      label: "$(unlock) Unpack .env.enc -> .env",
      description: status.hasEnvEnc ? "Decrypt with Merge / Overwrite / Skip" : "No .env.enc found",
      commandId: "secure-my-env.unpack",
    },
    {
      label: "$(layout-sidebar-left) Open SecureMyEnv Sidebar",
      description: "Visual panel with status & multi-line paste",
      commandId: "secure-my-env.panel.focus",
    },
  ];

  const picked = await vscode.window.showQuickPick(actions, {
    title: "SecureMyEnv Quick Actions",
    placeHolder: `.env: ${envBadge} | .env.enc: ${encBadge} | .gitignore: ${giBadge}`,
  });

  if (!picked) {
    return;
  }

  const targetUri = vscode.Uri.file(workspaceDir);
  if (picked.commandId === "secure-my-env.pack") {
    await packCommand(targetUri, onStatusChanged);
  } else if (picked.commandId === "secure-my-env.packPaste") {
    await packPasteCommand(targetUri, onStatusChanged);
  } else if (picked.commandId === "secure-my-env.unpack") {
    await unpackCommand(targetUri, onStatusChanged);
  } else {
    await vscode.commands.executeCommand(picked.commandId);
  }
}
