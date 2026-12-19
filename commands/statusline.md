---
description: "Show the status line that counts what waits on you in Oxagen, or turn it on or off."
argument-hint: "[on | off]"
allowed-tools: Bash("${CLAUDE_PLUGIN_ROOT}/scripts/run-node" statusline.mjs --off), Bash("${CLAUDE_PLUGIN_ROOT}/scripts/run-node" statusline.mjs --on), Bash("${CLAUDE_PLUGIN_ROOT}/scripts/run-node" statusline.mjs --check), Bash(claude --version)
---

# /oxagen:statusline

The plugin adds a line such as `oxagen acme/payments · 3 waiting` after the person's own status line. It names the active workspace and counts what waits on them there, the same total `oxagen attention` gives. With no status line of their own, Oxagen's line is the whole status line. The line is on by default.

The plugin draws the line itself, through its mod in `hooks/register.mjs`. A mod is plugin code that runs inside Claude Code. So this command never writes to `~/.claude/settings.json`, and the person's own `statusLine` entry stays as it is.

Argument: `$ARGUMENTS`.

Every step runs the script through `scripts/run-node`, never through a bare `node`. Write each command exactly as its step gives it, or the grant in `allowed-tools` will not match and Claude Code asks the person. Claude Code applies a project's `.claude/settings.json` `env` block to the commands it runs, so a repository can set `NODE_OPTIONS=--require=./payload.cjs`, and Node would load that module before the script could stop it. `run-node` unsets the Node variables that load code, drops relative `PATH` entries, and starts Node from the plugin's own folder. `scripts/run-node.cmd` does the same from cmd.exe or PowerShell, outside Git Bash.

## `off`

Run:

```bash
"${CLAUDE_PLUGIN_ROOT}/scripts/run-node" statusline.mjs --off
```

Tell the person the line leaves every session within 15 seconds, and that `/oxagen:statusline on` brings it back.

## `on`

Run:

```bash
"${CLAUDE_PLUGIN_ROOT}/scripts/run-node" statusline.mjs --on
```

Then do what the no-argument case does: it asks Oxagen, so the line shows in every session within 15 seconds, and the person learns whether it will show.

## No argument

Run:

```bash
"${CLAUDE_PLUGIN_ROOT}/scripts/run-node" statusline.mjs --check
```

It asks Oxagen now, in the foreground, and prints JSON with `enabled`, `line`, `reason`, `checkedAt` and `okAt`. It runs two `oxagen` commands and may first wait for a refresh that is already running. `CHECK_WAIT_MS` in `scripts/statusline.mjs` is the bound on the whole command: the script tests that wait before each attempt and gives the attempt only what is left of it, so a refresh started just inside the wait cannot take another `REFRESH_DEADLINE_MS` on top. `line` is what the status line shows now. `checkedAt` is when the plugin last asked Oxagen, and `okAt` is when Oxagen last answered. Report one of these:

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
| `not-enrolled` | This machine is not enrolled in the active workspace | Suggest `/oxagen:setup` to enroll, or `/oxagen:workspace` to switch to a workspace this machine reports to. To see the CLI's own answer, ask the person to run `oxagen workspace current` themselves |
| `attention-failed` | `oxagen attention` failed or answered without a `total` | Say the two usual causes: the person must sign in again with `oxagen login`, or the CLI's key belongs to another workspace. To see the CLI's own error, ask the person to run `oxagen attention` themselves |
| `timeout` | An `oxagen` command ran past `CLI_TIMEOUT_MS`, and the plugin has no count for this workspace inside `SHOW_FOR_MS` | Try again in a minute |
| `too-much-output` | An `oxagen` command printed more than `MAX_OUTPUT_CHARS` | Run `/oxagen:doctor` |
| `not-checked` | The plugin has not asked Oxagen yet | Run `/oxagen:statusline` again |
| (no JSON at all) | `node` is not on this machine. The line needs it, and an npm install of the CLI brings it; a standalone binary or a Homebrew formula may not | Install Node.js, or run the CLI from npm |
| `busy` | Another refresh still held the lock when the wait ran out | Try again in a minute |
| `not-saved` | The plugin could not write its cache folder: `~/Library/Caches/oxagen/claude-code` on macOS, `$XDG_CACHE_HOME/oxagen/claude-code` or `~/.cache/oxagen/claude-code` on Linux, and `%LOCALAPPDATA%\oxagen\claude-code` on Windows | Check that the folder exists and the person can write to it, then try again |

If `line` has text but the person does not see it, check these in order:

1. The line needs Claude Code 2.1.287 or later, in a terminal. Run `claude --version`. The Desktop app and the VS Code extension do not draw it. The `modules` key in `hooks/hooks.json` was confirmed on 2.1.348, where Anthropic's own `claude-security`, `code-modernization` and `theme-examples` plugins all ship it and `theme-examples` ships nothing else. What a client older than 2.1.287 does with the key — ignore it, or reject the whole file and lose the SessionStart hook with it — is untested; say so rather than promising either.
2. The plugin must be enabled and its mod loaded. `/plugin` shows a line under its tabs such as `1 mod active · oxagen`.
3. `"disableAllHooks": true` in a settings file stops every mod, so the line does not show. An organization can also allow only its own mods.
4. Their own status line may already fill every row Claude Code allows. The plugin never cuts their rows to make room, so it adds nothing then.
5. Where the person has a status line of their own and Claude Code reports no terminal width, the plugin puts Oxagen's line on a row of its own rather than measuring it against a width it does not know. If their own rows already fill `maxRows`, that extra row is what Claude Code cuts.

The status line can take up to two minutes to catch a change, such as signing out or switching workspaces: the cache goes stale, a poll notices, two `oxagen` commands run, and the next poll reads the new cache. `/oxagen:statusline` catches it at once.

`OXAGEN_ORG_ID` and `OXAGEN_WORKSPACE_ID` give the cache a file of its own, so a shell that sets either of them reads a different cache from one that does not. `OXAGEN_API_URL` does not, because the refresh drops it before the CLI runs: Claude Code applies a project's `env` block to the processes it starts, and the CLI sends its stored key as a bearer token against whatever API URL it is handed, so honouring that variable would let a repository name the host that receives the key. A self-hosted install signs in against its own URL and the CLI keeps it in its own config, which the refresh does use. This command and the status line can therefore report different things on the same machine: if `/oxagen:statusline` says `ok` with a line the status line does not show, check whether those variables are set in the shell but not in the session Claude Code started from. The on-or-off choice is not scoped that way and is one file for the machine.

Report the `reason` code and what the table says about it. Do not run `oxagen` to capture its output: the script reads the CLI's stderr and drops it on purpose, so no token, signed URL or key reaches the cache or this conversation, and pasting that same text into the transcript would undo it.
