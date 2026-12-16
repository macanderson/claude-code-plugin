---
description: "Install the oxagen CLI, sign in, enroll this machine for Claude Code, and check that Oxagen's tools and steering answer."
argument-hint: "[one-time enrollment token]"
allowed-tools: Bash(oxagen:*), Bash(node --version), Bash(npm prefix:*), Bash(command -v:*), Read
---

# /oxagen:setup

Set up Oxagen on this machine for Claude Code. Follow the `oxagen-setup` skill step by step. Stop at the first failure, explain it in plain words, and give its fix.

The person's argument, if any: `$ARGUMENTS`. An argument that starts with `oxe_1time_` is a one-time enrollment token from the app's **Agents** page. It names its own organization, workspace and agent, so skip steps 2 and 3 and pass it to `oxagen agent enroll --token`. Do not repeat the token back in your reply.

`oxagen agent status` exits 1 when Claude Code is not enrolled yet, which is what step 5 is for. Read that exit code as the state before enrollment.

1. Check for the CLI and Node.js. Ask before you run `npm install -g @oxagen/cli`.
2. Check the sign-in with `oxagen workspace list --json`, which asks Oxagen's server. Run `oxagen login --browser` only if nobody is signed in or the sign-in has ended. It opens a browser, so tell the person to finish there.
3. Run `oxagen workspace current --json` and show the active organization and workspace. Ask whether it is the right one. Switch with `oxagen workspace use <org/workspace>` if not.
4. Run `oxagen agent status --json`. If Claude Code is already enrolled and healthy in that workspace, say so and skip to step 6. If it is enrolled in another workspace, tell the person both names and ask which one it should report to before you change anything.
5. Tell the person what enrollment adds: a device key, a collector service that records Claude Code's runs, hooks, and the `oxagen` MCP entry. Wait for a yes. Then run `oxagen agent enroll --harness claude-code`, with `--token` when the person gave one. If the person also uses Codex, Cursor or Stella on this machine and gave no token, offer `--all` instead. The CLI refuses `--all` with a one-time token.
6. Run `oxagen agent status --json` again and summarize it: the workspace, the agent, and whether the daemon and hooks are healthy.
7. End with the next step: "Start a new Claude Code session. Oxagen's MCP server and steering load at session start. Then run `/oxagen:doctor` to confirm."

If a step needs the person (a browser sign-in, a choice of workspace, consent to install), ask and wait. Never ask them to paste an API key or a token into the chat. Point them to `oxagen login --token` in their own terminal instead.
