// memory.mjs: the sessions that fit in what each system says may still be reserved (1b, D-114).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fitsIn, memory } from '../memory.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'memory.mjs');
const GB = 1024 * 1024;
const windows = (free, virtual) => ({ win32: () => `${JSON.stringify({ FreePhysicalMemory: Math.round(free * GB), FreeVirtualMemory: Math.round(virtual * GB) })}\r\n` });
const meminfo = (available, swap) => ({ linux: () => `MemTotal:       32000000 kB\nMemFree:          300000 kB\nMemAvailable:   ${Math.round(available * GB)} kB\nSwapTotal:       8000000 kB\nSwapFree:       ${Math.round(swap * GB)} kB\n` });

test('Windows: what may still be reserved decides, and the free RAM is only shown', () => {
  assert.deepEqual(memory({ platform: 'win32', read: windows(0.5, 10.5) }), { system: 'win32', freeGb: 0.5, reservableGb: 10.5, fits: 10 });
  assert.equal(memory({ platform: 'win32', read: windows(12, 5.9) }).fits, 4);
  // Less than the part at work needs: none, never below 0.
  for (const virtual of [2.9, 3, 3.6, 0]) assert.equal(memory({ platform: 'win32', read: windows(8, virtual) }).fits, 0, `${virtual} GB`);
  assert.equal(memory({ platform: 'win32', read: windows(8, 3.8) }).fits, 1);
});

test('Linux: MemAvailable and the free swap', () => {
  assert.deepEqual(memory({ platform: 'linux', read: meminfo(4, 2) }), { system: 'linux', freeGb: 4, reservableGb: 6, fits: 4 });
  assert.equal(memory({ platform: 'linux', read: meminfo(1, 1) }).fits, 0);
  // A machine with no swap line.
  assert.equal(memory({ platform: 'linux', read: { linux: () => `MemAvailable: ${8 * GB} kB\n` } }).fits, 7);
});

test('macOS, another system, and a reading that fails limit nothing', () => {
  for (const platform of ['darwin', 'freebsd']) assert.deepEqual(memory({ platform, read: { free: () => 2 * GB * 1024 } }), { system: platform, freeGb: 2, reservableGb: null, fits: null });
  const fails = [
    ['win32', { win32: () => { throw new Error('spawnSync powershell.exe ETIMEDOUT'); } }, /ETIMEDOUT/],
    ['win32', { win32: () => '' }, /JSON/],
    ['win32', { win32: () => '{}' }, /no figure/],
    ['linux', { linux: () => 'MemTotal: 1 kB\n' }, /no figure/],
  ];
  for (const [platform, read, why] of fails) {
    const out = memory({ platform, read });
    assert.equal(out.fits, null, String(why));
    assert.match(out.error, why);
  }
  for (const v of [null, undefined, NaN, -1]) assert.equal(fitsIn(v), null);
});

test('the command prints one JSON line, whatever this machine is', () => {
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim().split('\n').length, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.system, process.platform);
  assert.ok(out.fits === null || (Number.isInteger(out.fits) && out.fits >= 0), r.stdout);
});
