#!/usr/bin/env node
// baton's checks around a delivery: before it publishes, its size and the e-mail addresses in it
// (proposals 3 and 45, D-78); after, whether the repo's CI ran (D-93); at the close, the folders it
// deleted that stay on disk (L21, D-93).
//
//   node delivery.mjs size --repo <name>=<path>@<base> [--repo ...] [--head <ref>]
//                          [--state <state.json>]... [--profile <baton.json>] [--kind final|partial]
//   node delivery.mjs emails --repo <name>=<path>@<base> [--repo ...] [--head <ref>]
//                            [--profile <baton.json> | --domains <a,b>]
//
// `size` counts each repo's delivery, `git diff --numstat <base>...<head>` (head: HEAD by default,
// the plan's branch from the checkout): files, lines added and deleted, and the same split into
// four kinds, `code`, `tests`, `detectors` (detectors and baselines) and `docs`, by the globs of
// the profile's `sizeAlert.kinds` (the defaults below otherwise; a file goes to the first kind
// whose globs match it, in the order detectors, tests, docs, and to `code` when none does). It
// compares each repo with the last earlier delivery of that repo in the `delivery.size` lists
// of the states given (`--state`, the run's and an earlier iteration's; only entries with an
// `outcome`, written when that delivery published or was settled, so a delivery stopped before
// it never compares with itself on its retry), else with the plan's
// `scope.<repo>` in the first state: an **alert** when the files grew past `sizeAlert` (more than
// `ratio` times the files of before, or more than `files` files more; ×1.5 or +200 by default).
// It prints the entry to push to `delivery.size` (`entry`, with `"at": "$now"` and `outcome: null`,
// which the coordinator sets to `published`, `branch` or `none` when it pushes it). Exit 1: an alert.
// `emails` reads the lines the delivery adds: in the net diff (`<base>...<head>`), each e-mail
// address whose domain is not a test domain (the profile's `testDomains`, `--domains`, or the
// defaults of RFC 2606 and 6761) is a **hit**, and the delivery stops (exit 1). An address that a
// commit of `<base>..<head>` added and the net diff no longer has was removed by a later commit:
// it stays in the branch's history, so a merge that keeps the commits keeps it, and `squash` is
// true (exit 0).
//
//
//   node delivery.mjs checks --pr <name>=<path>@<number> [--pr ...] [--replica <name>]... [--wait <s>] [--fast <s>] [--gh <path>]
//   node delivery.mjs leftovers --repo <name>=<path>@<base> [--repo ...] --head <branch>
//
// `checks` (D13 of 0.3, D-93) runs `gh pr checks <number> --json …` from each repo's folder, after
// the delivery published, and says whether the repo's CI ran: an Actions job (a check with a
// workflow) that failed without starting, or in `--fast` seconds or less (5 by default), or a
// failed, cancelled or pending check whose text names billing, a spending limit or a missing
// runner, **did not run**, and a repo with one such check is `unavailable` (`ciUnavailable`),
// which is when `localCi` replicates the workflows. The seconds alone count so only for a repo named by
// `--replica`, whose workflows can be run here to settle it; else that job is red, said with its doubt. Otherwise `pass`, `fail`, `pending` or `none`
// (no checks reported), the last two asked again every 10 s up to `--wait` seconds for the whole
// call (60 by default), or `error` (gh could not answer; exit 2). `--gh`, or else the
// environment's `BATON_GH`, names another gh (a `.mjs` or `.js` file runs with node), for the labs.
// `leftovers` (L21) lists, for the close, the folders the delivery deleted, its **roots** (folders
// in `<base>`'s tree that `<head>` no longer has, each under no other one), and those still on
// disk: their files (git ignores them) and their empty folders. It deletes nothing.
//
// Each prints one JSON line. Exit 0: nothing to stop on; 1: an alert or a hit; 2: it could not
// check (the usage, a repo git cannot read, a file that is not JSON, gh not answering).
// Node 18 or later, no dependencies; git and gh run only to read.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export class UsageError extends Error {}

export const DEFAULT_SIZE_ALERT = {
  ratio: 1.5,
  files: 200,
  kinds: {
    detectors: ['**/*baseline*', '**/detectors/**'],
    tests: ['**/test/**', '**/tests/**', '**/__tests__/**', '**/e2e/**', '**/*.test.*', '**/*.spec.*', '**/*.Tests/**', '**/*_test.*'],
    docs: ['docs/**', '**/*.md', '**/*.mdx', '**/*.rst'],
  },
};
export const KINDS = ['code', 'tests', 'detectors', 'docs'];
const KIND_ORDER = ['detectors', 'tests', 'docs'];
export const DEFAULT_TEST_DOMAINS = ['example.com', 'example.org', 'example.net', '.example', '.test', '.invalid', '.localhost'];
// The last label of a "domain" that is a file name, not a mail host (`icon@2x.png`).
const FILE_SUFFIXES = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp', 'css', 'scss', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'json', 'map', 'woff', 'woff2', 'ttf', 'lock', 'yml', 'yaml']);
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

// ---------------------------------------------------------------- git, read only

function git(repoPath, args) {
  try {
    return execFileSync('git', ['-C', repoPath, '-c', 'core.quotepath=off', ...args], {
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (e) {
    const words = String(e.stderr || e.message).trim().split(/\r?\n/)[0];
    throw new UsageError(`git -C ${repoPath} ${args.join(' ')}: ${words}`);
  }
}

// ---------------------------------------------------------------- globs

/** A glob (`**`, `*`, `?`) as a regular expression over a path with `/`. */
export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i += 1) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/** The kind of a file: the first of detectors, tests, docs whose globs match it, else code. */
export function kindOf(file, kinds = DEFAULT_SIZE_ALERT.kinds) {
  for (const k of KIND_ORDER) {
    for (const g of kinds[k] || []) if (globToRegExp(g).test(file)) return k;
  }
  return 'code';
}

// ---------------------------------------------------------------- size

const emptyCount = () => ({ files: 0, added: 0, deleted: 0 });

/** `git diff --numstat -z` read into one count per file ({ path, added, deleted }, binary as 0). */
export function parseNumstat(out) {
  const files = [];
  const parts = out.split('\0');
  for (let i = 0; i < parts.length; i += 1) {
    const rec = parts[i];
    if (!rec) continue;
    const m = /^(-|\d+)\t(-|\d+)\t(.*)$/s.exec(rec);
    if (!m) continue;
    let file = m[3];
    if (file === '') { file = parts[i + 2]; i += 2; } // a rename: the old path, then the new one
    files.push({ path: file, added: m[1] === '-' ? 0 : Number(m[1]), deleted: m[2] === '-' ? 0 : Number(m[2]), binary: m[1] === '-' });
  }
  return files;
}

/** One repo's size: files, lines, and the same per kind. */
export function sizeOf(files, kinds) {
  const total = emptyCount();
  const byKind = Object.fromEntries(KINDS.map((k) => [k, emptyCount()]));
  for (const f of files) {
    const k = kindOf(f.path, kinds);
    for (const c of [total, byKind[k]]) { c.files += 1; c.added += f.added; c.deleted += f.deleted; }
  }
  return { ...total, kinds: byKind };
}

/**
 * The last earlier delivery of each repo in the states' `delivery.size` lists, by time. An entry
 * counts only with an `outcome` (the delivery published or was settled): one pushed before its
 * delivery stopped is not "the delivery before" (review r1 of part 8, F-01).
 */
export function previousOf(states) {
  const entries = [];
  for (const s of states) {
    const list = s && s.delivery && Array.isArray(s.delivery.size) ? s.delivery.size : [];
    for (const e of list) if (e && typeof e === 'object' && e.repos && typeof e.outcome === 'string' && e.outcome) entries.push(e);
  }
  entries.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  const last = {};
  for (const e of entries) for (const [repo, c] of Object.entries(e.repos)) if (c && Number.isInteger(c.files)) last[repo] = { at: e.at || null, files: c.files };
  return last;
}

/** Whether a repo's files grew past the alert, against `ref` files. */
export function growth(files, ref, alert) {
  if (!alert || !Number.isInteger(ref)) return { alert: false };
  const reasons = [];
  if (typeof alert.ratio === 'number' && files > ref * alert.ratio) reasons.push(`${files} files, more than ×${alert.ratio} the ${ref} of before`);
  if (typeof alert.files === 'number' && files - ref > alert.files) reasons.push(`${files - ref} files more than the ${ref} of before, past +${alert.files}`);
  return { alert: reasons.length > 0, reasons };
}

function readJson(file, what) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    throw new UsageError(`${what} ${file}: ${e.message}`);
  }
}

/** The profile's `sizeAlert` over the defaults; `null` in the profile turns the alert off. */
export function sizeAlertOf(profile) {
  if (profile && profile.sizeAlert === null) return null;
  const own = (profile && profile.sizeAlert) || {};
  return {
    ratio: own.ratio ?? DEFAULT_SIZE_ALERT.ratio,
    files: own.files ?? DEFAULT_SIZE_ALERT.files,
    kinds: { ...DEFAULT_SIZE_ALERT.kinds, ...(own.kinds || {}) },
  };
}

export function size(repos, { head = 'HEAD', states = [], profile = null, kind = 'final' } = {}) {
  const alertRule = sizeAlertOf(profile);
  const kinds = (alertRule && alertRule.kinds) || DEFAULT_SIZE_ALERT.kinds;
  const previous = previousOf(states);
  const scope = states[0] && states[0].scope && typeof states[0].scope === 'object' ? states[0].scope : {};
  const out = { alert: false, repos: {}, against: {}, reasons: [] };
  for (const r of repos) {
    const files = parseNumstat(git(r.path, ['diff', '--numstat', '-z', '-M', `${r.ref}...${head}`]));
    const s = sizeOf(files, kinds);
    out.repos[r.name] = s;
    let ref = null;
    if (previous[r.name]) ref = { against: 'previous', at: previous[r.name].at, files: previous[r.name].files };
    else if (Number.isInteger(scope[r.name])) ref = { against: 'scope', files: scope[r.name] };
    if (!ref) { out.against[r.name] = null; continue; }
    const g = growth(s.files, ref.files, alertRule);
    out.against[r.name] = { ...ref, ratio: ref.files ? Math.round((s.files / ref.files) * 100) / 100 : null, alert: g.alert };
    if (g.alert) {
      out.alert = true;
      for (const why of g.reasons) out.reasons.push(`${r.name}: ${why} (${ref.against === 'previous' ? `the delivery of ${ref.at}` : "the plan's scope"})`);
    }
  }
  out.rule = alertRule ? { ratio: alertRule.ratio, files: alertRule.files } : null;
  out.entry = { at: '$now', kind, outcome: null, repos: out.repos };
  return out;
}

// ---------------------------------------------------------------- e-mails

/** Whether a domain is a test domain: `x.com` covers itself and its subdomains, `.test` every name under it. */
export function isTestDomain(domain, testDomains = DEFAULT_TEST_DOMAINS) {
  const d = domain.toLowerCase().replace(/\.$/, '');
  return testDomains.some((t) => {
    const e = String(t).toLowerCase();
    if (e.startsWith('.')) return d.endsWith(e) || d === e.slice(1);
    return d === e || d.endsWith(`.${e}`);
  });
}

/**
 * The addresses in a line that are not test data. A git remote is not an address: the SCP form
 * `user@host:path` (a `:` right after the host, with no space) and the user of a URL
 * (`ssh://git@host/…`, right after `://`) are skipped (Critic r1 of part 8, F-01).
 */
export function addressesIn(line, testDomains) {
  const found = [];
  for (const m of line.matchAll(EMAIL_RE)) {
    const end = m.index + m[0].length;
    if (line[end] === ':' && end + 1 < line.length && !/\s/.test(line[end + 1])) continue;
    if (line.slice(0, m.index).endsWith('://')) continue;
    const addr = m[0].replace(/^[._%+-]+/, '').replace(/[.-]+$/, '');
    if (addr.startsWith('@')) continue; // nothing before the @: a diff's `+@AGENTS.md` (D-105)
    const domain = addr.slice(addr.indexOf('@') + 1);
    const last = domain.split('.').pop().toLowerCase();
    if (FILE_SUFFIXES.has(last)) continue;
    if (isTestDomain(domain, testDomains)) continue;
    found.push(addr);
  }
  return found;
}

/**
 * The lines a patch adds, with their file, their line number in the new file and, in a log,
 * the commit. Binary files have none.
 */
export function addedLines(patch) {
  const lines = [];
  let commit = null;
  let file = null;
  let n = 0;
  for (const raw of patch.split('\n')) {
    const line = raw.replace(/\r$/, '');
    const c = /^commit ([0-9a-f]{40})/.exec(line);
    if (c) { commit = c[1]; file = null; continue; }
    if (line.startsWith('diff --git ')) { file = null; continue; }
    if (line.startsWith('+++ ')) { file = line === '+++ /dev/null' ? null : line.slice(4).replace(/^b\//, ''); continue; }
    if (line.startsWith('--- ')) continue;
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (h) { n = Number(h[1]); continue; }
    if (!file) continue;
    if (line.startsWith('+')) { lines.push({ commit, file, line: n, text: line.slice(1) }); n += 1; } else if (line.startsWith(' ')) n += 1;
  }
  return lines;
}

export function testDomainsOf(profile, domains) {
  if (domains) return domains.split(',').map((s) => s.trim()).filter(Boolean);
  if (profile && Array.isArray(profile.testDomains)) return profile.testDomains;
  return DEFAULT_TEST_DOMAINS;
}

export function emails(repos, { head = 'HEAD', testDomains = DEFAULT_TEST_DOMAINS } = {}) {
  const hits = [];
  const history = [];
  for (const r of repos) {
    const net = addedLines(git(r.path, ['diff', '--no-color', '--no-ext-diff', '-U0', `${r.ref}...${head}`]));
    const inNet = new Set();
    for (const l of net) {
      for (const addr of addressesIn(l.text, testDomains)) {
        hits.push({ repo: r.name, file: l.file, line: l.line, address: addr });
        inNet.add(addr.toLowerCase());
      }
    }
    const log = addedLines(git(r.path, ['log', '--no-color', '--no-ext-diff', '-U0', '-p', '--format=commit %H', `${r.ref}..${head}`]));
    const seen = new Set();
    for (const l of log) {
      for (const addr of addressesIn(l.text, testDomains)) {
        const k = `${l.commit}:${l.file}:${addr.toLowerCase()}`;
        if (inNet.has(addr.toLowerCase()) || seen.has(k)) continue;
        seen.add(k);
        history.push({ repo: r.name, commit: l.commit, file: l.file, address: addr });
      }
    }
  }
  return { ok: hits.length === 0, hits, history, squash: hits.length === 0 && history.length > 0, testDomains };
}

// ---------------------------------------------------------------- the CI after publishing (D-93)

// The words GitHub writes for a job that never ran: billing, a spending limit, no runner.
export const NOT_RUN_RE = /spending limit|account payments|billing|no (hosted |self-hosted |matching )?runners?\b|runners? (is |are )?(unavailable|offline|not available)|waiting for a runner|job was not started|not started because/i;
export const FAST_SECONDS = 5;
export const CHECK_STATES = ['unavailable', 'fail', 'pending', 'pass', 'none', 'error'];

/** A time gh printed, as milliseconds; null for none (gh writes year 1 for a check never started). */
function timeOf(t) {
  if (typeof t !== 'string' || !t) return null;
  const ms = Date.parse(t);
  return Number.isNaN(ms) || new Date(ms).getUTCFullYear() < 2000 ? null : ms;
}

/** Why a check did not run, or null when it ran (or is still running). */
export function notRunWhy(check, fast = FAST_SECONDS) {
  // A check that passed or was skipped ran, whatever its text says (a "billing" service's tests, say).
  if (!['fail', 'cancel', 'pending'].includes(check.bucket)) return null;
  const text = `${check.description || ''}`;
  if (NOT_RUN_RE.test(text)) return `«${text.trim()}»`;
  if (check.bucket === 'pending') return null;
  // The times say "did not run" only for an Actions job, the one thing localCi replicates: a commit
  // status of another service (no workflow) may fail at once or have no times (critic-8-r1 F-02).
  if (!check.workflow) return null;
  const start = timeOf(check.startedAt);
  const end = timeOf(check.completedAt);
  if (start === null || end === null) return 'failed without starting';
  const seconds = Math.max(0, Math.round((end - start) / 1000));
  return seconds <= fast ? `failed in ${seconds} s` : null;
}

/**
 * One `gh pr checks --json` answer, its exit code and stderr, read into the repo's CI state. A failure of a few
 * seconds is a job that did not run, or a quick one that is red (a linter of titles). A `replica` of the workflows
 * tells which; without one it counts as red and its reason says both (D-111).
 */
export function classifyChecks({ status, stdout, stderr }, fast = FAST_SECONDS, replica = true) {
  let list = null;
  try { list = JSON.parse(stdout || ''); } catch { list = null; }
  const words = String(stderr || '').trim().split(/\r?\n/)[0] || '';
  if (!Array.isArray(list)) {
    if (NOT_RUN_RE.test(stderr || '')) return { state: 'unavailable', reason: `gh: ${words}`, checks: [] };
    if (/no checks reported/i.test(stderr || '')) return { state: 'none', reason: words, checks: [] };
    return { state: 'error', reason: words || `gh exited ${status}`, checks: [] };
  }
  const checks = list.map((c) => {
    const why = notRunWhy(c, fast);
    const quick = !replica && c.bucket === 'fail' && /^failed in /.test(why ?? '');
    return { name: c.name, workflow: c.workflow || null, bucket: c.bucket, notRun: why !== null && !quick, ...(why ? { why: quick ? `${why}: red, or it did not run` : why } : {}) };
  });
  if (!checks.length) return { state: 'none', reason: 'no checks reported', checks };
  // What ran and failed is red whatever the others did, and then a cancelled one is what that failure
  // stopped (a matrix's fail-fast), not a job that did not run (D-111).
  const real = checks.filter((c) => c.bucket === 'fail' && !c.notRun);
  if (real.length) for (const c of checks) if (c.bucket === 'cancel') { c.notRun = false; delete c.why; }
  const named = (c) => (c.why ? `${c.name} (${c.why})` : c.name);
  const found = { failed: real.map(named), pending: checks.filter((c) => c.bucket === 'pending' && !c.notRun).map((c) => c.name) };
  const also = real.length ? `; failed: ${found.failed.join(', ')}` : '';
  const notRun = checks.filter((c) => c.notRun);
  if (notRun.length) return { state: 'unavailable', reason: `${notRun.length} of ${checks.length} checks did not run: ${notRun.map((c) => `${c.name} (${c.why})`).join(', ')}${also}`, ...found, checks };
  const failed = checks.filter((c) => c.bucket === 'fail' || c.bucket === 'cancel');
  if (failed.length) {
    const names = (real.length ? real : failed).map(named);
    return { state: 'fail', reason: `failed: ${names.join(', ')}`, ...found, failed: names, checks };
  }
  if (found.pending.length) return { state: 'pending', reason: 'still running', ...found, checks };
  return { state: 'pass', reason: 'every check passed or was skipped', checks };
}

const CHECK_FIELDS = 'name,state,bucket,description,startedAt,completedAt,workflow';

function runGh(gh, cwd, args) {
  const node = /\.(mjs|cjs|js)$/i.test(gh);
  const r = spawnSync(node ? process.execPath : gh, node ? [gh, ...args] : args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return { status: null, stdout: '', stderr: `${r.error.code || r.error.message}` };
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

// The wait's clock, in seconds; the tests give their own, so what they prove does not hang on the machine's speed.
const CLOCK = { now: () => Date.now() / 1000, sleep: (s) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s * 1000) };

/**
 * Each pull request's CI. One deadline for the whole call, `wait` seconds (critic-8-r1 F-01): each round
 * asks every repo with a check still running (and none red yet), or still `none` (a push of seconds ago whose workflows GitHub has not
 * queued yet: critic-8-r1 F-03), and the next round comes after `interval` while time is left.
 */
export function checks(prs, { gh = 'gh', wait = 60, interval = 10, fast = FAST_SECONDS, replica = [], clock = CLOCK } = {}) {
  for (const pr of prs) {
    if (!/^\d+$/.test(pr.ref)) throw new UsageError(`--pr ${pr.name}: the pull request is a number, not "${pr.ref}"`);
  }
  for (const n of replica) if (!prs.some((pr) => pr.name === n)) throw new UsageError(`--replica ${n}: not one of the --pr repos`);
  const started = clock.now();
  const repos = {};
  let open = prs;
  for (;;) {
    for (const pr of open) repos[pr.name] = { pr: Number(pr.ref), ...classifyChecks(runGh(gh, pr.path, ['pr', 'checks', pr.ref, '--json', CHECK_FIELDS]), fast, replica.includes(pr.name)) };
    open = open.filter((pr) => { const r = repos[pr.name]; return r.state === 'none' || (r.pending?.length > 0 && !r.failed.length); });
    if (!open.length || clock.now() - started + interval > wait) break;
    clock.sleep(interval);
  }
  const those = (test) => Object.keys(repos).filter((n) => test(repos[n]));
  const unavailable = those((r) => r.state === 'unavailable');
  // `red` and `pending` are what the delivery's line says and proposes (step 4b of deliver.md, D-111), by the
  // checks themselves: a repo with one that did not run may have one red and one still running too.
  const red = those((r) => r.failed?.length > 0);
  const pending = those((r) => r.pending?.length > 0 && !r.failed.length);
  // `look` is STATE's `ciLook` as it is. A repo gh could not answer for says nothing of red or pending, so STATE keeps what it had.
  const look = Object.fromEntries(Object.entries(repos).map(([n, { state }]) => [n, { state, ...(state === 'error' ? {} : { red: red.includes(n), pending: pending.includes(n) }) }]));
  return { ciUnavailable: unavailable.length > 0, unavailable, red, pending, look, repos };
}

/** The folders `head` deleted from `base`, each under no other one. */
export function deletedRoots(baseDirs, headDirs) {
  const head = new Set(headDirs);
  const gone = new Set(baseDirs.filter((d) => !head.has(d)));
  return [...gone].filter((d) => !gone.has(d.includes('/') ? d.slice(0, d.lastIndexOf('/')) : '')).sort();
}

/** A folder on disk: its files, and its folders that hold no file at any depth. */
export function onDisk(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return null;
  let files = 0;
  const empty = [];
  const walk = (d, rel) => {
    let own = 0;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) own += walk(path.join(d, e.name), r);
      else { own += 1; files += 1; }
    }
    if (own === 0) empty.push(rel || '.');
    return own;
  };
  walk(dir, '');
  // Only the outermost empty folders: one inside an empty folder says nothing more.
  const outer = empty.filter((e) => !empty.some((o) => o !== e && (o === '.' || e.startsWith(`${o}/`))));
  return { files, empty: outer.sort() };
}

export function leftovers(repos, { head }) {
  const out = {};
  for (const r of repos) {
    const dirs = (ref) => git(r.path, ['ls-tree', '-r', '-d', '--name-only', ref]).split(/\r?\n/).filter(Boolean);
    const roots = deletedRoots(dirs(r.ref), dirs(head));
    // A folder the checked-out commit still holds is the base's, not a leftover: a close whose pull
    // failed is back on a base that has it, its files versioned (review r1 of part 8, F-06).
    const checkedOut = new Set(dirs('HEAD'));
    const found = [];
    for (const root of roots.filter((x) => !checkedOut.has(x))) {
      const seen = onDisk(path.join(r.path, root));
      if (seen) found.push({ path: root, files: seen.files, empty: seen.empty.map((e) => (e === '.' ? root : `${root}/${e}`)) });
    }
    out[r.name] = { roots, onDisk: found };
  }
  return { repos: out, any: Object.values(out).some((r) => r.onDisk.length > 0) };
}

// ---------------------------------------------------------------- the command line

const USAGE = `usage:
  node delivery.mjs size --repo <name>=<path>@<base> [--repo ...] [--head <ref>] [--state <state.json>]... [--profile <baton.json>] [--kind final|partial]
  node delivery.mjs emails --repo <name>=<path>@<base> [--repo ...] [--head <ref>] [--profile <baton.json> | --domains <a,b>]
  node delivery.mjs checks --pr <name>=<path>@<number> [--pr ...] [--replica <name>]... [--wait <s>] [--fast <s>] [--gh <path>]
  node delivery.mjs leftovers --repo <name>=<path>@<base> [--repo ...] --head <branch>`;

/** `<name>=<path>@<ref>`; the ref after the last `@`. */
export function parseRepo(spec) {
  const eq = spec.indexOf('=');
  const at = spec.lastIndexOf('@');
  if (eq < 1 || at <= eq + 1 || at === spec.length - 1) throw new UsageError(`--repo ${spec}: write it as <name>=<path>@<base>`);
  return { name: spec.slice(0, eq), path: spec.slice(eq + 1, at), ref: spec.slice(at + 1) };
}

const VALUED = new Set(['--repo', '--head', '--state', '--profile', '--domains', '--kind', '--pr', '--replica', '--wait', '--fast', '--gh']);
const LISTS = new Set(['--repo', '--state', '--pr', '--replica']);

const seconds = (v, flag) => {
  if (v === undefined) return undefined;
  if (!/^\d+$/.test(v)) throw new UsageError(`${flag} is a number of seconds`);
  return Number(v);
};

export function main(argv) {
  const [cmd, ...rest] = argv;
  const opts = { repo: [], state: [], pr: [], replica: [] };
  try {
    for (let n = 0; n < rest.length; n += 1) {
      const a = rest[n];
      if (!VALUED.has(a)) throw new UsageError(`unknown argument ${a}`);
      if (rest[n + 1] === undefined) throw new UsageError(`${a} needs a value`);
      if (LISTS.has(a)) opts[a.slice(2)].push(rest[n + 1]); else opts[a.slice(2)] = rest[n + 1];
      n += 1;
    }
    if (cmd === 'checks') {
      if (!opts.pr.length) throw new UsageError('--pr is needed');
      const out = checks(opts.pr.map(parseRepo), { gh: opts.gh || process.env.BATON_GH || 'gh', wait: seconds(opts.wait, '--wait') ?? 60, fast: seconds(opts.fast, '--fast') ?? FAST_SECONDS, replica: opts.replica });
      process.stdout.write(`${JSON.stringify(out)}\n`);
      return Object.values(out.repos).some((r) => r.state === 'error') ? 2 : 0;
    }
    if (!opts.repo.length) throw new UsageError('--repo is needed');
    const repos = opts.repo.map(parseRepo);
    const profile = opts.profile && fs.existsSync(opts.profile) ? readJson(opts.profile, 'profile') : null;
    let out;
    let ok;
    if (cmd === 'size') {
      if (opts.kind && !['final', 'partial'].includes(opts.kind)) throw new UsageError('--kind is final or partial');
      const states = opts.state.filter((s) => fs.existsSync(s)).map((s) => readJson(s, 'state'));
      out = size(repos, { head: opts.head || 'HEAD', states, profile, kind: opts.kind || 'final' });
      ok = !out.alert;
    } else if (cmd === 'emails') {
      out = emails(repos, { head: opts.head || 'HEAD', testDomains: testDomainsOf(profile, opts.domains) });
      ok = out.ok;
    } else if (cmd === 'leftovers') {
      if (!opts.head) throw new UsageError('--head is needed: the branch the delivery deleted the folders on');
      out = leftovers(repos, { head: opts.head });
      ok = true;
    } else {
      throw new UsageError('wrong arguments');
    }
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return ok ? 0 : 1;
  } catch (e) {
    if (e instanceof UsageError) {
      process.stdout.write(`${JSON.stringify({ error: e.message })}\n`);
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
