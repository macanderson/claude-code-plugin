// The front-matter parser's own tests. `node --test scripts/*.test.mjs`.

import test from "node:test";
import assert from "node:assert/strict";

import { parseFrontMatter } from "./check-commands.mjs";

test("reads a flat block of scalars", () => {
  const fields = parseFrontMatter(
    [
      "# a comment",
      'description: "One line that says what the command does."',
      'argument-hint: "<argument>"',
      "",
      "allowed-tools: mcp__oxagen__list_work",
    ].join("\n"),
  );
  assert.equal(fields.get("description"), "One line that says what the command does.");
  assert.equal(fields.get("argument-hint"), "<argument>");
  assert.equal(fields.get("allowed-tools"), "mcp__oxagen__list_work");
});

test("refuses a quote that is never closed", () => {
  // The shape the old delimiter-and-regex check passed: it matched
  // `description: "` and never asked whether the value ended.
  assert.throws(
    () => parseFrontMatter('description: "One line that says'),
    /does not close/,
  );
});

test("refuses an unquoted value holding a colon", () => {
  assert.throws(
    () => parseFrontMatter("description: Ask stella: a question"),
    /unquoted and holds a colon/,
  );
});

test("refuses a tab, a nested mapping and a list", () => {
  assert.throws(() => parseFrontMatter("description:\t\"a\""), /tab/);
  assert.throws(
    () => parseFrontMatter(['description: "a"', '  displayName: "Oxagen"'].join("\n")),
    /continues a nested value/,
  );
  assert.throws(() => parseFrontMatter("allowed-tools: - Bash"), /opens a block or a list/);
});

test("refuses a repeated key and a key with no value", () => {
  assert.throws(
    () => parseFrontMatter(['description: "a"', 'description: "b"'].join("\n")),
    /set twice/,
  );
  assert.throws(() => parseFrontMatter("description:"), /has no value/);
});
