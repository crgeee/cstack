---
name: delivery-queue
description: "Use before opening, reviewing, updating or merging pull requests in a shared queue, or when changing when and how hosted CI runs."
---

# Delivery queue

## Rule

Keep at most three PRs ready for review. Drafts hold work that is not ready and
do not count. Combine same-day changes to shared files in one PR.
Read review threads when a PR opens and watch it until it merges or closes.
Merge one authorized PR at a time. Update the next PR from the base before
its required checks run.

## Incident

Several parallel PRs competed for runners. Repeated pushes restarted checks,
and unresolved review threads held an otherwise green PR for hours. Later, with
several agents in one repo, unfinished drafts filled the limit and finished
work had to wait outside the queue.

## Check

Run [pr-queue.mjs](../../scripts/pr-queue.mjs) before marking a PR ready. The Claude
Bash hook warns when the queue is full. GitHub branch protection checks required
runs and resolved conversations.

## Apply

At the limit, resolve a blocker in the existing queue before adding to it.
When several people or agents share a repo, agree on a merge order and who
owns each shared file. Do large moves after the open feature PRs merge.
Run the fast deterministic checks before pushing. Address each finding with a
fix or evidence, then resolve the thread. Confirm the actual merge or closure.

## Hosted CI cost

Each push to a draft ran the full suite, and merging ran it again. Running two
exports at once was faster on a workstation but not on a hosted runner, where
one export already used both cores. Later hosted runs of similar changes took
anywhere from 23 to 35 minutes, so a single before and after run proves little.

- Work in a draft and mark it ready once. Skip jobs while `draft` is true and
  include `ready_for_review` in the workflow's `pull_request` types.
- Cancel superseded runs. Put the draft state in the concurrency group. In a
  shared group, a skipped draft run cancelled the full run queued before it.
- Repeat checks after merging only if they cover something the PR run did not,
  such as direct pushes or a base that moved.
- Run static checks alone for documentation and pinned tooling. An upgrade of
  pinned agent instructions once cost a full 30-minute run. For shared code, choose
  targets from the actual imports and keep a manual run that covers them all.
  Name what the sample can miss and which later gate catches it.
- Judge a speed change by several complete hosted runs of similar changes.
  Keep it only if the typical hosted time falls.
- If every job fails within seconds and has no steps, read the run annotations
  before debugging. An exhausted Actions budget looks like a red check.
