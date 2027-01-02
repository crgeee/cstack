# cstack

**TLDR:** cstack is a set of house rules for AI coding agents, plus small
scripts that check some of those rules automatically. You add it to a
repository so Claude Code, Codex and Cursor all follow the same rules there.

What you get:

- **Rules for agents to read.** Short guides on things like handling pull
  requests, fixing flaky tests and cleaning up worktrees. Each one comes from
  something that actually went wrong.
- **Checks on pull requests.** A GitHub Actions workflow fails a PR that adds
  files that are too large, or that goes over the limit on PRs waiting for
  review (three by default).
- **Warnings in Claude Code.** The plugin warns before an agent commits a large
  binary file or opens a PR when the queue is full. It never blocks the command.
- **Local scripts.** Create and remove worktrees safely, or wait until your
  machine has room for a heavy job.
- **A fixed version of pstack.** pstack is a separate collection of agent skills
  from Cursor's plugins repository. A setup script downloads the version
  reviewed for cstack and verifies it.

It is Markdown and Node.js scripts, not an app or a library. Agents can still
ignore a written rule. Only the pull request checks can fail a build, and those
come from the repository installer, not from the Claude Code plugin alone.

## Background

cstack is a shared engineering harness for Claude Code, Codex and Cursor.
It records incidents that changed how we work and pairs the resulting rules
with checks. [pstack](https://github.com/cursor/plugins/tree/main/pstack)
supplies the underlying methods. cstack downloads a reviewed revision and
keeps the upstream skills intact.

## Install

Use Node.js 24. Git is required for repository tools, `gh` with repository
access for PR checks, and `curl` and `tar` for pstack setup.

### Claude Code

With Git access to this repository, run these commands in Claude Code.

```text
/plugin marketplace add crgeee/cstack
/plugin install cstack
```

On current Claude Code, `/plugin install cstack --marketplace crgeee/cstack`
is the one-step equivalent. Use `/cstack:setup-pstack` to locate upstream skills
and `/cstack:pr-queue` to inspect the delivery queue. Plugin skills are
namespaced under `cstack`. Its Bash hook gives advisory warnings without
changing the normal permission flow. It recognizes ordinary literal
`git add`, `git commit` and `gh pr create` invocations. Shell expansions,
aliases and wrappers still need the repository and queue checks.

For a repository-wide pin and CI, follow the same steps below. If a marketplace
copy and a repository pin differ, use the repository's checked-in pin for
project work.

### Codex and Cursor

Clone cstack and check out a released tag, then run the installer against the
target repository. The current release is `v0.5.0`.

```sh
gh repo clone crgeee/cstack /path/to/cstack
git -C /path/to/cstack checkout --detach v0.5.0
node /path/to/cstack/scripts/install.mjs /path/to/project --tag v0.5.0 --dry-run
node /path/to/cstack/scripts/install.mjs /path/to/project --tag v0.5.0
```

Review and commit the pinned files under `.cstack/`, the marked `AGENTS.md`
block, `.cstack.json`, `.repo-growth.json` and the generated GitHub Actions
workflow. The installer preserves existing agent instructions and growth
settings. The checked-in snapshot lets consumer CI run without credentials
for the cstack repository.

### Upgrades

The installer also adds a `cstack-upgrade` workflow. Each Monday it looks for a
newer release, runs that release's installer and opens a pull request. Run it
from the Actions tab to upgrade sooner. Each repository needs one setting. Under
**Settings > Actions > General**, turn on **Allow GitHub Actions to create and
approve pull requests**, or run this command as a repository admin.

```sh
gh api -X PUT repos/OWNER/REPO/actions/permissions/workflow \
  -F can_approve_pull_request_reviews=true
```

GitHub holds the checks on these pull requests until someone with write access
chooses **Approve workflows to run** in the merge box. If the queue is full, the
pull request opens as a draft. A newer release closes the older upgrade PR, and a
release whose PR you closed is not proposed again.

GitHub does not let the automatic token push workflow files. When a release
changes them, the pull request lists the commands that add them. The installer
keeps an action pin that is newer than its own, so a Dependabot update is not
undone.

Codex and Cursor discover the instructions in the consumer's `AGENTS.md`.
The block points to the same skills used by the Claude Code plugin. Read
the [house rules](overlay/house-rules.md) first, then follow the skills relevant
to the task. Run `node .cstack/scripts/setup-pstack.mjs` for the pinned upstream
skills path.

## Checks in a consumer repo

| Check | How to use it |
| --- | --- |
| PR queue | `node .cstack/scripts/pr-queue.mjs --max 3` lists blockers and exits 1 when more PRs than the limit are ready for review. Drafts are listed but not counted. `--count-only` skips blocker details. `--pr NUMBER` exits 1 only if that PR is over the limit, counting older ready PRs. Without GitHub GraphQL access, it still checks the limit and marks blockers as not verified. `--repo OWNER/REPO` selects another repo. |
| Shared coverage | [Shared delivery](skills/shared-delivery/SKILL.md) describes the report for `node .cstack/scripts/check-coverage.mjs < report.json`. |
| Repository growth | `node .cstack/scripts/check-repo-growth.mjs` checks committed files: new and changed binary files, plus the tracked checkout size if configured, with a warning from 90% of the budget. `.repo-growth.json` controls the base, file and change limits, allowlist and checkout budget. Set `checkoutBudgetBytes` for your repo. `REPO_GROWTH_BASE` overrides the base in CI. |
| Quiet host | `node .cstack/scripts/wait-quiet.mjs --path .` checks Linux or macOS load, memory and disk. Defaults are one-minute load at most the logical CPU count, 20% available memory and 10 GiB free. Use `--timeout 0` for one sample. Tune with `--max-load`, `--min-memory` and `--min-disk-gib`. |
| Worktrees | `node .cstack/scripts/worktree.mjs list` lists checkouts. Set `CSTACK_WORKTREE_ROOT` to a directory on the excluded volume before using `new BRANCH` or `remove PATH`. `--base REF` defaults to `origin/main`. The default maximum is four linked worktrees per repo. |
| Available releases | `node .cstack/scripts/release.mjs` warns if a newer stable tag exists. Run it locally with `gh` authenticated to cstack. |

Set `maxOpenPRs` and `maxWorktrees` in `.cstack.json` to tighten the local
limits. The generated workflow checks the snapshot version and runs the growth and queue
checks against pull requests once they are ready for review. A PR fails the
queue check only if the limit is already filled by older ones, so those can
still merge.

## Use pstack methods

| Upstream skill | When to use it |
| --- | --- |
| `/reframe` | A brief is vague or uses local terms. Identify plausible problem definitions, learn the established terms and use them to rewrite the brief. |
| `/no-prose` | Agent instructions repeat checks or code. Move enforceable rules into structure, then test whether the remaining prose helps. |
| `/correct` and `/reflect` | Investigate recurring mistakes and turn durable lessons into checks or skill updates. |
| `/statechart` | Verify a state transition, lifecycle invariant or proof with the repo's supported toolchain. |

These names refer to the upstream skills. Read the corresponding `SKILL.md`
from the path printed by setup. Use the client command only if the pinned skill
has been registered there. A client or tool named in pstack may be unavailable
in another harness. Use the capabilities you actually have and record any
verification you could not run.

Setup uses the archive SHA-256 in [pstack.pin.json](pstack.pin.json). If the
archive download is unreachable, setup can fetch the exact pinned Git commit
and verify its Git objects. A checksum mismatch stops setup. Set
`CSTACK_NO_GIT_FALLBACK=1` with a fresh `CSTACK_CACHE` to require archive
verification. After successful setup, `--offline` reuses the cache.

## Maintain

Run `npm ci` after cloning or when `package-lock.json` changes. Then run
`npm test` for every check. GitHub runs the same two commands on pull requests.
Tool versions are listed in `package.json` and locked in `package-lock.json`.

| What to do | Command | How often |
| --- | --- | --- |
| Add a learning. Use the [learnings intake skill](skills/learnings-intake/SKILL.md). Record the incident and check in the source repo first, then add the reusable rule, incident and check to the relevant cstack skill. | `npm test` | When an incident changes how we work |
| Review a pstack update issue. Follow its compare link to open the PR, then review the changed instructions against the [house rules](overlay/house-rules.md). Merge when CI passes, the archive verifies and the instructions fit the rules. Close the issue after merging or declining the update. | `node scripts/pstack-diff.mjs OLD NEW` using the revisions from the issue | When the weekly workflow opens a review issue |
| Update tools. Review the Dependabot PR and merge it when CI is green. | `npm ci` and `npm test` to check locally | Weekly PRs, after a 7-day wait for new versions |
| Cut a release. Commit the notes under `Unreleased` in the [changelog](CHANGELOG.md). The release script moves them under the new version, updates the package, plugin and README versions and commits the changes. Merging that commit publishes it. | `npm run release -- 0.x.y` with the chosen version | When reviewed changes are ready to ship |

The [weekly workflow](.github/workflows/pstack-bump.yml) checks that two downloads
of the same upstream revision match before proposing a checksum. On the pstack
update PR, verify the download against that checksum with a fresh cache.

```sh
CSTACK_CACHE="$(mktemp -d)" CSTACK_NO_GIT_FALLBACK=1 node scripts/setup-pstack.mjs
```

`main` accepts changes only through pull requests. Run the release command on a
clean branch after `npm test` passes and merge the release commit in a PR, alone
or with the changes it ships. When CI passes on `main`, the
[release workflow](.github/workflows/release.yml) tags that commit and publishes
a GitHub release with its changelog notes. It does nothing if the version is
already published. If a run fails, fix the cause and rerun it. The next push to
`main` that passes CI also retries.
Consumer repositories then get an [upgrade pull request](#upgrades).

Open **Run all repository checks** in the CI log to see which check failed.
Use the command in its row to rerun it after fixing the problem.

| CI log entry | What it checks and how to fix it | Rerun |
| --- | --- | --- |
| Repository tools behave as expected | Tests exercise the scripts and installer. Read the failing test and its error, then fix the reported behavior. | `npm run test:unit` |
| Plugin files are valid | Claude checks the plugin and marketplace manifests and plugin components. Fix the file or entry named in the error. | `npm run validate:plugin` |
| Every skill names its incident and check | Each skill needs a name, a description, and nonempty Rule, Incident, Check and Apply sections. Fill in the missing text in the named `SKILL.md`. | `npm run check:skills` |
| Workflows follow the repository security policy | Correct the reported trigger, action pin, permissions, timeout, or checkout setting. | `npm run lint:workflows` |
| Markdown follows the formatting rules | Fix the formatting rule at the file and line shown. | `npm run lint:markdown` |
| Documentation links and headings exist | The destination file, page or linked heading must exist. Correct the path, URL or text after `#`. Retry if the site is temporarily down. | `npm run check:links` |

pstack is distributed under the MIT License. cstack references the published
skills through the pin.

Report vulnerabilities using the [security policy](SECURITY.md).

## Routine dependency updates

Dependabot can have one regular version proposal open per ecosystem. Security
updates have their own limits. Twice daily, the default branch checks for a
single signed Dependabot commit that updates one stable npm development tool
within its current major version. Only the package manifest and lockfile may
change. This includes 0.x tools. It also accepts a lockfile-only update that
moves packages already in the lockfile to newer npm releases within their
current major versions. The merge job reads metadata and JSON without running PR code.

The current head must be based directly on main, pass the CI checks job and
all reported checks, and have no reviews, comments or hold labels. A neutral
CodeQL result is accepted, because default setup does not scan Dependabot PRs. A request
for the repository owner alone is allowed if GitHub reports a clean merge
state. Requests for other reviewers or teams keep the PR open.
Protect main with required, up-to-date checks and no bypass for automation.
The job asks GitHub to squash one matching head per run without admin override.
Review major versions, workflow changes and pstack instructions manually.
The weekly pstack comparison and checksum verification remain independent.
