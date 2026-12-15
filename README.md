# Oxagen plugin for Claude Code

Set up [Oxagen](https://oxagen.sh) from Claude Code, then work with it without leaving the terminal: see what waits on you, pick up work items, read and propose steering records, build cloud sandbox environments, and talk to stella, Oxagen's in-app agent.

- **Docs:** <https://docs.oxagen.sh/docs/getting-started>
- **App:** <https://app.oxagen.sh>
- **Issues:** <https://github.com/macanderson/claude-code-plugin/issues>

## Install

```text
/plugin marketplace add macanderson/claude-code-plugin
/plugin install oxagen@oxagen
```

Then run:

```text
/oxagen:setup
```

`/oxagen:setup` installs the `oxagen` CLI if it is missing (it asks first), signs you in, and enrolls this machine with `oxagen agent enroll --harness claude-code`. Start a new Claude Code session afterwards. `/mcp` then lists `oxagen`, and `/oxagen:doctor` checks that steering answers.

## Codex and Cursor

The four skills also work in Codex and Cursor. The `/oxagen:` commands are for Claude Code only.

**Codex.** This repository is a Codex plugin too. Codex reads its manifest from `.codex-plugin/plugin.json`. Install it with:

```text
codex plugin marketplace add macanderson/claude-code-plugin
codex plugin add oxagen@oxagen
```

Codex lists the skills as `oxagen:oxagen`, `oxagen:oxagen-setup`, `oxagen:steering-records` and `oxagen:sandbox-templates`. Ask Codex to set up Oxagen, and the `oxagen-setup` skill enrolls Codex with `oxagen agent enroll --harness codex`. Codex asks you to review and trust the plugin's SessionStart hook before it runs. The Codex manifest sets `commands` to an empty list, so Codex doesn't turn the Claude Code commands into skills.

**Cursor.** The Oxagen plugin for Cursor lives in [macanderson/cursor-plugin](https://github.com/macanderson/cursor-plugin). It carries copies of the skills and of `hooks/session-start`, and adds two commands of its own. This repository stays the one source. After you change a skill or the hook, run `scripts/sync-cursor-plugin.sh <path to cursor-plugin>` and open a pull request there. `--check` compares the copies and changes nothing.

## How it fits with enrollment

Enrollment, not this plugin, connects Claude Code to Oxagen. `oxagen agent enroll` writes Oxagen's MCP server and the hooks that record each run and load the workspace's steering. Enrollment owns them because:

- **Steering answers only through the enrolled server.** The hosted server at `mcp.oxagen.sh` serves Oxagen's other tools, but its steering calls refuse with `no_wrapped_run`.
- **Enrollment wraps every harness the same way.** Claude Code, Codex, Cursor and Stella all get the same server and hooks, and `oxagen agent status` checks and repairs them.
- **A second copy would duplicate everything.** If the plugin shipped the server too, you would get two `oxagen` servers with the same tools under different names, and every run would be recorded twice.

So the plugin ships no MCP server and no recording hooks. It ships skills that teach Claude how Oxagen works, commands that drive the tools enrollment provides, and one SessionStart check. On a machine that is not enrolled yet, that check tells Claude to suggest `/oxagen:setup`. On an enrolled machine it prints nothing.

## Commands

### Setup

| Command | What it does |
|---|---|
| `/oxagen:setup [token]` | Installs the CLI, signs in, picks the workspace, enrolls this machine, and checks the result |
| `/oxagen:doctor` | Checks the CLI, the sign-in, the enrollment, the MCP server and steering, and says how to fix each failure |
| `/oxagen:workspace [org/workspace]` | Shows the workspace this machine reports to, or switches to another one |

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

The skills name tools without a harness prefix and hold no Claude Code-specific steps, so a Codex or Cursor plugin can reuse them as they are.

## Layout

```text
.claude-plugin/
  plugin.json         the plugin manifest
  marketplace.json    the marketplace listing
commands/             one file per /oxagen: command
skills/               the four skills above
hooks/
  hooks.json          registers the SessionStart check
  session-start       prints a setup hint on a machine that is not enrolled
  run-hook.cmd        runs the hook with bash on macOS, Linux and Windows
  codex-hooks.json    registers the same check for Codex
.codex-plugin/
  plugin.json         the Codex manifest
scripts/
  sync-cursor-plugin.sh  copies the skills and the hook into cursor-plugin
```

## Upgrading from 0.x

1.0 replaces the plugin for Oxagen's earlier knowledge-graph product. That product's `mcp.oxagen.ai` server, the `OXAGEN_MCP_TOKEN` variable, `~/.claude/oxagen.local.json`, and the graph, memory and claim commands are gone. Run `/oxagen:setup` to enroll. You can delete `~/.claude/oxagen.local.json` and unset `OXAGEN_MCP_TOKEN`.

## License

[MIT](./LICENSE) · © 2026 Oxagen, Inc.
