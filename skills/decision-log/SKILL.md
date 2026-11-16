---
name: decision-log
description: Keep a reviewable trail for long-running or unattended agent work: one TSV row per decision with what, why, evidence and result. Use for overnight runs, multi-PR programs and anything the owner will review after the fact.
---

# Decision log

One file, one row per decision. Cells are single-line. Evidence is a pointer, never a paragraph.

## Columns

| Column | Content |
|---|---|
| `ts` | ISO 8601 timestamp |
| `phase` | Workstream or phase |
| `decision` | What was chosen or done, one line |
| `why` | The reason in plain words |
| `evidence` | Commit hash, PR number, `file:line`, or artifact path |
| `result` | Outcome: `tests green`, `merged`, `reverted`, `open`, `NOT VERIFIED` |

## What to log

Decision points and checkpoints: a fork chosen, a unit finished with its verification result, a pivot or revert with its trigger, a blocker, a gate fixed, anything decided on the owner's behalf. One row per loop iteration. Skip trivia.

## Rules

- Write rows the way you would tell a teammate. Plain words.
- Strip tabs and newlines from cells. Prefix a cell that starts with `=`, `+`, `-` or `@` with a single quote so a spreadsheet does not run it.
- No secrets, tokens or personal data in any cell.
- Local by default. Commit the log only when a reviewer needs the trail to trust the result.

Adapted from pstack's show-me-your-work skill in github.com/cursor/plugins; Copyright (c) 2026 Lauren Tan; MIT License.
