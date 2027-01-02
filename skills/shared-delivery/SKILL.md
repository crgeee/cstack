---
name: shared-delivery
description: "Use when changing shared behavior, templates, integrations or defaults across multiple consumers."
---

# Shared delivery

## Rule

Discover consumers independently of the feature registry. Define the behavior
once and let each consumer supply its identity, policy and provider settings.
Follow the path from the shared implementation to each actual entry point.
Treat new scaffolds as consumers too. Apply an owner's request about shared
behavior to every consumer unless they name one.

## Incident

A feature existed in a common library but several consumers never invoked it.
Tests used the same hand-maintained list as the implementation, so omissions
passed. New consumers copied the gaps. A separate provider also appeared ready
because a local fallback succeeded. An owner also had to repeat a correction
because it was applied only to the consumer under discussion.

## Check

Generate a report in the consumer's test suite. Discover targets from the
workspace, routes or deployment inventory. Declare requirements separately.
Collect passing evidence from executed assertions. Add a temporary consumer
through the real generator and exercise the same contract. Remove one binding
to prove the check fails. Run the checker against the generated report.

```sh
node .cstack/scripts/check-coverage.mjs < report.json
```

Example input with synthetic identifiers follows.

```json
{
  "targets": ["client", "worker"],
  "requirements": ["restore"],
  "results": [
    { "target": "client", "requirement": "restore", "status": "passed", "evidence": "restore.test" },
    { "target": "worker", "requirement": "restore", "status": "excluded", "reason": "stateless by design" }
  ]
}
```

The checker verifies completeness and uniqueness. It cannot authenticate
evidence or discover omitted targets itself. Review exclusions in source.
Reserve them for inapplicable requirements. A missing credential or untested
device remains unverified. Use non-sensitive identifiers in reports and logs.

## Apply

Test an existing consumer, a second with different configuration, and a fresh
one. Check both first use and migration from saved state. Where applicable,
exercise missing configuration, denied access, cancellation, retries and
isolation between consumers. Assert visible outcomes and persisted effects.
Run the affected consumers for isolated edits and the full matrix for shared
changes or uncertain impact. Keep service-specific commands in the consumer.
