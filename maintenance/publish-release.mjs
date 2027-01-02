import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { showError } from '../scripts/config.mjs';
import { assertRelease } from '../scripts/release.mjs';

export function releaseNotes(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const start = lines.indexOf(`## ${version}`);
  const next = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  const notes = start === -1 ? '' : lines.slice(start + 1, next === -1 ? undefined : next).join('\n').trim();
  if (!notes) throw new Error(`Add release notes under "## ${version}" in CHANGELOG.md.`);
  return notes;
}

// The version and notes in the current directory, checked for agreement.
export function pendingRelease() {
  const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
  const { version } = json('package.json');
  const lock = json('package-lock.json');
  if ([lock.version, lock.packages?.['']?.version, json('.claude-plugin/plugin.json').version]
    .some((value) => value !== version)) {
    throw new Error('The versions in package.json, package-lock.json and plugin.json must match.');
  }
  return { tag: assertRelease(`v${version}`), notes: releaseNotes(readFileSync('CHANGELOG.md', 'utf8'), version) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { GITHUB_REPOSITORY: repo, RELEASE_SHA: sha } = process.env;
    if (!repo || !sha) throw new Error('Set GITHUB_REPOSITORY and RELEASE_SHA.');
    const gh = (...args) => JSON.parse(execFileSync('gh', ['api', ...args], { encoding: 'utf8', timeout: 30_000 }));
    const { tag, notes } = pendingRelease();
    const releases = gh('--paginate', '--slurp', `repos/${repo}/releases?per_page=100`).flat();
    if (releases.some((release) => release.tag_name === tag && !release.draft)) {
      console.log(`${tag} is already published.`);
    } else {
      // GitHub creates the tag at this commit, or keeps the tag if it already exists.
      const release = gh(`repos/${repo}/releases`, '-f', `tag_name=${tag}`, '-f', `target_commitish=${sha}`,
        '-f', `name=${tag}`, '-f', `body=${notes}`);
      console.log(`Published ${release.html_url}`);
    }
  } catch (error) {
    showError(error);
  }
}
