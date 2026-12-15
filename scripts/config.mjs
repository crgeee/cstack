import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const growthDefaults = {
  base: 'origin/main',
  maxAddedBytes: 1_048_576,
  maxFileBytes: 307_200,
  allow: [],
  checkoutBudgetBytes: 0,
};

export function readConfig(path, defaults) {
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw new Error(`${path} must contain a JSON object`);
    return { ...defaults, ...data };
  } catch (error) {
    if (error.code === 'ENOENT') return { ...defaults };
    throw error;
  }
}

export function showError(error) {
  console.error(error.message);
  process.exitCode = 2;
}

export function queueLimit(raw) {
  const limit = Number(raw);
  if ((typeof raw !== 'number' && (typeof raw !== 'string' || !/^\d+$/.test(raw))) ||
      !Number.isSafeInteger(limit) || limit < 0)
    throw new Error('PR limit must be a nonnegative integer');
  return limit;
}

export function consumerConfig(cwd) {
  return readConfig(join(cwd, '.cstack.json'), { maxOpenPRs: 3, maxWorktrees: 4 });
}

export function growthConfig(cwd = process.cwd()) {
  const config = readConfig(process.env.REPO_GROWTH_CONFIG ?? join(cwd, '.repo-growth.json'), growthDefaults);
  for (const key of ['maxAddedBytes', 'maxFileBytes', 'checkoutBudgetBytes']) {
    if (!Number.isSafeInteger(config[key]) || config[key] < 0)
      throw new Error(`${key} must be a nonnegative integer`);
  }
  if (!Array.isArray(config.allow) || config.allow.some((pattern) => typeof pattern !== 'string'))
    throw new Error('allow must be an array of path patterns');
  return config;
}

export function matches(path, pattern) {
  if (pattern.endsWith('/')) return path.startsWith(pattern);
  const expression = pattern.split(/(\*\*|\*)/).map((part) => {
    if (part === '**') return '.*';
    if (part === '*') return '[^/]*';
    return part.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }).join('');
  return new RegExp(`^${expression}$`, 's').test(path);
}
