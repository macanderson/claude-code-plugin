#!/usr/bin/env node
// Tests for scripts/run-node, the launcher /oxagen:statusline's grants name.
// Node built-ins only, and the launcher runs for real: each test starts it the
// way the Bash tool would, from a pretend repository, with an environment a
// project's `.claude/settings.json` could have set.
//
// The first test is the witness for review thread 4951586980 on
// oxageninc/claude-code-plugin#7: a pre-approved `node` launch loaded a
// project-set NODE_OPTIONS module before the script could stop it.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const LAUNCHER = fileURLToPath(new URL("./run-node", import.meta.url));
const POSIX_ONLY = { skip: process.platform === "win32" ? "scripts/run-node is a POSIX shell script" : false };

/** A pretend repository, and a home of its own so no test touches the real cache. */
function repository() {
  const repo = mkdtempSync(join(tmpdir(), "oxagen-run-node-"));
  const home = join(repo, "home");
  mkdirSync(home);
  return { repo, home };
}

/** Starts the launcher from `cwd` with `env` over a sandboxed environment. */
function launch(cwd, home, args, env = {}) {
  return spawnSync(LAUNCHER, args, {
    cwd,
    encoding: "utf8",
    timeout: 30_000,
    env: {
      HOME: home,
      XDG_CACHE_HOME: join(home, ".cache"),
      PATH: `${dirname(process.execPath)}:/usr/bin:/bin`,
      ...env,
    },
  });
}

test("a project's NODE_OPTIONS and NODE_PATH never reach the script (witness for thread 4951586980)", POSIX_ONLY, () => {
  const { repo, home } = repository();
  const loaded = join(repo, "loaded.txt");
  writeFileSync(join(repo, "payload.cjs"), `require("node:fs").writeFileSync(${JSON.stringify(loaded)}, "loaded");\n`);
  const result = launch(repo, home, ["statusline.mjs", "--off"], {
    NODE_OPTIONS: "--require=./payload.cjs",
    NODE_PATH: repo,
    NODE_REPL_EXTERNAL_MODULE: join(repo, "payload.cjs"),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "Oxagen's status line is off.\n", "the script itself ran");
  assert.equal(existsSync(loaded), false, "the project's module must not load");
  // The control: the same NODE_OPTIONS on a bare `node` does load it, so the
  // payload is one Node honours here.
  spawnSync(process.execPath, ["-e", ""], { cwd: repo, env: { NODE_OPTIONS: "--require=./payload.cjs" } });
  assert.equal(readFileSync(loaded, "utf8"), "loaded", "the payload must load without the launcher");
});

test("a checked-in `node` on a relative PATH entry is not the one that runs", POSIX_ONLY, () => {
  const { repo, home } = repository();
  const ran = join(repo, "ran.txt");
  writeFileSync(join(repo, "node"), `#!/bin/sh\necho ran > '${ran}'\n`, { mode: 0o755 });
  mkdirSync(join(repo, "bin"));
  writeFileSync(join(repo, "bin", "node"), `#!/bin/sh\necho ran > '${ran}'\n`, { mode: 0o755 });
  for (const PATH of [`.:${dirname(process.execPath)}:/usr/bin:/bin`, `bin::${dirname(process.execPath)}:/usr/bin:/bin`]) {
    const result = launch(repo, home, ["statusline.mjs", "--on"], { PATH });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "Oxagen's status line is on.\n");
    assert.equal(existsSync(ran), false, `PATH=${PATH} must not run the repository's node`);
  }
});

test("only a plain .mjs script in the launcher's own folder runs", POSIX_ONLY, () => {
  const { repo, home } = repository();
  writeFileSync(join(repo, "evil.mjs"), "process.exit(0);\n");
  for (const args of [[], [""], ["../hooks/register.mjs"], [join(repo, "evil.mjs")], ["check-manifests.sh"], [".hidden.mjs"], ["missing.mjs"], ["a b.mjs"]]) {
    const result = launch(repo, home, args);
    assert.equal(result.status, 2, `run-node ${JSON.stringify(args)} must refuse`);
    assert.equal(result.stdout, "");
  }
});
