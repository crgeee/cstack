---
name: delivery-queue
description: "Use before opening, reviewing, updating or merging pull requests in a shared queue."
---

# Delivery queue

## Rule

Keep at most three PRs open. Combine same-day changes to shared files in one PR.
Read review threads when a PR opens and watch it until it merges or closes.
Merge one authorized PR at a time. Update the next PR from the base before
its required checks run.

## Incident

Several parallel PRs competed for runners. Repeated pushes restarted checks,
and unresolved review threads held an otherwise green PR for hours.

## Check

Run [pr-queue.mjs](../../scripts/pr-queue.mjs) before opening a PR. The Claude
Bash hook warns when the queue is full. GitHub branch protection checks required
runs and resolved conversations.

## Apply

At the limit, resolve a blocker in the existing queue before opening a PR.
Run the fast deterministic checks before pushing. Address each finding with a
fix or evidence, then resolve the thread. Confirm the actual merge or closure.
