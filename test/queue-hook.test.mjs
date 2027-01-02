import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { git, passed, repo, run, stub } from '../test-support/helpers.mjs';

const fixture = (t) => stub(t, 'gh', `
const args = process.argv.slice(2);
if (args.includes('repos/{owner}/{repo}')) {
  console.log('example/fixture');
} else if (args.includes('repos/example/fixture/pulls?state=open&per_page=100')) {
  const pull = (number, draft = false) => ({ number, title: 'A pull request', draft });
  console.log(JSON.stringify([[pull(7), pull(6), pull(5)], [pull(4, true)]]));
} else if (args.includes('graphql') && process.env.FIXTURE_NO_GRAPHQL) {
  process.exit(1);
} else if (args.includes('id=thread-next')) {
  console.log(JSON.stringify({data:{node:{reviewThreads:{nodes:[{isResolved:false}],pageInfo:{hasNextPage:false}}}}}));
} else if (args.includes('owner=example') && args.includes('name=fixture')) {
  const base = {
    title: 'A pull request', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN',
    reviewDecision: 'APPROVED', reviewThreads: { nodes: [], pageInfo: { hasNextPage: false } },
    commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS', contexts: { totalCount: 2 } } } }] },
  };
  const nodes = [
    { ...base, number: 4, isDraft: true, commits: { nodes: [] } },
    { ...base, number: 5, mergeable: 'CONFLICTING', commits: { nodes:[{commit:{statusCheckRollup:{state:'FAILURE',contexts:{totalCount:1}}}}] } },
    { ...base, number: 6, id: 'thread-next', reviewThreads: {
      nodes: [{ isResolved: true }], pageInfo: { hasNextPage: true, endCursor: 'next' } },
    },
  ];
  const page = (pulls) => ({ data: { repository: { pullRequests: { nodes: pulls } } } });
  console.log(JSON.stringify([page(nodes.slice(0, 2)), page(nodes.slice(2))]));
} else {
  process.exit(9);
}
`);

test('queue reports blockers, follows review-thread pages and counts all open PRs', (t) => {
  const cwd = repo(t);
  const env = { PATH: fixture(t) };
  const result = run('pr-queue.mjs', ['--max', '3'], { cwd, env });
  passed(result);
  assert.match(result.stdout, /#4\tdraft, missing checks/);
  assert.match(result.stdout, /#5\tconflict, red checks/);
  assert.match(result.stdout, /#6\tunresolved threads/);
  const over = run('pr-queue.mjs', ['--repo', 'example/fixture', '--max', '2'], { cwd, env });
  assert.equal(over.status, 1);
  assert.match(over.stdout, /3 PRs ready for review \(limit 2\), 1 drafts/);
  const error = run('pr-queue.mjs', ['--repo', 'example/unknown'], { cwd, env });
  assert.equal(error.status, 2);
});

test('queue checks the limit without GraphQL and says blockers are not verified', (t) => {
  const cwd = repo(t);
  const env = { PATH: fixture(t), FIXTURE_NO_GRAPHQL: '1' };
  const result = run('pr-queue.mjs', ['--max', '3'], { cwd, env });
  passed(result);
  assert.match(result.stderr, /NOT VERIFIED/);
  assert.match(result.stdout, /#4\tdraft, other blockers not verified/);
  assert.match(result.stdout, /#6\tnot verified/);
  assert.equal(run('pr-queue.mjs', ['--max', '2', '--count-only'], { cwd, env }).status, 1);
});

test('queue fails only the PRs over the limit when given a PR number', (t) => {
  const cwd = repo(t);
  const env = { PATH: fixture(t) };
  const check = (pr) => run('pr-queue.mjs', ['--max', '2', '--count-only', '--pr', pr], { cwd, env });
  passed(check('4'));
  passed(check('5'));
  passed(check('6'));
  const over = check('7');
  assert.equal(over.status, 1);
  assert.match(over.stderr, /#7 is over the limit: 2 older PRs/);
  assert.equal(check('').status, 2);
});

function hook(cwd, command, env) {
  const result = run('bash-hook.mjs', [], { cwd, env, input: JSON.stringify({ cwd, tool_input: { command } }) });
  passed(result);
  return result.stdout ? JSON.parse(result.stdout) : null;
}

test('Bash hook warns at the limit with no permission decision', (t) => {
  const cwd = repo(t);
  const env = { PATH: fixture(t) };
  const warning = hook(cwd, 'gh pr create --repo example/fixture', env);
  assert.match(warning.systemMessage, /at its limit \(3\/3\)/);
  assert.equal(warning.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(warning.hookSpecificOutput.permissionDecision, undefined);
  assert.equal(hook(cwd, 'gh pr create --draft --repo example/fixture', env), null);
  assert.equal(hook(cwd, 'printf "%s" "gh pr create"', env), null);
});

test('Bash hook detects literal adds, staged binary commits and tracked updates', (t) => {
  const cwd = repo(t);
  writeFileSync(join(cwd, '.repo-growth.json'), JSON.stringify({ maxFileBytes: 10, allow: ['allowed.bin'] }));
  writeFileSync(join(cwd, 'large file.bin'), Buffer.alloc(20));
  writeFileSync(join(cwd, 'allowed.bin'), Buffer.alloc(20));
  writeFileSync(join(cwd, 'large.txt'), 'a'.repeat(100));
  assert.match(hook(cwd, 'git add "large file.bin"').systemMessage, /large file\.bin/);
  assert.equal(hook(cwd, 'git add -- allowed.bin large.txt'), null);
  git(cwd, 'add', 'large file.bin');
  assert.match(hook(cwd, 'git commit -m "title"').systemMessage, /large file\.bin/);
  git(cwd, 'commit', '-m', 'tracked binary');
  writeFileSync(join(cwd, 'large file.bin'), Buffer.alloc(30));
  assert.match(hook(cwd, 'git commit -am next').systemMessage, /30 bytes/);
  assert.equal(hook(cwd, 'git status'), null);
});
