import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const secureMyEnv = require("../src/index.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(pkgRoot, "..", "..");
const binPath = path.join(pkgRoot, "bin", "secure-my-env.js");

const tempDirs = [];

function makeTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `secure_my_env_node_${prefix}_`));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function runNodeCli(cwd, args, options = {}) {
  return spawnSync(process.execPath, [binPath, ...args], {
    cwd,
    encoding: "utf8",
    input: options.input,
    env: { ...process.env, ...(options.env ?? {}) },
  });
}

function resolveRustBinary() {
  const exeName = process.platform === "win32" ? "secure-my-env.exe" : "secure-my-env";
  const debugBin = path.join(repoRoot, "target", "debug", exeName);
  if (!fs.existsSync(debugBin)) {
    execFileSync("cargo", ["build", "-p", "secure-my-env-cli"], {
      cwd: repoRoot,
      stdio: "inherit",
    });
  }
  assert.ok(fs.existsSync(debugBin), `Expected compiled Rust binary at ${debugBin}`);
  return debugBin;
}

describe("Programmatic Node API", () => {
  it("pushes and pulls multiline unicode .env round-trip", () => {
    const sample = "# Team config\nPORT=3000\nGREETING=\"হ্যালো secure-my-env\"\n";
    const encrypted = secureMyEnv.push(sample, "api-passphrase");
    assert.ok(encrypted instanceof Uint8Array);
    assert.ok(encrypted.length >= 53);

    const decrypted = secureMyEnv.pull(encrypted, "api-passphrase");
    assert.equal(decrypted, sample);
    assert.throws(() => secureMyEnv.pull(encrypted, "wrong-pass"), /decryption failed/i);
  });

  it("computes diffEnv, applies mergeEnv strategies, and ensures gitignore rules", () => {
    const local = "# keep comment\nPORT=9000\nSAME=1\n";
    const incoming = "PORT=3000\nSAME=1\nNEW_KEY=hello\n";

    const diff = secureMyEnv.diffEnv(local, incoming);
    assert.deepEqual(diff.added, ["NEW_KEY"]);
    assert.deepEqual(diff.unchanged, ["SAME"]);
    assert.equal(diff.conflicting.length, 1);
    assert.equal(diff.conflicting[0].key, "PORT");

    const merged = secureMyEnv.mergeEnv(local, incoming, "merge");
    assert.equal(merged.applied, true);
    assert.equal(merged.content, "# keep comment\nPORT=9000\nSAME=1\nNEW_KEY=hello\n");

    const overwritten = secureMyEnv.mergeEnv(local, incoming, "overwrite");
    assert.equal(overwritten.applied, true);
    assert.equal(overwritten.content, incoming);

    const skipped = secureMyEnv.mergeEnv(local, incoming, "skip");
    assert.equal(skipped.applied, false);
    assert.equal(skipped.content, local);

    const giCreated = secureMyEnv.ensureGitignore("target/\n");
    assert.equal(giCreated.changed, true);
    assert.deepEqual(giCreated.added_rules, [".env", ".env.*", "!.env.enc", "!.env.example"]);

    const giRepeat = secureMyEnv.ensureGitignore(giCreated.content);
    assert.equal(giRepeat.changed, false);
    assert.deepEqual(giRepeat.added_rules, []);
  });

  it("supports pushFile and pullFile helpers (plus packFile/unpackFile aliases)", () => {
    const dir = makeTempDir("file_api");
    const envPath = path.join(dir, ".env");
    const encPath = path.join(dir, ".env.enc");
    fs.writeFileSync(envPath, "A=1\nB=2\n", "utf8");

    const pushRes = secureMyEnv.pushFile({
      inputPath: envPath,
      outputPath: encPath,
      passphrase: "file-api-pw",
    });
    assert.equal(pushRes.keyCount, 2);
    assert.ok(fs.existsSync(encPath));
    assert.equal(pushRes.gitignore.changed, true);

    fs.rmSync(envPath);
    const pullRes = secureMyEnv.pullFile({
      inputPath: encPath,
      outputPath: envPath,
      passphrase: "file-api-pw",
    });
    assert.equal(pullRes.action, "created");
    assert.equal(fs.readFileSync(envPath, "utf8"), "A=1\nB=2\n");
  });
});

describe("Node CLI bin/secure-my-env.js", () => {
  it("supports --version and --help", () => {
    const ver = runNodeCli(pkgRoot, ["--version"]);
    assert.equal(ver.status, 0);
    assert.match(ver.stdout.trim(), /^secure-my-env \d+\.\d+\.\d+$/);

    const help = runNodeCli(pkgRoot, ["--help"]);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /push/);
    assert.match(help.stdout, /pull/);
  });

  it("auto-reads .env, pushes .env.enc, updates .gitignore, and pulls cleanly", () => {
    const srcDir = makeTempDir("cli_src");
    const dstDir = makeTempDir("cli_dst");
    const content = "# App env\nPORT=8080\nSECRET=\"quoted # hash\"\n";
    fs.writeFileSync(path.join(srcDir, ".env"), content, "utf8");

    const pushRes = runNodeCli(srcDir, ["push", "--password", "cli-pw"]);
    assert.equal(pushRes.status, 0, pushRes.stderr);
    assert.ok(fs.existsSync(path.join(srcDir, ".env.enc")));

    const gi = fs.readFileSync(path.join(srcDir, ".gitignore"), "utf8");
    assert.match(gi, /^\.env$/m);
    assert.match(gi, /^!\.env\.enc$/m);

    fs.copyFileSync(path.join(srcDir, ".env.enc"), path.join(dstDir, ".env.enc"));
    const pullRes = runNodeCli(dstDir, ["pull", "--password", "cli-pw"]);
    assert.equal(pullRes.status, 0, pullRes.stderr);
    assert.equal(fs.readFileSync(path.join(dstDir, ".env"), "utf8"), content);
    assert.ok(fs.existsSync(path.join(dstDir, ".gitignore")));
  });

  it("auto-reads .env.local when .env is absent", () => {
    const dir = makeTempDir("cli_env_local");
    fs.writeFileSync(path.join(dir, ".env.local"), "UPSTASH_REDIS=1\n", "utf8");

    const pushRes = runNodeCli(dir, ["push", "--no-git", "--password", "local-pw"]);
    assert.equal(pushRes.status, 0, pushRes.stderr);
    assert.ok(fs.existsSync(path.join(dir, ".env.enc")));

    const pullRes = runNodeCli(dir, [
      "pull",
      "--no-git",
      "--strategy",
      "overwrite",
      "--password",
      "local-pw",
    ]);
    assert.equal(pullRes.status, 0, pullRes.stderr);
    assert.equal(fs.readFileSync(path.join(dir, ".env.local"), "utf8"), "UPSTASH_REDIS=1\n");
  });

  it("pushes inline paste without local .env and supports piped interactive paste", () => {
    const dir = makeTempDir("cli_paste");
    const inlinePush = runNodeCli(dir, ["push", "A=1\\nB=2", "--password", "paste-pw"]);
    assert.equal(inlinePush.status, 0, inlinePush.stderr);
    assert.ok(fs.existsSync(path.join(dir, ".env.enc")));
    assert.ok(!fs.existsSync(path.join(dir, ".env")));

    const pulled = runNodeCli(dir, ["pull", "--password", "paste-pw"]);
    assert.equal(pulled.status, 0, pulled.stderr);
    assert.equal(fs.readFileSync(path.join(dir, ".env"), "utf8"), "A=1\nB=2");

    // Interactive piped fallback when .env is absent
    const interactiveDir = makeTempDir("cli_interactive");
    const interactivePush = runNodeCli(interactiveDir, ["push"], {
      input: "y\nHOST=localhost\nPORT=5173\nEND\npiped-pw\npiped-pw\n",
    });
    assert.equal(interactivePush.status, 0, interactivePush.stderr);
    assert.match(interactivePush.stdout, /Password Insight:/);

    const verifyPull = runNodeCli(interactiveDir, ["pull", "--password", "piped-pw"]);
    assert.equal(verifyPull.status, 0, verifyPull.stderr);
    assert.equal(
      fs.readFileSync(path.join(interactiveDir, ".env"), "utf8"),
      "HOST=localhost\nPORT=5173"
    );
  });

  it("handles merge, overwrite, skip, --password-env, and wrong passphrase safely", () => {
    const dir = makeTempDir("cli_strategies");
    const incoming = "PORT=3000\nSAME=ok\nADDED=from_push\n";
    const localInitial = "# Keep local comment\nPORT=9000\nSAME=ok\nLOCAL_VAR=yes\n";
    fs.writeFileSync(path.join(dir, ".env"), incoming, "utf8");

    const pushRes = runNodeCli(dir, ["push", "--password-env", "NODE_SECURE_MY_ENV_PW"], {
      env: { NODE_SECURE_MY_ENV_PW: "env-secret-pw" },
    });
    assert.equal(pushRes.status, 0, pushRes.stderr);

    fs.writeFileSync(path.join(dir, ".env"), localInitial, "utf8");

    // Wrong passphrase must fail non-zero and leave local .env untouched
    const badRes = runNodeCli(dir, [
      "pull",
      "--strategy",
      "overwrite",
      "--password",
      "wrong-pw",
    ]);
    assert.notEqual(badRes.status, 0);
    assert.equal(fs.readFileSync(path.join(dir, ".env"), "utf8"), localInitial);

    // Skip keeps local .env byte-for-byte
    const skipRes = runNodeCli(dir, [
      "pull",
      "--strategy",
      "skip",
      "--password-env",
      "NODE_SECURE_MY_ENV_PW",
    ], {
      env: { NODE_SECURE_MY_ENV_PW: "env-secret-pw" },
    });
    assert.equal(skipRes.status, 0, skipRes.stderr);
    assert.equal(fs.readFileSync(path.join(dir, ".env"), "utf8"), localInitial);

    // Merge preserves comments/local values and adds ADDED
    const mergeRes = runNodeCli(dir, [
      "pull",
      "--strategy",
      "merge",
      "--password",
      "env-secret-pw",
    ]);
    assert.equal(mergeRes.status, 0, mergeRes.stderr);
    assert.equal(
      fs.readFileSync(path.join(dir, ".env"), "utf8"),
      "# Keep local comment\nPORT=9000\nSAME=ok\nLOCAL_VAR=yes\nADDED=from_push\n"
    );

    // Overwrite replaces local .env completely
    const overwriteRes = runNodeCli(dir, [
      "pull",
      "--strategy",
      "overwrite",
      "--password",
      "env-secret-pw",
    ]);
    assert.equal(overwriteRes.status, 0, overwriteRes.stderr);
    assert.equal(fs.readFileSync(path.join(dir, ".env"), "utf8"), incoming);
  });
});

describe("Cross-Compatibility (Rust CLI <-> Node WASM)", () => {
  it("achieves byte-for-byte round-trip parity in both directions", () => {
    const rustBin = resolveRustBinary();
    const passphrase = "cross-platform-secret-🔐";
    const envPayload = "# Cross-compat test\nPORT=4000\nSECRET=\"multi\\nline # value\"\nUNICODE=বাংলা\n";

    // Direction 1: Push with Rust CLI -> Pull with Node WASM CLI
    const rustToNodeDir = makeTempDir("rust_to_node");
    const rustPushSrc = path.join(rustToNodeDir, "rust_src");
    const nodePullDst = path.join(rustToNodeDir, "node_dst");
    fs.mkdirSync(rustPushSrc, { recursive: true });
    fs.mkdirSync(nodePullDst, { recursive: true });
    fs.writeFileSync(path.join(rustPushSrc, ".env"), envPayload, "utf8");

    const rustPush = spawnSync(rustBin, ["push", "--password", passphrase], {
      cwd: rustPushSrc,
      encoding: "utf8",
    });
    assert.equal(rustPush.status, 0, rustPush.stderr);

    fs.copyFileSync(
      path.join(rustPushSrc, ".env.enc"),
      path.join(nodePullDst, ".env.enc")
    );
    const nodePull = runNodeCli(nodePullDst, ["pull", "--password", passphrase]);
    assert.equal(nodePull.status, 0, nodePull.stderr);
    assert.deepEqual(
      fs.readFileSync(path.join(nodePullDst, ".env")),
      Buffer.from(envPayload, "utf8")
    );

    // Direction 2: Push with Node WASM CLI -> Pull with Rust CLI
    const nodeToRustDir = makeTempDir("node_to_rust");
    const nodePushSrc = path.join(nodeToRustDir, "node_src");
    const rustPullDst = path.join(nodeToRustDir, "rust_dst");
    fs.mkdirSync(nodePushSrc, { recursive: true });
    fs.mkdirSync(rustPullDst, { recursive: true });
    fs.writeFileSync(path.join(nodePushSrc, ".env"), envPayload, "utf8");

    const nodePush = runNodeCli(nodePushSrc, ["pack", "--password", passphrase]);
    assert.equal(nodePush.status, 0, nodePush.stderr);

    fs.copyFileSync(
      path.join(nodePushSrc, ".env.enc"),
      path.join(rustPullDst, ".env.enc")
    );
    const rustPull = spawnSync(rustBin, ["unpack", "--password", passphrase], {
      cwd: rustPullDst,
      encoding: "utf8",
    });
    assert.equal(rustPull.status, 0, rustPull.stderr);
    assert.deepEqual(
      fs.readFileSync(path.join(rustPullDst, ".env")),
      Buffer.from(envPayload, "utf8")
    );
  });
});
