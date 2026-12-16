---
description: "Hand the rest of this session's work to an agent in an Oxagen cloud sandbox, so it keeps going after you close the laptop."
argument-hint: "[harness] [size]"
allowed-tools: mcp__oxagen__launch_sandbox_run, mcp__oxagen__list_sandbox_runtimes, mcp__oxagen__get_sandbox_run, mcp__oxagen__link_run_work_items, Bash(git status:*), Bash(git remote:*), Bash(git branch:*), Bash(git rev-parse:*), Bash(git log:*), Bash(oxagen workspace current:*)
---

# /oxagen:handoff

Start an agent in a cloud sandbox that picks up where this session stops. The sandbox clones the repository from its forge, so it only sees what has been pushed.

1. **Check the branch.** Run `git status --porcelain` and `git rev-parse --abbrev-ref HEAD`. If there are uncommitted changes, or commits the remote does not have, say so and ask the person to commit and push first. Do not push for them unless they ask.
2. **Write the prompt.** Write a handoff prompt the new agent can act on alone:
   - the goal
   - what is done, naming the commits
   - what is left, as a numbered list
   - the decisions the person made in this session, and anything they refused
   - the commands that check the work
   - the work items involved
   
   Show it to the person and ask them to confirm or change it.
3. **Pick the sandbox.** Call `list_sandbox_runtimes`. If there is none, run `/oxagen:sandbox-template` first. Use the harness and size from `$ARGUMENTS`, or ask. Default to `claude-code`, and the runtime's own size.
4. **Confirm.** Show the repository, the branch, the harness, the runtime, the size and its price. Ask "Start the handoff run?" and wait for a yes.
5. **Launch.** Call `launch_sandbox_run` with the harness, the workspace slug from `oxagen workspace current --json`, the repository as `owner/name`, the branch, the runtime when there is more than one, and the prompt.
6. **Report.** Call `get_sandbox_run` and give the run ID, its state, and the link to the run in Oxagen. Tell the person that `oxagen sandbox attach <run>` opens its terminal, and offer `/oxagen:watch-run`, which tells them when the run needs them or ends.
