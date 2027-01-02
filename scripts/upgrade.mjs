import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { consumerConfig, queueLimit, showError } from './config.mjs';
import { openPullRequests } from './pr-queue.mjs';
import { assertRelease, latestRelease } from './release.mjs';

// Runs in a consumer repository's cstack-upgrade workflow.
const source = 'https://github.com/crgeee/cstack';
const workflows = '.github/workflows';
const bot = 'github-actions[bot]';
const run = (command, args, options) => execFileSync(command, args, { encoding: 'utf8', timeout: 120_000, ...options }).trim();
const git = (...args) => run('git', args);
// The workflow keeps no credentials in the checkout, and a private repository needs them even to list branches.
const remote = (...args) => git('-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', ...args);
const api = (...args) => JSON.parse(run('gh', ['api', ...args]));

// GitHub never lets the automatic token push workflow files, so a person has to add those.
function setWorkflowsAside() {
  const changed = git('status', '--porcelain', '--untracked-files=all', '--', workflows);
  if (!changed) return null;
  const lines = git('diff', '--unified=0', '--', workflows).split('\n').filter((line) => /^[+-](?![+-]{2} )/.test(line));
  const pinsOnly = !changed.includes('??') && lines.every((line) => /^[+-]\s*(- )?uses: /.test(line));
  git('restore', '--', workflows);
  git('clean', '-d', '--force', '--quiet', '--', workflows);
  return pinsOnly ? 'pins' : 'steps';
}

function description({ tag, installed, branch, held }) {
  const body = [
    `Upgrades cstack from ${installed} to [${tag}](${source}/releases/tag/${tag}).`,
    `[Compare the releases](${source}/compare/${installed}...${tag}).`, '',
    'GitHub holds the checks on this PR. Choose **Approve workflows to run** in the merge box to start them.',
  ];
  if (held) body.push('', held === 'pins' ?
    'Optional: the release also has newer action pins. Dependabot can update them, or run:' :
    '**Before merging:** the release also changes the cstack workflow files, which GitHub does not let this job push. Run:',
  '', '```sh', `git fetch origin ${branch} && git switch ${branch}`, 'node .cstack/scripts/install.mjs',
  `git add ${workflows} && git commit -m "chore: update cstack workflows" && git push`, '```');
  return body.join('\n');
}

try {
  const repo = process.env.GITHUB_REPOSITORY;
  const base = process.env.CSTACK_DEFAULT_BRANCH;
  if (!repo || !base) throw new Error('Set GITHUB_REPOSITORY and CSTACK_DEFAULT_BRANCH.');
  if (git('status', '--porcelain')) throw new Error('Run the upgrade in a clean checkout.');
  const { release, maxOpenPRs } = consumerConfig(process.cwd());
  const installed = assertRelease(release);
  const tag = latestRelease(installed);
  const prefix = 'automation/cstack-';
  const branch = prefix + tag;
  const pulls = (query) => api('--paginate', '--slurp', `repos/${repo}/pulls?per_page=100&${query}`).flat();
  const [existing] = tag === installed ? [] : pulls(`state=all&head=${repo.split('/')[0]}:${branch}`);

  if (tag === installed) console.log(`cstack ${installed} is current.`);
  else if (existing) console.log(`${tag} was already proposed in ${existing.html_url}`);
  else {
    const checkout = mkdtempSync(join(tmpdir(), 'cstack-'));
    let held;
    try {
      git('clone', '--quiet', '--depth', '1', '--branch', tag, source, checkout);
      // The new installer needs no GitHub access, so do not hand it the token.
      const { GH_TOKEN, GITHUB_TOKEN, ...env } = process.env;
      console.log(run(process.execPath, [join(checkout, 'scripts/install.mjs'), process.cwd(), '--tag', tag], { env }));
      held = setWorkflowsAside();
    } finally {
      rmSync(checkout, { recursive: true, force: true });
    }

    // A branch without a PR means an earlier run could not open one. Reuse it.
    if (!remote('ls-remote', 'origin', `refs/heads/${branch}`)) {
      git('add', '--all');
      git('-c', `user.name=${bot}`, '-c', `user.email=41898282+${bot}@users.noreply.github.com`,
        'commit', '--quiet', '-m', `chore: upgrade cstack to ${tag}`);
      remote('push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`);
    }

    const superseded = pulls('state=open').filter(({ user, head }) =>
      user.login === bot && head.repo?.full_name === repo && head.ref.startsWith(prefix));
    // Drafts hold no place in the queue, so a full queue delays the review but not the proposal.
    const ready = openPullRequests(process.cwd(), repo).filter(({ number, isDraft }) =>
      !isDraft && !superseded.some((pr) => pr.number === number)).length;
    let pr;
    try {
      pr = api(`repos/${repo}/pulls`, '-f', `title=chore: upgrade cstack to ${tag}`, '-f', `head=${branch}`,
        '-f', `base=${base}`, '-f', `body=${description({ tag, installed, branch, held })}`,
        '-F', `draft=${ready >= queueLimit(maxOpenPRs)}`);
    } catch (error) {
      throw new Error(`Pushed ${branch} but could not open its PR. In Settings > Actions > General, turn on ` +
        `"Allow GitHub Actions to create and approve pull requests", then rerun this job.\n${error.message}`);
    }
    console.log(`Opened ${pr.html_url}`);
    for (const { number } of superseded) {
      api(`repos/${repo}/issues/${number}/comments`, '-f', `body=Superseded by #${pr.number}.`);
      api('-X', 'PATCH', `repos/${repo}/pulls/${number}`, '-f', 'state=closed');
    }
  }
} catch (error) {
  showError(error);
}
