import { spawnSync } from 'node:child_process';

const checks = [
  ['Repository tools behave as expected', 'test:unit'],
  ['Plugin files are valid', 'validate:plugin'],
  ['Every skill names its incident and check', 'check:skills'],
  ['Workflows follow the repository security policy', 'lint:workflows'],
  ['Markdown follows the formatting rules', 'lint:markdown'],
  ['Documentation links and headings exist', 'check:links'],
];

const inGitHubActions = process.env.GITHUB_ACTIONS === 'true';
for (const [name, script] of checks) {
  console.log(inGitHubActions ? `::group::${name}` : `\n${name}`);
  const result = spawnSync(process.execPath, ['--run', script], { stdio: 'inherit' });
  if (inGitHubActions) console.log('::endgroup::');
  if (result.status !== 0) {
    if (result.error) console.error(result.error.message);
    console.error(`${inGitHubActions ? '::error::' : ''}${name} failed. Rerun with npm run ${script}.`);
    process.exitCode = 1;
  }
}
