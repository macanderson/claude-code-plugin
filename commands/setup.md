---
description: "Install the oxagen CLI, sign in, enroll this machine for Claude Code, and check that Oxagen's tools and steering answer."
argument-hint: "[one-time enrollment token]"
allowed-tools: Bash(oxagen:*), Bash(node --version), Bash(npm prefix:*), Bash(command -v:*), Read
---

# /oxagen:setup

Set up Oxagen on this machine for Claude Code. Follow the `oxagen-setup` skill step by step. Stop at the first failure, explain it in plain words, and give its fix.

The person's argument, if any: `$ARGUMENTS`. An argument that starts with `oxe_1time_` is a one-time enrollment token from the app's **Agents** page. Pass it to `oxagen agent enroll --token`. Do not repeat the token back in your reply.

1. Check for the CLI and Node.js. Ask before you run `npm install -g @oxagen/cli`.
2. Check the sign-in with `oxagen workspace current --json`. Run `oxagen login` only if nobody is signed in. It opens a browser, so tell the person to finish there.
3. Show the active organization and workspace. Ask whether it is the right one. Switch with `oxagen workspace use <org/workspace>` if not.
4. Run `oxagen agent status --json`. If Claude Code is already enrolled and healthy, say so and skip to step 6.
5. Run `oxagen agent enroll --harness claude-code`, with `--token` when the person gave one. If the person also uses Codex, Cursor or Stella on this machine, offer `--all` instead.
6. Run `oxagen agent status --json` again and summarize it: the workspace, the agent, and whether the daemon and hooks are healthy.
7. End with the next step: "Start a new Claude Code session. Oxagen's MCP server and steering load at session start. Then run `/oxagen:doctor` to confirm."

If a step needs the person (a browser sign-in, a choice of workspace, consent to install), ask and wait. Never ask them to paste an API key or a token into the chat. Point them to `oxagen login --token` in their own terminal instead.
