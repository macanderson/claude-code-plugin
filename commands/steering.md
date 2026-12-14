---
description: "Find the steering records that apply to this repository or a topic, and explain what each one asks of agents."
argument-hint: "[topic words | record ID]"
allowed-tools: mcp__oxagen__search_steering, mcp__oxagen__read_steering, mcp__oxagen__get_steering_index, Bash(git remote:*)
---

# /oxagen:steering

Show what the workspace's published steering says about `$ARGUMENTS`.

- **A record ID** (dotted, such as `acme.billing.refunds-over-100`): call `read_steering` with it as `lineage`. Show the frontmatter's kind, force, scope and load, then the body.
- **Topic words:** call `search_steering` with them as `query`, and with `repository` set to this repository (from `git remote get-url origin`, written as `github.com/owner/name`) so records scoped elsewhere drop out. Read the top hits with `read_steering`.
- **No argument:** call `search_steering` with only `repository` and `limit: 30`. Show what reaches runs in this repository.

Group the records by force: **must**, then **should**, then **may** and **info**. For each one, give the record ID, its label, and one line on what it asks. Flag any file in this repository, such as `CLAUDE.md` or `AGENTS.md`, that disagrees with a record. The record wins, and the file should change.

If a search finds nothing, say so plainly. Do not make up what the steering would say. Suggest `/oxagen:new-record` when the person expected a rule that does not exist.
