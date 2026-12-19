// The lock that lets one status-line refresh run at a time, for
// scripts/statusline.mjs. Node built-ins only, like that script.
//
// The lock is a numbered file, `<name>.lock.<n>`. The file with the highest
// number is the lock, and every other one is a leftover. It holds
// "<process ID> <token>" while a refresh holds it, and "free" once that refresh
// let it go.
//
// To take the lock, a process reads the highest file, and when it is free or
// belongs to a refresh that died, creates the next number with `wx`. Creating a
// file that does not exist yet is the one step two processes cannot both win,
// so the takeover never has to remove a lock first. The version before this
// moved a dead lock aside and then looked at what it had moved. That left a
// window: a process that read the dead lock could move a live one that a second
// process had just made, a third process then made its own, and two refreshes
// ran at once (review thread 4950725125 on oxageninc/claude-code-plugin#7).
// Here, the process that read the dead lock late finds the next number already
// taken and stops.
//
// The highest file is never deleted, so the numbers only go up. A process that
// created a number below the highest, from a list that was already out of date,
// deletes its own file and stops. The process that holds the highest file
// deletes the lower ones.

import { closeSync, openSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";

const FREE = "free";

/** Whether a process with this ID runs. */
export function isRunning(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

/**
 * The lock for `<dir>/<name>.lock.<n>`.
 *
 * `token()` answers the token this process writes into a lock it holds. It is a
 * function because the background refresh adopts the token of the process that
 * started it. A lock that names no process yet belongs to a refresh that died
 * once it is `staleMs` old. Any lock belongs to a refresh that died once it is
 * `abandonedMs` old, even if a process with its ID runs, since that ID may
 * belong to another program by then.
 */
export function lockStore({ dir, name, token, staleMs, abandonedMs, fileMode = 0o600 }) {
  const pattern = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.lock\\.(\\d{1,15})$`);
  const pathOf = (number) => join(dir, `${name}.lock.${number}`);

  /** The lock files' numbers, lowest first. */
  function numbers() {
    let names;
    try {
      names = readdirSync(dir);
    } catch {
      return [];
    }
    const found = [];
    for (const entry of names) {
      const match = pattern.exec(entry);
      if (match) found.push(Number(match[1]));
    }
    return found.sort((a, b) => a - b);
  }

  /**
   * The lock as it is on disk, or undefined when there is none. A file can go
   * between the listing and the read, when the process that made it finds a
   * higher one, so the listing is read again.
   */
  function read() {
    for (let attempt = 1; attempt <= 5; attempt++) {
      const number = numbers().at(-1);
      if (number === undefined) return undefined;
      const path = pathOf(number);
      let mtimeMs;
      try {
        mtimeMs = statSync(path).mtimeMs;
      } catch (error) {
        if (error?.code === "ENOENT") continue;
        return { number, path, raw: "", mtimeMs: Date.now(), isFree: false, pid: NaN, token: undefined };
      }
      let raw = "";
      try {
        raw = readFileSync(path, "utf8");
      } catch (error) {
        if (error?.code === "ENOENT") continue;
      }
      const [pid, owner] = raw.trim().split(" ");
      return { number, path, raw, mtimeMs, isFree: raw === FREE, pid: Number(pid), token: owner };
    }
    return undefined;
  }

  /**
   * Whether a lock's refresh still runs. A new file's time can be a fraction of
   * a millisecond ahead of Date.now(), so the age counts either way.
   */
  function isLive(lock) {
    if (lock.isFree) return false;
    const age = Math.abs(Date.now() - lock.mtimeMs);
    if (age >= abandonedMs) return false;
    if (Number.isInteger(lock.pid) && lock.pid > 0) return isRunning(lock.pid);
    return age < staleMs;
  }

  /** Creates lock file `number` for `pid`, or returns false when it exists. */
  function create(number, pid) {
    let fd;
    try {
      fd = openSync(pathOf(number), "wx", fileMode);
    } catch (error) {
      if (error?.code === "EEXIST") return false;
      throw error;
    }
    try {
      writeSync(fd, `${pid} ${token()}`);
    } finally {
      closeSync(fd);
    }
    return true;
  }

  /**
   * Takes the lock after `seen`, the lock this process read and found free or
   * dead, for `pid`. Returns false when another process took it first. Split
   * from `take()` so a test can hold a read that went out of date.
   */
  function takeAfter(seen, pid) {
    const number = (seen?.number ?? 0) + 1;
    if (!create(number, pid)) return false;
    const found = numbers();
    if (found.at(-1) !== number) {
      // A higher lock exists, so the read this took over from was out of date.
      try {
        unlinkSync(pathOf(number));
      } catch {}
      return false;
    }
    for (const lower of found) {
      if (lower >= number) break;
      try {
        unlinkSync(pathOf(lower));
      } catch {}
    }
    return true;
  }

  /** Takes the lock for `pid`, or returns false when another refresh holds it. */
  function take(pid) {
    const seen = read();
    if (seen && isLive(seen)) return false;
    return takeAfter(seen, pid);
  }

  /**
   * The lock when this process holds it, or undefined. A lock old enough for
   * another refresh to take it over (`abandonedMs`, the same age `isLive()`
   * calls dead) does not count as held, even while it still carries this
   * process's token: a refresh that resumes after that long has to assume the
   * takeover happened rather than write the cache the new owner wrote.
   */
  function holds() {
    const lock = read();
    if (!lock || lock.isFree || lock.token !== token()) return undefined;
    return Math.abs(Date.now() - lock.mtimeMs) < abandonedMs ? lock : undefined;
  }

  /**
   * Names `pid` as the process that runs this process's refresh. It writes this
   * process's own lock file, so a takeover that happened since the check above
   * leaves the new lock alone.
   */
  function setOwner(pid) {
    try {
      const lock = holds();
      if (lock) writeFileSync(lock.path, `${pid} ${token()}`);
    } catch {}
  }

  /** Lets the lock go if this process holds it. The file stays, marked free. */
  function drop() {
    try {
      const lock = holds();
      if (lock) writeFileSync(lock.path, FREE);
    } catch {}
  }

  /** Deletes every lock file but the highest. None of them is the lock. */
  function sweep() {
    const found = numbers();
    for (const lower of found.slice(0, -1)) {
      try {
        unlinkSync(pathOf(lower));
      } catch {}
    }
  }

  /** Whether a file name is one of this lock's files. */
  const isLockName = (entry) => pattern.test(entry);

  return { read, isLive, take, takeAfter, holds, setOwner, drop, sweep, isLockName };
}
