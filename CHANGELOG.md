# Changelog

All notable changes to the Oxagen Claude Code plugin are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning follows [SemVer](https://semver.org/spec/v2.0.0.html) and tracks
the parent platform release.

## [Unreleased]

### Added
- A Codex manifest, `.codex-plugin/plugin.json`, so Codex can install the skills from this repository. `codex plugin marketplace add macanderson/claude-code-plugin` adds the marketplace, and the plugin is installed from `/plugins` in a session or the ChatGPT desktop app's Plugins tab. The manifest points Codex at `hooks/codex-hooks.json`, and declares `skills` as `./skills/`, which is the only place Codex finds them.
- `scripts/sync-cursor-plugin.sh`, which copies the skills and `hooks/session-start` into the Oxagen plugin for Cursor. `--check` only compares. It needs a checkout of macanderson/cursor-plugin#3, which is open and unmerged: `main` there is still the 0.x plugin and carries no `.cursor-plugin/plugin.json` named `oxagen`.
- `scripts/check-manifests.sh`, which holds `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json` and the `.claude-plugin/marketplace.json` entry to the same name, version, homepage, repository, license and keywords. Nothing held them together but a sentence in CONTRIBUTING.md.

This work has no version of its own yet: both manifests still read 1.0.0, so a Codex install of 1.0.0 would not be Claude Code's released 1.0.0. Give it a number at merge time and bump both manifests together — `scripts/check-manifests.sh` fails if one moves without the other.

### Changed
- The `oxagen-setup` skill enrolls the harness it runs in: Claude Code, Codex, Cursor or Stella. It says where each one's MCP server goes and how to load it.
- The `oxagen` skill says its command table is for Claude Code, and names the skill to use where the commands don't exist.
- `hooks/session-start` takes the harness name from its hooks file. It checks that harness's MCP config for an `oxagen` server that enrollment wrote, one that starts Oxagen's local shim or dials this machine. A hand-added server for the hosted `mcp.oxagen.sh`, or the 0.x `mcp.oxagen.ai`, no longer counts as enrolled. It prints the output shape that harness reads.
- The setup skill and `/oxagen:setup` check the sign-in with `oxagen workspace list`, which asks the server, sign in with `oxagen login --browser`, expect `oxagen agent status` to exit 1 before enrollment, ask before they enroll, and skip sign-in when the person has a one-time token. They point to **Organization → API keys** for a key.
- `/oxagen:doctor` no longer says a status run writes every missing MCP entry. It writes one only on a machine enrolled before the harness got one.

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
