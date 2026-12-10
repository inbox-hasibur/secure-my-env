import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import Module from "node:module";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vscodePkgRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(vscodePkgRoot, "..", "..");

// Track registrations for activation test while allowing dist/extension.js to load cleanly in Node.
const registeredCommands = [];
const registeredWebviews = [];

const origLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === "vscode") {
    return {
      StatusBarAlignment: { Left: 1, Right: 2 },
      Uri: {
        file: (fsPath) => ({ fsPath }),
      },
      window: {
        createStatusBarItem: () => ({
          text: "",
          tooltip: "",
          command: "",
          show() {},
          dispose() {},
        }),
        registerWebviewViewProvider: (viewType, provider, options) => {
          registeredWebviews.push({ viewType, provider, options });
          return { dispose() {} };
        },
        showInformationMessage: async () => undefined,
        showWarningMessage: async () => undefined,
        showErrorMessage: async () => undefined,
        showInputBox: async () => undefined,
        showQuickPick: async () => undefined,
      },
      workspace: {
        workspaceFolders: [],
        createFileSystemWatcher: () => ({
          onDidCreate() {},
          onDidChange() {},
          onDidDelete() {},
          dispose() {},
        }),
        onDidChangeWorkspaceFolders: () => ({ dispose() {} }),
      },
      commands: {
        registerCommand: (id, handler) => {
          registeredCommands.push({ id, handler });
          return { dispose() {} };
        },
        executeCommand: async () => undefined,
      },
    };
  }
  return origLoad.apply(this, [request, parent, isMain]);
};

const ext = require(path.join(vscodePkgRoot, "dist", "extension.js"));
const nodePkg = require(path.join(repoRoot, "packages", "node", "src", "index.js"));

const tempDirs = [];
function makeTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `secure_my_env_vscode_${prefix}_`));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe("VS Code workspaceService & coreBridge", () => {
  it("getWorkspaceStatus detects missing and present .env, .env.enc, and .gitignore", () => {
    const dir = makeTempDir("status");

    const emptyStatus = ext.getWorkspaceStatus(dir);
    assert.deepEqual(emptyStatus, {
      hasEnv: false,
      envKeyCount: 0,
      hasEnvEnc: false,
      envEncBytes: 0,
      gitignoreProtected: false,
    });

    fs.writeFileSync(path.join(dir, ".env"), "PORT=3000\nAPI_KEY=secret\n", "utf8");
    const withEnv = ext.getWorkspaceStatus(dir);
    assert.equal(withEnv.hasEnv, true);
    assert.equal(withEnv.envKeyCount, 2);
    assert.equal(withEnv.hasEnvEnc, false);
    assert.equal(withEnv.gitignoreProtected, false);

    ext.pushFromFile(dir, "status-pass");
    const afterPush = ext.getWorkspaceStatus(dir);
    assert.equal(afterPush.hasEnv, true);
    assert.equal(afterPush.hasEnvEnc, true);
    assert.ok(afterPush.envEncBytes >= 53);
    assert.equal(afterPush.gitignoreProtected, true);
  });

  it("pushFromFile encrypts .env -> .env.enc and protects .gitignore", () => {
    const dir = makeTempDir("push_file");
    fs.writeFileSync(path.join(dir, ".env"), "# Header\nDB_URL=postgres://localhost/app\n", "utf8");

    const res = ext.pushFromFile(dir, "push-file-pass");
    assert.equal(res.keyCount, 1);
    assert.ok(res.bytesWritten >= 53);
    assert.equal(res.gitignoreChanged, true);
    assert.deepEqual(res.addedGitignoreRules, [".env", ".env.*", "!.env.enc", "!.env.example"]);

    const gi = fs.readFileSync(path.join(dir, ".gitignore"), "utf8");
    assert.match(gi, /^!\.env\.enc$/m);
  });

  it("pushFromPaste encrypts pasted text without an existing .env file", () => {
    const dir = makeTempDir("push_paste");
    assert.equal(fs.existsSync(path.join(dir, ".env")), false);

    const res = ext.pushFromPaste(dir, "PORT=8080\\nTOKEN=\"hello\\nworld\"", "paste-pw");
    assert.equal(res.keyCount, 2);
    assert.ok(fs.existsSync(path.join(dir, ".env.enc")));
    assert.equal(fs.existsSync(path.join(dir, ".env")), false);

    const preview = ext.previewPull(dir, "paste-pw");
    assert.equal(preview.decrypted, "PORT=8080\nTOKEN=\"hello\\nworld\"");
    assert.equal(preview.hasLocalEnv, false);
  });

  it("previewPull and applyPull handle diff counts, strategies, and wrong passphrase safely", () => {
    const dir = makeTempDir("pull_strategies");
    const incoming = "PORT=3000\nSAME=ok\nNEW_ONE=fresh\n";
    const localInitial = "# Keep comment\nPORT=9000\nSAME=ok\nLOCAL_ONLY=1\n";

    fs.writeFileSync(path.join(dir, ".env"), incoming, "utf8");
    ext.pushFromFile(dir, "secret-123");

    fs.writeFileSync(path.join(dir, ".env"), localInitial, "utf8");

    // Wrong passphrase must throw without modifying .env
    assert.throws(() => ext.previewPull(dir, "wrong-pw"), /decryption failed/i);
    assert.equal(fs.readFileSync(path.join(dir, ".env"), "utf8"), localInitial);

    const preview = ext.previewPull(dir, "secret-123");
    assert.equal(preview.hasLocalEnv, true);
    assert.equal(preview.keyCount, 3);
    assert.deepEqual(preview.diff?.added, ["NEW_ONE"]);
    assert.deepEqual(preview.diff?.unchanged, ["SAME"]);
    assert.equal(preview.diff?.conflicting.length, 1);
    assert.equal(preview.diff?.conflicting[0].key, "PORT");

    // Skip preserves local .env
    const skipRes = ext.applyPull(dir, preview.decrypted, "skip");
    assert.equal(skipRes.applied, false);
    assert.equal(fs.readFileSync(path.join(dir, ".env"), "utf8"), localInitial);

    // Merge keeps local values/comments and appends NEW_ONE
    const mergeRes = ext.applyPull(dir, preview.decrypted, "merge");
    assert.equal(mergeRes.applied, true);
    assert.equal(
      fs.readFileSync(path.join(dir, ".env"), "utf8"),
      "# Keep comment\nPORT=9000\nSAME=ok\nLOCAL_ONLY=1\nNEW_ONE=fresh\n"
    );

    // Overwrite replaces local .env completely
    const overwriteRes = ext.applyPull(dir, preview.decrypted, "overwrite");
    assert.equal(overwriteRes.applied, true);
    assert.equal(fs.readFileSync(path.join(dir, ".env"), "utf8"), incoming);
  });

  it("produces .env.enc bundles cross-compatible with packages/node", () => {
    const dir = makeTempDir("cross_compat");
    const sample = "# Shared\nHOST=0.0.0.0\nSECRET=\"বাংলা 🔐\"\n";
    fs.writeFileSync(path.join(dir, ".env"), sample, "utf8");

    ext.pushFromFile(dir, "shared-pass");
    const encBytes = fs.readFileSync(path.join(dir, ".env.enc"));
    const pulledByNode = nodePkg.pull(encBytes, "shared-pass");
    assert.equal(pulledByNode, sample);

    const pushedByNode = nodePkg.push(sample, "shared-pass-2");
    fs.writeFileSync(path.join(dir, ".env.enc"), pushedByNode);
    const previewByVsCode = ext.previewPull(dir, "shared-pass-2");
    assert.equal(previewByVsCode.decrypted, sample);
  });

  it("auto-detects .env.local and syncs only .env.enc + .gitignore via Git commit 'Pushed'", () => {
    const bareDir = makeTempDir("git_bare");
    const repoA = makeTempDir("git_a");
    const repoB = makeTempDir("git_b");

    execFileSync("git", ["init", "--bare"], { cwd: bareDir });
    execFileSync("git", ["clone", bareDir, repoA]);
    execFileSync("git", ["config", "user.name", "Test"], { cwd: repoA });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: repoA });
    fs.writeFileSync(path.join(repoA, "app.js"), "console.log(1);\n", "utf8");
    execFileSync("git", ["add", "app.js"], { cwd: repoA });
    execFileSync("git", ["commit", "-m", "init"], { cwd: repoA });
    execFileSync("git", ["push", "-u", "origin", "HEAD"], { cwd: repoA });

    execFileSync("git", ["clone", bareDir, repoB]);

    // Modify unrelated app.js in repoA; write .env.local (no .env)
    fs.writeFileSync(path.join(repoA, "app.js"), "console.log('dirty');\n", "utf8");
    fs.writeFileSync(path.join(repoA, ".env.local"), "NEXT_PUBLIC_APP=quicksend\n", "utf8");

    assert.equal(ext.detectEnvFileName(repoA), ".env.local");
    ext.pushFromFile(repoA, "memorable-pw");
    const pushSync = ext.syncPushToGit(repoA);
    assert.equal(pushSync.pushed, true);
    assert.equal(pushSync.committed, true);

    const lastMsg = execFileSync("git", ["log", "-1", "--pretty=%s"], { cwd: repoA, encoding: "utf8" }).trim();
    assert.equal(lastMsg, "Pushed");
    // Unrelated app.js must remain dirty & uncommitted
    const dirtyStatus = execFileSync("git", ["status", "--porcelain"], { cwd: repoA, encoding: "utf8" }).trim();
    assert.equal(dirtyStatus, "M app.js");

    // In repoB with dirty app.js, syncPullFromGit pulls remote .env.enc without touching app.js
    fs.writeFileSync(path.join(repoB, "app.js"), "console.log('repoB dirty');\n", "utf8");
    const pullSync = ext.syncPullFromGit(repoB);
    assert.equal(pullSync.fetchedFromGit, true);
    assert.equal(pullSync.updated, true);
    const preview = ext.previewPull(repoB, "memorable-pw");
    assert.equal(preview.decrypted, "NEXT_PUBLIC_APP=quicksend\n");
    assert.equal(fs.readFileSync(path.join(repoB, "app.js"), "utf8"), "console.log('repoB dirty');\n");

    // Deleting local .env.enc and pulling again restores .env.enc from GitHub
    fs.rmSync(path.join(repoB, ".env.enc"));
    const rePullSync = ext.syncPullFromGit(repoB);
    assert.equal(rePullSync.fetchedFromGit, true);
    assert.equal(rePullSync.updated, true);
    assert.ok(fs.existsSync(path.join(repoB, ".env.enc")));
  });
});

describe("Sidebar Webview HTML & Extension Activation", () => {
  it("renderSidebarHtml includes strict nonce CSP and escapes dynamic HTML", () => {
    const html = ext.renderSidebarHtml({
      nonce: 'abc123"onclick="alert(1)',
      status: {
        hasEnv: true,
        envKeyCount: 4,
        hasEnvEnc: false,
        envEncBytes: 0,
        gitignoreProtected: true,
      },
      passphraseTip: 'Tip <script>alert("xss")</script> & \'safe\'',
      feedback: {
        kind: "error",
        message: '<img src=x onerror="evil()"> & fail',
      },
      openPasteDrawer: true,
    });

    assert.match(
      html,
      /http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-abc123&quot;onclick=&quot;alert\(1\)'; script-src 'nonce-abc123&quot;onclick=&quot;alert\(1\)';"/
    );
    assert.ok(!html.includes('<script>alert("xss")</script>'));
    assert.ok(!html.includes('<img src=x onerror="evil()">'));
    assert.ok(html.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;safe&#39;"));
    assert.ok(html.includes("&lt;img src=x onerror=&quot;evil()&quot;&gt; &amp; fail"));
    assert.ok(html.includes("Found &bull; 4 keys"));
    assert.ok(html.includes('id="pullBtn" class="btn-secondary" type="button"'));
    assert.ok(html.includes("only .env.enc"));

    const noWorkspaceHtml = ext.renderSidebarHtml({
      nonce: "abc",
      status: null,
      passphraseTip: "tip",
    });
    assert.ok(noWorkspaceHtml.includes('id="pullBtn" class="btn-secondary" type="button" disabled'));
  });

  it("activate registers sidebar webview provider with retainContextWhenHidden: false and all 4 commands", () => {
    registeredCommands.length = 0;
    registeredWebviews.length = 0;

    ext.activate({ subscriptions: [] });

    assert.equal(registeredWebviews.length, 1);
    assert.equal(registeredWebviews[0].viewType, "secure-my-env.panel");
    assert.equal(registeredWebviews[0].options?.webviewOptions?.retainContextWhenHidden, false);

    const commandIds = registeredCommands.map((c) => c.id);
    assert.deepEqual(commandIds, [
      "secure-my-env.push",
      "secure-my-env.pushPaste",
      "secure-my-env.pull",
      "secure-my-env.quickMenu",
    ]);
  });
});
