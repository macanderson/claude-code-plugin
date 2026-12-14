---
description: "See what the workspace's agents spent over a period, grouped by agent, model, tool, person, work item or MCP server."
argument-hint: "[7d|30d|YYYY-MM-DD..YYYY-MM-DD] [by agent|model|tool|operator|work_item|mcp_server]"
allowed-tools: mcp__oxagen__get_spend, mcp__oxagen__get_sandbox_spend
---

# /oxagen:spend

Read `$ARGUMENTS` for a period and a grouping. The defaults are the last 7 days, by agent. Compute the UTC dates for `period: { from, to }`.

Call `get_spend` with the period and `groupBy`. Figures come in micros: divide by 1,000,000 for dollars. Show:

- the period total, and the share accepted
- a table of the top ten rows, each with its cost, its share of the total and its costliest run
- for agents and people, the lines shipped and the spend per shipped line
- the cost of cache keep-alives, if it is not trivial

If the workspace runs cloud sandboxes, also call `get_sandbox_spend` for the same days and add the sandbox minutes and their cost by cloud environment.

Note which figures Oxagen observed and which a provider reported, as each row's basis says.
