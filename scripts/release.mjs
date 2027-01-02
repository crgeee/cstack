import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { consumerConfig, showError } from './config.mjs';

export const releasePattern = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function assertRelease(tag) {
  if (typeof tag !== 'string' || !releasePattern.test(tag)) throw new Error('Choose a stable cstack tag such as v0.3.0');
  return tag;
}

export function newer(candidate, installed) {
  const left = releasePattern.exec(candidate).slice(1).map(BigInt);
  const right = releasePattern.exec(installed).slice(1).map(BigInt);
  const difference = left.findIndex((value, index) => value !== right[index]);
  return difference !== -1 && left[difference] > right[difference];
}

// The newest stable tag, or the given one when nothing newer exists.
export function latestRelease(tag) {
  const pages = execFileSync('gh', ['api', '--paginate', '--slurp', 'repos/crgeee/cstack/tags?per_page=100'],
    { encoding: 'utf8', timeout: 20_000 });
  const tags = JSON.parse(pages).flat().map(({ name }) => name).filter((name) => releasePattern.test(name));
  return tags.reduce((max, candidate) => newer(candidate, max) ? candidate : max, tag);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: { tag: { type: 'string' } } });
    const tag = assertRelease(values.tag ?? consumerConfig(process.cwd()).release);
    const latest = latestRelease(tag);
    if (latest !== tag) console.warn(`cstack ${latest} is available. This repository pins ${tag}.`);
    else console.log(`No stable cstack tag newer than ${tag}.`);
  } catch (error) {
    showError(error);
  }
}
