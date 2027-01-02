import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { commit, git, passed, repo, run, scratch, stub } from '../test-support/helpers.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { version } = JSON.parse(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8'));
const current = `v${version}`;
const next = current.replace(/\d+$/, (patch) => String(BigInt(patch) + 1n));
const branch = `automation/cstack-${next}`;
const ciPath = '.github/workflows/cstack.yml';

// A consumer with this release installed, and an upstream repository with the next one tagged.
function fixture(t, editRelease = () => {}) {
  const upstream = repo(t);
  for (const path of ['scripts', 'skills', 'overlay', 'templates', '.claude-plugin', 'pstack.pin.json', 'LICENSE'])
    cpSync(join(root, path), join(upstream, path), { recursive: true });
  const plugin = join(upstream, '.claude-plugin/plugin.json');
  writeFileSync(plugin, readFileSync(plugin, 'utf8').replace(version, next.slice(1)));
  const installer = join(upstream, 'scripts/install.mjs');
  writeFileSync(installer, `if (process.env.GH_TOKEN) throw new Error('token leaked');\n${readFileSync(installer, 'utf8')}`);
  editRelease(upstream);
  commit(upstream, 'Next release');
  git(upstream, 'tag', next);

  const cwd = repo(t);
  passed(run('install.mjs', [cwd]));
  commit(cwd, 'Install cstack');
  const remote = join(scratch(t), 'origin.git');
  git(cwd, 'clone', '--quiet', '--bare', cwd, remote);
  git(cwd, 'remote', 'add', 'origin', remote);

  const log = join(scratch(t), 'calls.jsonl');
  const trace = join(scratch(t), 'trace');
  const PATH = stub(t, 'gh', `
const fs = require('node:fs');
const args = process.argv.slice(2);
const path = args.find((arg) => arg.startsWith('repos/'));
const fixture = JSON.parse(process.env.FIXTURE);
if (path.startsWith('repos/crgeee/cstack/tags')) console.log(JSON.stringify([fixture.tags.map((name) => ({ name }))]));
else if (path.includes('state=all')) console.log(JSON.stringify([fixture.proposed]));
else if (path.includes('state=open')) console.log(JSON.stringify([fixture.open]));
else {
  if (fixture.denied) process.exit(1);
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
  console.log('{"number":9,"html_url":"https://example.invalid/pull/9"}');
}`);
  const upgrade = (state = {}) => {
    rmSync(log, { force: true });
    const result = run('upgrade.mjs', [], { cwd, env: { PATH, GH_TOKEN: 'dummy', GITHUB_REPOSITORY: 'example/repo',
      CSTACK_DEFAULT_BRANCH: 'main', GIT_TRACE2: trace, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.${upstream}.insteadOf`,
      GIT_CONFIG_VALUE_0: 'https://github.com/crgeee/cstack',
      FIXTURE: JSON.stringify({ tags: [current, next], proposed: [], open: [], ...state }) } });
    const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
    return { ...result, calls };
  };
  return { cwd, upgrade, trace, pushed: () => git(cwd, 'ls-remote', 'origin', `refs/heads/${branch}`) };
}

const body = ({ calls }) => calls[0].find((arg) => arg.startsWith('body='));

test('upgrade proposes the next release once and retries a PR that could not be opened', (t) => {
  const { cwd, upgrade, trace, pushed } = fixture(t);
  const before = git(cwd, 'rev-parse', 'HEAD');
  assert.match(upgrade({ tags: [current] }).stdout, /is current/);
  assert.match(upgrade({ proposed: [{ html_url: 'https://example.invalid/pull/1' }] }).stdout, /already proposed/);
  assert.equal(pushed(), '');

  const denied = upgrade({ denied: true });
  assert.equal(denied.status, 2);
  assert.match(denied.stderr, /Allow GitHub Actions to create and approve pull requests/);
  // A private repository refuses both commands without credentials.
  const contacts = readFileSync(trace, 'utf8').split('\n').filter((line) => /start \S*git .*(ls-remote|push) .*origin/.test(line));
  assert.equal(contacts.length, 2);
  for (const line of contacts) assert.match(line, /gh auth git-credential/);
  const first = pushed();
  assert.notEqual(first, '');

  // The next scheduled run starts from a fresh checkout of main.
  git(cwd, 'reset', '--quiet', '--hard', before);
  const open = [1, 2, 3].map((number) => ({ number, draft: false, user: { login: 'person' },
    head: { ref: `feature-${number}`, repo: { full_name: 'example/repo' } } }));
  const retry = upgrade({ open });
  passed(retry);
  assert.equal(pushed(), first);
  assert.ok(retry.calls[0].includes('draft=true'));
  assert.equal(retry.calls.length, 1);
  assert.doesNotMatch(body(retry), /install\.mjs/);
  assert.match(body(retry), /Approve workflows to run/);

  assert.equal(JSON.parse(git(cwd, 'show', `${first.split('\t')[0]}:.cstack.json`)).release, next);
  assert.equal(git(cwd, 'log', '-1', '--format=%an', first.split('\t')[0]), 'github-actions[bot]');
});

test('upgrade leaves workflow files to a person and replaces an older proposal', (t) => {
  const { cwd, upgrade, pushed } = fixture(t, (upstream) => {
    const template = join(upstream, 'templates/consumer-ci.yml');
    writeFileSync(template, readFileSync(template, 'utf8').replace('timeout-minutes: 5', 'timeout-minutes: 6'));
  });
  const old = { number: 4, draft: false, user: { login: 'github-actions[bot]' },
    head: { ref: 'automation/cstack-v0.0.1', repo: { full_name: 'example/repo' } } };
  const result = upgrade({ open: [old, { ...old, number: 5, user: { login: 'person' } }] });
  passed(result);
  assert.ok(result.calls[0].includes('draft=false'));
  assert.match(body(result), /Before merging/);
  assert.deepEqual(result.calls.slice(1).map((args) => args.find((arg) => arg.startsWith('repos/'))),
    ['repos/example/repo/issues/4/comments', 'repos/example/repo/pulls/4']);

  const head = pushed().split('\t')[0];
  assert.equal(git(cwd, 'diff', '--name-only', `${head}~1`, head, '--', '.github'), '');
  // The command in the PR body then adds only the workflow file.
  passed(spawnSync(process.execPath, [join(cwd, '.cstack/scripts/install.mjs')],
    { cwd, encoding: 'utf8', env: { ...process.env, GH_TOKEN: '' } }));
  assert.equal(git(cwd, 'status', '--porcelain').trim(), `M ${ciPath}`);
});

test('upgrade calls newer action pins optional', (t) => {
  const { upgrade } = fixture(t, (upstream) => {
    const template = join(upstream, 'templates/consumer-ci.yml');
    writeFileSync(template, readFileSync(template, 'utf8').replace(/checkout@\S+ # \S+/, `checkout@${'a'.repeat(40)} # v99.0.0`));
  });
  const result = upgrade();
  passed(result);
  assert.match(body(result), /Optional: .*action pins/);
});

test('installer keeps an action pin that is newer than the template', (t) => {
  const cwd = repo(t);
  passed(run('install.mjs', [cwd]));
  const path = join(cwd, ciPath);
  const original = readFileSync(path, 'utf8');
  const pin = (tag) => original.replace(/checkout@\S+ # \S+/, `checkout@${'a'.repeat(40)} # ${tag}`);
  for (const [tag, expected] of [['v99.0.0', pin('v99.0.0')], ['v1.0.0', original], ['v99', original]]) {
    writeFileSync(path, pin(tag));
    passed(run('install.mjs', [cwd]));
    assert.equal(readFileSync(path, 'utf8'), expected);
  }
});
