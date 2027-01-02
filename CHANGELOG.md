# Changelog

## Unreleased

## 0.6.0

- **Adds a consumer workflow.** `cstack-upgrade` opens a pull request when a
  newer release exists. Rerun the installer once to get it, and allow GitHub
  Actions to create pull requests in the repository settings.
- Keep action pins in consumer workflows that are newer than the template's.
- Pin current checkout and setup-node releases in the consumer workflow, and
  have Dependabot update them with this repository's own workflows.
- **Widens routine Dependabot merges.** Also accept 0.x development tools and
  lockfile-only updates of packages already in the lockfile.
- Move the `glob` override to a release without GHSA-w4g8-mp59-hhc3.
- Tag and publish a GitHub release when a new version reaches `main` and passes
  CI. The release command no longer creates a tag.

## 0.5.0

- **Changes the PR limit.** Only PRs ready for review count toward
  `maxOpenPRs`. Drafts are listed but hold no place in the queue.
- Say when the growth check is ignoring uncommitted changes.
- Add a test strength skill, and release guidance for crash reports, launch
  recovery, missing configuration and known gaps.
- Correct the hosted CI guidance. Run times vary too much to judge a speed
  change by one run.
- Let routine Dependabot updates merge when CodeQL reports neutral, which it
  does on every Dependabot PR.

## 0.4.0

- **Changes the consumer workflow.** Draft PRs start no runner, a new push
  cancels the older run, and the queue check fails only PRs over the limit.
  Older PRs can merge while the queue is full.
- Count the PR queue over REST so it works where GraphQL is blocked. Mark
  blockers as not verified when their details are unavailable.
- Report checkout budget use and warn from 90%.
- Add hosted CI cost guidance to the delivery queue skill.
- Limit version PRs per ecosystem and check eligible development dependency
  updates against CI before merging one at a time.
- Add a local artifact check for missing inputs and incorrect target content,
  with failure tests and release guidance.
- Add a shared delivery skill and a dependency-free coverage checker for
  missing consumer results, unsupported claims and explicit exclusions.
- Extend readiness, design and intake guidance for clean builds, metered
  operations, interaction tests, handoffs and public contributions.

## 0.3.0

- Add the Claude Code marketplace, plugin commands and advisory Bash hooks.
- Add eight incident-backed skills, a house-rules index and a tagged installation
  path for consumer repositories using Claude Code, Codex or Cursor.
- Add checks for PR queue blockers, host capacity, worktree hygiene and newer
  consumer releases. Retain the repository growth guard.
- Verify the exact pinned commit by Git when the pstack archive endpoint is
  unavailable. Keep archive digest mismatches fatal.
- Pin pstack at `aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb`, with `/reframe`,
  `/no-prose`, revised eval and worker guidance, and statechart updates.
- Add PR validation and weekly pstack update proposals with a review checklist.
- Run the same checks locally and in GitHub with `npm test`, pin the check
  tools in the npm lockfile, and ask Dependabot to propose tool updates.
- Add a maintainer guide and a command to prepare and tag a release.
