#!/usr/bin/env node
// The text of Oxagen's status line in Claude Code, such as
// "oxagen acme/payments · 3 waiting": the active workspace and how many things
// wait on the person there.
//
// The plugin's mod (hooks/register.mjs) runs this script every 15 seconds and
// shows the first line it prints after the person's own status line. The
// script answers from a cache file at once and never waits on the network.
// When the cache is older than 60 seconds, it starts one refresh in a
// background process. The refresh runs `oxagen workspace current --json` and
// `oxagen attention --json`, each with a 5-second limit, and a lock file keeps
// two refreshes from running at the same time.
//
// It prints nothing when the person turned the line off, the oxagen CLI is
// missing, no workspace is picked, the person is signed out, or this machine
// is not enrolled in the workspace. The cache and the output hold only the
// workspace name and a count, never a token, key or other secret.
//
// Usage:
//   node statusline.mjs             print the cached line; refresh it in the background when old
//   node statusline.mjs --refresh   refresh the cache now (the background process runs this)
//   node statusline.mjs --check     refresh now, then print the state as JSON
//   node statusline.mjs --on        show the line
//   node statusline.mjs --off       hide the line
//
// --data-dir <path> names the folder that keeps the on or off choice. It
// defaults to CLAUDE_PLUGIN_DATA, the plugin's data folder in Claude Code.
//
// Keep it to Node built-ins, the same on macOS, Linux and Windows. The oxagen
// CLI needs Node.js 22.15 or later, so node is on every machine that has it.

import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Refresh a cache older than this. */
const MAX_AGE_MS = 60_000;
/** How long each oxagen command may run. */
const CLI_TIMEOUT_MS = 5_000;
/** A lock older than this belongs to a refresh that died, so the next one takes it. */
const STALE_LOCK_MS = 30_000;
/** After a timeout, keep showing the last good line for this long. */
const KEEP_AFTER_TIMEOUT_MS = 10 * 60_000;
/** How long --check waits for a background refresh that holds the lock. */
const CHECK_WAIT_MS = 15_000;

const SCRIPT = fileURLToPath(import.meta.url);
const CACHE_DIR = cacheDir();
const CACHE_FILE = join(CACHE_DIR, `${cacheName()}.json`);
const LOCK_FILE = join(CACHE_DIR, `${cacheName()}.lock`);

/** The person's cache folder for this script, on each platform. */
function cacheDir() {
  const home = homedir();
  let base;
  if (process.platform === "darwin") {
    base = join(home, "Library", "Caches");
  } else if (process.platform === "win32") {
    base = process.env.LOCALAPPDATA || join(home, "AppData", "Local");
  } else {
    const xdg = process.env.XDG_CACHE_HOME;
    base = xdg && isAbsolute(xdg) ? xdg : join(home, ".cache");
  }
  return join(base, "oxagen", "claude-code");
}

/**
 * The cache file's name. The CLI picks its workspace from its config file
 * unless OXAGEN_API_URL, OXAGEN_ORG_ID or OXAGEN_WORKSPACE_ID override it, so a
 * session that sets them gets a cache of its own.
 */
function cacheName() {
  const scope = ["OXAGEN_API_URL", "OXAGEN_ORG_ID", "OXAGEN_WORKSPACE_ID"]
    .map((name) => process.env[name] ?? "")
    .join("\n");
  return scope === "\n\n" ? "statusline" : `statusline-${fnv1a(scope)}`;
}

/** A short, stable hash of a string (FNV-1a, 32 bits) for a file name. */
function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** The file that keeps the on or off choice, or undefined when no data folder is known. */
function choiceFile(dataDir) {
  return dataDir ? join(dataDir, "statusline.json") : undefined;
}

/** Whether the line is on. It is on unless the person turned it off. */
function isOn(dataDir) {
  const file = choiceFile(dataDir);
  if (!file) return true;
  try {
    return JSON.parse(readFileSync(file, "utf8")).enabled !== false;
  } catch {
    return true;
  }
}

function setOn(dataDir, enabled) {
  const file = choiceFile(dataDir);
  if (!file) {
    process.stderr.write(
      "No data folder is known. Pass --data-dir with the plugin's data folder.\n",
    );
    process.exit(2);
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ enabled })}\n`);
}

/** The cache as the last refresh wrote it, or undefined. */
function readCache() {
  try {
    const cache = JSON.parse(readFileSync(CACHE_FILE, "utf8"));
    return cache && typeof cache === "object" ? cache : undefined;
  } catch {
    return undefined;
  }
}

/** Whether the cache was checked within the last MAX_AGE_MS. A time ahead of the clock is old. */
function isFresh(cache, now) {
  const age = now - Number(cache?.checkedAt);
  return age >= 0 && age < MAX_AGE_MS;
}

/** Writes the cache in one step, so a reader never sees half a file. */
function writeCache(cache) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const body = `${JSON.stringify(cache)}\n`;
  const temp = `${CACHE_FILE}.${process.pid}.tmp`;
  try {
    writeFileSync(temp, body);
    renameSync(temp, CACHE_FILE);
  } catch {
    // Windows refuses the rename while another process reads the file.
    try {
      unlinkSync(temp);
    } catch {}
    writeFileSync(CACHE_FILE, body);
  }
}

/** Takes the lock file, or returns false when another refresh holds it. */
function takeLock() {
  mkdirSync(CACHE_DIR, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(LOCK_FILE, "wx");
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return true;
    } catch (error) {
      if (error?.code !== "EEXIST" || lockIsLive()) return false;
      // The refresh that wrote this lock died. Remove the lock and try once more.
      try {
        unlinkSync(LOCK_FILE);
      } catch {}
    }
  }
  return false;
}

function dropLock() {
  try {
    unlinkSync(LOCK_FILE);
  } catch {}
}

/**
 * Whether a refresh holds the lock now. A new lock's time can be a fraction of
 * a millisecond ahead of Date.now(), so a small negative age still counts.
 */
function lockIsLive() {
  try {
    const age = Date.now() - statSync(LOCK_FILE).mtimeMs;
    return Math.abs(age) < STALE_LOCK_MS;
  } catch {
    return false;
  }
}

/** Starts `--refresh` in a background process that outlives this one. */
async function startRefresh() {
  const { spawn } = await import("node:child_process");
  const child = spawn(process.execPath, [SCRIPT, "--refresh"], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.on("error", () => {});
  child.unref();
}

/** Whether a program named oxagen is on PATH. */
function cliOnPath() {
  const extensions =
    process.platform === "win32"
      ? (process.env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";")
      : [""];
  for (const dir of (process.env.PATH || "").split(delimiter)) {
    if (!dir) continue;
    for (const extension of extensions) {
      if (existsSync(join(dir, `oxagen${extension}`))) return true;
    }
  }
  return false;
}

/**
 * Runs one oxagen command with --json and resolves what it printed, parsed.
 * Resolves `{ timedOut: true }` when it ran past CLI_TIMEOUT_MS, and
 * `{ ok: false }` when it failed or printed something other than JSON. Its
 * error output is never read: the cache keeps a reason code, not the text.
 */
async function runCli(args) {
  const { exec, execFile } = await import("node:child_process");
  const options = { timeout: CLI_TIMEOUT_MS, windowsHide: true, maxBuffer: 4 << 20 };
  return new Promise((resolve) => {
    const done = (error, stdout) => {
      if (error) {
        resolve(error.killed ? { timedOut: true } : { ok: false, missing: error.code === "ENOENT" });
        return;
      }
      try {
        resolve({ ok: true, json: JSON.parse(stdout) });
      } catch {
        resolve({ ok: false });
      }
    };
    if (process.platform === "win32") {
      // npm installs oxagen as a .cmd file on Windows, which only a shell runs.
      // The arguments are fixed words, so the joined command needs no quoting.
      exec(["oxagen", ...args].join(" "), options, done);
    } else {
      execFile("oxagen", args, options, done);
    }
  });
}

/**
 * Asks the oxagen CLI for the line. Resolves the cache to write: the line, or
 * an empty line with the reason it is hidden.
 */
async function fetchLine(previous) {
  const checkedAt = Date.now();
  const hidden = (reason) => ({ checkedAt, text: "", reason });
  const timedOut = () =>
    // A slow network keeps the last good line for a while, so the line does
    // not blink out on one slow answer.
    previous?.text && checkedAt - Number(previous.okAt) < KEEP_AFTER_TIMEOUT_MS
      ? { checkedAt, text: previous.text, reason: "timeout", okAt: previous.okAt }
      : hidden("timeout");

  if (!cliOnPath()) return hidden("no-cli");

  const current = await runCli(["workspace", "current", "--json"]);
  if (current.timedOut) return timedOut();
  if (current.missing) return hidden("no-cli");
  const workspace = current.json?.workspace;
  if (!current.ok || typeof workspace !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(workspace)) {
    return hidden("no-workspace");
  }
  if (current.json.connected !== true) return hidden("not-enrolled");

  const attention = await runCli(["attention", "--json", "--limit", "1"]);
  if (attention.timedOut) return timedOut();
  const total = attention.json?.total;
  if (!attention.ok || !Number.isInteger(total) || total < 0) return hidden("attention-failed");

  return { checkedAt, text: `oxagen ${workspace} · ${total} waiting`, reason: "ok", okAt: checkedAt };
}

/**
 * Refreshes the cache unless another refresh holds the lock. Without `force`,
 * a cache that another refresh just wrote is left as it is.
 */
async function refresh({ force = false } = {}) {
  if (!takeLock()) return false;
  try {
    const previous = readCache();
    if (!force && isFresh(previous, Date.now())) return true;
    writeCache(await fetchLine(previous));
    return true;
  } finally {
    dropLock();
  }
}

/** Prints the cached line, and starts a refresh when the cache is old. */
async function printLine(dataDir) {
  if (!isOn(dataDir)) return;
  const cache = readCache();
  // Keep only printable text, so a damaged cache file cannot send the terminal
  // control codes.
  const text = typeof cache?.text === "string" ? cache.text.replace(/[\u0000-\u001f\u007f-\u009f]/g, "") : "";
  if (text) process.stdout.write(`${text}\n`);
  if (!isFresh(cache, Date.now()) && !lockIsLive()) await startRefresh();
}

/** Refreshes now and prints the state as JSON, for /oxagen:statusline. */
async function check(dataDir) {
  const enabled = isOn(dataDir);
  if (enabled && !(await refresh({ force: true }))) {
    // A background refresh holds the lock. Wait for it to finish.
    const until = Date.now() + CHECK_WAIT_MS;
    while (lockIsLive() && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  const cache = readCache();
  const state = {
    enabled,
    line: enabled && typeof cache?.text === "string" ? cache.text : "",
    reason: !enabled ? "off" : typeof cache?.reason === "string" ? cache.reason : "not-checked",
    checkedAt: Number.isFinite(cache?.checkedAt) ? new Date(cache.checkedAt).toISOString() : null,
  };
  process.stdout.write(`${JSON.stringify(state, null, 2)}\n`);
}

async function main(argv) {
  let mode = "print";
  let dataDir = process.env.CLAUDE_PLUGIN_DATA || undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--data-dir") dataDir = argv[++i] || undefined;
    else if (["--refresh", "--check", "--on", "--off"].includes(arg)) mode = arg.slice(2);
    else {
      process.stderr.write(`Unknown argument: ${arg}\nUsage: statusline.mjs [--refresh | --check | --on | --off] [--data-dir <path>]\n`);
      process.exit(2);
    }
  }

  if (mode === "refresh") {
    await refresh();
  } else if (mode === "check") {
    await check(dataDir);
  } else if (mode === "on" || mode === "off") {
    setOn(dataDir, mode === "on");
    if (mode === "on") await startRefresh();
    process.stdout.write(`Oxagen's status line is ${mode}.\n`);
  } else {
    // Claude Code blanks a status line whose command fails, so the print mode
    // swallows every error and prints nothing instead.
    try {
      await printLine(dataDir);
    } catch {}
  }
}

await main(process.argv.slice(2));
