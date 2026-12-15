---
description: "Show the status line that counts what waits on you in Oxagen, or turn it on or off."
argument-hint: "[on | off]"
allowed-tools: Bash(node:*), Bash(oxagen attention:*), Bash(oxagen workspace current:*), Bash(claude --version)
---

# /oxagen:statusline

The plugin adds a line such as `oxagen acme/payments · 3 waiting` after the person's own status line. It names the active workspace and counts what waits on them there, the same total `oxagen attention` gives. With no status line of their own, Oxagen's line is the whole status line. The line is on by default.

The plugin draws the line itself, through its mod in `hooks/register.mjs`. A mod is plugin code that runs inside Claude Code. So this command never writes to `~/.claude/settings.json`, and the person's own `statusLine` entry stays as it is.

Argument: `$ARGUMENTS`.

## `off`

Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/statusline.mjs" --off --data-dir "${CLAUDE_PLUGIN_DATA}"
```

Tell the person the line leaves every session within 15 seconds, and that `/oxagen:statusline on` brings it back.

## `on`

Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/statusline.mjs" --on --data-dir "${CLAUDE_PLUGIN_DATA}"
```

Tell the person the line shows in every session within a minute, once the plugin has asked Oxagen. Then do what the no-argument case does, so they learn whether it will show.

## No argument

Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/statusline.mjs" --check --data-dir "${CLAUDE_PLUGIN_DATA}"
```

It asks Oxagen now, in the foreground, and prints JSON with `enabled`, `line`, `reason`, `checkedAt` and `okAt`. It runs two `oxagen` commands with 5 seconds each, and it may first wait for a refresh that is already running, so it can take up to 30 seconds. `checkedAt` is when the plugin last asked Oxagen, and `okAt` is when Oxagen last answered. Report one of these:

- **`enabled` is false:** say the line is off, and that `/oxagen:statusline on` turns it on.
- **`reason` is `ok`:** show the line, and say the status line shows it after their own. Give `okAt` as a time of day.
- **`reason` is `timeout` and `line` has text:** Oxagen did not answer in time, so the status line still shows the last count. Show the line, give `okAt` as the time of that count, and say the line goes away if Oxagen does not answer for 10 minutes.
- **`line` is empty:** say the line is hidden and why, from `reason`:

| `reason` | Why the line is hidden | What to do |
|---|---|---|
| `no-cli` | The `oxagen` CLI is not on this machine's PATH | Run `/oxagen:setup` |
| `no-workspace` | The CLI has no workspace picked | Run `/oxagen:workspace` |
| `not-enrolled` | This machine is not enrolled in the active workspace | Run `oxagen workspace current` and show what it prints. Then suggest `/oxagen:setup` to enroll, or `/oxagen:workspace` to switch to a workspace this machine reports to |
| `attention-failed` | `oxagen attention` failed | Run `oxagen attention` and show the error it prints. It often means the person must sign in again with `oxagen login`, or that the CLI's key belongs to another workspace |
| `timeout` | Oxagen took longer than 5 seconds to answer, and the plugin has no count from the last 10 minutes for this workspace | Try again in a minute |
| `not-checked` | The plugin has not asked Oxagen yet, or could not save the answer | Run `/oxagen:statusline` again |

If `line` has text but the person does not see it, check these in order:

1. The line needs Claude Code 2.1.287 or later, in a terminal. Run `claude --version`. The Desktop app and the VS Code extension do not draw it.
2. The plugin must be enabled and its mod loaded. `/plugin` shows a line under its tabs such as `1 mod active · oxagen`.
3. `"disableAllHooks": true` in a settings file stops every mod, so the line does not show. An organization can also allow only its own mods.
4. Their own status line may already fill every row Claude Code allows. The plugin never cuts their rows to make room, so it adds nothing then.

Show only what the script and the CLI print. Never print a token or a key.
