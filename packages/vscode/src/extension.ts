import * as vscode from "vscode";
import {
  packCommand,
  packPasteCommand,
  quickMenuCommand,
  unpackCommand,
} from "./commands";
import { SecureMyEnvSidebarProvider } from "./sidebarProvider";
import { getWorkspaceStatus } from "./workspaceService";

export * from "./coreBridge";
export * from "./workspaceService";
export { SecureMyEnvSidebarProvider, escapeHtml, renderSidebarHtml } from "./sidebarProvider";

/** Activates the SecureMyEnv extension: registers sidebar, commands, Status Bar pill, and watchers. */
export function activate(context: vscode.ExtensionContext): void {
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = "secure-my-env.quickMenu";

  let sidebarProvider: SecureMyEnvSidebarProvider | undefined;

  const refreshStatusBar = () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      statusBar.text = "$(lock) SecureMyEnv";
      statusBar.tooltip = "SecureMyEnv: Open a workspace to pack or unpack .env files";
      statusBar.show();
      return;
    }

    const status = getWorkspaceStatus(folder.uri.fsPath);
    const encSummary = status.hasEnvEnc ? `.env.enc (${status.envEncBytes} B)` : "no .env.enc";
    const envSummary = status.hasEnv ? `.env (${status.envKeyCount} keys)` : "no .env";
    const giSummary = status.gitignoreProtected ? ".gitignore ok" : ".gitignore unprotected";

    statusBar.text = status.hasEnvEnc ? "$(lock) SecureMyEnv" : "$(unlock) SecureMyEnv";
    statusBar.tooltip = `SecureMyEnv — ${envSummary} | ${encSummary} | ${giSummary}\nClick for Quick Actions`;
    statusBar.show();
  };

  const refreshAll = () => {
    refreshStatusBar();
    sidebarProvider?.refresh();
  };

  sidebarProvider = new SecureMyEnvSidebarProvider(refreshAll);

  const watcher = vscode.workspace.createFileSystemWatcher("**/{.env,.env.enc,.gitignore}");
  watcher.onDidCreate(refreshAll, undefined, context.subscriptions);
  watcher.onDidChange(refreshAll, undefined, context.subscriptions);
  watcher.onDidDelete(refreshAll, undefined, context.subscriptions);

  context.subscriptions.push(
    statusBar,
    watcher,
    vscode.window.registerWebviewViewProvider(
      SecureMyEnvSidebarProvider.viewType,
      sidebarProvider,
      {
        webviewOptions: {
          retainContextWhenHidden: false,
        },
      }
    ),
    vscode.workspace.onDidChangeWorkspaceFolders(refreshAll),
    vscode.commands.registerCommand("secure-my-env.pack", (uri?: vscode.Uri) =>
      packCommand(uri, refreshAll)
    ),
    vscode.commands.registerCommand("secure-my-env.packPaste", (uri?: vscode.Uri) =>
      packPasteCommand(uri, refreshAll)
    ),
    vscode.commands.registerCommand("secure-my-env.unpack", (uri?: vscode.Uri) =>
      unpackCommand(uri, refreshAll)
    ),
    vscode.commands.registerCommand("secure-my-env.quickMenu", () =>
      quickMenuCommand(refreshAll)
    )
  );

  refreshAll();
}

/** Cleans up resources when the extension is deactivated. */
export function deactivate(): void {}
