import { execFileSync } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { consumerConfig, growthDefaults, queueLimit, showError } from './config.mjs';
import { assertRelease, newer, releasePattern } from './release.mjs';

const start = '<!-- cstack:start -->';
const end = '<!-- cstack:end -->';
const managedWorkflow = '# Managed by cstack install.mjs';
// Install from the local release checkout. Upstream setup is a separate command.
const source = fileURLToPath(new URL('../', import.meta.url));
const manifestPath = '.cstack/install-manifest.json';
const sharedPaths = ['scripts', 'skills', 'overlay', 'templates', '.claude-plugin/plugin.json',
  'pstack.pin.json', 'LICENSE'];

function distribution(path) {
  const file = join(source, path);
  const stat = lstatSync(file);
  if (stat.isFile()) return [path];
  if (!stat.isDirectory()) throw new Error(`Unexpected file type in cstack distribution: ${path}`);
  return readdirSync(file).sort().flatMap((name) => distribution(`${path}/${name}`));
}

function upsertBlock(content, body) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const block = [start, ...body, end].join(eol);
  const first = content.indexOf(start);
  const last = content.indexOf(end);
  if (first === -1 && last === -1) {
    const separator = !content || content.endsWith(eol.repeat(2)) ? '' :
      content.endsWith(eol) ? eol : eol.repeat(2);
    return content + separator + block + eol;
  }
  if (first === -1 || last < first || content.indexOf(start, first + start.length) !== -1 ||
      content.indexOf(end, last + end.length) !== -1) throw new Error('Repair the cstack markers in AGENTS.md first');
  return content.slice(0, first) + block + content.slice(last + end.length);
}

// Dependabot may have moved a repository ahead of the template. Keep whichever pin is newer.
function keepNewerPins(template, current) {
  const pin = /uses: (actions\/[\w./-]+)@[a-f0-9]{40} # (v[\d.]+)/g;
  const pins = new Map([...(current ?? '').matchAll(pin)].map((match) => [match[1], match]));
  return template.replace(pin, (line, action, version) => {
    const [own, , ownVersion] = pins.get(action) ?? [];
    return own && [version, ownVersion].every((value) => releasePattern.test(value)) &&
      newer(ownVersion, version) ? own : line;
  });
}

function readPlain(root, path) {
  let entry = path;
  while (entry !== root) {
    const info = lstatSync(entry, { throwIfNoEntry: false });
    if (info && (entry === path ? !info.isFile() : !info.isDirectory()))
      throw new Error(`Install target is not a plain file or directory: ${entry}`);
    entry = dirname(entry);
  }
  return lstatSync(path, { throwIfNoEntry: false }) ? readFileSync(path, 'utf8') : null;
}

function writeAtomic(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, content, { flag: 'wx', mode: lstatSync(path, { throwIfNoEntry: false })?.mode ?? 0o644 });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean' }, tag: { type: 'string' } },
  });
  if (positionals.length > 1) throw new Error('Usage: install.mjs [target-repo] [--tag vX.Y.Z] [--dry-run]');
  const target = execFileSync('git', ['rev-parse', '--show-toplevel'],
    { cwd: positionals[0] ?? process.cwd(), encoding: 'utf8' }).trimEnd();
  const version = JSON.parse(readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url))).version;
  const release = assertRelease(values.tag ?? `v${version}`);
  if (release !== `v${version}`) throw new Error(`This checkout is cstack v${version}. Run the installer from ${release}.`);
  const instructions = [
    '## cstack', '',
    `This repository pins cstack \`${release}\` in \`.cstack.json\`.`,
    'The pinned cstack files are checked in under `.cstack/`. The `cstack-upgrade` workflow proposes newer releases.',
    'Read [.cstack/overlay/house-rules.md](.cstack/overlay/house-rules.md) and the linked skills relevant to the task.',
    'Run `node .cstack/scripts/setup-pstack.mjs` for the upstream skills path. Use the pinned pstack skills for method.',
    'Repository-specific rules in AGENTS.md take precedence over cstack and pstack.',
  ];
  const plan = [];
  function edit(name, transform) {
    const path = join(target, name);
    const current = readPlain(target, path);
    const content = transform(current);
    if (content !== current) plan.push({ path, current, content });
  }

  edit('AGENTS.md', (current) => upsertBlock(current ?? '', instructions));
  edit('.cstack.json', () => {
    const settings = { ...consumerConfig(target), release };
    queueLimit(settings.maxOpenPRs);
    return JSON.stringify(settings, null, 2) + '\n';
  });
  edit('.repo-growth.json', (current) => current ?? JSON.stringify(growthDefaults, null, 2) + '\n');
  for (const [name, template] of [['cstack.yml', 'consumer-ci.yml'], ['cstack-upgrade.yml', 'consumer-upgrade.yml']]) {
    edit(`.github/workflows/${name}`, (current) => {
      if (current !== null && !current.startsWith(`${managedWorkflow}\n`))
        throw new Error(`.github/workflows/${name} already exists and is managed by the repository`);
      return keepNewerPins(readFileSync(new URL(`../templates/${template}`, import.meta.url), 'utf8'), current);
    });
  }

  const installed = readPlain(target, join(target, manifestPath));
  const previous = installed ? JSON.parse(installed).files : [];
  if (!Array.isArray(previous) || previous.some((name) => typeof name !== 'string' ||
    !name.split('/').every((part) => /^[a-zA-Z0-9._-]+$/.test(part) && part !== '.' && part !== '..') ||
    !sharedPaths.some((path) => name === path || name.startsWith(`${path}/`))))
    throw new Error('Invalid cstack install manifest');

  const files = sharedPaths.flatMap(distribution);
  for (const file of files) edit(`.cstack/${file}`, (current) => {
    const content = readFileSync(join(source, file), 'utf8');
    if (current !== null && current !== content && !previous.includes(file))
      throw new Error(`Unmanaged cstack file already exists: ${file}`);
    return content;
  });
  for (const file of previous.filter((file) => !files.includes(file)))
    edit(`.cstack/${file}`, () => null);
  edit(manifestPath, () => JSON.stringify({ release, files }, null, 2) + '\n');

  for (const { path, current, content } of plan) {
    const action = content === null ? 'remove' : current === null ? 'create' : 'update';
    console.log(`${values['dry-run'] ? 'Would ' : ''}${action} ${relative(target, path)}`);
    if (!values['dry-run']) {
      if (content === null) rmSync(path);
      else writeAtomic(path, content);
    }
  }
  if (!plan.length) console.log('cstack is already configured.');
} catch (error) {
  showError(error);
}
