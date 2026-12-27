#!/usr/bin/env node
// A review or Critic round on a row's exact model: by the Agent tool, checked (D-110), or by `claude -p`
// (proposals 24, 32, 38 and 41, D-91).
//
//   node cli-review.mjs subagent <agent id | its .jsonl> --model <id> [--effort <effort>] [--out <round>.md] [--projects <dir>]
//   node cli-review.mjs calls <state.json> --part <id> [--session <id>] [--projects <dir>]
//   node cli-review.mjs worker <state.json> [--session <id>] [--projects <dir>]
//   node cli-review.mjs check <round>.json --model <id> [--effort <effort>] [--out <round>.md] [--projects <dir>]
//   node cli-review.mjs agent <baton's root>/agents/reviewer.md --out <run folder>/reviewer-agent.json
//
// `subagent` reads the transcript of a round run by the Agent tool, found by the agent's id in the tool's result
// (<projects>/<folder>/<session>/subagents/agent-<id>.jsonl), and exits 0 only when the round can be taken: its answer
// opens with a verdict line, its `Model:` line is the row's id, every answer the transcript holds is of that model
// (Claude Code may go on with another when a filter of the model stops a request), and each request had the row's
// effort. Then it writes the answer to --out as `check` does: from the transcript, since the tool's result gives it
// indented, or not at all. A round that a usage limit stopped exits 1 with the limit's words in `limit`. One whose
// subagent has not ended exits 3, with what it is on in `atWork`: wait and check again. When its transcript has been
// quiet too long (10 minutes after a turn it closed with no verdict, else 20), it exits 4: one message to the
// subagent, before the round is taken as lost. One that waits for a subagent of its own is as quiet as that one (D-114).
// It exits 4 at once when the process of its chat started after its last line: it died with the one before, the app closed
// say. Neither writes anything.
// `calls` says whether the call of the subagent that does a part, or its phase's work, went out when the state has no id
// of it (`subagent.id` null, D-114): a compaction may have hidden it from the chat, and a second one would commit beside
// the first. It lists the subagents that this chat ($CLAUDE_CODE_SESSION_ID, or --session) launched since `subagent.at`
// and no part holds; never one that a subagent started. Exit 0, with `calls` and what to do in `next`; 2, when it
// could not look.
// `worker` settles the pause worker's call that the state awaits (`pauseWorker.call`, D-114), its id looked for the same
// way when it is null, and says what to do in `next`: 0, answered, with the `answer`; 3, at work; 1, the call is made
// again, or a usage limit cut it (`limit`); 2, when it could not look.
// `check` reads the JSON that `claude -p --output-format json` wrote at its end, and the run's own transcript
// (<projects>/<folder>/<session_id>.jsonl; by default the projects folder of $CLAUDE_CONFIG_DIR, else of
// ~/.claude), and exits 0 only when the round can
// be taken: the JSON is not empty and parses, the run ended as a success, its answer opens with a verdict line,
// its `Model:` line is the row's id, `modelUsage` names that id and no other model, and the effort the transcript
// recorded (`output_config.effort`) is the row's, when the transcript holds one. Then it writes the answer,
// verbatim, to --out (never over a file that exists): the round's review file. It prints what it found as
// JSON (verdict, model line, models, USD, effort, time, the tool calls denied) and, on exit 1, the problems,
// writing nothing.
// `agent` writes the reviewer's definition for `--agents` from agents/reviewer.md: its description, its body as
// the prompt and its tools, and no `model` or `effort`, so the command's --model and --effort are the only ones.
// Node 18 or later, no dependencies.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { messageCost } from './usage.mjs';

export class UsageError extends Error {}

export const AGENT_NAME = 'baton-reviewer';
const VERDICT_RE = /^(?:Verdict|Veredicto):\s*(OK|NO|BLOCKED|PASS|FAIL)\s*$/i;
const MODEL_RE = /^Model:\s*(\S+)\s*$/i;

/** The first line of the answer that is not blank, and the `Model:` line after it. */
function answerHead(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const v = lines.length ? VERDICT_RE.exec(lines[0]) : null;
  const m = lines.length > 1 ? MODEL_RE.exec(lines[1]) : null;
  return { verdict: v ? v[1].toUpperCase() : null, modelLine: m ? m[1] : null };
}

const rowsOf = (text) => String(text).split('\n').flatMap((l) => {
  if (!l.trim()) return [];
  try { return [JSON.parse(l)]; } catch { return []; /* a torn line */ }
});

const mtime = (file) => fs.statSync(file).mtimeMs;

/** What the app keeps of a subagent beside its transcript, its type and the one that started it among it; {} without it. */
function metaOf(folder, id) {
  try { return JSON.parse(fs.readFileSync(path.join(folder, `agent-${id}.meta.json`), 'utf8')); } catch { return {}; }
}

/** The last time that a subagent's transcript, or that of one it started, was written: a call to one of its own writes nothing in its own until it returns. */
function lastWritten(file) {
  const [folder, bare] = [path.dirname(file), (name) => String(name ?? '').replace(/^agent-|\.jsonl$/g, '')];
  const started = fs.readdirSync(folder).filter((n) => /^agent-.+\.jsonl$/.test(n) && bare(metaOf(folder, bare(n)).parentAgentId) === bare(path.basename(file)));
  return Math.max(mtime(file), ...started.map((n) => mtime(path.join(folder, n))));
}

/** The transcript of the subagent `ref`: a .jsonl as given, or an agent's id looked for in every session's folder (the latest, when a fork copied it); null when there is none. */
export function subagentFile(ref, projects) {
  if (/\.jsonl$/.test(ref)) return fs.existsSync(ref) ? ref : null;
  if (!projects || !fs.existsSync(projects)) return null;
  return copiesOf(`agent-${ref.replace(/^agent-/, '')}.jsonl`, projects).sort((a, b) => mtime(b) - mtime(a))[0] ?? null;
}

/** Every session's file of that name: a fork of a chat copies its subagents' transcripts. */
function copiesOf(name, projects) {
  const dirs = (at) => fs.readdirSync(at, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(at, d.name));
  return dirs(projects).flatMap(dirs).map((session) => path.join(session, 'subagents', name)).filter((f) => fs.existsSync(f));
}

/**
 * Minutes with no new line in its transcript after which a subagent that has not ended is sent a message (D-110). On a
 * call: of 630 `baton:reviewer` transcripts, none was quiet for more than 13.6 between a call and its result. In a turn
 * it closed with no verdict, to wait for a command in the background: the 11 that did it had their command over within 8.2.
 */
export const QUIET_MINUTES = { call: 20, closed: 10 };
const CLOSED = 'a turn it closed with no verdict';
/** What the app answers for a command that goes on in the background, and for a monitor: its id. */
const LEFT_RE = /(?:^|\n)(?:Command running in background with ID: |Command (?:was moved to|did not complete within its [^\n]{1,20} timeout and was moved to) the background \(ID: |Monitor started \(task )(\w+)/;

/** The minutes since a transcript's last line: the later of its last timestamp and the file's own time. */
export function silentMinutes(transcript, fileTime = 0, now = Date.now()) {
  const times = rowsOf(transcript).map((d) => Date.parse(d.timestamp)).filter(Number.isFinite);
  return Math.max(0, Math.round((now - times.reduce((a, b) => Math.max(a, b), fileTime)) / 6e4));
}

/**
 * Whether the process of its chat started after a subagent's last line, so it died with the one before: Claude Code keeps
 * a file for each process at work, `<config>/sessions/<pid>.json`, with its session and its start. In doubt it is alive,
 * and only its silence tells: with no such file, with a start later than now (the clock went back), or with a copy of it
 * in a fork's folder, while one of the chats that hold it has an earlier process.
 */
function diedWithItsChat(file, projects) {
  const folder = path.join(path.dirname(projects), 'sessions');
  const holders = new Set([file, ...copiesOf(path.basename(file), projects)].map((f) => path.basename(path.dirname(path.dirname(f)))));
  const starts = (fs.existsSync(folder) ? fs.readdirSync(folder) : []).filter((n) => n.endsWith('.json')).flatMap((n) => {
    try { const d = JSON.parse(fs.readFileSync(path.join(folder, n), 'utf8')); return holders.has(d.sessionId) && d.startedAt <= Date.now() && process.kill(d.pid, 0) ? [d.startedAt] : []; } catch { return []; /* torn, or of a process that is gone */ }
  });
  return starts.length > 0 && Math.min(...starts) > lastWritten(file);
}

/** `checkSubagent` of a transcript on disk, with how long it has been silent. */
const readSubagent = (file, projects, row) => {
  const text = fs.readFileSync(file, 'utf8');
  return checkSubagent(text, { ...row, silent: silentMinutes(text, lastWritten(file)), died: diedWithItsChat(file, projects) });
};

/**
 * Checks the transcript of a round run by the Agent tool against the row (D-110): the fields of `checkRun`, with
 * `answers` per model, `limit` and `atWork`. A subagent has ended when it handed its answer back, when its last
 * answer closed the turn, or when the app wrote an error or an interruption in its place; and a message sent to it
 * after that has it at work again (D-114), its last hand-back still its answer. Until then `atWork` says
 * what it is on, and nothing else is judged; `quiet` in it, that it has been quiet for QUIET_MINUTES, or that it `died`
 * with its chat's process; `background`, the commands of its own that still ran when it closed its turn, whose end opens
 * its next one (D-114). `cut`: the app stopped it, so its last words are no answer.
 */
export function checkSubagent(transcript, { model, effort = null, silent = 0, died = false, closedFor = QUIET_MINUTES.closed } = {}) {
  if (!model) throw new UsageError('subagent needs --model <the row\'s model id>');
  const problems = [];
  const answers = new Map(); // a message's id → its model: one answer is a line per block
  const efforts = new Set();
  const calls = new Map(); // a tool call's id → its tool and command, for the denied ones
  const out = { ok: false, problems, verdict: null, modelLine: null, models: [], answers: {}, usd: null, effort: null, limit: null, atWork: null, denials: [], cut: false, text: null };
  let on = 'its first answer'; // what a subagent that has not ended is on; null once it has
  let cut = false; // the app wrote an error or an interruption in the answer's place
  let handback = null;
  let back = false; // handed back, and nothing sent to it since
  const left = new Set(); // its commands and monitors in the background, until the notice of their end
  let last = { id: null, text: '' };
  let usd = 0;
  for (const d of rowsOf(transcript)) {
    if (d.type === 'api-request' && typeof d.params?.output_config?.effort === 'string') efforts.add(d.params.output_config.effort);
    const blocks = Array.isArray(d.message?.content) ? d.message.content : [];
    if (d.type === 'user' && d.toolDenialKind) for (const b of blocks) if (calls.has(b.tool_use_id)) out.denials.push(calls.get(b.tool_use_id));
    for (const b of blocks) if (b.type === 'tool_result') left.add(LEFT_RE.exec(typeof b.content === 'string' ? b.content : (b.content ?? []).map((x) => x.text ?? '').join('\n'))?.[1]);
    const told = JSON.stringify((d.type === 'user' && (typeof d.message?.content === 'string' ? d.message.content : blocks.filter((b) => b.type === 'text'))) || d.attachment?.prompt || '');
    for (const [note] of told.matchAll(/<task-notification>.*?<\/task-notification>/g)) if (note.includes('<status>')) left.delete(/<task-id>(\w+)/.exec(note)?.[1]);
    left.delete(undefined);
    if (d.type === 'user' && blocks.some((b) => b.type === 'text' && /^\[Request interrupted/.test(b.text))) [on, cut] = [null, true];
    else if (d.type === 'user' && on === null && (typeof d.message?.content === 'string' || blocks.some((b) => b.type === 'text'))) [on, cut, back] = ['its next answer', false, false];
    if (d.type !== 'assistant') continue;
    const said = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (d.message.model === '<synthetic>') {
      // What the app writes in the model's place: an error, a limit reached among them.
      out.limit = d.error === 'rate_limit' ? said || 'a usage limit was reached' : out.limit;
      [on, cut] = [null, true];
      continue;
    }
    out.limit = null;
    if (!answers.has(d.message.id)) {
      answers.set(d.message.id, d.message.model);
      usd += messageCost(d.message.usage, d.message.model);
    }
    // A line of an answer still being written has no stop_reason, or `tool_use` when a call follows.
    const stop = d.message.stop_reason;
    on = back || (stop && stop !== 'tool_use') ? null : 'its next answer';
    cut = false;
    if (said) last = { id: d.message.id, text: last.id === d.message.id ? last.text + said : said };
    for (const b of blocks) {
      if (b.type !== 'tool_use') continue;
      calls.set(b.id, `${b.name}${b.input?.command ? `: ${b.input.command}` : ''}`);
      on = calls.get(b.id);
      if (b.name === 'TaskStop') left.delete(b.input?.task_id);
      if (b.name === 'SubagentHandback' && typeof b.input?.message === 'string') [handback, back, on] = [b.input.message, true, null];
    }
  }
  for (const m of answers.values()) out.answers[m] = (out.answers[m] || 0) + 1;
  out.models = Object.keys(out.answers);
  out.usd = answers.size ? Math.round(usd * 1e4) / 1e4 : null;
  out.effort = efforts.size ? [...efforts].join(', ') : null;
  out.text = handback ?? last.text;
  out.cut = cut && handback === null;
  const head = answerHead(out.text);
  // A turn closed with no verdict may go on: a subagent waits so for a command it left in the background.
  // So does one resumed after its hand-back, while that command runs.
  const waits = !on && !cut && !back && left.size > 0 && !answerHead(last.text).verdict;
  const closed = waits || (!on && !cut && handback === null && !head.verdict);
  if (closed) on = CLOSED;
  const quiet = died || silent >= (closed ? closedFor : QUIET_MINUTES.call);
  if (on && !(quiet && head.verdict)) {
    out.atWork = { on, silentMinutes: silent, quiet, ...(waits ? { background: [...left] } : {}) };
    problems.push(quiet
      ? `${died ? 'its chat\'s process started again after its last line, so it stopped with the one before' : `quiet for ${silent} min`}, on ${on}: send it one message by its id and wait again; quiet after that message too, the round is not taken ("By the Agent tool" in implementer.md)`
      : `still at work, on ${on}, its transcript's last line ${silent} min ago: wait and check again; this is no failed round`);
    return out;
  }
  Object.assign(out, head);
  if (out.limit) problems.push(`a usage limit stopped the round: «${out.limit}». It is not run again: at Fable's own limit the line's reserve takes the round, or it is asked with none ("Fable's limit" in implementer.md); the account's pauses the part`);
  if (!out.verdict) problems.push('the answer has no verdict: its first line is not «Verdict: OK|NO|BLOCKED|PASS|FAIL»');
  if (out.modelLine !== model) problems.push(`the answer's Model: line is ${out.modelLine ?? 'missing'}, not the row's ${model}`);
  if (!answers.size) problems.push('the transcript holds no answer of any model');
  else if (out.models.some((m) => m !== model)) problems.push(`${out.models.filter((m) => m !== model).map((m) => `${out.answers[m]} of the round's ${answers.size} answers are of ${m}`).join(', ')}, not of the row's ${model}`);
  if (effort && efforts.size && [...efforts].some((e) => e !== effort)) problems.push(`the round's effort was ${out.effort}, not the row's ${effort}`);
  out.ok = problems.length === 0;
  return out;
}

/** The efforts a run's transcript recorded, from its session id; null when the transcript is not found. */
export function transcriptEfforts(sessionId, projects) {
  if (!sessionId || !projects || !fs.existsSync(projects)) return null;
  for (const dir of fs.readdirSync(projects, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const file = path.join(projects, dir.name, `${sessionId}.jsonl`);
    if (!fs.existsSync(file)) continue;
    // Each request the run made is an `api-request` line, its `params` as sent: the effort in `output_config`.
    const efforts = new Set();
    for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!l.includes('"api-request"')) continue;
      try {
        const d = JSON.parse(l);
        const e = d.type === 'api-request' ? d.params?.output_config?.effort : undefined;
        if (typeof e === 'string') efforts.add(e);
      } catch { /* a torn line */ }
    }
    return { file, efforts: [...efforts] };
  }
  return null;
}

/** Checks one run's JSON against the row: `{ ok, problems, ... }`; the answer's text is in `text`. */
export function checkRun(jsonText, { model, effort = null, projects = null } = {}) {
  const problems = [];
  const out = { ok: false, problems, verdict: null, modelLine: null, models: [], usd: null, effort: null, durationMs: null, sessionId: null, denials: [], text: null };
  if (!model) throw new UsageError('check needs --model <the row\'s model id>');
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    problems.push('the JSON is empty: the process ended without writing it, or was killed at the limit');
    return out;
  }
  let j;
  try { j = JSON.parse(jsonText); } catch (e) {
    problems.push(`the JSON does not parse: ${e.message}`);
    return out;
  }
  out.usd = Number.isFinite(j.total_cost_usd) ? j.total_cost_usd : null;
  out.durationMs = Number.isFinite(j.duration_ms) ? j.duration_ms : null;
  out.sessionId = typeof j.session_id === 'string' ? j.session_id : null;
  out.models = j.modelUsage && typeof j.modelUsage === 'object' ? Object.keys(j.modelUsage) : [];
  out.denials = Array.isArray(j.permission_denials)
    ? j.permission_denials.map((d) => `${d.tool_name}${d.tool_input?.command ? `: ${d.tool_input.command}` : ''}`)
    : [];
  if (j.is_error === true || (j.subtype && j.subtype !== 'success')) problems.push(`the run ended as ${j.subtype || 'an error'}${j.api_error_status ? ` (${j.api_error_status})` : ''}`);
  const text = typeof j.result === 'string' ? j.result : '';
  out.text = text;
  const head = answerHead(text);
  out.verdict = head.verdict;
  out.modelLine = head.modelLine;
  if (!head.verdict) problems.push('the answer has no verdict: its first line is not «Verdict: OK|NO|BLOCKED|PASS|FAIL»');
  if (head.modelLine !== model) problems.push(`the answer's Model: line is ${head.modelLine ?? 'missing'}, not the row's ${model}`);
  if (!out.models.includes(model)) problems.push(`modelUsage names ${out.models.join(', ') || 'no model'}, not the row's ${model}`);
  else if (out.models.length > 1) problems.push(`modelUsage names other models too: ${out.models.filter((m) => m !== model).join(', ')}`);
  const t = transcriptEfforts(out.sessionId, projects);
  if (t) {
    out.effort = t.efforts.length ? t.efforts.join(', ') : null;
    if (effort && t.efforts.length && (t.efforts.length > 1 || t.efforts[0] !== effort)) problems.push(`the run's effort was ${t.efforts.join(', ')}, not the row's ${effort}`);
  }
  out.ok = problems.length === 0;
  return out;
}

/** The reviewer's definition for `--agents`, from agents/reviewer.md, with no model and no effort. */
export function agentDefinition(markdown) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(String(markdown));
  if (!m) throw new UsageError('agents/reviewer.md has no frontmatter');
  const front = m[1].split(/\r?\n/);
  const field = (name) => {
    const i = front.findIndex((l) => l.startsWith(`${name}:`));
    if (i < 0) return null;
    const value = front[i].slice(name.length + 1).trim();
    if (!/^[>|][-+]?$/.test(value)) return value;
    const block = [];
    for (let k = i + 1; k < front.length && /^\s+\S/.test(front[k]); k++) block.push(front[k].trim());
    return block.join(value.startsWith('>') ? ' ' : '\n');
  };
  const list = (v) => (v ? v.split(',').map((x) => x.trim()).filter(Boolean) : undefined);
  const description = field('description');
  const prompt = m[2].trim();
  if (!description || !prompt) throw new UsageError('agents/reviewer.md needs a description and a body');
  const def = { description, prompt };
  const tools = list(field('tools'));
  const disallowed = list(field('disallowedTools'));
  if (tools) def.tools = tools;
  if (disallowed) def.disallowedTools = disallowed;
  return { [AGENT_NAME]: def };
}

/** The pause worker's agent, and what this chat launches that is never a part's work. */
const WORKER = 'baton:worker';
const NO_PART = [WORKER, 'baton:explorer', 'Explore'];

/**
 * The subagents that `session`, this chat, launched since `at`, that no part holds and whose type `takes` accepts, the
 * latest first: `[{ id, at, type, description }]`. A chat keeps its id when the app opens again.
 */
function launchedSince(state, at, takes, { projects, session }) {
  if (!session) throw new UsageError('which chat is this? CLAUDE_CODE_SESSION_ID is not set: give --session');
  // Of a chat with no transcript here, «none» would say that the call never went out.
  // A chat that changed its folder has one in each.
  const own = projects && fs.existsSync(projects) ? fs.readdirSync(projects).map((d) => path.join(projects, d, session)).filter((dir) => fs.existsSync(`${dir}.jsonl`)) : [];
  if (!own.length) throw new UsageError(`no transcript of this chat, ${session}, under ${projects}`);
  const since = Date.parse(at);
  const held = new Set((Array.isArray(state.parts) ? state.parts : []).flatMap((p) => p?.subagentIds ?? []).map((id) => String(id).replace(/^agent-/, '')));
  const calls = [];
  for (const [folder, name] of own.map((dir) => path.join(dir, 'subagents')).flatMap((dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).map((n) => [dir, n]) : []))) {
    const id = /^agent-(.+)\.jsonl$/.exec(name)?.[1];
    // A file not touched since then holds nothing later.
    if (!id || held.has(id) || mtime(path.join(folder, name)) < since) continue;
    const first = rowsOf(fs.readFileSync(path.join(folder, name), 'utf8')).find((d) => Number.isFinite(Date.parse(d.timestamp)));
    if (!first || Date.parse(first.timestamp) < since) continue;
    const meta = metaOf(folder, id);
    // One with a parent is a subagent's own: a reviewer, say.
    if (!takes(meta.agentType) || meta.parentAgentId || meta.spawnDepth > 1) continue;
    calls.push({ id, at: first.timestamp, type: meta.agentType ?? null, description: meta.description ?? null });
  }
  return calls.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/**
 * The calls that may be the subagent of `partId` whose id the state lacks (D-114):
 * `{ part, step, since, session, calls, next }`.
 */
export function callsOf(state, partId, { projects, session = null }) {
  const part = (Array.isArray(state?.parts) ? state.parts : []).find((p) => p?.id === partId);
  if (!part) throw new UsageError(`part "${partId}" is not in the state`);
  const sub = part.subagent;
  if (!sub) throw new UsageError(`part ${partId} has no subagent in the state`);
  const said = { part: partId, step: sub.step, since: sub.at, session };
  if (sub.id) return { ...said, calls: [], next: `the state has its id, ${sub.id}: nothing to look for` };
  const calls = launchedSince(state, sub.at, (type) => !NO_PART.includes(type), { projects, session });
  return {
    ...said, calls,
    next: calls.length
      ? `its call went out: STATE "subagent": { "id": "${calls[0].id}" }${calls.length > 1 ? `, or another of these when its type and words are that work's and those are not` : ''}, then go on as for one with its id ("After a cut" in subagent.md). It is not made again`
      : `no subagent was launched since ${sub.at}: the call never went out, and is made now`,
  };
}

/**
 * What became of the pause worker's call that the state awaits (D-114): `{ id, at, part, for, answer, atWork, limit, next }`,
 * with one thing to do in `next`. An answer already given, in whatever words, is never asked for again. One that closed its
 * turn with a command of its own in the background goes on when that ends: at work, for as long as a call.
 */
export function workerOf(state, { projects, session = null }) {
  const call = state?.pauseWorker?.call;
  if (!call) throw new UsageError('no call of the pause worker is awaited in the state ("pauseWorker.call")');
  const calls = call.id ? [] : launchedSince(state, call.at, (type) => type === WORKER, { projects, session });
  const id = call.id ?? calls[0]?.id ?? null;
  const said = { ...call, id, answer: null, atWork: null, limit: null };
  // Another run of this chat has its own.
  if (calls.length > 1) return { ...said, id: null, calls, next: `${calls.length} workers were launched since ${call.at}, and one may be another run's: STATE "set": { "pauseWorker.call.id": "<the one whose words are this work's>" }, and this command again` };
  if (!id) return { ...said, next: `no worker was launched since ${call.at}: the call never went out, and is made now, with the state as it is` };
  const again = `"set": { "pauseWorker.call": { "id": null, "at": "$now", "part": ${JSON.stringify(call.part ?? null)}, "for": <the same>, "replaces": "${id}" } }, and the call, its prompt ending "Another worker left this work half way: look first at what is done, and run nothing again that already ran."`;
  const file = subagentFile(id, projects);
  if (!file) return { ...said, next: `${id} has no transcript here, so the call is made again: STATE ${again}` };
  const { text, atWork, limit, cut } = readSubagent(file, projects, { model: state.pauseWorker.model, closedFor: QUIET_MINUTES.call });
  if (text && !cut && (!atWork || (atWork.on === CLOSED && !atWork.background))) return { ...said, answer: text, next: 'answered: it is decided in this turn, and what "for" names goes on. That write has "set": { "pauseWorker.call": null } and gives the resources back. In a run paused, at «continúa»' };
  if (limit) return { ...said, limit, next: `a usage limit cut it: "After a cut" in subagent.md decides the limit, and once it is past the call is made again: STATE ${again}` };
  if (atWork && !atWork.quiet) return { ...said, atWork, next: `at work: nothing is done for it, and nothing goes to the part that waits${call.id ? '' : `; STATE "set": { "pauseWorker.call.id": "${id}" }`}` };
  return { ...said, atWork, next: `it stopped with no answer: TaskStop with its id, then the call is made again: STATE ${again}` };
}

const USAGE = 'usage: node cli-review.mjs subagent <agent id | its .jsonl> --model <id> [--effort <effort>] [--out <round>.md] [--projects <dir>]\n'
  + '       node cli-review.mjs calls <state.json> --part <id> [--session <id>] [--projects <dir>]\n'
  + '       node cli-review.mjs worker <state.json> [--session <id>] [--projects <dir>]\n'
  + '       node cli-review.mjs check <round>.json --model <id> [--effort <effort>] [--out <round>.md] [--projects <dir>]\n'
  + '       node cli-review.mjs agent <baton\'s root>/agents/reviewer.md --out <run folder>/reviewer-agent.json';

function options(rest, allowed) {
  const o = {};
  for (let i = 0; i < rest.length; i += 2) {
    const [k, v] = [rest[i], rest[i + 1]];
    if (!allowed.includes(k)) throw new UsageError(`unknown option ${k}\n${USAGE}`);
    if (v === undefined) throw new UsageError(`${k} needs a value\n${USAGE}`);
    o[k.slice(2)] = v;
  }
  return o;
}

export function main(argv) {
  try {
    const [cmd, file, ...rest] = argv;
    if (!cmd || !file) throw new UsageError(USAGE);
    const projectsOf = (o) => o.projects ?? path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
    if (cmd === 'calls' || cmd === 'worker') {
      const o = options(rest, [...(cmd === 'calls' ? ['--part'] : []), '--session', '--projects']);
      if (cmd === 'calls' && !o.part) throw new UsageError(`calls needs --part\n${USAGE}`);
      if (!fs.existsSync(file)) throw new UsageError(`${file} does not exist`);
      let state;
      try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new UsageError(`${file} is not JSON: ${e.message}`); }
      const where = { projects: projectsOf(o), session: o.session ?? process.env.CLAUDE_CODE_SESSION_ID ?? null };
      const r = cmd === 'calls' ? callsOf(state, o.part, where) : workerOf(state, where);
      process.stdout.write(`${JSON.stringify(r, null, 1)}\n`);
      return cmd === 'calls' || r.answer ? 0 : r.atWork && !r.atWork.quiet ? 3 : 1;
    }
    if (cmd === 'check' || cmd === 'subagent') {
      const o = options(rest, ['--model', '--effort', '--out', '--projects']);
      const projects = projectsOf(o);
      const source = cmd === 'check' ? file : subagentFile(file, projects);
      if (!source) throw new UsageError(`no transcript of the subagent ${file} under ${projects}: give the path of its .jsonl`);
      if (!fs.existsSync(source)) throw new UsageError(`${source} does not exist`);
      if (o.out && fs.existsSync(o.out)) throw new UsageError(`${o.out} exists: a review file is never written over`);
      const row = { model: o.model, effort: o.effort ?? null };
      const r = cmd === 'check' ? checkRun(fs.readFileSync(source, 'utf8'), { ...row, projects }) : { transcript: source, ...readSubagent(source, projects, row) };
      const { text, ...shown } = r;
      if (r.ok && o.out) fs.writeFileSync(o.out, text.endsWith('\n') ? text : `${text}\n`, { flag: 'wx' });
      process.stdout.write(`${JSON.stringify({ ...shown, written: r.ok && o.out ? o.out : null }, null, 1)}\n`);
      return r.ok ? 0 : !r.atWork ? 1 : r.atWork.quiet ? 4 : 3;
    }
    if (cmd === 'agent') {
      const o = options(rest, ['--out']);
      if (!o.out) throw new UsageError(`agent needs --out\n${USAGE}`);
      if (!fs.existsSync(file)) throw new UsageError(`${file} does not exist`);
      fs.writeFileSync(o.out, `${JSON.stringify(agentDefinition(fs.readFileSync(file, 'utf8')), null, 1)}\n`);
      process.stdout.write(`${o.out}: the agent ${AGENT_NAME}, with no model and no effort\n`);
      return 0;
    }
    throw new UsageError(USAGE);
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
