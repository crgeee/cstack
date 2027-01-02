import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const bot = 'dependabot[bot]';
export function eligible(pr, repo, base) {
  return pr.user.login === bot && pr.user.type === 'Bot' && pr.state === 'open' &&
    !pr.draft && pr.base.ref === 'main' && pr.base.sha === base &&
    pr.head.repo?.full_name === repo && pr.head.ref.startsWith('dependabot/npm_and_yarn/') &&
    pr.mergeable === true && pr.mergeable_state === 'clean' && pr.commits === 1 &&
    pr.changed_files === 2 && pr.requested_reviewers.every(r => r.login === repo.split('/')[0]) &&
    pr.requested_teams.length === 0 && !pr.labels.some(l => /hold|blocked|do.not.merge/i.test(l.name));
}

export function safeBump(before, after) {
  const changes = Object.keys(before.devDependencies ?? {}).filter(k =>
    before.devDependencies[k] !== after.devDependencies?.[k]);
  if (changes.length !== 1) return false;
  const [key] = changes;
  const from = before.devDependencies[key], to = after.devDependencies?.[key];
  const stable = /^[1-9]\d*\.\d+\.\d+$/;
  if (typeof to !== 'string' || !stable.test(from) || !stable.test(to)) return false;
  const [major, minor, patch] = from.split('.').map(Number);
  const [a, b, c] = to.split('.').map(Number);
  const expected = structuredClone(before);
  expected.devDependencies[key] = to;
  return major === a && (b > minor || (b === minor && c > patch)) &&
    JSON.stringify(expected) === JSON.stringify(after);
}

// CodeQL default setup does not scan Dependabot PRs, so it reports neutral on every one.
const unscanned = c => c.name === 'CodeQL' && c.state === 'NEUTRAL';

export function ready(run, head, jobs, checks) {
  return run?.head_sha === head && run.event === 'pull_request' && run.conclusion === 'success' &&
    jobs.some(j => j.name === 'checks' && j.conclusion === 'success') &&
    checks.some(c => c.bucket === 'pass') &&
    checks.every(c => c.bucket === 'pass' || unscanned(c));
}

// Only trusted default-branch code runs in this job. Treat PR contents as data.
export function runMerge(repo, base, gh) {
  const api = path => JSON.parse(gh('api', 'repos/' + repo + '/' + path));
  const manifest = sha => JSON.parse(Buffer.from(api('contents/package.json?ref=' + sha).content, 'base64'));
  for (const item of api('pulls?state=open&base=main&per_page=100')) {
    if (item.user.login !== bot) continue;
    const path = 'pulls/' + item.number;
    const pr = api(path);
    if (!eligible(pr, repo, base)) continue;
    const head = pr.head.sha;
    const commit = api('commits/' + head);
    if (commit.author?.login !== bot || !commit.commit.verification.verified ||
        commit.parents.length !== 1 || commit.parents[0].sha !== base ||
        commit.files.length !== 2 || !commit.files.every(f => f.status === 'modified' &&
          ['package.json', 'package-lock.json'].includes(f.filename))) continue;
    if (!safeBump(manifest(base), manifest(head))) continue;
    const [run] = api('actions/workflows/ci.yml/runs?event=pull_request&head_sha=' + head).workflow_runs;
    if (!run || run.conclusion !== 'success') continue;
    if (api(path + '/reviews').length) continue;
    const jobs = api('actions/runs/' + run.id + '/jobs').jobs;
    const checks = JSON.parse(gh('pr', 'checks', String(pr.number), '--repo', repo, '--json', 'bucket,name,state'));
    if (!ready(run, head, jobs, checks)) continue;
    const live = api(path);
    if (!eligible(live, repo, base) || live.head.sha !== head || live.review_comments || live.comments) continue;
    gh('pr', 'merge', String(pr.number), '--repo', repo, '--squash', '--match-head-commit', head);
    console.log('Merged dependency PR #' + pr.number);
    return;
  }
  console.log('No eligible dependency update.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMerge(process.env.GITHUB_REPOSITORY, process.env.GITHUB_SHA,
    (...args) => execFileSync('gh', args, { encoding: 'utf8' }));
}
