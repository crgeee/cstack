import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import { workflowErrors } from '../maintenance/check-workflows.mjs';
import { commit, git, passed, repo, scratch, stub } from '../test-support/helpers.mjs';

test('workflow lint enforces the security settings for parsed job and step definitions', () => {
  const sha = '1'.repeat(40);
  const source = [
    'on: pull_request',
    'permissions: {}',
    'jobs:',
    '  checks:',
    '    permissions: {contents: read}',
    '    timeout-minutes: 5',
    '    steps:',
    '      - {uses: "actions/checkout@' + sha + '", with: {persist-credentials: false}}',
  ].join('\n');
  assert.deepEqual(workflowErrors(source), []);
  for (const event of ['pull_request_target', '[pull_request_target]', '{pull_request_target: {}}'])
    assert.match(workflowErrors(source.replace('on: pull_request', 'on: ' + event)).join(), /pull_request_target/);
  for (const [before, after, message] of [
    ['@' + sha, '@v6', /pinned to a full commit SHA/],
    ['actions/checkout', 'third-party/checkout', /GitHub actions organization/],
    ['permissions: {}\n', '', /workflow-level permissions/],
    ['    permissions: {contents: read}\n', '', /explicit permissions mapping/],
    ['permissions: {contents: read}', 'permissions: write-all', /explicit permissions mapping/],
    ['persist-credentials: false', 'persist-credentials: true', /persist-credentials/],
    ['    timeout-minutes: 5\n', '', /timeout-minutes/],
    ['    steps:', '    steps:\n      - run: echo ${{ secrets.PAT }}', /automatic github.token/],
  ]) {
    assert.match(workflowErrors(source.replace(before, after)).join(), message);
  }
});

test('consumer workflow skips drafts and keeps them out of the ready concurrency group', () => {
  const workflow = load(readFileSync(new URL('../templates/consumer-ci.yml', import.meta.url), 'utf8'));
  assert.ok(workflow.on.pull_request.types.includes('ready_for_review'));
  assert.match(workflow.jobs.cstack.if, /!github\.event\.pull_request\.draft/);
  assert.match(workflow.concurrency.group, /pull_request\.number.*pull_request\.draft/);
});

test('pstack bump validates before writing and retries a failed issue without rewriting the branch', (t) => {
  const cwd = repo(t);
  const fixture = scratch(t);
  const remote = join(fixture, 'origin.git');
  const old = '1'.repeat(40);
  const revision = '2'.repeat(40);
  const branch = 'automation/pstack-' + revision;
  const pinPath = join(cwd, 'pstack.pin.json');
  const original = { source: 'https://github.com/cursor/plugins', revision: old, sha256: '3'.repeat(64) };
  writeFileSync(pinPath, JSON.stringify(original));
  mkdirSync(join(cwd, 'scripts'));
  writeFileSync(join(cwd, 'scripts/pr-queue.mjs'), 'console.log("Queue is clear");\n');
  writeFileSync(join(cwd, 'scripts/pstack-diff.mjs'), 'console.log("## Upstream changes");\n');
  const archiveRoot = 'plugins-' + revision;
  const skill = join(cwd, archiveRoot, 'pstack/skills/poteto-mode');
  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, 'SKILL.md'), '# Fixture\n');
  const archive = join(fixture, 'source.tar.gz');
  passed(spawnSync('tar', ['-czf', archive, '-C', cwd, archiveRoot], { encoding: 'utf8' }));
  const initial = commit(cwd, 'Initial pin');
  git(cwd, 'clone', '--quiet', '--bare', cwd, remote);
  git(cwd, 'remote', 'add', 'origin', remote);

  const issue = join(fixture, 'issue.md');
  const gh = stub(t, 'gh', [
    'const fs = require("node:fs");',
    'const args = process.argv.slice(2);',
    'if (args.includes("repos/cursor/plugins/commits")) console.log(process.env.FIXTURE_REVISION);',
    'else if (args.includes("repos/example/repo/issues") || args[0] === "pr" && args[1] === "list") {}',
    'else if (args[0] === "issue" && args[1] === "create") {',
    '  if (process.env.FIXTURE_ISSUE_ERROR) process.exit(1);',
    '  fs.copyFileSync(args[args.indexOf("--body-file") + 1], ' + JSON.stringify(issue) + ');',
    '} else process.exit(2);',
  ].join('\n'));
  const PATH = stub(t, 'curl', [
    'const fs = require("node:fs");',
    'const out = process.argv[process.argv.indexOf("--output") + 1];',
    'if (process.env.FIXTURE_CHECKSUM_ERROR && out.endsWith("/verified.tar.gz")) fs.writeFileSync(out, "wrong");',
    'else fs.copyFileSync(' + JSON.stringify(archive) + ', out);',
  ].join('\n'), gh);
  const bump = (cwd, env = {}) => spawnSync('bash',
    [fileURLToPath(new URL('../maintenance/pstack-bump.sh', import.meta.url))], {
      cwd, encoding: 'utf8', timeout: 20_000,
      env: { ...process.env, PATH, RUNNER_TEMP: fixture, GITHUB_REPOSITORY: 'example/repo',
        CSTACK_DEFAULT_BRANCH: 'main', GITHUB_SERVER_URL: 'https://github.com', FIXTURE_REVISION: revision, ...env },
    });

  assert.match(bump(cwd, { FIXTURE_REVISION: 'bad' }).stderr, /40-character hexadecimal/);
  const mismatch = bump(cwd, { FIXTURE_CHECKSUM_ERROR: '1' });
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr, /archive checksum mismatch/);
  assert.equal(git(cwd, 'rev-parse', 'HEAD'), initial);
  assert.deepEqual(JSON.parse(readFileSync(pinPath, 'utf8')), original);
  assert.equal(git(cwd, 'ls-remote', 'origin', 'refs/heads/' + branch), '');
  assert.equal(existsSync(issue), false);

  assert.equal(bump(cwd, { FIXTURE_ISSUE_ERROR: '1' }).status, 1);
  const pushed = git(cwd, 'ls-remote', 'origin', 'refs/heads/' + branch);
  const updated = JSON.parse(readFileSync(pinPath, 'utf8'));
  assert.equal(updated.revision, revision);
  assert.equal(updated.sha256, createHash('sha256').update(readFileSync(archive)).digest('hex'));
  assert.equal(git(cwd, 'show', '--format=', '--name-only', 'HEAD'), 'pstack.pin.json');
  assert.equal(git(cwd, 'config', 'user.email'), 'test@example.invalid');
  assert.equal(existsSync(issue), false);

  const retry = join(fixture, 'retry');
  git(cwd, 'clone', '--quiet', remote, retry);
  passed(bump(retry));
  assert.equal(git(retry, 'ls-remote', 'origin', 'refs/heads/' + branch), pushed);
  assert.equal(git(retry, 'rev-parse', 'HEAD'), initial);
  const body = readFileSync(issue, 'utf8');
  assert.ok(body.includes('https://github.com/example/repo/compare/main...' + branch + '?expand=1'));
  assert.match(body, /## Review checklist/);
});

test('consumer workflow pins the same action releases as this repository', () => {
  const pins = (path) => [...readFileSync(new URL('../' + path, import.meta.url), 'utf8').matchAll(/uses: (\S+)/g)]
    .map(([, ref]) => ref).sort();
  assert.deepEqual(pins('templates/consumer-ci.yml'), pins('.github/workflows/ci.yml'));
});
