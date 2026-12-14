---
description: "Turn this repository's agent instruction files (CLAUDE.md, AGENTS.md, Cursor rules, skills) into Oxagen steering records through one steering PR."
argument-hint: "[paths...] [--harness claude-code|codex|cursor]"
allowed-tools: Bash(oxagen steering import:*), Bash(git ls-files:*), Bash(git remote:*), Read, Glob
---

# /oxagen:import-rules

Move the rules this repository keeps for agents into the workspace's steering, so every agent reads one reviewed copy.

1. **Find the files.** Run `git ls-files` and pick out the instruction files: `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.cursor/rules/*`, `.cursorrules`, `.windsurf/rules/*`, `.clinerules`, `.github/copilot-instructions.md`, and the skills, commands and subagents under `.claude/`, `.agents/` and `.codex/`. Use the paths in `$ARGUMENTS` instead when it names any.
2. **Preview.** Run `oxagen steering import <paths> --json`, adding `--harness` if the person named one. It previews and writes nothing. It also reads the person's own harness folders, and their user instruction file (such as `~/.claude/CLAUDE.md`) as memories.
3. **Show the plan:**
   - each record it would add, with its kind, force, load and scope
   - each statement it would turn into a policy or a memory
   - the statements it leaves out because they conflict with a published record
   
   Ask the person which to keep.
4. **Import.** With their go-ahead, run `oxagen steering import <paths> --yes`. It opens one steering PR with every record and policy marked add, and stores each memory as a waiting memory.
5. **Report** the PR's link. Suggest a follow-up once it merges: slim the imported files down, so the repository stops carrying a second copy of the rules.
