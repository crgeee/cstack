import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { pendingRelease } from '../maintenance/publish-release.mjs';
import { commit, git, passed, repo, run, scratch, stub } from '../test-support/helpers.mjs';

const { version } = JSON.parse(readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8'));
const release = `v${version}`;

test('growth enforces per-file, total and checkout budgets with literal paths', (t) => {
  const cwd = repo(t);
  writeFileSync(join(cwd, 'notes\twith[s].txt'), 'a'.repeat(15));
  writeFileSync(join(cwd, 'draft.bin'), Buffer.alloc(20));
  mkdirSync(join(cwd, 'allowed'));
  writeFileSync(join(cwd, 'allowed', 'image.bin'), Buffer.alloc(50));
  commit(cwd, 'Add files');
  const path = join(cwd, '.repo-growth.json');
  const configure = (extra) => writeFileSync(path, JSON.stringify({ allow: ['allowed/'], ...extra }));
  configure({ maxFileBytes: 19, maxAddedBytes: 30, checkoutBudgetBytes: 40 });
  const denied = run('check-repo-growth.mjs', [], { cwd });
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /draft.bin: 20 bytes/);
  assert.match(denied.stderr, /35, limit 30/);
  assert.match(denied.stderr, /checkout \d+ bytes, budget 40/);
  configure({ maxFileBytes: 20, maxAddedBytes: 35 });
  passed(run('check-repo-growth.mjs', [], { cwd }));
  const used = git(cwd, 'ls-tree', '-r', '-l', 'HEAD').split('\n')
    .reduce((sum, line) => sum + Number(line.split('\t')[0].split(/\s+/)[3]), 0);
  const usage = (checkoutBudgetBytes) => {
    configure({ maxFileBytes: 20, maxAddedBytes: 35, checkoutBudgetBytes });
    const result = run('check-repo-growth.mjs', [], { cwd, env: { GITHUB_ACTIONS: '' } });
    passed(result);
    return result.stdout;
  };
  assert.match(usage(used), /Warning: Tracked files use/);
  assert.match(usage(used * 2), /^Tracked files use/m);
  assert.match(usage(used), /Uncommitted changes are not counted/);
  git(cwd, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  writeFileSync(join(cwd, 'draft.bin'), Buffer.alloc(21, 1).fill(0, 0, 1));
  commit(cwd, 'Change binary');
  assert.equal(run('check-repo-growth.mjs', [], { cwd }).status, 1);
});

test('installer previews without writes, preserves existing settings and is idempotent', (t) => {
  const cwd = repo(t);
  const agents = join(cwd, 'AGENTS.md');
  const config = join(cwd, '.cstack.json');
  const workflow = join(cwd, '.github', 'workflows', 'cstack.yml');
  const growth = join(cwd, '.repo-growth.json');
  writeFileSync(agents, '# Existing instructions\r\n\r\nKeep this.\r\n');
  writeFileSync(config, '{"release":"v0.2.0","maxOpenPRs":2,"custom":true}\n');
  writeFileSync(growth, '{"maxFileBytes":99}\n');
  const dry = run('install.mjs', [cwd, '--dry-run', '--tag', release]);
  passed(dry);
  assert.match(dry.stdout, /Would create .*cstack.yml/);
  assert.equal(existsSync(workflow), false);
  assert.equal(existsSync(join(cwd, '.cstack')), false);
  assert.doesNotMatch(readFileSync(agents, 'utf8'), /cstack:start/);
  passed(run('install.mjs', [cwd]));
  const first = readFileSync(agents, 'utf8');
  assert.match(first, /^# Existing instructions\r\n\r\nKeep this\./);
  assert.match(first, /cstack:start/);
  assert.equal(JSON.parse(readFileSync(config)).maxOpenPRs, 2);
  assert.equal(JSON.parse(readFileSync(config)).custom, true);
  assert.equal(readFileSync(growth, 'utf8'), '{"maxFileBytes":99}\n');
  assert.match(readFileSync(workflow, 'utf8'), /pr-queue\.mjs/);
  assert.match(run('install.mjs', [cwd]).stdout, /already configured/);
  const installed = join(cwd, '.cstack');
  assert.equal(JSON.parse(readFileSync(join(installed, 'install-manifest.json'))).release, release);
  assert.ok(existsSync(join(installed, 'skills', 'delivery-queue', 'SKILL.md')));
  assert.ok(existsSync(join(installed, 'skills', 'shared-delivery', 'SKILL.md')));
  assert.ok(existsSync(join(installed, 'scripts', 'check-coverage.mjs')));
  const actualInstall = spawnSync(process.execPath, [join(installed, 'scripts', 'install.mjs'), cwd], { encoding: 'utf8' });
  passed(actualInstall);
  assert.match(actualInstall.stdout, /already configured/);
  const nextRelease = release.replace(/\d+$/, (patch) => String(BigInt(patch) + 1n));
  assert.match(run('install.mjs', [cwd, '--tag', nextRelease]).stderr, /Run the installer from/);
  assert.equal(readFileSync(agents, 'utf8'), first);

  const obsolete = join(installed, 'scripts', 'obsolete.mjs');
  const manifest = join(installed, 'install-manifest.json');
  const prior = JSON.parse(readFileSync(manifest, 'utf8'));
  writeFileSync(obsolete, '// Was distributed by an older cstack version.\n');
  writeFileSync(manifest, JSON.stringify({ ...prior, files: [...prior.files, 'scripts/obsolete.mjs'] }));
  passed(run('install.mjs', [cwd]));
  assert.equal(existsSync(obsolete), false);
});

test('installer rejects a colliding workflow and symlinks before modifying inputs', (t) => {
  const cwd = repo(t);
  const path = join(cwd, '.github', 'workflows');
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, 'cstack.yml'), '# Existing custom workflow\n');
  const result = run('install.mjs', [cwd]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /managed by the repository/);
  assert.equal(existsSync(join(cwd, 'AGENTS.md')), false);
  symlinkSync('README.md', join(cwd, 'AGENTS.md'));
  assert.match(run('install.mjs', [cwd]).stderr, /not a plain file/);
});

test('worktree helper checks primary, cap, dirty state and squash-merge evidence', (t) => {
  const cwd = repo(t);
  const root = scratch(t);
  const added = run('worktree.mjs', ['new', 'feat/example', '--root', root, '--max', '1'], { cwd });
  passed(added);
  const path = added.stdout.trim();
  assert.match(run('worktree.mjs', ['list'], { cwd }).stdout, /refs\/heads\/feat\/example/);
  assert.match(run('worktree.mjs', ['new', 'next', '--root', root, '--max', '1'], { cwd }).stderr, /limit reached/);
  writeFileSync(join(path, 'untracked'), 'work');
  const args = ['remove', path, '--root', root];
  assert.match(run('worktree.mjs', args, { cwd }).stderr, /has changes/);
  const tip = commit(path, 'Worktree change');
  assert.match(run('worktree.mjs', args, { cwd }).stderr, /not in the base/);
  const PATH = stub(t, 'gh', `console.log(JSON.stringify({state:'MERGED',headRefOid:'${tip}'}));`);
  passed(run('worktree.mjs', [...args, '--pr', '42'], { cwd, env: { PATH } }));
  assert.equal(existsSync(path), false);
  assert.equal(git(cwd, 'rev-parse', 'feat/example'), tip);
  writeFileSync(join(cwd, 'untracked'), 'work');
  assert.match(run('worktree.mjs', ['new', 'next', '--root', root], { cwd }).stderr, /clean primary/);
});

test('release warning compares numeric versions and ignores prerelease tags', (t) => {
  const cwd = repo(t);
  writeFileSync(join(cwd, '.cstack.json'), '{"release":"v0.9.0"}');
  const PATH = stub(t, 'gh', `
if (process.argv[2] !== 'api') process.exit(2);
console.log(JSON.stringify([[{name:'v0.11.9'}], [{name:'v0.12.0'}, {name:'v1.0.0-rc.1'}]]));
`);
  const result = run('release.mjs', [], { cwd, env: { PATH } });
  passed(result);
  assert.match(result.stderr, /v0\.12\.0 is available/);
  assert.doesNotMatch(result.stderr, /rc\.1/);
});

test('preparing a release commits the new versions and notes without tagging', (t) => {
  const cwd = repo(t);
  const script = fileURLToPath(new URL('../maintenance/prepare-release.mjs', import.meta.url));
  const prepare = () => spawnSync(process.execPath, [script, '0.4.0'], { cwd, encoding: 'utf8' });
  mkdirSync(join(cwd, '.claude-plugin'));
  writeFileSync(join(cwd, '.claude-plugin/plugin.json'), '{"version":"0.3.0"}\n');
  writeFileSync(join(cwd, 'package.json'), '{"version":"0.3.0"}\n');
  writeFileSync(join(cwd, 'package-lock.json'), '{"version":"0.3.0","packages":{"":{"version":"0.3.0"}}}\n');
  writeFileSync(join(cwd, 'CHANGELOG.md'), '# Changelog\n\n## Unreleased\n\n- A new check.\n\n## 0.3.0\n\n- Initial.\n');
  writeFileSync(join(cwd, 'README.md'), 'Use v0.3.0.\n');
  assert.match(prepare().stderr, /Commit your changes/);
  assert.equal(git(cwd, 'tag', '--list'), '');
  const before = commit(cwd, 'Add release notes');

  passed(prepare());
  assert.equal(git(cwd, 'tag', '--list'), '');
  assert.equal(git(cwd, 'show', 'HEAD:README.md'), 'Use v0.4.0.');
  assert.equal(git(cwd, 'rev-parse', 'HEAD^'), before);
  for (const file of ['package.json', 'package-lock.json', '.claude-plugin/plugin.json']) {
    assert.equal(JSON.parse(git(cwd, 'show', `HEAD:${file}`)).version, '0.4.0');
  }
  assert.equal(JSON.parse(git(cwd, 'show', 'HEAD:package-lock.json')).packages[''].version, '0.4.0');
  assert.match(git(cwd, 'show', 'HEAD:CHANGELOG.md'), /## Unreleased\n\n## 0\.4\.0\n\n- A new check./);
  assert.equal(git(cwd, 'status', '--porcelain'), '');
  assert.match(prepare().stderr, /newer than v0\.4\.0/);
});

test('this repository can be released as it stands', () => {
  assert.equal(pendingRelease().tag, release);
});

test('publishing creates one release at the tested commit with only its own notes', (t) => {
  const cwd = scratch(t);
  const script = fileURLToPath(new URL('../maintenance/publish-release.mjs', import.meta.url));
  const call = join(cwd, 'call.json');
  const PATH = stub(t, 'gh', `
const args = process.argv.slice(2);
if (args.includes('--slurp')) {
  if (process.env.FIXTURE_LIST_ERROR) process.exit(1);
  console.log(process.env.FIXTURE_RELEASES);
} else {
  require('node:fs').writeFileSync(${JSON.stringify(call)}, JSON.stringify(args));
  console.log('{"html_url":"https://example.invalid/release"}');
}
`);
  const publish = (releases, env = {}) => spawnSync(process.execPath, [script], { cwd, encoding: 'utf8',
    env: { ...process.env, PATH, GITHUB_REPOSITORY: 'example/repo', RELEASE_SHA: 'abc123',
      FIXTURE_RELEASES: JSON.stringify(releases), ...env } });
  mkdirSync(join(cwd, '.claude-plugin'));
  writeFileSync(join(cwd, '.claude-plugin/plugin.json'), '{"version":"0.4.0"}');
  writeFileSync(join(cwd, 'package.json'), '{"version":"0.4.0"}');
  writeFileSync(join(cwd, 'package-lock.json'), '{"version":"0.4.0","packages":{"":{"version":"0.4.0"}}}');
  const changelog = join(cwd, 'CHANGELOG.md');

  writeFileSync(changelog, '# Changelog\n\n## 0.4.0\n\n## 0.3.0\n\n- Old.\n');
  assert.match(publish([[]]).stderr, /Add release notes/);
  writeFileSync(changelog, '# Changelog\n\n## Unreleased\n\n- Later.\n\n## 0.4.0\n\n- New.\n\n## 0.3.0\n\n- Old.\n');
  passed(publish([[], [{ tag_name: 'v0.4.0', draft: false }]]));
  assert.equal(publish([], { FIXTURE_LIST_ERROR: '1' }).status, 2);
  assert.equal(existsSync(call), false);

  passed(publish([[{ tag_name: 'v0.3.0', draft: false }, { tag_name: 'v0.4.0', draft: true }]]));
  const sent = JSON.parse(readFileSync(call, 'utf8'));
  for (const field of ['tag_name=v0.4.0', 'target_commitish=abc123', 'body=- New.']) assert.ok(sent.includes(field), field);

  writeFileSync(join(cwd, 'package.json'), '{"version":"0.5.0"}');
  assert.match(publish([[]]).stderr, /must match/);
});
