# Changelog

All notable changes to the Oxagen Claude Code plugin are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning follows [SemVer](https://semver.org/spec/v2.0.0.html) and tracks
the parent platform release.

## [Unreleased]

## [1.6.0] — 2026-12-16

`main` is at 1.5.1, so this entry takes the next minor above it. 1.1.0 through
1.3.0 are unused. The status line in #7 holds 1.7.0, so if that lands first,
renumber this entry and `version` in both manifests together;
`scripts/check-manifests.sh` fails if one manifest moves without the other, and
the `guards` workflow fails a version older than the base branch's.

### Added
- `/oxagen:review-diff [base ref]` checks a branch's commits against the workspace's published steering before a pull request opens.
  - With no base ref, it compares `HEAD` with its merge base with this clone's copy of the remote's default branch, as a pull request does. If you give a base ref, it compares that commit directly with `HEAD`. Uncommitted work is left out.
  - It reads this clone and asks the remote nothing, so it runs no `git fetch` and no `git ls-remote`, and the report says the comparison used this clone's copy of the default branch. Each Git entry in `allowed-tools` is pinned to the flags its step writes, so the pre-approval covers those invocations and nothing else. The `git diff`, `git log`, `git show` and `git ls-tree` entries end in `--end-of-options`, so Git itself refuses any option added after the pinned flags, such as `--output=<path>`, before it reads or writes anything. It needs Git 2.24 or later. It reads the remote URL through a redaction that drops any embedded token before it reaches the session.
  - It judges the `must` and `should` records that reach the repository. It adds the workspace's `match` records whose `applies_to` globs match a changed path, and records whose label or description fits the change. If it can't read the workspace's published files, it uses search instead and says it could not check workspace paths.
  - Organization records come from search. Search returns no globs and caps each call at its own limit, so organization records are never checked by path.
  - The report lists breaks with file and line, then the records the diff can't settle, then how many records the change follows. A record that could cover a file no reviewer could read is never counted as followed. A coverage section names what the review could not check, and keeps the records it found apart from the records it judged. The command changes no file.
- The `oxagen:steering-reviewer` agent, in a new `agents/` folder. `/oxagen:review-diff` hands it the diff and the records, so the judging runs in a fresh context. It reads no file on disk: the only whole files it ever sees are changed files it asked for, read from the commit under review and handed back to it.

## [1.5.1] — 2026-12-18

### Changed
- The plugin moved to Oxagen's organization: it now lives at
  `oxageninc/claude-code-plugin`. Add the marketplace with
  `/plugin marketplace add oxageninc/claude-code-plugin` (Claude Code) or
  `codex plugin marketplace add oxageninc/claude-code-plugin` (Codex).
  GitHub redirects the URLs of the old home under Mac's personal account, so existing
  installs keep working. `repository` in both manifests and the marketplace
  entry, and the links in `README.md` and `CONTRIBUTING.md`, name the new home.

## [1.5.0] — 2026-12-16

`main` is at 1.4.0, so this entry takes the next minor above it. 1.1.0, 1.2.0
and 1.3.0 are unused: 1.4.0 landed first and kept its number, and
`/oxagen:review-diff` and the status line are still in review. Renumber this
entry and `version` in both manifests together if either lands before this one;
`scripts/check-manifests.sh` fails if one manifest moves without the other.

### Added
- `/oxagen:watch-run` watches one cloud sandbox run in the background. The new `scripts/watch-run` reads the run every 30 seconds with the `oxagen` CLI. Claude Code wakes the session when the run ends, pauses, asks a question, waits for a tool-call approval or waits on its model accounts. The watch stops after 4 hours. The session makes no model calls while it waits.
  - Each cycle costs one `oxagen sandbox show` and, every other cycle, two `oxagen mcp call` reads. A four-hour watch runs about 460 cycles — the real cycle is a little over the 30-second interval, because the watchdog's one-second sleep granularity composes with it — so about 460 `sandbox show` starts plus about 460 `mcp call` starts: roughly 920 CLI starts and 920 API reads per watch.
  - Every read is bounded, so a wedged socket cannot hold the watch past its deadline, and a failed read says what it said rather than `Last error: none`.
  - A usage-limit wait that clears before the deadline keeps the watch going rather than waking you to say nothing is needed.

### Changed
- `/oxagen:sandbox-run` and `/oxagen:handoff` offer `/oxagen:watch-run` after a launch.
- `plugin.json` lists `mcp.oxagen.sh`, which the watch script reaches through `oxagen mcp call`.
## [1.4.0] — 2026-12-16

1.1.0, 1.2.0 and 1.3.0 are `/oxagen:review-diff`, the status line and
`/oxagen:watch-run`, each in review beside this change. The four take the next
four minors in whatever order they merge, so whichever lands out of order
renumbers this entry and `version` in both manifests together at merge time;
`scripts/check-manifests.sh` fails if one manifest moves without the other.

### Added
- A Codex manifest, `.codex-plugin/plugin.json`, so Codex can install the skills from this repository. `codex plugin marketplace add oxageninc/claude-code-plugin` adds the marketplace, and the plugin is installed from `/plugins` in a session or the ChatGPT desktop app's Plugins tab. The manifest points Codex at `hooks/codex-hooks.json`, declares `skills` as `./skills/`, which is the only place Codex finds them, and declares `commands` as an empty array — Codex's installer migrates a manifest's commands into skills and defaults that to `commands/` when the key is absent, so omitting it would have published this repository's Claude-only commands to Codex as skills.
- `scripts/sync-cursor-plugin.sh`, which copies the skills and `hooks/session-start` into the Oxagen plugin for Cursor. `--check` only compares. It needs a checkout of macanderson/cursor-plugin#3, which is open and unmerged: `main` there is still the 0.x plugin and carries no `.cursor-plugin/plugin.json` named `oxagen`.
- `scripts/check-manifests.sh`, which holds `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json` and the `.claude-plugin/marketplace.json` entry to the same name, version, homepage, repository, license and keywords. Nothing held them together but a sentence in CONTRIBUTING.md.
- `.github/workflows/guards.yml`, the repository's first workflow and its only one. It runs `check-manifests.sh`, parses every shipped shell and Node script, runs the tests under `scripts/`, and checks that each command's front matter parses and carries a quoted `description`. Without it nothing started `check-manifests.sh`, so the drift it exists to catch was caught by whoever remembered. It installs nothing and builds nothing: a few Actions minutes a month.

### Changed
- The `oxagen-setup` skill enrolls the harness it runs in: Claude Code, Codex, Cursor or Stella. It says where each one's MCP server goes and how to load it.
- The `oxagen` skill says its command table is for Claude Code, and names the skill to use where the commands don't exist.
- `hooks/session-start` takes the harness name from its hooks file. It checks that harness's MCP config for an `oxagen` server that enrollment wrote, one that starts Oxagen's local shim or dials this machine. A hand-added server for the hosted `mcp.oxagen.sh`, or the 0.x `mcp.oxagen.ai`, no longer counts as enrolled. It prints the output shape that harness reads.
- The setup skill and `/oxagen:setup` check the sign-in with `oxagen workspace list`, which asks the server, sign in with `oxagen login --browser`, expect `oxagen agent status` to exit 1 before enrollment, and ask before they enroll. They point to **Organization → API keys** for a key.
- Enrollment runs `oxagen agent register-machine --harness <harness> --enroll`, which mints the enrollment token and spends it on the machine. Neither the skill nor `/oxagen:setup` asks for, reads or runs a one-time `oxe_1time_` token any more: a token on a command line means it was typed into the chat, and Oxagen's [ADR-9277](https://github.com/oxageninc/product/blob/main/docs/adr/ADR-9277-no-secret-passes-through-a-model.md) (Accepted, 2026-11-16) rules that no secret passes through a model. Its decision 10 names this command as the replacement.
- The setup skill's harness table carries Antigravity (`~/.gemini/config/mcp_config.json`), which enrollment writes and the table omitted, and it no longer enumerates what `--all` reaches — `oxagen agent enroll --help` is the list.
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
