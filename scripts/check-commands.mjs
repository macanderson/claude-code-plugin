// Check that every command's front matter parses and names a description.
//
// Usage: node scripts/check-commands.mjs [commands directory]
//
// Exits 1 and names each file that is wrong. Changes nothing.
//
// Front matter that Claude Code cannot load takes the command with it, and the
// break is silent: the command simply does not appear. A check that only
// matched the `---` delimiters and a quoted `description:` line passed a file
// whose front matter was not YAML at all, so this parses the block instead.
//
// Node ships no YAML parser and this repository's workflow installs nothing, so
// this reads the one shape a command's front matter is allowed to take: a flat
// block of `key: value` scalars, one per line, blank lines and `#` comments
// allowed. Anything richer — a nested mapping, a list, a multi-line scalar, a
// tab — fails rather than being guessed at. That is narrower than YAML and
// deliberately so: a command whose front matter needs more than this should
// fail the check and be discussed, not be loaded by halves.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const KEY = /^([A-Za-z][A-Za-z0-9_-]*):(?:[ \t]+(.*))?$/;

/**
 * Parse a front-matter block. Returns the keys it holds, or throws with the
 * line that stopped it.
 */
export function parseFrontMatter(block) {
  const seen = new Map();
  const lines = block.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const where = `line ${i + 1}`;
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (line.includes("\t")) {
      throw new Error(`${where}: a tab — YAML forbids tabs for indentation`);
    }
    if (line !== line.trimStart()) {
      throw new Error(`${where}: indented, so it continues a nested value`);
    }
    const m = KEY.exec(line);
    if (!m) throw new Error(`${where}: not a "key: value" line`);
    const [, key, rawValue] = m;
    if (seen.has(key)) throw new Error(`${where}: "${key}" is set twice`);
    const value = (rawValue ?? "").trim();
    if (value === "") throw new Error(`${where}: "${key}" has no value`);
    if (value === "|" || value === ">" || value.startsWith("- ")) {
      throw new Error(`${where}: "${key}" opens a block or a list`);
    }
    if (value.startsWith('"')) {
      try {
        seen.set(key, JSON.parse(value));
      } catch {
        throw new Error(`${where}: "${key}" opens a quote it does not close`);
      }
      continue;
    }
    if (value.startsWith("'")) {
      if (value.length < 2 || !value.endsWith("'")) {
        throw new Error(`${where}: "${key}" opens a quote it does not close`);
      }
      seen.set(key, value.slice(1, -1).replaceAll("''", "'"));
      continue;
    }
    // An unquoted scalar holding ": " is two mappings to YAML, which is the
    // break CONTRIBUTING.md warns about for a description.
    if (/:\s/.test(value)) {
      throw new Error(`${where}: "${key}" is unquoted and holds a colon`);
    }
    seen.set(key, value);
  }
  return seen;
}

function main(dir) {
  let bad = 0;
  let checked = 0;
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith(".md")) continue;
    checked++;
    const text = readFileSync(join(dir, name), "utf8");
    const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
    if (!m) {
      console.error(`${name}: no front matter`);
      bad++;
      continue;
    }
    let fields;
    try {
      fields = parseFrontMatter(m[1]);
    } catch (error) {
      console.error(`${name}: front matter does not parse — ${error.message}`);
      bad++;
      continue;
    }
    const description = fields.get("description");
    if (typeof description !== "string" || description === "") {
      console.error(`${name}: description is missing`);
      bad++;
      continue;
    }
    // Quoting is what keeps a colon in a description from splitting the line,
    // so it is asked for even where the value would survive unquoted.
    if (!/^description:\s*"/m.test(m[1])) {
      console.error(`${name}: description is not quoted`);
      bad++;
    }
  }
  if (bad) process.exit(1);
  console.log(`every command's front matter parses: ${checked} checked`);
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv[2] ?? "commands");
}
