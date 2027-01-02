import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { showError } from '../scripts/config.mjs';
import { assertRelease, newer } from '../scripts/release.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const paths = ['package.json', 'package-lock.json', '.claude-plugin/plugin.json', 'CHANGELOG.md', 'README.md'];
const writeJson = (data) => JSON.stringify(data, null, 2) + '\n';

try {
  if (process.argv.length !== 3) throw new Error('Usage: npm run release -- 0.x.y');
  const version = process.argv[2];
  const tag = assertRelease(`v${version}`);
  if (git('status', '--porcelain')) throw new Error('Commit your changes before preparing a release.');
  if (git('tag', '--list', tag)) throw new Error(`Tag ${tag} already exists.`);

  const originals = paths.map((path) => readFileSync(path, 'utf8'));
  const [manifest, lock, plugin] = originals.slice(0, 3).map((content) => JSON.parse(content));
  const current = assertRelease(`v${manifest.version}`);
  if ([lock.version, lock.packages?.['']?.version, plugin.version].some((value) => value !== manifest.version)) {
    throw new Error('The versions in package.json, package-lock.json and plugin.json must match.');
  }
  const changelog = originals[3];
  const headings = changelog.split(/\r?\n/).filter((line) => line.startsWith('## '));
  const unreleased = /^## Unreleased\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/m;
  const pending = changelog.match(unreleased)?.[1].trim();

  if (!newer(tag, current)) throw new Error(`Choose a version newer than ${current}.`);
  if (!pending) throw new Error('Add release notes under "## Unreleased" in CHANGELOG.md and commit them.');
  if (headings.includes(`## ${version}`)) throw new Error(`CHANGELOG.md already has a ${version} heading.`);

  manifest.version = lock.version = lock.packages[''].version = plugin.version = version;
  const eol = changelog.includes('\r\n') ? '\r\n' : '\n';
  const notes = changelog.replace(/^## Unreleased$/m, `## Unreleased${eol.repeat(2)}## ${version}`);
  const updates = [writeJson(manifest), writeJson(lock), writeJson(plugin), notes,
    originals[4].replaceAll(current, tag)];
  try {
    paths.forEach((path, index) => writeFileSync(path, updates[index]));
    git('commit', '--only', '-m', `chore: release ${tag}`, '--', ...paths);
  } catch (error) {
    paths.forEach((path, index) => writeFileSync(path, originals[index]));
    throw error;
  }

  console.log(`Prepared ${tag}. It is tagged and published once this commit reaches main and CI passes.`);
} catch (error) {
  showError(error);
}
