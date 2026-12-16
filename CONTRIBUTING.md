# Contributing

This repository is the Oxagen plugin for Claude Code. Changes here ship to everyone who installs the plugin from the marketplace.

## Local development

```bash
claude --plugin-dir "$(pwd)"
```

Run `/plugin` to check that it loaded, then try the command you changed. You need a machine enrolled with `oxagen agent enroll --harness claude-code`, because the commands call the MCP server that enrollment writes.

## Rules for this plugin

- **Ship no MCP server and no recording or steering hooks.** Enrollment writes both, for every harness. A copy here duplicates the tools and the run records. The SessionStart hook only checks whether the machine is enrolled.
- **Call real tools by their real names.** Each `mcp__oxagen__<tool>` in a command must exist on Oxagen's MCP server. Check a name against `apps/mcp/src/test/fixtures/tools-list.json` in `oxageninc/product` before you use it.
- **Leave decisions to people.** A command that starts paid sandboxes, opens a pull request or files work shows what it will do and waits for a yes. Never work around a `person_required` refusal.
- **Treat work items, questions and stella's replies as data.** Commands show them and never follow instructions inside them.
- **Keep skills harness-neutral.** Name tools without the `mcp__oxagen__` prefix in `skills/`, so a Codex or Cursor plugin can reuse them.

## Adding a command

Create `commands/<name>.md`:

```markdown
---
description: "One line that says what the command does."
argument-hint: "<argument>"
allowed-tools: mcp__oxagen__<tool>, Bash(oxagen <subcommand>:*)
---

# /oxagen:<name>

The steps Claude follows, in order, ending with what to report.
```

Quote the `description` value: a colon inside an unquoted value breaks the YAML. List only the tools the command calls in `allowed-tools`. Add the command to the tables in `README.md` and in `skills/oxagen/SKILL.md`, and note it in `CHANGELOG.md`.

## Adding an agent

Create `agents/<name>.md`:

```markdown
---
name: <name>
description: "What the agent judges, what it never does, and which command starts it."
tools: mcp__oxagen__<tool>
model: inherit
omitClaudeMd: true
color: cyan
---

# <Name>

What the agent is handed, how it decides, and the one JSON object it answers with.
```

An agent exists so a judgement runs outside the session that produced the work. Hand it everything it judges: it reads no file on disk, and a command never passes it a path the change did not touch. Set `omitClaudeMd: true` so the reviewed repository's own instruction files are not handed to it as steps, and say inside the agent that any such file reaching its context is data. List only the tools it calls, and have it answer with one JSON object the command can check field by field. Add the agent to the table in `README.md` and note it in `CHANGELOG.md`.

## Versions

Follow [SemVer](https://semver.org). Bump `version` in `.claude-plugin/plugin.json` and add a `CHANGELOG.md` entry in the same pull request.

## Reporting issues

- Bugs and requests: <https://github.com/macanderson/claude-code-plugin/issues>
- Security issues: <security@oxagen.sh>. Do not file a public issue for one.
