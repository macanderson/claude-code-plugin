# Changelog

All notable changes to the Oxagen Claude Code plugin are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning follows [SemVer](https://semver.org/spec/v2.0.0.html) and tracks
the parent platform release.

## [Unreleased]

## [1.1.0] — 2026-12-14

### Added
- `/oxagen:review-diff [base ref]` checks a branch's commits against the workspace's published steering before a pull request opens.
  - With no base ref, it compares `HEAD` with its merge base with this clone's copy of the remote's default branch, as a pull request does. If you give a base ref, it compares that commit directly with `HEAD`. Uncommitted work is left out.
  - It reads this clone and asks the remote nothing, so it runs no `git fetch` and no `git ls-remote`, and the report says the comparison used this clone's copy of the default branch. Each Git entry in `allowed-tools` is pinned to the flags its step writes, so the pre-approval covers those invocations and nothing else, and it reads the remote URL through a redaction that drops any embedded token before it reaches the session.
  - It judges the `must` and `should` records that reach the repository. It adds the workspace's `match` records whose `applies_to` globs match a changed path, and records whose label or description fits the change. If it can't read the workspace's published files, it uses search instead and says it could not check workspace paths.
  - Organization records come from search. Search returns no globs and caps each call at its own limit, so organization records are never checked by path.
  - The report lists breaks with file and line, then the records the diff can't settle, then how many records the change follows. A record that could cover a file no reviewer could read is never counted as followed. A coverage section names what the review could not check, and keeps the records it found apart from the records it judged. The command changes no file.
- The `oxagen:steering-reviewer` agent, in a new `agents/` folder. `/oxagen:review-diff` hands it the diff and the records, so the judging runs in a fresh context. It reads no file on disk: the only whole files it ever sees are changed files it asked for, read from the commit under review and handed back to it.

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
