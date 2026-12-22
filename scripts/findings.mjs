#!/usr/bin/env node
// baton's register of review findings across plans (proposal 53, D-74).
//
//   node findings.mjs log <run folder> <part> <findings.jsonl> --plan <run id>
//        --state <runDir>/state.json [--final <repo>[,<repo>…]] [--question <result file>]
//   node findings.mjs repeated <findings.jsonl> [<findings.jsonl> ...] [--min <n>]
//
// `log` reads every `review-<part>-r<n>.md`, `critic-<part>-r<n>.md` and
// `audit-<part>-r<n>-b<k>.md` (an audit's batch answers, D-86) of a part in the run folder and
// appends one JSON line per `### F-` heading to findings.jsonl, in one format for every kind,
// with the round's `at` (its file's time, UTC), its `model` (the round's `Model:` line, else the
// approved row's) and its `effort` (the approved row's in the state, since no round file says it;
// the row's reserve when the round ran on it). Both are null when neither gives them, and a register
// from before 0.7 has lines without them (D-108). A line is `{ plan, part, kind: "review" | "critic" | "audit",
// round, verdict, id, priority, category, file, title, at, model, effort }`, an audit's with its `batch` and
// its `source`, the file. With `--final`, also the final review's rounds
// of those repos (D-78, D-86): `final-<repo>-<part>-r<n>-b<k>.md`, and the first delivery's
// `final-<repo>-r<n>-b<k>.md`, which carry no part and are logged under the part given, the
// run's last part when deliver.md step 0 runs it. With `--question`, the question of that
// result file (`status: question`), escalated to the person, as a line of category `question`.
// A line already in the file is not written again, so `log` can run at every event; a final,
// audit or question line is known by its file, so a part-less final round is logged once.
// A heading with no more than a title, over «None», is no finding (0.7.0).
// The register is the one of the run's state, the `findings.jsonl` of the folder that holds the
// run's folder: with another path, or without a `--state` that exists, `log` writes nothing, says
// the good path and exits 2 (D-105), so the caller repeats the call with it.
// A register with a line that is not JSON stops `log` with exit 1 before anything is written.
// `repeated` counts each category once per plan over every file given and prints the
// categories found in `--min` plans or more (2 by default). A file that does not exist
// counts as empty. Node 18 or later, no dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export class FindingsError extends Error {}
/** A call to repeat with other arguments, not a broken register: exit 2. */
export class CallError extends FindingsError {}

/** A time as baton writes it: UTC, to the second. */
const iso = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const FENCE_RE = /^\s*(```|~~~)/;
const VERDICT_RE = /^\s*(?:Verdict|Veredicto)\s*:\s*\**\s*([A-Za-z]+)/;
const MODEL_RE = /^\s*(?:Model|Modelo)\s*:\s*[`*]*\s*([\w.[\]-]+)/;
// What a section says when it holds no finding: «None», «None. No finding of P1, P2 or P3.», and not «None of the callers…».
const NONE_RE = /^[\s*_(>-]*(?:none|nothing|no findings?|n\/a|ningun[oa]?|ningún|nada|(?:sin|ningún) hallazgos?)[\s*_)]*(?:[.:;,—]|$)/i;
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
 * The verdict, the model (null without its line) and the findings of one review or Critic file.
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
  // The `Model:` line is the second one: a line of the same shape further down is the review's text.
  const second = first >= 0 ? lines.slice(first + 1).find((l) => l.trim() !== '') : undefined;
  const modelMatch = second ? MODEL_RE.exec(second) : null;
  const findings = [];
  let fenced = false;
  for (const [i, line] of lines.entries()) {
    if (FENCE_RE.test(line)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const m = HEADING_RE.exec(line.trimEnd());
    if (!m) continue;
    const finding = parseHeading(m[1], m[2]);
    // `### F-01 notes` over «None»: a heading for what there is not. One with its priority or its category stays a finding.
    const bare = finding.priority === null && finding.category === null;
    if (bare && (NONE_RE.test(finding.title ?? '') || NONE_RE.test(lines.slice(i + 1).find((l) => l.trim() !== '') ?? ''))) continue;
    findings.push(finding);
  }
  return { verdict, model: modelMatch ? modelMatch[1] : null, findings };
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

const KIND_ORDER = ['review', 'critic', 'audit', 'final'];

/**
 * The part's round files in a run folder: reviews, Critic rounds, audit batches, and with `final`
 * (a list of repos) the final review's batches of those repos, each kind in round and batch order.
 */
export function roundFiles(runFolder, part, { final = [] } = {}) {
  if (!fs.existsSync(runFolder)) throw new FindingsError(`${runFolder} does not exist`);
  const p = escapeRe(part);
  const patterns = [
    { kind: null, re: new RegExp(`^(review|critic)-${p}-r(\\d+)\\.md$`), at: (m) => ({ kind: m[1], round: Number(m[2]), batch: null, repo: null }) },
    { kind: 'audit', re: new RegExp(`^audit-${p}-r(\\d+)-b(\\d+)\\.md$`), at: (m) => ({ kind: 'audit', round: Number(m[1]), batch: Number(m[2]), repo: null }) },
  ];
  for (const repo of final) {
    const r = escapeRe(repo);
    // A reopening's final review carries its part after the repo; the first delivery's carries none.
    patterns.push({ kind: 'final', re: new RegExp(`^final-${r}-${p}-r(\\d+)-b(\\d+)\\.md$`), at: (m) => ({ kind: 'final', round: Number(m[1]), batch: Number(m[2]), repo }) });
    patterns.push({ kind: 'final', re: new RegExp(`^final-${r}-r(\\d+)-b(\\d+)\\.md$`), at: (m) => ({ kind: 'final', round: Number(m[1]), batch: Number(m[2]), repo }) });
  }
  const out = [];
  for (const name of fs.readdirSync(runFolder)) {
    for (const pat of patterns) {
      const m = pat.re.exec(name);
      if (m) { out.push({ ...pat.at(m), name, file: path.join(runFolder, name) }); break; }
    }
  }
  return out.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
    || String(a.repo ?? '').localeCompare(String(b.repo ?? '')) || a.round - b.round || (a.batch ?? 0) - (b.batch ?? 0));
}

const isRow = (row) => row !== null && typeof row === 'object' && typeof row.model === 'string';
const family = (model) => (/haiku|sonnet|opus|fable|mythos/.exec(String(model).toLowerCase()) || [String(model)])[0];

/**
 * The approved row a round ran on (D-108): the part's reviewer (an audit's too) or Critic, or the
 * final review's, whose first round may have its own. Its `reserve` when the round's model is the
 * reserve's and not the row's. Null when the state does not say.
 */
function rowOf(state, part, { kind, round }, model) {
  const s = state !== null && typeof state === 'object' ? state : {};
  const p = (Array.isArray(s.parts) ? s.parts : []).find((x) => x && x.id === part) || {};
  const last = s.finalReview || {};
  const row = kind === 'final' ? (round === 1 && last.firstRound) || last : kind === 'critic' ? p.critic : p.reviewer;
  if (!isRow(row)) return null;
  const onReserve = model && isRow(row.reserve) && family(model) === family(row.reserve.model) && family(model) !== family(row.model);
  return onReserve ? row.reserve : row;
}

/** One line per finding of the part, in the register's single format. */
export function partLines(runFolder, part, plan, { final = [], state = null } = {}) {
  const out = [];
  for (const r of roundFiles(runFolder, part, { final })) {
    const { verdict, model, findings } = parseRound(fs.readFileSync(r.file, 'utf8'));
    const at = iso(fs.statSync(r.file).mtime);
    const row = rowOf(state, part, r, model);
    for (const f of findings) {
      const line = {
        plan, part, kind: r.kind, round: r.round, verdict, id: f.id,
        priority: f.priority, category: f.category, file: f.file, title: f.title, at,
        model: model ?? row?.model ?? null, effort: row?.effort ?? null,
      };
      // An audit's or a final review's batch says which file it came from (D-86).
      if (r.kind === 'audit' || r.kind === 'final') Object.assign(line, { batch: r.batch, repo: r.repo, source: r.name });
      out.push(line);
    }
  }
  return out;
}

/**
 * The question of a result file (`status: question`), escalated to the person, as one register
 * line of category `question` (D-86): its text as the title, the file's time as `at`.
 */
export function questionLine(runFolder, part, plan, resultName) {
  const file = path.join(runFolder, resultName);
  if (!fs.existsSync(file)) throw new FindingsError(`${file} does not exist`);
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const field = (k) => {
    const m = new RegExp(`^\\s*${k}\\s*:\\s*(.+?)\\s*$`, 'm').exec(text);
    return m ? m[1] : null;
  };
  if ((field('status') || '').toLowerCase() !== 'question') throw new FindingsError(`${resultName} is not a question: its block has no "status: question"`);
  const question = field('question');
  if (!question) throw new FindingsError(`${resultName} has no "question:" line`);
  return {
    plan, part, kind: 'question', round: null, verdict: null, id: 'Q',
    priority: null, category: 'question', file: null, title: question.slice(0, 300),
    needs: field('needs'), at: iso(fs.statSync(file).mtime), source: resultName,
  };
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

/** A file's path with its folder's links resolved: the file itself may not exist yet. */
const inRealFolder = (file) => path.join(realPath(path.dirname(path.resolve(file))), path.basename(file));

/** The register of a run, from its state file: `<runsDir>/<run>/state.json` gives `<runsDir>/findings.jsonl`. */
export function registerOf(stateFile) {
  return path.join(path.dirname(path.dirname(path.resolve(stateFile))), 'findings.jsonl');
}

/** The run's state, for the rows its rounds ran on; one that does not parse gives none, and `log` goes on. */
function readState(stateFile) {
  try { return JSON.parse(fs.readFileSync(stateFile, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}

/** Stops a `log` whose register is not the one of the run's state (r1-kit-ia logged 66 findings in another, D-105). */
function checkRegister(registerFile, stateFile) {
  if (!stateFile) throw new CallError('log needs --state <runDir>/state.json, the state file of the run: nothing was written ("Logging findings" in /baton:event)');
  if (path.basename(stateFile) !== 'state.json' || !fs.existsSync(stateFile)) throw new CallError(`--state ${stateFile} is not a run's state.json: nothing was written; give <runDir>/state.json ("Logging findings" in /baton:event)`);
  const good = registerOf(stateFile);
  if (!samePath(inRealFolder(registerFile), inRealFolder(good))) throw new CallError(`${registerFile} is not the findings register of this run: nothing was written. Repeat the call with ${good} ("Logging findings" in /baton:event)`);
}

// A line written by 0.3 has no `kind`: it was a review's. A line with a `source` (an audit's or a
// final review's batch, a question) is known by its file, whatever part logged it (D-86).
const keyOf = (l) => (l.source
  ? [l.plan, l.kind, l.source, l.id, l.title]
  : [l.plan, l.part, l.kind || 'review', l.round, l.file, l.title]).map((v) => String(v ?? '')).join('\u0000');

/**
 * Append the part's findings that the register does not hold yet. Written whole, through a
 * temporary file; a register that cannot be read stops it before anything is written.
 */
export function logPart(runFolder, part, registerFile, plan, { final = [], question = null, state = null } = {}) {
  if (!plan) throw new FindingsError('log needs --plan <run id>');
  const existing = readRegister(registerFile);
  const seen = new Set(existing.map(keyOf));
  const lines = partLines(runFolder, part, plan, { final, state });
  if (question) lines.push(questionLine(runFolder, part, plan, question));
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
  return { file: registerFile, part, rounds: roundFiles(runFolder, part, { final }).length, found: lines.length, added: added.length };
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
  node findings.mjs log <run folder> <part> <findings.jsonl> --plan <run id> --state <runDir>/state.json [--final <repo>[,<repo>…]] [--question <result file>]
  node findings.mjs repeated <findings.jsonl> [<findings.jsonl> ...] [--min <n>]`;

export function main(argv) {
  const [cmd, ...rest] = argv;
  try {
    const opts = {};
    const args = [];
    for (let n = 0; n < rest.length; n += 1) {
      if (['--plan', '--state', '--min', '--final', '--question'].includes(rest[n])) {
        if (rest[n + 1] === undefined) throw new (rest[n] === '--state' ? CallError : FindingsError)(`${rest[n]} needs a value\n${USAGE}`);
        opts[rest[n].slice(2)] = rest[n + 1];
        n += 1;
      } else if (rest[n].startsWith('--')) {
        throw new FindingsError(`unknown option ${rest[n]}\n${USAGE}`);
      } else {
        args.push(rest[n]);
      }
    }
    if (cmd === 'log' && args.length === 3) {
      checkRegister(args[2], opts.state);
      const final = opts.final ? opts.final.split(',').map((r) => r.trim()).filter(Boolean) : [];
      process.stdout.write(`${JSON.stringify(logPart(args[0], args[1], args[2], opts.plan, { final, question: opts.question ?? null, state: readState(opts.state) }))}\n`);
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
    return e instanceof CallError ? 2 : 1;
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
