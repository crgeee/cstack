# cstack

The thin shared layer our repos put on top of [pstack](https://github.com/cursor/plugins/tree/main/pstack). pstack gives the method and is used as published, not rewritten. cstack holds only what pstack cannot:

| Part | What it is |
|---|---|
| `pstack.pin.json` | The one pstack revision and checksum every repo and agent uses. |
| `scripts/setup-pstack.mjs` | Downloads that revision once into `~/.cache/cstack`, checks the SHA-256, prints the skills path. `--offline` fails instead of downloading. |
| `overlay/house-rules.md` | Our rules that apply in every repo and win over a pstack skill. |
| `scripts/check-repo-growth.mjs` | Fails a change that adds more than a byte budget of new or binary files outside allowed folders, or pushes the checkout over its budget. Configure with `.repo-growth.json` (`base`, `maxAddedBytes`, `maxFileBytes`, `allow`, `checkoutBudgetBytes`). |

Shared tooling (lint rules, baseline helpers, orchestration scripts) moves here as it is extracted from a repo.

## Use in a repo

1. Clone cstack beside your projects (or add it as a submodule at a tag).
2. In the repo's `AGENTS.md`: "Run `node <path>/cstack/scripts/setup-pstack.mjs`, read `overlay/house-rules.md`, then the pstack skills the task needs."
3. Reference a cstack **tag**, so a pin bump reaches the repo only when the repo moves its tag.

Works the same for Claude Code, Codex and Cursor: all read the same files.

## Maintain

- **Bump the pin** deliberately: read the upstream diff between the old and new revision first (these are instructions our agents will follow), note anything that conflicts with the house rules, then update `revision`, `sha256` and `pinned`, and tag a release. The script prints the digest it got when the checksum does not match.
- **House rules grow only from real incidents.** Name the incident in the commit.
- **Nothing project-specific** here: no repo paths, secrets, names or data.

## Credit

pstack is by Lauren Tan, MIT License. cstack does not copy its files; it pins and downloads them.
