# Oxagen plugin for Claude Code and Codex

Set up [Oxagen](https://oxagen.sh) from Claude Code, then work with it without leaving the terminal: see what waits on you, pick up work items, read and propose steering records, build cloud sandbox environments, and talk to stella, Oxagen's in-app agent.

- **Docs:** <https://docs.oxagen.sh/docs/getting-started>
- **App:** <https://app.oxagen.sh>
- **Issues:** <https://github.com/oxageninc/claude-code-plugin/issues>

## Install

```text
/plugin marketplace add oxageninc/claude-code-plugin
/plugin install oxagen@oxagen
```

Then run:

```text
/oxagen:setup
```

`/oxagen:setup` installs the `oxagen` CLI if it is missing (it asks first), signs you in, and enrolls this machine with `oxagen agent enroll --harness claude-code`. Start a new Claude Code session afterwards. `/mcp` then lists `oxagen`, and `/oxagen:doctor` checks that steering answers.

## Codex and Cursor

The skills under `skills/` also work in Codex and Cursor. The `/oxagen:` commands are for Claude Code only.

**Codex.** This repository is a Codex plugin too. Codex reads its manifest from `.codex-plugin/plugin.json`, the compatibility path rather than a root `plugin.json`, so that Claude Code keeps reading `.claude-plugin/plugin.json` untouched. Because the package ships a lifecycle hook, it is not eligible for the public plugin directory; it installs from this marketplace. Add the marketplace in your terminal:

```text
codex plugin marketplace add oxageninc/claude-code-plugin
```

Then install the plugin from `/plugins` in a Codex session, or from the Plugins tab in the ChatGPT desktop app. Those are the documented install surfaces; `codex plugin` itself documents only the `marketplace` subcommands.

Codex lists the skills as `oxagen:oxagen`, `oxagen:oxagen-setup`, `oxagen:steering-records` and `oxagen:sandbox-templates`. Ask Codex to set up Oxagen, and the `oxagen-setup` skill enrolls Codex with `oxagen agent enroll --harness codex`. Codex asks you to review and trust the plugin's SessionStart hook before it runs. Codex finds skills under `skills/` alone, so the `/oxagen:` commands never reach it.

**Cursor.** The Oxagen plugin for Cursor lives in [macanderson/cursor-plugin](https://github.com/macanderson/cursor-plugin), where the rewrite that gives it these skills is open and unmerged as #3. Once it lands, that plugin will carry the same skills and the same SessionStart check. This repository is the source of both, and `CONTRIBUTING.md` says how to copy a change into the Cursor plugin. Until #3 merges, what is installable from that repository is still the 0.x plugin, and `scripts/sync-cursor-plugin.sh` only runs against a checkout of #3.

## How it fits with enrollment

Enrollment, not this plugin, connects Claude Code to Oxagen. `oxagen agent enroll` writes Oxagen's MCP server and the hooks that record each run and load the workspace's steering. Enrollment owns them because:

- **Steering answers only through the enrolled server.** The hosted server at `mcp.oxagen.sh` serves Oxagen's other tools, but its steering calls refuse with `no_wrapped_run`.
- **Enrollment wraps every harness the same way.** Claude Code, Codex, Cursor and Stella all get the same server and hooks, and `oxagen agent status` checks them.
- **A second copy would duplicate everything.** If the plugin shipped the server too, you would get two `oxagen` servers with the same tools under different names, and the agent could call the one that serves no steering.

So the plugin ships no MCP server and no recording hooks. It ships skills that teach Claude how Oxagen works, commands that drive the tools enrollment provides, one SessionStart check, a status line, and one script that `/oxagen:watch-run` runs in the background. On a machine that is not enrolled yet, that check tells Claude to suggest `/oxagen:setup`. On an enrolled machine it prints nothing.

## Status line

The plugin adds a line such as `oxagen acme/payments · 3 waiting` after your own status line in Claude Code. It names the workspace the `oxagen` CLI works in and counts what waits on you there: approvals, agent questions, work in review, ready work assigned to you and steering suggestions. With no status line of your own, Oxagen's line is the whole status line.

- **The line comes from a cache file, so the status line never waits on the network.** Once the cache is stale a background process asks Oxagen again, with a bound on each `oxagen` command. If Oxagen is slow, the last count for the same workspace stays a while rather than blinking out. The constants in `scripts/statusline.mjs` are the record of every one of these times.
- **The line stays hidden when there is nothing to show.** That happens when the CLI is missing, you are signed out, this machine is not enrolled in the workspace, or you turned the line off. A change such as signing out can take up to two minutes to reach the line, and `/oxagen:statusline` names the reason at once.
- **The plugin writes nothing to your settings.** It draws the line through its mod, plugin code that runs inside Claude Code, so your `statusLine` setting stays as it is. This needs Claude Code 2.1.287 or later, in a terminal.

Run `/oxagen:statusline` to see the line, or why it is hidden. It asks Oxagen right away, so it waits for an answer; `CHECK_WAIT_MS` and `REFRESH_DEADLINE_MS` in `scripts/statusline.mjs` bound that wait. `/oxagen:statusline off` hides the line, and `/oxagen:statusline on` shows it again.

## Commands

### Setup

| Command | What it does |
|---|---|
| `/oxagen:setup [token]` | Installs the CLI, signs in, picks the workspace, enrolls this machine, and checks the result |
| `/oxagen:doctor` | Checks the CLI, the sign-in, the enrollment, the MCP server and steering, and says how to fix each failure |
| `/oxagen:workspace [org/workspace]` | Shows the workspace this machine reports to, or switches to another one |
| `/oxagen:statusline [on \| off]` | Shows the status line's count, or why it is hidden, and turns the line on or off |

### Your queue

| Command | What it does |
|---|---|
| `/oxagen:queue` | Lists everything that waits on you, most blocking first, starting with what changed while you were away |
| `/oxagen:work [item \| mine \| words]` | Lists ready work, your open items, or one item with its Done Checklist |
| `/oxagen:pick-up <item>` | Reads a work item, links this run to it, reads the steering that applies, and plans against its checklist |
| `/oxagen:file-work [what]` | Drafts a work item with stella from something in this session, checks for duplicates, and files it |
| `/oxagen:answer [question]` | Walks you through the questions agents paused to ask, with stella's drafted answers to pick from |
| `/oxagen:send [items]` | Previews and launches ready work into cloud sandboxes, one run per item, after you approve the list |

### stella

| Command | What it does |
|---|---|
| `/oxagen:ask-stella <message>` | Takes one turn with stella. `--continue` resumes your latest conversation, including one from the app. `--new` starts fresh |

### Steering

| Command | What it does |
|---|---|
| `/oxagen:steering [topic \| record ID]` | Shows the published records that reach this repository or a topic, grouped by force |
| `/oxagen:review-diff [base ref]` | Checks this branch's commits against the steering before you open a pull request, and reports each record the change breaks with its file and line |
| `/oxagen:new-record <words>` | Drafts a steering record, checks it against the rules, and opens its steering PR |
| `/oxagen:import-rules [paths]` | Turns `CLAUDE.md`, `AGENTS.md`, Cursor rules and skills into steering records through one steering PR |
| `/oxagen:remember [lesson]` | Keeps a correction, preference or decision from this session as a lesson |
| `/oxagen:wrap-up` | Reports the checklist items you met, keeps lessons, files leftovers, and records a reflection |

### Cloud sandboxes

| Command | What it does |
|---|---|
| `/oxagen:sandbox-template [starter] [services]` | Reads this repository, previews a template, opens its steering PR, creates the cloud environment, and builds and tests it |
| `/oxagen:sandbox-run [prompt]` | Starts an agent on this repository in a cloud sandbox, with a prompt or a terminal |
| `/oxagen:handoff` | Writes a handoff prompt from this session and starts a cloud sandbox run that finishes the work |
| `/oxagen:watch-run [run id]` | Watches a sandbox run in the background and tells you when it needs you or ends, with no model calls while it waits |

### Runs and spend

| Command | What it does |
|---|---|
| `/oxagen:run [run id]` | Summarizes a run's report: cost, where the time went, failures, and what it shipped |
| `/oxagen:spend [period] [by …]` | Shows what agents spent, grouped by agent, model, tool, person, work item or MCP server |

Commands that start paid sandboxes or open pull requests show you what they will do and wait for a yes. Calls that only a person may make, such as deciding a tool-call approval, stay in the Oxagen app.

## Skills

| Skill | Loads when |
|---|---|
| `oxagen` | Oxagen, stella, steering, work items or sandboxes come up, or Oxagen's tools are in the session |
| `oxagen-setup` | You set up Oxagen, or its tools are missing or failing |
| `steering-records` | You draft, edit or review a steering record, or `oxagen check` fails |
| `sandbox-templates` | You build or fix a cloud environment's template |

The skills name tools without a harness prefix. Where a step differs by harness, the skill says which harness it is for, so Codex and the Cursor plugin use the same files.

## Agents

| Agent | What it does |
|---|---|
| `oxagen:steering-reviewer` | Judges a diff against the records `/oxagen:review-diff` hands it, in a context of its own |

## Layout

```text
.claude-plugin/
  plugin.json         the plugin manifest
  marketplace.json    the marketplace listing
commands/             one file per /oxagen: command
agents/               the steering-reviewer agent
skills/               the skills above
hooks/
  hooks.json          registers the SessionStart check and the status line mod
  register.mjs        the mod that adds Oxagen's line to the status line
  session-start       prints a setup hint on a machine that is not enrolled
  run-hook.cmd        runs the hook with bash on macOS, Linux and Windows
  codex-hooks.json    registers the same check for Codex
.codex-plugin/
  plugin.json         the Codex manifest
scripts/
  statusline.mjs         prints the status line text from its cache and refreshes the cache
  statusline-lock.mjs    the lock that lets one refresh run at a time
  run-node               runs one of these .mjs scripts with Node's code-loading variables
                         unset, for /oxagen:statusline; run-node.cmd is its Windows sibling
  statusline.test.mjs    tests for both, beside statusline-lock.test.mjs for the lock and
                         hooks/register.test.mjs for the mod; run-node.test.mjs tests the launcher:
                         `node --test scripts/*.test.mjs hooks/*.test.mjs`
  watch-run              reads a sandbox run every 30 seconds for /oxagen:watch-run
                         needs bash, as Claude Code's own Bash tool does
  sync-cursor-plugin.sh  copies the skills and the hook into cursor-plugin
  check-manifests.sh     checks the three manifests still agree
```

## Upgrading from 0.x

1.0 replaces the plugin for Oxagen's earlier knowledge-graph product. That product's `mcp.oxagen.ai` server, the `OXAGEN_MCP_TOKEN` variable, `~/.claude/oxagen.local.json`, and the graph, memory and claim commands are gone. Run `/oxagen:setup` to enroll. You can delete `~/.claude/oxagen.local.json` and unset `OXAGEN_MCP_TOKEN`.

## License

[MIT](./LICENSE) · © 2026 Oxagen, Inc.
