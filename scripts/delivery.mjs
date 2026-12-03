#!/usr/bin/env node
// baton's checks before a delivery publishes: its size and the e-mail addresses in it (proposals 3 and 45, D-78).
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
// Each prints one JSON line. Exit 0: nothing to stop on; 1: an alert or a hit; 2: it could not
// check (the usage, a repo git cannot read, a file that is not JSON).
// Node 18 or later, no dependencies; git runs only to read.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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

// ---------------------------------------------------------------- the command line

const USAGE = `usage:
  node delivery.mjs size --repo <name>=<path>@<base> [--repo ...] [--head <ref>] [--state <state.json>]... [--profile <baton.json>] [--kind final|partial]
  node delivery.mjs emails --repo <name>=<path>@<base> [--repo ...] [--head <ref>] [--profile <baton.json> | --domains <a,b>]`;

/** `<name>=<path>@<ref>`; the ref after the last `@`. */
export function parseRepo(spec) {
  const eq = spec.indexOf('=');
  const at = spec.lastIndexOf('@');
  if (eq < 1 || at <= eq + 1 || at === spec.length - 1) throw new UsageError(`--repo ${spec}: write it as <name>=<path>@<base>`);
  return { name: spec.slice(0, eq), path: spec.slice(eq + 1, at), ref: spec.slice(at + 1) };
}

const VALUED = new Set(['--repo', '--head', '--state', '--profile', '--domains', '--kind']);
const LISTS = new Set(['--repo', '--state']);

export function main(argv) {
  const [cmd, ...rest] = argv;
  const opts = { repo: [], state: [] };
  try {
    for (let n = 0; n < rest.length; n += 1) {
      const a = rest[n];
      if (!VALUED.has(a)) throw new UsageError(`unknown argument ${a}`);
      if (rest[n + 1] === undefined) throw new UsageError(`${a} needs a value`);
      if (LISTS.has(a)) opts[a.slice(2)].push(rest[n + 1]); else opts[a.slice(2)] = rest[n + 1];
      n += 1;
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
