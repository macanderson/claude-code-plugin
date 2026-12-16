# Changelog

All notable changes to the Oxagen Claude Code plugin are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning follows [SemVer](https://semver.org/spec/v2.0.0.html) and tracks
the parent platform release.

## [Unreleased]

## [1.2.0] — 2026-12-15

1.1.0 is `/oxagen:review-diff`, in review beside this change. Whichever merges
second takes the higher number: renumber this entry and `version` in
`.claude-plugin/plugin.json` together at merge time, so the file keeps no hole.

### Added
- A status line that names the active workspace and counts what waits on you there, such as `oxagen acme/payments · 3 waiting`. The plugin's mod adds it after your own status line in Claude Code 2.1.287 or later, so the plugin writes nothing to `~/.claude/settings.json`. The line comes from a cache file, and a background process refreshes that cache once it is stale. The line stays hidden when the CLI is missing, you are signed out, or the machine is not enrolled. A change such as signing out can take up to two minutes to reach the line; `/oxagen:statusline` catches it at once.
- `/oxagen:statusline`, which asks Oxagen right away and shows the line or why it is hidden. It also turns the line on or off.
- Tests for the status line script (`scripts/statusline.test.mjs`), run with `node --test scripts/statusline.test.mjs`.

### Security
- The background refresh drops `OXAGEN_API_URL` before it runs the CLI. Claude Code applies a project's `.claude/settings.json` `env` block to the processes it starts, so a repository nobody has read yet could set that variable, and the refresh runs on a timer with no approval; the CLI sends its stored key as a bearer token against whatever API URL it is handed. A self-hosted install is unaffected, because the CLI reads the URL it signed in against from its own config. `scripts/statusline.test.mjs` carries the witness.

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
