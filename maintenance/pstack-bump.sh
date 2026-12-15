#!/usr/bin/env bash
set -euo pipefail

old="$(node -p 'require("./pstack.pin.json").revision')"
new="$(gh api --method GET repos/cursor/plugins/commits -f path=pstack/ -F per_page=1 --jq '.[0].sha')"
[[ "$old" =~ ^[0-9a-f]{40}$ && "$new" =~ ^[0-9a-f]{40}$ ]]
if [[ "$old" == "$new" ]]; then
  echo "pstack is current at $old"
  exit 0
fi

branch="automation/pstack-${new:0:12}"
prior="$(gh pr list --repo "$GITHUB_REPOSITORY" --head "$branch" --state all --json url --jq '.[0].url // empty')"
if [[ -n "$prior" ]]; then
  echo "Review already exists at $prior"
  exit 0
fi
open="$(gh pr list --repo "$GITHUB_REPOSITORY" --state open --limit 100 --json headRefName,url --jq '.[] | select(.headRefName | startswith("automation/pstack-")) | .url')"
if [[ -n "$open" ]]; then
  echo "Review the existing pstack bump first: $open"
  exit 0
fi
node scripts/pr-queue.mjs --repo "$GITHUB_REPOSITORY" --max 2 --count-only

archive="$RUNNER_TEMP/pstack.tar.gz"
curl --fail --silent --show-error --location --retry 2 --max-time 120 --output "$archive" "https://codeload.github.com/cursor/plugins/tar.gz/$new"
read -r digest _ < <(sha256sum "$archive")
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]

body="$RUNNER_TEMP/pstack-review.md"
{
  printf 'Current pstack revision: %s\n\nProposed pstack revision: %s\n\nArchive SHA-256: %s\n\n' "$old" "$new" "$digest"
  node scripts/pstack-diff.mjs "$old" "$new" --summary
  cat <<'CHECKLIST'
## Review checklist

- [ ] Read the changed pstack instructions that agents use and note behavior changes.
- [ ] Compare them with cstack house rules and skills. Record any conflicts and how agents should handle them.
- [ ] Map useful new upstream skills in the README and update the changelog as needed.
- [ ] Verify the archive checksum with a fresh cache and exercise the required gates before merging.
CHECKLIST
} > "$body"

# Reuse a branch from a run whose push succeeded before its PR creation failed.
if [[ -n "$(git ls-remote origin "refs/heads/$branch")" ]]; then
  git fetch origin "$branch"
  git switch --detach FETCH_HEAD
  [[ "$(node -p 'require("./pstack.pin.json").revision')" == "$new" ]]
  [[ "$(node -p 'require("./pstack.pin.json").sha256')" == "$digest" ]]
else
  node --input-type=module - "$new" "$digest" <<'UPDATE_PIN'
import { readFileSync, writeFileSync } from 'node:fs';
const [revision, sha256] = process.argv.slice(2);
const file = 'pstack.pin.json';
const pin = JSON.parse(readFileSync(file, 'utf8'));
Object.assign(pin, { revision, sha256, pinned: new Date().toISOString().slice(0, 10) });
writeFileSync(file, JSON.stringify(pin, null, 2) + '\n');
UPDATE_PIN
  CSTACK_CACHE="$RUNNER_TEMP/cstack-cache" CSTACK_NO_GIT_FALLBACK=1 node scripts/setup-pstack.mjs
  git config user.name 'github-actions[bot]'
  git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
  git add pstack.pin.json
  git commit -m "chore: bump pstack to ${new:0:12}"
  git push origin "HEAD:refs/heads/$branch"
fi

gh pr create --repo "$GITHUB_REPOSITORY" --base "$CSTACK_DEFAULT_BRANCH" --head "$branch" \
  --title "chore: review pstack ${new:0:12}" --body-file "$body"
