#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const defaults = {
  base: 'origin/main',
  maxAddedBytes: 1_048_576,
  maxFileBytes: 307_200,
  allow: [],
  checkoutBudgetBytes: 0,
};

function loadConfig() {
  const path = process.env.REPO_GROWTH_CONFIG ?? '.repo-growth.json';
  if (!existsSync(path)) return defaults;
  return { ...defaults, ...JSON.parse(readFileSync(path, 'utf8')) };
}

function git(args, input, optional = false) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      input,
      maxBuffer: 1 << 30,
      stdio: ['pipe', 'pipe', optional ? 'ignore' : 'inherit'],
    });
  } catch (error) {
    if (optional) return null;
    throw error;
  }
}

function matches(path, pattern) {
  if (pattern.endsWith('/')) return path.startsWith(pattern);
  const expression = new RegExp(
    '^' +
      pattern
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*/g, '\u0000')
        .replace(/\*/g, '[^/]*')
        .replace(/\u0000/g, '.*') +
      '$',
  );
  return expression.test(path);
}

function changedFiles(base) {
  const numstat = git(['diff', '--numstat', '-z', '--no-renames', `${base}...HEAD`]);
  const entries = numstat.split('\0').filter(Boolean);
  const added = new Set(
    git(['diff', '--name-only', '-z', '--diff-filter=A', '--no-renames', `${base}...HEAD`])
      .split('\0')
      .filter(Boolean),
  );
  const files = [];
  for (const entry of entries) {
    const [additions, , path] = entry.split('\t');
    const binary = additions === '-';
    if (!binary && !added.has(path)) continue;
    const size = git(['cat-file', '-s', `HEAD:${path}`], undefined, true);
    if (size === null) continue;
    files.push({ path, bytes: Number(size.trim()), binary });
  }
  return files;
}

function checkoutBytes() {
  return git(['ls-tree', '-r', '-l', 'HEAD'])
    .trim()
    .split('\n')
    .reduce((total, line) => total + (Number(line.split(/\s+/)[3]) || 0), 0);
}

const config = loadConfig();
const failures = [];
const blobs = changedFiles(config.base).filter(
  (blob) => !config.allow.some((pattern) => matches(blob.path, pattern)),
);
const total = blobs.reduce((sum, blob) => sum + blob.bytes, 0);

for (const blob of blobs)
  if (blob.bytes > config.maxFileBytes)
    failures.push(`${blob.path}: ${blob.bytes} bytes, limit ${config.maxFileBytes} per file`);
if (total > config.maxAddedBytes)
  failures.push(`added or binary file bytes ${total}, limit ${config.maxAddedBytes} per change`);

if (config.checkoutBudgetBytes > 0) {
  const size = checkoutBytes();
  if (size > config.checkoutBudgetBytes)
    failures.push(`checkout ${size} bytes, budget ${config.checkoutBudgetBytes}`);
}

if (failures.length) {
  console.error('Repository growth check failed:');
  for (const failure of failures) console.error(`  ${failure}`);
  console.error(
    'Keep screenshots and generated files out of Git; attach them to the pull request instead. Raising a limit needs the owner.',
  );
  process.exit(1);
}
console.log(`Repository growth check passed: ${total} new file bytes outside allowed folders.`);
