#!/usr/bin/env node
// baton's cost per role, from the transcripts of a run's sessions (proposals 12 and 74, D-84).
//
//   node usage.mjs <state.json> --projects <dir> [--coordinator-title <title> ...] [--transcript <role>[:<part>]=<file.jsonl> ...]
//
// The app's get_usage gives the account's plan limits and a session's context window, not what a
// session spent, so the report's cost per role is computed here, the way docs/analysis/scripts/
// fase4a-cost.py computed fase4a's: every assistant message of the run's transcripts and of their
// subagents, counted once (by message.id) and priced by its model at the official per-token price
// (prompts/model-data.md). The result is an equivalent API price in USD, not what a subscription paid.
//
// Which transcripts: under --projects (the app's projects folder, ~/.claude/projects), each top-level
// <id>.jsonl changed since the run started whose title (its custom-title or agent-name record) is
// a part's session name or ends with " · <part>", and whose first lines name the run (its id, as the
// start prompt's brief path holds it). One whose start names another run's folder first is that run's,
// though it mentions this one: a later run reads the results of an earlier one. Every one found is that
// part's, a session the coordinator replaced included. One for the close's work (`baton-<run12>-final`,
// `-ci`, `-steps` or `-close`, or titled so, D-104) is the current part's, whose session it became, and a
// `per-plan` run's one session is the first part's. A part's `session.transcript`, when the state has it,
// is taken as is: the session's Claude Code id, as the app's turn-end event names it (D-111), or a path.
// Inside a transcript that is the run's, each part's work begins at its start message ("baton · part <X> from
// <repo> <sha>"): a session that took several parts, emptied between them or not, counts in each of them,
// though its title names the first (D-111). The coordinator's chats are found by their
// title (--coordinator-title, one per chat that led the run, as get_session "self" gives it).
// --transcript adds any other file by hand. A subagent is in
// <id>/subagents/agent-*.jsonl next to its session's transcript, and its .meta.json says its kind. One of the
// coordinator's whose id a part holds in `subagentIds` did that part, or its phase, in place of a session (D-114): it
// counts in the part as its implementer. Those it started are in the same folder, each with its `parentAgentId`, and
// count in the part too, each by its own kind, as a session's do.
// A review or Critic round run by `claude -p` on an exact model (D-91), or a round of a part's audit by batches run
// so (`a2`, 14, D-115), is a process of its own, in none of those transcripts: its USD, from the run's JSON, come from
// the part's `reviewerUsage` in the state, the entries tagged `cli` (`r2 4.61 USD (claude -p)`), added as declared to
// the reviewer's role, a Critic round's to the Critic's. `claudeP.audits` gives the audits' share apart.
// Node 18 or later, no dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runId } from './state.mjs';

export class UsageError extends Error {}

// USD per million tokens: input, output and cache read (Anthropic's Pricing page, read 2026-12-22;
// the table of prompts/model-data.md, which model-data.test.mjs compares with this one). Matched on
// the model id, most specific first; `opus` and `sonnet` hold for 5.5 and 5.6, `fable` and `mythos`
// for version 5. A cache write costs 1.25 times the input (two times for a one-hour write, which the
// usage splits out). Haiku 5.5 costs five times more when the request's prompt passes 100K tokens.
export const PRICES = [
  ['fable-5-2', { in: 8, out: 40, read: 0.2 }],
  ['mythos-5-2', { in: 8, out: 40, read: 0.2 }],
  ['fable-5-1', { in: 10, out: 50, read: 0.25 }],
  ['mythos-5-1', { in: 10, out: 50, read: 0.25 }],
  ['fable', { in: 10, out: 50, read: 1 }],
  ['mythos', { in: 10, out: 50, read: 1 }],
  ['opus', { in: 4, out: 20, read: 0.2 }],
  ['sonnet', { in: 2, out: 10, read: 0.1 }],
  ['haiku-4-5', { in: 1, out: 5, read: 0.1 }],
  ['haiku', { in: 0.1, out: 0.5, read: 0.01 }],
];
const HAIKU_LONG = { in: 0.5, out: 2.5, read: 0.05 };
const HAIKU_TIER = 100_000;
const CACHE_WRITE = 1.25;
const CACHE_WRITE_HOUR = 2;

export const ROLES = ['coordinator', 'coordinatorSubagents', 'implementer', 'work', 'explorer', 'reviewer', 'critic'];
const HEAD_LINES = 200;

/** The USD of one message's usage on a model; 0 for a model with no price (`<synthetic>`). */
export function messageCost(usage, model) {
  const m = String(model || '').toLowerCase();
  const hit = PRICES.find(([k]) => m.includes(k));
  if (!hit || !usage) return 0;
  const n = (k) => (Number.isFinite(usage[k]) ? usage[k] : 0);
  let p = hit[1];
  if (hit[0] === 'haiku' && n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens') > HAIKU_TIER) p = HAIKU_LONG;
  // A one-hour cache write costs twice the input, a five-minute one 1.25 times: the usage splits them
  // in `cache_creation` (the app writes one-hour caches); without the split, all are five-minute.
  const split = usage.cache_creation && typeof usage.cache_creation === 'object' ? usage.cache_creation : null;
  const hour = split && Number.isFinite(split.ephemeral_1h_input_tokens) ? Math.min(split.ephemeral_1h_input_tokens, n('cache_creation_input_tokens')) : 0;
  const write = CACHE_WRITE * (n('cache_creation_input_tokens') - hour) + CACHE_WRITE_HOUR * hour;
  return (n('input_tokens') * p.in + write * p.in + n('cache_read_input_tokens') * p.read + n('output_tokens') * p.out) / 1e6;
}

/** A subagent's kind, from its .meta.json: critic, reviewer, explorer (baton:explorer) or work. */
export function subagentKind(meta) {
  const type = String(meta?.agentType || '').toLowerCase();
  const desc = String(meta?.description || '').toLowerCase();
  if (/critic/.test(type) || /critic/.test(desc)) return 'critic';
  if (/reviewer/.test(type) || /\breview|\brevis/.test(desc)) return 'reviewer';
  if (/(^|:)explorer$/.test(type)) return 'explorer';
  return 'work';
}

function* lines(file) {
  const text = fs.readFileSync(file, 'utf8');
  for (const l of text.split('\n')) {
    if (!l.trim()) continue;
    try { yield JSON.parse(l); } catch { /* a torn line */ }
  }
}

/** The first `count` lines of a file, read no further than the chunk that ends them: transcripts reach 160 MB. */
function firstLines(file, count) {
  const fd = fs.openSync(file, 'r');
  try {
    const chunks = [];
    for (let seen = 0; seen < count;) {
      const chunk = Buffer.alloc(1 << 18);
      const size = fs.readSync(fd, chunk, 0, chunk.length, null);
      if (!size) break;
      chunks.push(chunk.subarray(0, size));
      for (let i = chunk.indexOf(10); i !== -1 && i < size; i = chunk.indexOf(10, i + 1)) seen += 1;
    }
    return Buffer.concat(chunks).toString('utf8').split('\n').slice(0, count);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * The titles a transcript gave itself (custom-title, agent-name), whether its first lines hold `needle`, and the
 * run whose folder its start names first: `<runs>/<run>/implementer.md` or `brief.md`, before the session's first
 * answer, `runs` being the folder that holds the runs. Null when the start names none. With `everyTitle`, the titles
 * it took after its first lines too: a session renamed, or titled late (scripts/limit.mjs, D-107).
 */
export function transcriptHead(file, needle = null, runs = 'runs', { everyTitle = false } = {}) {
  const titles = new Set();
  const folder = folderOf(runs);
  let named = needle === null;
  let run = null;
  let started = false;
  let n = 0;
  for (const l of everyTitle ? fs.readFileSync(file, 'utf8').split('\n') : firstLines(file, HEAD_LINES)) {
    if (n++ < HEAD_LINES) {
      if (!named && l.includes(needle)) named = true;
      if (l.includes('"type":"assistant"')) started = true;
      if (!started && run === null) run = folder.exec(l)?.[1] ?? null;
    }
    if (!l.includes('"custom-title"') && !l.includes('"agent-name"')) continue;
    try {
      const d = JSON.parse(l);
      if (typeof d.customTitle === 'string') titles.add(d.customTitle);
      if (typeof d.agentName === 'string') titles.add(d.agentName);
    } catch { /* a torn line */ }
  }
  return { titles: [...titles], named, run };
}

/** The sessions' transcripts under the app's projects folder that changed since a time. */
export function candidates(projects, since) {
  const out = [];
  if (!projects || !fs.existsSync(projects)) return out;
  const sinceMs = since ? Date.parse(since) : 0;
  for (const dir of fs.readdirSync(projects, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const folder = path.join(projects, dir.name);
    for (const f of fs.readdirSync(folder, { withFileTypes: true })) {
      if (!f.isFile() || !f.name.endsWith('.jsonl')) continue;
      const file = path.join(folder, f.name);
      if (fs.statSync(file).mtimeMs >= sinceMs) out.push(file);
    }
  }
  return out;
}

// A part's session name, as the start gave it: the state's is the close's session once that one took its place (D-104).
function startName(state, part) {
  try { return runId(String(state.run), { part: part.id }).session; } catch { return null; }
}

/** Whether a transcript with these titles is of the part's session: by its name in the state, its start's, or its title. */
export function titledFor(state, part, titles) {
  return titles.some((t) => t === part?.session?.name || t === startName(state, part) || t.endsWith(` · ${part.id}`));
}

/** The name of the folder that holds the runs, as a brief's path in a start has it. */
export const runsFolder = (state) => (typeof state.runDir === 'string' ? path.basename(path.dirname(state.runDir)) : '') || 'runs';

/** Whether a transcript names the run, and its start no other: a part's id, and a name cut to 12 characters, repeat between runs. */
export const ofRun = (state, head) => head.named && !(state.run && head.run !== null && head.run !== String(state.run));

/**
 * The part a session with no part of its own counts in: one for the close's work (D-104), the current part; a
 * `per-plan` run's one session, the first part. Null for any other, and for another run's: its name holds this
 * run's id, and the plan's title is this run's. The title is compared only when the start names no run folder,
 * since the coordinator shortens it («R1 kit IA» for «R1 — La capa mínima…»).
 */
export function runSession(state, head, parts) {
  const run = String(state.run);
  let run12;
  try { ({ run12 } = runId(run)); } catch { return null; }
  const ours = (name, names, title) => (name === undefined || names.includes(name))
    && (head.run !== null || title === undefined || typeof state.title !== 'string' || title === state.title);
  for (const t of head.titles) {
    const close = /^(?:baton-(.+)-|baton · (.+) · )(?:final|ci|steps|close)$/.exec(t);
    if (close) {
      if (ours(close[1], [run12], close[2])) return state.current ?? parts.at(-1)?.id ?? null;
      continue;
    }
    const plan = state.sessions === 'per-plan' ? /^(?:baton-(.+)|baton · (.+))$/.exec(t) : null;
    if (plan && ours(plan[1], [run, run12], plan[2])) return parts[0]?.id ?? null;
  }
  return null;
}

const SESSION_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The file of a `session.transcript`: a path, or the session's Claude Code id under any project's folder. */
export function transcriptFile(value, projects) {
  if (typeof value !== 'string' || !value) return null;
  if (!SESSION_ID.test(value)) return fs.existsSync(value) ? value : null;
  if (!projects || !fs.existsSync(projects)) return null;
  return fs.readdirSync(projects, { withFileTypes: true })
    .filter((d) => d.isDirectory()).map((d) => path.join(projects, d.name, `${value}.jsonl`)).find((f) => fs.existsSync(f)) ?? null;
}

const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) && c.every((x) => x?.type === 'text') ? c.map((x) => x.text).join('\n') : '');
const START = /^baton · part (\S+) from \S+ [0-9a-f]{40}\b/;
const FIRST = /^(?:Card for part [^\n]*?\. )?You are baton's implementer for part (\S+) of /;

/**
 * What a transcript's line starts: `{ part, text }` for a part's start message, else null. Only a message the
 * session received opens with it: a tool's result, an answer or a summary that quotes one does not.
 */
export function startMessage(d) {
  if (!d || d.isCompactSummary === true) return null;
  let text = ''; // the app marks another session's message `isMeta`: no mark tells it from the person's
  if (d.type === 'user') text = textOf(d.message?.content);
  else if (d.type === 'attachment' && d.attachment?.type === 'queued_command') text = textOf(d.attachment.prompt);
  text = text.replace(/^Another Claude session sent a message:\s*/, '').replace(/^<cross-session-message[^>]*>\s*/, '').trimStart();
  const part = (START.exec(text) ?? FIRST.exec(text))?.[1];
  return part ? { part, text } : null;
}

const folderOf = (runs) => new RegExp(`[\\\\/]${runs.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\\\/]+([^\\\\/"'\`\\s<>]+)[\\\\/]+(?:implementer|brief)\\.md`);

/**
 * The stretches of a transcript, `[{ part, from, ms }]` (its first line and its time): each start message of a part
 * of this run opens that part's. One that names another run's folder, once the session has worked, opens none's
 * (`part` null): from there on the session is that run's. A part begins once: a start repeated further on opens nothing.
 */
export function stretches(rows, state, part) {
  const out = [{ part, from: 0, ms: -Infinity }];
  const ids = new Set((state.parts ?? []).map((p) => p?.id));
  const folder = folderOf(runsFolder(state));
  const begun = new Set();
  let answered = false;
  rows.forEach((d, n) => {
    if (d.type === 'assistant') answered = true;
    const start = startMessage(d);
    if (!start) return;
    const run = folder.exec(start.text)?.[1] ?? null;
    const other = run !== null && state.run && run !== String(state.run);
    if (other ? !answered : !ids.has(start.part) || begun.has(start.part)) return;
    const to = other ? null : start.part;
    if (!other) begun.add(to);
    if (to === out.at(-1).part) return;
    // Before the session's first answer nobody worked: the whole stretch is the part's.
    if (!answered) out.length = 0;
    out.push({ part: to, from: answered ? n : 0, ms: answered ? Date.parse(d.timestamp) : -Infinity });
  });
  return out;
}

/** Which transcripts belong to whom: [{ file, role: 'coordinator'|'implementer', part }]. */
export function findTranscripts(state, { projects = null, coordinatorTitles = [], extra = [] } = {}) {
  const found = [];
  const seen = new Set();
  const add = (file, role, part = null, byHand = false) => {
    const key = path.resolve(file).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ file, role, part, byHand });
  };
  for (const e of extra) add(e.file, e.role, e.part ?? null, Boolean(e.part));
  const parts = Array.isArray(state.parts) ? state.parts : [];
  for (const p of parts) {
    const t = transcriptFile(p?.session?.transcript, projects);
    if (t) add(t, 'implementer', p.id);
  }
  const files = candidates(projects, state.startedAt);
  const run = state.run ? String(state.run) : null;
  for (const file of files) {
    const head = transcriptHead(file, run, runsFolder(state));
    if (!head.titles.length) continue;
    if (head.titles.some((t) => coordinatorTitles.includes(t))) { add(file, 'coordinator'); continue; }
    if (!ofRun(state, head)) continue;
    const part = parts.find((p) => titledFor(state, p, head.titles));
    const id = part ? part.id : runSession(state, head, parts);
    if (id) add(file, 'implementer', id);
  }
  return found;
}

const zero = () => ({ usd: 0, fable: 0, messages: 0, models: {} });
// Fable's family has a limit of its own beside the week's (22, D-115): each role's `fable` is its share of `usd`.
const ofFable = (model) => /fable|mythos/i.test(String(model ?? ''));

/**
 * The cost of a run by role and by part, from the transcripts found. With `only`, a part's id, just the transcripts
 * that hold its work are read, and its entry of `parts` is the one that is whole (scripts/spend.mjs, D-115). `until` ends
 * `coordinatorSinceStart`: when the chat began to lead another run.
 */
export function usage(state, opts = {}) {
  let transcripts = findTranscripts(state, opts);
  if (opts.only) {
    const inChatOf = (Array.isArray(state.parts) ? state.parts : []).find((p) => p?.id === opts.only)?.subagentIds?.length > 0;
    // A session that took several parts is found by its first one: the start of this one is in its text.
    transcripts = transcripts.filter((t) => (t.role === 'coordinator' ? inChatOf : t.part === opts.only || fs.readFileSync(t.file).includes(`part ${opts.only} `)));
  }
  const roles = Object.fromEntries(ROLES.map((r) => [r, zero()]));
  const parts = {};
  const ids = new Set();
  // A chat may have led other runs before this one, and after it: what it spent on this one is apart (22, D-115).
  let sinceStart = 0;
  const count = (bucket, d, chat = false) => {
    const m = d.message || {};
    if (d.type !== 'assistant' || !m.usage || !m.id || ids.has(m.id)) return;
    ids.add(m.id);
    const usd = messageCost(m.usage, m.model);
    if (chat && !(Date.parse(d.timestamp) < Date.parse(state.startedAt)) && !(Date.parse(d.timestamp) >= Date.parse(opts.until))) sinceStart += usd;
    for (const b of bucket) {
      b.usd += usd;
      if (ofFable(m.model)) b.fable += usd;
      b.messages += 1;
      if (m.model) b.models[m.model] = (b.models[m.model] || 0) + 1;
    }
  };
  const partBucket = (id, role) => {
    if (!parts[id]) parts[id] = { transcripts: 0, ...Object.fromEntries(['implementer', 'work', 'explorer', 'reviewer', 'critic'].map((r) => [r, zero()])) };
    return parts[id][role];
  };
  // Main transcripts first, so a message copied into a subagent's file counts for its own session.
  for (const t of transcripts) {
    const rows = [...lines(t.file)];
    // The coordinator's, and a file given by hand for a part, are whole.
    t.stretches = t.role === 'coordinator' || t.byHand ? [{ part: t.part, from: 0, ms: -Infinity }] : stretches(rows, state, t.part);
    for (const id of new Set(t.stretches.map((x) => x.part).filter(Boolean))) {
      partBucket(id, 'implementer');
      parts[id].transcripts += 1;
    }
    t.stretches.forEach((x, n) => {
      if (t.role !== 'coordinator' && t.part && !x.part) return; // another run's
      const into = t.role === 'coordinator' ? [roles.coordinator] : [roles.implementer, ...(x.part ? [partBucket(x.part, 'implementer')] : [])];
      for (const d of rows.slice(x.from, t.stretches[n + 1]?.from)) count(into, d, t.role === 'coordinator');
    });
  }
  const inChat = new Map((Array.isArray(state.parts) ? state.parts : []).flatMap((p) => (Array.isArray(p?.subagentIds) ? p.subagentIds : []).map((id) => [String(id).replace(/^agent-/, ''), p.id])));
  const doneInChat = new Set();
  const metaOf = (dir, id) => { try { return JSON.parse(fs.readFileSync(path.join(dir, `agent-${id}.meta.json`), 'utf8')); } catch { return {}; /* no meta: work */ } };
  /** The part that a subagent of the coordinator's works for: its own, or that of the one that started it. */
  const partInChat = (dir, id) => {
    for (let at = id, seen = new Set(); at && !seen.has(at); at = String(metaOf(dir, at).parentAgentId ?? '').replace(/^agent-/, '')) {
      if (inChat.has(at)) return inChat.get(at);
      seen.add(at);
    }
    return undefined;
  };
  for (const t of transcripts) {
    const dir = path.join(path.dirname(t.file), path.basename(t.file, '.jsonl'), 'subagents');
    if (!fs.existsSync(dir)) continue;
    // A part's own first, so a message copied into one that it started counts for it.
    const own = (f) => inChat.has(f.replace(/^agent-|\.jsonl$/g, ''));
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.jsonl')).sort((a, b) => own(b) - own(a) || (a < b ? -1 : 1))) {
      const id = f.replace(/^agent-|\.jsonl$/g, '');
      const ofPart = t.role === 'coordinator' ? partInChat(dir, id) : undefined;
      const kind = ofPart && own(f) ? 'implementer' : t.role === 'coordinator' && !ofPart ? 'coordinatorSubagents' : subagentKind(metaOf(dir, id));
      const rows = [...lines(path.join(dir, f))];
      if (ofPart) {
        doneInChat.add(ofPart);
        for (const d of rows) count([roles[kind], partBucket(ofPart, kind)], d);
        continue;
      }
      // A subagent is of the part at work when it started.
      const at = Date.parse(rows.find((d) => d.timestamp)?.timestamp ?? '');
      const { part } = t.stretches.findLast((x) => x.ms <= at) ?? t.stretches[0];
      if (t.part && !part) continue;
      const into = [roles[kind], ...(part && kind !== 'coordinatorSubagents' ? [partBucket(part, kind)] : [])];
      for (const d of rows) count(into, d, kind === 'coordinatorSubagents');
    }
  }
  // The rounds run by `claude -p` (D-91): their USD as the part's result declared them, never in a transcript.
  const cli = { usd: 0, rounds: [], unmeasured: [], audits: { usd: 0, rounds: [] } };
  for (const p of Array.isArray(state.parts) ? state.parts : []) {
    for (const e of Array.isArray(p?.reviewerUsage) ? p.reviewerUsage : []) {
      if (!e || e.cli !== true) continue;
      const name = `${p.id} ${e.round}`;
      if (!Number.isFinite(e.usd)) { cli.unmeasured.push(name); continue; }
      const kind = String(e.round).startsWith('c') ? 'critic' : 'reviewer';
      // Its JSON gives no model here: the row's says whose limit it spent.
      const row = kind === 'critic' ? p.critic : p.reviewer;
      for (const b of [roles[kind], partBucket(p.id, kind)]) { b.usd += e.usd; if (ofFable(row?.model)) b.fable += e.usd; }
      cli.usd += e.usd;
      cli.rounds.push(name);
      if (String(e.round).startsWith('a')) { cli.audits.usd += e.usd; cli.audits.rounds.push(name); }
    }
  }
  const round = (b) => ({ ...b, usd: Math.round(b.usd * 100) / 100, fable: Math.round(b.fable * 100) / 100 });
  const missing = (Array.isArray(state.parts) ? state.parts : [])
    .filter((p) => p && p.status !== 'pending' && !(parts[p.id]?.transcripts) && !doneInChat.has(p.id))
    .map((p) => p.id);
  const total = Object.values(roles).reduce((s, b) => s + b.usd, 0);
  return {
    prices: 'prompts/model-data.md, official prices read 2026-12-22; equivalent API price, not what a subscription paid',
    total: Math.round(total * 100) / 100,
    roles: Object.fromEntries(Object.entries(roles).map(([k, b]) => [k, round(b)])),
    parts: Object.fromEntries(Object.entries(parts).map(([id, p]) => [id, { transcripts: p.transcripts, ...Object.fromEntries(Object.entries(p).filter(([k]) => k !== 'transcripts').map(([k, b]) => [k, round(b)])) }])),
    transcripts: transcripts.flatMap((t) => [...new Set(t.stretches.map((x) => x.part))].map((part) => ({ role: t.role, part, file: t.file }))),
    coordinatorFound: transcripts.some((t) => t.role === 'coordinator'),
    coordinatorSinceStart: Math.round(sinceStart * 100) / 100,
    partsWithoutTranscript: missing,
    claudeP: { usd: Math.round(cli.usd * 100) / 100, rounds: cli.rounds, unmeasured: cli.unmeasured, audits: { usd: Math.round(cli.audits.usd * 100) / 100, rounds: cli.audits.rounds } },
  };
}

const USAGE = 'usage: node usage.mjs <state.json> --projects <dir> [--coordinator-title <title> ...] [--transcript <role>[:<part>]=<file.jsonl> ...]';

export function main(argv) {
  try {
    const [stateFile, ...rest] = argv;
    if (!stateFile) throw new UsageError(USAGE);
    const opts = { projects: null, coordinatorTitles: [], extra: [] };
    for (let i = 0; i < rest.length; i += 2) {
      const [k, v] = [rest[i], rest[i + 1]];
      if (v === undefined) throw new UsageError(`${k} needs a value\n${USAGE}`);
      if (k === '--projects') opts.projects = v;
      else if (k === '--coordinator-title') opts.coordinatorTitles.push(v);
      else if (k === '--transcript') {
        const m = /^(coordinator|implementer)(?::([^=]+))?=(.+)$/.exec(v);
        if (!m || !fs.existsSync(m[3])) throw new UsageError(`--transcript wants <coordinator|implementer>[:<part>]=<an existing file>; got ${v}`);
        opts.extra.push({ role: m[1], part: m[2] ?? null, file: m[3] });
      } else throw new UsageError(`unknown option ${k}\n${USAGE}`);
    }
    if (!fs.existsSync(stateFile)) throw new UsageError(`${stateFile} does not exist`);
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    process.stdout.write(`${JSON.stringify(usage(state, opts), null, 1)}\n`);
    return 0;
  } catch (e) {
    process.stderr.write(`${e instanceof UsageError ? e.message : e.stack || e}\n`);
    return e instanceof UsageError ? 2 : 1;
  }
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
