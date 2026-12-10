#!/usr/bin/env node
"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const {
  applyGitignoreGuard,
  countKeys,
  diffEnv,
  mergeEnv,
  normalizePasted,
  pull,
  push,
  version,
} = require("../src/index.js");

const PASSWORD_TIP =
  "Password Insight: Use a password you always remember (or already trust in a password manager) — lost passwords cannot be recovered.";

function detectEnvFilePath(dir = ".") {
  for (const name of [".env", ".env.local"]) {
    const candidate = path.join(dir, name);
    if (fs.existsSync(candidate)) {
      return dir === "." ? name : candidate;
    }
  }
  return dir === "." ? ".env" : path.join(dir, ".env");
}

function runGit(cwd, args) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function runGitBuffer(cwd, args) {
  return execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
}

function syncPushToGit(targetFilePath) {
  const dir = path.dirname(path.resolve(targetFilePath));
  const encName = path.basename(targetFilePath);
  try {
    let insideWorkTree = false;
    try {
      insideWorkTree = runGit(dir, ["rev-parse", "--is-inside-work-tree"]) === "true";
    } catch {
      insideWorkTree = false;
    }
    if (!insideWorkTree) {
      return { pushed: false };
    }
    const remotes = runGit(dir, ["remote"]);
    if (!remotes) {
      return { pushed: false };
    }
    const targets = [encName];
    if (fs.existsSync(path.join(dir, ".gitignore"))) {
      targets.push(".gitignore");
    }
    runGit(dir, ["add", "--", ...targets]);
    const dirty = runGit(dir, ["status", "--porcelain", "--", ...targets]);
    let committed = false;
    if (dirty.length > 0) {
      runGit(dir, ["commit", "--only", "-m", "Pushed", "--", ...targets]);
      committed = true;
    }
    let hasUpstream = false;
    try {
      runGit(dir, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
      hasUpstream = true;
    } catch {
      hasUpstream = false;
    }
    if (hasUpstream) {
      runGit(dir, ["push"]);
    } else {
      const list = remotes.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const remote = list.includes("origin") ? "origin" : list[0];
      runGit(dir, ["push", "-u", remote, "HEAD"]);
    }
    return { pushed: true, committed };
  } catch (err) {
    const msg =
      err && err.stderr
        ? String(err.stderr).trim().split(/\r?\n/)[0]
        : err instanceof Error
          ? err.message
          : String(err);
    return { pushed: false, skippedReason: msg };
  }
}

function syncPullFromGit(targetFilePath) {
  const resolved = path.resolve(targetFilePath);
  const dir = path.dirname(resolved);
  const encName = path.basename(resolved);
  try {
    let insideWorkTree = false;
    try {
      insideWorkTree = runGit(dir, ["rev-parse", "--is-inside-work-tree"]) === "true";
    } catch {
      insideWorkTree = false;
    }
    if (!insideWorkTree) {
      return { fetchedFromGit: false, updated: false };
    }
    let remoteRef = "";
    try {
      remoteRef = runGit(dir, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
    } catch {
      try {
        const remotes = runGit(dir, ["remote"])
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (remotes.length > 0) {
          const remote = remotes.includes("origin") ? "origin" : remotes[0];
          const branch = runGit(dir, ["rev-parse", "--abbrev-ref", "HEAD"]);
          remoteRef = branch && branch !== "HEAD" ? `${remote}/${branch}` : `${remote}/HEAD`;
        }
      } catch {
        remoteRef = "";
      }
    }
    if (!remoteRef) {
      return { fetchedFromGit: false, updated: false };
    }
    runGit(dir, ["fetch", "--quiet"]);
    const remoteBytes = runGitBuffer(dir, ["show", `${remoteRef}:${encName}`]);
    if (fs.existsSync(resolved)) {
      const localBytes = fs.readFileSync(resolved);
      if (localBytes.equals(remoteBytes)) {
        return { fetchedFromGit: true, updated: false };
      }
      const headBytes = runGitBuffer(dir, ["show", `HEAD:${encName}`]);
      if (!localBytes.equals(headBytes)) {
        return { fetchedFromGit: true, updated: false };
      }
    }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(resolved, remoteBytes);
    return { fetchedFromGit: true, updated: true };
  } catch {
    return { fetchedFromGit: false, updated: false };
  }
}

function createStdinLineReader() {
  if (process.stdin.isTTY) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    return {
      question(prompt) {
        return new Promise((resolve) => {
          rl.question(prompt, (answer) => resolve(answer));
        });
      },
      async readAllRemainingLines() {
        const lines = [];
        for await (const line of rl) {
          if (line.trim() === "END") {
            break;
          }
          lines.push(line);
        }
        return lines;
      },
      close() {
        rl.close();
      },
    };
  }

  // When stdin is piped, buffer all chunks once so sequential prompts never lose lines.
  let cachedLines = null;
  let cursor = 0;

  async function ensureBuffered() {
    if (cachedLines !== null) {
      return;
    }
    const chunks = [];
    for await (const chunk of process.stdin) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    const text = Buffer.concat(chunks).toString("utf8").replace(/\r\n/g, "\n");
    cachedLines = text.length === 0 ? [] : text.split("\n");
    if (cachedLines.length > 0 && cachedLines[cachedLines.length - 1] === "") {
      cachedLines.pop();
    }
  }

  return {
    async question(prompt) {
      process.stdout.write(prompt);
      await ensureBuffered();
      if (cursor >= cachedLines.length) {
        return "";
      }
      return cachedLines[cursor++];
    },
    async readAllRemainingLines() {
      await ensureBuffered();
      const out = [];
      while (cursor < cachedLines.length) {
        const line = cachedLines[cursor++];
        if (line.trim() === "END") {
          break;
        }
        out.push(line);
      }
      return out;
    },
    close() {},
  };
}

function promptMaskedPassphrase(promptText, reader) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
    return reader.question(promptText);
  }

  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const prevRaw = Boolean(stdin.isRaw);
    const chars = [];

    process.stdout.write(promptText);
    stdin.setEncoding("utf8");
    stdin.setRawMode(true);
    stdin.resume();

    function cleanup() {
      stdin.removeListener("data", onData);
      stdin.setRawMode(prevRaw);
      stdin.pause();
    }

    function onData(chunk) {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          cleanup();
          process.stdout.write("\n");
          resolve(chars.join(""));
          return;
        }
        if (ch === "\u0003") {
          cleanup();
          process.stdout.write("\n");
          reject(new Error("aborted by user"));
          return;
        }
        if (ch === "\u0008" || ch === "\u007f") {
          if (chars.length > 0) {
            chars.pop();
            process.stdout.write("\b \b");
          }
          continue;
        }
        if (ch >= " ") {
          chars.push(ch);
          process.stdout.write("*");
        }
      }
    }

    stdin.on("data", onData);
  });
}

function normalizeSubcommand(raw) {
  if (raw === "push" || raw === "pack") return "push";
  if (raw === "pull" || raw === "unpack") return "pull";
  return null;
}

function printHelp(subcommand = null) {
  const normalized = normalizeSubcommand(subcommand);
  if (normalized === "push") {
    console.log(
      [
        "Encrypt local .env / .env.local (or pasted secrets) into .env.enc & push to Git",
        "",
        "Usage: secure-my-env push [PASTE] [OPTIONS]",
        "",
        "Arguments:",
        "  [PASTE]                Optional inline .env content to encrypt directly",
        "",
        "Options:",
        "  -i, --input <PATH>     Plaintext env file (default: .env or .env.local)",
        "  -o, --output <PATH>    Encrypted .env.enc output file (default: .env.enc)",
        "      --password <PASS>  Supply encryption password directly",
        "      --password-env <VAR> Read password from environment variable",
        "      --no-gitignore     Skip checking or updating .gitignore",
        "      --no-git           Skip committing/pushing .env.enc to Git remote",
        "  -h, --help             Print help",
      ].join("\n")
    );
    return;
  }

  if (normalized === "pull") {
    console.log(
      [
        "Fetch & decrypt .env.enc and create or merge with local .env / .env.local",
        "",
        "Usage: secure-my-env pull [OPTIONS]",
        "",
        "Options:",
        "  -i, --input <PATH>          Encrypted .env.enc input file (default: .env.enc)",
        "  -o, --output <PATH>         Target env output file (default: .env or .env.local)",
        "  -s, --strategy <STRATEGY>   Conflict strategy: merge | overwrite | skip",
        "      --password <PASS>       Supply decryption password directly",
        "      --password-env <VAR>    Read password from environment variable",
        "      --no-gitignore          Skip checking or updating .gitignore",
        "      --no-git                Skip fetching remote .env.enc from Git",
        "  -h, --help                  Print help",
      ].join("\n")
    );
    return;
  }

  console.log(
    [
      `secure-my-env ${version()} — Zero-friction encrypted .env push/pull and smart merger`,
      "",
      "Usage: secure-my-env <COMMAND>",
      "",
      "Commands:",
      "  push   Encrypt local .env / .env.local (or pasted secrets) & push to Git",
      "  pull   Fetch & decrypt .env.enc and create or merge with local .env / .env.local",
      "",
      "Options:",
      "  -h, --help     Print help",
      "  -V, --version  Print version",
    ].join("\n")
  );
}

function parseCliArgs(argv) {
  if (argv.length === 0 || argv.includes("-h") || argv.includes("--help")) {
    return { action: "help", subcommand: normalizeSubcommand(argv[0]) };
  }

  if (argv.includes("-V") || argv.includes("--version")) {
    return { action: "version" };
  }

  const command = normalizeSubcommand(argv[0]);
  if (!command) {
    throw new Error(`unknown command '${argv[0]}'. Run \`secure-my-env --help\` for usage.`);
  }

  const opts = {
    command,
    paste: undefined,
    input: command === "push" ? detectEnvFilePath(".") : ".env.enc",
    output: command === "push" ? ".env.enc" : detectEnvFilePath("."),
    strategy: undefined,
    password: undefined,
    passwordEnv: undefined,
    noGitignore: false,
    noGit: false,
  };

  const positionals = [];
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    const nextValue = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`option '${arg}' requires a value`);
      }
      i += 1;
      return argv[i];
    };

    if (arg === "-i" || arg === "--input") {
      opts.input = nextValue();
    } else if (arg === "-o" || arg === "--output") {
      opts.output = nextValue();
    } else if (arg === "--password") {
      opts.password = nextValue();
    } else if (arg === "--password-env") {
      opts.passwordEnv = nextValue();
    } else if (arg === "--no-gitignore") {
      opts.noGitignore = true;
    } else if (arg === "--no-git") {
      opts.noGit = true;
    } else if (command === "pull" && (arg === "-s" || arg === "--strategy")) {
      const value = nextValue().trim().toLowerCase();
      if (value !== "merge" && value !== "overwrite" && value !== "skip") {
        throw new Error(`invalid strategy '${value}': expected merge, overwrite, or skip`);
      }
      opts.strategy = value;
    } else if (arg.startsWith("-")) {
      throw new Error(`unexpected option '${arg}'`);
    } else {
      positionals.push(arg);
    }
  }

  if (opts.password !== undefined && opts.passwordEnv !== undefined) {
    throw new Error("--password cannot be used together with --password-env");
  }

  if (command === "push") {
    if (positionals.length > 1) {
      throw new Error(`unexpected extra argument '${positionals[1]}'`);
    }
    opts.paste = positionals[0];
  } else if (positionals.length > 0) {
    throw new Error(`unexpected argument '${positionals[0]}'`);
  }

  return { action: "run", opts };
}

async function resolvePassphrase(opts, confirm, reader) {
  if (opts.password !== undefined) {
    if (opts.password.length === 0) {
      throw new Error("password must not be empty");
    }
    return opts.password;
  }

  if (opts.passwordEnv !== undefined) {
    const value = process.env[opts.passwordEnv];
    if (value === undefined) {
      throw new Error(`environment variable '${opts.passwordEnv}' is not set`);
    }
    if (value.length === 0) {
      throw new Error(`environment variable '${opts.passwordEnv}' is empty`);
    }
    return value;
  }

  if (confirm) {
    console.log(PASSWORD_TIP);
    const first = await promptMaskedPassphrase("Password: ", reader);
    if (!first) {
      throw new Error("password must not be empty");
    }
    const second = await promptMaskedPassphrase("Confirm password: ", reader);
    if (first !== second) {
      throw new Error("passwords do not match");
    }
    return first;
  }

  const pass = await promptMaskedPassphrase("Password: ", reader);
  if (!pass) {
    throw new Error("password must not be empty");
  }
  return pass;
}

async function resolvePushInput(opts, reader) {
  if (opts.paste !== undefined) {
    const normalized = normalizePasted(opts.paste);
    if (!normalized) {
      throw new Error("pasted .env content is empty");
    }
    return normalized;
  }

  if (fs.existsSync(opts.input)) {
    return fs.readFileSync(opts.input, "utf8");
  }

  const answer = await reader.question(
    `No '${opts.input}' found. Paste .env content interactively now? [Y/n]: `
  );
  const trimmed = answer.trim().toLowerCase();
  if (trimmed === "n" || trimmed === "no") {
    throw new Error(`aborted: '${opts.input}' does not exist and no pasted input was provided`);
  }

  console.log("Paste your .env content below. Type END on its own line (or EOF) when finished:");
  const lines = await reader.readAllRemainingLines();
  const normalized = normalizePasted(lines.join("\n"));
  if (!normalized) {
    throw new Error("no .env content was pasted");
  }
  return normalized;
}

async function promptMergeStrategy(reader) {
  console.log("Choose how to handle existing local .env:");
  console.log("  1) Merge (Add New Keys Only — keep local values)");
  console.log("  2) Overwrite (Replace local .env completely)");
  console.log("  3) Skip (Leave local .env unchanged)");
  const answer = await reader.question("Select [1-3] (default 1): ");
  const choice = answer.trim();
  if (choice === "" || choice === "1" || choice.toLowerCase() === "merge") {
    return "merge";
  }
  if (choice === "2" || choice.toLowerCase() === "overwrite") {
    return "overwrite";
  }
  if (choice === "3" || choice.toLowerCase() === "skip") {
    return "skip";
  }
  throw new Error(`invalid selection '${choice}'`);
}

function formatGitignoreStatus(targetPath, disabled) {
  if (disabled) {
    return "skipped (--no-gitignore)";
  }
  const guard = applyGitignoreGuard(targetPath);
  const displayPath = path.relative(process.cwd(), guard.path) || ".gitignore";
  if (guard.changed) {
    return `updated ${displayPath} (added: ${guard.added_rules.join(", ")})`;
  }
  return `${displayPath} already protected`;
}

async function runPush(opts, reader) {
  const content = await resolvePushInput(opts, reader);
  const keyCount = countKeys(content);
  const passphrase = await resolvePassphrase(opts, true, reader);
  const encrypted = push(content, passphrase);

  fs.mkdirSync(path.dirname(path.resolve(opts.output)), { recursive: true });
  fs.writeFileSync(opts.output, encrypted);

  const giStatus = formatGitignoreStatus(opts.output, opts.noGitignore);
  const gitRes = opts.noGit ? { pushed: false } : syncPushToGit(opts.output);
  if (gitRes.pushed) {
    const commitSuffix = gitRes.committed ? ', commit "Pushed"' : "";
    console.log(
      `Encrypted ${keyCount} key(s) -> ${opts.output}, then pushed to GitHub (.gitignore: ${giStatus}${commitSuffix})`
    );
  } else {
    const gitNote = gitRes.skippedReason ? `, git: skipped (${gitRes.skippedReason})` : "";
    console.log(`Encrypted ${keyCount} key(s) -> ${opts.output} (.gitignore: ${giStatus}${gitNote})`);
  }
}

async function runPull(opts, reader) {
  const gitPull = opts.noGit
    ? { fetchedFromGit: false, updated: false }
    : syncPullFromGit(opts.input);
  if (!fs.existsSync(opts.input)) {
    throw new Error(
      `encrypted file '${opts.input}' not found locally or on GitHub (run \`secure-my-env push\` first)`
    );
  }

  const encrypted = fs.readFileSync(opts.input);
  const passphrase = await resolvePassphrase(opts, false, reader);
  const incoming = pull(encrypted, passphrase);

  let summaryAction;
  if (fs.existsSync(opts.output)) {
    const local = fs.readFileSync(opts.output, "utf8");
    const diff = diffEnv(local, incoming);
    console.log(
      `Existing ${opts.output} detected: +${diff.added.length} new, ~${diff.conflicting.length} conflicting, =${diff.unchanged.length} unchanged`
    );

    const strategy = opts.strategy ?? (await promptMergeStrategy(reader));
    const merged = mergeEnv(local, incoming, strategy);
    if (merged.applied) {
      fs.mkdirSync(path.dirname(path.resolve(opts.output)), { recursive: true });
      fs.writeFileSync(opts.output, merged.content, "utf8");
    }

    if (strategy === "merge") {
      summaryAction = merged.applied
        ? `merged (+${merged.diff.added.length} new key(s))`
        : "up to date (no new keys to add)";
    } else if (strategy === "overwrite") {
      summaryAction = "overwritten";
    } else {
      summaryAction = "skipped (local .env unchanged)";
    }
  } else {
    const keyCount = countKeys(incoming);
    fs.mkdirSync(path.dirname(path.resolve(opts.output)), { recursive: true });
    fs.writeFileSync(opts.output, incoming, "utf8");
    summaryAction = `created (${keyCount} key(s))`;
  }

  const giStatus = formatGitignoreStatus(opts.output, opts.noGitignore);
  if (gitPull.fetchedFromGit) {
    console.log("Pulled only .env.enc from GitHub (other repository code untouched).");
  }
  console.log(
    `Pulled ${opts.input} -> ${opts.output} [${summaryAction}] (.gitignore: ${giStatus})`
  );
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.action === "help") {
    printHelp(parsed.subcommand);
    return;
  }
  if (parsed.action === "version") {
    console.log(`secure-my-env ${version()}`);
    return;
  }

  const reader = createStdinLineReader();
  try {
    if (parsed.opts.command === "push") {
      await runPush(parsed.opts, reader);
    } else {
      await runPull(parsed.opts, reader);
    }
  } finally {
    reader.close();
  }
}

main().catch((err) => {
  console.error(`error: ${err && err.message ? err.message : String(err)}`);
  process.exit(1);
});
