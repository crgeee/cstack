---
name: prove-it-works
description: Before declaring a task done, verify the real artifact (run the feature, read the actual value, check the live record), not a proxy. Use at the end of every task and after every merge that changes behavior.
---

# Prove it works

"Tests pass", "review passed", "it compiles" and "the agent said so" are proxies. Done means the real thing was observed doing the right thing.

## Check the real thing

- Run the changed path the way it really runs: the real command, the real schedule entry, the real page.
- Read the actual value: the record in the store, the file on disk, the response body. Not a cache, a summary or a status badge.
- For data paths, run the code against the shapes in the real store (read-only), not only fixtures.
- When a check fails, suspect the way you observed before you suspect the system.

## Before merge and after

- **Before merge:** run the changed path from the branch against real inputs with writes disabled. Paste the output in the PR.
- **After it ships:** look at the first real run. A feature that runs nightly is not verified until one night's result has been read. Put the check on your list at merge time; do not wait to be asked.

## Script the check

A script that re-runs the same comparison beats a one-time look. Keep its output where a reviewer can find it.

## Say what you did not verify

If a path cannot be exercised safely, write "NOT VERIFIED: <path> because <reason>". Never let a skipped check read as a pass.

Adapted from pstack's principle-prove-it-works skill in github.com/cursor/plugins; Copyright (c) 2026 Lauren Tan; MIT License.
