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
    void vscode.window.showWarningMessage("EnvPack: Open a folder or workspace first.");
    return undefined;
  }

  if (folders.length === 1) {
    return folders[0].uri.fsPath;
  }

  const picked = await vscode.window.showWorkspaceFolderPick({
    placeHolder: "Select workspace folder for EnvPack",
  });
  return picked?.uri.fsPath;
}

async function promptNewPassphrase(): Promise<string | undefined> {
  const first = await vscode.window.showInputBox({
    title: "EnvPack: Set Passphrase (1/2)",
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
    title: "EnvPack: Confirm Passphrase (2/2)",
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
    title: "EnvPack: Enter Passphrase",
    prompt: "Enter the passphrase used to encrypt .env.enc",
    placeHolder: "Passphrase",
    password: true,
    ignoreFocusOut: true,
    validateInput: (val) => (val.length === 0 ? "Passphrase cannot be empty" : undefined),
  });
}

function showPackNotification(result: PackResult): void {
  const giSuffix = result.gitignoreChanged
    ? ` and updated .gitignore (${result.addedGitignoreRules.join(", ")})`
    : "";
  void vscode.window.showInformationMessage(
    `EnvPack: Packed ${result.keyCount} key(s) into .env.enc (${result.bytesWritten} bytes)${giSuffix}.`
  );
}

/** Handles `envpack.pack`: auto-reads `.env` or falls back to copy-paste flow. */
export async function packCommand(
  resourceUri?: vscode.Uri,
  onStatusChanged?: () => void
): Promise<void> {
  const workspaceDir = await resolveWorkspaceDir(resourceUri);
  if (!workspaceDir) {
    return;
  }

  const status = getWorkspaceStatus(workspaceDir);
  if (!status.hasEnv) {
    const choice = await vscode.window.showInformationMessage(
      "EnvPack: No .env file found in this workspace. Paste .env variables instead?",
      "Paste Secrets",
      "Open EnvPack Sidebar"
    );
    if (choice === "Paste Secrets") {
      await packPasteCommand(resourceUri, onStatusChanged);
    } else if (choice === "Open EnvPack Sidebar") {
      await vscode.commands.executeCommand("envpack.panel.focus");
    }
    return;
  }

  const passphrase = await promptNewPassphrase();
  if (!passphrase) {
    return;
  }

  try {
    const result = packFromFile(workspaceDir, passphrase);
    onStatusChanged?.();
    showPackNotification(result);
  } catch (err: unknown) {
    void vscode.window.showErrorMessage(`EnvPack Pack failed: ${formatError(err)}`);
  }
}

/** Handles `envpack.packPaste`: prompts for pasted `.env` content and encrypts to `.env.enc`. */
export async function packPasteCommand(
  resourceUri?: vscode.Uri,
  onStatusChanged?: () => void
): Promise<void> {
  const workspaceDir = await resolveWorkspaceDir(resourceUri);
  if (!workspaceDir) {
    return;
  }

  const rawPaste = await vscode.window.showInputBox({
    title: "EnvPack: Paste & Pack .env",
    prompt:
      "Paste .env variables (supports KEY=VALUE\\nKEY2=VALUE2; or use the EnvPack Sidebar for a multi-line box).",
    placeHolder: "PORT=3000\\nAPI_KEY=secret",
    ignoreFocusOut: true,
    validateInput: (val) =>
      normalizePasted(val).length === 0 ? "Paste at least one variable" : undefined,
  });
  if (rawPaste === undefined) {
    return;
  }

  const passphrase = await promptNewPassphrase();
  if (!passphrase) {
    return;
  }

  try {
    const result = packFromPaste(workspaceDir, rawPaste, passphrase);
    onStatusChanged?.();
    showPackNotification(result);
  } catch (err: unknown) {
    void vscode.window.showErrorMessage(`EnvPack Paste & Pack failed: ${formatError(err)}`);
  }
}

interface StrategyQuickPickItem extends vscode.QuickPickItem {
  strategy: MergeStrategy;
}

/** Handles `envpack.unpack`: decrypts `.env.enc` and offers Merge / Overwrite / Skip on conflicts. */
export async function unpackCommand(
  resourceUri?: vscode.Uri,
  onStatusChanged?: () => void
): Promise<void> {
  const workspaceDir = await resolveWorkspaceDir(resourceUri);
  if (!workspaceDir) {
    return;
  }

  const status = getWorkspaceStatus(workspaceDir);
  if (!status.hasEnvEnc) {
    void vscode.window.showWarningMessage(
      "EnvPack: No .env.enc file found in this workspace. Run Pack first."
    );
    return;
  }

  const passphrase = await promptExistingPassphrase();
  if (!passphrase) {
    return;
  }

  let preview;
  try {
    preview = previewUnpack(workspaceDir, passphrase);
  } catch (err: unknown) {
    void vscode.window.showErrorMessage(`EnvPack Unpack failed: ${formatError(err)}`);
    return;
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
      title: `EnvPack: Existing .env detected (+${added.length} new, ~${conflicting.length} conflicting, =${unchanged.length} unchanged)`,
      placeHolder: "Choose how to unpack .env.enc",
      ignoreFocusOut: true,
    });
    if (!picked) {
      return;
    }
    strategy = picked.strategy;
  }

  try {
    const applied = applyUnpack(workspaceDir, preview.decrypted, strategy);
    onStatusChanged?.();

    const giNote = applied.gitignoreChanged
      ? ` (.gitignore updated: ${applied.addedGitignoreRules.join(", ")})`
      : "";

    if (applied.action === "created") {
      void vscode.window.showInformationMessage(
        `EnvPack: Unpacked ${applied.keyCount} key(s) into .env${giNote}.`
      );
    } else if (applied.action === "merge") {
      const msg = applied.applied
        ? `EnvPack: Merged new keys into .env (${applied.keyCount} total keys)${giNote}.`
        : `EnvPack: Local .env already has all keys from .env.enc${giNote}.`;
      void vscode.window.showInformationMessage(msg);
    } else if (applied.action === "overwrite") {
      void vscode.window.showInformationMessage(
        `EnvPack: Overwrote local .env with ${applied.keyCount} key(s)${giNote}.`
      );
    } else {
      void vscode.window.showInformationMessage(`EnvPack: Skipped updating .env${giNote}.`);
    }
  } catch (err: unknown) {
    void vscode.window.showErrorMessage(`EnvPack Unpack failed: ${formatError(err)}`);
  }
}

/** Handles `envpack.quickMenu`: opens the Status Bar Quick Actions picker. */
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
      commandId: "envpack.pack",
    },
    {
      label: "$(clippy) Paste & Pack .env",
      description: "Paste secrets directly without a .env file",
      commandId: "envpack.packPaste",
    },
    {
      label: "$(unlock) Unpack .env.enc -> .env",
      description: status.hasEnvEnc ? "Decrypt with Merge / Overwrite / Skip" : "No .env.enc found",
      commandId: "envpack.unpack",
    },
    {
      label: "$(layout-sidebar-left) Open EnvPack Sidebar",
      description: "Visual panel with status & multi-line paste",
      commandId: "envpack.panel.focus",
    },
  ];

  const picked = await vscode.window.showQuickPick(actions, {
    title: "EnvPack Quick Actions",
    placeHolder: `.env: ${envBadge} | .env.enc: ${encBadge} | .gitignore: ${giBadge}`,
  });

  if (!picked) {
    return;
  }

  const targetUri = vscode.Uri.file(workspaceDir);
  if (picked.commandId === "envpack.pack") {
    await packCommand(targetUri, onStatusChanged);
  } else if (picked.commandId === "envpack.packPaste") {
    await packPasteCommand(targetUri, onStatusChanged);
  } else if (picked.commandId === "envpack.unpack") {
    await unpackCommand(targetUri, onStatusChanged);
  } else {
    await vscode.commands.executeCommand(picked.commandId);
  }
}
