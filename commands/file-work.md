---
description: "Turn something from this session (a bug you found, a follow-up, unfinished work) into an Oxagen work item."
argument-hint: "[what the work is]"
allowed-tools: mcp__oxagen__draft_record, mcp__oxagen__create_work_item, mcp__oxagen__list_work_items, Bash(git remote:*)
---

# /oxagen:file-work

File a work item from `$ARGUMENTS`. With no argument, take the follow-ups from this session: work you deferred, a bug you noticed but did not fix, a checklist item you could not meet. List them and ask which to file.

1. **Check for a duplicate.** Call `list_work_items` with `query` set to a few words from the subject. If an open item already covers it, show it and ask whether to file anyway.
2. **Draft.** Call `draft_record` with `kind: "work_item"` and a description that holds what you know: what is wrong or missing, where (files and lines), how to reproduce it, and what done looks like. Never put a secret in it.
3. **Confirm.** Show the drafted subject, description and labels, and the fields stella could not fill. Ask the person to confirm or change them.
4. **Create.** Call `create_work_item` with the confirmed fields. Set `repository` from `git remote get-url origin` when the item belongs to this repository. Set an `idempotency_key` so a retry does not file it twice.

Reply with the new item's ID and link. Triage reads it next.
