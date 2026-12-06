import * as vscode from "vscode";
import {
  pullCommand,
  pushCommand,
  pushPasteCommand,
  quickMenuCommand,
} from "./commands";
import { SecureMyEnvSidebarProvider } from "./sidebarProvider";
import { detectEnvFileName, getWorkspaceStatus } from "./workspaceService";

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
      statusBar.tooltip = "SecureMyEnv: Open a workspace to push or pull .env files";
      statusBar.show();
      return;
    }

    const status = getWorkspaceStatus(folder.uri.fsPath);
    const envFile = detectEnvFileName(folder.uri.fsPath);
    const encSummary = status.hasEnvEnc ? `.env.enc (${status.envEncBytes} B)` : "no .env.enc";
    const envSummary = status.hasEnv ? `${envFile} (${status.envKeyCount} keys)` : `no ${envFile}`;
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

  const watcher = vscode.workspace.createFileSystemWatcher("**/{.env,.env.local,.env.enc,.gitignore}");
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
    vscode.commands.registerCommand("secure-my-env.push", (uri?: vscode.Uri) =>
      pushCommand(uri, refreshAll)
    ),
    vscode.commands.registerCommand("secure-my-env.pushPaste", (uri?: vscode.Uri) =>
      pushPasteCommand(uri, refreshAll)
    ),
    vscode.commands.registerCommand("secure-my-env.pull", (uri?: vscode.Uri) =>
      pullCommand(uri, refreshAll)
    ),
    vscode.commands.registerCommand("secure-my-env.quickMenu", () =>
      quickMenuCommand(refreshAll)
    )
  );

  refreshAll();
}

/** Cleans up resources when the extension is deactivated. */
export function deactivate(): void {}
