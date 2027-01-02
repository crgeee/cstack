#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { growthConfig, matches, showError } from './config.mjs';

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function filesAtHead(range, allow) {
  const added = new Set(git(['diff', '--name-only', '-z', '--diff-filter=A', '--no-renames', range, '--']).split('\0'));
  const entries = git(['diff', '--numstat', '-z', '--no-renames', range, '--']).split('\0').filter(Boolean);
  return entries.flatMap((entry) => {
    const [, additions, path] = /^(\S+)\t\S+\t([\s\S]+)$/.exec(entry);
    if ((additions !== '-' && !added.has(path)) || allow.some((pattern) => matches(path, pattern))) return [];
    const tree = git(['ls-tree', '-l', '-z', 'HEAD', '--', `:(literal)${path}`]);
    const [, type, , size] = tree.split('\t', 1)[0].trim().split(/\s+/);
    return type === 'blob' ? [{ path, bytes: Number(size) }] : [];
  });
}

function checkoutBytes() {
  return git(['ls-tree', '-r', '-l', '-z', 'HEAD']).split('\0').reduce((total, entry) => {
    const bytes = Number(entry.split('\t', 1)[0].trim().split(/\s+/)[3]);
    return total + (bytes || 0);
  }, 0);
}

try {
  const config = growthConfig();
  const base = git(['rev-parse', '--verify', '--end-of-options',
    `${process.env.REPO_GROWTH_BASE ?? config.base}^{commit}`]).trim();
  if (git(['status', '--porcelain']))
    console.log('Uncommitted changes are not counted. Commit them, then run this check again.');
  const files = filesAtHead(`${base}...HEAD`, config.allow);
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  const failures = files.filter(({ bytes }) => bytes > config.maxFileBytes)
    .map(({ path, bytes }) => `${path}: ${bytes} bytes, limit ${config.maxFileBytes} per file`);
  if (total > config.maxAddedBytes)
    failures.push(`added or binary file bytes ${total}, limit ${config.maxAddedBytes} per change`);
  const size = config.checkoutBudgetBytes > 0 ? checkoutBytes() : 0;
  if (size > 0) {
    if (size > config.checkoutBudgetBytes)
      failures.push(`checkout ${size} bytes, budget ${config.checkoutBudgetBytes}`);
  }
  if (failures.length > 0) {
    console.error(`Repository growth check failed:\n  ${failures.join('\n  ')}`);
    console.error('Keep screenshots and generated files out of Git. Attach them to the pull request.');
    if (size > config.checkoutBudgetBytes)
      console.error('Remove files nobody uses, or ask the owner to change checkoutBudgetBytes in its own commit.');
    process.exitCode = 1;
  } else {
    console.log(`Repository growth check passed: ${total} added or binary bytes outside allowed paths.`);
    if (size > 0) {
      const usage = `Tracked files use ${size} of ${config.checkoutBudgetBytes} bytes.`;
      if (size < config.checkoutBudgetBytes * 0.9) console.log(usage);
      else console.log(`${process.env.GITHUB_ACTIONS === 'true' ? '::warning::' : 'Warning: '}${usage} ` +
        'Settle the budget with the owner before it blocks unrelated work.');
    }
  }
} catch (error) {
  showError(error);
}
