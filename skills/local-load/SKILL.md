---
name: local-load
description: "Use before running a heavy build, full test suite, browser job, or other load on a shared development machine."
---

# Local load

## Rule

Run one heavy job at a time on a shared development machine. Wait for acceptable
load, available memory and free disk before starting.

## Incident

Local verification ran alongside a CI job on the same laptop. Memory and disk
pressure slowed both jobs and made failures hard to diagnose.

## Check

Run [wait-quiet.mjs](../../scripts/wait-quiet.mjs) on the work volume. Whoever
coordinates the host checks that the heavy slot is free and assigns it to one
job at a time.

## Apply

Acquire the host's heavy slot, then run the quiet check against the work or
scratch path. If the check times out or the disk floor fails, release the slot
and free capacity before trying again. Release the slot when the heavy job ends.
