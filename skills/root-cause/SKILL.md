---
name: root-cause
description: When debugging, trace the symptom back to the first place the system went wrong and fix it there. Use for any bug, failed run or flaky test before proposing a fix.
---

# Fix the root cause

The symptom is where a wrong state became visible. The root cause is the first place the system did something it should not, or failed to handle a state it should handle.

## Steps

1. **Reproduce first.** No repro, no fix.
2. **Read the actual error and state.** Do not guess. If the saved error is truncated or missing, fixing that is step one.
3. **Ask why at each step** until the answer is a wrong decision in the code, not a consequence of an earlier one.
4. **Is the triggering state legitimate?** If the system may be in that state, the code that broke on it is the root cause: handle the state there. If the state should never exist, find what created it.
5. **Fails only after a restart or on first run?** Suspect persisted state first: config, caches, lock files, stored records.
6. **Fix the pattern, not the instance.** Find every place with the same fault.
7. **A flaky check is a bug** in the code or in the check. Count how often it fails, read failing and passing runs side by side, and fix whichever is wrong. Never retry it green.
8. **Leave a cheap signal.** If the deciding fact took a deep dig, add the always-on line that would have shown it at first look.

## Not a fix

- A guard for a state that should never exist.
- A retry around an error nobody read.
- A workaround that needs a paragraph to justify.

Adapted from pstack's principle-fix-root-causes skill in github.com/cursor/plugins; Copyright (c) 2026 Lauren Tan; MIT License.
