#!/usr/bin/env node
// Tests for scripts/statusline-lock.mjs, the lock that lets one status-line
// refresh run at a time. Node built-ins only, and no process but this one: each
// lock below is a store with a token of its own, so one test can play several
// processes and hold one of them at any step.
//
// The first test is the witness for review thread 4950725125 on
// oxageninc/claude-code-plugin#7. The reviewer reproduced the same steps
// against the lock this replaced, which moved a dead lock aside before taking
// it: B's lock was gone and C held a second lock while B still ran.

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { lockStore } from "./statusline-lock.mjs";

const NAME = "statusline";

function folder() {
  return mkdtempSync(join(tmpdir(), "oxagen-statusline-lock-"));
}

/** A lock store for one pretend process, with its own token. */
function store(dir, token) {
  return lockStore({ dir, name: NAME, token: () => token, staleMs: 30_000, abandonedMs: 120_000 });
}

/** Writes lock file `number`, aged `ageMs`. */
function seed(dir, number, body, ageMs = 0) {
  const path = join(dir, `${NAME}.lock.${number}`);
  writeFileSync(path, body);
  if (ageMs) {
    const then = (Date.now() - ageMs) / 1000;
    utimesSync(path, then, then);
  }
  return path;
}

const lockFiles = (dir) => readdirSync(dir).filter((name) => name.includes(".lock")).sort();

test("a process that read a dead lock late cannot take it from the refresh that took it first (witness for thread 4950725125)", () => {
  const dir = folder();
  // A refresh that died long ago: a live process ID, but older than abandonedMs.
  seed(dir, 1, `${process.pid} deadtoken`, 10 * 60_000);
  const a = store(dir, "aaaa");
  const b = store(dir, "bbbb");
  const c = store(dir, "cccc");

  // 1. A reads the lock and finds it dead, then stalls.
  const seenByA = a.read();
  assert.equal(a.isLive(seenByA), false);
  // 2. B takes the lock in the meantime and starts refreshing.
  assert.equal(b.take(process.pid), true);
  // 3. A goes on from its out-of-date read.
  assert.equal(a.takeAfter(seenByA, process.pid), false, "A must not take a lock B holds");
  // 4. C arrives while B still runs.
  assert.equal(c.take(process.pid), false, "C must see B's lock as held");

  assert.ok(b.holds(), "B still holds its lock, so it can save its answer");
  assert.equal(a.holds(), undefined);
  assert.equal(c.holds(), undefined);
  assert.deepEqual(lockFiles(dir), [`${NAME}.lock.2`]);
});

test("a process whose read is older than the highest lock removes only its own file", () => {
  const dir = folder();
  const held = seed(dir, 3, `${process.pid} xxxx`);
  const a = store(dir, "aaaa");
  // A read lock 1 before locks 2 and 3 were made; lock 2 is already cleaned up.
  assert.equal(a.takeAfter({ number: 1 }, process.pid), false);
  assert.deepEqual(lockFiles(dir), [`${NAME}.lock.3`]);
  assert.equal(readFileSync(held, "utf8"), `${process.pid} xxxx`);
});

test("only one of two processes takes a lock that does not exist yet", () => {
  const dir = folder();
  const a = store(dir, "aaaa");
  const b = store(dir, "bbbb");
  const seenByA = a.read();
  const seenByB = b.read();
  assert.equal(seenByA, undefined);
  assert.equal(a.takeAfter(seenByA, process.pid), true);
  assert.equal(b.takeAfter(seenByB, process.pid), false);
  assert.ok(a.holds());
  assert.equal(b.holds(), undefined);
});

test("a dropped lock stays as a free file, and the next refresh takes the number after it", () => {
  const dir = folder();
  const a = store(dir, "aaaa");
  const b = store(dir, "bbbb");
  assert.equal(a.take(process.pid), true);
  a.drop();
  assert.equal(a.holds(), undefined);
  assert.deepEqual(lockFiles(dir), [`${NAME}.lock.1`]);
  assert.equal(b.take(process.pid), true);
  assert.deepEqual(lockFiles(dir), [`${NAME}.lock.2`], "the free lock below it is cleaned up");
  // A drop from a process that no longer holds the lock changes nothing.
  a.drop();
  assert.ok(b.holds());
});

test("a takeover after abandonedMs leaves the old holder unable to write or drop the new lock", () => {
  const dir = folder();
  const a = store(dir, "aaaa");
  const b = store(dir, "bbbb");
  assert.equal(a.take(process.pid), true);
  const old = (Date.now() - 10 * 60_000) / 1000;
  utimesSync(join(dir, `${NAME}.lock.1`), old, old);
  assert.equal(a.holds(), undefined, "a lock that old no longer counts as held");
  assert.equal(b.take(process.pid), true);
  a.setOwner(12345);
  a.drop();
  const lock = b.holds();
  assert.ok(lock);
  assert.equal(lock.raw, `${process.pid} bbbb`);
});

test("sweep keeps the highest lock file and deletes the rest", () => {
  const dir = folder();
  seed(dir, 4, "free");
  seed(dir, 7, `${process.pid} xxxx`);
  seed(dir, 5, "free");
  store(dir, "aaaa").sweep();
  assert.deepEqual(lockFiles(dir), [`${NAME}.lock.7`]);
});

// The beat. The tests above use a store that writes none, as the lock did
// before it; these use the beat statusline.mjs turns on. Each "reused" process
// ID below is this test's own, which runs: the case thread 4942843891 on
// oxageninc/claude-code-plugin#7 describes, where a dead refresh's ID went to
// another program and `isRunning()` read the dead lock as live.

const BEAT_STALE_MS = 20_000;

/** A lock store that writes a beat, for one pretend process. */
function beatingStore(dir, token) {
  return lockStore({
    dir,
    name: NAME,
    token: () => token,
    staleMs: 30_000,
    abandonedMs: 120_000,
    beatStaleMs: BEAT_STALE_MS,
  });
}

test("a dead refresh's lock goes once its beat stops, though its process ID now runs another program (witness for thread 4942843891)", () => {
  const dir = folder();
  // A refresh wrote this lock 30 seconds ago and died. The file is newer than
  // abandonedMs and its ID runs, so the lock without a beat read it as live
  // for the full two minutes.
  seed(dir, 1, `${process.pid} deadtoken ${Date.now() - 30_000}`);
  const a = beatingStore(dir, "aaaa");
  assert.equal(a.isLive(a.read()), false, "a beat older than beatStaleMs is a dead lock");
  assert.equal(a.take(process.pid), true, "so another refresh can take it");
  // The control: the same line with a recent beat is live.
  seed(dir, 2, `${process.pid} bbbb ${Date.now() - 1_000}`);
  assert.equal(a.isLive(a.read()), true, "a recent beat with a running ID is live");
});

test("a refresh that beats keeps its lock, and one that stops beating loses it", () => {
  const dir = folder();
  const a = beatingStore(dir, "aaaa");
  const b = beatingStore(dir, "bbbb");
  assert.equal(a.take(process.pid), true);
  const path = join(dir, `${NAME}.lock.1`);
  assert.match(readFileSync(path, "utf8"), new RegExp(`^${process.pid} aaaa \\d+$`), "a take writes a beat");
  // Age A's beat, as if its process stalled, then let it beat again.
  writeFileSync(path, `${process.pid} aaaa ${Date.now() - 30_000}`);
  assert.equal(a.holds(), undefined, "a holder whose beat is stale does not count the lock as its own");
  assert.equal(a.beat(), false, "and cannot beat a lock it no longer holds");
  writeFileSync(path, `${process.pid} aaaa ${Date.now() - 10_000}`);
  assert.equal(a.beat(), true);
  const [, , beatAt] = readFileSync(path, "utf8").split(" ");
  assert.ok(Date.now() - Number(beatAt) < 1_000, "the beat is renewed");
  assert.equal(b.take(process.pid), false, "a beating lock is held");
});

test("a lock parked on an oxagen command that would not stop carries no beat and stays live while it runs", () => {
  const dir = folder();
  const a = beatingStore(dir, "aaaa");
  assert.equal(a.take(process.pid), true);
  a.park(process.pid);
  const lock = a.read();
  assert.equal(lock.raw, `${process.pid} aaaa`, "a parked lock has no beat");
  assert.equal(a.isLive(lock), true, "it is live while its process runs");
  // Past abandonedMs it goes, as every lock did before the beat.
  const old = (Date.now() - 10 * 60_000) / 1000;
  utimesSync(join(dir, `${NAME}.lock.1`), old, old);
  assert.equal(a.isLive(a.read()), false);
});

test("a damaged beat reads as a dead lock, not a parked one", () => {
  const dir = folder();
  seed(dir, 1, `${process.pid} xxxx notanumber`);
  const a = beatingStore(dir, "aaaa");
  assert.equal(a.isLive(a.read()), false);
});
