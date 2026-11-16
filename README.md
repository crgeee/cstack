# cstack

Shared agent skills for our repos. Each skill is one Markdown file an agent (Claude Code, Codex or any other) reads and follows. Repo-specific rules stay in each repo's `AGENTS.md`; cstack holds what is the same everywhere.

## Skills

| Skill | Use it when |
|---|---|
| [correct](skills/correct/SKILL.md) | The owner corrects a mistake that has happened before: turn it into a check, not a note. |
| [interrogate](skills/interrogate/SKILL.md) | Before merging a risky change: report only defects proven by a failing test or repro. |
| [blast-radius](skills/blast-radius/SKILL.md) | "What could this break?" Find the one fact a change is safe because of and prove it. |
| [prove-it-works](skills/prove-it-works/SKILL.md) | Before saying done, and after every merge that changes behavior: check the real thing. |
| [create-verify-skill](skills/create-verify-skill/SKILL.md) | A repo has no scripted way to drive the real app and capture evidence. |
| [root-cause](skills/root-cause/SKILL.md) | Any bug, failed run or flaky test, before proposing a fix. |
| [decision-log](skills/decision-log/SKILL.md) | Long or unattended runs the owner reviews afterwards. |

## Use in a repo

**Claude Code:** add the marketplace once, then install the plugin.

```
/plugin marketplace add crgeee/cstack
/plugin install cstack@cstack
```

**Codex and other agents:** clone this repo beside your projects and point the repo's `AGENTS.md` at the skills you want, for example:

```
Shared skills: ~/Projects/cstack/skills/<name>/SKILL.md (correct, interrogate, blast-radius, prove-it-works, root-cause).
```

**Repo-specific versions:** when a repo needs its own paths, guards or limits in a skill, keep a short local skill that names those and defers to the cstack skill for the method.

## Rules for changing cstack

- A skill is method, not project facts. No repo paths, secrets, names or data.
- Change a skill only for a reason that showed up in real work; say which in the commit.
- Keep each skill short enough to read in a minute.

## Credit

Several skills are adapted from pstack (github.com/cursor/plugins), Copyright (c) 2026 Lauren Tan, MIT License. Each adapted file says so on its last line.
