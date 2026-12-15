import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, realpathSync, rmdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { consumerConfig, showError } from './config.mjs';

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trimEnd();
}

function worktrees(cwd) {
  return git(cwd, 'worktree', 'list', '--porcelain', '-z').split('\0\0').filter(Boolean)
    .map((entry) => Object.fromEntries(entry.split('\0').filter(Boolean).map((field) => {
      const end = field.indexOf(' ');
      return end === -1 ? [field, true] : [field.slice(0, end), field.slice(end + 1)];
    })));
}

function inside(root, path) {
  const child = relative(root, path);
  return child && child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child);
}

function withSlot(primary, action) {
  const common = git(primary, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const lock = join(common, 'cstack-worktrees.lock');
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`Another worktree operation holds ${lock}`);
    throw error;
  }
  try {
    action();
  } finally {
    rmdirSync(lock);
  }
}

function create(root, primary, branch, base, limit) {
  if (!branch || !/^[A-Za-z0-9][\w./-]*$/.test(branch)) throw new Error('Provide a valid branch name');
  git(primary, 'check-ref-format', '--branch', branch);
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Worktree limit must be a positive integer');
  if (git(primary, 'status', '--porcelain') ||
      git(primary, 'rev-parse', 'HEAD') !== git(primary, 'rev-parse', '--verify', '--end-of-options', `${base}^{commit}`)) {
    throw new Error(`Update the clean primary checkout to ${base} first`);
  }
  const path = join(root, encodeURIComponent(branch));
  withSlot(primary, () => {
    const count = worktrees(primary).slice(1).filter((row) => !row.prunable).length;
    if (count >= limit) throw new Error(`Worktree limit reached (${count}/${limit})`);
    git(primary, 'worktree', 'add', '-b', branch, '--', path, 'HEAD');
  });
  console.log(path);
}

function remove(root, primary, path, base, pr) {
  if (!path) throw new Error('Provide a worktree path');
  const target = realpathSync(path);
  if (!inside(root, target) || !worktrees(primary).slice(1).some((row) => row.worktree === target))
    throw new Error('Choose a registered linked worktree under the configured root');
  if (git(target, 'status', '--porcelain', '--untracked-files=all'))
    throw new Error('Worktree has changes');
  const tip = git(target, 'rev-parse', 'HEAD');
  const baseCommit = git(primary, 'rev-parse', '--verify', '--end-of-options', `${base}^{commit}`);
  const merged = spawnSync('git', ['merge-base', '--is-ancestor', tip, baseCommit], { cwd: primary });
  if (merged.status !== 0) {
    if (!pr || !/^[1-9]\d*$/.test(pr)) throw new Error('Worktree tip is not in the base. For a squash merge, provide --pr NUMBER.');
    const result = JSON.parse(execFileSync('gh', ['pr', 'view', pr, '--json', 'state,headRefOid'],
      { cwd: primary, encoding: 'utf8', timeout: 20_000 }));
    if (result.state !== 'MERGED' || result.headRefOid !== tip) throw new Error('PR does not prove this tip was merged');
  }
  git(primary, 'worktree', 'remove', '--', target);
  console.log(`Removed ${target}. Its branch is kept.`);
}

try {
  const { positionals: [operation, argument, ...extra], values } = parseArgs({
    allowPositionals: true,
    options: { root: { type: 'string' }, base: { type: 'string' }, max: { type: 'string' }, pr: { type: 'string' } },
  });
  const cwd = process.cwd();
  const rows = worktrees(cwd);
  const primary = rows[0].worktree;
  const base = values.base ?? 'origin/main';
  if (operation === 'list' && !argument) {
    for (const row of rows)
      console.log(`${row.worktree}\t${row.branch ?? (row.bare ? 'bare' : 'detached')}${row.locked ? '\tlocked' : ''}${row.prunable ? '\tprunable' : ''}`);
  } else if (['new', 'remove'].includes(operation) && !extra.length) {
    const requested = values.root ?? process.env.CSTACK_WORKTREE_ROOT;
    if (!requested) throw new Error('Set CSTACK_WORKTREE_ROOT or --root to your volume excluded from indexing');
    const path = resolve(requested);
    if (operation === 'new' && !lstatSync(path, { throwIfNoEntry: false })) {
      const parent = realpathSync(dirname(path));
      if (parent !== dirname(path) || parent === primary || inside(primary, parent))
        throw new Error('Choose a worktree root outside the primary checkout');
      mkdirSync(path);
    }
    const root = realpathSync(path);
    const common = git(primary, 'rev-parse', '--path-format=absolute', '--git-common-dir');
    if (root === primary || inside(primary, root) || root === common || inside(common, root))
      throw new Error('Choose a worktree root outside the primary checkout and its Git directory');
    if (operation === 'new') create(root, primary, argument, base,
      Number(values.max ?? consumerConfig(primary).maxWorktrees));
    else remove(root, primary, argument, base, values.pr);
  } else {
    throw new Error('Usage: worktree.mjs list | new BRANCH [--base REF] [--max N] | remove PATH [--base REF] [--pr NUMBER]');
  }
} catch (error) {
  showError(error);
}
