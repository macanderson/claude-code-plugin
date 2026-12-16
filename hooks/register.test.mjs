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
  const calls = [];
  const $ = {
    plugin: { root: "/plugins/oxagen" },
    process: {
      run: async (argv, init) => {
        calls.push({ argv, init });
        return { exitCode: 0, stdout: "oxagen acme/payments · 3 waiting\n" };
      },
    },
    settings: { read: async () => ({}) },
    ui: { invalidate: () => {} },
    clock: { every: () => ({ cancel: () => {} }), after: () => {} },
  };
  const handlers = new Map();
  register((event, a, b) => handlers.set(event, b ?? a));

  await handlers.get("session.start")($, {}, async (e) => e);
  // session.start does not await the first read, so wait for the call it made.
  for (let i = 0; i < 100 && calls.length === 0; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  assert.equal(calls.length, 1, "session.start reads the line once");
  assert.deepEqual(calls[0].argv, ["node", "/plugins/oxagen/scripts/statusline.mjs"]);
  assert.equal(calls[0].init.env.NODE_OPTIONS, "", "NODE_OPTIONS must be overridden, not omitted");
  assert.equal(calls[0].init.env.NODE_PATH, "", "NODE_PATH must be overridden, not omitted");
  // `cwd` absent is the session's working directory, which is the person's
  // repository, and `argv[0]` is a bare word the host resolves through PATH —
  // so a project `env` block setting `PATH=.` ran a checked-in `node` from that
  // repository. The plugin's own directory is not a path a repository writes.
  assert.equal(
    calls[0].init.cwd,
    "/plugins/oxagen",
    "the launch must name a working directory outside the person's repository",
  );
});
