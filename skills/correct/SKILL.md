---
name: correct
description: Turn the owner's correction of a repeated agent mistake into a repo-level prevention, backed by two real occurrences. Use when the owner says "stop doing X", "prevent this in future", or corrects something that has happened before.
---

# Correct repeated mistakes

Use when the owner corrects a mistake that has happened before. Read the repo's agent rules (`AGENTS.md`, `CLAUDE.md` or equivalent) first. Stay inside the owner's scope: a correction is not permission to change product rules or unrelated behavior.

## 1. Establish the class

Look through recent commits, reverts, review threads and the agent rules for the underlying failure. Group occurrences by cause, not by similar wording.

- A class qualifies only after **two distinct occurrences**. A fix, its review and its revert describe one incident.
- Cite a commit hash, review link, log line or document location for each.
- If evidence is unavailable, say so. Never invent it.
- If no class qualifies, report that and change nothing.

## 2. Remove the opportunity to repeat it

Pick the first level that works:

1. **Architecture.** One owner per piece of state, one supported path per task. Migrate callers and delete the superseded path.
2. **Types, then lint or CI.** Make the invalid state unrepresentable. If types cannot express it, extend an existing lint or CI guard; its error must name the supported replacement.
3. **Regression test.** Pin the real failure in a deterministic test.
4. **Agent rules or docs.** Prose only for judgment calls that nothing above can enforce. Put the rule where the topic already lives.

## 3. Prove the prevention

For every new check, replay a real past instance in a scratch location: show the check fails for the intended reason, then show the corrected case passes. Record the command, exit status and output. A broken harness is not proof. If you cannot execute it, hand the repro to the caller and mark verification pending.

## Limits

Add no dependency. Never raise a ratchet, baseline, budget or coverage floor. Never bypass hooks or gates. One class per commit.

## Report

For each class: its two occurrences, the level chosen, why each higher level could not work, and the failing/passing evidence. Separate finished prevention from pending verification and from decisions the owner still has to make.

Adapted from pstack's correct skill in github.com/cursor/plugins; Copyright (c) 2026 Lauren Tan; MIT License.
