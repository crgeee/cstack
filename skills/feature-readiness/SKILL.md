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

Close every known gap, or name its blocker and what clears it. An owner had to
correct a release plan that listed gaps as fine to leave out.

## Failure after release

A review before a first store release found that the app could not report a
crash, and had no way out if saved state crashed it at every launch.

- Build each crash or analytics event from a list of allowed fields. Removing
  known private fields lets new ones through. Plant a name and typed text in a
  test event and assert that neither leaves the device.
- Count launches that never finish. After repeated failures, offer a fresh
  start that keeps the user's records and settings, and test it with state
  that crashes.
- Stop a production build when a paid feature or service it ships is not
  configured. Allow one named, reviewable opt-out.
- Keep one command for the full release check. Report a check that could not
  run as not passed, and list what still needs a person or a device.

## External delivery

A local export passed while a clean remote install rejected the dependency
graph. Signing was configured separately from upload access. Record a result
for each relevant stage, including installation, build, upload, processing and
first use. A successful fallback cannot establish that a provider works.

- Start from a clean checkout or the actual packaged input. Check ignored files,
  runtime and package manager versions, immutable dependency installation and
  the intended target. Share toolchain pins between local, CI and remote builds.
  Prefer maintained ecosystem validators. Test a known bad input as well.
- Before a metered operation, check allowance, pending duplicates, automatic
  triggers and retry authority. Verify the destination and credential scope
  without printing secrets. Distinguish creating an artifact from distributing
  it. If delivery alone fails, reuse the verified artifact by immutable ID.
- For a handoff, state prerequisites and working directory. Cover a fresh
  checkout, authentication on a trusted device, the expected result and where
  to stop before side effects. Skip setup already confirmed by the operator.

### Check the artifact before a release

A hosted job failed before its setup hook because a required input was missing.
In another check, changing the selected target left the previous target's
content in the output. Both passed source-level checks.

- Declare expected files independently of the output. Run
  `node .cstack/scripts/check-artifact.mjs ROOT EXPECTED.json` on a source
  directory or an unpacked artifact. The JSON array accepts relative paths
  for required nonempty files and objects with `path` and `sha256` for exact
  bytes. Use a trusted lowercase digest of a small target-specific file.
- Test the check by removing a required file in a disposable copy and swapping
  the target-specific file. Both must fail. For multiple targets, build A,
  B, then A again and check each result against its own expectations.
- Exercise the packaged entry point. File checks alone cannot verify runtime
  behavior. Keep provider-specific commands and identifiers in the consumer.
