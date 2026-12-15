import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pin = JSON.parse(readFileSync(new URL('../pstack.pin.json', import.meta.url)));
if (!/^[0-9a-f]{40}$/.test(pin.revision) || !/^[0-9a-f]{64}$/.test(pin.sha256))
  throw new Error('pstack.pin.json needs a 40-hex revision and a 64-hex sha256');

const cache = resolve(process.env.CSTACK_CACHE ?? join(homedir(), '.cache', 'cstack'));
const target = join(cache, 'pstack', pin.revision);
const skills = join(target, 'pstack', 'skills');
const marker = '.verified-archive';
const sentinel = 'pstack/skills/poteto-mode/SKILL.md';
const archiveProof = `${pin.revision}\n${pin.sha256}\n`;
const gitProof = `${pin.revision}\ngit\n`;
const archiveOnly = process.env.CSTACK_NO_GIT_FALLBACK === '1';

function cached() {
  if (!existsSync(join(target, marker))) return false;
  const proof = readFileSync(join(target, marker), 'utf8');
  if (proof !== archiveProof && proof !== gitProof) throw new Error('pstack cache proof does not match the pin');
  if (proof === gitProof && archiveOnly) throw new Error('pstack cache was verified by Git; use a fresh CSTACK_CACHE for archive-only verification');
  if (!existsSync(join(target, sentinel))) throw new Error('pstack installation is incomplete');
  return true;
}

function extract(path, destination, flags) {
  execFileSync('tar', [flags, path, '-C', destination, '--no-same-owner', '--no-same-permissions',
    ...(flags === '-xzf' ? ['--strip-components=1'] : [])]);
}

function install() {
  if (process.argv.includes('--offline')) throw new Error(`pstack ${pin.revision} is not cached at ${target}`);
  mkdirSync(dirname(target), { recursive: true });
  const temporary = mkdtempSync(join(dirname(target), '.download-'));
  try {
    const destination = join(temporary, 'plugins');
    const archive = join(temporary, 'plugins.tar.gz');
    mkdirSync(destination);
    let proof = archiveProof;
    let downloaded = true;
    try {
      execFileSync('curl', ['--fail', '--location', '--silent', '--show-error', '--max-time', '120',
        '--output', archive, `https://codeload.github.com/cursor/plugins/tar.gz/${pin.revision}`]);
    } catch (error) {
      // Fall back for connection, HTTP and transfer failures. Local write failures stay errors.
      if (archiveOnly || ![5, 6, 7, 18, 22, 28, 35, 52, 55, 56].includes(error.status)) throw error;
      downloaded = false;
    }
    if (downloaded) {
      const digest = createHash('sha256').update(readFileSync(archive)).digest('hex');
      if (digest !== pin.sha256) throw new Error(`pstack archive checksum mismatch: got ${digest}`);
      extract(archive, destination, '-xzf');
    } else {
      console.error('pstack archive download failed. Fetching the exact pinned Git commit.');
      const repo = join(temporary, 'git');
      const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
      mkdirSync(repo);
      git('init', '--quiet');
      git('-c', 'fetch.fsckObjects=true', 'fetch', '--quiet', '--depth=1', '--',
        `${pin.source}.git`, pin.revision);
      if (git('rev-parse', 'FETCH_HEAD^{commit}') !== pin.revision)
        throw new Error('pstack Git fetch did not return the pinned commit');
      const tar = join(temporary, 'plugins.tar');
      git('archive', '--format=tar', `--output=${tar}`, pin.revision);
      extract(tar, destination, '-xf');
      proof = gitProof;
    }
    if (!existsSync(join(destination, sentinel))) throw new Error('pstack package is missing poteto-mode');
    writeFileSync(join(destination, marker), proof);
    try {
      renameSync(destination, target);
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY'].includes(error.code) || !cached()) throw error;
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

if (!cached()) install();
console.log(`pstack ${pin.revision}`);
console.log(`Skills: ${skills}`);
console.log(`House rules (read first): ${fileURLToPath(new URL('../overlay/house-rules.md', import.meta.url))}`);
