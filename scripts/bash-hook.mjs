import { execFileSync } from 'node:child_process';
import { closeSync, lstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { consumerConfig, growthConfig, matches, queueLimit } from './config.mjs';
import { openPullRequests } from './pr-queue.mjs';

function warning(message) {
  console.log(JSON.stringify({
    systemMessage: message,
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: message },
  }));
}

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd, encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 8 * 1024 * 1024,
  });
}

function commands(command) {
  // Read literal words in ordinary Bash commands. Never execute or expand the supplied command.
  const tokens = command.match(/&&|\|\||[;|&\n]|(?:'[^']*'|"(?:(?:\\.)|[^"\\])*"|\\.|[^\s;|&'"\\])+/g) ?? [];
  const groups = [];
  let words = [];
  let connector = '';
  for (const token of [...tokens, ';']) {
    if (/^(?:&&|\|\||[;|&\n])$/.test(token)) {
      if (words.length) groups.push({ words, connector });
      words = [];
      connector = token;
    } else {
      words.push(token.replace(/'([^']*)'|"((?:\\.|[^"\\])*)"|\\(.)/gs,
        (_, single, double, escaped) => single ?? double?.replace(/\\(["\\$\x60])/g, '$1') ?? escaped));
    }
  }
  return groups;
}

function warnBinaries(cwd, operation, args) {
  const root = git(cwd, 'rev-parse', '--show-toplevel').trimEnd();
  const { maxFileBytes, allow } = growthConfig(root);
  const boundary = args.indexOf('--');
  const options = boundary === -1 ? args : args.slice(0, boundary);
  if (options.includes('--dry-run') || (operation === 'add' && options.includes('-n'))) return [];
  const explicit = boundary === -1 ? [] : args.slice(boundary + 1);
  const warnings = new Map();
  const report = (path, bytes) => {
    if (bytes > maxFileBytes && !allow.some((pattern) => matches(path, pattern)))
      warnings.set(path, bytes);
  };

  if (operation === 'commit') {
    const changes = git(root, 'diff', '--cached', '--numstat', '-z', '--no-renames', '--no-ext-diff', '--no-textconv');
    for (const entry of changes.split('\0')) {
      const match = /^-\t-\t([\s\S]+)$/.exec(entry);
      if (match) report(match[1], Number(git(root, 'cat-file', '-s', `:${match[1]}`)));
    }
  }
  const commitValueFlags = new Set(['-m', '--message', '-F', '--file', '-C', '--reuse-message',
    '-c', '--reedit-message', '-t', '--template', '--author', '--date', '--fixup', '--squash',
    '--cleanup', '--trailer', '--pathspec-from-file']);
  let allTracked = false;
  const paths = [...explicit];
  for (let index = 0; index < options.length; index++) {
    const word = options[index];
    if (word === '--all' || /^-[a-zA-Z]*a[a-zA-Z]*$/.test(word)) allTracked = true;
    if (!word.startsWith('-')) paths.push(word);
    else if (operation === 'commit' && (commitValueFlags.has(word) || /^-[ainopsu]*[mFCct]$/.test(word)))
      index++;
  }
  if (operation === 'add' || allTracked || paths.length) {
    const trackedOnly = operation === 'commit' || options.some((arg) => arg === '--update' || /^-[a-zA-Z]*u[a-zA-Z]*$/.test(arg));
    const listOptions = trackedOnly ? ['--modified'] : ['--modified', '--others', '--exclude-standard'];
    const candidates = git(cwd, 'ls-files', ...listOptions, '--full-name', '-z', '--', ...paths);
    for (const path of new Set(candidates.split('\0').filter(Boolean))) {
      if (allow.some((pattern) => matches(path, pattern))) continue;
      const file = join(root, path);
      const stat = lstatSync(file, { throwIfNoEntry: false });
      if (!stat?.isFile() || stat.size <= maxFileBytes) continue;
      const fd = openSync(file, 'r');
      try {
        const header = Buffer.alloc(8000);
        const bytes = readSync(fd, header);
        if (header.subarray(0, bytes).includes(0)) report(path, stat.size);
      } finally {
        closeSync(fd);
      }
    }
  }
  return [...warnings].slice(0, 10).map(([path, bytes]) => `${JSON.stringify(path)} (${bytes} bytes)`);
}

try {
  const { cwd, tool_input: input } = JSON.parse(readFileSync(0, 'utf8'));
  const messages = [];
  const start = cwd ?? process.cwd();
  let directory = start;
  for (const { words, connector } of commands(input?.command ?? '')) {
    if (connector === '||' || connector === '|' || connector === '&') directory = start;
    const [name, ...args] = words;
    if (name === 'cd' && args.length === 1 && !/[$~`]/.test(args[0])) {
      directory = resolve(directory, args[0]);
      continue;
    }
    try {
      if (name === 'git') {
        let gitDirectory = directory;
        while (args[0] === '-C' && args.length >= 2) gitDirectory = resolve(gitDirectory, args.splice(0, 2)[1]);
        const operation = args.shift();
        if (operation !== 'add' && operation !== 'commit') continue;
        const files = warnBinaries(gitDirectory, operation, args);
        if (files.length) messages.push(`cstack: large binary files for git ${operation}: ${files.join(', ')}. Review what belongs in Git before proceeding.`);
      }
      if (name === 'gh' && args.includes('pr') && args[args.indexOf('pr') + 1] === 'create' &&
          !args.some((arg) => arg === '-d' || arg === '--draft' || arg === '--draft=true')) {
        const flag = args.findIndex((arg) => arg === '-R' || arg === '--repo');
        const repo = flag !== -1 ? args[flag + 1] : args.find((arg) => arg.startsWith('--repo='))?.slice(7);
        let root = directory;
        try { root = git(directory, 'rev-parse', '--show-toplevel').trimEnd(); } catch {}
        const limit = queueLimit(consumerConfig(root).maxOpenPRs);
        // The remote PR data contributes only a count to the local advisory.
        const count = openPullRequests(directory, repo).filter(({ isDraft }) => !isDraft).length;
        if (count >= limit)
          messages.push(`cstack: PR queue is at its limit (${count}/${limit}). Open this one as a draft until another closes.`);
      }
    } catch {
      messages.push('cstack: could not complete the Bash advisory check. Run the relevant repository or PR queue check before proceeding.');
    }
  }
  if (messages.length) warning([...new Set(messages)].join('\n'));
} catch (error) {
  warning(`cstack: could not read Bash hook input (${error.name}).`);
}
