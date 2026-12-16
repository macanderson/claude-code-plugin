#!/usr/bin/env node
// Tests for the pure half of hooks/register.mjs, as
// `node --test hooks/register.test.mjs`. The mod's hooks need Claude Code's
// `$`, so what is tested here is what decides whether Oxagen's line is shown
// and where: `withOxagen()` and the column count it measures with.

import assert from "node:assert/strict";
import test from "node:test";

import { width, withOxagen } from "./register.mjs";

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
