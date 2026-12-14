---
description: "Draft a steering record from your words, check it, and open the steering PR that publishes it."
argument-hint: "<the rule, procedure or fact, in your words>"
allowed-tools: mcp__oxagen__draft_record, mcp__oxagen__search_steering, mcp__oxagen__read_steering, mcp__oxagen__propose_steering, Bash(oxagen check:*), Bash(oxagen steering:*), Bash(git remote:*)
---

# /oxagen:new-record

Turn `$ARGUMENTS` into a steering record and propose it. Follow the `steering-records` skill for every field and rule.

1. **Look for an existing record.** Call `search_steering` with the key words. If a record already says this, or says the opposite, show it. Ask whether to change that record or add a new one. A record that contradicts an active one fails the conflict check.
2. **Draft.** Call `draft_record` with `kind: "record"` and the person's words as `description`. Show the fields and the reason given for each classification. Then check the draft against the skill:
   - Does it hold one idea?
   - Is the body in the imperative?
   - Does a `must` or `should` record stay under 120 words?
   - Is `load` as narrow as the rule allows?
   - Does a repository-scoped record name its `repos`?
3. **Confirm.** Show the finished file: frontmatter and body. Ask the person to approve it or change it. Never write `id`, `hash` or `provenance`.
4. **Propose.** Call `propose_steering` with the file under `steering/<folder>/<record ID>.md`, a title, and a rationale in the person's words. If the person works in a clone of the steering repo instead, write the file there, run `oxagen check <path>`, fix every finding, and tell them to push a branch.
5. **Report** the steering PR's link and its checks. The record steers no run until the PR merges. In team and regulated workspaces, a reviewer must approve first.
