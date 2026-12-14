---
description: "Keep something you taught the agent in this session, a correction, preference, refusal or decision, as an Oxagen lesson that can become a steering record."
argument-hint: "<the lesson, in your words>"
allowed-tools: mcp__oxagen__remember_lesson, Bash(git remote:*)
---

# /oxagen:remember

Keep `$ARGUMENTS` as a lesson. With no argument, look back over this session for the times the person corrected you, refused something, stated a preference or made a decision. List them and ask which to keep.

For each lesson, call `remember_lesson` with:

- `statement`: what the person corrected, refused, preferred or decided, and why, in one or two sentences. Use their words, and name what prompted it.
- `kind`: what the lesson would be as a steering record. Use `preference` for how they want agents to work, `procedure` for steps they want followed, `code-rule` for a rule about code, and `memory` when none fits.
- `repos`: this repository, when the lesson is about it, as `github.com/<owner>/<name>` in lowercase.
- `applies_to`: path globs, when the lesson is about certain files.
- `evidence`: leave it empty unless you know the run's frame numbers.

Leave out anything the repository or its docs already say. Oxagen stores the lessons when the run ends. A curator may propose them as steering records, and a person reviews that PR. To make a rule binding now, use `/oxagen:new-record`.
