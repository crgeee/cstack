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
    const archivePath = join(temporary, 'plugins.tar.gz');
    execFileSync('curl', [
      '--fail',
      '--location',
      '--silent',
      '--show-error',
      '--output',
      archivePath,
      `https://codeload.github.com/cursor/plugins/tar.gz/${pin.revision}`,
    ]);
    const digest = createHash('sha256').update(readFileSync(archivePath)).digest('hex');
    if (digest !== pin.sha256) throw new Error(`pstack archive checksum mismatch: got ${digest}`);
    const extracted = join(temporary, 'plugins');
    mkdirSync(extracted);
    execFileSync('tar', [
      '-xzf',
      archivePath,
      '-C',
      extracted,
      '--strip-components=1',
      '--no-same-owner',
      '--no-same-permissions',
    ]);
    if (!existsSync(join(extracted, 'pstack', 'skills', 'poteto-mode', 'SKILL.md')))
      throw new Error('pstack archive is missing poteto-mode');
    writeFileSync(join(extracted, '.verified-archive'), `${pin.revision}\n${pin.sha256}\n`);
    renameSync(extracted, target);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
if (!existsSync(mode)) throw new Error('pstack installation is incomplete');
console.log(`pstack ${pin.revision}`);
console.log(`Skills: ${skills}`);
console.log(`House rules (read first): ${join(root, 'overlay', 'house-rules.md')}`);
