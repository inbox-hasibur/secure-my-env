import * as crypto from "node:crypto";
import * as vscode from "vscode";
import { pullCommand, pushCommand, pushPasteCommand } from "./commands";
import { PASSPHRASE_TIP } from "./coreBridge";
import { WorkspaceStatus, getWorkspaceStatus } from "./workspaceService";

export interface SidebarFeedback {
  kind: "success" | "error";
  message: string;
}

export interface SidebarRenderParams {
  nonce: string;
  status: WorkspaceStatus | null;
  passphraseTip: string;
  feedback?: SidebarFeedback | null;
  openPasteDrawer?: boolean;
}

interface SidebarMessage {
  type?: string;
  rawText?: string;
}

/** Escapes special HTML characters to prevent injection inside webview markup. */
export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/** Renders the theme-native HTML/CSS/JS for the SecureMyEnv Activity Bar sidebar webview. */
export function renderSidebarHtml(params: SidebarRenderParams): string {
  const safeNonce = escapeHtml(params.nonce);
  const safeTip = escapeHtml(params.passphraseTip);
  const status = params.status;

  const envValue = status
    ? status.hasEnv
      ? `Found &bull; ${status.envKeyCount} ${status.envKeyCount === 1 ? "key" : "keys"}`
      : "Not found"
    : "No workspace";
  const envTone = status?.hasEnv ? "status-ok" : "status-muted";

  const encValue = status
    ? status.hasEnvEnc
      ? `Ready &bull; ${escapeHtml(formatByteSize(status.envEncBytes))}`
      : "Not pushed"
    : "No workspace";
  const encTone = status?.hasEnvEnc ? "status-ok" : "status-warn";

  const giValue = status
    ? status.gitignoreProtected
      ? "Protected &#10003;"
      : "Unprotected"
    : "No workspace";
  const giTone = status?.gitignoreProtected ? "status-ok" : "status-warn";

  const pullDisabledAttr = !status || !status.hasEnvEnc ? "disabled" : "";
  const pullTitle =
    !status || !status.hasEnvEnc
      ? "No .env.enc file found in the active workspace"
      : "Decrypt .env.enc into .env";

  const drawerOpenAttr = params.openPasteDrawer ? "" : " hidden";
  const feedbackHtml = params.feedback
    ? `<div id="banner" class="banner ${params.feedback.kind === "error" ? "banner-error" : "banner-success"}" role="status">
        <span class="banner-text">${escapeHtml(params.feedback.message)}</span>
        <button id="dismissBannerBtn" class="banner-close" type="button" aria-label="Dismiss">&times;</button>
      </div>`
    : `<div id="banner" class="banner" hidden role="status"></div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${safeNonce}'; script-src 'nonce-${safeNonce}';" />
  <title>SecureMyEnv</title>
  <style nonce="${safeNonce}">
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      padding: 12px;
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background);
      font-family: var(--vscode-font-family);
      font-size: 13px;
      line-height: 1.45;
    }

    .stack {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .card {
      background: var(--vscode-editor-background);
      border: 1px solid var(--vscode-panel-border);
      border-radius: 6px;
      padding: 10px 12px;
    }

    .card-title {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--vscode-descriptionForeground);
      margin: 0 0 8px 0;
    }

    .status-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .status-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
    }

    .status-label {
      font-family: var(--vscode-editor-font-family);
      color: var(--vscode-foreground);
    }

    .status-ok {
      color: var(--vscode-charts-green);
      font-weight: 500;
    }

    .status-warn {
      color: var(--vscode-charts-orange);
      font-weight: 500;
    }

    .status-muted {
      color: var(--vscode-descriptionForeground);
    }

    .actions {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    button {
      font-family: var(--vscode-font-family);
      font-size: 13px;
      border: 1px solid transparent;
      border-radius: 4px;
      cursor: pointer;
      transition: background-color 0.1s ease;
    }

    .btn-primary {
      width: 100%;
      padding: 7px 12px;
      font-weight: 500;
      color: var(--vscode-button-foreground);
      background: var(--vscode-button-background);
    }

    .btn-primary:hover:not(:disabled) {
      background: var(--vscode-button-hoverBackground);
    }

    .btn-secondary {
      width: 100%;
      padding: 7px 12px;
      font-weight: 500;
      color: var(--vscode-button-secondaryForeground);
      background: var(--vscode-button-secondaryBackground);
    }

    .btn-secondary:hover:not(:disabled) {
      background: var(--vscode-button-secondaryHoverBackground);
    }

    button:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    button:focus-visible,
    textarea:focus-visible {
      outline: 1px solid var(--vscode-focusBorder);
      outline-offset: 1px;
    }

    .link-toggle {
      align-self: flex-start;
      padding: 2px 0;
      background: transparent;
      color: var(--vscode-descriptionForeground);
      font-size: 12px;
      text-decoration: underline;
    }

    .link-toggle:hover {
      color: var(--vscode-foreground);
    }

    .paste-drawer {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 4px;
    }

    .paste-drawer[hidden],
    .banner[hidden] {
      display: none;
    }

    textarea {
      width: 100%;
      min-height: 112px;
      resize: vertical;
      padding: 8px;
      border-radius: 4px;
      border: 1px solid var(--vscode-input-border);
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      font-family: var(--vscode-editor-font-family);
      font-size: 12px;
      line-height: 1.4;
    }

    .tip {
      margin: 0;
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
    }

    .banner {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 4px;
      font-size: 12px;
      border: 1px solid var(--vscode-panel-border);
      background: var(--vscode-editor-background);
    }

    .banner-success {
      border-color: var(--vscode-charts-green);
      color: var(--vscode-foreground);
    }

    .banner-error {
      border-color: var(--vscode-inputValidation-errorBorder);
      background: var(--vscode-inputValidation-errorBackground);
      color: var(--vscode-errorForeground);
    }

    .banner-text {
      word-break: break-word;
    }

    .banner-close {
      background: transparent;
      color: inherit;
      padding: 0 4px;
      font-size: 15px;
      line-height: 1;
      opacity: 0.75;
    }

    .banner-close:hover {
      opacity: 1;
    }
  </style>
</head>
<body>
  <div class="stack">
    ${feedbackHtml}

    <section class="card" aria-label="Workspace Status">
      <h2 class="card-title">Workspace Status</h2>
      <div class="status-list">
        <div class="status-row">
          <span class="status-label">.env</span>
          <span class="${envTone}">${envValue}</span>
        </div>
        <div class="status-row">
          <span class="status-label">.env.enc</span>
          <span class="${encTone}">${encValue}</span>
        </div>
        <div class="status-row">
          <span class="status-label">.gitignore</span>
          <span class="${giTone}">${giValue}</span>
        </div>
      </div>
    </section>

    <section class="actions" aria-label="Actions">
      <button id="pushBtn" class="btn-primary" type="button">Push .env &rarr; .env.enc</button>
      <button id="pullBtn" class="btn-secondary" type="button" ${pullDisabledAttr} title="${escapeHtml(pullTitle)}">Pull .env.enc &rarr; .env</button>
      <button id="togglePasteBtn" class="link-toggle" type="button">Paste .env instead</button>
    </section>

    <section id="pasteDrawer" class="card paste-drawer"${drawerOpenAttr} aria-label="Paste Secrets">
      <textarea id="pasteInput" placeholder="PORT=3000&#10;API_KEY=..."></textarea>
      <button id="pushPasteBtn" class="btn-primary" type="button">Push Pasted Secrets</button>
      <p class="tip">${safeTip}</p>
    </section>
  </div>

  <script nonce="${safeNonce}">
    (function () {
      const vscode = acquireVsCodeApi();
      const pushBtn = document.getElementById("pushBtn");
      const pullBtn = document.getElementById("pullBtn");
      const togglePasteBtn = document.getElementById("togglePasteBtn");
      const pasteDrawer = document.getElementById("pasteDrawer");
      const pasteInput = document.getElementById("pasteInput");
      const pushPasteBtn = document.getElementById("pushPasteBtn");
      const dismissBannerBtn = document.getElementById("dismissBannerBtn");
      const banner = document.getElementById("banner");

      function showBanner(kind, message) {
        if (!banner) return;
        banner.hidden = false;
        banner.className = "banner " + (kind === "error" ? "banner-error" : "banner-success");
        banner.textContent = "";
        const span = document.createElement("span");
        span.className = "banner-text";
        span.textContent = message;
        const close = document.createElement("button");
        close.className = "banner-close";
        close.type = "button";
        close.setAttribute("aria-label", "Dismiss");
        close.textContent = "\\u00d7";
        close.addEventListener("click", () => {
          banner.hidden = true;
        });
        banner.appendChild(span);
        banner.appendChild(close);
      }

      if (dismissBannerBtn && banner) {
        dismissBannerBtn.addEventListener("click", () => {
          banner.hidden = true;
        });
      }

      if (pushBtn) {
        pushBtn.addEventListener("click", () => {
          vscode.postMessage({ type: "push" });
        });
      }

      if (pullBtn) {
        pullBtn.addEventListener("click", () => {
          vscode.postMessage({ type: "pull" });
        });
      }

      if (togglePasteBtn && pasteDrawer) {
        togglePasteBtn.addEventListener("click", () => {
          pasteDrawer.hidden = !pasteDrawer.hidden;
          if (!pasteDrawer.hidden && pasteInput) {
            pasteInput.focus();
          }
        });
      }

      if (pushPasteBtn && pasteInput) {
        pushPasteBtn.addEventListener("click", () => {
          const rawText = pasteInput.value;
          if (!rawText.trim()) {
            showBanner("error", "Paste .env variables before pushing.");
            pasteInput.focus();
            return;
          }
          vscode.postMessage({ type: "pushPaste", rawText });
        });
      }

      window.addEventListener("message", (event) => {
        const msg = event.data || {};
        if (msg.type === "openPaste" && pasteDrawer) {
          pasteDrawer.hidden = false;
          if (pasteInput) pasteInput.focus();
        } else if (msg.type === "clearPaste" && pasteInput) {
          pasteInput.value = "";
        } else if (msg.type === "feedback" && msg.message) {
          showBanner(msg.kind === "error" ? "error" : "success", String(msg.message));
        }
      });
    })();
  </script>
</body>
</html>`;
}

/** Provides the SecureMyEnv Activity Bar sidebar webview (`secure-my-env.panel`). */
export class SecureMyEnvSidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "secure-my-env.panel";

  private view?: vscode.WebviewView;
  private feedback: SidebarFeedback | null = null;
  private openPasteDrawer = false;

  constructor(private readonly onStatusChanged: () => void) {}

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
    };

    webviewView.onDidDispose(() => {
      if (this.view === webviewView) {
        this.view = undefined;
      }
    });

    webviewView.webview.onDidReceiveMessage((msg: SidebarMessage) => {
      void this.handleMessage(msg);
    });

    this.render();
  }

  public refresh(): void {
    this.render();
  }

  private render(): void {
    if (!this.view) {
      return;
    }

    const folder = vscode.workspace.workspaceFolders?.[0];
    const status = folder ? getWorkspaceStatus(folder.uri.fsPath) : null;
    const nonce = crypto.randomBytes(16).toString("hex");

    this.view.webview.html = renderSidebarHtml({
      nonce,
      status,
      passphraseTip: PASSPHRASE_TIP,
      feedback: this.feedback,
      openPasteDrawer: this.openPasteDrawer,
    });
  }

  private postToWebview(payload: Record<string, unknown>): void {
    void this.view?.webview.postMessage(payload);
  }

  private async handleMessage(msg: SidebarMessage): Promise<void> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      this.feedback = { kind: "error", message: "Open a folder or workspace first." };
      this.postToWebview({ type: "feedback", ...this.feedback });
      return;
    }

    const targetUri = folder.uri;

    if (msg.type === "push" || msg.type === "pack") {
      const status = getWorkspaceStatus(folder.uri.fsPath);
      if (!status.hasEnv) {
        this.openPasteDrawer = true;
        this.feedback = {
          kind: "error",
          message: "No .env file found. Paste your variables below to push .env.enc.",
        };
        this.postToWebview({ type: "openPaste" });
        this.postToWebview({ type: "feedback", ...this.feedback });
        return;
      }

      const outcome = await pushCommand(targetUri, this.onStatusChanged);
      if (outcome) {
        this.feedback = outcome;
        this.postToWebview({ type: "feedback", ...outcome });
      }
      return;
    }

    if (msg.type === "pushPaste" || msg.type === "packPaste") {
      const rawText = typeof msg.rawText === "string" ? msg.rawText : "";
      const outcome = await pushPasteCommand(targetUri, this.onStatusChanged, rawText);
      if (outcome) {
        this.feedback = outcome;
        if (outcome.kind === "success") {
          this.openPasteDrawer = false;
          this.postToWebview({ type: "clearPaste" });
        }
        this.postToWebview({ type: "feedback", ...outcome });
      }
      return;
    }

    if (msg.type === "pull" || msg.type === "unpack") {
      const outcome = await pullCommand(targetUri, this.onStatusChanged);
      if (outcome) {
        this.feedback = outcome;
        this.postToWebview({ type: "feedback", ...outcome });
      }
      return;
    }

    if (msg.type === "refresh") {
      this.render();
    }
  }
}
