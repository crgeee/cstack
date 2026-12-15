import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { availableMemory, waitForQuiet } from '../scripts/wait-quiet.mjs';
import { commit, passed, repo, run, scratch, scripts, stub } from '../test-support/helpers.mjs';

test('host sampler reads Linux and macOS and refuses missing measurements', () => {
  assert.equal(availableMemory('linux', 'MemTotal: 1000 kB\nMemAvailable: 320 kB\n'), 32);
  assert.equal(availableMemory('darwin', 'System-wide memory free percentage: 42%'), 42);
  assert.throws(() => availableMemory('linux', 'MemTotal: 1000 kB'), /Cannot read/);
});

test('quiet wait retries pressure, times out and stops immediately on a disk shortage', async () => {
  const delays = [];
  let sample = 0;
  const logs = [];
  const options = {
    maxLoad: 4, minMemory: 20, minDisk: 10, timeout: 3, interval: 2,
    pause: (seconds) => delays.push(seconds), log: (line) => logs.push(line),
  };
  assert.equal(await waitForQuiet({ ...options,
    read: () => ({ load: sample++ === 0 ? 8 : 3, memory: 21, disk: 11 }),
  }), true);
  assert.deepEqual(delays, [2]);
  assert.match(logs.at(-1), /^Quiet/);

  delays.length = 0;
  assert.equal(await waitForQuiet({ ...options,
    read: () => ({ load: 1, memory: 10, disk: 11 }),
  }), false);
  assert.deepEqual(delays, [2, 1]);
  assert.match(logs.at(-1), /^Timed out/);

  delays.length = 0;
  assert.equal(await waitForQuiet({ ...options,
    read: () => ({ load: 1, memory: 25, disk: 2 }),
  }), false);
  assert.deepEqual(delays, []);
  assert.match(logs.at(-1), /^Disk floor failed/);
});

test('wait-quiet CLI accepts a sample in a temporary Git worktree', (t) => {
  const cwd = repo(t);
  const args = ['--timeout', '0', '--max-load', '1000000', '--min-memory', '0', '--min-disk-gib', '0'];
  passed(run('wait-quiet.mjs', args, { cwd }));
  assert.equal(run('wait-quiet.mjs', ['--min-memory', '101'], { cwd }).status, 2);
});

test('pstack diff limits the patch, history and file list to pstack/', (t) => {
  const cwd = repo(t);
  mkdirSync(join(cwd, 'pstack'));
  writeFileSync(join(cwd, 'pstack', 'SKILL.md'), 'old\n');
  const old = commit(cwd, 'Initial upstream skill');
  writeFileSync(join(cwd, 'README.md'), 'out of scope\n');
  commit(cwd, 'Unrelated upstream commit');
  writeFileSync(join(cwd, 'pstack', 'SKILL.md'), 'new\n');
  const revision = commit(cwd, 'Update upstream skill');
  const args = [old, revision, '--repo', cwd];
  const patch = run('pstack-diff.mjs', args, { cwd });
  passed(patch);
  assert.match(patch.stdout, /\+new/);
  assert.doesNotMatch(patch.stdout, /README/);
  const summary = run('pstack-diff.mjs', [...args, '--summary'], { cwd });
  passed(summary);
  assert.match(summary.stdout, /Update upstream skill/);
  assert.match(summary.stdout, /pstack\/SKILL\.md/);
  assert.doesNotMatch(summary.stdout, /Unrelated|README/);
  assert.equal(run('pstack-diff.mjs', [revision, old, '--summary', '--repo', cwd], { cwd }).status, 2);
});

test('setup verifies the archive, supports offline cache, and never falls back on a bad digest', (t) => {
  const cwd = repo(t);
  const fixture = scratch(t);
  const skill = 'pstack/skills/poteto-mode/SKILL.md';
  mkdirSync(join(cwd, 'pstack/skills/poteto-mode'), { recursive: true });
  writeFileSync(join(cwd, skill), '# Fixture skill\n');
  const revision = commit(cwd, 'Fixture plugin');
  const source = join(fixture, 'upstream.git');
  execFileSync('git', ['clone', '--quiet', '--bare', cwd, source]);
  const archive = join(fixture, 'archive.tar.gz');
  writeFileSync(archive, gzipSync(execFileSync('git', ['archive', '--prefix=plugins-fixture/', revision], { cwd })));

  const standalone = join(fixture, 'scripts');
  mkdirSync(standalone);
  cpSync(join(scripts, 'setup-pstack.mjs'), join(standalone, 'setup-pstack.mjs'));
  const config = { source: source.slice(0, -4), revision,
    sha256: createHash('sha256').update(readFileSync(archive)).digest('hex') };
  const writePin = (pin) => writeFileSync(join(fixture, 'pstack.pin.json'), JSON.stringify(pin));
  writePin(config);
  const PATH = stub(t, 'curl', `
const fs = require('node:fs');
if (process.env.FIXTURE_CURL_ERROR) process.exit(Number(process.env.FIXTURE_CURL_ERROR));
fs.copyFileSync(${JSON.stringify(archive)}, process.argv[process.argv.indexOf('--output') + 1]);
`);
  const setup = (cache, args = [], env = {}) => spawnSync(process.execPath,
    [join(standalone, 'setup-pstack.mjs'), ...args], { cwd, encoding: 'utf8',
      env: { ...process.env, PATH, CSTACK_CACHE: join(fixture, cache), CSTACK_NO_GIT_FALLBACK: '0', ...env } });

  assert.equal(setup('verified', ['--offline']).status, 1);
  passed(setup('verified', [], { CSTACK_NO_GIT_FALLBACK: '1' }));
  passed(setup('verified', ['--offline'], { FIXTURE_CURL_ERROR: '22' }));
  assert.equal(readFileSync(join(fixture, 'verified', 'pstack', revision, '.verified-archive'), 'utf8'),
    `${revision}\n${config.sha256}\n`);
  assert.equal(readFileSync(join(fixture, 'verified', 'pstack', revision, skill), 'utf8'), '# Fixture skill\n');

  const fallback = setup('fallback', [], { FIXTURE_CURL_ERROR: '22' });
  passed(fallback);
  assert.match(fallback.stderr, /exact pinned Git commit/);
  passed(setup('fallback', ['--offline']));
  assert.match(setup('fallback', ['--offline'], { CSTACK_NO_GIT_FALLBACK: '1' }).stderr, /verified by Git/);
  assert.equal(setup('disabled', [], { FIXTURE_CURL_ERROR: '22', CSTACK_NO_GIT_FALLBACK: '1' }).status, 1);

  writePin({ ...config, sha256: '0'.repeat(64) });
  const mismatch = setup('mismatch');
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr, /checksum mismatch/);
  assert.doesNotMatch(mismatch.stderr, /Fetching the exact pinned Git commit/);
  assert.equal(existsSync(join(fixture, 'mismatch', 'pstack', revision)), false);
});

test('skill check rejects a skill without incident evidence', (t) => {
  const target = scratch(t);
  const cwd = repo(t);
  cpSync(new URL('../skills', import.meta.url), target, { recursive: true });
  passed(run('check-skills.mjs', [target], { cwd }));
  const path = join(target, 'design-approval', 'SKILL.md');
  writeFileSync(path, readFileSync(path, 'utf8').replace(/## Incident\n[^]*?(?=## Check)/, ''));
  const failure = run('check-skills.mjs', [target], { cwd });
  assert.equal(failure.status, 2);
  assert.match(failure.stderr, /missing or empty "## Incident"/);
});
