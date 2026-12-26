---
name: learnings-intake
description: "Use after an owner correction or when proposing that a repository-specific lesson become a shared cstack skill."
---

# Learnings intake

## Rule

Record the owner's correction and its check in the source repo the same day.
Promote only rules that change decisions across repos and have incident evidence.
Keep product details, private paths, identities and secrets in the source repo.

## Incident

Important corrections lived in chat and scattered project notes. New agents
repeated the mistakes because briefs and checks carried neither the lesson nor
its cause.

## Check

[check-skills.mjs](../../scripts/check-skills.mjs) requires an incident and check
in CI. The maintainer reviews the generalization and asks for a check that detects
a real violation before accepting an update.

## Apply

Use pstack's `reflect` to identify durable lessons and `correct` for recurring
classes with two evidenced occurrences. Prefer a structural or executable check.
Open a cstack PR with the sanitized incident, rule, check and application.
Update the changelog and point consuming repos at the released skill.

## Public contributions

Review the entire outgoing commit range, author metadata and proposed public
text. Recreate failures with synthetic fixtures. Remove source identities,
paths, internal links, logs and provider details. Never publish a raw transcript
or assume a private attachment remains private when linked. Keep the upstream
check portable and the source-specific reproduction in its original repository.
