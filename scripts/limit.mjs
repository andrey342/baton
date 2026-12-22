#!/usr/bin/env node
// Whether a session's last turn was cut by the account's usage limit, from its transcript (D-107).
//
//   node limit.mjs [<state.json> --part <id>] [--session <Claude Code session id>] [--projects <dir>]
//
// Prints one JSON line, exit 0:
//   { "found": true, "transcript", "limit", "at", "resetsAt", "words", "error" }
//   { "found": false, "reason" }     no transcript of that session, or none that can be read
// `limit` is true only when the session's last message is the app's own record of the usage limit, never for a session
// that quotes its words, nor for one that went on after it. The app writes `error: "rate_limit"` for other refusals
// too (a server busy for a moment, a 429 of capacity, a model under high load, 1M context without credits): those,
// as any other error of the app, give `limit: false` and their words in `error`, null otherwise. `at` is the time of that last message. `resetsAt` is the
// reset, in UTC, past or ahead: the caller compares it with the time; null when the record has none. `words` is the
// app's message («You've hit your … limit · resets …»), null when `limit` is false. Wrong arguments: exit 2.
//
// Which transcript: `<id>.jsonl` under --projects (by default the app's own folder, $CLAUDE_CONFIG_DIR/projects or
// ~/.claude/projects) when --session gives the id, which is not the app's `local_…` one. Without it, or with no file
// of that name, the sessions of the part, found as usage.mjs finds them, by title and run (D-84), under every title
// they have had, and the part's `session.transcript`. A session that holds several parts is found by any of them. Of
// several (a replaced session, the close's), the one with the latest message.
// The app writes lines of its own after the limit's record, some of them `user` or `assistant` records that open no
// turn (a background task's notice, a `/model`, «No response requested.»): the search passes over them all.
// `limit: true` with no `resetsAt` and no time in `words` (credits, a spend limit) is one that waiting does not cure.
// Node 18 or later, no dependencies.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { candidates, ofRun, runSession, runsFolder, titledFor, transcriptHead } from './usage.mjs';

export class LimitError extends Error {}

/**
 * Whether a record is one the app wrote without opening a turn. An `isMeta` one that does open it (a scheduled prompt,
 * another session's idle notice) carries an `origin` or a `promptSource`. `after` is the record that follows it, among those
 * passed over: a slash command is the app's own only when its output comes next, since a skill's opens a turn.
 */
function noTurn(d, after) {
  if (d.type === 'assistant') return d.message?.model === '<synthetic>' && d.isApiErrorMessage !== true;
  const text = typeof d.message?.content === 'string' ? d.message.content : '';
  return d.queueTranscriptOnly === true || (d.isMeta === true && !d.origin && !d.promptSource) || /^\s*<local-command-std(out|err)>/.test(text)
    || (/^\s*<command-name>/.test(text) && /^\s*<local-command-std(out|err)>/.test(after?.message?.content ?? ''));
}

/** The last `assistant` or `user` record of a transcript that is of a turn, whatever the app wrote after it; null when it has none. */
export function lastMessage(file) {
  const text = fs.readFileSync(file, 'utf8');
  let after = null;
  for (let end = text.length; end > 0;) {
    const from = text.lastIndexOf('\n', end - 1);
    const line = text.slice(from + 1, end);
    end = from;
    if (!line.includes('"assistant"') && !line.includes('"user"')) continue;
    try {
      const d = JSON.parse(line);
      if (d?.type !== 'assistant' && d?.type !== 'user') continue;
      if (!noTurn(d, after)) return d;
      after = d;
    } catch { /* a torn line */ }
  }
  return null;
}

// How the app begins the message of a limit, and a gateway's spend limit, which it puts after its own «API Error».
const LIMIT_WORDS = /^You['’]ve (hit|reached) your |^You['’]re out of usage credits|^Your org is out of usage|(^|· )spend limit reached/;

/** What a transcript's last message says of the limit: { limit, at, resetsAt, words, error }. */
export function readLimit(record) {
  const at = typeof record?.timestamp === 'string' ? record.timestamp : null;
  const none = { limit: false, at, resetsAt: null, words: null, error: null };
  if (record?.type !== 'assistant' || record.isApiErrorMessage !== true || record.message?.model !== '<synthetic>') return none;
  const content = record.message.content;
  const text = Array.isArray(content) ? content.map((c) => c?.text).filter((t) => typeof t === 'string').join('\n') : content;
  const words = typeof text === 'string' && text ? text : null;
  // Claude Code 2.1.229 and before wrote the limit with no `quotaLimits`, and credits or a spend limit may come with none.
  const limit = record.error === 'rate_limit' && record.apiErrorIsTransient !== true
    && (record.quotaLimits?.status === 'rejected' || LIMIT_WORDS.test(words ?? ''));
  if (!limit) return { ...none, error: words ?? String(record.error ?? 'unknown') };
  const reset = new Date(Number.isFinite(record.quotaLimits?.resetsAt) ? record.quotaLimits.resetsAt * 1000 : NaN);
  return { ...none, limit, resetsAt: Number.isNaN(reset.getTime()) ? null : reset.toISOString(), words };
}

/** The transcripts a Claude Code session id names, one per project folder that holds it. */
function byId(projects, id) {
  if (!id || !/^[\w-]+$/.test(id) || !fs.existsSync(projects)) return [];
  return fs.readdirSync(projects).map((dir) => path.join(projects, dir, `${id}.jsonl`)).filter((f) => fs.existsSync(f));
}

/** The transcripts of a part's sessions, by title and run; a file that cannot be read goes to `unread`. */
function byPart(state, id, projects, unread) {
  const parts = Array.isArray(state.parts) ? state.parts : [];
  const part = parts.find((p) => p?.id === id);
  if (!part) throw new LimitError(`the state has no part ${id}`);
  // One session may hold several parts (`per-plan`, or a live one that took this part), under the title of the first.
  const held = parts.filter((p) => p === part || (part.session?.id && p?.session?.id === part.session.id));
  const own = part.session?.transcript;
  const found = new Set(typeof own === 'string' && fs.existsSync(own) ? [path.resolve(own)] : []);
  for (const file of candidates(projects, state.startedAt)) {
    const heads = (everyTitle) => transcriptHead(file, state.run ? String(state.run) : null, runsFolder(state), { everyTitle });
    const holds = (head, some) => some.some((p) => titledFor(state, p, head.titles) || p.id === runSession(state, head, parts));
    try {
      let head = heads(false);
      if (!ofRun(state, head)) continue;
      // Read whole, for a title it took later, only a session of this run whose first ones are of no part.
      if (!holds(head, parts)) head = heads(true);
      if (holds(head, held)) found.add(path.resolve(file));
    } catch { unread.push(file); }
  }
  return [...found];
}

/** The answer for a session: by its id, else by the part it holds. */
export function limitOf({ state = null, part = null, session = null, projects }) {
  const unread = [];
  const latest = (files) => {
    let best = null;
    for (const file of files) {
      let record;
      try { record = lastMessage(file); } catch { unread.push(file); continue; }
      const at = Date.parse(record?.timestamp) || 0;
      if (!best || at > best.time) best = { file, record, time: at };
    }
    return best;
  };
  const hit = latest(byId(projects, session)) ?? (state ? latest(byPart(state, part, projects, unread)) : null);
  if (hit) return { found: true, transcript: hit.file, ...readLimit(hit.record) };
  const sought = [session && `session ${session}`, state && `part ${part}`].filter(Boolean).join(' or ');
  return { found: false, reason: `no transcript of ${sought} under ${projects}${unread.length ? `; could not read ${unread.join(', ')}` : ''}` };
}

const USAGE = 'usage: node limit.mjs [<state.json> --part <id>] [--session <Claude Code session id>] [--projects <dir>]';

export function main(argv) {
  const opts = { part: null, session: null, projects: path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects') };
  const rest = [...argv];
  const stateFile = rest.length && !rest[0].startsWith('--') ? rest.shift() : null;
  for (let i = 0; i < rest.length; i += 2) {
    const key = { '--part': 'part', '--session': 'session', '--projects': 'projects' }[rest[i]];
    if (!key || rest[i + 1] === undefined) {
      process.stderr.write(`${key ? `${rest[i]} needs a value` : `unknown option ${rest[i]}`}\n${USAGE}\n`);
      return 2;
    }
    opts[key] = rest[i + 1];
  }
  if ((stateFile === null) !== (opts.part === null) || (stateFile === null && opts.session === null)) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  let out;
  try {
    out = limitOf({ ...opts, state: stateFile ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : null });
  } catch (e) {
    out = { found: false, reason: e.message };
  }
  process.stdout.write(`${JSON.stringify(out)}\n`);
  return 0;
}

function realPath(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}
const samePath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
if (process.argv[1] && samePath(realPath(process.argv[1]), realPath(fileURLToPath(import.meta.url)))) {
  if (Number(process.versions.node.split('.')[0]) < 18) {
    process.stderr.write(`baton's scripts need Node 18 or later; this is ${process.versions.node}\n`);
    process.exit(1);
  }
  process.exitCode = main(process.argv.slice(2));
}
