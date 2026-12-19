// The Git grants in `/oxagen:review-diff`, checked against the steps that use
// them and against Git itself. `node --test scripts/*.test.mjs`.
//
// A `Bash(<prefix>:*)` grant matches whatever follows the prefix, flags
// included, so a prompt-injected diff could ask for the pinned `git diff`
// prefix with `--output=<path>` appended and Git would write that file. Each
// grant for `git diff`, `git log`, `git show` and `git ls-tree` ends in
// `--end-of-options`, after which Git refuses any option. These tests keep it
// that way: they fail when a grant loses its `--end-of-options`, when a step
// writes a Git command no grant covers, and when Git accepts an option after
// a grant's prefix.

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { parseFrontMatter } from "./check-commands.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = readFileSync(join(root, "commands/review-diff.md"), "utf8");
const front = /^---\n([\s\S]*?)\n---\n/.exec(text);
const body = text.slice(front[0].length);

/** Split `allowed-tools` on the commas that sit outside parentheses. */
function splitTools(value) {
  const out = [];
  let depth = 0;
  let current = "";
  for (const ch of value) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

const tools = splitTools(parseFrontMatter(front[1]).get("allowed-tools"));
const bashGrants = tools
  .map((tool) => /^Bash\((.*)\)$/.exec(tool)?.[1])
  .filter((grant) => grant !== undefined);
const DIFF_FAMILY = /^git (diff|log|show|ls-tree)\b/;
const wildcardPrefixes = bashGrants
  .filter((grant) => grant.endsWith(":*"))
  .map((grant) => grant.slice(0, -2));
const diffFamilyPrefixes = wildcardPrefixes.filter((p) => DIFF_FAMILY.test(p));

// `<flags>` as section 3 defines it.
const flags = /written `<flags>` below: `([^`]+)`/.exec(body)?.[1];

test("section 3 defines <flags>", () => {
  assert.ok(flags, "no `<flags>` definition found in section 3");
});

test("every diff, log, show and ls-tree grant ends in --end-of-options", () => {
  assert.ok(diffFamilyPrefixes.length > 0, "no diff-family grants found");
  for (const prefix of diffFamilyPrefixes) {
    assert.ok(
      prefix.endsWith(" --end-of-options"),
      `"${prefix}:*" admits any option after its prefix, such as --output=<path>`,
    );
  }
  // An exact grant for these commands would be harmless, but none is expected:
  // every step passes commits, so every grant needs the wildcard.
  for (const grant of bashGrants) {
    if (DIFF_FAMILY.test(grant)) assert.ok(grant.endsWith(":*"), grant);
  }
});

test("every diff, log, show and ls-tree command a step writes is covered by a grant", () => {
  const written = [...body.matchAll(/`(git (?:diff|log|show|ls-tree) [^`]*)`/g)].map(
    (m) => m[1].replaceAll("<flags>", flags),
  );
  assert.ok(written.length > 0, "no step writes a diff-family command");
  for (const command of written) {
    const covered = diffFamilyPrefixes.some((prefix) => command.startsWith(`${prefix} `));
    assert.ok(covered, `no grant covers \`${command}\`, so the step would ask the person`);
  }
});

test("Git refuses an option after each grant's prefix and writes nothing", (t) => {
  const git = spawnSync("git", ["--version"]);
  if (git.status !== 0) {
    t.skip("git is not installed");
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), "review-diff-grants-"));
  try {
    const run = (...args) =>
      execFileSync("git", args, {
        cwd: dir,
        env: {
          ...process.env,
          GIT_CONFIG_GLOBAL: "/dev/null",
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_AUTHOR_NAME: "t",
          GIT_AUTHOR_EMAIL: "t@example.com",
          GIT_COMMITTER_NAME: "t",
          GIT_COMMITTER_EMAIL: "t@example.com",
        },
        encoding: "utf8",
      }).trim();
    run("init", "-q");
    writeFileSync(join(dir, "a.txt"), "one\n");
    run("add", "a.txt");
    run("commit", "-qm", "one");
    writeFileSync(join(dir, "a.txt"), "one\ntwo\n");
    run("commit", "-qam", "two");
    const base = run("rev-parse", "HEAD~1");
    const head = run("rev-parse", "HEAD");

    for (const prefix of diffFamilyPrefixes) {
      const words = prefix.split(" ").slice(1);
      const operands = {
        diff: [base, head],
        log: [`${base}..${head}`],
        show: [`${head}:a.txt`],
        "ls-tree": [head],
      }[words[0]];
      // The grant's prefix as written works.
      const ok = spawnSync("git", [...words, ...operands], { cwd: dir });
      assert.equal(ok.status, 0, `\`${prefix} ${operands.join(" ")}\` failed: ${ok.stderr}`);
      // Any option after it, in either position, is refused before Git writes.
      for (const at of ["before", "after"]) {
        const target = join(dir, `written-${at}`);
        const extra = `--output=${target}`;
        const args = at === "before" ? [...words, extra, ...operands] : [...words, ...operands, extra];
        const bad = spawnSync("git", args, { cwd: dir });
        assert.equal(existsSync(target), false, `\`git ${args.join(" ")}\` wrote ${target}`);
        // `git ls-tree` reads a word after its commit as a path, so there the
        // option is not refused but matches nothing; every other command stops.
        if (words[0] !== "ls-tree" || at === "before") {
          assert.notEqual(bad.status, 0, `\`git ${args.join(" ")}\` was accepted`);
        }
      }
      if (words[0] === "ls-tree") {
        // An ls-tree option after the commit is a path, not a format.
        const shown = spawnSync("git", [...words, ...operands, "--format=INJECTED"], {
          cwd: dir,
          encoding: "utf8",
        });
        assert.equal(shown.stdout.includes("INJECTED"), false, "ls-tree applied an option after the commit");
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
