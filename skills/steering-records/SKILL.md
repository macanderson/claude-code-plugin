---
name: steering-records
description: "Write, change or review an Oxagen steering record, the Markdown file with YAML frontmatter that steers agents in a workspace. Use when drafting a record, editing files in a steering repo (oxagen-<workspace>), turning a lesson or a CLAUDE.md rule into a record, or reading why oxagen check failed."
---

# Writing a steering record

A steering record holds **one idea** for agents: a rule, a procedure, a fact, a preference, or a skill. It lives at `steering/<any folder>/<record ID>.md` in the workspace's steering repo. A skill lives in its own folder, `steering/skills/<record ID>/SKILL.md`, beside any files it uses.

## Frontmatter

```yaml
---
schema: steering-record/v1
lineage: acme.billing.refunds-over-100   # the record ID: lowercase, dot-separated, unique
label: Refunds over $100                 # a short name, at most 36 characters
description: "Refunds over $100 need a second person's approval."  # the index line, at most 200 characters
kind: constraint
effect: require                          # constraints only: require or forbid
force: must
scope: repository                        # workspace, repository or organization
repos:                                   # required with scope: repository
  - github.com/acme/payments
load: match
applies_to:                              # path globs, read by load: match
  - "src/refunds/**"
status: active
origin: user
---

Ask a second person to approve any refund over $100 before you call `issue_refund`.
```

| Field | Values | Meaning |
|---|---|---|
| `kind` | `business-rule`, `code-rule`, `constraint`, `procedure`, `fact`, `preference`, `memory`, `skill`, `decision`, `declassification` | What sort of statement it is. A `constraint` also needs `effect`. |
| `force` | `must`, `should`, `may`, `info` | How hard the rule is. `info` carries facts. |
| `scope` | `workspace`, `repository`, `organization` | Which runs it reaches. `repository` needs `repos`. |
| `load` | `always`, `match`, `relevant`, `mention` | When a run sees it (below). |
| `tools` | tool names, or `<server>__*` | Reach a run only when its toolbelt holds one of these tools. |
| `when` | object | A condition apart from the text. A record with `when` and no `load` loads `mention`. |
| `metadata` | the workspace's own fields | Checked against `.oxagen/metadata.schema.json`. |
| `name` | folder name | A skill's folder name. |

Pick `load` by cost. Every `always` record is in every session, so keep those few and short.

- `always`: rules every run must follow, whatever it works on.
- `match`: rules about certain files. Set `applies_to`.
- `relevant`: most records. The run sees the description in the index and reads the body when the work matches.
- `mention`: records a person or a work item names on purpose.

## Rules for the body

- **Write to the agent that will read it, in the imperative.** "Ask a second person to approve…", not "Refunds should be approved…".
- **Keep `must` and `should` records under 120 words.** Put detail in a `relevant` fact or a skill that loads on demand.
- **One idea per file.** Two rules make two records, so each can change or retire on its own.
- **Make the description stand alone.** An agent decides from that line alone whether to read the body.
- **Never write `id` or `hash`.** Oxagen writes them when the PR merges.
- **Never put a secret or personal data in a record.** The checks scan for both and fail the PR.

## Publishing

Nothing steers a run until its steering PR merges and Oxagen publishes a new version. Pick one of three paths:

1. **From an agent:** call `propose_steering` with the files, a title and your rationale. Leave `id`, `hash` and `provenance` out. Oxagen writes provenance with your agent and run.
2. **From the CLI:** `oxagen steering draft "<words>"` has stella draft the fields. `oxagen steering save … --open` saves them and opens the PR.
3. **From a clone of the steering repo:** write the file, run `oxagen check`, then push a branch and open the PR.

The PR gets one required check, `Oxagen steering`. It runs the schema check, the unique record ID check, the hash check, the secret and personal data scan, the conflict check against active records, and the metadata check. `oxagen check` runs the same checks locally. Who may merge depends on `steering/governance.toml`. In solo mode, Oxagen merges once the checks pass. In team and regulated modes, a reviewer must approve first.

## Do not edit

- The managed block in `README.md`, `AGENTS.md` and `CLAUDE.md`: the text between Oxagen's two marker lines.
- `steering/promotions/`.
- `tools/servers/*/tools.lock.json`.
- `policy/schema.cedarschema`. Oxagen generates the schema, and `oxagen steering schema` prints it.

Docs: https://docs.oxagen.sh/docs/governance/steering-repo
