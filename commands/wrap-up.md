---
description: "Close out this session in Oxagen. Report the checklist items you met, keep the lessons, file the leftovers, and record a reflection."
allowed-tools: mcp__oxagen__remember_lesson, mcp__oxagen__record_reflection, mcp__oxagen__create_work_item, mcp__oxagen__draft_record, mcp__oxagen__link_run_work_items, Bash(oxagen work:*), Bash(git log:*), Bash(git status:*)
---

# /oxagen:wrap-up

Leave a clean record of this session before it ends. Show the person what you will record at each step, and let them change it.

1. **Work items.** If this session worked on work items and is not linked to them yet, call `link_run_work_items`. Inside a work order's run, run `oxagen work checklist`. Then run `oxagen work report <item-key>` with evidence for each item you met, and with `--unmet` and the reason for each you could not meet.
2. **Lessons.** List what the person taught you this session: corrections, refusals, preferences, decisions. Keep the ones they confirm with `remember_lesson`.
3. **Leftovers.** List the work this session found but did not do. File each one the person confirms, as `/oxagen:file-work` does.
4. **Reflection.** Call `record_reflection` with:
   - `outcome`: `completed`, `failed`, `cancelled` or `unknown`
   - `summary`: one paragraph on what shipped, naming the commits and pull requests
   - `grades`: `work` from 1 to 5, and a grade from 1 to 5 for each tool that helped or got in the way
   - `lessons`: the lessons from step 2 that you have not kept yet
   
   Be honest in the grades. A run that stalled should say so.

End with one paragraph the person can paste into a pull request or a status update.
