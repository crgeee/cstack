---
name: repo-weight
description: "Use when adding binaries, design evidence or baselines, choosing a clone strategy, or planning a history rewrite."
---

# Repository weight

## Rule

Keep screenshot sets and generated baselines out of Git. An approved design can
keep its renderable source, a short README and up to three small contact sheets
within the configured file and change limits. Store baselines in CI artifacts
keyed by commit. Use blobless clones for large repos, or shallow fetches for jobs
that only need the current revision.

## Incident

Screenshot and baseline churn inflated Git history and full clones. Deleting
the files from the checkout left the old blobs in history.

## Check

Run [check-repo-growth.mjs](../../scripts/check-repo-growth.mjs) locally and in
CI. The reviewer checks contact-sheet count and evidence storage before merging.
The Claude Bash hook flags large binaries before common staging commands.

## Apply

Attach full screenshot sets to the review. Meet the byte budgets and document
any asset allowlist in the consumer repo. For a history rewrite, get the owner's
explicit approval and empty the PR queue. Freeze writes, make and verify a full
backup bundle, rewrite a disposable clone, measure the result, and agree on
recovery and re-clone steps before updating remote refs.
