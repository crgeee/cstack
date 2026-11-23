import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pin = JSON.parse(readFileSync(join(root, 'pstack.pin.json'), 'utf8'));
if (!/^[0-9a-f]{40}$/.test(pin.revision) || !/^[0-9a-f]{64}$/.test(pin.sha256))
  throw new Error('pstack.pin.json needs a 40-hex revision and a 64-hex sha256');

const cache = process.env.CSTACK_CACHE ?? join(homedir(), '.cache', 'cstack');
const target = join(cache, 'pstack', pin.revision);
const skills = join(target, 'pstack', 'skills');
const mode = join(skills, 'poteto-mode', 'SKILL.md');

if (!existsSync(join(target, '.verified-archive'))) {
  if (process.argv.includes('--offline'))
    throw new Error(`pstack ${pin.revision} is not cached at ${target}; run once with network`);
  mkdirSync(dirname(target), { recursive: true });
  const temporary = mkdtempSync(join(dirname(target), '.download-'));
  try {
    const extracted = join(temporary, 'plugins');
    mkdirSync(extracted);
    try {
      fromArchive(temporary, extracted);
    } catch (error) {
      // Some sandboxes block codeload.github.com but allow git (cloud agent proxies return 403).
      // A git fetch of the pinned commit is verified by its object ids instead of the digest.
      // Only an unreachable download falls back: a checksum mismatch stays a hard stop.
      if (!error.unreachable || process.env.CSTACK_NO_GIT_FALLBACK) throw error;
      console.error(`pstack archive download failed (${error.message.split('\n')[0]}); trying git`);
      rmSync(extracted, { recursive: true, force: true });
      mkdirSync(extracted);
      fromGit(temporary, extracted);
    }
    if (!existsSync(join(extracted, 'pstack', 'skills', 'poteto-mode', 'SKILL.md')))
      throw new Error('pstack archive is missing poteto-mode');
    renameSync(extracted, target);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
if (!existsSync(mode)) throw new Error('pstack installation is incomplete');

/** The codeload tarball, checked against the pinned SHA-256. */
function fromArchive(temporary, extracted) {
  const archivePath = join(temporary, 'plugins.tar.gz');
  try {
    execFileSync('curl', [
      '--fail',
      '--location',
      '--silent',
      '--show-error',
      '--output',
      archivePath,
      `https://codeload.github.com/cursor/plugins/tar.gz/${pin.revision}`,
    ]);
  } catch (error) {
    throw Object.assign(error, { unreachable: true });
  }
  const digest = createHash('sha256').update(readFileSync(archivePath)).digest('hex');
  if (digest !== pin.sha256) throw new Error(`pstack archive checksum mismatch: got ${digest}`);
  execFileSync('tar', [
    '-xzf',
    archivePath,
    '-C',
    extracted,
    '--strip-components=1',
    '--no-same-owner',
    '--no-same-permissions',
  ]);
  writeFileSync(join(extracted, '.verified-archive'), `${pin.revision}\n${pin.sha256}\n`);
}

/**
 * The pinned commit over git. Git checks every object against its id while fetching, and the
 * fetched commit must be the pinned revision, so the files are the pinned ones.
 */
function fromGit(temporary, extracted) {
  const repo = join(temporary, 'git');
  const git = (...args) =>
    execFileSync('git', ['-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  mkdirSync(repo);
  git('init', '--quiet');
  git('fetch', '--quiet', '--depth', '1', `${pin.source}.git`, pin.revision);
  const fetched = git('rev-parse', 'FETCH_HEAD').trim();
  if (fetched !== pin.revision) throw new Error(`pstack git fetch got ${fetched}, not the pin`);
  const archive = join(temporary, 'plugins.tar');
  git('archive', '--format=tar', `--output=${archive}`, pin.revision);
  execFileSync('tar', [
    '-xf',
    archive,
    '-C',
    extracted,
    '--no-same-owner',
    '--no-same-permissions',
  ]);
  writeFileSync(join(extracted, '.verified-archive'), `${pin.revision}\ngit\n`);
}
console.log(`pstack ${pin.revision}`);
console.log(`Skills: ${skills}`);
console.log(`House rules (read first): ${join(root, 'overlay', 'house-rules.md')}`);
