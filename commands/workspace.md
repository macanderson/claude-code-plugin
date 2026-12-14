---
description: "Show the Oxagen workspace this machine reports to, or switch to another one."
argument-hint: "[org/workspace]"
allowed-tools: Bash(oxagen workspace:*)
---

# /oxagen:workspace

Argument: `$ARGUMENTS`.

- **No argument:** run `oxagen workspace current --json` and `oxagen workspace list --json`. Show the active workspace, how this machine reports to it, and the other workspaces the person belongs to.
- **An `org/workspace` argument:** this machine will take its sends from the new workspace, and runs will record to it. Say that and confirm, then run `oxagen workspace use <org/workspace>`. If the command warns that work still runs for the old workspace, show the warning and ask before you add `--keep-running`.

After a switch, tell the person to start a new session so the new workspace's steering loads.
