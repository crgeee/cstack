#!/usr/bin/env bash
set -euo pipefail

old="$(node -p 'require("./pstack.pin.json").revision')"
new="$(gh api --method GET repos/cursor/plugins/commits -f path=pstack/ -F per_page=1 --jq '.[0].sha')"
if [[ ! "$old" =~ ^[0-9a-f]{40}$ || ! "$new" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Expected both pstack revisions to be full 40-character hexadecimal commit IDs" >&2
  exit 1
fi
if [[ "$old" == "$new" ]]; then
  echo "pstack is current at $old"
  exit 0
fi

branch="automation/pstack-$new"
title="Review pstack update to $new"
reviews="$(gh api --method GET "repos/$GITHUB_REPOSITORY/issues" --paginate -f state=all -F per_page=100 \
  --jq '.[] | select(.pull_request == null and .user.login == "github-actions[bot]" and (.title | startswith("Review pstack update to "))) | [.state, .title, .html_url] | @tsv')"
while IFS=$'\t' read -r state existing_title url; do
  if [[ "$existing_title" == "$title" || "$state" == "open" ]]; then
    echo "Review already exists at $url"
    exit 0
  fi
done <<< "$reviews"
open="$(gh pr list --repo "$GITHUB_REPOSITORY" --state open --limit 100 --json headRefName,url --jq '.[] | select(.headRefName | startswith("automation/pstack-")) | .url')"
if [[ -n "$open" ]]; then
  echo "Review the existing pstack bump first: $open"
  exit 0
fi
node scripts/pr-queue.mjs --repo "$GITHUB_REPOSITORY" --max 2 --count-only

temporary="$(mktemp -d "${RUNNER_TEMP:?}/pstack-bump.XXXXXX")"
trap 'rm -rf -- "$temporary"' EXIT
archive_url="https://codeload.github.com/cursor/plugins/tar.gz/$new"
download() {
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
    --retry 2 --max-time 120 --output "$1" "$archive_url"
}

# A generated archive has no published digest. Confirm a second download
# matches the proposed pin, and check the expected skill exists without extracting.
download "$temporary/first.tar.gz"
checksum="$(sha256sum "$temporary/first.tar.gz")"
digest="${checksum%% *}"
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]
archive="$temporary/verified.tar.gz"
download "$archive"
verified="$(sha256sum "$archive")"
if [[ "${verified%% *}" != "$digest" ]]; then
  echo "pstack archive checksum mismatch between downloads" >&2
  exit 1
fi
tar -tzf "$archive" "plugins-$new/pstack/skills/poteto-mode/SKILL.md" >/dev/null

body="$temporary/pstack-review.md"
compare="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/compare/$CSTACK_DEFAULT_BRANCH...$branch?expand=1"
{
  printf 'Maintainer: [review the comparison and open a pull request](%s). Link this issue in the PR.\n\n' "$compare"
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

# Reuse a branch if a previous push succeeded but issue creation failed.
existing_branch="$(git ls-remote origin "refs/heads/$branch")"
if [[ -n "$existing_branch" ]]; then
  git fetch --no-tags origin "refs/heads/$branch"
  [[ "$(git diff --name-only HEAD...FETCH_HEAD)" == "pstack.pin.json" ]]
  git show FETCH_HEAD:pstack.pin.json | node -e '
    const pin = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    const [revision, sha256] = process.argv.slice(1);
    if (pin.revision !== revision || pin.sha256 !== sha256 || pin.source !== require("./pstack.pin.json").source)
      throw new Error("Existing automation branch pin differs from the verified pin");
  ' "$new" "$digest"
else
  node --input-type=module - "$new" "$digest" <<'UPDATE_PIN'
import { readFileSync, writeFileSync } from 'node:fs';
const [revision, sha256] = process.argv.slice(2);
const file = 'pstack.pin.json';
const pin = JSON.parse(readFileSync(file, 'utf8'));
Object.assign(pin, { revision, sha256, pinned: new Date().toISOString().slice(0, 10) });
writeFileSync(file, JSON.stringify(pin, null, 2) + '\n');
UPDATE_PIN
  git -c 'user.name=github-actions[bot]' -c 'user.email=41898282+github-actions[bot]@users.noreply.github.com' \
    commit --only -m "chore: bump pstack to ${new:0:12}" -- pstack.pin.json
  git -c credential.helper= -c 'credential.helper=!gh auth git-credential' \
    push origin "HEAD:refs/heads/$branch"
fi

gh issue create --repo "$GITHUB_REPOSITORY" --title "$title" --body-file "$body"
