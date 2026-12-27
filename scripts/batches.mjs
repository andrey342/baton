#!/usr/bin/env node
// baton's audit batches and the check of a review's inventory (proposals 1, 27 and 50, D-77).
//
//   node batches.mjs split --repo <name>=<path>@<base> [--repo ...] [--size <n>] [--out <file>] [--only <list>]
//   node batches.mjs split <run folder> <part> --repo <name>=<path>@<base> [--repo ...] --limit <n>
//                          [--same-round] [--size <n>] [--only <list>]
//   node batches.mjs check <batches.json> [--repo <name>=<path>] [--at-split]
//   node batches.mjs check <run folder> <part> [--repo <name>=<path>]
//                          [--at-split [--review <review file> [--limit <n>]]]
//   node batches.mjs inventory <run folder> <part> --repo <name>=<path>@<start> [--repo ...]
//                              [--skills <json> | --skills <a,b>] [--sample <n>] [--seed <n>] [--file <review file>]
//                              [--batch <batches.json>:<n>] [--after <sha> | --after <repo>=<sha> ...]
//
// `split` lists the files of `git diff --name-only <base>...HEAD` in each repo and deals them
// into batches of at most `--size` files (25 by default), in path order, so a folder stays
// together where it fits. It checks that the batches add up to the diff before it prints or
// writes them (`--out`, UTF-8), and fails otherwise. With `--only <list>` (a text file, one
// path per line, `<repo>:<path>` when the split has several repos; the final review writes one
// bare list per repo) it deals only those files of the diff, as the second round of the final
// review does (D-78); a listed file the diff does
// not have fails the split. The file keeps the list, and `check` holds the batches to it.
// With a run folder and a part, a split is a round of that part's audit (D-116): it writes
// `batches-<part>-r<n>.json` there, `n` the round after the highest one of the folder (0.7's
// `batches-<part>.json` counts as round 1). It deals no round past `--limit <n>`, which this form
// needs: exit 1, with what to do instead. `--same-round` deals the files the diff gained since the last
// round's split into new batches of that same round, and leaves the ones it had with their numbers
// (at the limit it deals nothing either).
// `check` reads a batches file that `split` wrote and compares it with the diff of each repo
// from the base the file names to HEAD now: it fails when a batch lost a file, holds a file
// twice or one the diff does not have, that is, when the sum of the batches is not the number
// of files in the diff (proposals 27 and 50). A batches file that does not exist does not apply.
// With `--at-split` the diff ends at the head the file was dealt at (its `repos.<name>.head`), not
// at HEAD now: the final review's check, whose own fixes may add files after the split (D-78), and
// an earlier round's of a part's audit. With a run folder and a part it reads the highest round. At
// the limit no split takes a file added later, so `--at-split --review <review file>` holds when each
// such file has its row in that review's inventory, which reads the whole diff (`--limit`: only then).
// `inventory` reads the last `review-<part>-r<n>.md` of a part (or `--file`) and checks its
// `### Inventory` against the part's diff, `<start>...HEAD` in each repo: one row per file,
// N_scope = N_reviewed = the rows = the diff, every file of the diff in a row, the skills of the
// reviewer row in its `Skills:` line, and `--sample` rows (2 by default) at random whose
// fact must quote what the file says at HEAD on that line (proposal 1). With `--batch`, the
// scope is that batch of a batches file instead of the whole diff (an auditor's or the final
// review's round, D-78). A run whose copy of `reviewer.md` asks for no inventory (launched
// before 0.4) does not apply.
// `--skills` is the row's `repoSkills`, `[{ "repo", "skills": [...], "paths": [globs] }]` (D-116): the
// first round names the skills whose paths (every file, with no `paths`) match a file of the part's
// diff; a later one, only those that match a file changed since the `Head: <repo> <sha>` of the
// review before it. All of them when that review has no such line it can read (the reason says so),
// and a skill no earlier round named is still asked for. An earlier review whose inventory leaves out
// a file of the part does not count. A list separated by commas (a run of 0.7) is asked for whole.
// With `--after <sha>` (the result's `reviewedHead`, the HEAD the last round reviewed; one per
// repo as `<repo>=<sha>` when the part has several), the commits after that round may only
// annotate results (L8, D-98): every file changed in `<sha>..HEAD` must be in the `annotations:`
// line of `result-<part>.md` in the run folder, else exit 1, as is an annotated file of a repo
// with no `--after`; an annotated file that those commits added (not in the part's diff at `<sha>`)
// and the inventory has no row for does not count as missing, while a file the round had in its
// diff still needs its row; and the rows at random are read at `<sha>`, where the round read
// them, not at HEAD (at HEAD when `<sha>` is not on the part's line, which is a reason itself).
//
// Each prints one JSON line. `split` and `inventory` with a part say on stderr, in one line, up to
// which entry its inbox goes, when it has any (D-116). Exit 0: it holds (or does not apply); 1: it does not hold;
// 2: it could not check (the usage, a repo git cannot read, no review file).
// Node 18 or later, no dependencies; git runs only to read.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export class UsageError extends Error {}

const iso = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const FENCE_RE = /^\s*(```|~~~)/;

// ---------------------------------------------------------------- git, read only

function git(repoPath, args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', ['-C', repoPath, '-c', 'core.quotepath=off', ...args], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (e) {
    if (allowFail) return null;
    const words = String(e.stderr || e.message).trim().split(/\r?\n/)[0];
    throw new UsageError(`git -C ${repoPath} ${args.join(' ')}: ${words}`);
  }
}

/** The files of `<from>...HEAD` in one repo, in path order. */
export function diffFiles(repoPath, from, to = 'HEAD') {
  const out = git(repoPath, ['diff', '--name-only', '-z', `${from}...${to}`]);
  return out.split('\0').filter(Boolean).sort();
}

const headOf = (repoPath) => git(repoPath, ['rev-parse', 'HEAD']).trim();

/** A file's text at HEAD (or at `ref`), or null when that commit has no such file. */
function fileAtHead(repoPath, file, ref = 'HEAD') {
  return git(repoPath, ['show', `${ref}:${file}`], { allowFail: true });
}

/** Whether `older` is `newer` or one of its ancestors. */
function isAncestor(repoPath, older, newer) {
  return git(repoPath, ['merge-base', '--is-ancestor', older, newer], { allowFail: true }) !== null;
}

// ---------------------------------------------------------------- batches

const key = (f) => `${f.repo}:${f.path}`;

/** Deal files ({repo, path}) into batches of at most `size`, in the order given. */
export function splitBatches(files, { size = 25 } = {}) {
  if (!(Number.isInteger(size) && size >= 1)) throw new UsageError('--size needs a whole number, 1 or more');
  const batches = [];
  for (let i = 0; i < files.length; i += size) {
    const part = files.slice(i, i + size);
    batches.push({ n: batches.length + 1, count: part.length, files: part });
  }
  return batches;
}

/**
 * Whether the batches cover the diff exactly: every file of the diff once, nothing else.
 * `sum` is the number of files the batches hold, duplicates included, so a batch that lost
 * a file, or a file dealt twice, leaves `sum` other than `total`.
 */
export function checkBatches(diff, batches) {
  const want = new Set(diff.map(key));
  const seen = new Map();
  let sum = 0;
  for (const b of batches) {
    for (const f of b.files || []) {
      sum += 1;
      const k = key(f);
      seen.set(k, (seen.get(k) || 0) + 1);
    }
  }
  const missing = [...want].filter((k) => !seen.has(k)).sort();
  const extra = [...seen.keys()].filter((k) => !want.has(k)).sort();
  const duplicate = [...seen.entries()].filter(([, n]) => n > 1).map(([k]) => k).sort();
  const reasons = [];
  if (sum !== want.size) reasons.push(`the batches hold ${sum} files and the diff has ${want.size}`);
  if (missing.length) reasons.push(`not in any batch: ${missing.join(', ')}`);
  if (extra.length) reasons.push(`not in the diff: ${extra.join(', ')}`);
  if (duplicate.length) reasons.push(`in more than one batch: ${duplicate.join(', ')}`);
  return { ok: reasons.length === 0, total: want.size, sum, batches: batches.length, missing, extra, duplicate, reasons };
}

/** The rounds of a part's audit in the run folder, in order: `batches-<part>-r<n>.json`, and 0.7's `batches-<part>.json` as round 1. */
export function auditRounds(runFolder, part) {
  if (!fs.existsSync(runFolder)) throw new UsageError(`no ${runFolder}`);
  const re = new RegExp(`^batches-${escapeRe(part)}(?:-r([1-9]\\d*))?\\.json$`, 'i');
  const byRound = new Map();
  for (const name of fs.readdirSync(runFolder)) {
    const m = re.exec(name);
    if (m && (m[1] || !byRound.has(1))) byRound.set(Number(m[1] ?? 1), path.join(runFolder, name));
  }
  return [...byRound].map(([round, file]) => ({ round, file })).sort((a, b) => a.round - b.round);
}

const AT_LIMIT = (part, limit) => `the audit of part ${part} has run its ${limit} round${limit === 1 ? '' : 's'}. A P1 or a P2 still open is refuted or fixed: a review round that reads the fix closes it; with none left, end with status: blocked and reason: audit rounds exhausted. A file added, removed or renamed after the last split is settled with the last review: check <run folder> ${part} --at-split --review review-${part}-r<n>.md --limit ${limit} ("An audit by batches" in implementer.md)`;

/** One round more of a part's audit, or the files its last one lacks (`sameRound`), written in the run folder. */
export function splitRound(runFolder, part, repos, { size = 25, only = null, limit, sameRound = false } = {}) {
  if (!limit) throw new UsageError(`split with a part needs --limit <n>: the audit rounds of part ${part}, in all`);
  const last = auditRounds(runFolder, part).at(-1) ?? null;
  if (sameRound && !last) throw new UsageError(`--same-round: part ${part} has no round in ${runFolder} yet`);
  if ((last?.round ?? 0) >= limit) return { ok: false, round: last.round, limit, reasons: [AT_LIMIT(part, limit)] };
  const round = sameRound ? last.round : (last?.round ?? 0) + 1;
  const { doc, verdict } = split(repos, { size, only });
  let fresh = doc.batches;
  if (sameRound) {
    const had = readBatches(last.file);
    if (Array.isArray(had.only) !== (only !== null)) throw new UsageError(`--same-round: round ${round} was dealt ${only === null ? 'with --only: give its list again, with the files added' : 'from the whole diff: leave --only out'}`);
    const at = (r, ref) => git(r.path, ['rev-parse', `${ref}^{commit}`], { allowFail: true });
    if (Object.keys(had.repos).sort().join() !== repos.map((r) => r.name).sort().join() || repos.some((r) => at(r, had.repos[r.name].base) !== at(r, r.ref))) throw new UsageError(`--same-round: round ${round} was dealt from other repos or other bases (${last.file})`);
    // The batches it had keep their number, which names their auditor's answer.
    const inDiff = new Set(doc.batches.flatMap((b) => b.files).map(key));
    const kept = had.batches.map((b) => ({ ...b, files: (b.files || []).filter((f) => inDiff.has(key(f))) })).map((b) => ({ ...b, count: b.files.length }));
    const dealt = new Set(kept.flatMap((b) => b.files).map(key));
    const top = Math.max(0, ...kept.map((b) => Number(b.n)));
    fresh = splitBatches(doc.batches.flatMap((b) => b.files).filter((f) => !dealt.has(key(f))), { size }).map((b) => ({ ...b, n: top + b.n }));
    doc.batches = [...kept, ...fresh];
  }
  if (!verdict.ok) return { round, ...verdict };
  const file = path.join(runFolder, `batches-${part}-r${round}.json`);
  writeBatches(file, doc);
  return { ok: true, out: file, round, limit, total: doc.total, batches: doc.batches.length, sizes: doc.batches.map((b) => b.count), audit: fresh.map((b) => b.n) };
}

function writeBatches(file, doc) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(doc, null, 1)}\n`, 'utf8');
}

function filesOf(repos, from) {
  const files = [];
  for (const r of repos) for (const p of diffFiles(r.path, r[from], r.to || 'HEAD')) files.push({ repo: r.name, path: p });
  return files;
}

/**
 * The keys (`repo:path`) of an `--only` list: one path per line, `<repo>:<path>` when the
 * prefix before the first `:` names a repo, else the path of the only repo. Blank lines and
 * lines that start with `#` are skipped.
 */
export function parseOnly(text, repoNames) {
  const keys = new Set();
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const colon = line.indexOf(':');
    if (colon > 0 && repoNames.includes(line.slice(0, colon))) {
      keys.add(`${line.slice(0, colon)}:${line.slice(colon + 1).trim().replace(/\\/g, '/')}`);
    } else if (repoNames.length === 1) {
      keys.add(`${repoNames[0]}:${line.replace(/\\/g, '/')}`);
    } else {
      throw new UsageError(`--only: "${line}" names no repo; write it as <repo>:<path>`);
    }
  }
  return [...keys].sort();
}

/** The diff's files kept to an `only` list, and the listed files the diff does not have. */
function keepOnly(files, only) {
  if (!only) return { files, absent: [] };
  const want = new Set(only);
  const have = new Set(files.map(key));
  return { files: files.filter((f) => want.has(key(f))), absent: only.filter((k) => !have.has(k)) };
}

export function split(repos, { size = 25, only = null } = {}) {
  const kept = keepOnly(filesOf(repos, 'ref'), only);
  const files = kept.files;
  const batches = splitBatches(files, { size });
  const verdict = checkBatches(files, batches);
  if (kept.absent.length) {
    verdict.ok = false;
    verdict.reasons.push(`listed in --only and not in the diff: ${kept.absent.join(', ')}`);
  }
  const doc = {
    version: 1,
    at: iso(new Date()),
    // Absolute, so the coordinating chat's `check` reads the same repo from another folder.
    repos: Object.fromEntries(repos.map((r) => [r.name, { path: path.resolve(r.path).replace(/\\/g, '/'), base: r.ref, head: headOf(r.path) }])),
    total: files.length,
    size,
    ...(only ? { only } : {}),
    batches,
  };
  return { doc, verdict };
}

/** A batches file, read and shaped, or a UsageError. */
function readBatches(file) {
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    throw new UsageError(`${file} is not JSON: ${e.message}`);
  }
  if (!doc || typeof doc.repos !== 'object' || !Array.isArray(doc.batches)) {
    throw new UsageError(`${file} is not a batches file: it needs "repos" and "batches"`);
  }
  return doc;
}

/** `check` on the highest round of a part's audit. */
export function checkRound(runFolder, part, overrides = [], { limit = null, ...opts } = {}) {
  const last = auditRounds(runFolder, part).at(-1);
  if (!last) return { applies: false, part };
  if (opts.review && limit !== null && last.round < limit) {
    return { applies: true, file: last.file, round: last.round, limit, ok: false, reasons: [`round ${last.round} of ${limit}: a file added, removed or renamed after the split is dealt with split <run folder> ${part} --same-round, and audited; --review is for the last round alone`] };
  }
  let result;
  // The `done` needs the round of a file that cannot be read too.
  try { result = check(last.file, overrides, opts); } catch (e) { throw Object.assign(e, { round: last.round }); }
  const { applies, file, ...verdict } = result;
  // A file the fixes added, took out or renamed: the same way out for each.
  const lacks = applies && !opts.atSplit && verdict.missing.length + verdict.extra.length > 0;
  return { applies, file, round: last.round, ...verdict, ...(lacks ? { next: `split <run folder> ${part} --same-round deals the files added after the split into new batches, to audit, and takes out those no longer in the diff; then check again; at the limit, where no split is left, check it with --at-split --review <the last review>` } : {}) };
}

export function check(file, overrides = [], { atSplit = false, review = null } = {}) {
  if (review && !atSplit) throw new UsageError('--review goes with --at-split');
  if (!fs.existsSync(file)) return { applies: false, file };
  const doc = readBatches(file);
  const over = Object.fromEntries(overrides.map((r) => [r.name, r.path]));
  // `atSplit`: the diff up to the head the file was dealt at, so the round's own fixes, which
  // may add a file after the split, do not fail it (the final review, Critic r2 of part 8, F-01).
  const repos = Object.entries(doc.repos).map(([name, r]) => ({ name, path: over[name] || r.path, ref: r.base, to: atSplit ? r.head : null }));
  for (const r of repos) if (!r.path || !r.ref) throw new UsageError(`${file}: repo ${r.name} needs "path" and "base"`);
  if (atSplit) for (const r of repos) if (!r.to) throw new UsageError(`${file}: repo ${r.name} has no "head", so --at-split cannot apply`);
  const only = Array.isArray(doc.only) ? doc.only : null;
  const kept = keepOnly(filesOf(repos, 'ref'), only);
  const verdict = checkBatches(kept.files, doc.batches);
  if (kept.absent.length) {
    verdict.ok = false;
    verdict.reasons.push(`in the file's only list and no longer in the diff: ${kept.absent.join(', ')}`);
  }
  if (review) {
    const target = path.isAbsolute(review) ? review : path.join(path.dirname(file), review);
    if (!fs.existsSync(target)) throw new UsageError(`--review: no ${target}`);
    const inv = parseInventory(fs.readFileSync(target, 'utf8'));
    const rows = new Set(inv.found ? inv.rows.map(key) : []);
    const then = new Set(filesOf(repos, 'ref').map(key));
    verdict.added = filesOf(repos.map((r) => ({ ...r, to: null })), 'ref').map(key).filter((k) => !then.has(k));
    const unread = verdict.added.filter((k) => !rows.has(k));
    if (unread.length) {
      verdict.ok = false;
      verdict.reasons.push(`added after the split and with no row in the inventory of ${path.basename(target)}: ${unread.join(', ')}`);
    }
  }
  return { applies: true, file, ...(atSplit ? { atSplit: true } : {}), ...(only ? { only: only.length } : {}), ...verdict };
}

// ---------------------------------------------------------------- the inventory

/** The lines of an answer, with a fence that wraps the whole answer taken off. */
function answerLines(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  let first = lines.findIndex((l) => l.trim() !== '');
  if (first >= 0 && FENCE_RE.test(lines[first])) {
    let last = lines.length - 1;
    while (last > first && lines[last].trim() === '') last -= 1;
    if (last > first && FENCE_RE.test(lines[last])) lines.splice(last, 1);
    lines.splice(first, 1);
  }
  return lines;
}

const unquote = (s) => s.trim().replace(/^`+|`+$/g, '').trim();

const C_ESCAPES = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, '\\': 92 };

/**
 * A path as plain `git diff --name-only` prints it when it holds a byte other than ASCII:
 * in double quotes, with C escapes and each byte in octal (`"caf\303\251.md"`). It is read
 * back to the path itself (`café.md`), the way this script lists the diff (core.quotepath=off).
 * A path that is not so quoted is returned as it is (critic r2 of part 7, F-01).
 */
export function unquoteGitPath(s) {
  if (!(s.length >= 2 && s.startsWith('"') && s.endsWith('"'))) return s;
  const body = s.slice(1, -1);
  const bytes = [];
  for (let i = 0; i < body.length;) {
    if (body[i] !== '\\') {
      bytes.push(...Buffer.from(body[i], 'utf8'));
      i += 1;
      continue;
    }
    const oct = /^[0-7]{3}/.exec(body.slice(i + 1));
    if (oct) { bytes.push(parseInt(oct[0], 8)); i += 4; continue; }
    const c = body[i + 1];
    if (c in C_ESCAPES) { bytes.push(C_ESCAPES[c]); i += 2; continue; }
    return s; // not git's quoting: leave it as written
  }
  return Buffer.from(bytes).toString('utf8');
}

/** The length of the run of backticks at `i`. */
const ticksAt = (s, i) => { let n = 0; while (s[i + n] === '`') n += 1; return n; };

/** Where the code span opened by `n` backticks at `i` closes (the index of its closing run), or -1. */
function closeOf(s, i, n) {
  for (let j = i + n; j < s.length;) {
    const m = ticksAt(s, j);
    if (m === n) return j;
    j += m || 1;
  }
  return -1;
}

/**
 * A table row's cells. A `|` inside a code span (`a || b`) or escaped as `\|` (GFM's way in a
 * table) does not split a cell, and `\|` is read as `|`, so a fact quotes its line as it is.
 * With `{ unescape: false }` a `\|` stays as written, for a line whose text holds `\|` itself.
 */
export function cells(line, { unescape = true } = {}) {
  const t = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  const pipe = unescape ? '|' : '\\|';
  const out = [];
  let cell = '';
  for (let i = 0; i < t.length;) {
    if (t[i] === '\\' && t[i + 1] === '|') { cell += pipe; i += 2; continue; }
    if (t[i] === '`') {
      const n = ticksAt(t, i);
      const end = closeOf(t, i, n);
      if (end < 0) { cell += t.slice(i, i + n); i += n; continue; }
      const span = t.slice(i, end + n);
      cell += unescape ? span.replace(/\\\|/g, '|') : span;
      i = end + n;
      continue;
    }
    if (t[i] === '|') { out.push(cell.trim()); cell = ''; i += 1; continue; }
    cell += t[i];
    i += 1;
  }
  out.push(cell.trim());
  return out;
}

/** The text of the first code span in a fact (`` `` x `y` `` `` gives x `y`), or null. */
export function firstCodeSpan(s) {
  for (let i = 0; i < s.length;) {
    if (s[i] !== '`') { i += 1; continue; }
    const n = ticksAt(s, i);
    const end = closeOf(s, i, n);
    if (end < 0) { i += n; continue; }
    let text = s.slice(i + n, end);
    if (text.length > 2 && text.startsWith(' ') && text.endsWith(' ')) text = text.slice(1, -1);
    return text.trim() ? text : null;
  }
  return null;
}

/**
 * The `### Inventory` section of a review: its N_scope and N_reviewed, its `Skills:` line, the
 * commit it read of each repo (`Head: <repo> <sha>`; `lone`, one with no repo) and its rows `| # | Repo | File | Line | Fact |`. `found: false` when there is none.
 */
export function parseInventory(text) {
  const lines = answerLines(text);
  let fenced = false;
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (FENCE_RE.test(lines[i])) { fenced = !fenced; continue; }
    if (!fenced && /^###\s+Inventory\b/i.test(lines[i])) { start = i; break; }
  }
  if (start < 0) return { found: false };
  const inv = { found: true, scope: null, reviewed: null, skills: null, heads: {}, rows: [] };
  // The section runs to the next heading outside a fence. Its counts and rows are read
  // inside a fence too, since a reviewer may copy the example of agents/reviewer.md with it.
  fenced = false;
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (FENCE_RE.test(line)) { fenced = !fenced; continue; }
    if (!fenced && /^#{1,3}\s/.test(line)) break;
    const scope = /N_scope\s*=\s*(\d+)/.exec(line);
    if (scope) inv.scope = Number(scope[1]);
    const reviewed = /N_reviewed\s*=\s*(\d+)/.exec(line);
    if (reviewed) inv.reviewed = Number(reviewed[1]);
    const skills = /^\s*\**Skills\**\s*:\s*(.*)$/i.exec(line);
    if (skills) inv.skills = skills[1].trim();
    const head = /^\s*\**Head\**\s*:(.*)$/i.exec(line);
    const lone = head && /^[\s`*(]*([0-9a-f]{7,40})[\s`*).]*$/i.exec(head[1]);
    if (lone) inv.lone = lone[1].toLowerCase();
    else if (head) for (const [, repo, sha] of head[1].matchAll(/([^\s`*,;·]+?)[\s`*:@=(]+([0-9a-f]{7,40})(?![\w-])/gi)) inv.heads[repo] = sha.toLowerCase();
    if (!line.trim().startsWith('|')) continue;
    const c = cells(line);
    if (c.length < 5) continue;
    if (/^:?-{2,}:?$/.test(c[0]) || !/^\d+$/.test(c[0])) continue; // the separator and the header row
    const rawLine = unquote(c[3]);
    const fact = c.slice(4).join(' | ').trim();
    const quote = firstCodeSpan(fact);
    // The quote as written too: a line of shell or a regex may hold `\|` itself.
    const asWritten = firstCodeSpan(cells(line, { unescape: false }).slice(4).join(' | ').trim());
    inv.rows.push({
      n: Number(c[0]),
      repo: unquote(c[1]),
      path: unquoteGitPath(unquote(c[2])).replace(/\\/g, '/').replace(/^\.\//, ''),
      line: /^\d+$/.test(rawLine) ? Number(rawLine) : null,
      fact,
      quote,
      ...(asWritten && asWritten !== quote ? { quoteAsWritten: asWritten } : {}),
    });
  }
  return inv;
}

const squash = (s) => s.replace(/\s+/g, ' ').trim();

/** Whether a row's fact holds at HEAD: its quote on its line (two lines either side allowed). */
export function checkRow(row, readAtHead) {
  const text = readAtHead(row.repo, row.path);
  if (row.line === null) {
    // Deleted, or a submodule's gitlink, which `git show HEAD:<path>` cannot print either.
    if (text === null) return { ok: true, why: 'not at HEAD (deleted)' };
    // The kind is read with its backticks off, so `empty` and empty are the same row (review-7-r4 F-01).
    const kind = unquote(row.fact);
    if (/^empty\b/i.test(kind)) {
      return text.trim() === ''
        ? { ok: true, why: 'empty' }
        : { ok: false, why: `the row says empty, and ${row.path} is not empty at HEAD` };
    }
    if (/^binary\b/i.test(kind)) {
      // Binary the way git tells it: a NUL byte in the first 8000 characters.
      return text.slice(0, 8000).includes('\0')
        ? { ok: true, why: 'binary' }
        : { ok: false, why: `the row says binary, and ${row.path} is text at HEAD` };
    }
    if (text.trim() === '') return { ok: false, why: `${row.path} is empty at HEAD: its row says — and empty` };
    return { ok: false, why: `no line number, and ${row.path} is at HEAD` };
  }
  if (text === null) return { ok: false, why: `${row.path} is not at HEAD` };
  if (!row.quote) return { ok: false, why: 'the fact quotes nothing in backticks' };
  const lines = text.split(/\r?\n/);
  // Read with GFM's `\|` taken as `|`, or as written when the line holds `\|` itself.
  const wanted = [row.quote, row.quoteAsWritten].filter(Boolean).map(squash);
  for (let l = Math.max(1, row.line - 2); l <= Math.min(lines.length, row.line + 2); l += 1) {
    const at = squash(lines[l - 1]);
    if (wanted.some((w) => at.includes(w))) return { ok: true, why: `quoted text at line ${l}` };
  }
  return { ok: false, why: `\`${row.quote}\` is not at ${row.path}:${row.line} at HEAD` };
}

/** A small seeded generator, so a test can pick the same rows every time. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick `n` distinct indexes below `size`, at random. */
function pick(size, n, random) {
  const idx = [...Array(size).keys()];
  for (let i = idx.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, Math.min(n, size)).sort((a, b) => a - b);
}

/** Whether a review's `Skills:` line names a skill. */
const names = (inv, skill) => (inv.skills || '').toLowerCase().includes(skill.toLowerCase());

/**
 * A glob of the profile, from its repo's folder: `*` and `?` stay in one folder, `**` crosses them,
 * `{a,b}` is either. One with no `/` (`*.razor`) matches at any depth, and a plain folder all it holds.
 */
export function globRe(glob) {
  const g = glob.trim().replace(/\\/g, '/').replace(/^\.?\//, '').replace(/\/$/, '/**');
  const count = (c) => g.split(c).length;
  const braces = count('{') === count('}');
  let depth = 0;
  const re = g.replace(/\*\*\/|\*\*|[*?{},.+^$()|[\]]/g, (m) => {
    if (m === '**/') return '(?:.*/)?';
    if (m === '**') return '.*';
    if (m === '*') return '[^/]*';
    if (m === '?') return '[^/]';
    if (braces && m === '{') { depth += 1; return '(?:'; }
    if (braces && m === '}' && depth > 0) { depth -= 1; return ')'; }
    if (m === ',') return depth > 0 ? '|' : m;
    return `\\${m}`;
  });
  return new RegExp(`^${g.includes('/') ? '' : '(?:.*/)?'}${re}${/[*?{]/.test(g) ? '' : '(?:/.*)?'}$`);
}

/** `--skills`: the row's `repoSkills` as JSON, or 0.7's names separated by commas. */
export function parseSkills(text, repoNames) {
  if (!text.trim().startsWith('[')) return text.split(',').map((s) => s.trim()).filter(Boolean);
  let list;
  try { list = JSON.parse(text); } catch (e) { throw new UsageError(`--skills is not JSON (${e.message}): give it in single quotes, from Bash`); }
  const texts = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim());
  for (const e of list) {
    if (e === null || typeof e !== 'object' || !texts(e.skills) || (e.paths !== undefined && e.paths !== null && !texts(e.paths))) throw new UsageError(`--skills: ${JSON.stringify(e)} is not { "repo", "skills": [names], "paths": [globs] }`);
    if (!repoNames.includes(e.repo)) throw new UsageError(`--skills: ${JSON.stringify(e.repo)} is not a --repo`);
  }
  return list;
}

/**
 * The skills a round has to name (D-116), of entries `{ repo, skills, paths }`: those with a file of the
 * part in their paths and, when earlier rounds read it, one changed since. `earlier` holds the inventories
 * of those rounds in order; `changedSince(repo, sha)` gives the files changed from that commit to the one
 * this round read, or null when it is not on its line. `noHead`: the asked ones, by repo, that a `Head:` line
 * of the round before could have spared.
 */
export function skillsAsked(entries, diff, earlier, changedSince) {
  const asked = new Set();
  const all = new Set();
  const noHead = [];
  for (const e of entries) {
    const globs = Array.isArray(e.paths) ? e.paths.map(globRe) : null;
    const touches = (files) => files.some((p) => globs === null || globs.some((re) => re.test(p)));
    const inPart = touches(diff.filter((f) => f.repo === e.repo).map((f) => f.path));
    // What the round before read, else nothing is known to have been read with these skills.
    const before = earlier.at(-1)?.heads?.[e.repo];
    const known = Boolean(before) && changedSince(e.repo, before) !== null;
    for (const s of e.skills) {
      all.add(s);
      if (!inPart) continue;
      const last = known ? earlier.findLast((inv) => inv.heads?.[e.repo] && names(inv, s)) : null;
      const changed = last ? changedSince(e.repo, last.heads[e.repo]) : null;
      if (changed === null || touches(changed)) asked.add(s);
      if (earlier.length && !known) noHead.push({ repo: e.repo, skill: s });
    }
  }
  return { asked: [...asked], notAsked: [...all].filter((s) => !asked.has(s)), noHead };
}

/** The inventory against the part's diff (`diff`: {repo, path}[]). */
export function checkInventory(inv, diff, { readAtHead, skills = [], sample = 2, random = Math.random } = {}) {
  const reasons = [];
  if (!inv.found) {
    return { ok: false, rows: 0, header: null, diff: diff.length, missing: diff.map(key), extra: [], duplicate: [], checked: [], skills: { wanted: skills, missing: skills }, reasons: ['no `### Inventory` section'] };
  }
  const v = checkBatches(diff, [{ files: inv.rows }]);
  if (inv.scope === null || inv.reviewed === null) reasons.push('no `N_scope = <n> · N_reviewed = <n>` line');
  if (inv.scope !== null && inv.scope !== diff.length) reasons.push(`N_scope is ${inv.scope}, and the part's diff has ${diff.length} files`);
  if (inv.reviewed !== null && inv.reviewed !== inv.rows.length) reasons.push(`N_reviewed is ${inv.reviewed}, and the inventory has ${inv.rows.length} rows`);
  if (inv.rows.length !== diff.length) reasons.push(`${inv.rows.length} rows for ${diff.length} files of the part`);
  if (v.missing.length) reasons.push(`files of the part with no row: ${v.missing.join(', ')}`);
  if (v.extra.length) reasons.push(`rows for files outside the part's diff: ${v.extra.join(', ')}`);
  if (v.duplicate.length) reasons.push(`files with more than one row: ${v.duplicate.join(', ')}`);
  const wanted = skills.map((s) => s.trim()).filter(Boolean);
  const skillsMissing = wanted.filter((s) => !names(inv, s));
  if (skillsMissing.length) reasons.push(`the \`Skills:\` line does not name ${skillsMissing.join(', ')}`);
  const checked = [];
  for (const i of pick(inv.rows.length, sample, random)) {
    const row = inv.rows[i];
    const r = checkRow(row, readAtHead);
    checked.push({ n: row.n, repo: row.repo, path: row.path, line: row.line, ok: r.ok, why: r.why });
    if (!r.ok) reasons.push(`row ${row.n}: ${r.why}`);
  }
  return {
    ok: reasons.length === 0,
    rows: inv.rows.length,
    header: { scope: inv.scope, reviewed: inv.reviewed },
    diff: diff.length,
    missing: v.missing,
    extra: v.extra,
    duplicate: v.duplicate,
    skills: { wanted, missing: skillsMissing },
    checked,
    reasons,
  };
}

/**
 * Whether an earlier review read the whole part as it was then: a row for each file of the diff at its heads. One
 * that did not was run again, and is nobody's last reading of a file (D-116). Its quotes are not judged: the
 * check of that round read two rows at random, and which ones is not written.
 */
function readWhole(inv, repos) {
  if (!inv.found || inv.scope !== inv.rows.length || inv.reviewed !== inv.rows.length) return false;
  if (inv.rows.some((row) => !repos.some((r) => r.name === row.repo))) return false;
  return repos.every((r) => {
    const sha = inv.heads[r.name];
    if (!sha || !isAncestor(r.path, r.ref, sha)) return true; // nothing to hold it to: `skillsAsked` asks for all
    return checkBatches(diffFiles(r.path, r.ref, sha).map((p) => ({ repo: r.name, path: p })), [{ files: inv.rows.filter((row) => row.repo === r.name) }]).ok;
  });
}

/** The last entry of a part's inbox (`## <n> · <UTC time>`), and its file; null with none. */
export function inboxOf(runFolder, part) {
  const file = path.join(runFolder, `inbox-${part}.md`);
  if (!fs.existsSync(file)) return null;
  const last = Math.max(0, ...[...fs.readFileSync(file, 'utf8').matchAll(/^## (\d+) · \d{4}-/gm)].map((m) => Number(m[1])));
  return last ? { file, last } : null;
}

/** The part's review rounds in the run folder, by round number. */
export function reviewFiles(runFolder, part) {
  const re = new RegExp(`^review-${escapeRe(part)}-r(\\d+)\\.md$`, 'i');
  return fs.readdirSync(runFolder)
    .map((name) => ({ name, m: re.exec(name) }))
    .filter((f) => f.m)
    .map((f) => ({ name: f.name, round: Number(f.m[1]) }))
    .sort((a, b) => a.round - b.round);
}

/** `<batches.json>:<n>`: the files of batch n of a batches file, as {repo, path}. */
export function batchFiles(spec) {
  const m = /^(.*):(\d+)$/.exec(spec || '');
  if (!m) throw new UsageError(`--batch ${spec}: write it as <batches.json>:<n>`);
  if (!fs.existsSync(m[1])) throw new UsageError(`--batch: no ${m[1]}`);
  const doc = readBatches(m[1]);
  const b = doc.batches.find((x) => Number(x.n) === Number(m[2]));
  if (!b) throw new UsageError(`--batch: ${m[1]} has no batch ${m[2]}`);
  return (b.files || []).map((f) => ({ repo: f.repo, path: f.path }));
}

/**
 * The keys (`repo:path`) of a result's `annotations:` line (L8, D-98): entries split by `;`,
 * each `<file> ← <source>[, <source>…]` (`<-` too), the file `<repo>:<path>` when the prefix
 * before its first `:` names a repo, else the path of the only repo; backticks are taken off.
 * No such line: an empty list.
 */
export function parseAnnotations(text, repoNames) {
  const line = String(text).split(/\r?\n/).find((l) => /^\s*annotations:/i.test(l));
  if (!line) return [];
  const keys = [];
  for (const entry of line.replace(/^\s*annotations:\s*/i, '').split(';')) {
    const name = unquote(entry.split(/←|<-/)[0]).replace(/\\/g, '/');
    if (!name || /^none$/i.test(name)) continue;
    const colon = name.indexOf(':');
    if (colon > 0 && repoNames.includes(name.slice(0, colon))) keys.push(`${name.slice(0, colon)}:${unquote(name.slice(colon + 1))}`);
    else if (repoNames.length === 1) keys.push(`${repoNames[0]}:${name}`);
    else throw new UsageError(`annotations: ${name} names no repo of the part (write it <repo>:<path>)`);
  }
  return keys;
}

/** `--after` values: one bare sha for a part of one repo, else `<repo>=<sha>` for each repo. */
export function parseAfter(specs, repos) {
  const out = {};
  for (const spec of specs) {
    const eq = spec.indexOf('=');
    if (eq > 0) {
      const name = spec.slice(0, eq);
      if (!repos.some((r) => r.name === name)) throw new UsageError(`--after ${spec}: ${name} is not a --repo`);
      out[name] = spec.slice(eq + 1);
    } else if (repos.length === 1) {
      out[repos[0].name] = spec;
    } else {
      throw new UsageError(`--after ${spec}: with several repos write it <repo>=<sha>`);
    }
  }
  for (const [name, sha] of Object.entries(out)) if (!sha) throw new UsageError(`--after ${name}=: the commit is missing`);
  return out;
}

export function inventory(runFolder, part, repos, { file, skills = [], sample = 2, seed, batch, after = {} } = {}) {
  const copy = path.join(runFolder, 'reviewer.md');
  if (fs.existsSync(copy) && !/###\s+Inventory\b/.test(fs.readFileSync(copy, 'utf8'))) {
    return { applies: false, why: `${copy} asks for no inventory (a run launched before 0.4)` };
  }
  if (Object.keys(after).length && batch) throw new UsageError('--after and --batch do not go together');
  let target = file;
  if (!target) {
    const rounds = reviewFiles(runFolder, part);
    if (!rounds.length) throw new UsageError(`no review-${part}-r<n>.md in ${runFolder}`);
    target = path.join(runFolder, rounds[rounds.length - 1].name);
  } else if (!path.isAbsolute(target)) {
    target = path.join(runFolder, target);
  }
  if (!fs.existsSync(target)) throw new UsageError(`no ${target}`);
  const byName = Object.fromEntries(repos.map((r) => [r.name, r]));
  let diff = batch ? batchFiles(batch) : filesOf(repos, 'ref');
  const inv = parseInventory(fs.readFileSync(target, 'utf8'));
  const random = seed === undefined ? Math.random : rng(seed);
  // The skills to name: the names given, or those of `repoSkills` that this round had to load.
  const wantedAt = (readAt) => {
    if (skills.every((s) => typeof s === 'string')) return { asked: skills };
    const rounds = reviewFiles(runFolder, part);
    const round = rounds.find((r) => r.name === path.basename(target))?.round ?? 0;
    const before = rounds.filter((r) => r.round < round).map((r) => {
      const read = parseInventory(fs.readFileSync(path.join(runFolder, r.name), 'utf8'));
      if (read.found && read.lone && repos.length === 1) read.heads[repos[0].name] ??= read.lone;
      return { ...read, name: r.name };
    });
    const earlier = before.filter((r) => readWhole(r, repos));
    const want = skillsAsked(skills, diff, earlier, (repo, sha) => {
      const to = readAt[repo] || 'HEAD';
      return isAncestor(byName[repo].path, sha, to) ? diffFiles(byName[repo].path, sha, to) : null;
    });
    return { ...want, last: earlier.at(-1)?.name, left: before.filter((r) => !earlier.includes(r)) };
  };
  // Why a skill was asked of a round that left it out, when the cause is an earlier review and not this one.
  const withSkills = (verdict, { notAsked, noHead, last, left }) => {
    if (!notAsked) return verdict;
    const { missing } = verdict.skills;
    const unknown = [...new Set(noHead.filter((x) => missing.includes(x.skill)).map((x) => x.repo))];
    const skipped = left.filter((r) => missing.some((s) => names(r, s))).map((r) => r.name);
    return {
      ...verdict,
      skills: { ...verdict.skills, notAsked },
      reasons: [
        ...verdict.reasons,
        ...(unknown.length ? [`every matching skill of ${unknown.join(', ')} is asked for, since ${last} has no \`Head: <repo> <commit>\` line that can be read for it, or its commit is not on the part's line`] : []),
        ...(skipped.length ? [`${skipped.join(', ')} names skills and does not count: its inventory does not hold the part's diff`] : []),
      ],
    };
  };
  if (!Object.keys(after).length) {
    const readAtHead = (repo, p) => (byName[repo] ? fileAtHead(byName[repo].path, p) : null);
    const want = wantedAt({});
    return { applies: true, file: path.basename(target), ...(batch ? { batch } : {}), ...withSkills(checkInventory(inv, diff, { readAtHead, skills: want.asked, sample, random }), want) };
  }
  // --after (L8, D-98): the commits after the last round touch only the files of `annotations:`.
  const resultFile = path.join(runFolder, `result-${part}.md`);
  const annotated = fs.existsSync(resultFile) ? parseAnnotations(fs.readFileSync(resultFile, 'utf8'), repos.map((r) => r.name)) : [];
  const afterReasons = [];
  const changedAfter = [];
  const reviewedDiff = new Set(); // the part's files as the last round read them, at reviewedHead
  const readAt = {}; // only a sha on the part's line, between its start and HEAD, is read
  for (const [name, sha] of Object.entries(after)) {
    const r = byName[name];
    if (!isAncestor(r.path, r.ref, sha)) afterReasons.push(`--after ${name}=${sha} is not at or after the part's start ${r.ref}`);
    else if (!isAncestor(r.path, sha, 'HEAD')) afterReasons.push(`--after ${name}=${sha} is not HEAD or an ancestor of it`);
    else {
      readAt[name] = sha;
      for (const p of diffFiles(r.path, sha)) changedAfter.push(`${name}:${p}`);
      for (const p of diffFiles(r.path, r.ref, sha)) reviewedDiff.add(`${name}:${p}`);
    }
  }
  const unannotated = changedAfter.filter((k) => !annotated.includes(k));
  if (unannotated.length) afterReasons.push(`changed after the last round and not in annotations: ${unannotated.join(', ')}`);
  const noAfter = annotated.filter((k) => !(k.slice(0, k.indexOf(':')) in after));
  if (noAfter.length) afterReasons.push(`annotated in a repo with no --after: ${noAfter.join(', ')}`);
  // Only a file the annotations added after the last round, with no row, is not missing: one the
  // round had in its diff keeps needing its row, annotated or not.
  const rowKeys = new Set(inv.found ? inv.rows.map(key) : []);
  const excused = (k) => annotated.includes(k) && changedAfter.includes(k) && !reviewedDiff.has(k) && !rowKeys.has(k);
  diff = diff.filter((f) => !excused(key(f)));
  // The rows at random are read where the round read them (at HEAD when that sha does not hold).
  const readAtHead = (repo, p) => (byName[repo] ? fileAtHead(byName[repo].path, p, readAt[repo] || 'HEAD') : null);
  const want = wantedAt(readAt);
  const verdict = withSkills(checkInventory(inv, diff, { readAtHead, skills: want.asked, sample, random }), want);
  const reasons = [...verdict.reasons, ...afterReasons];
  return {
    applies: true,
    file: path.basename(target),
    ...verdict,
    ok: reasons.length === 0,
    reasons,
    after: { reviewedHead: after, changed: changedAfter, annotated, unannotated },
  };
}

// ---------------------------------------------------------------- the command line

const USAGE = `usage:
  node batches.mjs split --repo <name>=<path>@<base> [--repo ...] [--size <n>] [--out <file>] [--only <list>]
  node batches.mjs split <run folder> <part> --repo <name>=<path>@<base> [--repo ...] --limit <n> [--same-round] [--size <n>] [--only <list>]
  node batches.mjs check <batches.json> [--repo <name>=<path>] [--at-split]
  node batches.mjs check <run folder> <part> [--repo <name>=<path>] [--at-split [--review <review file> [--limit <n>]]]
  node batches.mjs inventory <run folder> <part> --repo <name>=<path>@<start> [--repo ...] [--skills '[{ "repo", "skills", "paths" }]' | --skills <a,b>] [--sample <n>] [--seed <n>] [--file <review>] [--batch <batches.json>:<n>] [--after <sha> | --after <repo>=<sha> ...]`;

/** `<name>=<path>@<ref>`; the ref after the last `@`, which a commit or a branch never holds. */
export function parseRepo(spec, { needRef = true } = {}) {
  const eq = spec.indexOf('=');
  if (eq < 1) throw new UsageError(`--repo ${spec}: write it as <name>=<path>${needRef ? '@<commit>' : ''}`);
  const name = spec.slice(0, eq);
  let rest = spec.slice(eq + 1);
  let ref = null;
  const at = rest.lastIndexOf('@');
  if (at > 0) { ref = rest.slice(at + 1); rest = rest.slice(0, at); }
  if (needRef && !ref) throw new UsageError(`--repo ${spec}: the commit after @ is missing`);
  if (!rest) throw new UsageError(`--repo ${spec}: the path is missing`);
  return { name, path: rest, ref };
}

const VALUED = new Set(['--repo', '--size', '--out', '--skills', '--sample', '--seed', '--file', '--only', '--batch', '--after', '--limit', '--review']);

export function main(argv) {
  const [cmd, ...rest] = argv;
  const opts = { repo: [], after: [] };
  const args = [];
  try {
    for (let n = 0; n < rest.length; n += 1) {
      const a = rest[n];
      if (VALUED.has(a)) {
        if (rest[n + 1] === undefined) throw new UsageError(`${a} needs a value`);
        if (a === '--repo' || a === '--after') opts[a.slice(2)].push(rest[n + 1]); else opts[a.slice(2)] = rest[n + 1];
        n += 1;
      } else if (a === '--at-split' || a === '--same-round') {
        opts[a === '--at-split' ? 'atSplit' : 'sameRound'] = true;
      } else if (a.startsWith('--')) {
        throw new UsageError(`unknown option ${a}`);
      } else {
        args.push(a);
      }
    }
    const whole = (name, dflt) => {
      if (opts[name] === undefined) return dflt;
      const v = Number(opts[name]);
      if (!Number.isInteger(v) || v < 0) throw new UsageError(`--${name} needs a whole number`);
      return v;
    };
    const limit = whole('limit', null);
    if (limit === 0) throw new UsageError('--limit needs a whole number, 1 or more');
    // An option of the other form is said, never dropped: a split with no part counts no round.
    const only = (allowed) => {
      for (const [k, flag] of [['limit', '--limit'], ['sameRound', '--same-round'], ['review', '--review'], ['out', '--out']]) {
        if (opts[k] !== undefined && !allowed.includes(k)) throw new UsageError(`${flag} does not go with this form of ${cmd}`);
      }
    };
    let out;
    let ok;
    if (cmd === 'split' && [0, 2].includes(args.length) && opts.repo.length) {
      only(args.length ? ['limit', 'sameRound'] : ['out']);
      const repos = opts.repo.map((s) => parseRepo(s));
      let list = null;
      if (opts.only !== undefined) {
        if (!fs.existsSync(opts.only)) throw new UsageError(`--only: no ${opts.only}`);
        list = parseOnly(fs.readFileSync(opts.only, 'utf8'), repos.map((r) => r.name));
      }
      const size = whole('size', 25);
      if (args.length) {
        out = splitRound(args[0], args[1], repos, { size, only: list, limit, sameRound: Boolean(opts.sameRound) });
        ok = out.ok;
      } else {
        const { doc, verdict } = split(repos, { size, only: list });
        ok = verdict.ok;
        if (ok && opts.out) {
          writeBatches(opts.out, doc);
          out = { ok, out: opts.out, total: doc.total, batches: doc.batches.length, sizes: doc.batches.map((b) => b.count) };
        } else {
          out = ok ? doc : { ok, ...verdict };
        }
      }
    } else if (cmd === 'check' && [1, 2].includes(args.length)) {
      only(args.length === 2 ? ['review', 'limit'] : []);
      const over = opts.repo.map((s) => parseRepo(s, { needRef: false }));
      const how = { atSplit: Boolean(opts.atSplit), review: opts.review ?? null };
      out = args.length === 2 ? checkRound(args[0], args[1], over, { ...how, limit }) : check(args[0], over, how);
      ok = out.applies === false || out.ok;
    } else if (cmd === 'inventory' && args.length === 2 && opts.repo.length) {
      only([]);
      const repos = opts.repo.map((s) => parseRepo(s));
      const skills = opts.skills ? parseSkills(opts.skills, repos.map((r) => r.name)) : [];
      const seed = opts.seed === undefined ? undefined : whole('seed', 0);
      const after = parseAfter(opts.after, repos);
      out = inventory(args[0], args[1], repos, { file: opts.file, skills, sample: whole('sample', 2), seed, batch: opts.batch, after });
      ok = out.applies === false || out.ok;
    } else {
      throw new UsageError('wrong arguments');
    }
    process.stdout.write(`${JSON.stringify(out)}\n`);
    const inbox = cmd !== 'check' && args.length === 2 ? inboxOf(args[0], args[1]) : null;
    if (inbox) process.stderr.write(`inbox: ${inbox.file} goes up to entry ${inbox.last}; its session attends those it has not (rule 13 of implementer.md)\n`);
    return ok ? 0 : 1;
  } catch (e) {
    if (e instanceof UsageError) {
      process.stdout.write(`${JSON.stringify({ error: e.message, ...(e.round ? { round: e.round } : {}) })}\n`);
      process.stderr.write(`${e.message}\n${USAGE}\n`);
      return 2;
    }
    process.stderr.write(`${e.stack || e}\n`);
    return 2;
  }
}

function realPath(p) {
  try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
}
const samePathKey = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);

// Run as a command, also when reached through a symbolic link or a junction.
if (process.argv[1] && samePathKey(realPath(process.argv[1])) === samePathKey(realPath(fileURLToPath(import.meta.url)))) {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 18) {
    process.stderr.write(`baton's scripts need Node 18 or later; this is ${process.versions.node}\n`);
    process.exit(1);
  }
  process.exitCode = main(process.argv.slice(2));
}
