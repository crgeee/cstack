import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { load } from 'js-yaml';

const actionRef = /^actions\/[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*@[a-f0-9]{40}$/i;

function mapping(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function workflowErrors(source) {
  const workflow = load(source);
  if (!mapping(workflow)) return ['workflow must be a mapping'];
  const errors = [];
  if (!mapping(workflow.permissions) || Object.keys(workflow.permissions).length !== 0)
    errors.push('set workflow-level permissions to {}');

  const triggers = typeof workflow.on === 'string' ? [workflow.on] :
    Array.isArray(workflow.on) ? workflow.on : Object.keys(workflow.on ?? {});
  if (triggers.includes('pull_request_target')) errors.push('pull_request_target is forbidden');
  if (/"secrets":|\$\{\{[^}]*\bsecrets\b[^}]*\}\}/i.test(JSON.stringify(workflow)))
    errors.push('use the automatic github.token where a token is needed');
  if (!mapping(workflow.jobs)) return [...errors, 'jobs must be a mapping'];

  function checkAction(entry, location) {
    if (!mapping(entry) || !Object.hasOwn(entry, 'uses')) return;
    if (typeof entry.uses !== 'string' || !actionRef.test(entry.uses))
      errors.push(location + ' must use an action from the GitHub actions organization pinned to a full commit SHA');
    else if (entry.uses.toLowerCase().startsWith('actions/checkout@') && entry.with?.['persist-credentials'] !== false)
      errors.push(location + ' must set persist-credentials: false');
  }

  for (const [name, job] of Object.entries(workflow.jobs)) {
    const location = 'job ' + name;
    if (!mapping(job?.permissions) || Object.values(job.permissions).some((value) => !['read', 'write', 'none'].includes(value)))
      errors.push(location + ' must declare an explicit permissions mapping');
    if (!Number.isInteger(job?.['timeout-minutes']) || job['timeout-minutes'] < 1)
      errors.push(location + ' must set a positive timeout-minutes');
    checkAction(job, location);
    if (Array.isArray(job?.steps))
      job.steps.forEach((step, index) => checkAction(step, location + ' step ' + (index + 1)));
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const workflows = new URL('../.github/workflows/', import.meta.url);
  const paths = readdirSync(workflows).filter((file) => /\.ya?ml$/.test(file))
    .map((file) => '.github/workflows/' + file);
  for (const path of [...paths, 'templates/consumer-ci.yml', 'templates/consumer-upgrade.yml']) {
    try {
      const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
      const errors = workflowErrors(source);
      if (errors.length) throw new Error(errors.join('\n'));
    } catch (error) {
      console.error(path + ':\n' + error.message);
      process.exitCode = 1;
    }
  }
}
