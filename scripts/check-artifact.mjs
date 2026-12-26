import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

// Run against a trusted local checkout and an unpacked artifact. No commands,
// network access or project-specific config are required.
export function checkArtifact(root, expected) {
  if (!Array.isArray(expected) || !expected.length) throw new Error('Expected a nonempty file list');
  const base = realpathSync(root);
  if (!statSync(base).isDirectory()) throw new Error('Expected a directory');
  for (const entry of expected) {
    const { path, sha256 } = typeof entry === 'string' ? { path: entry } : entry ?? {};
    if (typeof path !== 'string' || !path || isAbsolute(path) || path.split(/[\\/]/).includes('..'))
      throw new Error('Expected a relative path within the root');
    const file = realpathSync(resolve(base, path));
    const rel = relative(base, file);
    if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep))
      throw new Error('File resolves outside the root');
    const stat = statSync(file);
    if (!stat.isFile() || !stat.size) throw new Error(`Expected a nonempty file: ${path}`);
    if (sha256 !== undefined) {
      if (!/^[a-f0-9]{64}$/.test(sha256) || typeof sha256 !== 'string')
        throw new Error('Expected a lowercase SHA-256 digest');
      if (createHash('sha256').update(readFileSync(file)).digest('hex') !== sha256)
        throw new Error(`Content mismatch: ${path}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , root, manifest] = process.argv;
    if (!root || !manifest) throw new Error('Usage: node check-artifact.mjs ROOT EXPECTED.json');
    checkArtifact(root, JSON.parse(readFileSync(manifest, 'utf8')));
    console.log('Required files verified.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
