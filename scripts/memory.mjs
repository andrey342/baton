#!/usr/bin/env node
// How many more sessions this machine's memory takes (1b, D-114).
//
//   node memory.mjs
//
// Prints one JSON line and exits 0:
//   { "system", "freeGb", "reservableGb", "fits" }   and "error" when the system could not be read
//
// `reservableGb` is what programs may still ask for before the system refuses them: on Windows, the commit it has left
// (`FreeVirtualMemory`, the page file included); on Linux, `MemAvailable` and the free swap. `fits` is that, less 3 GB
// for the part at work, at 0.7 GB a session, which is what one took when measured (2026-12-27). It is null on macOS, which
// gives no such figure, and when the reading failed: null limits nothing, and the app's own refusal does.
//
// `freeGb`, the free RAM, is shown and holds nothing back: with half a GB free, the machine measured had 10.5 to reserve,
// and the app closes idle sessions by itself when RAM runs short.
//
// It is called before each session is opened ahead ("The sessions opened ahead" in skills/event/start.md), and never in
// the background. Node 18 or later, no dependencies.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const WORK_GB = 3;
export const SESSION_GB = 0.7;
const KB_PER_GB = 1024 * 1024;

const kb = (v) => (Number.isFinite(v) && v >= 0 ? v : null);
const gb = (v) => (v === null ? null : Math.round((v / KB_PER_GB) * 10) / 10);

/** The sessions that fit in what may still be reserved, in KB: null when nobody knows. */
export function fitsIn(reservableKb) {
  if (kb(reservableKb) === null) return null;
  return Math.max(0, Math.floor((reservableKb / KB_PER_GB - WORK_GB) / SESSION_GB));
}

/** Windows' figures, in KB, from the JSON of `Win32_OperatingSystem`. */
export function fromWindows(text) {
  const o = JSON.parse(text);
  return { free: kb(Number(o.FreePhysicalMemory ?? NaN)), reservable: kb(Number(o.FreeVirtualMemory ?? NaN)) };
}

/** Linux's, in KB, from `/proc/meminfo`. */
export function fromLinux(text) {
  const of = (key) => kb(Number(new RegExp(`^${key}:\\s*(\\d+) kB`, 'm').exec(text)?.[1] ?? NaN));
  const [free, swap] = [of('MemAvailable'), of('SwapFree')];
  return { free, reservable: free === null ? null : free + (swap ?? 0) };
}

const QUERY = 'Get-CimInstance Win32_OperatingSystem | Select-Object FreePhysicalMemory,FreeVirtualMemory | ConvertTo-Json -Compress';
function askWindows() {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', QUERY], { encoding: 'utf8', timeout: 30_000, windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`powershell exit ${r.status}: ${String(r.stderr).trim().slice(0, 200)}`);
  return r.stdout;
}

/** What `memory.mjs` prints. `read` gives each system's own text, so that a test makes it up. */
export function memory({ platform = process.platform, read = {} } = {}) {
  const from = { win32: () => fromWindows((read.win32 ?? askWindows)()), linux: () => fromLinux((read.linux ?? (() => fs.readFileSync('/proc/meminfo', 'utf8')))()) }[platform];
  let got = { free: null, reservable: null };
  let error = null;
  try {
    if (from) got = from();
    if (from && got.reservable === null) error = 'the system gave no figure of the memory that may still be reserved';
  } catch (e) {
    error = e.message;
  }
  const free = got.free ?? kb((read.free ?? os.freemem)() / 1024);
  return { system: platform, freeGb: gb(free), reservableGb: gb(got.reservable), fits: fitsIn(got.reservable), ...(error ? { error } : {}) };
}

function realPath(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}
const samePath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
if (process.argv[1] && samePath(realPath(process.argv[1]), realPath(fileURLToPath(import.meta.url)))) {
  process.stdout.write(`${JSON.stringify(memory())}\n`);
}
