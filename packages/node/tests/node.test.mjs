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
  it("packs and unpacks multiline unicode .env round-trip", () => {
    const sample = "# Team config\nPORT=3000\nGREETING=\"হ্যালো secure-my-env\"\n";
    const packed = secureMyEnv.pack(sample, "api-passphrase");
    assert.ok(packed instanceof Uint8Array);
    assert.ok(packed.length >= 53);

    const unpacked = secureMyEnv.unpack(packed, "api-passphrase");
    assert.equal(unpacked, sample);
    assert.throws(() => secureMyEnv.unpack(packed, "wrong-pass"), /decryption failed/i);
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

  it("supports packFile and unpackFile helpers", () => {
    const dir = makeTempDir("file_api");
    const envPath = path.join(dir, ".env");
    const encPath = path.join(dir, ".env.enc");
    fs.writeFileSync(envPath, "A=1\nB=2\n", "utf8");

    const packRes = secureMyEnv.packFile({
      inputPath: envPath,
      outputPath: encPath,
      passphrase: "file-api-pw",
    });
    assert.equal(packRes.keyCount, 2);
    assert.ok(fs.existsSync(encPath));
    assert.equal(packRes.gitignore.changed, true);

    fs.rmSync(envPath);
    const unpackRes = secureMyEnv.unpackFile({
      inputPath: encPath,
      outputPath: envPath,
      passphrase: "file-api-pw",
    });
    assert.equal(unpackRes.action, "created");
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
    assert.match(help.stdout, /pack/);
    assert.match(help.stdout, /unpack/);
  });

  it("auto-reads .env, packs .env.enc, updates .gitignore, and unpacks cleanly", () => {
    const srcDir = makeTempDir("cli_src");
    const dstDir = makeTempDir("cli_dst");
    const content = "# App env\nPORT=8080\nSECRET=\"quoted # hash\"\n";
    fs.writeFileSync(path.join(srcDir, ".env"), content, "utf8");

    const packRes = runNodeCli(srcDir, ["pack", "--password", "cli-pw"]);
    assert.equal(packRes.status, 0, packRes.stderr);
    assert.ok(fs.existsSync(path.join(srcDir, ".env.enc")));

    const gi = fs.readFileSync(path.join(srcDir, ".gitignore"), "utf8");
    assert.match(gi, /^\.env$/m);
    assert.match(gi, /^!\.env\.enc$/m);

    fs.copyFileSync(path.join(srcDir, ".env.enc"), path.join(dstDir, ".env.enc"));
    const unpackRes = runNodeCli(dstDir, ["unpack", "--password", "cli-pw"]);
    assert.equal(unpackRes.status, 0, unpackRes.stderr);
    assert.equal(fs.readFileSync(path.join(dstDir, ".env"), "utf8"), content);
    assert.ok(fs.existsSync(path.join(dstDir, ".gitignore")));
  });

  it("packs inline paste without local .env and supports piped interactive paste", () => {
    const dir = makeTempDir("cli_paste");
    const inlinePack = runNodeCli(dir, ["pack", "A=1\\nB=2", "--password", "paste-pw"]);
    assert.equal(inlinePack.status, 0, inlinePack.stderr);
    assert.ok(fs.existsSync(path.join(dir, ".env.enc")));
    assert.ok(!fs.existsSync(path.join(dir, ".env")));

    const unpacked = runNodeCli(dir, ["unpack", "--password", "paste-pw"]);
    assert.equal(unpacked.status, 0, unpacked.stderr);
    assert.equal(fs.readFileSync(path.join(dir, ".env"), "utf8"), "A=1\nB=2");

    // Interactive piped fallback when .env is absent
    const interactiveDir = makeTempDir("cli_interactive");
    const interactivePack = runNodeCli(interactiveDir, ["pack"], {
      input: "y\nHOST=localhost\nPORT=5173\nEND\npiped-pw\npiped-pw\n",
    });
    assert.equal(interactivePack.status, 0, interactivePack.stderr);
    assert.match(interactivePack.stdout, /Tip: Use a strong passphrase/);

    const verifyUnpack = runNodeCli(interactiveDir, ["unpack", "--password", "piped-pw"]);
    assert.equal(verifyUnpack.status, 0, verifyUnpack.stderr);
    assert.equal(
      fs.readFileSync(path.join(interactiveDir, ".env"), "utf8"),
      "HOST=localhost\nPORT=5173"
    );
  });

  it("handles merge, overwrite, skip, --password-env, and wrong passphrase safely", () => {
    const dir = makeTempDir("cli_strategies");
    const incoming = "PORT=3000\nSAME=ok\nADDED=from_pack\n";
    const localInitial = "# Keep local comment\nPORT=9000\nSAME=ok\nLOCAL_VAR=yes\n";
    fs.writeFileSync(path.join(dir, ".env"), incoming, "utf8");

    const packRes = runNodeCli(dir, ["pack", "--password-env", "NODE_SECURE_MY_ENV_PW"], {
      env: { NODE_SECURE_MY_ENV_PW: "env-secret-pw" },
    });
    assert.equal(packRes.status, 0, packRes.stderr);

    fs.writeFileSync(path.join(dir, ".env"), localInitial, "utf8");

    // Wrong passphrase must fail non-zero and leave local .env untouched
    const badRes = runNodeCli(dir, [
      "unpack",
      "--strategy",
      "overwrite",
      "--password",
      "wrong-pw",
    ]);
    assert.notEqual(badRes.status, 0);
    assert.equal(fs.readFileSync(path.join(dir, ".env"), "utf8"), localInitial);

    // Skip keeps local .env byte-for-byte
    const skipRes = runNodeCli(dir, [
      "unpack",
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
      "unpack",
      "--strategy",
      "merge",
      "--password",
      "env-secret-pw",
    ]);
    assert.equal(mergeRes.status, 0, mergeRes.stderr);
    assert.equal(
      fs.readFileSync(path.join(dir, ".env"), "utf8"),
      "# Keep local comment\nPORT=9000\nSAME=ok\nLOCAL_VAR=yes\nADDED=from_pack\n"
    );

    // Overwrite replaces local .env completely
    const overwriteRes = runNodeCli(dir, [
      "unpack",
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

    // Direction 1: Pack with Rust CLI -> Unpack with Node WASM CLI
    const rustToNodeDir = makeTempDir("rust_to_node");
    const rustPackSrc = path.join(rustToNodeDir, "rust_src");
    const nodeUnpackDst = path.join(rustToNodeDir, "node_dst");
    fs.mkdirSync(rustPackSrc, { recursive: true });
    fs.mkdirSync(nodeUnpackDst, { recursive: true });
    fs.writeFileSync(path.join(rustPackSrc, ".env"), envPayload, "utf8");

    const rustPack = spawnSync(rustBin, ["pack", "--password", passphrase], {
      cwd: rustPackSrc,
      encoding: "utf8",
    });
    assert.equal(rustPack.status, 0, rustPack.stderr);

    fs.copyFileSync(
      path.join(rustPackSrc, ".env.enc"),
      path.join(nodeUnpackDst, ".env.enc")
    );
    const nodeUnpack = runNodeCli(nodeUnpackDst, ["unpack", "--password", passphrase]);
    assert.equal(nodeUnpack.status, 0, nodeUnpack.stderr);
    assert.deepEqual(
      fs.readFileSync(path.join(nodeUnpackDst, ".env")),
      Buffer.from(envPayload, "utf8")
    );

    // Direction 2: Pack with Node WASM CLI -> Unpack with Rust CLI
    const nodeToRustDir = makeTempDir("node_to_rust");
    const nodePackSrc = path.join(nodeToRustDir, "node_src");
    const rustUnpackDst = path.join(nodeToRustDir, "rust_dst");
    fs.mkdirSync(nodePackSrc, { recursive: true });
    fs.mkdirSync(rustUnpackDst, { recursive: true });
    fs.writeFileSync(path.join(nodePackSrc, ".env"), envPayload, "utf8");

    const nodePack = runNodeCli(nodePackSrc, ["pack", "--password", passphrase]);
    assert.equal(nodePack.status, 0, nodePack.stderr);

    fs.copyFileSync(
      path.join(nodePackSrc, ".env.enc"),
      path.join(rustUnpackDst, ".env.enc")
    );
    const rustUnpack = spawnSync(rustBin, ["unpack", "--password", passphrase], {
      cwd: rustUnpackDst,
      encoding: "utf8",
    });
    assert.equal(rustUnpack.status, 0, rustUnpack.stderr);
    assert.deepEqual(
      fs.readFileSync(path.join(rustUnpackDst, ".env")),
      Buffer.from(envPayload, "utf8")
    );
  });
});
