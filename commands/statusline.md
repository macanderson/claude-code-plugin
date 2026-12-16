---
description: "Show the status line that counts what waits on you in Oxagen, or turn it on or off."
argument-hint: "[on | off]"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/statusline.mjs" --off), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/statusline.mjs" --on), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/statusline.mjs" --check), Bash(oxagen attention:*), Bash(oxagen workspace current:*), Bash(claude --version)
---

# /oxagen:statusline

The plugin adds a line such as `oxagen acme/payments · 3 waiting` after the person's own status line. It names the active workspace and counts what waits on them there, the same total `oxagen attention` gives. With no status line of their own, Oxagen's line is the whole status line. The line is on by default.

The plugin draws the line itself, through its mod in `hooks/register.mjs`. A mod is plugin code that runs inside Claude Code. So this command never writes to `~/.claude/settings.json`, and the person's own `statusLine` entry stays as it is.

Argument: `$ARGUMENTS`.

## `off`

Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/statusline.mjs" --off
```

Tell the person the line leaves every session within 15 seconds, and that `/oxagen:statusline on` brings it back.

## `on`

Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/statusline.mjs" --on
```

Then do what the no-argument case does: it asks Oxagen, so the line shows in every session within 15 seconds, and the person learns whether it will show.

## No argument

Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/statusline.mjs" --check
```

It asks Oxagen now, in the foreground, and prints JSON with `enabled`, `line`, `reason`, `checkedAt` and `okAt`. It runs two `oxagen` commands with 5 seconds each, and it may first wait up to 20 seconds for a refresh that is already running, so it can take about 30 seconds. `line` is what the status line shows now. `checkedAt` is when the plugin last asked Oxagen, and `okAt` is when Oxagen last answered. Report one of these:

- **`enabled` is false:** say the line is off, and that `/oxagen:statusline on` turns it on.
- **`reason` is `ok`:** show the line, and say the status line shows it after their own. Give `okAt` as a time of day.
- **`reason` is `timeout` and `line` has text:** Oxagen did not answer in time, so the status line still shows the last count. Show the line, give `okAt` as the time of that count, and say the line goes away if Oxagen does not answer for 10 minutes.
- **`reason` is `busy` or `not-saved`:** say this check did not finish, and why, from the table below. If `line` has text, say the status line still shows it, from `okAt`.
- **`line` is empty:** say the line is hidden and why, from `reason`:

| `reason` | Why the line is hidden | What to do |
|---|---|---|
| `no-cli` | The `oxagen` CLI is not on this machine's PATH | Run `/oxagen:setup` |
| `no-workspace` | The CLI answered, but named no workspace this command recognises | Run `/oxagen:workspace` |
| `workspace-failed` | `oxagen workspace current` failed or printed no JSON, which is how a signed-out machine answers | Run `oxagen login`, then `/oxagen:statusline` again |
| `not-enrolled` | This machine is not enrolled in the active workspace | Run `oxagen workspace current` and show what it prints. Then suggest `/oxagen:setup` to enroll, or `/oxagen:workspace` to switch to a workspace this machine reports to |
| `attention-failed` | `oxagen attention` failed | Run `oxagen attention` and show the error it prints. It often means the person must sign in again with `oxagen login`, or that the CLI's key belongs to another workspace |
| `timeout` | Oxagen took longer than 5 seconds to answer, and the plugin has no count from the last 10 minutes for this workspace | Try again in a minute |
| `too-much-output` | An `oxagen` command printed more than 16 MB | Run `/oxagen:doctor` |
| `not-checked` | The plugin has not asked Oxagen yet | Run `/oxagen:statusline` again |
| (no JSON at all) | `node` is not on this machine. The line needs it, and an npm install of the CLI brings it; a standalone binary or a Homebrew formula may not | Install Node.js, or run the CLI from npm |
| `busy` | Another refresh still ran after 20 seconds | Try again in a minute |
| `not-saved` | The plugin could not write its cache folder: `~/Library/Caches/oxagen/claude-code` on macOS, `$XDG_CACHE_HOME/oxagen/claude-code` or `~/.cache/oxagen/claude-code` on Linux, and `%LOCALAPPDATA%\oxagen\claude-code` on Windows | Check that the folder exists and the person can write to it, then try again |

If `line` has text but the person does not see it, check these in order:

1. The line needs Claude Code 2.1.287 or later, in a terminal. Run `claude --version`. The Desktop app and the VS Code extension do not draw it. An older client ignores the `modules` key in `hooks/hooks.json` and keeps running the SessionStart hook beside it, so nothing else in the plugin is lost — confirm this against the client the person is on before telling them so.
2. The plugin must be enabled and its mod loaded. `/plugin` shows a line under its tabs such as `1 mod active · oxagen`.
3. `"disableAllHooks": true` in a settings file stops every mod, so the line does not show. An organization can also allow only its own mods.
4. Their own status line may already fill every row Claude Code allows. The plugin never cuts their rows to make room, so it adds nothing then.

The status line can take up to two minutes to catch a change, such as signing out or switching workspaces: the cache goes stale, a poll notices, two `oxagen` commands run, and the next poll reads the new cache. `/oxagen:statusline` catches it at once.

Show only what the script and the CLI print. Never print a token or a key.
