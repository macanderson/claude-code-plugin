---
description: "Read the report of an Oxagen run, by default this session's latest finished run: what it cost, where the time went, what it shipped."
argument-hint: "[run id]"
allowed-tools: mcp__oxagen__list_recent_runs, mcp__oxagen__get_run_report, mcp__oxagen__get_run_cost
---

# /oxagen:run

Show a run's report.

1. With a run ID in `$ARGUMENTS`, use it. Otherwise call `list_recent_runs` with `limit: 10`, show them, and ask which one. The newest is usually this session.
2. Call `get_run_report` for it.
3. Summarize it in at most ten lines:
   - the prompts sent, and the cost of the first turn against the steering that followed
   - where the wall-clock time went: model, tools, waiting on the person, idle
   - the repeated and failed calls, especially failures from a broken setup
   - the cache hit rate, and the tool error, ask, reject and deny rates
   - the pull requests it opened and merged, with the cost per merged pull request

Then name the one change that would have made the run cheaper or faster, such as a steering record, a template fix or a missing tool. Base it on the report, not on a guess.
