import { execFileSync } from 'node:child_process';
import { readFileSync, statfsSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { showError } from './config.mjs';

const gib = 1024 ** 3;

export function availableMemory(platform, reading) {
  if (platform === 'linux') {
    const total = Number(reading.match(/^MemTotal:\s+(\d+)\s+kB$/m)?.[1]);
    const available = Number(reading.match(/^MemAvailable:\s+(\d+)\s+kB$/m)?.[1]);
    if (total > 0 && available >= 0 && available <= total) return 100 * available / total;
  }
  if (platform === 'darwin') {
    const percent = Number(reading.match(/^System-wide memory free percentage:\s*(\d+)%$/m)?.[1]);
    if (percent >= 0 && percent <= 100) return percent;
  }
  throw new Error(`Cannot read available memory on ${platform}`);
}

function memoryPercent() {
  const reading = process.platform === 'linux' ? readFileSync('/proc/meminfo', 'utf8')
    : process.platform === 'darwin' ? execFileSync('/usr/bin/memory_pressure', ['-Q'], {
      encoding: 'utf8', timeout: 5000, env: { ...process.env, LC_ALL: 'C' },
    }) : '';
  return availableMemory(process.platform, reading);
}

function diskGiB(path) {
  const { bavail, bsize } = statfsSync(path);
  return bavail * bsize / gib;
}

export async function waitForQuiet({
  path = process.cwd(),
  maxLoad = cpus().length,
  minMemory = 20,
  minDisk = 10,
  timeout = 1800,
  interval = 15,
  read = () => ({ load: loadavg()[0], memory: memoryPercent(), disk: diskGiB(path) }),
  pause = (seconds) => sleep(seconds * 1000),
  log = console.log,
} = {}) {
  for (let remaining = timeout; ; ) {
    const { load, memory, disk } = read();
    const status = `load ${load.toFixed(2)} (max ${maxLoad}), available memory ${memory.toFixed(1)}% (min ${minMemory}%), free disk ${disk.toFixed(1)} GiB (min ${minDisk})`;
    if (disk < minDisk) {
      log(`Disk floor failed: ${status}`);
      return false;
    }
    if (load <= maxLoad && memory >= minMemory) {
      log(`Quiet: ${status}`);
      return true;
    }
    if (remaining === 0) {
      log(`Timed out: ${status}`);
      return false;
    }
    const delay = Math.min(interval, remaining);
    log(`Waiting ${delay}s: ${status}`);
    await pause(delay);
    remaining -= delay;
  }
}

function numeric(raw, label, min, max = Infinity) {
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!raw.trim() || !Number.isFinite(value) || value < min || value > max)
    throw new Error(`Invalid --${label}`);
  return value;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: {
      path: { type: 'string' }, 'max-load': { type: 'string' }, 'min-memory': { type: 'string' },
      'min-disk-gib': { type: 'string' }, timeout: { type: 'string' }, interval: { type: 'string' },
    } });
    const quiet = await waitForQuiet({
      path: values.path,
      maxLoad: numeric(values['max-load'], 'max-load', 0),
      minMemory: numeric(values['min-memory'], 'min-memory', 0, 100),
      minDisk: numeric(values['min-disk-gib'], 'min-disk-gib', 0),
      timeout: numeric(values.timeout, 'timeout', 0, 86_400),
      interval: numeric(values.interval, 'interval', 0.01, 3600),
    });
    process.exitCode = quiet ? 0 : 1;
  } catch (error) {
    showError(error);
  }
}
