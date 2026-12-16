# Changelog

All notable changes to the Oxagen Claude Code plugin are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning follows [SemVer](https://semver.org/spec/v2.0.0.html) and tracks
the parent platform release.

## [Unreleased]

## [1.3.0] — 2026-12-14

This entry's version assumes 1.1.0 and 1.2.0 land before it. Renumber it at
merge time if it lands first, so the file keeps no holes.

### Added
- `/oxagen:watch-run` watches one cloud sandbox run in the background. The new `scripts/watch-run` reads the run every 30 seconds with the `oxagen` CLI. Claude Code wakes the session when the run ends, pauses, asks a question, waits for a tool-call approval or waits on its model accounts. The watch stops after 4 hours. The session makes no model calls while it waits.
  - Each cycle costs one `oxagen sandbox show` and, every other cycle, two `oxagen mcp call` reads. A four-hour watch runs about 460 cycles — the real cycle is a little over the 30-second interval, because the watchdog's one-second sleep granularity composes with it — so about 460 `sandbox show` starts plus about 460 `mcp call` starts: roughly 920 CLI starts and 920 API reads per watch.
  - Every read is bounded, so a wedged socket cannot hold the watch past its deadline, and a failed read says what it said rather than `Last error: none`.
  - A usage-limit wait that clears before the deadline keeps the watch going rather than waking you to say nothing is needed.

### Changed
- `/oxagen:sandbox-run` and `/oxagen:handoff` offer `/oxagen:watch-run` after a launch.
- `plugin.json` lists `mcp.oxagen.sh`, which the watch script reaches through `oxagen mcp call`.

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
