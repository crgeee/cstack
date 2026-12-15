---
name: worktree-hygiene
description: "Use when creating, switching, or cleaning up linked Git worktrees."
---

# Worktree hygiene

## Rule

Keep worktrees and scratch on a volume excluded from indexing. Cap linked
worktrees, update the clean primary checkout first, and keep dependencies and
generated configuration local to each worktree. Clean up after merge.

## Incident

Abandoned worktrees and task processes filled a shared machine. Shared generated
configuration also crossed checkout boundaries and invalidated verification.

## Check

[worktree.mjs](../../scripts/worktree.mjs) checks the primary checkout, enforces
the cap and checks merge evidence before removing a clean worktree.
Verify indexing exclusion and task-owned service cleanup on the host.

## Apply

Set `CSTACK_WORKTREE_ROOT` to the chosen root. Fast-forward the primary checkout
to the base, then run `worktree.mjs new BRANCH`. After merge, stop task-owned
services and run `worktree.mjs remove PATH`. Supply `--pr NUMBER` for squash
merges. Keep worktrees with changes or unmerged tips.
