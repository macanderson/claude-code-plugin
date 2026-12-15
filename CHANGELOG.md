# Changelog

All notable changes to the Oxagen Claude Code plugin are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning follows [SemVer](https://semver.org/spec/v2.0.0.html) and tracks
the parent platform release.

## [Unreleased]

### Added
- A Codex manifest, `.codex-plugin/plugin.json`, so Codex installs the skills from this repository with `codex plugin marketplace add macanderson/claude-code-plugin`. It points Codex at `hooks/codex-hooks.json`, and its empty `commands` list keeps Codex from turning the Claude Code commands into skills.
- `scripts/sync-cursor-plugin.sh`, which copies the skills and `hooks/session-start` into the Oxagen plugin for Cursor. `--check` only compares.

### Changed
- The `oxagen-setup` skill enrolls the harness it runs in: Claude Code, Codex, Cursor or Stella. It says where each one's MCP server goes and how to load it.
- The `oxagen` skill says its command table is for Claude Code, and names the skill to use where the commands don't exist.
- `hooks/session-start` takes the harness name from its hooks file. It checks that harness's MCP config for the `oxagen` server, and prints the output shape that harness reads.

## [1.0.0] — 2026-12-14

1.0 rebuilds the plugin for Oxagen as it is today: agent governance, steering, work and cloud sandboxes. It replaces the plugin for Oxagen's earlier knowledge-graph product.

### Added
- `/oxagen:setup` and `/oxagen:doctor`. Setup installs the `oxagen` CLI, signs in and enrolls the machine with `oxagen agent enroll`. Doctor checks each part and says how to fix it.
- Queue commands: `/oxagen:queue`, `/oxagen:work`, `/oxagen:pick-up`, `/oxagen:file-work`, `/oxagen:answer` and `/oxagen:send`.
- `/oxagen:ask-stella`, which takes a turn with stella, Oxagen's in-app agent, and can resume a conversation started in the app.
- Steering commands: `/oxagen:steering`, `/oxagen:new-record`, `/oxagen:import-rules`, `/oxagen:remember` and `/oxagen:wrap-up`.
- Cloud sandbox commands: `/oxagen:sandbox-template`, `/oxagen:sandbox-run` and `/oxagen:handoff`.
- `/oxagen:run` and `/oxagen:spend`.
- `/oxagen:workspace`.
- Skills: `oxagen`, `oxagen-setup`, `steering-records` and `sandbox-templates`.

### Changed
- The SessionStart hook no longer injects a routing policy into every session. On a machine that is not enrolled, it adds two sentences pointing to `/oxagen:setup`. On an enrolled machine it prints nothing, because enrollment's own hooks load the workspace's steering.
- The manifests point to oxagen.sh, docs.oxagen.sh and this repository.

### Removed
- `.mcp.json` and its `mcp.oxagen.ai` server. Enrollment writes Oxagen's MCP server, and steering only answers through that entry. The `OXAGEN_MCP_TOKEN` variable and `~/.claude/oxagen.local.json` are no longer read.
- The 42 knowledge-graph, memory, CI and claim commands, and the `using-oxagen`, `oxagen-tool-reference` and `dogfooding` skills. The tools they called no longer exist.

## [0.21.6] — 2026-05-12

### Added
- `ontology.symbol_context` MCP registration; `/oxagen:symbol-context`
  command will route here in a follow-up.
- `code.read_symbol` `context_lines` parameter (default 5, range 0–200)
  via PR #608.

## [0.21.0] — 2026-05-01

- Initial public release of the Claude Code plugin from the platform
  monorepo. 40+ slash commands across discovery, traversal, history,
  tests, CI, security, memory, and coordination surfaces.
