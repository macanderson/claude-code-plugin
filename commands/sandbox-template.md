---
description: "Build a cloud environment for this repository, so agents can run it in Oxagen cloud sandboxes. Reads the repo, drafts the template, opens its steering PR, then builds and tests it."
argument-hint: "[starter: node|python|rust|go|polyglot] [services...]"
allowed-tools: mcp__oxagen__list_sandbox_runtimes, mcp__oxagen__generate_sandbox_template, mcp__oxagen__create_sandbox_runtime, mcp__oxagen__update_sandbox_runtime, mcp__oxagen__setup_sandbox_runtime, mcp__oxagen__check_sandbox_template, mcp__oxagen__get_sandbox_template_test, mcp__oxagen__get_sandbox_template_build_log, mcp__oxagen__list_environments, mcp__oxagen__create_environment, mcp__oxagen__list_repositories, mcp__oxagen__get_steering_pr, Bash(git remote:*), Bash(git ls-files:*), Bash(oxagen sandbox:*), Read, Glob, Grep
---

# /oxagen:sandbox-template

Give agents a cloud environment that can build and test this repository. Follow the `sandbox-templates` skill. Show the person each decision and its cost before anything is written.

## 1. See what exists

Call `list_sandbox_runtimes`. If a cloud environment exists, show its template, build state, harnesses, size, egress and environment. Ask whether to test it, change it, or add another. The plan limits how many a workspace holds, and the answer says how many.

Call `list_repositories`. If this repository (`git remote get-url origin`) is not linked to the workspace, the generator cannot read it. Offer a starter template, or ask the person to link the repository in Oxagen first.

## 2. Read the repository

Read the local checkout for what the generator misses, as the skill lists:

- toolchain files in subfolders
- system packages in CI workflows, `Dockerfile`s and `devcontainer.json`
- services in compose files
- environment variables the tests read
- hosts outside the public registries

Write down what you find, with the file each finding came from.

## 3. Preview

Call `generate_sandbox_template` with `preview: true`. With a starter in `$ARGUMENTS`, pass `starter: { id, services }`. Show:

- the Dockerfile, and each service's start script
- each gap, with the fix the skill gives
- what you found in step 2 that the preview lacks

Agree with the person how to fill each gap: a setup command, an egress host, an environment variable, or their own Dockerfile.

## 4. Write the template

On the person's go-ahead, call `generate_sandbox_template` with `preview: false`. It opens a steering PR. Give its link. The template exists once the PR merges, and under team or regulated governance a reviewer must approve it first. If the person chose their own Dockerfile, skip this step and use a `dockerfile` template in step 5.

## 5. Create or update the cloud environment

Ask for:

- the harnesses: `claude-code`, `codex`, `stella`
- the size, with its price from `list_sandbox_runtimes`
- the egress mode, with its hosts
- the environment whose secrets the sandboxes get

Call `list_environments`. Offer `create_environment` when none fits, such as a `sandbox` environment. Secrets are added in Oxagen, never through this chat.

Then call `create_sandbox_runtime` with `hostOperator: "oxagen"`, or `update_sandbox_runtime` for an existing one. Set the egress with `update_sandbox_runtime` once the runtime exists. If the person wants no choices at all, `setup_sandbox_runtime` does every step with defaults.

## 6. Build and test

The build queues on its own. When `list_sandbox_runtimes` shows it ready:

1. Call `check_sandbox_template`.
2. Call `get_sandbox_template_test` about every 15 seconds until it ends.
3. Report each service and toolchain as it passed or failed.
4. On a failure, read `get_sandbox_template_build_log`, find the failing step, and propose the fix. Then go back to step 3 or 5.

End with the runtime's ID and the next step: `/oxagen:sandbox-run` or `/oxagen:send`.
