import { readFileSync } from 'node:fs';
import { showError } from './config.mjs';

function identifiers(values, field) {
  if (!Array.isArray(values) || !values.length ||
      values.some(value => typeof value !== 'string' || !/^[a-zA-Z0-9_.-]+$/.test(value)) ||
      new Set(values).size !== values.length)
    throw new Error(`Expected nonempty unique identifiers in ${field}`);
  return values;
}

function check({ targets, requirements, results }) {
  const pending = new Set();
  for (const target of identifiers(targets, 'targets'))
    for (const requirement of identifiers(requirements, 'requirements'))
      pending.add(`${target}/${requirement}`);
  if (!Array.isArray(results)) throw new Error('Expected results array');
  let excluded = 0;
  for (const [index, row] of results.entries()) {
    const { target, requirement, status, evidence, reason } = row ?? {};
    if (!targets.includes(target) || !requirements.includes(requirement) ||
        !pending.delete(`${target}/${requirement}`))
      throw new Error(`Unknown or duplicate pair at result ${index + 1}`);
    if (status === 'excluded' && typeof reason === 'string' && reason.trim()) excluded++;
    else if (status !== 'passed' || typeof evidence !== 'string' || !evidence.trim())
      throw new Error(`Missing passing evidence or justified exclusion for ${target}/${requirement}`);
  }
  if (pending.size) throw new Error(`Missing results: ${[...pending].join(', ')}`);
  console.log(`${results.length - excluded} passed, ${excluded} excluded.`);
}

try {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    throw new Error('Expected JSON on standard input');
  }
  check(input ?? {});
} catch (error) {
  showError(error);
}
