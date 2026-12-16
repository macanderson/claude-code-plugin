#!/usr/bin/env node
// Tests for scripts/statusline.mjs, as `node --test scripts/`. Node built-ins
// only, like the script itself, and no network and no `oxagen` call: every test
// below drives the script's print and toggle paths against files on disk.
//
// The first test is the witness for the collision that turned the status line
// off within a minute of install: it fails on the code before that fix and
// passes after it.

import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import test from "node:test";

const SCRIPT = fileURLToPath(new URL("./statusline.mjs", import.meta.url));

/**
 * The cache folder the script resolves under a given home, per platform. The
 * script uses ~/Library/Caches on darwin and %LOCALAPPDATA% on Windows, and
 * ignores XDG_CACHE_HOME on both — so a test that assumed ~/.cache seeded a
 * folder the script never reads and failed on two supported platforms even
 * though the implementation was right.
 */
function cacheRootFor(home) {
  if (process.platform === "darwin") return join(home, "Library", "Caches");
  if (process.platform === "win32") return join(home, "AppData", "Local");
  return join(home, ".cache");
}

/** A home of its own, so a test never reads or writes the real cache. */
function sandbox() {
  const home = mkdtempSync(join(tmpdir(), "oxagen-statusline-"));
  const cache = join(cacheRootFor(home), "oxagen", "claude-code");
  mkdirSync(cache, { recursive: true });
  return { home, cache };
}

/**
 * The script's environment: a home of its own, no PATH so `oxagen` is missing,
 * and none of the OXAGEN_* variables that would scope the cache file. The three
 * `undefined` entries matter — the script reads them from its own environment.
 */
function env(home) {
  return {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    // Each platform's own root, pointed inside the sandbox. LOCALAPPDATA is set
    // explicitly because the real one would otherwise be inherited on Windows
    // and the test would write the person's actual cache.
    XDG_CACHE_HOME: join(home, ".cache"),
    LOCALAPPDATA: join(home, "AppData", "Local"),
    PATH: "",
    OXAGEN_API_URL: undefined,
    OXAGEN_ORG_ID: undefined,
    OXAGEN_WORKSPACE_ID: undefined,
    CLAUDE_PLUGIN_DATA: undefined,
  };
}

function run(home, args = []) {
  return execFileSync(process.execPath, [SCRIPT, ...args], {
    env: env(home),
    encoding: "utf8",
    timeout: 30_000,
  });
}

/** A cache that is fresh and holds a line, so the print path shows it and starts no refresh. */
function freshCache(cache, text = "oxagen acme/payments · 3 waiting") {
  const now = Date.now();
  writeFileSync(
    join(cache, "statusline.json"),
    `${JSON.stringify({ checkedAt: now, okAt: now, workspace: "acme/payments", text, reason: "ok" })}\n`,
  );
}

test("a written cache does not turn the line off (witness for the choice/cache collision)", () => {
  const { home, cache } = sandbox();
  // Exactly what a background refresh leaves behind on a default install.
  freshCache(cache);
  // The line must still be on, and must still print. Before the fix the cache
  // and the choice were one file, so this read `enabled` off a cache object,
  // saw `undefined`, and printed nothing.
  assert.equal(run(home).trim(), "oxagen acme/payments · 3 waiting");
  const state = JSON.parse(run(home, ["--check"]));
  assert.equal(state.enabled, true, "a cache write must not read as `off`");
});

test("--off then --on survives a cache write, so the toggle works in both directions", () => {
  const { home, cache } = sandbox();
  freshCache(cache);
  run(home, ["--off"]);
  assert.equal(run(home).trim(), "", "--off hides the line");
  run(home, ["--on"]);
  // A refresh writing the cache must not undo the choice.
  freshCache(cache);
  assert.equal(run(home).trim(), "oxagen acme/payments · 3 waiting", "--on shows it again");
});

test("the choice and the cache are different files", () => {
  const { home, cache } = sandbox();
  run(home, ["--off"]);
  const names = readdirSync(cache).sort();
  assert.ok(names.includes("statusline-choice.json"), `choice file missing: ${names.join(", ")}`);
  assert.deepEqual(JSON.parse(readFileSync(join(cache, "statusline-choice.json"), "utf8")), {
    enabled: false,
  });
});

test("a damaged cache cannot send control codes or an unbounded line", () => {
  const { home, cache } = sandbox();
  const now = Date.now();
  writeFileSync(
    join(cache, "statusline.json"),
    `${JSON.stringify({
      checkedAt: now,
      okAt: now,
      workspace: "acme/payments",
      text: `\u001b[31mred\u0007${"x".repeat(5000)}`,
      reason: "ok",
    })}\n`,
  );
  const line = run(home).trim();
  // Non-empty first: a line the script declined to print passes the two checks
  // below for the wrong reason, which is exactly what the collision bug did.
  assert.ok(line.length > 0, "the line must still print");
  assert.ok(!/[\u0000-\u001f\u007f-\u009f]/.test(line), "control characters must be stripped");
  assert.ok(line.length <= 200, `line must be capped, got ${line.length}`);
});

test("--data-dir refuses to swallow the next flag", () => {
  const { home } = sandbox();
  assert.throws(
    () => run(home, ["--data-dir", "--off"]),
    (error) => error.status === 2,
    "`--data-dir --off` must fail rather than silently stay in print mode",
  );
});
