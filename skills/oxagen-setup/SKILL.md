---
name: oxagen-setup
description: "Install the oxagen CLI, sign in, enroll this machine so Oxagen wraps the agent, and fix a broken setup. Use when the person wants to set up Oxagen, when Oxagen's MCP tools are missing, or when a call fails with no_wrapped_run, a refused enrollment or an expired sign-in."
---

# Set up Oxagen on this machine

Oxagen reaches an agent through **enrollment**. `oxagen agent enroll` writes four things on this machine: a device key, a host credential, a collector service that records the agent's runs, and, for each harness, Oxagen's hooks and an MCP server entry named `oxagen`. A harness is the agent app that runs you, such as Claude Code, Codex or Cursor. The entry reaches Oxagen through the collector, so no config file holds an Oxagen key.

Steering only works through that entry. The hosted server at `https://mcp.oxagen.sh/mcp` serves every other tool, but its steering calls refuse with `no_wrapped_run`. So never add the hosted server to make the tools appear. Enroll instead.

## Harnesses

Enroll the harness this session runs in. Find its name in this table. If you can't tell which harness runs you, ask the person.

| Harness | Name to enroll | Where enrollment writes the `oxagen` server | How to load it |
|---|---|---|---|
| Claude Code | `claude-code` | `.claude.json` in `$CLAUDE_CONFIG_DIR` when it is set, else `~/.claude.json` | Start a new session. `/mcp` lists `oxagen` |
| Codex | `codex` | `config.toml` in `$CODEX_HOME` when it is set, else `~/.codex/config.toml` | Start a new session. `codex mcp list` lists `oxagen` |
| Cursor | `cursor` | `mcp.json` in `$CURSOR_CONFIG_DIR` when it is set, else in `$XDG_CONFIG_HOME/cursor` on Linux when that is set, else `~/.cursor/mcp.json` | Reload the window. Cursor's MCP settings list `oxagen` |
| Stella | `stella` | `$STELLA_HOME/mcp.toml` | Start a new session |
| Antigravity | `antigravity` | `~/.gemini/config/mcp_config.json` | Reload the window |

Below, `<harness>` stands for the name in the second column.

## Steps

Run each step and read its output. Stop at the first failure, explain it in plain words, and give the fix from the table below. Read one exit code as a state: `oxagen agent status` exits 1 when this machine has no healthy enrollment yet, which is what you expect before step 5.

**Never ask for, read, or run a one-time enrollment token.** A token from the app's **Agents** page starts with `oxe_1time_` and is a credential until a machine presents it. Putting one on a command line means the person typed it into the chat, which puts it in the transcript the model vendor receives and the run record Oxagen keeps, in `/proc/<pid>/cmdline` for every local process, and in the shell history. Oxagen's own [ADR-9277](https://github.com/oxageninc/product/blob/main/docs/adr/ADR-9277-no-secret-passes-through-a-model.md) (Accepted, 2026-11-16) decides it: "No secret passes through a model", a token is a secret by its decision 1, and its recorder matches `oxe_1time_` as one to scrub. If a person offers a token, say that it does not go through the chat and use step 5 instead, which mints and spends one on the machine without showing it to anybody. A token that reached the chat is already exposed, whether or not anyone spends it: tell the person to revoke it in the app's **Agents** page before you go on, because the transcript it now sits in is kept by the model vendor and by Oxagen's run record. Revoking it costs nothing — step 5 mints a fresh one on the machine.

1. **Check for the CLI.** Run `oxagen --version`. If it is missing, check `node --version`. The CLI needs Node.js 22.15 or newer, or 23.8 or newer on Node.js 23. Then ask the person before you install it with `npm install -g @oxagen/cli`.
2. **Sign in.** Run `oxagen workspace list --json`. It asks Oxagen's server, so it fails when nobody is signed in or the sign-in has ended. Then run `oxagen login --browser`, which opens a browser even from a shell with no terminal, and tell the person to finish there. A person with no account runs `oxagen login --signup`. Without a browser, the person creates an API key at https://app.oxagen.sh under **Organization → API keys** and runs `oxagen login --token <key>` in their own terminal. Never ask them to paste a key or a token into the chat.
3. **Pick the workspace.** Run `oxagen workspace current --json` and show the active workspace. If the person wants another one, run `oxagen workspace use <org/workspace>`.
4. **Check the enrollment.** Run `oxagen agent status --json`. If your harness is enrolled and healthy in the workspace from step 3, skip to step 6. If it is enrolled in a different workspace, tell the person both names and ask which one it should report to before you change anything.
5. **Enroll.** Tell the person what enrollment adds, all five things the opening paragraph names: a device key, a host credential, a collector service that records this harness's runs, hooks, and the `oxagen` MCP entry. Wait for a yes. Then run `oxagen agent register-machine --harness <harness> --enroll`. That command finds or makes this machine's runtime and the person's agent, mints the enrollment token, and spends it here, so the token never reaches your reply or the transcript — which is what ADR-9277's decision 10 asks for in place of handing an agent a token to run. To enroll every supported harness on the machine at once, run `oxagen agent enroll --all`; `oxagen agent enroll --help` lists the harnesses it finds, so read that rather than trusting a list here, and tell the person which config files it will write before you run it.
6. **Check.** Run `oxagen agent status --json` again. The enrollment, daemon and hooks should read healthy.
7. **Restart.** A harness loads MCP servers and hooks when a session starts. Tell the person how to load them, from the last column of the harness table. Then check that steering answers. In Claude Code, `/oxagen:doctor` checks it. In Cursor and in Codex, call `search_steering` with `limit: 1` in the new session.

## Fixes

| Symptom | Cause | Fix |
|---|---|---|
| `oxagen: command not found` after the install | npm's global bin folder is not on `PATH` | Run `npm prefix -g` and add its `bin` folder to `PATH` |
| Enroll refuses to run as root | The collector must run as the person who runs the agent | Run it as that person. `--allow-root` exists, but only use it in a container the person owns |
| `no_wrapped_run` from a steering tool | The session reaches Oxagen through an API key or the hosted server, not the enrolled entry | Enroll, then start a new session |
| Two `oxagen` servers in the harness's MCP list | An `oxagen` entry someone added by hand sits beside the enrolled one | Remove or rename the hand-added entry, keep the enrolled one, and run `oxagen agent enroll --harness <harness>` again. Add `--force` only if the person agrees, because it replaces the enrollment |
| `invalid_grant` | The sign-in approval ended. It lasts 30 days | Run `oxagen login --browser` again, as step 2 does |
| The tools stay missing after a restart | The harness has no `oxagen` entry. A machine enrolled before that harness got one never had it, and someone may have removed it | Run `oxagen agent status`, which writes the entry on a machine enrolled before the harness got one. If the entry is still missing, run `oxagen agent enroll --harness <harness>` again. Then start a new session |
| Nothing works and the cause is unclear | | Run `oxagen logs -n 50` and read the newest `error` lines |

## Apps that only connect over MCP

Claude Desktop and other apps that only connect over MCP use `oxagen agent connect --app claude-desktop`, or the hosted server with a browser sign-in. They get Oxagen's tools, but no steering.

Docs: https://docs.oxagen.sh/docs/getting-started
