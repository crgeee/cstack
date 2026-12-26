import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { checkArtifact } from '../scripts/check-artifact.mjs';

test('check the requested output independently of what the build produced', t => {
  const dir = mkdtempSync(join(tmpdir(), 'artifact-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, 'out');
  mkdirSync(root);
  const expected = ['entry', { path: 'identity', sha256: createHash('sha256').update('alpha').digest('hex') }];
  const manifest = join(dir, 'expected.json');
  writeFileSync(manifest, JSON.stringify(expected));
  const run = () => spawnSync(process.execPath, ['scripts/check-artifact.mjs', root, manifest]);
  assert.equal(run().status, 1);
  writeFileSync(join(root, 'entry'), 'content');
  writeFileSync(join(root, 'identity'), 'beta');
  assert.throws(() => checkArtifact(root, expected), /Content mismatch/);
  writeFileSync(join(root, 'identity'), 'alpha');
  assert.equal(run().status, 0);
  writeFileSync(join(root, 'entry'), '');
  assert.throws(() => checkArtifact(root, expected), /nonempty/);
  for (const invalid of [[], ['.'], ['../expected.json'], [manifest], [{}], [null]])
    assert.throws(() => checkArtifact(root, invalid));
  symlinkSync(dir, join(root, 'escape'), 'junction');
  assert.throws(() => checkArtifact(root, ['escape/expected.json']), /outside/);
});
