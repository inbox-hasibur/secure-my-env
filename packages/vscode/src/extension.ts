import * as vscode from "vscode";
import {
  packCommand,
  packPasteCommand,
  quickMenuCommand,
  unpackCommand,
} from "./commands";
import { getWorkspaceStatus } from "./workspaceService";

/** Activates the EnvPack extension: registers commands, Status Bar pill, and file watchers. */
export function activate(context: vscode.ExtensionContext): void {
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = "envpack.quickMenu";

  const refreshStatusBar = () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      statusBar.text = "$(lock) EnvPack";
      statusBar.tooltip = "EnvPack: Open a workspace to pack or unpack .env files";
      statusBar.show();
      return;
    }

    const status = getWorkspaceStatus(folder.uri.fsPath);
    const encSummary = status.hasEnvEnc ? `.env.enc (${status.envEncBytes} B)` : "no .env.enc";
    const envSummary = status.hasEnv ? `.env (${status.envKeyCount} keys)` : "no .env";
    const giSummary = status.gitignoreProtected ? ".gitignore ok" : ".gitignore unprotected";

    statusBar.text = status.hasEnvEnc ? "$(lock) EnvPack" : "$(unlock) EnvPack";
    statusBar.tooltip = `EnvPack — ${envSummary} | ${encSummary} | ${giSummary}\nClick for Quick Actions`;
    statusBar.show();
  };

  const watcher = vscode.workspace.createFileSystemWatcher("**/{.env,.env.enc,.gitignore}");
  watcher.onDidCreate(refreshStatusBar, undefined, context.subscriptions);
  watcher.onDidChange(refreshStatusBar, undefined, context.subscriptions);
  watcher.onDidDelete(refreshStatusBar, undefined, context.subscriptions);

  context.subscriptions.push(
    statusBar,
    watcher,
    vscode.workspace.onDidChangeWorkspaceFolders(refreshStatusBar),
    vscode.commands.registerCommand("envpack.pack", (uri?: vscode.Uri) =>
      packCommand(uri, refreshStatusBar)
    ),
    vscode.commands.registerCommand("envpack.packPaste", (uri?: vscode.Uri) =>
      packPasteCommand(uri, refreshStatusBar)
    ),
    vscode.commands.registerCommand("envpack.unpack", (uri?: vscode.Uri) =>
      unpackCommand(uri, refreshStatusBar)
    ),
    vscode.commands.registerCommand("envpack.quickMenu", () =>
      quickMenuCommand(refreshStatusBar)
    )
  );

  refreshStatusBar();
}

/** Cleans up resources when the extension is deactivated. */
export function deactivate(): void {}
