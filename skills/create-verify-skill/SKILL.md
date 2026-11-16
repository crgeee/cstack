---
name: create-verify-skill
description: Generate a project-local verify-<app> skill that drives the real app the way a user or scheduler does and captures evidence. Use when a repo has no scripted way to prove a change works, or for "make a verify skill for this repo".
---

# Create a verify skill

Every project needs a scripted way to start the real thing, exercise it, and keep evidence. This skill writes that as a project-local skill, `verify-<app>`, in the repo's own skills folder.

## 1. Read the repo, ask little

Answer from the code; ask the owner only what you cannot observe.

- **Surface:** what is actually used? Web UI, CLI, API, scheduled jobs, an agent. Pick the main one, note the rest.
- **Run:** the repo's own documented start command, ports, env, seed data, auth.
- **Drive:** existing harnesses first (browser tests, CLI helpers, curl-able endpoints, dry-run flags). Add a generic recipe only if none exists.
- **Observe:** screenshots, transcripts, response bodies, logs, exit codes, store state.
- **Isolate:** can a second instance run beside the live one? If not, the skill must refuse to drive the shared instance.

If the checkout does not start, fix or report that first.

## 2. Write the skill

Sections, each with real commands from this repo:

- **When required:** which paths in the repo make this verification mandatory on a PR.
- **Launch:** exact command and how to tell it is ready from an empty data dir.
- **Doctor:** one read-only check: right build, port or lock owned by us, auth valid. Missing evidence is a fail, not a pass.
- **Drive:** the recipe with stable handles (labels, routes, command names). For scheduled or background paths: the same code path with writes disabled, against real inputs.
- **Evidence:** what to capture and where it goes. Exercise the real path, not internal setters. Capture the action and the resulting state.
- **Not verified:** how the report marks paths that could not be exercised.
- **Cleanup:** remove only what the run started. Never kill by process name. Evidence survives cleanup.
- **Safety:** no production writes, no live side effects, refuse during windows where the live system must not be disturbed.

## 3. Map the features

Add one short file per main feature (start with 3 to 5): how to reach it, what correct looks like, what evidence proves it.

## 4. Prove the skill once

Run it end to end on one feature: launch, doctor, drive, capture, clean up. Confirm the evidence still exists afterwards. A verify skill that has never run is a guess.

## 5. Keep it honest

When a feature changes, update its map file in the same PR.

Adapted from pstack's create-verification-skill in github.com/cursor/plugins; Copyright (c) 2026 Lauren Tan; MIT License.
