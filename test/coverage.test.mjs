import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passed, run } from '../test-support/helpers.mjs';

const row = { target: 'client', requirement: 'restore', status: 'passed', evidence: 'restore.test' };
const fixture = { targets: ['client'], requirements: ['restore'], results: [row] };
const check = patch => run('check-coverage.mjs', [], { input: JSON.stringify({ ...fixture, ...patch }) });

test('an independently discovered consumer cannot silently miss a shared change', () => {
  passed(check({}));
  const targets = ['client', 'worker'];
  const gap = check({ targets });
  assert.notEqual(gap.status, 0);
  assert.match(gap.stderr, /worker\/restore/);
  const results = [row, { target: 'worker', requirement: 'restore', status: 'excluded', reason: 'stateless' }];
  const justified = check({ targets, results });
  passed(justified);
  assert.match(justified.stdout, /1 passed, 1 excluded/);
});

test('reject empty inventories, stale results, duplicate pairs and unverified claims', () => {
  for (const patch of [
    { targets: [] }, { requirements: ['restore', 'restore'] }, { results: [row, row] },
    { requirements: ['migration'] }, { requirements: ['restore', 'migration'] },
    ...[{ status: 'failed' }, { status: 'excluded', reason: ' ' }, { evidence: '' }]
      .map(change => ({ results: [{ ...row, ...change }] })),
  ]) assert.notEqual(check(patch).status, 0);
});

test('malformed input is never echoed', () => {
  const result = run('check-coverage.mjs', [], { input: 'invalid-private-example' });
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stderr + result.stdout, /invalid-private-example/);
});
