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
const { readFileSync } = require("node:fs");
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
const shared = ["name", "version", "homepage", "repository", "license"];
for (const field of shared) {
  const seen = new Map();
  for (const [where, manifest] of [
    [".claude-plugin/plugin.json", claude],
    [".codex-plugin/plugin.json", codex],
    [".claude-plugin/marketplace.json", entry],
  ]) {
    if (!manifest || manifest[field] === undefined) continue;
    seen.set(where, JSON.stringify(manifest[field]));
  }
  const values = new Set(seen.values());
  if (values.size > 1) {
    const shown = [...seen].map(([where, value]) => `  ${where}: ${value}`).join("\n");
    problems.push(`${field} differs:\n${shown}`);
  }
}

// Keywords are a set, so order does not matter but membership does.
const keys = (m) => [...(m?.keywords ?? [])].sort().join(",");
if (keys(claude) !== keys(codex)) {
  problems.push("keywords differ between the Claude Code and Codex manifests");
}

// Every path the Codex manifest declares has to exist.
for (const field of ["skills", "hooks"]) {
  const value = codex[field];
  if (typeof value !== "string") continue;
  try {
    readFileSync(join(root, value.replace(/\/$/, "")));
  } catch (error) {
    if (error.code === "EISDIR") continue;
    problems.push(`.codex-plugin/plugin.json ${field} points at ${value}, which is not there`);
  }
}

if (problems.length === 0) {
  console.log(`manifests agree: ${claude.name} ${claude.version}`);
  process.exit(0);
}
for (const problem of problems) console.error(`check-manifests: ${problem}`);
process.exit(1);
' "$root"
