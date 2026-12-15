---
name: feature-readiness
description: "Use when planning or reviewing feature delivery, production validation, or store releases."
---

# Feature readiness

## Rule

Ship catalogued errors with their location and cause, structured trace-ID logs,
start/success/failure analytics with a readout, metrics and alerts for customer
impact, and relevant records in the operator console.

## Incident

Features shipped with raw failure codes and missing telemetry. Operators could
see the symptom but could neither trace a failed request nor find its record.
A web-only check also left a device-only path unverified.

## Check

Review the feature's readiness checklist against a real user journey. Inject
a representative failure and follow its trace through logs, analytics, metrics,
alerts and operator views. Use pstack's `principle-prove-it-works`.

## Apply

Check realistic stored inputs when a change widens a batch. Read the first real
scheduled run and respect live-system quiet windows. Report any unexercised
path as `NOT VERIFIED`, including device-only behavior checked with a web
export, simulator or unit tests. Name the device check still owed.

Production OTA updates, paid cloud builds and store submissions need the owner's
approval for that release. Pricing and changes to paid entitlements are
owner-gated. Keep production verification read-only or dry-run.
