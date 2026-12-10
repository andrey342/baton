#!/usr/bin/env node
// The rows of a run's decisions.md, written by a script instead of with Edit (L6, D-86).
//
//   node decisions.mjs add <decisions.md> [--at <time>] <row.json | - | '{…}'>
//
// A row is { "part", "stop", "decision", "why" }, or a list of rows written together; with
// --at, each also names its "source". The file is a table, `| When | Part | Stop | Decision | Why |`,
// created with its header when it does not exist. Node 18 or later, no dependencies.
//
// The time of a row is this machine's clock, in UTC, read by the script: a row never carries
// a time of its own, and a clock earlier than the table's latest row is refused, since the rows
// are in the order things happened. The one exception is --at: a time read from a source (the
// creation time get_session gives, a file's time), never this chat's own. It is refused when it
// is in the future; an earlier one than the latest row is placed in its order, and the row names
// its source next to its time. Nothing is written when any row is refused.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export class RowsError extends Error {}

export const HEADER = '| When | Part | Stop | Decision | Why |\n|---|---|---|---|---|\n';
const TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/;
// A row's time as baton writes it, or by hand in an earlier run (to the minute).
const CELL_TIME_RE = /^\s*(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)Z?\b/;
const CELL_MAX = 600;

/** The current time, UTC, to the second. */
export function nowIso(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** The time a table line starts with, in milliseconds, or null for a line that holds none. */
export function rowTime(line) {
  if (!/^\s*\|/.test(line)) return null;
  const first = line.replace(/^\s*\|/, '').split('|')[0];
  const m = CELL_TIME_RE.exec(first);
  if (!m) return null;
  const t = Date.parse(`${m[1]}T${m[2].length === 5 ? `${m[2]}:00` : m[2]}Z`);
  return Number.isNaN(t) ? null : t;
}

/** A cell's text: one line, no `|` that would split it, at most CELL_MAX characters. */
function cell(value, what) {
  if (typeof value !== 'string' || !value.trim()) throw new RowsError(`a row needs "${what}": a short text`);
  const text = value.replace(/\r?\n+/g, ' ').replace(/\|/g, '\\|').trim();
  if (text.length > CELL_MAX) throw new RowsError(`"${what}" is longer than ${CELL_MAX} characters: one sentence is enough`);
  return text;
}

/** The table line of one row at a time (and, with --at, the source it was read from). */
export function formatRow(row, at, source = null) {
  if (row === null || typeof row !== 'object' || Array.isArray(row)) throw new RowsError('a row is { part, stop, decision, why }');
  for (const k of Object.keys(row)) {
    if (!['part', 'stop', 'decision', 'why', 'source'].includes(k)) throw new RowsError(`a row has no field "${k}": only part, stop, decision, why and source (with --at)`);
  }
  const part = row.part === undefined || row.part === null || row.part === '' ? '—' : cell(String(row.part), 'part');
  const when = source === null ? at : `${at} (at: ${cell(source, 'source')})`;
  return `| ${when} | ${part} | ${cell(row.stop, 'stop')} | ${cell(row.decision, 'decision')} | ${cell(row.why, 'why')} |`;
}

/**
 * The file's text with the rows added. Without `at`, each row takes `now` and goes after the last
 * line of the table, refused when `now` is earlier than the latest row's time. With `at` (a time
 * read from a source), refused in the future; placed before the first row whose time is later.
 */
export function addRows(text, rows, { now, at = null } = {}) {
  const list = Array.isArray(rows) ? rows : [rows];
  if (list.length === 0) throw new RowsError('the list of rows is empty');
  const nowMs = Date.parse(now);
  const body = text === null || text === '' ? HEADER : text.replace(/^﻿/, '');
  const lines = body.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const times = lines.map(rowTime);
  const latest = times.reduce((m, t) => (t !== null && (m === null || t > m) ? t : m), null);
  let lastTable = -1;
  lines.forEach((l, n) => { if (/^\s*\|/.test(l)) lastTable = n; });
  if (lastTable < 0) throw new RowsError('the file holds no table: decisions.md starts with its header, | When | Part | Stop | Decision | Why |');
  let out;
  if (at === null) {
    if (latest !== null && nowMs < latest) {
      throw new RowsError(`this machine's clock (${now}) is earlier than the table's latest row (${nowIso(new Date(latest))}): nothing written; check the clock, or give the time read from its source with --at`);
    }
    const added = list.map((r) => {
      if (r && typeof r === 'object' && r.source !== undefined) throw new RowsError('"source" goes with --at alone: a row without --at takes the clock');
      return formatRow(r, now);
    });
    out = [...lines.slice(0, lastTable + 1), ...added, ...lines.slice(lastTable + 1)];
  } else {
    if (typeof at !== 'string' || !TIME_RE.test(at) || Number.isNaN(Date.parse(at))) throw new RowsError(`--at takes a UTC time as its source gives it (2026-12-03T14:00:00Z); got "${at}"`);
    const atMs = Date.parse(at);
    if (atMs > nowMs) throw new RowsError(`--at ${at} is in the future (now ${now}): a time read from a source is never later than the clock`);
    const added = list.map((r) => {
      if (!r || typeof r !== 'object' || typeof r.source !== 'string' || !r.source.trim()) throw new RowsError('a row written with --at names its "source": where its time was read (get_session\'s creation time, a file\'s time)');
      return formatRow(r, at, r.source);
    });
    let pos = lines.findIndex((l, n) => times[n] !== null && times[n] > atMs);
    if (pos < 0) pos = lastTable + 1;
    out = [...lines.slice(0, pos), ...added, ...lines.slice(pos)];
  }
  return `${out.join('\n')}\n`;
}

/** Add rows to a decisions.md file: read, checked, written once through a temporary file. */
export function addFile(file, rows, { now = new Date(), at = null } = {}) {
  const stamp = nowIso(now);
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const next = addRows(text, rows, { now: stamp, at });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, next, 'utf8');
  fs.renameSync(tmp, file);
  return { ok: true, file, rows: Array.isArray(rows) ? rows.length : 1, at: at ?? stamp };
}

function readRows(arg) {
  let text;
  if (arg === '-') text = fs.readFileSync(0, 'utf8');
  else if (/^\s*[[{]/.test(arg)) text = arg;
  else text = fs.readFileSync(arg, 'utf8');
  try {
    return JSON.parse(text.replace(/^﻿/, ''));
  } catch (e) {
    throw new RowsError(`the row is not valid JSON: ${e.message}`);
  }
}

const USAGE = `usage:
  node decisions.mjs add <decisions.md> [--at <time>] <row.json | - | '{...}'>
  a row: { "part": "B", "stop": "question", "decision": "answered from the plan", "why": "one sentence" }
  with --at, each row also names its "source"`;

export function main(argv) {
  const [cmd, ...rest] = argv;
  try {
    const args = [];
    let at = null;
    for (let n = 0; n < rest.length; n += 1) {
      if (rest[n] === '--at') {
        if (rest[n + 1] === undefined) throw new RowsError(`--at needs a time\n${USAGE}`);
        at = rest[n + 1];
        n += 1;
      } else if (rest[n].startsWith('--')) {
        throw new RowsError(`unknown option ${rest[n]}\n${USAGE}`);
      } else {
        args.push(rest[n]);
      }
    }
    if (cmd === 'add' && args.length === 2) {
      process.stdout.write(`${JSON.stringify(addFile(args[0], readRows(args[1]), { at }))}\n`);
      return 0;
    }
    process.stderr.write(`${USAGE}\n`);
    return 2;
  } catch (e) {
    process.stderr.write(e instanceof RowsError ? `${e.message}; nothing was written\n` : `${e.stack || e}\n`);
    return 1;
  }
}

// Run as a command, also when reached through a symbolic link or a junction: both sides are real paths.
function realPath(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}
const samePath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
if (process.argv[1] && samePath(realPath(process.argv[1]), realPath(fileURLToPath(import.meta.url)))) {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 18) {
    process.stderr.write(`baton's scripts need Node 18 or later; this is ${process.versions.node}\n`);
    process.exit(1);
  }
  process.exitCode = main(process.argv.slice(2));
}
