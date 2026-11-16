---
name: blast-radius
description: Find what a change could break outside its own diff before it ships, and prove the one fact it is safe because of by running real code. Use for "what could this break", "blast radius of X", or a small diff you do not trust yet.
---

# Blast radius

Listing callers is not the job; a search does that. The job is the breakage a search will not show.

## Do not trust the writeup

A convincing paragraph reads the same whether it is true or not. For each fact the change's safety depends on, push it as far down this ladder as is cheap and say where it stopped:

1. You said so. Worth nothing alone.
2. You pointed at the line: a real `file:line` or the library's own source.
3. You walked the failure step by step and it cannot reach.
4. You ran it: a script or test that calls the real code and fails loudly if you are wrong.
5. You reproduced it in the running app or against the real store (read-only).

## Steps

1. **Read the change.** What it adds, changes and deletes, including what the diff does not spell out.
2. **Find the one fact it is safe because of.** Most risky-looking changes rest on one fact. Find it.
3. **Look where search stops.** Stored data that now matches a widened filter. Scheduled jobs and their order. What runs on first start, after restart, on teardown. Data that crosses a process or network boundary as JSON. Pinned library versions and local patches.
4. **Rate each risk honestly:** chance and cost. Keep confirmed risks; list cleared ones separately with why.
5. **Prove the one fact** with a script or test against the real code, and paste what happened.

## Hand back

- **What it does**, including the non-obvious part.
- **The one fact it is safe because of**, the ladder step reached, and the proof. If unproven, write "unproven".
- **Risks:** how each breaks, `file:line`, chance and cost, how to check.
- **Cleared:** what you checked and why it is fine.
- **Before merge:** the cheapest test or repro that would catch the real bug.

Adapted from pstack's blast-radius skill in github.com/cursor/plugins; Copyright (c) 2026 Lauren Tan; MIT License.
