---
description: "Check why Oxagen's tools or steering are missing or failing in this session, and say how to fix it."
allowed-tools: Bash(oxagen:*), Bash(command -v:*), Read, mcp__oxagen__search_steering, mcp__oxagen__get_steering_sync_state
---

# /oxagen:doctor

Find out whether this session is wrapped by Oxagen, and if it is not, why. Run every check, then report one line per check (pass or fail) and the fix for each failure, using the table in the `oxagen-setup` skill.

1. **CLI.** Run `command -v oxagen && oxagen --version`.
2. **Sign-in and workspace.** Run `oxagen workspace current --json`.
3. **Enrollment.** Run `oxagen agent status --json`. Check the enrollment, the daemon, the hooks and the spool. A status run also writes MCP entries that are missing.
4. **MCP server.** Is a tool named `mcp__oxagen__search_steering` in this session? If not, the session started before enrollment, or the entry is missing. Note that `/mcp` lists the servers.
5. **Steering.** Call `search_steering` with `limit: 1`. A hit, or an empty list, passes. `no_wrapped_run` means the session reaches Oxagen without the enrolled entry.
6. **Published version.** Call `get_steering_sync_state` and report the workspace's steering version and when its newest record was published.
7. **Logs.** If anything failed and the cause is unclear, run `oxagen logs -n 30 --category error` and quote the newest relevant line.

If the enrollment is new since this session started, the fix is to start a new session.
