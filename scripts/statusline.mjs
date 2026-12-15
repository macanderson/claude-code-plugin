#!/usr/bin/env node
// The text of Oxagen's status line in Claude Code, such as
// "oxagen acme/payments · 3 waiting": the active workspace and how many things
// wait on the person there.
//
// The plugin's mod (hooks/register.mjs) runs this script every 15 seconds and
// shows the first line it prints after the person's own status line. The
// script answers from a cache file at once and never waits on the network.
// When the cache is older than 60 seconds, it takes a lock file and starts one
// refresh in a background process, which holds that lock until it ends. The
// refresh runs `oxagen workspace current --json`, then
// `oxagen attention --json` for the workspace the first command named. Each
// command gets 5 seconds before the script ends it and every process it
// started, and the whole refresh gets 15 seconds before it gives up the lock.
//
// It prints nothing when the person turned the line off, the oxagen CLI is
// missing, no workspace is picked, `oxagen attention` fails (signed out, or a
// key for another workspace), or this machine is not enrolled in the
// workspace. After Oxagen times out, the last count for the same workspace
// stays for up to 10 minutes after Oxagen last answered, then goes. The cache
// and the output hold only the workspace name, a count and a reason code:
// never the CLI's error text, a token, a key or another secret.
//
// Usage:
//   node statusline.mjs             print the cached line; refresh it in the background when old
//   node statusline.mjs --refresh   refresh the cache now, unless another refresh just did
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
  accessSync,
  closeSync,
  constants,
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
/** How long each oxagen command may run before the script ends it. */
const CLI_TIMEOUT_MS = 5_000;
/** How long one refresh may run before it gives up the lock and exits. */
const REFRESH_DEADLINE_MS = 15_000;
/**
 * A lock older than this belongs to a refresh that died: a live refresh gives
 * up its lock after REFRESH_DEADLINE_MS.
 */
const STALE_LOCK_MS = 30_000;
/** The longest a count shows after Oxagen last answered. */
const SHOW_FOR_MS = 10 * 60_000;
/** How long --check waits for another refresh to give up the lock. */
const CHECK_WAIT_MS = 20_000;
/** The most output read from one oxagen command. */
const MAX_OUTPUT_CHARS = 1 << 20;

const WORKSPACE = /^[\w.-]+\/[\w.-]+$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g;

const SCRIPT = fileURLToPath(import.meta.url);
const CACHE_DIR = cacheDir();
const CACHE_NAME = cacheName();
const CACHE_FILE = join(CACHE_DIR, `${CACHE_NAME}.json`);
const LOCK_FILE = join(CACHE_DIR, `${CACHE_NAME}.lock`);
const TAKEOVER_FILE = join(CACHE_DIR, `${CACHE_NAME}.takeover`);

/** What this process writes into a lock it holds, so it removes only its own. */
let lockToken = `${process.pid}-${Math.random().toString(36).slice(2, 10)}`;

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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Writes a file in one step, so a reader never sees half of it. */
async function writeWhole(file, body) {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${lockToken}.tmp`;
  writeFileSync(temp, body);
  for (let attempt = 1; ; attempt++) {
    try {
      renameSync(temp, file);
      return true;
    } catch {
      // Windows refuses the rename while another process has the file open.
      // Try a few times, then keep the old file.
      if (attempt === 5) {
        try {
          unlinkSync(temp);
        } catch {}
        return false;
      }
      await sleep(25);
    }
  }
}

// The on or off choice.

function choiceFile(dataDir) {
  return dataDir ? join(dataDir, "statusline.json") : undefined;
}

/**
 * Whether the line is on. It is on until the person turns it off. A choice
 * file that exists but cannot be read counts as off, so a damaged file never
 * turns the line back on.
 */
function isOn(dataDir) {
  const file = choiceFile(dataDir);
  if (!file) return true;
  try {
    return JSON.parse(readFileSync(file, "utf8")).enabled !== false;
  } catch (error) {
    return error?.code === "ENOENT";
  }
}

async function setOn(dataDir, enabled) {
  const file = choiceFile(dataDir);
  if (!file) {
    process.stderr.write("No data folder is known. Pass --data-dir with the plugin's data folder.\n");
    process.exit(2);
  }
  if (!(await writeWhole(file, `${JSON.stringify({ enabled })}\n`))) {
    process.stderr.write(`Could not save the choice in ${file}. Try again.\n`);
    process.exit(1);
  }
}

// The cache.

/** The cache as the last refresh wrote it, or undefined. */
function readCache() {
  try {
    const cache = JSON.parse(readFileSync(CACHE_FILE, "utf8"));
    return cache && typeof cache === "object" ? cache : undefined;
  } catch {
    return undefined;
  }
}

/** Whether `time` lies within the last `ms` milliseconds. A time ahead of the clock does not. */
function isWithin(time, ms, now) {
  const age = now - Number(time);
  return age >= 0 && age < ms;
}

/** Whether the cache was checked within the last MAX_AGE_MS. */
function isFresh(cache, now) {
  return isWithin(cache?.checkedAt, MAX_AGE_MS, now);
}

/**
 * The line to show from the cache: empty unless Oxagen answered within the
 * last SHOW_FOR_MS. Only printable text is kept, so a damaged cache file
 * cannot send the terminal control codes.
 */
function shownLine(cache, now) {
  if (typeof cache?.text !== "string" || !isWithin(cache.okAt, SHOW_FOR_MS, now)) return "";
  return cache.text.replace(CONTROL_CHARACTERS, "");
}

// The lock.

/** Creates `file` holding this process's token, or returns false when it exists. */
function createLockFile(file) {
  let fd;
  try {
    fd = openSync(file, "wx");
  } catch (error) {
    if (error?.code === "EEXIST") return false;
    throw error;
  }
  try {
    writeSync(fd, lockToken);
  } finally {
    closeSync(fd);
  }
  return true;
}

/**
 * Whether `file` was made within STALE_LOCK_MS. A new file's time can be a
 * fraction of a millisecond ahead of Date.now(), so a small negative age
 * counts too.
 */
function isLive(file) {
  try {
    return Math.abs(Date.now() - statSync(file).mtimeMs) < STALE_LOCK_MS;
  } catch {
    return false;
  }
}

/** Removes `file` if it holds this process's token. */
function removeOwn(file) {
  try {
    if (readFileSync(file, "utf8") === lockToken) unlinkSync(file);
  } catch {}
}

/** Takes the lock, or returns false when another refresh holds it. */
function takeLock() {
  mkdirSync(CACHE_DIR, { recursive: true });
  if (createLockFile(LOCK_FILE)) return true;
  if (isLive(LOCK_FILE)) return false;
  // The refresh that made this lock died. Only the process that holds the
  // takeover file removes a dead lock, and it looks again first, so two
  // processes never both remove a lock and both go on.
  if (!createLockFile(TAKEOVER_FILE)) {
    // A process holds the takeover file for a moment only. One that has been
    // there this long belongs to a process that died, so remove it; the next
    // run takes the lock.
    if (!isLive(TAKEOVER_FILE)) {
      try {
        unlinkSync(TAKEOVER_FILE);
      } catch {}
    }
    return false;
  }
  try {
    if (isLive(LOCK_FILE)) return false;
    try {
      unlinkSync(LOCK_FILE);
    } catch {}
    return createLockFile(LOCK_FILE);
  } finally {
    removeOwn(TAKEOVER_FILE);
  }
}

/** Whether the lock holds this process's token: a background refresh checks the lock it was handed. */
function holdsLock() {
  try {
    return readFileSync(LOCK_FILE, "utf8") === lockToken;
  } catch {
    return false;
  }
}

// The oxagen CLI.

let childProcess;
async function loadChildProcess() {
  childProcess ??= await import("node:child_process");
  return childProcess;
}

/** Whether a program named oxagen that this user can run is on PATH. */
function cliOnPath() {
  const isWindows = process.platform === "win32";
  const extensions = isWindows ? (process.env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";") : [""];
  for (const dir of (process.env.PATH || "").split(delimiter)) {
    if (!dir) continue;
    for (const extension of extensions) {
      const file = join(dir, `oxagen${extension}`);
      try {
        if (!statSync(file).isFile()) continue;
        if (!isWindows) accessSync(file, constants.X_OK);
        return true;
      } catch {}
    }
  }
  return false;
}

/**
 * Runs one oxagen command with --json and resolves what it printed, parsed.
 * Resolves `{ timedOut: true }` when it ran past CLI_TIMEOUT_MS, after ending
 * it, `{ missing: true }` when it cannot start, and `{ ok: false }` when it
 * failed or printed something other than JSON. Its error output is read and
 * dropped: the cache keeps a reason code, never the CLI's text.
 */
async function runCli(args, env) {
  const { spawn } = await loadChildProcess();
  const isWindows = process.platform === "win32";
  return new Promise((resolve) => {
    // npm installs oxagen as a .cmd file on Windows, which only a shell runs.
    // The arguments are fixed words, so the joined command needs no quoting.
    // On macOS and Linux the CLI gets a process group of its own, so a
    // timeout can end it and every process it started.
    let child;
    try {
      child = isWindows
        ? spawn(["oxagen", ...args].join(" "), { env, shell: true, windowsHide: true })
        : spawn("oxagen", args, { env, detached: true });
    } catch {
      resolve({ ok: false });
      return;
    }
    let stdout = "";
    let isSettled = false;
    const settle = (result) => {
      if (isSettled) return;
      isSettled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      endTree(child, isWindows, spawn);
      // Stop waiting on its pipes, so a process that outlives the kill cannot
      // keep this one running.
      child.stdout.destroy();
      child.stderr.destroy();
      child.unref();
      settle({ timedOut: true });
    }, CLI_TIMEOUT_MS);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      if (stdout.length < MAX_OUTPUT_CHARS) stdout += chunk;
    });
    child.stderr.resume();
    child.on("error", (error) => {
      settle(error?.code === "ENOENT" || error?.code === "EACCES" ? { missing: true } : { ok: false });
    });
    child.on("close", (code) => {
      if (code !== 0) return settle({ ok: false });
      try {
        settle({ ok: true, json: JSON.parse(stdout) });
      } catch {
        settle({ ok: false });
      }
    });
  });
}

/** Ends a command and every process it started. */
function endTree(child, isWindows, spawn) {
  if (isWindows) {
    // cmd.exe runs oxagen.cmd, which runs node: taskkill /T ends the whole tree.
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on(
      "error",
      () => {},
    );
  } else {
    // The CLI leads its own process group: end the group. SIGKILL ends each
    // process even if it handles SIGTERM.
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
}

/**
 * Asks the oxagen CLI for the line. Resolves the cache to write: the line, or
 * an empty line with the reason it is hidden.
 */
async function fetchLine(previous) {
  const checkedAt = Date.now();
  const hidden = (reason, workspace) => ({ checkedAt, text: "", reason, ...(workspace ? { workspace } : {}) });
  // A slow answer keeps the last good line for the same workspace, so the
  // line does not blink out on one timeout. shownLine() drops it once Oxagen
  // last answered more than SHOW_FOR_MS ago.
  const timedOut = (workspace) =>
    workspace && previous?.workspace === workspace && typeof previous.text === "string" && previous.text
      ? { checkedAt, okAt: previous.okAt, workspace, text: previous.text, reason: "timeout" }
      : hidden("timeout", workspace);

  if (!cliOnPath()) return hidden("no-cli");

  const current = await runCli(["workspace", "current", "--json"], process.env);
  if (current.missing) return hidden("no-cli");
  if (current.timedOut) return hidden("timeout");
  const workspace = current.json?.workspace;
  if (!current.ok || typeof workspace !== "string" || !WORKSPACE.test(workspace)) return hidden("no-workspace");
  if (current.json.connected !== true) return hidden("not-enrolled", workspace);

  // Name the workspace, so the count is for the workspace the line names even
  // if the CLI's config changes between the two commands.
  const [org, slug] = workspace.split("/");
  const attention = await runCli(["attention", "--json", "--limit", "1"], {
    ...process.env,
    OXAGEN_ORG_ID: org,
    OXAGEN_WORKSPACE_ID: slug,
  });
  if (attention.missing) return hidden("no-cli");
  if (attention.timedOut) return timedOut(workspace);
  const total = attention.json?.total;
  if (!attention.ok || !Number.isInteger(total) || total < 0) return hidden("attention-failed", workspace);

  return { checkedAt, okAt: checkedAt, workspace, text: `oxagen ${workspace} · ${total} waiting`, reason: "ok" };
}

// The modes.

/**
 * Refreshes the cache. Resolves false when another refresh holds the lock.
 * `isHanded` means the process that started this one took the lock for it.
 * Without `force`, a cache that another refresh just wrote stays as it is.
 */
async function refresh({ force = false, isHanded = false } = {}) {
  if (isHanded ? !holdsLock() : !takeLock()) return false;
  // Give the lock up and exit if this refresh runs too long, so a live
  // refresh never holds the lock long enough to look dead.
  const deadline = setTimeout(() => {
    removeOwn(LOCK_FILE);
    process.exit(1);
  }, REFRESH_DEADLINE_MS);
  try {
    const previous = readCache();
    if (!force && isFresh(previous, Date.now())) return true;
    await writeWhole(CACHE_FILE, `${JSON.stringify(await fetchLine(previous))}\n`);
    return true;
  } finally {
    clearTimeout(deadline);
    removeOwn(LOCK_FILE);
  }
}

/** Starts a refresh in a background process that outlives this one, and hands it the lock. */
async function startRefresh() {
  const { spawn } = await loadChildProcess();
  try {
    const child = spawn(process.execPath, [SCRIPT, "--refresh", "--lock", lockToken], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.on("error", () => removeOwn(LOCK_FILE));
    child.unref();
  } catch {
    removeOwn(LOCK_FILE);
  }
}

/** Prints the cached line, and starts one background refresh when the cache is old. */
async function printLine(dataDir) {
  if (!isOn(dataDir)) return;
  const now = Date.now();
  const cache = readCache();
  const line = shownLine(cache, now);
  if (line) process.stdout.write(`${line}\n`);
  // Only the process that takes the lock starts a refresh, so many status
  // lines reading an old cache at once start one background process.
  if (!isFresh(cache, now) && takeLock()) await startRefresh();
}

/** Refreshes now and prints the state as JSON, for /oxagen:statusline. */
async function check(dataDir) {
  const enabled = isOn(dataDir);
  if (enabled) {
    // Another refresh may hold the lock. Wait for it to finish, then refresh
    // anyway, so the answer is new.
    const until = Date.now() + CHECK_WAIT_MS;
    while (!(await refresh({ force: true })) && Date.now() < until) await sleep(250);
  }
  const cache = readCache();
  const time = (value) => (Number.isFinite(value) ? new Date(value).toISOString() : null);
  const state = {
    enabled,
    line: enabled ? shownLine(cache, Date.now()) : "",
    reason: !enabled ? "off" : typeof cache?.reason === "string" ? cache.reason : "not-checked",
    checkedAt: time(cache?.checkedAt),
    okAt: time(cache?.okAt),
  };
  process.stdout.write(`${JSON.stringify(state, null, 2)}\n`);
}

async function main(argv) {
  let mode = "print";
  let dataDir = process.env.CLAUDE_PLUGIN_DATA || undefined;
  let handedToken;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--data-dir") dataDir = argv[++i] || undefined;
    else if (arg === "--lock") handedToken = argv[++i];
    else if (["--refresh", "--check", "--on", "--off"].includes(arg)) mode = arg.slice(2);
    else {
      process.stderr.write(
        `Unknown argument: ${arg}\nUsage: statusline.mjs [--refresh | --check | --on | --off] [--data-dir <path>]\n`,
      );
      process.exit(2);
    }
  }

  if (mode === "refresh") {
    // The token becomes part of a file name, so take only letters, digits and dashes.
    const isHanded = typeof handedToken === "string" && /^[\w-]{1,64}$/.test(handedToken);
    if (isHanded) lockToken = handedToken;
    await refresh({ isHanded });
  } else if (mode === "check") {
    await check(dataDir);
  } else if (mode === "on" || mode === "off") {
    await setOn(dataDir, mode === "on");
    if (mode === "on" && !isFresh(readCache(), Date.now()) && takeLock()) await startRefresh();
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
