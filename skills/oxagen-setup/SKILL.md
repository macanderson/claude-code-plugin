---
name: oxagen-setup
description: "Install the oxagen CLI, sign in, enroll this machine so Oxagen wraps the agent, and fix a broken setup. Use when the person wants to set up Oxagen, when Oxagen's MCP tools are missing, or when a call fails with no_wrapped_run, a refused enrollment or an expired sign-in."
---

# Set up Oxagen on this machine

Oxagen reaches an agent through **enrollment**. `oxagen agent enroll` writes four things on this machine: a device key, a host credential, a collector service, and, for each harness, Oxagen's hooks and an MCP server entry named `oxagen`. A harness is the agent app that runs you, such as Claude Code, Codex or Cursor. The entry reaches Oxagen through the collector, so no config file holds an Oxagen key.

Steering only works through that entry. The hosted server at `https://mcp.oxagen.sh/mcp` serves every other tool, but its steering calls refuse with `no_wrapped_run`. So never add the hosted server to make the tools appear. Enroll instead.

## Harnesses

Enroll the harness this session runs in. Find its name in this table. If you can't tell which harness runs you, ask the person.

| Harness | Name to enroll | Where enrollment writes the `oxagen` server | How to load it |
|---|---|---|---|
| Claude Code | `claude-code` | `~/.claude.json` | Start a new session. `/mcp` lists `oxagen` |
| Codex | `codex` | `~/.codex/config.toml`, or `$CODEX_HOME/config.toml` when `CODEX_HOME` is set | Start a new session. `codex mcp list` lists `oxagen` |
| Cursor | `cursor` | `~/.cursor/mcp.json` | Reload the window. Cursor's MCP settings list `oxagen` |
| Stella | `stella` | `$STELLA_HOME/mcp.toml` | Start a new session |

Below, `<harness>` stands for the name in the second column.

## Steps

Run each step, read its output, and stop at the first failure. Explain the failure in plain words and give the fix from the table below.

1. **Check for the CLI.** Run `oxagen --version`. If it is missing, check `node --version`. The CLI needs Node.js 22.15 or newer, or 23.8 or newer on Node.js 23. Then ask the person before you install it with `npm install -g @oxagen/cli`.
2. **Sign in.** Run `oxagen workspace current --json`. If it fails because nobody is signed in, run `oxagen login`. It opens a browser. A person with no account runs `oxagen login --signup`. Without a browser, the person creates a platform API token at https://app.oxagen.sh, workspace **Settings → API keys**, and runs `oxagen login --token <token>` in their own terminal. Never ask them to paste a token into the chat.
3. **Pick the workspace.** Show the active workspace. If the person wants another one, run `oxagen workspace list`, then `oxagen workspace use <org/workspace>`.
4. **Enroll.** Run `oxagen agent status --json`. If this machine has no enrollment for your harness, run `oxagen agent enroll --harness <harness>`. With a one-time token from the app's **Agents** page, add `--token <oxe_1time_…>`. The token expires 30 minutes after it is made and works once. `--all` enrolls every supported harness it finds: Claude Code, Codex, Cursor and Stella.
5. **Check.** Run `oxagen agent status --json` again. The enrollment, daemon and hooks should read healthy.
6. **Restart.** A harness loads MCP servers and hooks when a session starts. Tell the person how to load them, from the last column of the harness table. Then ask Oxagen whether steering answers: in Claude Code, `/oxagen:doctor` checks it. In Cursor, `/oxagen-doctor` checks it. In Codex, call `search_steering` with `limit: 1` in the new session.

## Fixes

| Symptom | Cause | Fix |
|---|---|---|
| `oxagen: command not found` after the install | npm's global bin folder is not on `PATH` | Run `npm prefix -g` and add its `bin` folder to `PATH` |
| Enroll refuses to run as root | The collector must run as the person who runs the agent | Run it as that person. `--allow-root` exists, but only use it in a container the person owns |
| `no_wrapped_run` from a steering tool | The session reaches Oxagen through an API key or the hosted server, not the enrolled entry | Enroll, then start a new session |
| Two `oxagen` servers in the harness's MCP list | An `oxagen` entry someone added by hand sits beside the enrolled one | Remove or rename the hand-added entry, keep the enrolled one, and run `oxagen agent enroll --harness <harness> --force` |
| `invalid_grant` | The sign-in approval ended. It lasts 30 days | Run `oxagen login` again |
| The tools stay missing after a restart | The enrollment's MCP entry was never written, for example on a machine enrolled before that harness got one | Run `oxagen agent status`. It writes missing entries. Then start a new session |
| Nothing works and the cause is unclear | | Run `oxagen logs -n 50` and read the newest `error` lines |

## Apps that only connect over MCP

Claude Desktop and other apps that only connect over MCP use `oxagen agent connect --app claude-desktop`, or the hosted server with a browser sign-in. They get Oxagen's tools, but no steering.

Docs: https://docs.oxagen.sh/docs/getting-started
