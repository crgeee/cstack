import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { consumerConfig, queueLimit, showError } from './config.mjs';

const threads = 'first: 100';
const threadFields = 'nodes { isResolved } pageInfo { hasNextPage endCursor }';
const detailFields = `id isDraft mergeable mergeStateStatus reviewDecision
  reviewThreads(${threads}) { ${threadFields} }
  commits(last: 1) { nodes { commit { statusCheckRollup {
    state contexts(first: 1) { totalCount }
  } } } }`;

function gh(cwd, args) {
  return execFileSync('gh', args, {
    cwd, encoding: 'utf8', timeout: 20_000, maxBuffer: 16 * 1024 * 1024,
  });
}

export function repository(cwd, explicit) {
  const repo = explicit ?? gh(cwd, ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();
  const parts = /^([\w.-]+)\/([\w.-]+)$/.exec(repo);
  if (!parts) throw new Error('Use --repo OWNER/REPO for a GitHub repository');
  return parts.slice(1);
}

export function openPullRequests(cwd, repo, details = true) {
  const [owner, name] = repository(cwd, repo);
  const query = `query($owner: String!, $name: String!, $endCursor: String) {
    repository(owner: $owner, name: $name) {
      pullRequests(states: OPEN, first: 50, after: $endCursor) {
        nodes { number title ${details ? detailFields : ''} }
        pageInfo { hasNextPage endCursor }
      }
    }
  }`;
  const pages = JSON.parse(gh(cwd, ['api', 'graphql', '--paginate', '--slurp',
    '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`]));
  return pages.flatMap((page) => page.data.repository.pullRequests.nodes);
}

function unresolved(cwd, pr) {
  let page = pr.reviewThreads;
  while (true) {
    if (page.nodes.some((thread) => !thread.isResolved)) return true;
    if (!page.pageInfo.hasNextPage) return false;
    const query = `query($id: ID!, $cursor: String!) { node(id: $id) {
      ... on PullRequest { reviewThreads(${threads}, after: $cursor) { ${threadFields} } }
    } }`;
    const result = gh(cwd, ['api', 'graphql', '-f', `query=${query}`,
      '-f', `id=${pr.id}`, '-f', `cursor=${page.pageInfo.endCursor}`]);
    page = JSON.parse(result).data.node.reviewThreads;
  }
}

function blockers(cwd, pr) {
  const reasons = [];
  if (pr.isDraft) reasons.push('draft');
  if (pr.mergeable === 'CONFLICTING' || pr.mergeStateStatus === 'DIRTY') reasons.push('conflict');
  if (unresolved(cwd, pr)) reasons.push('unresolved threads');

  const checks = pr.commits.nodes[0]?.commit.statusCheckRollup;
  if (['FAILURE', 'ERROR'].includes(checks?.state)) reasons.push('red checks');
  else if (!checks?.contexts.totalCount || checks.state === 'EXPECTED') reasons.push('missing checks');
  else if (checks.state === 'PENDING') reasons.push('pending checks');
  else if (checks.state !== 'SUCCESS') reasons.push('check state unknown');

  if (['CHANGES_REQUESTED', 'REVIEW_REQUIRED'].includes(pr.reviewDecision)) reasons.push('review required');
  if (pr.mergeStateStatus === 'BEHIND') reasons.push('behind base');
  if (pr.mergeStateStatus === 'UNKNOWN' || !pr.mergeStateStatus) reasons.push('merge state unknown');
  if (pr.mergeStateStatus === 'BLOCKED' && reasons.length === 0)
    reasons.push('required gate blocked (check branch protection)');
  if (pr.mergeStateStatus === 'UNSTABLE' && reasons.length === 0) reasons.push('checks unstable');
  return reasons.join(', ') || 'clear';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: {
      max: { type: 'string' }, repo: { type: 'string' }, 'count-only': { type: 'boolean' },
    } });
    const cwd = process.cwd();
    const max = queueLimit(values.max ?? consumerConfig(cwd).maxOpenPRs);
    const prs = openPullRequests(cwd, values.repo, !values['count-only']);
    if (!values['count-only']) {
      for (const pr of prs) console.log(`#${pr.number}\t${blockers(cwd, pr)}\t${pr.title.replace(/[\r\n\t]/g, ' ')}`);
    }
    console.log(`${prs.length} open PRs (limit ${max})`);
    if (prs.length > max) process.exitCode = 1;
  } catch (error) {
    showError(error);
  }
}
