import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { showError } from './config.mjs';

const expected = [
  'delivery-queue', 'repo-weight', 'worktree-hygiene', 'local-load',
  'design-approval', 'feature-readiness', 'shared-delivery', 'flake-cause', 'learnings-intake',
  'test-strength',
];
const root = process.argv[2] ?? fileURLToPath(new URL('../skills/', import.meta.url));

try {
  const names = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const missing = expected.filter((name) => !names.includes(name));
  if (missing.length) throw new Error(`Missing skills: ${missing.join(', ')}`);
  for (const name of names) {
    const source = readFileSync(join(root, name, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n');
    const frontmatter = source.match(/^---\n([\s\S]+?)\n---\n/)?.[1];
    if (!frontmatter?.split('\n').includes(`name: ${name}`) || !/^description: \S.+/m.test(frontmatter))
      throw new Error(`${name}: expected name and use-case description in frontmatter`);
    const sections = new Map([...source.matchAll(/^## (.+)\n([\s\S]*?)(?=^## |(?![\s\S]))/gm)]
      .map(([, heading, body]) => [heading, body.trim()]));
    for (const heading of ['Rule', 'Incident', 'Check', 'Apply'])
      if (!sections.get(heading)) throw new Error(`${name}: missing or empty "## ${heading}" section`);
  }
  console.log(`Validated ${names.length} skills.`);
} catch (error) {
  showError(error);
}
