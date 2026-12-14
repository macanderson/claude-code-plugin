---
description: "Send the workspace's ready work to cloud sandboxes, one sandbox run per item, after you pick the harness, size and environment."
argument-hint: "[work item ids...]"
allowed-tools: mcp__oxagen__preview_ready_work_launch, mcp__oxagen__launch_ready_work, mcp__oxagen__list_ready_work
---

# /oxagen:send

Send ready work to cloud sandboxes. This starts paid sandboxes, so nothing launches until the person approves the exact list.

1. **Preview.** Call `preview_ready_work_launch`. It answers:
   - how many ready items have an approved Done Checklist
   - the model tiers and efforts they suggest
   - whether the person has a model account for each harness, and where to add one
   - each cloud environment, with its harnesses and the one recommended
   - the sizes with their prices
2. **Pick the items.** If `$ARGUMENTS` names items, use those. Otherwise call `list_ready_work` and show the items with an approved checklist. Ask which to send.
3. **Ask each choice the preview names:** the harness, the size and its price, the cloud environment when there is more than one, and the model tier and effort only if the person wants one for every item. Left out, each item runs on its own suggestion.
4. **Confirm.** Show one summary: the items, the harness, the size, the environment and the price per hour. Ask "Send these N items?" and wait for a yes.
5. **Launch.** Call `launch_ready_work` with exactly the confirmed `item_ids` and choices.

Report each item's state: started, queued or refused, with the reason. Runs past the cloud's limit wait in the queue and start as others end.

| Refusal | What to tell the person |
|---|---|
| `environment_choice_required` | Ask which environment, then launch again |
| `template_not_ready` | The environment's build is not ready. Run `/oxagen:sandbox-template` to check it |
| No model account for the harness | Name the page the preview gave for adding one |
