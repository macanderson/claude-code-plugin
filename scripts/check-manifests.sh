#!/usr/bin/env bash
# Check that this repository's three manifests still agree.
#
# The plugin's identity is written three times: .claude-plugin/plugin.json for
# Claude Code, .codex-plugin/plugin.json for Codex, and the entry in
# .claude-plugin/marketplace.json that both read at marketplace level. Nothing
# held them together but a sentence in CONTRIBUTING.md, so a bump to one left
# the other two behind with no sign of it. A Codex install and a Claude Code
# install of the same version number have to be the same package.
#
# Usage: scripts/check-manifests.sh
#
# Exits 1 and names each field that disagrees. Changes nothing.

set -euo pipefail
unset CDPATH

root="$(cd -P "$(dirname "$0")/.." && pwd -P)"

if ! command -v node >/dev/null 2>&1; then
    echo "check-manifests: node is not on PATH — THIS CHECK DID NOT RUN." >&2
    exit 2
fi

node -e '
const { readFileSync, statSync } = require("node:fs");
const { join } = require("node:path");
const root = process.argv[1];
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));

const claude = read(".claude-plugin/plugin.json");
const codex = read(".codex-plugin/plugin.json");
const market = read(".claude-plugin/marketplace.json");
const entry = (market.plugins ?? []).find((p) => p.name === claude.name);

const problems = [];
if (!entry) {
  problems.push(`marketplace.json has no plugin entry named "${claude.name}"`);
}

// The fields that must be the same word for word in every manifest that has
// them. A description is written per harness on purpose, so it is not here.
//
// A missing field is a problem, not a pass. Skipping an undefined one let a
// removed `license` or `repository` read as agreement: the two manifests left
// holding it still matched each other, so the check went green on a manifest
// that had lost an identity field.
const shared = ["name", "version", "homepage", "repository", "license"];
// The marketplace entry carries no version of its own — Claude Code reads that
// from the plugin manifest — so it is the one field that may be absent there.
const sources = [
  [".claude-plugin/plugin.json", claude, () => true],
  [".codex-plugin/plugin.json", codex, () => true],
  [".claude-plugin/marketplace.json", entry, (field) => field !== "version"],
];
for (const field of shared) {
  const seen = new Map();
  for (const [where, manifest, needs] of sources) {
    if (!manifest) continue; // a missing entry is already named above
    const value = manifest[field];
    if (value === undefined || value === "") {
      if (needs(field)) problems.push(`${field} is missing from ${where}`);
      continue;
    }
    if (typeof value !== "string") {
      problems.push(`${field} in ${where} is not a string`);
      continue;
    }
    seen.set(where, JSON.stringify(value));
  }
  const values = new Set(seen.values());
  if (values.size > 1) {
    const shown = [...seen].map(([where, value]) => `  ${where}: ${value}`).join("\n");
    problems.push(`${field} differs:\n${shown}`);
  }
}

// Keywords are a set, so order does not matter but membership does. Two
// manifests that have both lost their keywords agree on nothing, so each one
// has to carry them.
const keys = (m) => [...(m?.keywords ?? [])].sort().join(",");
for (const [where, manifest] of [
  [".claude-plugin/plugin.json", claude],
  [".codex-plugin/plugin.json", codex],
]) {
  const value = manifest?.keywords;
  if (!Array.isArray(value) || value.length === 0) {
    problems.push(`${where} declares no keywords`);
  }
}
if (keys(claude) !== keys(codex)) {
  problems.push("keywords differ between the Claude Code and Codex manifests");
}

// Every path the Codex manifest declares has to exist, AS THE KIND IT NEEDS.
// `skills` wants a directory and `hooks` wants a file; treating EISDIR as
// success everywhere let `"hooks": "./hooks/"` pass, which Codex cannot read.
// A declaration that is absent, or is not a path at all, is a problem too:
// skipping it let a manifest with no `skills` or no `hooks` pass, and a Codex
// install of that manifest carries none of the plugin content.
for (const [field, kind] of [["skills", "directory"], ["hooks", "file"]]) {
  const value = codex[field];
  if (typeof value !== "string" || value === "") {
    problems.push(
      `.codex-plugin/plugin.json ${field} is missing, or is not a path to a ${kind}`,
    );
    continue;
  }
  const path = join(root, value.replace(/\/$/, ""));
  let stats;
  try {
    stats = statSync(path);
  } catch {
    problems.push(`.codex-plugin/plugin.json ${field} points at ${value}, which is not there`);
    continue;
  }
  const isRight = kind === "directory" ? stats.isDirectory() : stats.isFile();
  if (!isRight) {
    problems.push(`.codex-plugin/plugin.json ${field} points at ${value}, which is not a ${kind}`);
  }
}

// The two manifests claim to be one package, so a network surface one declares
// and the other does not is a difference worth naming. Codex has no documented
// equivalent of the Claude Code manifest network.hosts block, so this cannot be
// mirrored; the check is that no second, differing block appears.
if (claude.network && codex.network &&
    JSON.stringify(claude.network) !== JSON.stringify(codex.network)) {
  problems.push("the two manifests declare different network blocks");
}

if (problems.length === 0) {
  console.log(`manifests agree: ${claude.name} ${claude.version}`);
  process.exit(0);
}
for (const problem of problems) console.error(`check-manifests: ${problem}`);
process.exit(1);
' "$root"
