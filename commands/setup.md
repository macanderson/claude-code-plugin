---
description: "Install the oxagen CLI, sign in, enroll this machine for Claude Code, and check that Oxagen's tools and steering answer."
argument-hint: ""
allowed-tools: Bash(oxagen:*), Bash(node --version), Bash(npm prefix:*), Bash(command -v:*), Read
---

# /oxagen:setup

Set up Oxagen on this machine for Claude Code. Follow the `oxagen-setup` skill step by step. Stop at the first failure, explain it in plain words, and give its fix.

This command takes no argument. If `$ARGUMENTS` holds anything that starts with `oxe_1time_`, it is a one-time enrollment token and it has already reached the transcript: do not repeat it, do not run it, and do not pass it to any command. Say that a token does not go through the chat, that this one should be revoked on the app's **Agents** page, and carry on with step 5, which mints and spends a token on the machine without showing it to anybody. Oxagen's own [ADR-9277](https://github.com/oxageninc/product/blob/main/docs/adr/ADR-9277-no-secret-passes-through-a-model.md) (Accepted, 2026-11-16) is the rule: no secret passes through a model.

`oxagen agent status` exits 1 when Claude Code is not enrolled yet, which is what step 5 is for. Read that exit code as the state before enrollment.

1. Check for the CLI and Node.js. Ask before you run `npm install -g @oxagen/cli`.
2. Check the sign-in with `oxagen workspace list --json`, which asks Oxagen's server. Run `oxagen login --browser` only if nobody is signed in or the sign-in has ended. It opens a browser, so tell the person to finish there.
3. Run `oxagen workspace current --json` and show the active organization and workspace. Ask whether it is the right one. Switch with `oxagen workspace use <org/workspace>` if not.
4. Run `oxagen agent status --json`. If Claude Code is already enrolled and healthy in that workspace, say so and skip to step 6. If it is enrolled in another workspace, tell the person both names and ask which one it should report to before you change anything.
5. Tell the person what enrollment adds: a device key, a host credential, a collector service that records Claude Code's runs, hooks, and the `oxagen` MCP entry. Wait for a yes. Then run `oxagen agent register-machine --harness claude-code --enroll`, which mints the enrollment token and spends it here, so no token reaches your reply. If the person uses other harnesses on this machine, offer `oxagen agent enroll --all` instead, after telling them which config files it writes — `oxagen agent enroll --help` lists the harnesses it finds.
6. Run `oxagen agent status --json` again and summarize it: the workspace, the agent, and whether the daemon and hooks are healthy.
7. End with the next step: "Start a new Claude Code session. Oxagen's MCP server and steering load at session start. Then run `/oxagen:doctor` to confirm."

If a step needs the person (a browser sign-in, a choice of workspace, consent to install), ask and wait. Never ask them to paste an API key or a token into the chat. Point them to `oxagen login --token` in their own terminal instead.
