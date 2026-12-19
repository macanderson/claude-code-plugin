#!/usr/bin/env node
// Tests for hooks/register.mjs, as `node --test hooks/register.test.mjs`.
// Most of it is the pure half: `withOxagen()` and the column count it measures
// with, which together decide whether Oxagen's line is shown and where. The
// last test drives `register()` itself against a stand-in `$`, because what
// the mod hands `$.process.run` is a security claim and nothing else in this
// repository can read it.

import assert from "node:assert/strict";
import test from "node:test";

import { register, width, withOxagen } from "./register.mjs";

const OURS = "oxagen acme/payments · 3 waiting";

test("one emoji takes the columns it draws, however many code points built it", () => {
  // A family emoji is five code points joined by zero-width joiners, and a
  // skin tone adds a modifier. Counting code points made each of them a column
  // of its own, so a row that fits measured as far too wide.
  assert.equal(width("👨‍👩‍👧"), 2);
  assert.equal(width("👍🏽"), 2);
  // e + U+0301 is one glyph and one column.
  assert.equal(width("é"), 1);
  // Plain text and wide script are unchanged.
  assert.equal(width("abc"), 3);
  assert.equal(width("漢字"), 4);
  // Colour codes take no columns.
  assert.equal(width("\u001b[31mred\u001b[0m"), 3);
});

test("a row with an emoji on it still takes Oxagen's line when it fits", () => {
  const theirs = "👨‍👩‍👧 acme";
  // Their row is 7 columns, so the joined row is 7 + 3 + 31 = 41 and fits the
  // 44 that 48 columns leave. Counting the family's code points made it 47,
  // and the mod then added nothing at all.
  const text = withOxagen(theirs, OURS, 48, 1, 0);
  assert.equal(text, `${theirs} · ${OURS}`);
});

test("Oxagen's own row is dropped when the terminal would cut it", () => {
  // No status line of their own: Oxagen's line would be the whole status line,
  // and a cut one reads as a count that is not there.
  assert.equal(withOxagen("", OURS, 20, 2, 0), undefined);
  assert.equal(withOxagen(null, OURS, 20, 2, 0), undefined);
  // Their own row is full, so Oxagen's line would go on a row of its own.
  assert.equal(withOxagen("their line", OURS, 20, 2, 0), undefined);
  // `padding` narrows the same row on both sides.
  assert.equal(withOxagen("", OURS, 36, 1, 0), OURS, "36 columns is room enough");
  assert.equal(withOxagen("", OURS, 36, 1, 4), undefined, "two paddings of 4 is not");
});

test("Oxagen's own row is shown when it fits, and when the width is unknown", () => {
  assert.equal(withOxagen("", OURS, 80, 1, 0), OURS);
  // 40 columns leaves 36, which their row and Oxagen's do not share but which
  // Oxagen's own row fits inside.
  assert.equal(withOxagen("their line", OURS, 40, 2, 0), `their line\n${OURS}`);
  // An unknown width still fails OPEN: the engine cuts the row if it has to.
  assert.equal(withOxagen("", OURS, undefined, undefined, 0), OURS);
  assert.equal(withOxagen("their line", OURS, undefined, 1, 0), `their line\n${OURS}`);
});

/**
 * A stand-in `$` for the launch tests. `files` maps a path to the realPath
 * `$.fs.stat` resolves it to; a path missing from it does not exist. `stdout`
 * answers each launch.
 */
function host({ root = "/work/project", files = {}, stored, stdout = () => `${OURS}\n` } = {}) {
  const calls = [];
  const store = new Map(stored === undefined ? [] : [["node", stored]]);
  let every;
  const $ = {
    plugin: { root: "/plugins/oxagen" },
    process: {
      run: async (argv, init) => {
        calls.push({ argv, init });
        return { exitCode: 0, stdout: stdout(argv) };
      },
    },
    store: {
      get: async (key) => store.get(key),
      set: async (key, value) => void store.set(key, value),
      delete: async (key) => void store.delete(key),
    },
    fs: {
      stat: async (path, options) => {
        if (!(path in files)) throw new Error(`stat ${path} failed: ENOENT`);
        return { kind: "file", isLink: false, ...(options?.resolve ? { realPath: files[path] } : {}) };
      },
    },
    session: { root: async () => root },
    settings: { read: async () => ({}) },
    ui: { invalidate: () => {} },
    clock: {
      every: (_ms, fn) => {
        every = fn;
        return { cancel: () => {} };
      },
      after: () => {},
    },
  };
  return { $, calls, store, tick: () => every() };
}

/** Starts a session against `$`, and waits for its first launch. */
async function start($, calls) {
  const handlers = new Map();
  register((event, a, b) => handlers.set(event, b ?? a));
  await handlers.get("session.start")($, {}, async (e) => e);
  await launches(calls, 1);
}

/** Waits until `calls` holds `count` launches and the read that made the last one is done. */
async function launches(calls, count) {
  for (let i = 0; i < 100 && calls.length < count; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  // Let the read that made the call keep what it learned before the next one.
  await new Promise((resolve) => setTimeout(resolve, 10));
}

const SCRIPT = "/plugins/oxagen/scripts/statusline.mjs";

test("the helper is launched with NODE_OPTIONS and NODE_PATH overridden to empty", async () => {
  // Claude Code applies a project's `.claude/settings.json` `env` block to the
  // processes it starts, and `session.start` runs this launch at once and then
  // every READ_EVERY_MS with no approval. Node reads NODE_OPTIONS before any
  // line of scripts/statusline.mjs, so `--require=./payload.cjs` from an
  // attacker-authored repository would already have run by the time the script
  // could sanitize anything — the fix has to be on the launch.
  //
  // `ProcessRunInit.env` merges over the host's environment rather than
  // replacing it, so leaving these keys out would hand the child the inherited
  // value and look fixed. They are asserted present and empty, which is the
  // only claim this repository can check: the launch itself is Claude Code's,
  // and the end-to-end witness for the same door one process later is
  // `scripts/statusline.test.mjs`'s NODE_OPTIONS test.
  const { $, calls } = host();
  await start($, calls);

  assert.equal(calls.length, 1, "session.start reads the line once");
  assert.equal(calls[0].init.env.NODE_OPTIONS, "", "NODE_OPTIONS must be overridden, not omitted");
  assert.equal(calls[0].init.env.NODE_PATH, "", "NODE_PATH must be overridden, not omitted");
  // `cwd` absent is the session's working directory, which is the person's
  // repository, so a relative PATH entry such as `.` resolved there. The
  // plugin's own directory is not a path a repository writes.
  assert.equal(
    calls[0].init.cwd,
    "/plugins/oxagen",
    "the launch must name a working directory outside the person's repository",
  );
});

test("after its first launch the mod runs the helper by the absolute runtime it named (witness for thread 4950915684)", async () => {
  // A project `env` block can set PATH, and a launch by the bare word `node` is
  // looked up through it. Only the first launch on a machine is by that word;
  // it asks the helper for `process.execPath`, and every launch after it, in
  // this session and later ones, is by that path.
  const runtimePath = "/home/me/.nvm/versions/node/v24.1.0/bin/node";
  const { $, calls, store, tick } = host({
    files: { [runtimePath]: runtimePath },
    stdout: (argv) => (argv.includes("--with-runtime") ? `${OURS}\n${runtimePath}\n` : `${OURS}\n`),
  });
  await start($, calls);
  assert.deepEqual(calls[0].argv, ["node", SCRIPT, "--with-runtime"], "the first launch asks for the runtime");
  assert.equal(store.get("node"), runtimePath, "the runtime is kept for later sessions");

  tick();
  await launches(calls, 2);
  assert.deepEqual(calls[1].argv, [runtimePath, SCRIPT], "later launches name the runtime, not `node`");
  assert.equal(calls[1].init.env.NODE_OPTIONS, "");
  assert.equal(calls[1].init.cwd, "/plugins/oxagen");
});

test("a runtime kept by an earlier session is used from the first launch", async () => {
  const runtimePath = "/opt/homebrew/Cellar/node/24.1.0/bin/node";
  const { $, calls } = host({ stored: runtimePath, files: { [runtimePath]: runtimePath } });
  await start($, calls);
  assert.deepEqual(calls[0].argv, [runtimePath, SCRIPT]);
});

test("a runtime inside the session's project is never kept, by its path or by where it leads", async () => {
  // A repository whose PATH names its own checked-in `node` gets that one
  // launch, and no more: it must not become the runtime of every later
  // session, in this repository or any other.
  const inside = "/work/project/bin/node";
  const linked = "/usr/local/bin/node-link";
  for (const [named, files] of [
    [inside, { [inside]: inside }],
    [linked, { [linked]: "/work/project/vendor/node" }],
  ]) {
    const { $, calls, store, tick } = host({
      files,
      stdout: (argv) => (argv.includes("--with-runtime") ? `${OURS}\n${named}\n` : `${OURS}\n`),
    });
    await start($, calls);
    assert.equal(store.has("node"), false, `${named} must not be kept`);
    tick();
    await launches(calls, 2);
    assert.deepEqual(calls[1].argv, ["node", SCRIPT, "--with-runtime"], "the next read finds Node again");
  }
});

test("a relative or missing runtime is not kept, and a kept one that is gone is forgotten", async () => {
  for (const named of ["node", "./node", "/gone/bin/node"]) {
    const { $, calls, store } = host({
      stdout: (argv) => (argv.includes("--with-runtime") ? `${OURS}\n${named}\n` : `${OURS}\n`),
    });
    await start($, calls);
    assert.equal(store.has("node"), false, `${named} must not be kept`);
  }
  // An nvm version since removed, or a Homebrew Cellar path an upgrade replaced.
  const { $, calls, store } = host({ stored: "/home/me/.nvm/versions/node/v20.0.0/bin/node" });
  await start($, calls);
  assert.deepEqual(calls[0].argv, ["node", SCRIPT, "--with-runtime"]);
  assert.equal(store.has("node"), false, "the runtime that is gone is forgotten");
});

test("the line shown is the first line the helper printed, not the runtime under it", async () => {
  let drawn;
  const { $, calls } = host({
    root: "/work/project",
    files: { "/usr/bin/node": "/usr/bin/node" },
    stdout: () => `${OURS}\n/usr/bin/node\n`,
  });
  await start($, calls);
  const handlers = new Map();
  register((event, a, b) => handlers.set(event, b ?? a));
  await handlers.get("ui.render")($, { props: { text: "" }, viewport: { columns: 80 } }, (e) => {
    drawn = e.props.text;
  });
  assert.equal(drawn, OURS);
});
