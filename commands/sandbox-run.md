---
description: "Start an agent on this repository in its own Oxagen cloud sandbox, with a prompt or an open terminal, and follow its state."
argument-hint: "[prompt] [--harness claude-code|codex|stella] [--size small|medium|large|xlarge] [--branch name]"
allowed-tools: mcp__oxagen__launch_sandbox_run, mcp__oxagen__list_sandbox_runtimes, mcp__oxagen__get_sandbox_run, mcp__oxagen__get_sandbox_run_trace, Bash(git remote:*), Bash(git rev-parse:*), Bash(git status:*), Bash(oxagen workspace current:*), Bash(oxagen sandbox:*)
---

# /oxagen:sandbox-run

Start a sandbox run from `$ARGUMENTS`.

1. **Work out the target:**
   - the repository: `git remote get-url origin`, written as `owner/name`
   - the branch: `--branch`, or else the current branch
   - the workspace slug: `oxagen workspace current --json`
   
   The sandbox clones from the forge, so warn the person when the branch has commits or changes that are not pushed.
2. **Pick the runtime.** Call `list_sandbox_runtimes`. With none, suggest `/oxagen:sandbox-template`. With more than one, ask which. Take the harness and size from the arguments, or else from the runtime's defaults. The harness must be one the runtime installs.
3. **Confirm.** Show the repository, branch, harness, runtime, size and its price, and the prompt. With no prompt, the run opens a terminal instead. Ask "Start the run?" and wait for a yes.
4. **Launch.** Call `launch_sandbox_run`.
5. **Follow.** Call `get_sandbox_run` and report the state. If the launch was refused or the run failed to start, read `get_sandbox_run_trace` and say which step failed and why. Give the run's link in Oxagen. For a terminal run, tell the person that `oxagen sandbox attach <run>` opens it. For a run with a prompt, offer `/oxagen:watch-run`, which tells the person when the run needs them or ends.

The run bills the model accounts its account source names, and Oxagen cloud bills the sandbox minutes.
