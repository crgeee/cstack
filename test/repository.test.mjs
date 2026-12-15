import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { commit, git, passed, repo, run, scratch, stub } from '../test-support/helpers.mjs';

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
  const dry = run('install.mjs', [cwd, '--dry-run', '--tag', 'v0.3.0']);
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
  assert.equal(JSON.parse(readFileSync(join(installed, 'install-manifest.json'))).release, 'v0.3.0');
  assert.ok(existsSync(join(installed, 'skills', 'delivery-queue', 'SKILL.md')));
  const actualInstall = spawnSync(process.execPath, [join(installed, 'scripts', 'install.mjs'), cwd], { encoding: 'utf8' });
  passed(actualInstall);
  assert.match(actualInstall.stdout, /already configured/);
  assert.equal(run('install.mjs', [cwd, '--tag', 'v0.3.1']).status, 2);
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
