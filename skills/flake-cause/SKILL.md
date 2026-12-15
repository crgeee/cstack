---
name: flake-cause
description: "Use when a test, required CI check or runner fails intermittently."
---

# Flake cause

## Rule

Find and record a cause before rerunning a failure. The second occurrence of
the same class gets a fix and a regression check.

## Incident

Repeated reruns hid a runner network fault and lock starvation. The fault
blocked other PRs and eventually turned the main branch red.

## Check

The reviewer checks the failure record for run, runner, error class, evidence
and cause before any rerun. On recurrence, require a reproducer or regression
check that fails on the old behavior.

## Apply

Collect logs, timings and environment differences while evidence is available.
Run a targeted diagnostic if needed to establish the cause. Put the fix in the
active delivery batch unless the incident needs immediate standalone repair.
