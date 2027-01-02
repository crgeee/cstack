import test from 'node:test';
import assert from 'node:assert/strict';
import { eligible, safeBump, safeLock, ready, runMerge } from '../maintenance/merge-dependency.mjs';

const repo = 'example/tools';
const pr = {
  user: { login: 'dependabot[bot]', type: 'Bot' }, number: 42,
  state: 'open', draft: false, base: { ref: 'main', sha: 'base' },
  head: { sha: 'head', ref: 'dependabot/npm_and_yarn/tool-1.3.0', repo: { full_name: repo } },
  mergeable: true, mergeable_state: 'clean', commits: 1, changed_files: 2,
  requested_reviewers: [], requested_teams: [], labels: [], comments: 0, review_comments: 0,
};
const pkg = version => ({ devDependencies: { tool: version } });
const run = { id: 1, head_sha: 'head', event: 'pull_request', conclusion: 'success' };
const jobs = [{ name: 'checks', conclusion: 'success' }];
const codeql = { name: 'CodeQL', bucket: 'skipping', state: 'NEUTRAL' };
const checks = [{ name: 'checks', bucket: 'pass', state: 'SUCCESS' }, codeql];

test('only isolated stable dev dependency upgrades qualify', () => {
  assert.ok(safeBump(pkg('1.2.3'), pkg('1.3.0')));
  assert.ok(safeBump(pkg('1.2.3'), pkg('1.2.4')));
  for (const version of ['1.2.3', '2.0.0', '1.1.1', '1.3.0-beta', '^1.3.0', 'file:x'])
    assert.equal(safeBump(pkg('1.2.3'), pkg(version)), false);
  assert.equal(safeBump(pkg('1.2.3'), { ...pkg('1.3.0'), scripts: {} }), false);
  assert.ok(safeBump(pkg('0.24.2'), pkg('0.25.0')));
  assert.equal(safeBump(pkg('0.24.2'), pkg('1.0.0')), false);
});

const entry = (version, extra) => ({ version, dev: true, integrity: 'sha512-' + version,
  resolved: 'https://registry.npmjs.org/tool/-/tool-' + version + '.tgz', ...extra });
const lock = (tool, extra) => ({ name: 'x', packages: { '': pkg('1.2.3'), 'node_modules/tool': tool, ...extra } });

test('lockfile updates only move existing packages to newer registry releases', () => {
  const before = lock(entry('1.2.3'));
  assert.ok(safeLock(before, lock(entry('1.3.0', { dependencies: { other: '^2.0.0' } }))));
  for (const after of [before, lock(entry('2.0.0')), lock(entry('1.2.2')), lock(undefined),
    lock(entry('1.2.4', { resolved: 'https://example.com/tool.tgz' })), lock(entry('1.2.4', { integrity: undefined })),
    lock(entry('1.2.4', { hasInstallScript: true })), lock(entry('1.2.4', { dev: undefined })),
    lock(entry('1.2.4'), { 'node_modules/added': entry('1.0.0') }), lock(entry('1.2.4'), { '': pkg('9.9.9') }),
    { ...lock(entry('1.2.4')), name: 'y' }])
    assert.equal(safeLock(before, JSON.parse(JSON.stringify(after))), false);
});

test('foreign, blocked and unverified PRs stay open', () => {
  assert.ok(eligible({ ...pr, requested_reviewers: [{ login: 'example' }] }, repo, 'base'));
  for (const overrides of [{ requested_reviewers: [{login:'other'}] }, { draft: true }, { commits: 2 }, { mergeable_state: 'blocked' },
    { user: { login: 'someone' } }, { requested_teams: [{}] }, { labels: [{name: 'hold'}] },
    { head: { ...pr.head, repo: { full_name: 'fork/tools' } } }])
    assert.equal(eligible({ ...pr, ...overrides }, repo, 'base'), false);
  assert.equal(eligible(pr, repo, 'newbase'), false);
  assert.equal(ready(run, 'stale', jobs, checks), false);
  assert.equal(ready(run, 'head', [], checks), false);
  for (const bucket of ['cancel', 'pending', 'fail', 'skipping'])
    assert.equal(ready(run, 'head', jobs, [checks[0], {bucket}]), false);
  assert.equal(ready(run, 'head', jobs, [codeql]), false);
  for (const other of [{ state: 'SKIPPED' }, { name: 'Other' }, { bucket: 'fail', state: 'FAILURE' }])
    assert.equal(ready(run, 'head', jobs, [checks[0], { ...codeql, ...other }]), false);
});

const both = ['package.json', 'package-lock.json'];
test('merge once with the verified head, never after a concurrent update', () => {
  for (const [changed, files, merged] of [[true, both, false], [false, both, true], [false, both.slice(1), true],
    [false, both.slice(0, 1), false], [false, ['package-lock.json', 'README.md'], false]]) {
    let calls = 0;
    const merges = [];
    const gh = (...args) => {
      if (args[1] === 'merge') return merges.push(args);
      if (args[1] === 'checks') return JSON.stringify(checks);
      const path = args[1].slice(('repos/' + repo + '/').length);
      if (path.startsWith('pulls?')) return JSON.stringify([pr]);
      if (path === 'pulls/42/reviews') return '[]';
      if (path === 'pulls/42') return JSON.stringify(++calls === 2 && changed ?
        { ...pr, head: { ...pr.head, sha: 'moved' } } : pr);
      if (path === 'commits/head') return JSON.stringify({
        author: pr.user, commit: {verification:{verified:true}}, parents:[{sha:'base'}],
        files: files.map(filename => ({filename,status:'modified'})),
      });
      if (path.startsWith('contents/')) {
        const version = path.endsWith('base') ? '1.2.3' : '1.2.4';
        const data = path.startsWith('contents/package-lock.json') ? lock(entry(version)) : pkg(version);
        return JSON.stringify({ content: Buffer.from(JSON.stringify(data)).toString('base64') });
      }
      if (path.startsWith('actions/workflows/')) return JSON.stringify({workflow_runs:[run]});
      if (path === 'actions/runs/1/jobs') return JSON.stringify({jobs});
      assert.fail(path);
    };
    runMerge(repo, 'base', gh);
    assert.deepEqual(merges, !merged ? [] : [['pr','merge','42','--repo',repo,'--squash','--match-head-commit','head']]);
  }
});
