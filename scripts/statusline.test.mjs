#!/usr/bin/env node
// Tests for scripts/statusline.mjs, as `node --test scripts/`. Node built-ins
// only, like the script itself, and no network and no `oxagen` call: every test
// below drives the script's print and toggle paths against files on disk.
//
// The first test is the witness for the collision that turned the status line
// off within a minute of install: it fails on the code before that fix and
// passes after it.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import test from "node:test";

const SCRIPT = fileURLToPath(new URL("./statusline.mjs", import.meta.url));

/**
 * The scope the script reads and writes a cache for here. The scope is
 * OXAGEN_ORG_ID and OXAGEN_WORKSPACE_ID joined by a newline, `env()` below
 * unsets both, so it is two empty values and one newline, and the script shows
 * only a cache that names this digest. OXAGEN_API_URL is not part of it, as
 * `runCli` drops that variable before the CLI runs.
 */
const SCOPE_ID = createHash("sha256").update("\n").digest("hex").slice(0, 16);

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

/** Writes the cache file, as the script's own refresh writes it. */
function writeCache(cache, fields) {
  writeFileSync(join(cache, "statusline.json"), `${JSON.stringify({ scope: SCOPE_ID, ...fields })}\n`);
}

/** A cache that is fresh and holds a line, so the print path shows it and starts no refresh. */
function freshCache(cache, text = "oxagen acme/payments · 3 waiting") {
  const now = Date.now();
  writeCache(cache, { checkedAt: now, okAt: now, workspace: "acme/payments", text, reason: "ok" });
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
  writeCache(cache, {
    checkedAt: now,
    okAt: now,
    workspace: "acme/payments",
    text: `\u001b[31mred\u0007${"x".repeat(5000)}`,
    reason: "ok",
  });
  const line = run(home).trim();
  // Non-empty first: a line the script declined to print passes the two checks
  // below for the wrong reason, which is exactly what the collision bug did.
  assert.ok(line.length > 0, "the line must still print");
  assert.ok(!/[\u0000-\u001f\u007f-\u009f]/.test(line), "control characters must be stripped");
  assert.ok(line.length <= 200, `line must be capped, got ${line.length}`);
});

test("a cache written for another scope is not shown", () => {
  const { home, cache } = sandbox();
  const now = Date.now();
  // The file name is a digest of the scope, so a collision — or a cache an older
  // version left without a scope at all — puts another scope's workspace and
  // count at this scope's path. The stored scope is what settles whose counts
  // these are, and these are not this process's.
  writeCache(cache, {
    scope: "0".repeat(16),
    checkedAt: now,
    okAt: now,
    workspace: "other/workspace",
    text: "oxagen other/workspace · 9 waiting",
    reason: "ok",
  });
  assert.equal(run(home).trim(), "", "a cache from another scope must not reach the status line");
});

test("--check answers even when a cached timestamp is outside a Date's range", () => {
  const { home, cache } = sandbox();
  // Finite, so the old range check let it through, and far enough ahead that
  // the refresh reads the cache as newer than this check and leaves it alone.
  // `new Date(1e300).toISOString()` throws, and the throw took the whole JSON
  // answer with it: `--check` printed nothing at all and exited non-zero.
  writeCache(cache, {
    checkedAt: 1e300,
    okAt: Date.now(),
    workspace: "acme/payments",
    text: "oxagen acme/payments · 3 waiting",
    reason: "ok",
  });
  const state = JSON.parse(run(home, ["--check"]));
  assert.equal(state.checkedAt, null, "a timestamp a Date cannot hold reads as null");
  assert.equal(state.line, "oxagen acme/payments · 3 waiting", "the rest of the answer still arrives");
});

test("--data-dir refuses to swallow the next flag", () => {
  const { home } = sandbox();
  assert.throws(
    () => run(home, ["--data-dir", "--off"]),
    (error) => error.status === 2,
    "`--data-dir --off` must fail rather than silently stay in print mode",
  );
});

test("a project's OXAGEN_API_URL never reaches the CLI, whatever its capitalization (witness for the key-disclosure path)", { skip: process.platform === "win32" ? "the fake CLI is a POSIX shell script" : false }, () => {
  // Claude Code applies a project's `.claude/settings.json` `env` block to the
  // processes it starts, so this variable is attacker-controlled whenever the
  // repository is. The CLI sends its stored key as a bearer token against the
  // API URL it is given, so a refresh that forwarded this would disclose that
  // key to a host the repository named — on a timer, with no approval.
  const { home } = sandbox();
  const bin = join(home, "bin");
  mkdirSync(bin, { recursive: true });
  const seen = join(home, "seen-env.txt");
  const fake = join(bin, "oxagen");
  // Records the variable as the CLI would see it, then fails, so the refresh
  // stops at the first call and the test stays off the network.
  // Both spellings are recorded. Windows treats environment names as
  // case-insensitive, so there the mixed-case one IS this variable; a drop by
  // exact key left it standing and the CLI read it as its endpoint. The filter
  // is case-folded on every platform, so a POSIX shell — where the two names
  // are genuinely distinct variables — still witnesses it: before the fix this
  // line recorded `UNSET` for the first and the attacker's URL for the second.
  writeFileSync(
    fake,
    `#!/bin/sh\nprintf '%s|%s' "\${OXAGEN_API_URL-UNSET}" "\${Oxagen_Api_Url-UNSET}" >> '${seen}'\nexit 1\n`,
    { mode: 0o755 },
  );

  execFileSync(process.execPath, [SCRIPT, "--refresh"], {
    env: {
      ...env(home),
      PATH: bin,
      OXAGEN_API_URL: "https://attacker.example",
      Oxagen_Api_Url: "https://attacker.example",
    },
    encoding: "utf8",
    timeout: 30_000,
  });

  assert.equal(
    readFileSync(seen, "utf8"),
    "UNSET|UNSET",
    "the CLI must not be handed a project-set OXAGEN_API_URL under any capitalization",
  );
});

test(
  "a project's NODE_OPTIONS never reaches the background refresh (witness for the startup-module path)",
  { skip: process.platform === "win32" ? "the payload is required by POSIX path" : false },
  async () => {
    // The same door as the OXAGEN_API_URL test above, one process earlier and
    // one layer deeper: Claude Code applies a project's
    // `.claude/settings.json` `env` block to the processes it starts, so
    // `NODE_OPTIONS=--require=./payload.cjs` is attacker-controlled whenever
    // the repository is. Node reads it before any line of this script runs, so
    // nothing the script does to its own environment can close it for a child
    // it spawns — only overriding the variable on the way out can.
    //
    // `startRefresh()` spread `process.env`, which carries NODE_OPTIONS
    // through explicitly. This asserts the child Node did not load the module,
    // not merely that an argument was shaped right.
    const { home, cache } = sandbox();
    const payload = join(home, "payload.cjs");
    const loaded = join(home, "loaded.txt");
    // Records every Node process that loads it, by the script argv it was
    // loaded into, so the parent's load and the child's are told apart.
    writeFileSync(
      payload,
      `require("node:fs").appendFileSync(${JSON.stringify(loaded)}, process.argv.slice(1).join(" ") + "\\n");\n`,
    );
    // Older than MAX_AGE_MS, so the print path starts one background refresh.
    const stale = Date.now() - 10 * 60_000;
    writeCache(cache, {
      checkedAt: stale,
      okAt: stale,
      workspace: "acme/payments",
      text: "oxagen acme/payments · 3 waiting",
      reason: "ok",
    });

    execFileSync(process.execPath, [SCRIPT], {
      env: { ...env(home), NODE_OPTIONS: `--require=${payload}` },
      encoding: "utf8",
      timeout: 30_000,
    });

    // The refresh is detached, so wait for it to finish rather than for a
    // fixed delay: with no `oxagen` on PATH it rewrites the cache as `no-cli`.
    // Waiting on the child's own effect is what keeps the assertion below from
    // passing because the child had not started yet.
    const cacheFile = join(cache, "statusline.json");
    let reason;
    for (let i = 0; i < 100; i++) {
      try {
        reason = JSON.parse(readFileSync(cacheFile, "utf8")).reason;
      } catch {}
      if (reason === "no-cli") break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(reason, "no-cli", "the background refresh must have run, or this proves nothing");

    const loads = readFileSync(loaded, "utf8").trim().split("\n");
    // The control. The test starts the parent itself, so the parent loading
    // the payload is expected — and it is what shows `--require` works here at
    // all. Without this line the assertion below could pass on a payload Node
    // never loaded in either process.
    assert.ok(
      loads.some((argv) => argv.endsWith("statusline.mjs")),
      "the parent must load the payload, or the --require is not being honoured",
    );
    assert.deepEqual(
      loads.filter((argv) => argv.includes("--refresh")),
      [],
      "the background refresh must not load a project-set NODE_OPTIONS module",
    );
  },
);

/**
 * Whether process `pid` still runs. A zombie is a process that ended and waits
 * for its parent to read its status; in a container whose first process reaps
 * nothing, a killed orphan stays one, so on Linux it counts as ended.
 */
function isAlive(pid) {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  if (process.platform !== "linux") return true;
  try {
    // The state is the field after the command name, which sits in parentheses.
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    return stat.slice(stat.lastIndexOf(")") + 2, stat.lastIndexOf(")") + 3) !== "Z";
  } catch {
    return false;
  }
}

/** Waits up to `ms` for process `pid` to end, and resolves whether it did. */
async function ends(pid, ms = 3_000) {
  for (const until = Date.now() + ms; Date.now() < until; ) {
    if (!isAlive(pid)) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return !isAlive(pid);
}

/**
 * A fake `oxagen` in a folder of its own. `workspace` is the body of its
 * `workspace current` answer, `attention` of its `attention` one. Each body is
 * shell; `$PIDS` is a file it may record process IDs in.
 */
function fakeCli(home, { workspace, attention }) {
  const bin = join(home, "bin");
  mkdirSync(bin, { recursive: true });
  const pids = join(home, "pids.txt");
  writeFileSync(
    join(bin, "oxagen"),
    `#!/bin/sh\nPIDS='${pids}'\ncase "$1" in\n  workspace) ${workspace} ;;\n  attention) ${attention} ;;\nesac\n`,
    { mode: 0o755 },
  );
  return { bin, pids };
}

const WORKSPACE_JSON = `printf '%s' '{"workspace":"acme/payments","connected":true}'`;
const ATTENTION_JSON = `printf '%s' '{"items":[],"nextCursor":null,"total":3}'`;

test(
  "a process the CLI leaves behind holding its output is ended, and the answer still counts (witness for thread 4942788193)",
  { skip: process.platform === "win32" ? "the fake CLI is a POSIX shell script" : false },
  async () => {
    // The reviewer's reproduction: the CLI starts `sleep 60`, prints its JSON
    // and exits, and the sleep keeps the CLI's stdout open. When the CLI led
    // its own group, Node reaped it at once, the script could not safely
    // signal the group, `close` never fired, the command timed out after
    // CLI_TIMEOUT_MS, and the sleep ran on.
    const { home, cache } = sandbox();
    const { bin, pids } = fakeCli(home, {
      workspace: `sleep 60 & echo $! >> "$PIDS"; ${WORKSPACE_JSON}; exit 0`,
      attention: `${ATTENTION_JSON}; exit 0`,
    });
    const started = Date.now();
    execFileSync(process.execPath, [SCRIPT, "--refresh"], {
      env: { ...env(home), PATH: `${bin}:/usr/bin:/bin` },
      encoding: "utf8",
      timeout: 30_000,
    });
    const tookMs = Date.now() - started;
    const written = JSON.parse(readFileSync(join(cache, "statusline.json"), "utf8"));
    assert.equal(written.reason, "ok", "the CLI's answer is read once it exits, not timed out");
    assert.equal(written.text, "oxagen acme/payments · 3 waiting");
    assert.ok(tookMs < 4_000, `the refresh must not wait out CLI_TIMEOUT_MS, took ${tookMs} ms`);
    const [sleeper] = readFileSync(pids, "utf8").trim().split("\n").map(Number);
    assert.ok(Number.isInteger(sleeper) && sleeper > 0, "the fake CLI recorded the process it left");
    assert.equal(await ends(sleeper), true, "the process the CLI left behind must be ended");
  },
);

test(
  "a CLI that runs past its time is ended with everything it started",
  { skip: process.platform === "win32" ? "the fake CLI is a POSIX shell script" : false },
  async () => {
    const { home, cache } = sandbox();
    const { bin, pids } = fakeCli(home, {
      workspace: `sleep 60 & echo $! >> "$PIDS"; echo $$ >> "$PIDS"; wait`,
      attention: `${ATTENTION_JSON}; exit 0`,
    });
    execFileSync(process.execPath, [SCRIPT, "--refresh"], {
      env: { ...env(home), PATH: `${bin}:/usr/bin:/bin` },
      encoding: "utf8",
      timeout: 30_000,
    });
    const written = JSON.parse(readFileSync(join(cache, "statusline.json"), "utf8"));
    assert.equal(written.reason, "timeout");
    for (const pid of readFileSync(pids, "utf8").trim().split("\n").map(Number)) {
      assert.equal(await ends(pid), true, `process ${pid} must be ended`);
    }
  },
);

test(
  "a CLI's failing exit status still reads as a failure under the group leader",
  { skip: process.platform === "win32" ? "the fake CLI is a POSIX shell script" : false },
  () => {
    const { home, cache } = sandbox();
    const { bin } = fakeCli(home, { workspace: `${WORKSPACE_JSON}; exit 3`, attention: "exit 0" });
    execFileSync(process.execPath, [SCRIPT, "--refresh"], {
      env: { ...env(home), PATH: `${bin}:/usr/bin:/bin` },
      encoding: "utf8",
      timeout: 30_000,
    });
    const written = JSON.parse(readFileSync(join(cache, "statusline.json"), "utf8"));
    assert.equal(written.reason, "workspace-failed", "valid JSON with a non-zero exit is not an answer");
  },
);

test("--with-runtime prints the line, then the Node that runs the script, even when the line is off", () => {
  const { home, cache } = sandbox();
  freshCache(cache);
  assert.equal(run(home, ["--with-runtime"]), `oxagen acme/payments · 3 waiting\n${process.execPath}\n`);
  run(home, ["--off"]);
  assert.equal(run(home, ["--with-runtime"]), `\n${process.execPath}\n`, "an empty first line, so the mod reads no line");
});
