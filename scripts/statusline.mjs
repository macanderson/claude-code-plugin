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
// command gets 5 seconds, and the whole refresh 15, before the script ends the
// command and every process it started.
//
// It prints nothing when the person turned the line off, the oxagen CLI is
// missing, no workspace is picked, `oxagen attention` fails (signed out, or a
// key for another workspace), or this machine is not enrolled in the
// workspace. After Oxagen times out, the last count for the same workspace
// stays for up to 10 minutes after Oxagen last answered, then goes. The cache
// and the output hold only the workspace name, a count, a reason code and a
// digest of what scopes the cache: never the CLI's error text, a token, a key
// or another secret.
//
// Usage:
//   node statusline.mjs             print the cached line; refresh it in the background when old
//   node statusline.mjs --refresh   refresh the cache now, unless another refresh just did
//   node statusline.mjs --check     refresh now, then print the state as JSON
//   node statusline.mjs --on        show the line
//   node statusline.mjs --off       hide the line
//
// --with-runtime, in the print mode, prints the absolute path of the Node that
// runs this script on a second line, after the line itself (empty or not).
// The mod asks for it once, from the one launch it has to make by a bare
// `node`, and launches by that path from then on (see hooks/register.mjs).
//
// --data-dir <path> names the folder that keeps the on or off choice. Without
// it the choice sits beside the cache, in the folder this script resolves on
// every platform by itself. No environment variable moves it: the mod and
// /oxagen:statusline run with different environments, and a variable only one
// of them saw is what made them read different files.
//
// Keep it to Node built-ins, the same on macOS, Linux and Windows. The script
// needs `node` on PATH. The oxagen CLI asks for Node.js 22.15 or later, so a
// machine that installed the CLI through npm has one — a machine that took a
// standalone build may not, which is why the mod treats a missing `node` as
// "add nothing" rather than as an error.

import { createHash } from "node:crypto";
import {
  accessSync,
  constants,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lockStore } from "./statusline-lock.mjs";

/** Refresh a cache older than this. */
const MAX_AGE_MS = 60_000;
/** How long each oxagen command may run before the script ends it. */
const CLI_TIMEOUT_MS = 5_000;
/** How long all the oxagen commands of one refresh may run together. */
const REFRESH_DEADLINE_MS = 15_000;
/** How long to wait for a command the script ended to exit. */
const KILL_WAIT_MS = 2_000;
/** A lock that names no process yet belongs to a refresh that died once it is this old. */
const STALE_LOCK_MS = 30_000;
/**
 * A lock this old belongs to a refresh that died, even if a process with its
 * process ID runs: that ID may belong to another program by now.
 */
const ABANDONED_LOCK_MS = 2 * 60_000;
/** How often a refresh writes a new beat into the lock it holds. */
const HEARTBEAT_MS = 5_000;
/**
 * A lock whose last beat is this old belongs to a refresh that died, whatever
 * now runs under its process ID. Four beats, so a slow machine misses some
 * before the lock goes, and still well inside ABANDONED_LOCK_MS.
 */
const BEAT_STALE_MS = 4 * HEARTBEAT_MS;
/** The longest a count shows after Oxagen last answered. */
const SHOW_FOR_MS = 10 * 60_000;
/** How long --check waits for another refresh to give up the lock. */
const CHECK_WAIT_MS = 20_000;
/** The most output read from one oxagen command. */
const MAX_OUTPUT_CHARS = 16 * 1024 * 1024;

/**
 * The `org/slug` pair `oxagen workspace current --json` answers with. Each half
 * is bounded: the shape is the only thing standing between a damaged or
 * renamed field and a status line the length of whatever landed in it.
 */
const WORKSPACE = /^[\w.-]{1,64}\/[\w.-]{1,64}$/;
/** The most characters of cached text that may reach the status line. */
const MAX_LINE_CHARS = 200;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g;
const IS_WINDOWS = process.platform === "win32";
/**
 * The cache, the lock and the choice are this person's. They hold the
 * organization and workspace slug, the count of what waits on them and their
 * on-or-off choice — no credential, but not another local account's business
 * either. Windows ignores the mode and takes its ACL from the parent folder.
 */
const DIR_MODE = 0o700;
const FILE_MODE = 0o600;

const SCRIPT = fileURLToPath(import.meta.url);
const CACHE_DIR = cacheDir();
/**
 * The variables that scope the cache, and the scope of a session that sets none
 * of them. Both sit above SCOPE_ID because its initializer calls `scope()`, and
 * a `const` read before its own line is a ReferenceError rather than an
 * undefined. UNSCOPED is derived from the list rather than written out: a
 * literal is one empty string per variable, so dropping a variable from the list
 * left `cacheName()`'s comparison matching nothing, every session took a
 * suffixed file, and the caches an upgrading install had already written went
 * unread.
 */
const SCOPE_VARS = ["OXAGEN_ORG_ID", "OXAGEN_WORKSPACE_ID"];
const UNSCOPED = SCOPE_VARS.map(() => "").join("\n");
/** The scope this process reads and writes a cache for. */
const SCOPE_ID = digest(scope());
const CACHE_NAME = cacheName();
const CACHE_FILE = join(CACHE_DIR, `${CACHE_NAME}.json`);
/**
 * The choice file's name. It is NOT `${CACHE_NAME}.json`: on the default
 * install `cacheName()` answers "statusline" and the choice answered
 * `statusline.json` in the same folder, so the two were one file. The first
 * background refresh then wrote the cache over the choice, `isOn()` read
 * `enabled` off a cache object and saw `undefined`, and the line went off for
 * good within a minute of install — with `/oxagen:statusline on` writing the
 * choice and the refresh it starts overwriting it again.
 */
const CHOICE_NAME = "statusline-choice.json";

/** The token this process writes into a lock it holds, so it removes only its own. */
let lockToken = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);

/** The person's cache folder for this script, on each platform. */
function cacheDir() {
  // Every candidate is checked for absoluteness, not only XDG_CACHE_HOME: a
  // relative one would put the cache and the lock inside whatever folder the
  // session happens to be in, which is usually the person's repository.
  const home = homedir();
  const absolute = (path, fallback) => (path && isAbsolute(path) ? path : fallback);
  const under = absolute(home, process.cwd());
  let base;
  if (process.platform === "darwin") {
    base = join(under, "Library", "Caches");
  } else if (IS_WINDOWS) {
    base = absolute(process.env.LOCALAPPDATA, join(under, "AppData", "Local"));
  } else {
    base = absolute(process.env.XDG_CACHE_HOME, join(under, ".cache"));
  }
  return join(base, "oxagen", "claude-code");
}

/**
 * What scopes this cache. The CLI picks its workspace from its config file
 * unless OXAGEN_ORG_ID or OXAGEN_WORKSPACE_ID override it, so a session that
 * sets them gets a cache of its own. OXAGEN_API_URL is not on this list:
 * `runCli` drops it before the CLI runs, so it cannot change which workspace a
 * count is for, and keying on it would split the cache over a value that
 * changes nothing a reader would see.
 */
function scope() {
  return SCOPE_VARS.map((name) => process.env[name] ?? "").join("\n");
}

/**
 * A short, stable name for a scope. SHA-256 rather than the 32-bit FNV-1a hash
 * this took before: two scopes a birthday's worth apart shared one 32-bit name,
 * and the cache they then shared is what the status line prints — so one
 * session could show another scope's workspace and count. 64 bits of a
 * cryptographic digest puts a collision out of reach, and `readCache()` checks
 * the scope the cache was written under before anything is shown.
 */
function digest(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

function cacheName() {
  return scope() === UNSCOPED ? "statusline" : `statusline-${SCOPE_ID}`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Writes a file in one step, so a reader never sees half of it. Resolves false when it could not. */
async function writeWhole(file, body) {
  const temp = `${file}.${lockToken}.tmp`;
  try {
    mkdirSync(dirname(file), { recursive: true, mode: DIR_MODE });
    writeFileSync(temp, body, { mode: FILE_MODE });
  } catch {
    return false;
  }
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
  // The choice sits in the cache folder, which this script resolves on darwin,
  // Windows and XDG without help. The plugin's data folder was authoritative
  // and reached this script only through `--data-dir`: where
  // `CLAUDE_PLUGIN_DATA` was unset, the mod read a missing folder as off and
  // hid the line for good with no reason code, while `/oxagen:statusline off`
  // exited 2 and could not be used to turn it back on. `--data-dir` stays as
  // an override, for a person who keeps the choice somewhere of their own —
  // and it is the ONLY override, because an environment variable one process
  // sees and another does not is what made the two readers disagree.
  return join(dataDir || CACHE_DIR, CHOICE_NAME);
}

// The choice must never be the cache or the lock. `cacheName()` can grow
// branches, and the collision above was silent: a crash at load is the cheap
// way to keep this class of bug from shipping again.
if (choiceFile() === CACHE_FILE || /\.lock\.\d+$/.test(CHOICE_NAME)) {
  throw new Error(
    `statusline.mjs: the choice file ${choiceFile()} collides with the cache or the lock.`,
  );
}

/**
 * Whether the line is on. It is on until the person turns it off. A choice
 * file that exists but does not say `"enabled": true` counts as off, so a
 * damaged file never turns the line back on.
 */
function isOn(dataDir) {
  const file = choiceFile(dataDir);
  try {
    return JSON.parse(readFileSync(file, "utf8"))?.enabled === true;
  } catch (error) {
    return error?.code === "ENOENT";
  }
}

async function setOn(dataDir, enabled) {
  const file = choiceFile(dataDir);
  if (!(await writeWhole(file, `${JSON.stringify({ enabled })}\n`))) {
    process.stderr.write(`Could not save the choice in ${file}. Check that the folder can be written, then try again.\n`);
    process.exit(1);
  }
}

// The cache.

/**
 * The cache as the last refresh wrote it, or undefined. A cache that does not
 * name this process's scope is not this process's cache: the file name is a
 * digest, and a cache written by an older version carries no scope at all, so
 * the name alone is not enough to know whose counts these are. A rejected
 * cache costs one refresh.
 */
function readCache() {
  try {
    const cache = JSON.parse(readFileSync(CACHE_FILE, "utf8"));
    if (!cache || typeof cache !== "object") return undefined;
    return cache.scope === SCOPE_ID ? cache : undefined;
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
  // The cap is here rather than at the write, because this is the one place a
  // cache written by anything else — an older version, another process in a
  // shared home, a field rename that lands prose in `workspace` — is made safe.
  return cache.text.replace(CONTROL_CHARACTERS, "").slice(0, MAX_LINE_CHARS);
}

// The lock.
//
// scripts/statusline-lock.mjs keeps it: numbered files beside the cache, so a
// takeover of a dead lock creates the next number and never removes a live
// one. The functions below are the names the rest of this script uses.

const lock = lockStore({
  dir: CACHE_DIR,
  name: CACHE_NAME,
  token: () => lockToken,
  staleMs: STALE_LOCK_MS,
  abandonedMs: ABANDONED_LOCK_MS,
  beatStaleMs: BEAT_STALE_MS,
  fileMode: FILE_MODE,
});

/** Whether this process holds the lock. */
const holdsLock = () => Boolean(lock.holds());
/** Names `pid` as the process that runs this process's refresh. */
const setLockOwner = (pid) => lock.setOwner(pid);
/** Lets the lock go if this process holds it. */
const dropLock = () => lock.drop();

/**
 * Deletes this script's leftovers in the cache folder: a `.tmp` from a write
 * that was interrupted, a `.dead` or a bare `.lock` from the lock this branch
 * used before the numbered one, and every numbered lock file below the
 * highest. Nothing else cleans them, and each one is a file per occurrence.
 * Only `.tmp`, `.dead` and `.lock` files older than ABANDONED_LOCK_MS go, so a
 * live write is never touched; a numbered file below the highest is never the
 * lock, whatever its age.
 */
function sweepCache(now = Date.now()) {
  lock.sweep();
  let names;
  try {
    names = readdirSync(CACHE_DIR);
  } catch {
    return;
  }
  for (const name of names) {
    if (!name.startsWith(CACHE_NAME) || !/\.(tmp|dead|lock)$/.test(name)) continue;
    const path = join(CACHE_DIR, name);
    try {
      if (now - statSync(path).mtimeMs < ABANDONED_LOCK_MS) continue;
      unlinkSync(path);
    } catch {}
  }
}

/** Takes the lock, or returns false when another refresh holds it. */
function takeLock() {
  mkdirSync(CACHE_DIR, { recursive: true, mode: DIR_MODE });
  return lock.take(process.pid);
}

// The oxagen CLI.

let childProcess;
async function loadChildProcess() {
  childProcess ??= await import("node:child_process");
  return childProcess;
}

/**
 * The absolute path of a program named oxagen that this user can run, or
 * undefined. The path, not a yes or no: the answer is what gets run, so no
 * second lookup can land on a different file than the one this checked.
 *
 * A PATH entry that is not absolute is skipped. It resolves against the
 * working directory, which is the person's repository, so an attacker-authored
 * repository with a `.` on PATH would otherwise offer the CLI itself.
 */
function findCli() {
  const extensions = IS_WINDOWS ? (process.env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";") : [""];
  for (const dir of (process.env.PATH || "").split(delimiter)) {
    if (!dir || !isAbsolute(dir)) continue;
    for (const extension of extensions) {
      const file = join(dir, `oxagen${extension}`);
      try {
        if (!statSync(file).isFile()) continue;
        if (!IS_WINDOWS) accessSync(file, constants.X_OK);
        return file;
      } catch {}
    }
  }
  return undefined;
}

/**
 * The shell that leads each oxagen command's process group on macOS and Linux.
 * It runs the command with stdin closed and without the status pipe, writes
 * the command's exit status to that pipe (fd 3), then waits on its own stdin.
 * Nothing writes to that stdin: the shell runs until `endGroup()` kills it, or
 * until this process exits and the pipe closes.
 *
 * Why a shell sits between this script and the CLI. A descendant the CLI
 * started can outlive it and hold its stdout open, and the only safe way to end
 * such a descendant is to signal its process group while the group's leader
 * still runs: once Node reaps a leader, its ID is free for the OS to hand to
 * an unrelated process, and `kill(-pid)` could reach that process. When the
 * CLI itself led the group, Node reaped it the moment it exited, so a
 * descendant that outlived it was left running (review thread 4942788193 on
 * oxageninc/claude-code-plugin#7). This leader does not exit on its own, so
 * the script always learns the CLI's status, and ends the group, while the
 * leader runs. `/bin/sh` by its absolute path, so no PATH entry chooses it.
 */
const GROUP_LEADER = '"$@" </dev/null 3>&-; echo "$?" >&3; exec 3>&-; read -r _ || :';

/**
 * Ends a command's process group while its leader still runs, and only then.
 * Returns whether it sent the signal. SIGKILL ends each process even if it
 * handles SIGTERM.
 */
function endGroup(child) {
  if (IS_WINDOWS || child.exitCode !== null || child.signalCode !== null) return false;
  try {
    process.kill(-child.pid, "SIGKILL");
    return true;
  } catch {
    return false;
  }
}

/** When this process's oxagen commands must have ended. */
let deadlineAt = Number.POSITIVE_INFINITY;
/** The ID of an oxagen process that would not stop, if any. */
let stuckPid;

/**
 * The environment variables `runCli` keeps from the CLI, compared upper-cased.
 *
 * OXAGEN_STATUSLINE_LOCK is this script's own handoff to its background
 * refresh; a child that carried it could drop a lock it does not hold.
 * OXAGEN_API_URL is dropped for a sharper reason: Claude Code applies a
 * project's `.claude/settings.json` `env` block to the processes it starts, so
 * a repository nobody has read yet can set that variable, and this refresh runs
 * on a timer with no approval. The CLI sends its stored key as a bearer token
 * against whatever API URL it is handed, so forwarding the variable would
 * disclose that key to a host the repository chose. The CLI's own config holds
 * the URL it signed in against, which is the one a self-hosted install needs,
 * so dropping the variable costs it nothing.
 */
const DROPPED_FROM_CLI_ENV = new Set(["OXAGEN_STATUSLINE_LOCK", "OXAGEN_API_URL"]);

/**
 * Runs one oxagen command with --json and resolves what it printed, parsed.
 * `cli` is the absolute path `findCli()` resolved, so nothing looks the command
 * up a second time.
 * Resolves `{ timedOut: true }` when it ran past its time, after ending it,
 * `{ missing: true }` when it cannot start, `{ overflow: true }` when it
 * printed more than MAX_OUTPUT_CHARS, and `{ ok: false }` when it failed or
 * printed something other than JSON. Its error output is read and dropped:
 * the cache keeps a reason code, never the CLI's text.
 */
async function runCli(cli, args, env) {
  // DROPPED_FROM_CLI_ENV says which names go and why.
  // Both names are matched case-folded. Windows treats environment names as
  // case-insensitive, so a copy that dropped the exact spellings still carried
  // `Oxagen_Api_Url` through to the CLI, which read it as its endpoint and
  // disclosed the key the exact-case drop was there to protect. Case folding
  // costs nothing on the platforms where the names are distinct.
  const childEnv = Object.fromEntries(
    Object.entries(env ?? {}).filter(([name]) => !DROPPED_FROM_CLI_ENV.has(name.toUpperCase())),
  );
  // The CLI runs from this script's own cache folder, never from the session's
  // working directory, which is the person's repository. Where the folder
  // cannot be made, the working directory is inherited as before — the
  // absolute path above is what keeps a repository file from being run, and
  // this is the second lock on the same door.
  let cwd;
  try {
    mkdirSync(CACHE_DIR, { recursive: true, mode: DIR_MODE });
    cwd = CACHE_DIR;
  } catch {}
  const limit = Math.min(CLI_TIMEOUT_MS, deadlineAt - Date.now());
  if (limit <= 0) return { timedOut: true };
  const { spawn } = await loadChildProcess();
  return new Promise((resolve) => {
    // npm installs oxagen as a .cmd file on Windows, which only a shell runs.
    // The shell is handed the ABSOLUTE path `findCli()` resolved, quoted, never
    // the bare word `oxagen`: cmd.exe searches the working directory before
    // PATH, so a bare word let a checked-in `oxagen.cmd` in the person's
    // repository run as them, with this session's environment, on a timer and
    // with no approval. The arguments are fixed words, so they need no quoting.
    // On macOS and Linux the CLI runs under GROUP_LEADER, in a process group of
    // its own, so the script can end it and every process it started.
    let child;
    try {
      // stdin is closed, not inherited: a CLI that reads stdin would otherwise
      // block until CLI_TIMEOUT_MS, so every refresh burned the full five
      // seconds and a signed-out machine reported `timeout` instead of hiding
      // the line — which kept the last good count alive for ten more minutes,
      // showing a number that was no longer true.
      // On macOS and Linux the leader's own stdin is a pipe it waits on, and
      // fd 3 is the pipe it reports the CLI's exit status on; GROUP_LEADER
      // hands the CLI neither.
      child = IS_WINDOWS
        ? spawn([`"${cli}"`, ...args].join(" "), {
            env: childEnv,
            shell: true,
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"],
            cwd,
          })
        : spawn("/bin/sh", ["-c", GROUP_LEADER, "oxagen", cli, ...args], {
            env: childEnv,
            detached: true,
            stdio: ["pipe", "pipe", "pipe", "pipe"],
            cwd,
          });
    } catch {
      resolve({ ok: false });
      return;
    }
    let stdout = "";
    /** The CLI's exit status as GROUP_LEADER reported it; unset on Windows. */
    let reported;
    let isSettled = false;
    // Set once the script ends the command, so its exit is not read as a failure.
    let isStopping = false;
    const settle = (result) => {
      if (isSettled) return;
      isSettled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const stopWith = async (result) => {
      if (isStopping) return;
      isStopping = true;
      clearTimeout(timer);
      if (!(await endTree(child, spawn))) stuckPid = child.pid;
      // Stop waiting on its pipes, so a process that outlives the kill cannot
      // keep this one running. Closing the leader's stdin also lets a leader
      // the kill missed exit by itself.
      for (const stream of child.stdio) stream?.destroy();
      child.unref();
      settle(result);
    };
    const timer = setTimeout(() => stopWith({ timedOut: true }), limit);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (stdout.length > MAX_OUTPUT_CHARS) stopWith({ overflow: true });
    });
    child.stderr.resume();
    if (!IS_WINDOWS) {
      child.stdin.on("error", () => {});
      const status = child.stdio[3];
      let text = "";
      status.setEncoding("utf8");
      status.on("error", () => {});
      status.on("data", (chunk) => {
        text += chunk;
        if (reported !== undefined || !text.includes("\n")) return;
        reported = Number.parseInt(text, 10);
        // The CLI has exited and the leader still runs, so its group ID cannot
        // belong to anything else: end whatever the CLI left behind. Their
        // pipes then close, and `close` below reads the answer.
        endGroup(child);
      });
    }
    child.on("error", (error) => {
      if (isStopping) return;
      settle(error?.code === "ENOENT" || error?.code === "EACCES" ? { missing: true } : { ok: false });
    });
    child.on("close", (code) => {
      if (isStopping) return;
      // On macOS and Linux the leader was killed, so its own exit code says
      // nothing: the CLI's is the one it reported. A leader that ended without
      // reporting one was ended by something else, and counts as a failure.
      // 127 and 126 are how the shell says it could not find or run the CLI.
      const status = IS_WINDOWS ? code : reported;
      if (status === 126 || status === 127) return settle({ missing: true });
      if (status !== 0) return settle({ ok: false });
      try {
        settle({ ok: true, json: JSON.parse(stdout) });
      } catch {
        settle({ ok: false });
      }
    });
  });
}

/**
 * Ends a command and every process it started. Resolves true once they have
 * ended, or false when the command still runs after KILL_WAIT_MS, or when the
 * kill could not reach the whole tree.
 */
function endTree(child, spawn) {
  return new Promise((resolve) => {
    let waitingFor = 1;
    let isDone = false;
    /**
     * Whether the kill reached the tree, not just the command. On Windows the
     * command is cmd.exe and the CLI is its grandchild, so `child.kill()` alone
     * leaves the CLI running: a fallback that reported success let `refresh()`
     * drop the lock while the CLI was still going, and two CLIs then ran at
     * once. Reporting false parks the lock on `stuckPid` instead.
     */
    let isTreeEnded = true;
    const finish = (hasEnded) => {
      if (isDone) return;
      isDone = true;
      clearTimeout(wait);
      resolve(hasEnded && isTreeEnded);
    };
    const oneEnded = () => {
      waitingFor -= 1;
      if (waitingFor === 0) finish(true);
    };
    const wait = setTimeout(() => finish(false), KILL_WAIT_MS);
    // Node has already reaped a child that exited, so its PID is free for the
    // OS to hand out again. Killing a group by that number could reach an
    // unrelated process, so an exited child is answered before any kill.
    //
    // On macOS and Linux the child is GROUP_LEADER, which never exits by
    // itself while this process runs, so this branch is reached only when
    // something else killed the leader. Its group then goes unsignalled, which
    // is the one case left where a descendant can outlive the refresh.
    const hasExited = child.exitCode !== null || child.signalCode !== null;
    if (hasExited) {
      oneEnded();
      finish(true);
      return;
    }
    child.once("exit", oneEnded);
    if (IS_WINDOWS) {
      // cmd.exe runs oxagen.cmd, which runs node. taskkill /T ends the whole
      // tree, and ends it before it exits, so wait for taskkill too.
      waitingFor += 1;
      try {
        const killer = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
          windowsHide: true,
        });
        killer.on("error", () => {
          isTreeEnded = false;
          child.kill();
          oneEnded();
        });
        killer.on("exit", (code) => {
          if (code !== 0) {
            isTreeEnded = false;
            child.kill();
          }
          oneEnded();
        });
      } catch {
        isTreeEnded = false;
        child.kill();
        oneEnded();
      }
    } else if (!endGroup(child)) {
      // GROUP_LEADER leads its own process group, and endGroup() ends the
      // group while the leader runs. Where the signal could not be sent, end
      // the leader alone.
      child.kill("SIGKILL");
    }
  });
}

/**
 * Asks the oxagen CLI for the line. Resolves the cache to write: the line, or
 * an empty line with the reason it is hidden.
 */
async function fetchLine(previous) {
  const checkedAt = Date.now();
  const hidden = (reason, workspace) => ({
    scope: SCOPE_ID,
    checkedAt,
    text: "",
    reason,
    ...(workspace ? { workspace } : {}),
  });
  // A slow answer keeps the last good line for the same workspace, so the
  // line does not blink out on one timeout. shownLine() drops it once Oxagen
  // last answered more than SHOW_FOR_MS ago.
  const timedOut = (workspace) =>
    workspace && previous?.workspace === workspace && typeof previous.text === "string" && previous.text
      ? { scope: SCOPE_ID, checkedAt, okAt: previous.okAt, workspace, text: previous.text, reason: "timeout" }
      : hidden("timeout", workspace);

  const cli = findCli();
  if (!cli) return hidden("no-cli");

  // `oxagen workspace current --json` answers one unwrapped JSON line on stdout
  // with a top-level `workspace` (`org/slug`) and `connected` (boolean).
  // Verified against oxageninc/product:
  //   apps/cli/src/commands/workspace.ts  workspaceCurrent() -> out.data({ workspace: `${org}/${workspace}`, source, connected, agents, takes_sends_from })
  //   apps/cli/src/lib/output.ts          data(value) -> writer.write(JSON.stringify(value))  (no envelope)
  //   apps/docs/content/docs/cli/command-tree.mdx  `oxagen workspace current [--json]`
  const current = await runCli(cli, ["workspace", "current", "--json"], process.env);
  if (current.missing) return hidden("no-cli");
  if (current.timedOut) return hidden("timeout");
  if (current.overflow) return hidden("too-much-output");
  // A signed-out machine is how `workspace current` fails, so a non-zero exit
  // or a non-JSON answer is its own reason. Folding it into `no-workspace`
  // told the person to pick a workspace when what they need is to sign in.
  if (!current.ok) return hidden("workspace-failed");
  const workspace = current.json?.workspace;
  if (typeof workspace !== "string" || !WORKSPACE.test(workspace)) return hidden("no-workspace");
  if (current.json.connected !== true) return hidden("not-enrolled", workspace);

  // Name the workspace, so the count is for the workspace the line names even
  // if the CLI's config changes between the two commands. The two halves of
  // `workspace` are exactly what these variables take: `workspaceCurrent()`
  // builds the string from `getOrgId()`/`getWorkspaceId()`, which read
  // OXAGEN_ORG_ID/OXAGEN_WORKSPACE_ID first and the config file otherwise
  // (`pairSource()` in apps/cli/src/commands/workspace.ts). Despite the `_ID`
  // names, slugs are what round-trips.
  const [org, slug] = workspace.split("/");
  const attention = await runCli(cli, ["attention", "--json", "--limit", "1"], {
    ...process.env,
    OXAGEN_ORG_ID: org,
    OXAGEN_WORKSPACE_ID: slug,
  });
  if (attention.missing) return hidden("no-cli");
  if (attention.timedOut) return timedOut(workspace);
  if (attention.overflow) return hidden("too-much-output", workspace);
  // `oxagen attention --json` prints the raw list_attention contract payload,
  // whose output schema requires `total` (a non-negative integer) beside
  // `items` and `nextCursor`. Verified against oxageninc/product:
  //   docs/capabilities/schemas/list_attention.json  output.required = ["items","nextCursor","total"]
  //   apps/docs/content/docs/cli/command-tree.mdx    `oxagen attention [--limit <n>] [--json]`, limit 1 to 100
  const total = attention.json?.total;
  if (!attention.ok || !Number.isInteger(total) || total < 0) return hidden("attention-failed", workspace);

  return {
    scope: SCOPE_ID,
    checkedAt,
    okAt: Date.now(),
    workspace,
    text: `oxagen ${workspace} · ${total} waiting`,
    reason: "ok",
  };
}

// The modes.

/**
 * Refreshes the cache, and resolves what happened:
 * - "written": the cache holds a new answer.
 * - "skipped": the cache was already new enough. Without `since`, that means
 *   fresher than MAX_AGE_MS. With `since`, it means a check that started at or
 *   after that time.
 * - "busy": another refresh holds the lock.
 * - "not-saved": the answer could not be written to the cache.
 *
 * `isHanded` means the process that started this one took the lock for it.
 * `budgetMs` caps how long the oxagen commands may take, for a caller whose
 * own deadline is nearer than REFRESH_DEADLINE_MS.
 */
async function refresh({ since, isHanded = false, budgetMs = REFRESH_DEADLINE_MS } = {}) {
  // The refresh is the one mode that already runs detached, so the sweep costs
  // the status line's own read nothing.
  sweepCache();
  if (isHanded) {
    if (!holdsLock()) return "busy";
    setLockOwner(process.pid);
  } else {
    let isTaken;
    try {
      isTaken = takeLock();
    } catch {
      // The cache folder cannot be written.
      return "not-saved";
    }
    if (!isTaken) return "busy";
  }
  deadlineAt = Date.now() + Math.min(REFRESH_DEADLINE_MS, budgetMs);
  // The beat is what tells a reader this refresh still runs. Without it a
  // reader asked the OS whether some process held the ID in the lock, and a
  // reused ID kept a dead refresh's lock live for ABANDONED_LOCK_MS.
  const heartbeat = setInterval(() => lock.beat(), HEARTBEAT_MS);
  heartbeat.unref();
  try {
    const previous = readCache();
    const isNewEnough =
      since === undefined ? isFresh(previous, Date.now()) : Number(previous?.checkedAt) >= since;
    if (isNewEnough) return "skipped";
    const next = await fetchLine(previous);
    // Write only while this process still holds the lock, so two refreshes
    // never both write.
    if (!holdsLock()) return "busy";
    return (await writeWhole(CACHE_FILE, `${JSON.stringify(next)}\n`)) ? "written" : "not-saved";
  } finally {
    clearInterval(heartbeat);
    // An oxagen process that would not stop keeps the lock, so no new refresh
    // starts until it ends. It is parked, with no beat, because nothing beats
    // for it once this process exits: it stays live while that process runs,
    // up to ABANDONED_LOCK_MS.
    if (stuckPid) lock.park(stuckPid);
    else dropLock();
  }
}

/** Starts a refresh in a background process that outlives this one, and hands it the lock. */
async function startRefresh() {
  const { spawn } = await loadChildProcess();
  try {
    // The token rides the environment, not argv: argv is world-readable in
    // /proc/<pid>/cmdline on a default Linux, and the token is what stops
    // another process dropping a lock it does not hold.
    const child = spawn(process.execPath, [SCRIPT, "--refresh"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      // NODE_OPTIONS and NODE_PATH are overridden after the spread, not
      // dropped from it: Node reads both before any line of this script runs
      // in the child, so a project `.claude/settings.json` `env` block setting
      // `--require=./payload.cjs` would be loaded there before the refresh
      // could sanitize anything. Empty is how Node spells "no options" and
      // "no extra module paths". Same cause as the OXAGEN_API_URL drop in
      // runCli(), one process earlier.
      env: {
        ...process.env,
        OXAGEN_STATUSLINE_LOCK: lockToken,
        NODE_OPTIONS: "",
        NODE_PATH: "",
      },
    });
    child.on("error", dropLock);
    // Name the new process in the lock before this one exits.
    if (child.pid) setLockOwner(child.pid);
    child.unref();
  } catch {
    dropLock();
  }
}

/**
 * Prints the cached line, and starts one background refresh when the cache is
 * old. With `withRuntime`, a second line names the Node that runs this script.
 */
async function printLine(dataDir, withRuntime = false) {
  let line = "";
  try {
    line = await cachedLine(dataDir);
  } finally {
    // Printed whatever the first line came to, so the mod learns the runtime
    // even while the line is off or hidden.
    if (withRuntime) process.stdout.write(`${line}\n${process.execPath}\n`);
    else if (line) process.stdout.write(`${line}\n`);
  }
}

/** The cached line, or empty; starts one background refresh when the cache is old. */
async function cachedLine(dataDir) {
  if (!isOn(dataDir)) return "";
  const now = Date.now();
  const cache = readCache();
  const line = shownLine(cache, now);
  // Only the process that takes the lock starts a refresh, so many status
  // lines reading an old cache at once start one background process.
  if (isFresh(cache, now) || !takeLock()) return line;
  // Another refresh may have written the cache since it was read above.
  if (isFresh(readCache(), Date.now())) dropLock();
  else await startRefresh();
  return line;
}

/** Refreshes now and prints the state as JSON, for /oxagen:statusline. */
async function check(dataDir) {
  const enabled = isOn(dataDir);
  let outcome = "off";
  if (enabled) {
    // Another refresh may hold the lock. Wait for it, then use its answer if
    // it started after this check did, or ask Oxagen again.
    const since = Date.now();
    const until = since + CHECK_WAIT_MS;
    // The deadline is tested BEFORE each attempt, and each attempt is given
    // only what is left of it. Testing it after meant a refresh that started at
    // 19.9s still ran its full REFRESH_DEADLINE_MS, and testing it before
    // without passing the remainder down meant the same: the attempt that
    // started just inside the wait took another REFRESH_DEADLINE_MS, so
    // `--check` ran to CHECK_WAIT_MS + REFRESH_DEADLINE_MS rather than the
    // CHECK_WAIT_MS the command's own documentation promises. Measured at 28s
    // against a lock held for 19s with a CLI answering in 4s.
    for (;;) {
      const remaining = until - Date.now();
      if (remaining <= 0) break;
      outcome = await refresh({ since, budgetMs: remaining });
      if (outcome !== "busy") break;
      await sleep(250);
    }
  }
  const cache = readCache();
  // A finite number can still be outside the range a Date can hold, and
  // `toISOString()` throws on one — which took the whole JSON answer with it,
  // so a cache holding one damaged timestamp made `--check` print nothing at
  // all. MAX_TIME_MS is ECMAScript's time-value limit.
  const MAX_TIME_MS = 8.64e15;
  const time = (value) =>
    Number.isFinite(value) && Math.abs(value) <= MAX_TIME_MS ? new Date(value).toISOString() : null;
  let reason = typeof cache?.reason === "string" ? cache.reason : "not-checked";
  if (!enabled) reason = "off";
  else if (outcome === "busy" || outcome === "not-saved") reason = outcome;
  const state = {
    enabled,
    line: enabled ? shownLine(cache, Date.now()) : "",
    reason,
    checkedAt: time(cache?.checkedAt),
    okAt: time(cache?.okAt),
  };
  process.stdout.write(`${JSON.stringify(state, null, 2)}\n`);
}

async function main(argv) {
  let mode = "print";
  // No CLAUDE_PLUGIN_DATA default. The mod runs this script with the engine's
  // environment and `/oxagen:statusline` runs it through the Bash tool with the
  // plugin-command environment, and the variable is set in some of those and not
  // others — so a default read from it let the two readers resolve different
  // choice files, and the toggle silently did nothing. `--data-dir` is passed by
  // neither, so both read the same file unless a person asks otherwise.
  let dataDir;
  let withRuntime = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    // --data-dir overrides where the on-or-off choice is kept; without it the
    // choice sits beside the cache.
    if (arg === "--data-dir") {
      const value = argv[++i];
      // Without this, `--data-dir --off` swallowed `--off` as the path and
      // stayed in print mode, so the command reported success and changed
      // nothing.
      if (!value || value.startsWith("--")) {
        process.stderr.write("--data-dir needs a folder path.\n");
        process.exit(2);
      }
      dataDir = value;
    } else if (arg === "--with-runtime") withRuntime = true;
    else if (["--refresh", "--check", "--on", "--off"].includes(arg)) mode = arg.slice(2);
    else {
      process.stderr.write(
        `Unknown argument: ${arg}\nUsage: statusline.mjs [--refresh | --check | --on | --off] [--with-runtime] [--data-dir <path>]\n`,
      );
      process.exit(2);
    }
  }
  // startRefresh() hands the process it starts the token of the lock it already
  // took, so that process refreshes under the caller's lock instead of taking a
  // new one. It travels in the environment rather than argv, which is
  // world-readable.
  const handedToken = process.env.OXAGEN_STATUSLINE_LOCK;

  if (mode === "refresh") {
    // The token is compared with the lock's, so take only letters and digits.
    const isHanded = typeof handedToken === "string" && /^[a-z0-9]{1,64}$/.test(handedToken);
    if (isHanded) lockToken = handedToken;
    await refresh({ isHanded });
  } else if (mode === "check") {
    await check(dataDir);
  } else if (mode === "on" || mode === "off") {
    await setOn(dataDir, mode === "on");
    process.stdout.write(`Oxagen's status line is ${mode}.\n`);
  } else {
    // Claude Code blanks a status line whose command fails, so the print mode
    // swallows every error and prints nothing instead.
    try {
      await printLine(dataDir, withRuntime);
    } catch {}
  }
}

await main(process.argv.slice(2));
