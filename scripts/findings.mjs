#!/usr/bin/env node
// baton's register of review findings across plans (proposal 53, D-74).
//
//   node findings.mjs log <run folder> <part> <findings.jsonl> --plan <run id>
//   node findings.mjs repeated <findings.jsonl> [<findings.jsonl> ...] [--min <n>]
//
// `log` reads every `review-<part>-r<n>.md` and `critic-<part>-r<n>.md` of a part in the
// run folder and appends one JSON line per `### F-` heading to findings.jsonl, in one
// format for reviews and Critic rounds alike, with the round's `at` (its file's time,
// UTC). A line already in the file is not written again, so `log` can run at every event.
// `repeated` counts each category once per plan over every file given and prints the
// categories found in `--min` plans or more (2 by default). A file that does not exist
// counts as empty. Node 18 or later, no dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export class FindingsError extends Error {}

/** A time as baton writes it: UTC, to the second. */
const iso = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const FENCE_RE = /^\s*(```|~~~)/;
const VERDICT_RE = /^\s*(?:Verdict|Veredicto)\s*:\s*\**\s*([A-Za-z]+)/;
const HEADING_RE = /^###\s+(F-[0-9A-Za-z]+)\s*(.*)$/;

/** A path with its links and junctions resolved; a path that does not exist is only made absolute. */
function realPath(p) {
  try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
}
/** Paths compared as the file system does: without case on Windows. */
const samePathKey = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
const samePath = (a, b) => samePathKey(a) === samePathKey(b);

// ---------------------------------------------------------------- reading one round

/**
 * The verdict and the findings of one review or Critic file.
 * A file wrapped whole in a code fence is read inside it; any other fenced block is
 * skipped, so a heading quoted in a code sample is not a finding.
 */
export function parseRound(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  let first = lines.findIndex((l) => l.trim() !== '');
  if (first >= 0 && FENCE_RE.test(lines[first])) {
    // The whole answer in one fence: drop its opening and closing lines.
    let last = lines.length - 1;
    while (last > first && lines[last].trim() === '') last -= 1;
    if (last > first && FENCE_RE.test(lines[last])) lines.splice(last, 1);
    lines.splice(first, 1);
    first = lines.findIndex((l) => l.trim() !== '');
  }
  const verdictMatch = first >= 0 ? VERDICT_RE.exec(lines[first]) : null;
  const verdict = verdictMatch ? verdictMatch[1].toUpperCase() : null;
  const findings = [];
  let fenced = false;
  for (const line of lines) {
    if (FENCE_RE.test(line)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const m = HEADING_RE.exec(line.trimEnd());
    if (m) findings.push(parseHeading(m[1], m[2]));
  }
  return { verdict, findings };
}

/**
 * `### F-01 · P2 · category · path/to/file.ext:42 · title`. The separator is `·`
 * (`|` and ` - ` are read too); a title may hold the separator itself.
 */
export function parseHeading(id, rest) {
  const body = rest.replace(/^\s*[·|:-]\s*/, '');
  // The first separator the heading uses at all is its separator.
  const sep = [/\s+·\s+/, /\s+\|\s+/, /\s+-\s+/].find((s) => s.test(body));
  const fields = (sep ? body.split(sep) : [body]).map((f) => f.trim());
  const finding = { id, priority: null, category: null, file: null, title: null };
  if (fields.length && /^P\d$/i.test(fields[0])) finding.priority = fields.shift().toUpperCase();
  if (fields.length >= 3) {
    finding.category = fields.shift().toLowerCase();
    finding.file = fields.shift().replace(/^`|`$/g, '');
    finding.title = fields.join(' · ');
  } else if (fields.length === 2) {
    finding.category = fields.shift().toLowerCase();
    finding.title = fields.join(' · ');
  } else {
    finding.title = fields.join(' · ') || null;
  }
  return finding;
}

/** The part's round files in a run folder: reviews, then Critic rounds, each in round order. */
export function roundFiles(runFolder, part) {
  if (!fs.existsSync(runFolder)) throw new FindingsError(`${runFolder} does not exist`);
  const re = new RegExp(`^(review|critic)-${escapeRe(part)}-r(\\d+)\\.md$`);
  return fs.readdirSync(runFolder)
    .map((name) => ({ name, m: re.exec(name) }))
    .filter((x) => x.m)
    .map((x) => ({ kind: x.m[1], round: Number(x.m[2]), file: path.join(runFolder, x.name) }))
    .sort((a, b) => (a.kind === b.kind ? a.round - b.round : a.kind === 'review' ? -1 : 1));
}

/** One line per finding of the part, in the register's single format. */
export function partLines(runFolder, part, plan) {
  const out = [];
  for (const r of roundFiles(runFolder, part)) {
    const { verdict, findings } = parseRound(fs.readFileSync(r.file, 'utf8'));
    const at = iso(fs.statSync(r.file).mtime);
    for (const f of findings) {
      out.push({
        plan, part, kind: r.kind, round: r.round, verdict, id: f.id,
        priority: f.priority, category: f.category, file: f.file, title: f.title, at,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- the register

/** The lines of a findings.jsonl; a file that does not exist is empty. A line that is not JSON is an error. */
export function readRegister(file) {
  if (!fs.existsSync(file)) return [];
  const lines = [];
  fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/).forEach((line, n) => {
    if (line.trim() === '') return;
    try {
      lines.push(JSON.parse(line));
    } catch {
      throw new FindingsError(`${file}:${n + 1} is not a JSON line`);
    }
  });
  return lines;
}

// A line written by 0.3 has no `kind`: it was a review's.
const keyOf = (l) => [l.plan, l.part, l.kind || 'review', l.round, l.file, l.title].map((v) => String(v ?? '')).join('\u0000');

/** Append the part's findings that the register does not hold yet. Written whole, through a temporary file. */
export function logPart(runFolder, part, registerFile, plan) {
  if (!plan) throw new FindingsError('log needs --plan <run id>');
  const existing = readRegister(registerFile);
  const seen = new Set(existing.map(keyOf));
  const lines = partLines(runFolder, part, plan);
  const added = [];
  for (const l of lines) {
    const k = keyOf(l);
    if (seen.has(k)) continue;
    seen.add(k);
    added.push(l);
  }
  if (added.length) {
    const before = fs.existsSync(registerFile) ? fs.readFileSync(registerFile, 'utf8') : '';
    const text = `${before}${before && !before.endsWith('\n') ? '\n' : ''}${added.map((l) => JSON.stringify(l)).join('\n')}\n`;
    fs.mkdirSync(path.dirname(registerFile), { recursive: true });
    const tmp = `${registerFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, registerFile);
  }
  return { file: registerFile, part, rounds: roundFiles(runFolder, part).length, found: lines.length, added: added.length };
}

/**
 * The registers given, each once: two paths that resolve to the same file (the same path
 * twice, another spelling, a link) are read once. A file that does not exist is kept by its
 * resolved path, and counts as empty.
 */
export function distinctFiles(files) {
  const seen = new Set();
  const out = [];
  for (const file of files) {
    const key = samePathKey(realPath(file));
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(file);
  }
  return out;
}

/**
 * Categories that appear in `min` plans or more, over every register given; each plan counts
 * once per category. A register given twice (deliver.md passes the run's own and the repo's,
 * which are one file when the profile's runsDir is `.claude/runs`) is read once.
 */
export function repeated(files, { min = 2 } = {}) {
  const byCategory = new Map();
  for (const file of distinctFiles(files)) {
    for (const l of readRegister(file)) {
      const category = typeof l.category === 'string' ? l.category.trim().toLowerCase() : '';
      if (!category || !l.plan) continue;
      if (!byCategory.has(category)) byCategory.set(category, { plans: new Set(), findings: 0 });
      const c = byCategory.get(category);
      c.plans.add(String(l.plan));
      c.findings += 1;
    }
  }
  return [...byCategory.entries()]
    .filter(([, c]) => c.plans.size >= min)
    .map(([category, c]) => ({ category, plans: c.plans.size, findings: c.findings, planIds: [...c.plans].sort() }))
    .sort((a, b) => b.plans - a.plans || b.findings - a.findings || a.category.localeCompare(b.category));
}

// ---------------------------------------------------------------- the command line

const USAGE = `usage:
  node findings.mjs log <run folder> <part> <findings.jsonl> --plan <run id>
  node findings.mjs repeated <findings.jsonl> [<findings.jsonl> ...] [--min <n>]`;

export function main(argv) {
  const [cmd, ...rest] = argv;
  try {
    const opts = {};
    const args = [];
    for (let n = 0; n < rest.length; n += 1) {
      if (rest[n] === '--plan' || rest[n] === '--min') {
        if (rest[n + 1] === undefined) throw new FindingsError(`${rest[n]} needs a value\n${USAGE}`);
        opts[rest[n].slice(2)] = rest[n + 1];
        n += 1;
      } else if (rest[n].startsWith('--')) {
        throw new FindingsError(`unknown option ${rest[n]}\n${USAGE}`);
      } else {
        args.push(rest[n]);
      }
    }
    if (cmd === 'log' && args.length === 3) {
      process.stdout.write(`${JSON.stringify(logPart(args[0], args[1], args[2], opts.plan))}\n`);
      return 0;
    }
    if (cmd === 'repeated' && args.length >= 1) {
      const min = opts.min === undefined ? 2 : Number.parseInt(opts.min, 10);
      if (!(min >= 1)) throw new FindingsError('--min needs a number, 1 or more');
      process.stdout.write(`${JSON.stringify(repeated(args, { min }))}\n`);
      return 0;
    }
    process.stderr.write(`${USAGE}\n`);
    return 2;
  } catch (e) {
    process.stderr.write(e instanceof FindingsError ? `${e.message}\n` : `${e.stack || e}\n`);
    return 1;
  }
}

// Run as a command, also when reached through a symbolic link or a junction: both sides are real paths.
if (process.argv[1] && samePath(realPath(process.argv[1]), realPath(fileURLToPath(import.meta.url)))) {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 18) {
    process.stderr.write(`baton's scripts need Node 18 or later; this is ${process.versions.node}\n`);
    process.exit(1);
  }
  process.exitCode = main(process.argv.slice(2));
}
