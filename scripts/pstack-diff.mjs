import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { showError } from './config.mjs';

const pin = JSON.parse(readFileSync(new URL('../pstack.pin.json', import.meta.url)));
const git = (repo, args, extra = {}) => execFileSync('git', args, {
  cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...extra,
});

let temporary;
try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { repo: { type: 'string' }, summary: { type: 'boolean' } },
  });
  if (positionals.length < 1 || positionals.length > 2)
    throw new Error('Usage: pstack-diff.mjs [OLD] NEW [--repo UPSTREAM_CHECKOUT] [--summary]');
  const [oldRef, newRef] = positionals.length === 1 ? [pin.revision, positionals[0]] : positionals;
  let repo = values.repo;
  if (!repo) {
    temporary = mkdtempSync(join(tmpdir(), 'cstack-pstack-diff-'));
    repo = join(temporary, 'git');
    git(temporary, ['clone', '--quiet', '--bare', '--filter=blob:none', '--single-branch', '--no-tags',
      '--', `${pin.source}.git`, repo]);
  }

  const commit = (ref) => git(repo, ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).trim();
  const from = commit(oldRef);
  const to = commit(newRef);
  const paths = ['--', 'pstack/'];

  if (values.summary) {
    git(repo, ['merge-base', '--is-ancestor', from, to]);
    const log = git(repo, ['log', '--format=%h %s', '--reverse', `${from}..${to}`, ...paths]).trimEnd();
    const files = git(repo, ['diff', '--name-status', '--find-renames', from, to, ...paths]).trimEnd();
    for (const [heading, body] of [['Upstream commits affecting pstack/', log], ['Changed files in pstack/', files]]) {
      console.log(`## ${heading}\n\n${body ? body.split('\n').map((line) => `    ${line}`).join('\n') : 'None.'}\n`);
    }
  } else {
    git(repo, ['--no-pager', 'diff', '--no-ext-diff', '--no-textconv', from, to, ...paths], { stdio: 'inherit' });
  }
} catch (error) {
  showError(error);
} finally {
  if (temporary) rmSync(temporary, { recursive: true, force: true });
}
