import * as crypto from "node:crypto";
import * as vscode from "vscode";
import { pullCommand, pushCommand, pushPasteCommand } from "./commands";
import { PASSWORD_TIP } from "./coreBridge";
import {
  WorkspaceStatus,
  detectEnvFileName,
  getWorkspaceStatus,
  hasGitRemote,
} from "./workspaceService";

export interface SidebarFeedback {
  kind: "success" | "error";
  message: string;
}

export interface SidebarRenderParams {
  nonce: string;
  status: WorkspaceStatus | null;
  passphraseTip: string;
  envFileName?: string;
  hasGitRemote?: boolean;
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

/** Renders the light-mode HTML/CSS/JS for the SecureMyEnv Activity Bar sidebar webview. */
export function renderSidebarHtml(params: SidebarRenderParams): string {
  const safeNonce = escapeHtml(params.nonce);
  const safeTip = escapeHtml(params.passphraseTip);
  const status = params.status;
  const envFileName = params.envFileName || ".env";
  const safeEnvName = escapeHtml(envFileName);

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

  const canPull = Boolean(status);
  const pullDisabledAttr = !canPull ? "disabled" : "";
  const pullTitle = !canPull
    ? "Open a workspace folder first"
    : `Pull only .env.enc from GitHub & decrypt into ${envFileName} (other code untouched)`;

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
    :root {
      color-scheme: light;
      --surface-bg: #ffffff;
      --surface-card: #f8fafc;
      --surface-elevated: #ffffff;
      --border-subtle: #e2e8f0;
      --border-strong: #cbd5e1;
      --text-primary: #0f172a;
      --text-secondary: #475569;
      --text-muted: #64748b;
      --brand-blue: #2563eb;
      --brand-blue-hover: #1d4ed8;
      --brand-amber: #f59e0b;
      --ok-bg: #ecfdf5;
      --ok-border: #a7f3d0;
      --ok-text: #047857;
      --warn-bg: #fffbeb;
      --warn-border: #fde68a;
      --warn-text: #b45309;
      --muted-bg: #f1f5f9;
      --muted-border: #e2e8f0;
      --muted-text: #64748b;
      --err-bg: #fef2f2;
      --err-border: #fecaca;
      --err-text: #b91c1c;
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      padding: 14px 12px;
      color: var(--text-primary);
      background: var(--surface-bg);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", var(--vscode-font-family), sans-serif;
      font-size: 13px;
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }

    .stack {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .brand-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 2px 2px 6px 2px;
      border-bottom: 1px solid var(--border-subtle);
    }

    .brand-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .brand-mark {
      width: 24px;
      height: 24px;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .brand-title {
      font-size: 13.5px;
      font-weight: 700;
      letter-spacing: -0.01em;
      color: var(--text-primary);
      white-space: nowrap;
    }

    .brand-badge {
      font-family: var(--vscode-editor-font-family), ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 10px;
      font-weight: 600;
      color: var(--brand-blue);
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 999px;
      padding: 2px 7px;
      white-space: nowrap;
    }

    .card {
      background: var(--surface-card);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 12px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
    }

    .card-title {
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
      margin: 0 0 10px 0;
    }

    .status-list {
      display: flex;
      flex-direction: column;
      gap: 0;
    }

    .status-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 0;
      font-size: 12px;
      border-bottom: 1px solid #eef2f7;
    }

    .status-row:first-child {
      padding-top: 0;
    }

    .status-row:last-child {
      padding-bottom: 0;
      border-bottom: none;
    }

    .status-label {
      font-family: var(--vscode-editor-font-family), ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 12px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .status-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      border: 1px solid transparent;
      white-space: nowrap;
    }

    .status-ok {
      color: var(--ok-text);
      background: var(--ok-bg);
      border-color: var(--ok-border);
    }

    .status-warn {
      color: var(--warn-text);
      background: var(--warn-bg);
      border-color: var(--warn-border);
    }

    .status-muted {
      color: var(--muted-text);
      background: var(--muted-bg);
      border-color: var(--muted-border);
    }

    .actions {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    button {
      font-family: inherit;
      font-size: 12.5px;
      border: 1px solid transparent;
      border-radius: 8px;
      cursor: pointer;
      transition: background-color 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease, transform 0.06s ease;
    }

    button:active:not(:disabled) {
      transform: translateY(0.5px);
    }

    .btn-primary {
      width: 100%;
      padding: 9px 10px;
      font-weight: 600;
      color: #ffffff;
      background: var(--brand-blue);
      box-shadow: 0 1px 2px rgba(37, 99, 235, 0.18);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .btn-primary:hover:not(:disabled) {
      background: var(--brand-blue-hover);
      box-shadow: 0 2px 5px rgba(37, 99, 235, 0.24);
    }

    .btn-secondary {
      width: 100%;
      padding: 8px 10px;
      font-weight: 600;
      color: var(--text-primary);
      background: var(--surface-elevated);
      border-color: var(--border-strong);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .btn-secondary:hover:not(:disabled) {
      background: var(--surface-card);
      border-color: #94a3b8;
    }

    .btn-center {
      justify-content: center;
    }

    .btn-label {
      font-size: 12.5px;
      font-weight: 700;
      white-space: nowrap;
    }

    .flow-chips {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      flex-wrap: nowrap;
    }

    .flow-chip {
      font-family: var(--vscode-editor-font-family), ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 10px;
      font-weight: 600;
      padding: 2px 5px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.18);
      border: 1px solid rgba(255, 255, 255, 0.34);
      color: #ffffff;
      line-height: 1.2;
      white-space: nowrap;
    }

    .flow-arrow {
      font-size: 10px;
      color: rgba(255, 255, 255, 0.85);
      font-weight: 700;
    }

    .flow-chip-sec {
      font-family: var(--vscode-editor-font-family), ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 10px;
      font-weight: 600;
      padding: 2px 5px;
      border-radius: 4px;
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      color: #0f172a;
      line-height: 1.2;
      white-space: nowrap;
    }

    .flow-arrow-sec {
      font-size: 10px;
      color: #64748b;
      font-weight: 700;
    }

    .insight-box {
      padding: 8px 10px;
      border-radius: 8px;
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #78350f;
      font-size: 11px;
      line-height: 1.45;
    }

    .insight-box strong {
      color: #92400e;
      font-weight: 700;
    }

    .pull-scope-note {
      margin: -2px 0 0 0;
      font-size: 11px;
      line-height: 1.35;
      color: var(--text-muted);
    }

    button:disabled {
      opacity: 0.48;
      cursor: not-allowed;
      box-shadow: none;
    }

    button:focus-visible,
    textarea:focus-visible {
      outline: none;
      border-color: var(--brand-blue);
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.16);
    }

    .link-toggle {
      align-self: flex-start;
      padding: 3px 2px;
      background: transparent;
      color: var(--brand-blue);
      font-size: 12px;
      font-weight: 500;
      border-radius: 4px;
    }

    .link-toggle:hover {
      color: var(--brand-blue-hover);
      text-decoration: underline;
    }

    .paste-drawer {
      display: flex;
      flex-direction: column;
      gap: 9px;
    }

    .paste-drawer[hidden],
    .banner[hidden] {
      display: none;
    }

    .drawer-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-secondary);
      margin: 0;
    }

    textarea {
      width: 100%;
      min-height: 108px;
      resize: vertical;
      padding: 9px 10px;
      border-radius: 7px;
      border: 1px solid var(--border-strong);
      background: var(--surface-elevated);
      color: var(--text-primary);
      font-family: var(--vscode-editor-font-family), ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 12px;
      line-height: 1.45;
    }

    textarea::placeholder {
      color: #94a3b8;
    }

    .tip {
      margin: 0;
      font-size: 11px;
      line-height: 1.4;
      color: var(--text-muted);
    }

    .banner {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      font-size: 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-card);
    }

    .banner-success {
      border-color: var(--ok-border);
      background: var(--ok-bg);
      color: var(--ok-text);
    }

    .banner-error {
      border-color: var(--err-border);
      background: var(--err-bg);
      color: var(--err-text);
    }

    .banner-text {
      word-break: break-word;
      font-weight: 500;
    }

    .banner-close {
      background: transparent;
      color: inherit;
      padding: 0 4px;
      font-size: 15px;
      line-height: 1;
      opacity: 0.72;
      border-radius: 4px;
    }

    .banner-close:hover {
      opacity: 1;
    }

    .footer-note {
      text-align: center;
      font-size: 10.5px;
      color: #94a3b8;
      padding-top: 2px;
    }
  </style>
</head>
<body>
  <div class="stack">
    <header class="brand-header">
      <div class="brand-left">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
            <path d="M7.2 10V7.2a4.3 4.3 0 0 1 8.6 0V10" stroke="#94a3b8" stroke-width="2.2" stroke-linecap="round"/>
            <rect x="4" y="9.5" width="14.5" height="11.5" rx="3.2" fill="#f59e0b"/>
            <circle cx="9.8" cy="14.2" r="1.2" fill="#1e293b"/>
            <rect x="9.1" y="14.6" width="1.4" height="3" rx="0.7" fill="#1e293b"/>
            <rect x="11.5" y="11.2" width="10.5" height="5" rx="2.5" fill="#2563eb"/>
            <circle cx="14.2" cy="13.7" r="0.75" fill="#ffffff"/>
            <circle cx="16.75" cy="13.7" r="0.75" fill="#ffffff"/>
            <circle cx="19.3" cy="13.7" r="0.75" fill="#ffffff"/>
          </svg>
        </span>
        <span class="brand-title">SecureMyEnv</span>
      </div>
      <span class="brand-badge">Argon2id</span>
    </header>

    ${feedbackHtml}

    <section class="card" aria-label="Workspace Status">
      <h2 class="card-title">Workspace Status</h2>
      <div class="status-list">
        <div class="status-row">
          <span class="status-label">${safeEnvName}</span>
          <span class="status-pill ${envTone}">${envValue}</span>
        </div>
        <div class="status-row">
          <span class="status-label">.env.enc</span>
          <span class="status-pill ${encTone}">${encValue}</span>
        </div>
        <div class="status-row">
          <span class="status-label">.gitignore</span>
          <span class="status-pill ${giTone}">${giValue}</span>
        </div>
      </div>
    </section>

    <section class="actions" aria-label="Actions">
      <button id="pushBtn" class="btn-primary" type="button">
        <span class="btn-label">Push</span>
        <span class="flow-chips"><span class="chip flow-chip">${safeEnvName}</span><span class="flow-arrow">&rarr;</span><span class="chip flow-chip">.env.enc</span><span class="flow-arrow">&rarr;</span><span class="chip flow-chip">GitHub</span></span>
      </button>
      <button id="pullBtn" class="btn-secondary" type="button" ${pullDisabledAttr} title="${escapeHtml(pullTitle)}">
        <span class="btn-label">Pull</span>
        <span class="flow-chips"><span class="flow-chip-sec">GitHub</span><span class="flow-arrow-sec">&rarr;</span><span class="flow-chip-sec">.env.enc</span><span class="flow-arrow-sec">&rarr;</span><span class="flow-chip-sec">${safeEnvName}</span></span>
      </button>
      <p class="pull-scope-note">Pull fetches &amp; decrypts <strong>only .env.enc</strong> &mdash; other GitHub code stays untouched.</p>
      <button id="togglePasteBtn" class="link-toggle" type="button">Paste .env instead</button>
    </section>

    <div class="insight-box">
      <strong>Password Insight:</strong> Use a password you <strong>always remember</strong> (or already trust in a password manager) &mdash; lost passwords cannot be recovered.
    </div>

    <section id="pasteDrawer" class="card paste-drawer"${drawerOpenAttr} aria-label="Paste Secrets">
      <p class="drawer-label">Paste environment variables</p>
      <textarea id="pasteInput" placeholder="PORT=3000&#10;API_KEY=..."></textarea>
      <button id="pushPasteBtn" class="btn-primary btn-center" type="button">
        <span class="btn-label">Encrypt &amp; Push Pasted</span>
        <span class="flow-chips"><span class="flow-chip">.env.enc</span><span class="flow-arrow">&rarr;</span><span class="flow-chip">GitHub</span></span>
      </button>
      <p class="tip"><strong>${safeTip}</strong></p>
    </section>

    <div class="footer-note">100% local &middot; AES-256-GCM</div>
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
    const envFileName = folder ? detectEnvFileName(folder.uri.fsPath) : ".env";
    const gitRemote = folder ? hasGitRemote(folder.uri.fsPath) : false;
    const nonce = crypto.randomBytes(16).toString("hex");

    this.view.webview.html = renderSidebarHtml({
      nonce,
      status,
      envFileName,
      hasGitRemote: gitRemote,
      passphraseTip: PASSWORD_TIP,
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
          message: "No .env or .env.local file found. Paste your variables below to push.",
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
