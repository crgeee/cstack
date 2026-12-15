import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const scripts = fileURLToPath(new URL('../scripts/', import.meta.url));

export function scratch(t) {
  const path = mkdtempSync(join(tmpdir(), 'cstack-test-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

export function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
}

export function repo(t) {
  const cwd = scratch(t);
  git(cwd, 'init', '-b', 'main');
  git(cwd, 'config', 'user.name', 'Test author');
  git(cwd, 'config', 'user.email', 'test@example.invalid');
  git(cwd, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(cwd, 'README.md'), '# Fixture\n');
  commit(cwd, 'Initial');
  git(cwd, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  return cwd;
}

export function commit(cwd, message) {
  git(cwd, 'add', '--all');
  git(cwd, 'commit', '-m', message);
  return git(cwd, 'rev-parse', 'HEAD');
}

export function run(name, args = [], options = {}) {
  return spawnSync(process.execPath, [join(scripts, name), ...args], {
    encoding: 'utf8', timeout: 20_000, ...options,
    env: { ...process.env, ...options.env },
  });
}

export function passed(result) {
  assert.equal(result.status, 0, result.error?.message ?? (result.stderr + result.stdout));
}

export function stub(t, name, body, originalPath = process.env.PATH) {
  const bin = join(scratch(t), 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, name), `#!/usr/bin/env node\n${body}\n`, { mode: 0o755 });
  return `${bin}:${originalPath}`;
}
