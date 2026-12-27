#!/usr/bin/env node
// baton's run state, written by a script instead of by hand (D-73).
//
//   node state.mjs apply <state.json> <event.json | - | '{…}'>   (one event, or a list applied in order)
//   node state.mjs validate <state.json>
//   node state.mjs runid <plan.md> [--suffix <n>] [--part <id>]
//
// Node 18 or later, no dependencies. The time always comes from this
// machine's clock, in UTC: an event never carries its own time, and the
// token "$now" anywhere in an event's values is replaced by it. One exception
// (D-86): the `session` event that adopts a card's session may carry
// `createdAt`, the session's creation time as get_session gives it, which
// becomes the part's `startedAt`; it is never in the future. (The other
// exception is the rows script's --at, scripts/decisions.mjs.)
// Each event applied also adds one line to events.jsonl next to the state
// (the trace, D-84). Since 0.5 the trace is not for the trace alone (D-86):
// `trace.origin` and `trace.turn` decide whether an event of the person's
// turn is taken (the first event of each turn of the person carries `person`
// or the person's `words`), and `trace.start` decides `startedAt`, with the
// part's session.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// `reopened`: a delivered run whose parts added after the delivery are at work (5, D-80):
// FIX-<n> parts for what the person saw in a pull request, or an addendum's parts.
export const RUN_STATUSES = ['proposed', 'running', 'reopened', 'waiting', 'paused', 'closing', 'done-not-delivered', 'delivered', 'stopped', 'dry-run'];
export const PART_STATUSES = ['pending', 'working', 'done', 'paused'];
// `machine`: a part held before its start because the machine check is below the person's threshold (52, 59, D-82).
// `prep`: a part held by a prep pause until the person has done its steps (69, D-83).
export const WAITING_KINDS = ['question', 'pause', 'blocked', 'publish', 'quota', 'start', 'resource', 'machine', 'prep'];
// What an exit 1 of `findings.mjs log` holds (D-86): the next start, the delivery, or nothing.
export const FINDINGS_HOLDS = ['start', 'delivery', 'none'];
// The sheet review's five lists, shown before the yes (10, 31, 37, 39, D-83).
// `unpinned` (11, D-90): a hook or gate that runs a tool at `@latest` or at no version, for the person to pin.
// `ci-system` (3, D-111): a CI job that runs on another system than the gates.
export const SHEET_LISTS = ['requirement', 'person-step', 'out-of-scope', 'assumption', 'classifier', 'unpinned', 'ci-system'];
const ANSWERED_BY = ['person', 'default'];
// Why a run is `paused`: the person's «para», or the account's usage limit (36, D-82), which says when it resets.
export const PAUSE_REASONS = ['person', 'usage-limit'];
// `local-ci` (D-93): the replica of the repo's CI was sent to the last part's session, after publishing.
// `steps` (D-94): the close's steps (skills/event/close.md) run, the one `working` in closing.steps.
export const CLOSING_PHASES = ['review', 'deliver', 'local-ci', 'steps', 'close'];
// The close's steps (D12 of 0.3, D-94), in their order; the profile's `closing` says which run.
export const CLOSE_STEPS = ['freshReviewPerRepo', 'userReview', 'clientTests', 'qaMatrix', 'qaRound2', 'shortReport'];
export const CLOSE_STEP_STATUSES = ['pending', 'working', 'done', 'skipped'];
// What came of the local CI's replica (D-93): none asked, sent, every job green, a job red, or it failed.
export const REPLICA_STATES = ['none', 'sent', 'green', 'red', 'failed'];
// What `delivery.mjs checks` says of a pull request's CI (its CHECK_STATES).
const CHECK_STATES = ['unavailable', 'fail', 'pending', 'pass', 'none', 'error'];
// A resource's holder that is not a part: the pause worker, until its answer is decided (D-95, D-114).
export const WORKER = 'worker';
// What the event field `lock` does with a resource (D-95): the worker takes and releases its own; a part
// lends what it holds to the worker while it is stopped at a pause inside it, and recovers it.
export const LOCK_OPS = ['take', 'release', 'lend', 'recover'];
export const EVENTS = ['propose', 'revise', 'approve', 'launch', 'next', 'session', 'done', 'reopen', 'addendum', 'update', 'upgrade'];
// Who noticed an update of baton with the run alive (L11, D-101): the person's word that they updated it,
// or the coordinator, seeing the loaded plugin.json's version differ from the state's `pluginVersion`.
export const UPGRADE_BY = ['person', 'version'];
// The rows no exception ever opens (L12, D-101): the person's secrets and baton's own settings (D-14).
export const NEVER_EXCEPTED = ['credentials', 'credential-stores', 'permissions'];

/**
 * The version of the plugin that loads this script: `version` of PLUGIN/.claude-plugin/plugin.json,
 * the folder above `scripts/` (L11, D-101). Null when it cannot be read.
 */
export function loadedPluginVersion() {
  try {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.claude-plugin', 'plugin.json');
    const v = JSON.parse(fs.readFileSync(file, 'utf8')).version;
    return typeof v === 'string' && v ? v : null;
  } catch {
    return null;
  }
}
// The plugin's folder, in what the script prints: a chat that lost the skills' text has no other way to find their files (D-107).
const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..').replaceAll('\\', '/');
export const REOPEN_KINDS = ['fix', 'addendum'];
// The trace (12, D-84): each event applied adds a line to events.jsonl, next to state.json, with
// what opened the turn (`origin`), what was decided, and how a part's session was reached (`start`).
// person: a message or button of the person (a /baton:status included); session: another session's
// turn end or message; notification: a subagent's, a task's or a Monitor's notice in this chat;
// scheduled: the one wake this chat scheduled itself for the usage limit's reset (L2, D-99), never the person.
export const TRACE_ORIGINS = ['person', 'session', 'notification', 'scheduled'];
// The scheduled wake of the usage limit (L2, D-99): scheduled, then fired or cancelled.
export const WAKE_STATUSES = ['scheduled', 'fired', 'cancelled'];
// The scheduled wake fires this long after the reset the app named, so the limit is over when it runs.
export const WAKE_AFTER_RESET_MS = 5 * 60 * 1000;
// What the person said to a part that does not fit in the week (22, D-115): go on until the limit, or pay with credits.
export const SPEND_ACCEPTS = ['limit', 'credits'];
const PART_SIZES = ['S', 'M', 'L'];
// A run a limit can cut: its wake for the week's reset may be scheduled from the launch on (`scheduledWake.early`, D-115).
const WAKE_AHEAD = ['running', 'reopened', 'waiting', 'closing', 'done-not-delivered'];
// The rows of 0.6 that are off until the person delegates them by name (D-99): a bet until their probe is measured.
// Its third, `wake-cap`, is what every run does since 0.7.0 (D-112): a state that holds it is read, and it changes nothing.
export const USAGE_LIMIT_WAKE = 'usage-limit-wake';
// Emptying a live session before it takes a part (L10, D-100): off in the same way.
export const LIVE_SESSION_CLEAR = 'live-session-clear';
// The person's word not to stop between parts (D-109): a start refused in an automated turn goes to a live
// session before the card, which waits for a click. A delegation of every row (`*`) covers it: it is no bet.
export const NEXT_PART = 'next-part';
// A part, a delivery or a close with no session, done in a subagent of this chat, in the background (1f, D-114). Never by
// a delegation of every row: the yes to the table names it.
export const SUBAGENT_IMPLEMENTER = 'subagent-implementer';
// The rows the yes to a table carries (D-113), each with the scope it writes in `authority.delegated`; the scope of
// `plan-pause` names the plan's own pauses. In the order the table says them.
const PLAN_PAUSE = 'plan-pause';
export const YES_ROWS = {
  [NEXT_PART]: 'the run goes on from part to part without asking',
  [PLAN_PAUSE]: 'the pauses that ask no step of the person',
  'machine-environment': 'the recommended option of the machine check',
  [SUBAGENT_IMPLEMENTER]: 'a part the app starts no session for and no live session takes, run in this chat',
  [USAGE_LIMIT_WAKE]: 'one wake when the usage limit resets',
};
// A turn end with the session's own Monitor at work (8, D-109) is silent up to here: the third in a row, or the
// first that comes 30 minutes after the first one, gets a message.
export const MONITOR_WAIT_MAX = 3;
export const MONITOR_WAIT_MS = 30 * 60 * 1000;
// The line such a turn end opens with, the only words that take the silent path (rule 9 of implementer.md, D-109).
const waitingLine = (id) => `baton-result: waiting-monitor · part ${id}`;
// A turn end with no result is asked for its block, each time, until the fourth in a row or 5 minutes from the first
// message: r0's P2 ended three turns in 26 seconds, so the second in a row says nothing yet about the message (D-109).
export const NO_BLOCK_MAX = 4;
export const NO_BLOCK_MS = 5 * 60 * 1000;
// And no second message under a minute after the last one, while the session runs (D-109).
export const NO_BLOCK_GAP_MS = 60 * 1000;
// The sessions kept open ahead of the part at work, unless the profile says another number (1a, D-114): with that part's
// and this chat they are the six live processes the app's log once gave as its cap.
export const OPEN_AHEAD = 4;
// What a subagent of this chat does in place of a session (D-114): a part whole, or what one message of a phase asks for,
// by the phase's name, and in the close's steps the step's (`steps qaMatrix`).
export const SUBAGENT_STEPS = ['part', 'review', 'deliver', 'local-ci', 'steps', 'close'];
const SUBAGENT_STEP_RE = /^(?:part|review|deliver|local-ci|steps [\w.-]{1,40}|close)$/;
// start_session, the card, a message to a live session of the run, create_session, the implementer
// as a subagent (D-81), or a start the app refused.
export const TRACE_STARTS = ['start_session', 'card', 'message', 'create_session', 'subagent', 'refused'];
const TRACE_DECISION_MAX = 300;
// The coordinator's own events, kept apart from the person's `presses` since 0.5 (D-86).
// `coordinatorEvents` also marks a state that 0.5 started, as `coordinators` marks one of 0.3.1.
export const COORDINATOR_EVENTS = ['proposal', 'launch'];
// `reviewer_usage` (D-86): `r<n> <amount>` per review round, `c<n> <amount>` per Critic round, `a<n> <amount>` for a
// round of the audit by batches that ran by `claude -p` (14, D-115; the others are in the transcripts already),
// the amount `<number> USD`, `<integer> tokens` (the subagent's context at its last turn, as the Agent tool
// gives it, not what the round spent: D-108), or `?` when the round's result gave none. A round run by
// `claude -p` on an exact model (D-91) adds ` (claude -p)`: its USD are in no transcript, so usage.mjs adds them.
const USAGE_ENTRY_RE = /^([rca])([1-9]\d*)\s+(?:(\?)|(\d+(?:\.\d+)?)\s*USD|(\d+)\s*tokens)(\s*\(claude -p\))?$/i;
const LAUNCHED = ['running', 'reopened', 'waiting', 'paused', 'closing', 'done-not-delivered', 'delivered'];
const FIX_ID_RE = /^FIX-([1-9]\d*)$/;
const FUTURE_ALLOWED = new Set(['resumeAt', 'wakeAt', 'resetsAt']);
const TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;
const SHA_RE = /^[0-9a-f]{40}$/;
const RUN_ID_MAX = 40;
const SESSION_NAME_MAX = 24;
// Fields only the script's own event logic writes: `set` and `parts` may not touch them.
// The parts change only through `parts` (by id) and the part events.
// `openQuestions` and `sheetReview` are answered only through `answers`, and a part's `prep` steps
// are done only through `prepStep` (D-83), so an answer or a step always carries the person's words.
// The close's steps move only through `closeStep` (D-94), one at a time and in order.
const PROTECTED = new Set(['version', 'updatedAt', 'presses', 'coordinatorEvents', 'messagesSinceUser', 'wakesSinceUser', 'lastSentAt', 'proposal.approvedAt', 'proposal.words', 'proposal.yesIncludes', 'coordinators', 'coordinator', 'parts', 'reopens', 'addendum', 'openQuestions', 'sheetReview', 'closing.steps', 'resources', 'locks', 'pluginVersion', 'upgrades', 'chatBelowDue', 'newerSeen']);
const PART_PROTECTED = new Set(['id', 'supervisorDecisions', 'rows', 'startedAt', 'doneAt', 'verified', 'retries', 'added', 'replacedSessions', 'prep', 'reviewerUsage', 'criticReviewRounds', 'criticSkipped', 'inventory', 'batches', 'monitorWait', 'noBlock', 'subagent', 'subagentIds', 'inboxSent', 'inbox', 'inboxMessaged', 'auditRounds']);

export class StateError extends Error {
  constructor(message, errors = []) {
    super(message);
    this.errors = errors;
  }
}

/** The current time, UTC, to the second: 2026-12-03T14:00:00Z. */
export function nowIso(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Whether a version is `min` or later, compared number by number. A state that names no version (written
 * before 0.6) is older than any: what a new version demands holds from its `upgrade` event on (D-103).
 */
export function atLeast(version, min) {
  const of = (v) => (typeof v === 'string' ? /^(\d+)\.(\d+)\.(\d+)/.exec(v) : null)?.slice(1).map(Number) ?? null;
  const [a, b] = [of(version), of(min)];
  if (!a || !b) return false;
  const n = a.findIndex((x, k) => x !== b[k]);
  return n === -1 || a[n] > b[n];
}

/**
 * Whether the run was proposed with `min` or later (D-116). An `upgrade` raises `pluginVersion` and not the prompts
 * of a run alive, so what its sessions have to say asks for this, and not for `atLeast` of the state's version.
 */
export function proposedSince(state, min) {
  return atLeast(Array.isArray(state.upgrades) && state.upgrades.length ? state.upgrades[0]?.from : state.pluginVersion, min);
}

/**
 * An old copy of baton (D-112): after an update, the app may bring back in a compaction the skill of before, which
 * names the old folder, still on disk with its scripts. Such a script would write by the old rules and offer an
 * `upgrade` backwards, so it writes nothing. Reading (`validate`) works from any copy.
 */
function refuseOldCopy(state) {
  const [stored, loaded] = [state?.pluginVersion, loadedPluginVersion()];
  // Two versions that can be compared, and this script's the earlier one.
  if (!atLeast(stored, '0.0.0') || !atLeast(loaded, '0.0.0') || atLeast(loaded, stored)) return;
  throw new StateError(`this chat holds an old copy of baton: this script is ${loaded}'s (${PLUGIN}), and the state is of ${stored}; nothing was written. Load /baton:event again with the Skill tool, and any other /baton: skill in use: its first line names <baton's folder>/skills/event, and that <baton's folder>, two levels above, is PLUGIN from now on. Then repeat this write with PLUGIN/scripts/state.mjs. If it still names ${loaded}, the app loads an older baton than this run's: say so to the person, who updates it and restarts the app (D-112)`);
}

/** A state that 0.5 started: it has `coordinatorEvents` (D-86), as one of 0.3.1 has `coordinators`. */
export function isV05(state) {
  return state !== null && typeof state === 'object' && Array.isArray(state.coordinatorEvents);
}

/**
 * A result's `reviewer_usage` (D-86): `r1 0.84 USD; r2 41200 tokens; c1 ?`, one entry per review
 * round (r1 to r<rounds>) and per Critic round (c1 to c<criticRounds>), each once, separated by `;`.
 * `?` is a round whose result gave no usage: not measured, never 0. A round run by `claude -p` (D-91)
 * ends with ` (claude -p)`, its amount in USD (its JSON's) or `?`. `a2 14.10 USD (claude -p)` is round 2 of the part's
 * audit by batches, only when it ran so: no round of it is ever missing (14, D-115). Returns
 * `[{ round: "r1", usd, tokens, cli }]`, with `usd` and `tokens` null where the entry does not give them.
 */
export function parseReviewerUsage(text, { rounds = null, criticRounds = 0, auditRounds = null } = {}) {
  const shape = 'r<n> <number> USD | r<n> <integer> tokens | r<n> ?, one per review round, and c<n> for each Critic round, separated by «;», a round run by claude -p followed by «(claude -p)»; and a<n> <number> USD (claude -p) for each round of the audit by batches that ran by claude -p, and only those';
  if (typeof text !== 'string' || !text.trim()) throw new StateError(`"reviewerUsage" is the result's reviewer_usage line: ${shape}`);
  const out = [];
  const seen = new Set();
  for (const raw of text.split(';').map((x) => x.trim()).filter(Boolean)) {
    const m = USAGE_ENTRY_RE.exec(raw);
    if (!m) throw new StateError(`"reviewerUsage": «${raw}» is not ${shape}`);
    const round = `${m[1].toLowerCase()}${m[2]}`;
    if (seen.has(round)) throw new StateError(`"reviewerUsage": ${round} is given twice`);
    seen.add(round);
    const usd = m[4] !== undefined ? Number(m[4]) : null;
    const tokens = m[5] !== undefined ? Number(m[5]) : null;
    if (usd === 0 || tokens === 0) throw new StateError(`"reviewerUsage": «${raw}»: 0 is not a measure; a round whose result gave no usage is «${round} ?»`);
    const cli = m[6] !== undefined;
    if (cli && tokens !== null) throw new StateError(`"reviewerUsage": «${raw}»: a round run by claude -p gives the USD of its JSON, or ? when its JSON was lost (D-91)`);
    if (round.startsWith('a') && !cli) throw new StateError(`"reviewerUsage": «${raw}»: a round of the audit is declared only when it ran by claude -p, with «(claude -p)» after its USD; any other is in the transcripts already, and its entry goes (D-115)`);
    out.push({ round, usd, tokens, cli });
  }
  if (rounds !== null) {
    const want = [...Array.from({ length: rounds }, (_, n) => `r${n + 1}`), ...Array.from({ length: criticRounds }, (_, n) => `c${n + 1}`)];
    const missing = want.filter((r) => !seen.has(r));
    const extra = [...seen].filter((r) => !want.includes(r) && !(r.startsWith('a') && (auditRounds === null || Number(r.slice(1)) <= auditRounds)));
    if (missing.length || extra.length) {
      throw new StateError(`"reviewerUsage" has one entry per round, r1 to r${rounds}${criticRounds ? ` and c1 to c${criticRounds}` : ''}: ${missing.length ? `missing ${missing.join(', ')}` : ''}${missing.length && extra.length ? '; ' : ''}${extra.length ? `no such round ${extra.join(', ')}` : ''}`);
    }
  }
  return out;
}

// ---------------------------------------------------------------- reading

/**
 * Keys that appear twice in the same JSON object, with their path.
 * JSON.parse keeps the last one silently (the `closedAt` of fase4b), so the text is scanned.
 */
export function duplicateKeys(text) {
  const found = [];
  const stack = []; // { type: 'object'|'array', keys: Set, expectKey, key, index }
  let i = 0;
  // The path to the innermost frame: each enclosing object's key, or each enclosing list's index.
  const pathOf = () => stack.slice(0, -1).map((f) => (f.type === 'object' ? f.key : `[${f.index}]`)).join('.').replace(/\.\[/g, '[');
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      let s = '';
      while (j < text.length && text[j] !== '"') {
        if (text[j] === '\\') { s += text.slice(j, j + 2); j += 2; } else { s += text[j]; j += 1; }
      }
      const top = stack[stack.length - 1];
      if (top && top.type === 'object' && top.expectKey) {
        let key;
        try { key = JSON.parse(`"${s}"`); } catch { key = s; }
        if (top.keys.has(key)) found.push(pathOf() ? `${pathOf()}.${key}` : key);
        top.keys.add(key);
        top.key = key;
        top.expectKey = false;
      }
      i = j + 1;
      continue;
    }
    if (c === '{') stack.push({ type: 'object', keys: new Set(), expectKey: true, key: undefined });
    else if (c === '[') stack.push({ type: 'array', index: 0 });
    else if (c === '}' || c === ']') {
      stack.pop();
    } else if (c === ',') {
      const top = stack[stack.length - 1];
      if (top && top.type === 'object') top.expectKey = true;
      if (top && top.type === 'array') top.index += 1;
    }
    i += 1;
  }
  return found;
}

export function parseJson(text, what) {
  try {
    return JSON.parse(text.replace(/^﻿/, ''));
  } catch (e) {
    throw new StateError(`${what} is not valid JSON: ${e.message}`, [`${what}: not valid JSON (${e.message})`]);
  }
}

// ---------------------------------------------------------------- validating

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function isText(v) {
  return typeof v === 'string' && v.trim() !== '';
}

function isCount(v) {
  return Number.isInteger(v) && v >= 0;
}

function walkTimes(value, at, now, errors) {
  if (typeof value === 'string') {
    if (TIME_RE.test(value)) {
      const key = at.split('.').pop().replace(/\[\d+\]$/, '');
      const t = Date.parse(value);
      if (Number.isNaN(t)) errors.push(`${at}: "${value}" is not a real time`);
      // `spend.warnedAt.<counter>` is the reset of the counter a push warned of (12, D-115).
      else if (!FUTURE_ALLOWED.has(key) && !at.startsWith('spend.warnedAt.') && t > now.getTime()) errors.push(`${at}: ${value} is in the future (now ${nowIso(now)})`);
    }
    return;
  }
  if (Array.isArray(value)) value.forEach((v, n) => walkTimes(v, `${at}[${n}]`, now, errors));
  else if (isObj(value)) for (const [k, v] of Object.entries(value)) walkTimes(v, at ? `${at}.${k}` : k, now, errors);
}

// A state of 0.3.0 or before was written by hand from a template with short commits:
// what it holds already is taken as a commit when it is 7 to 40 hex characters.
const SHORT_SHA_RE = /^[0-9a-f]{7,40}$/;

function checkShaMap(map, at, errors, legacy = false) {
  if (map === null || map === undefined) return;
  const ok = (sha) => (legacy ? SHORT_SHA_RE : SHA_RE).test(sha);
  const what = legacy ? 'a commit (7 to 40 hex characters)' : 'a full 40-character commit';
  if (typeof map === 'string') {
    if (!ok(map)) errors.push(`${at}: "${map}" is not ${what}`);
    return;
  }
  if (!isObj(map)) { errors.push(`${at}: must be an object of commits per repo`); return; }
  for (const [repo, sha] of Object.entries(map)) {
    if (sha !== null && (typeof sha !== 'string' || !ok(sha))) errors.push(`${at}.${repo}: "${sha}" is not ${what}`);
  }
}

function checkRow(row, at, errors) {
  if (!isObj(row)) { errors.push(`${at}: missing (model, effort)`); return; }
  // The row's skills by repo and path (13, D-116), as `batches.mjs inventory --skills` takes them.
  const texts = (v) => Array.isArray(v) && v.every(isText);
  if (row.repoSkills !== undefined && row.repoSkills !== null && (!Array.isArray(row.repoSkills) || !row.repoSkills.every((e) => isObj(e) && isText(e.repo) && texts(e.skills) && (e.paths === undefined || e.paths === null || texts(e.paths))))) errors.push(`${at}.repoSkills: [{ "repo", "skills": [names], "paths": [globs] }], the row's skills by repo, "paths" only for those of reviewSkillsByPath ("The reviewer's skills" in /baton:run)`);
  if (typeof row.model !== 'string' || !row.model) errors.push(`${at}.model: missing`);
  if (typeof row.effort !== 'string' || !row.effort) errors.push(`${at}.effort: missing`);
  // What takes its place at Fable's limit (D-108): a row approved with it, with no reserve of its own, or false, the
  // person's refusal of a substitute, which says something only of a row on Fable.
  if (row.reserve === false) {
    if (typeof row.model === 'string' && !/fable/i.test(row.model)) errors.push(`${at}.reserve: false refuses a substitute for Fable, and this row is on ${row.model}`);
  } else if (row.reserve !== undefined && row.reserve !== null) {
    if (isObj(row.reserve) && row.reserve.reserve) errors.push(`${at}.reserve.reserve: a reserve has none of its own`);
    else checkRow(row.reserve, `${at}.reserve`, errors);
  }
  // A Critic that runs only when a condition holds (12, D-110): the table's words, on the Critic's row alone.
  if (row.when !== undefined && row.when !== null) {
    if (!at.endsWith('.critic')) errors.push(`${at}.when: only a part's Critic row has a condition${at.endsWith('.critic.reserve') ? ': it goes beside "reserve", in the row' : ''}`);
    else if (!isText(row.when)) errors.push(`${at}.when: the condition under which the part's Critic runs, in a few words, or no "when" for a Critic that always runs`);
  }
  if (row.actual !== undefined && row.actual !== null) {
    if (!isObj(row.actual)) errors.push(`${at}.actual: must be an object (model, effort, at)`);
    else if (typeof row.actual.model !== 'string') errors.push(`${at}.actual.model: missing`);
  }
}

/** The reopening of a delivered run still at work (no `deliveredAt`), or null (5, D-80). */
export function openReopening(state) {
  if (!isObj(state) || !Array.isArray(state.reopens)) return null;
  return state.reopens.find((r) => isObj(r) && !r.deliveredAt) || null;
}

/** The highest n of the run's FIX-<n> parts, 0 when it has none. */
function lastFix(state) {
  let top = 0;
  for (const p of Array.isArray(state.parts) ? state.parts : []) {
    const m = isObj(p) && typeof p.id === 'string' ? FIX_ID_RE.exec(p.id) : null;
    if (m) top = Math.max(top, Number(m[1]));
  }
  return top;
}

/** A part's size (22, D-115): the letter of the table, which weighs its rows for the spend; none in a state of before 0.8. */
function checkSize(p, label, errors) {
  if (p.size !== undefined && p.size !== null && !PART_SIZES.includes(p.size)) errors.push(`${label}.size: ${PART_SIZES.join(', ')}, the "Weight" of its row in the table; got ${JSON.stringify(p.size)}`);
}

function checkAddedRow(p, label, errors) {
  checkSize(p, label, errors);
  checkRow(p.implementer, `${label}.implementer`, errors);
  checkRow(p.reviewer, `${label}.reviewer`, errors);
  if (p.critic !== null && p.critic !== undefined) checkRow(p.critic, `${label}.critic`, errors);
  if (!Array.isArray(p.repos) || p.repos.length === 0) errors.push(`${label}.repos: must list the part's repos`);
}

/** Whether step 0 of deliver.md runs for this run's deliveries: a `finalReview` row or a `ci` gate, and a delivery that publishes. */
export function needsFinalReview(state) {
  const mode = isObj(state.delivery) ? state.delivery.mode : null;
  if (mode === 'branch' || mode === 'none') return false;
  const ci = (gates) => Array.isArray(gates) && gates.some((g) => isObj(g) && g.ci === true);
  const repoCi = isObj(state.repos) && Object.values(state.repos).some((r) => isObj(r) && ci(r.gates));
  return isObj(state.finalReview) || ci(state.gates) || repoCi;
}

/** Whether a final review ended `done` at or after `at` (`delivery.finalReview`, D-78). */
export function finalReviewSince(state, at) {
  const list = isObj(state.delivery) ? state.delivery.finalReview : null;
  return Array.isArray(list) && list.some((f) => isObj(f) && Date.parse(f.at) >= Date.parse(at));
}

/**
 * The close's steps (D-94): `closing.steps`, one entry per step of the profile's `closing`, in the
 * order of CLOSE_STEPS, each `{ step, status, at, why, fix }`. They go one at a time: every step
 * done or skipped comes before the first one pending or working, and at most one is working.
 */
function checkCloseSteps(state, ids, errors) {
  const c = state.closing;
  if (!isObj(c) || c.steps === undefined || c.steps === null) return;
  if (!Array.isArray(c.steps)) { errors.push('closing.steps: a list, one entry per step of the close'); return; }
  let last = -1;
  let unfinished = null;
  c.steps.forEach((st, n) => {
    const at = `closing.steps[${n}]`;
    if (!isObj(st) || !CLOSE_STEPS.includes(st.step)) { errors.push(`${at}.step: one of ${CLOSE_STEPS.join(', ')}`); return; }
    const k = CLOSE_STEPS.indexOf(st.step);
    if (k <= last) errors.push(`${at}: ${st.step} is out of order or twice; the close's order is ${CLOSE_STEPS.join(', ')}`);
    last = Math.max(last, k);
    if (!CLOSE_STEP_STATUSES.includes(st.status)) { errors.push(`${at}.status: "${st.status}" is not one of ${CLOSE_STEP_STATUSES.join(', ')}`); return; }
    if (st.status === 'skipped' && (typeof st.why !== 'string' || !st.why)) errors.push(`${at}.why: a step skipped says why`);
    if ((st.status === 'done' || st.status === 'skipped' || st.status === 'working') && unfinished) errors.push(`${at}: ${st.step} is ${st.status} while ${unfinished} is not finished; the steps go one at a time, in order`);
    if (st.status === 'pending' || st.status === 'working') unfinished = unfinished || st.step;
    if (st.fix !== undefined && st.fix !== null) {
      if (!Array.isArray(st.fix)) errors.push(`${at}.fix: the FIX-<n> parts its failures went to, a list`);
      else for (const id of st.fix) if (typeof id !== 'string' || !FIX_ID_RE.test(id) || !ids.has(id)) errors.push(`${at}.fix: "${id}" is not a FIX-<n> part of the run`);
      // A step ends, done or skipped, only once its FIX parts are done: the close waits for them (critic-9-r1 F-01).
      if (Array.isArray(st.fix) && (st.status === 'done' || st.status === 'skipped')) {
        const open = st.fix.filter((id) => (Array.isArray(state.parts) ? state.parts : []).find((p) => isObj(p) && p.id === id)?.status !== 'done');
        if (open.length) errors.push(`${at}: ${st.step} is ${st.status} while ${open.join(', ')} is not done; the close waits for its FIX`);
      }
    }
  });
}

/** The reopenings (`reopens`), the parts they added, and an addendum proposed on a delivered run. */
function checkReopens(state, ids, errors) {
  const listed = new Map(); // part id → the kind of the reopening that added it
  if (state.reopens !== undefined && state.reopens !== null) {
    if (!Array.isArray(state.reopens)) errors.push('reopens: must be a list, one entry per reopening');
    else state.reopens.forEach((r, n) => {
      const at = `reopens[${n}]`;
      if (!isObj(r)) { errors.push(`${at}: must be an object`); return; }
      if (!REOPEN_KINDS.includes(r.kind)) errors.push(`${at}.kind: "${r.kind}" is not fix or addendum`);
      if (typeof r.at !== 'string') errors.push(`${at}.at: missing`);
      // A close step's failures reopen with the step in place of the person's words (D-94).
      if (r.step !== undefined) {
        if (!CLOSE_STEPS.includes(r.step)) errors.push(`${at}.step: "${r.step}" is not a step of the close (${CLOSE_STEPS.join(', ')})`);
        if (r.kind !== 'fix') errors.push(`${at}.step: a close step's failures are FIX-<n> parts, kind fix`);
        if (r.words !== null && (typeof r.words !== 'string' || !r.words)) errors.push(`${at}.words: the person's words, verbatim, or null`);
        // userReview's reopening is the person's observations: their words go with it (D-94; critic-9-r1, its note).
        else if (r.step === 'userReview' && r.words === null) errors.push(`${at}.words: userReview's FIX comes from the person's observations, so their words, verbatim, go with it`);
        if (r.deliveredAt && needsFinalReview(state) && !finalReviewSince(state, r.at)) errors.push(`${at}: delivered with no final review after the FIX of ${r.step}: step 0 of deliver.md runs again from its startSha before anything is published`);
      } else if (typeof r.words !== 'string' || !r.words) errors.push(`${at}.words: the person's words, verbatim, are missing`);
      if (r.deliveredAt !== null && r.deliveredAt !== undefined && typeof r.deliveredAt !== 'string') errors.push(`${at}.deliveredAt: a time, or null while its parts work`);
      checkShaMap(r.startSha, `${at}.startSha`, errors);
      if (!Array.isArray(r.parts) || r.parts.length === 0) errors.push(`${at}.parts: must list the parts it added`);
      else for (const id of r.parts) {
        if (!ids.has(id)) errors.push(`${at}.parts: "${id}" is not a part`);
        listed.set(id, r.kind);
      }
    });
  }
  const open = openReopening(state);
  if (state.status === 'reopened' && !open) errors.push('reopens: a run "reopened" needs a reopening not delivered yet');
  if (state.status === 'delivered' && open) errors.push(`reopens: the reopening of ${open.at} is not delivered (deliveredAt) in a run "delivered"`);
  for (const part of Array.isArray(state.parts) ? state.parts : []) {
    if (!isObj(part) || typeof part.id !== 'string') continue;
    const fix = /^FIX-/i.test(part.id);
    if (fix && !FIX_ID_RE.test(part.id)) errors.push(`parts.${part.id}: a correction's id is FIX-<n>, with n from 1`);
    if (part.added !== undefined && part.added !== null) {
      if (!isObj(part.added) || !REOPEN_KINDS.includes(part.added.kind) || typeof part.added.at !== 'string') errors.push(`parts.${part.id}.added: must be { kind: fix | addendum, at }`);
      else if (listed.get(part.id) !== part.added.kind) errors.push(`parts.${part.id}.added: no reopening of kind ${part.added.kind} lists it`);
      if (fix && isObj(part.added) && part.added.kind !== 'fix') errors.push(`parts.${part.id}: a FIX-<n> part is added by a reopening of kind fix`);
    } else if (fix || listed.has(part.id)) errors.push(`parts.${part.id}.added: a part added after the delivery says by which reopening`);
  }
  const ad = state.addendum;
  if (ad === undefined || ad === null) return;
  if (!isObj(ad)) { errors.push('addendum: must be null or the addendum proposed'); return; }
  if (typeof ad.sheet !== 'string' || !ad.sheet) errors.push('addendum.sheet: missing');
  if (!isCount(ad.revisions) || ad.revisions === 0) errors.push('addendum.revisions: must be a count from 1');
  if (typeof ad.proposedAt !== 'string') errors.push('addendum.proposedAt: missing');
  // One proposed (or approved) before the reopening began waits for its redelivery (review r1 of part 10, F-01);
  // one proposed or approved while a reopening works is not, as `applyAddendum` refuses it.
  const after = (t) => Date.parse(t) > Date.parse(open?.at);
  if (open && (after(ad.proposedAt) || after(ad.approvedAt))) errors.push(`addendum: proposed or approved while the reopening of ${open.at} is at work; an addendum is proposed once it is delivered`);
  if (!Array.isArray(ad.parts) || ad.parts.length === 0) { errors.push('addendum.parts: must list the sheet\'s parts'); return; }
  const seen = new Set();
  ad.parts.forEach((p, n) => {
    if (!isObj(p) || typeof p.id !== 'string' || !p.id) { errors.push(`addendum.parts[${n}].id: missing`); return; }
    const label = `addendum.parts.${p.id}`;
    if (ids.has(p.id)) errors.push(`${label}: the run has a part ${p.id} already`);
    if (seen.has(p.id)) errors.push(`${label}: the id is used twice`);
    seen.add(p.id);
    if (/^FIX-/i.test(p.id)) errors.push(`${label}: FIX-<n> ids are the corrections'`);
    checkAddedRow(p, label, errors);
  });
}

/**
 * The plan's open questions (68) and the sheet review's items (10, 31, 37, 39, D-83): written by
 * the proposal, answered only through an event's `answers`. A question answered by its default
 * says so; in a launched run every open question holds an answer, the person's or its default.
 */
function checkSheet(state, ids, errors) {
  const seen = new Set();
  const answered = (item, at, withDefault) => {
    if (item.answer === null || item.answer === undefined) {
      if (item.answeredBy !== null && item.answeredBy !== undefined) errors.push(`${at}.answeredBy: set without an answer`);
      return false;
    }
    if (typeof item.answer !== 'string' || !item.answer) errors.push(`${at}.answer: must be the answer's text, or null`);
    const by = withDefault ? ANSWERED_BY : ['person'];
    if (!by.includes(item.answeredBy)) errors.push(`${at}.answeredBy: must be one of ${by.join(', ')}`);
    if (item.answeredBy === 'default' && (typeof item.default !== 'string' || !item.default)) errors.push(`${at}.answeredBy: "default" for a question with no default`);
    if (typeof item.at !== 'string') errors.push(`${at}.at: the time of the answer is missing`);
    return true;
  };
  const list = (key, each) => {
    const v = state[key];
    if (v === undefined || v === null) return;
    if (!Array.isArray(v)) { errors.push(`${key}: must be a list, or null`); return; }
    v.forEach((item, n) => {
      const at0 = `${key}[${n}]`;
      if (!isObj(item) || typeof item.id !== 'string' || !item.id) { errors.push(`${at0}.id: missing`); return; }
      const at = `${key}.${item.id}`;
      if (seen.has(item.id)) errors.push(`${at}: the id is used twice (open questions and the sheet review share their ids)`);
      seen.add(item.id);
      if (item.part !== undefined && item.part !== null && !ids.has(item.part)) errors.push(`${at}.part: "${item.part}" is not a part`);
      if (Array.isArray(item.parts)) for (const id of item.parts) if (!ids.has(id)) errors.push(`${at}.parts: "${id}" is not a part`);
      each(item, at);
    });
  };
  const launched = LAUNCHED.includes(state.status);
  list('openQuestions', (q, at) => {
    if (typeof q.question !== 'string' || !q.question) errors.push(`${at}.question: missing`);
    if (q.default !== null && q.default !== undefined && (typeof q.default !== 'string' || !q.default)) errors.push(`${at}.default: the default's text, or null`);
    if (!answered(q, at, true) && launched) errors.push(`${at}: a launched run has an answer for every open question, the person's or its default (68)`);
  });
  list('sheetReview', (r, at) => {
    if (!SHEET_LISTS.includes(r.list)) errors.push(`${at}.list: "${r.list}" is not one of ${SHEET_LISTS.join(', ')}`);
    if (typeof r.text !== 'string' || !r.text) errors.push(`${at}.text: missing`);
    answered(r, at, false);
  });
}

/**
 * A `prep` pause before a part (69, D-83): the person's steps, those that expire after those
 * that wait for them, done in that order. `doneAt` holds a time once the person says a step is done.
 */
function checkPrep(part, label, errors) {
  const prep = part.prep;
  if (prep === undefined || prep === null) return;
  const at = `${label}.prep`;
  if (!isObj(prep) || !Array.isArray(prep.steps) || prep.steps.length === 0) { errors.push(`${at}: needs { steps }, the person's steps in order`); return; }
  if (!part.pauseBefore) errors.push(`${at}: a prep pause is a pause before the part (pauseBefore)`);
  let expiring = false;
  let open = false;
  prep.steps.forEach((st, n) => {
    const sat = `${at}.steps[${n}]`;
    if (!isObj(st) || typeof st.text !== 'string' || !st.text) { errors.push(`${sat}.text: missing`); return; }
    if (typeof st.expires !== 'boolean') errors.push(`${sat}.expires: true or false`);
    if (st.expires) expiring = true;
    else if (expiring) errors.push(`${sat}: a step that waits for the person comes before the steps that expire`);
    const done = st.doneAt !== null && st.doneAt !== undefined;
    if (done && typeof st.doneAt !== 'string') errors.push(`${sat}.doneAt: a time, or null`);
    if (done && open) errors.push(`${sat}: done before a step ahead of it`);
    if (!done) open = true;
  });
}

/**
 * `waiting.findings` (D-86, review-1-r3 F-01): what an exit 1 of `findings.mjs log` holds. `start` and
 * `delivery` belong to the register's own escalation (kind `blocked`); inside any other escalation of
 * the same event (a question, a part blocked or failed, a pause) the register adds `none` and never
 * replaces it. `delivery` only follows a final review that ended `done`, so `delivery.finalReview`
 * holds its entry: nothing is published without one (D-78).
 */
function checkFindingsHold(state, errors) {
  const { kind, findings } = state.waiting;
  if (!FINDINGS_HOLDS.includes(findings)) {
    errors.push(`waiting.findings: what the findings register's exit 1 holds, one of ${FINDINGS_HOLDS.join(', ')}; got ${JSON.stringify(findings)}`);
  } else if (findings !== 'none' && kind !== 'blocked') {
    errors.push(`waiting.findings: "${findings}" is held by the register's own escalation (kind "blocked"); inside a "${kind}" it is "none", and that escalation stays as it is`);
  } else if (findings === 'delivery' && !(isObj(state.delivery) && Array.isArray(state.delivery.finalReview) && state.delivery.finalReview.length > 0)) {
    errors.push('waiting.findings: "delivery" holds a delivery whose final review ended done, and delivery.finalReview has no entry: the delivery goes on as its final review\'s result says');
  }
}

/**
 * The review rounds a Critic round opens (L13, D-88): every review round after the part's first Critic
 * round (the check of a FAIL's fixes or of a PASS's P3 notes, and each round a NO sends back after it)
 * counts apart from `reviewRounds`, and `criticRoundLimit` bounds them per set of rounds (the brief's, then a replan's). The reserved round
 * of 0.3.1 to 0.4 (43, D-76) is gone: a 0.5 state has no `reservedRound`; an earlier one keeps it.
 */
function criticSets(part) {
  return part.replanned === true ? 2 : 1;
}

/**
 * The part's limit in force (9, D-110), which bounds its Critic rounds and, apart, the review rounds they open:
 * criticRoundLimit, again after a replan, and the rounds granted one by one in `extraCriticRounds`. `how` is
 * its sum in words («3 × 2, replanned, + 1 granted»); null in a state without the limit.
 */
const criticLimitOf = (state, part) => limitOf(state.criticRoundLimit, part, part.extraCriticRounds);

/** The same for the rounds of the part's audit by batches (D-116): `auditRoundLimit` and `extraAuditRounds`. */
const auditLimitOf = (state, part) => limitOf(state.auditRoundLimit, part, part.extraAuditRounds);

function limitOf(base, part, granted) {
  if (!isCount(base)) return null;
  const [sets, extra] = [criticSets(part), isCount(granted) ? granted : 0];
  const how = `${base}${sets > 1 ? ` × ${sets}, replanned` : ''}${extra ? `${sets > 1 ? ',' : ''} + ${extra} granted` : ''}`;
  return { limit: base * sets + extra, how };
}

/** «past auditRoundLimit …», for a part's audit rounds over its limit in force; null within it, and in a run proposed before 0.8, whose sessions know no limit. */
function pastAuditLimit(state, part, rounds) {
  const l = auditLimitOf(state, part);
  if (l === null || rounds <= l.limit || !proposedSince(state, '0.8.0')) return null;
  return `${rounds} rounds of its audit by batches, past auditRoundLimit (${l.how}${l.how === String(l.limit) ? '' : ` = ${l.limit}`}): audit rounds exhausted`;
}

/** «past criticRoundLimit …», for a count over the part's limit in force; null within it. */
function pastCriticLimit(state, part, opened) {
  const l = criticLimitOf(state, part);
  if (l === null || opened <= l.limit) return null;
  const extra = l.how.includes('granted') ? ` and ${part.extraCriticRounds} granted` : '';
  return `${opened} review rounds opened by the Critic, past criticRoundLimit ${state.criticRoundLimit}${part.replanned === true ? ' twice (replanned)' : ''}${extra}: critic rounds exhausted`;
}

/**
 * `authority.delegated` in a 0.5 state (L4, D-89): each entry `{ row, scope, at, words }`, the person's
 * words verbatim; a standing delegation of the profile (`standingDelegations`) also carries
 * `from: "profile"`. A row that is never delegated is refused, whoever wrote it: credentials,
 * credential-stores and permissions always (NEVER_EXCEPTED), and the profile's neverDelegate unless the
 * entry is an exception of one case (`exception`, L12, D-101).
 */
function checkDelegated(state, errors) {
  const a = state.authority;
  if (a === undefined || a === null) return;
  // A standing delegation the person took back for this run (review-4-r1 F-02): { row, scope, at, words }.
  if (a.revokedStanding !== undefined) {
    if (!Array.isArray(a.revokedStanding)) errors.push('authority.revokedStanding: must be a list');
    else a.revokedStanding.forEach((r, n) => {
      if (!isObj(r) || !['row', 'scope', 'at', 'words'].every((k) => typeof r[k] === 'string' && r[k])) errors.push(`authority.revokedStanding[${n}]: must be { row, scope, at, words }, the standing delegation taken back and the person's words`);
      else if (Array.isArray(a.delegated) && a.delegated.some((d) => isObj(d) && d.from === 'profile' && d.row === r.row && d.scope === r.scope)) errors.push(`authority.revokedStanding[${n}]: the person took back the standing ${r.row} (${r.scope}) for this run, and authority.delegated still holds it`);
    });
  }
  // A row the person took out of a table's yes, or one pause of `plan-pause` (D-113): no later table of the run carries it.
  if (a.declined !== undefined) {
    if (!Array.isArray(a.declined)) errors.push('authority.declined: must be a list');
    else a.declined.forEach((r, n) => {
      if (!isObj(r) || !['row', 'at', 'words'].every((k) => isText(r[k])) || (r.pause !== undefined && (r.row !== PLAN_PAUSE || !isText(r.pause)))) errors.push(`authority.declined[${n}]: must be { "row", "at": "$now", "words" }, the row the person took out of the yes and their words, with "pause": "<the part or item it goes before>" when they took out one pause of "${PLAN_PAUSE}" alone ("A row taken out of the yes" in ${PLUGIN}/skills/run/SKILL.md)`);
    });
  }
  if (a.delegated === undefined) return;
  if (!Array.isArray(a.delegated)) { errors.push('authority.delegated: must be a list'); return; }
  const profileNever = new Set(Array.isArray(a.neverDelegate) ? a.neverDelegate : []);
  a.delegated.forEach((d, n) => {
    const at = `authority.delegated[${n}]`;
    if (!isObj(d)) { errors.push(`${at}: must be { row, scope, at, words }`); return; }
    for (const k of ['row', 'scope', 'at', 'words']) if (typeof d[k] !== 'string' || !d[k]) errors.push(`${at}.${k}: missing (a delegation is { row, scope, at, words }, D-89)`);
    if (d.from !== undefined && d.from !== 'profile') errors.push(`${at}.from: "profile" for a standing delegation of the profile, else left out (D-89)`);
    if (typeof d.row !== 'string') return;
    // An exception to neverDelegate (L12, D-101): a row of the profile's neverDelegate is delegated only
    // with `exception`, the one case it opens ("updating the baton plugin" for install-software), and
    // `scope` that same text; credentials, credential-stores and permissions never.
    const hasException = d.exception !== undefined;
    if (NEVER_EXCEPTED.includes(d.row)) {
      errors.push(`${at}.row: "${d.row}" is never delegated${hasException ? ', not even as an exception' : ''} (supervisor.md; D-89, D-101)`);
      return;
    }
    if (hasException && (typeof d.exception !== 'string' || !d.exception.trim())) errors.push(`${at}.exception: the one case the exception opens, in a few words (D-101)`);
    else if (hasException && !profileNever.has(d.row)) errors.push(`${at}.exception: only a row of neverDelegate takes an exception; "${d.row}" is delegated without one (D-101)`);
    // A single case: the scope is the exception itself, never wider ("*", every install, …).
    else if (hasException && d.scope !== d.exception) errors.push(`${at}.scope: an exception's scope is its one case, the same text as "exception" ("${d.exception}"), and no more (D-101)`);
    else if (!hasException && profileNever.has(d.row)) errors.push(`${at}.row: "${d.row}" is never delegated (the profile's neverDelegate) but as an exception, with "exception" naming its one case and a scope of that case alone (supervisor.md; D-89, D-101)`);
  });
}

/**
 * Whether the person handed this row over by name (D-99): `authority.allow` (the repo's), or an entry
 * of `authority.delegated` for that row, their own or a standing one of the profile. A delegation of
 * every row (`*`) does not cover the rows of 0.6 that are off by default: they are a bet, taken by name.
 */
export function rowDelegated(state, row) {
  const a = isObj(state.authority) ? state.authority : {};
  if (Array.isArray(a.allow) && a.allow.includes(row)) return true;
  return Array.isArray(a.delegated) && a.delegated.some((d) => isObj(d) && d.row === row);
}

/**
 * The pauses of these parts whose text asks no step of the person, each by what it goes before: a part, or an item inside one.
 * From 0.8 a null says so; a step left out says nothing, and its pause is asked (D-113).
 */
const freePauses = (state, parts) => {
  const free = (step) => step === null || (step === undefined && !proposedSince(state, '0.8.0'));
  return parts.filter(isObj).flatMap((p) => [
    ...(p.pauseBefore === true && !isObj(p.prep) && free(p.pauseStep) ? [p.id] : []),
    ...(Array.isArray(p.pauses) ? p.pauses : []).filter((x) => isObj(x) && isText(x.before) && free(x.step)).map((x) => x.before),
  ]);
};

/**
 * What the yes to a table delegates (D-113): the rows of YES_ROWS that these parts can meet and nobody has settled, as
 * `{ row, scope }`, and `pauses` in the one of `plan-pause`. Out: a row delegated already (the profile's, `allow`, the
 * person's; every row, `*`, covers the three that need no name), one of `neverDelegate` or `alwaysAsk`, and what the
 * person took out (`authority.declined`, or a standing one in `authority.revokedStanding`). `next-part` needs a part after another, in sessions of their own.
 */
export function yesIncludesOf(state, parts) {
  const a = isObj(state.authority) ? state.authority : {};
  const list = (k) => (Array.isArray(a[k]) ? a[k] : []);
  const out = (row) => list('neverDelegate').includes(row) || list('alwaysAsk').includes(row) || list('declined').some((d) => isObj(d) && d.row === row && d.pause === undefined) || list('revokedStanding').some((d) => isObj(d) && d.row === row);
  const every = list('delegated').some((d) => isObj(d) && d.row === '*');
  return Object.entries(YES_ROWS).flatMap(([row, scope]) => {
    if (out(row) || (every && [NEXT_PART, PLAN_PAUSE, 'machine-environment'].includes(row))) return [];
    if (row !== PLAN_PAUSE) return rowDelegated(state, row) || (row === NEXT_PART && (state.sessions === 'per-plan' || parts.length < 2)) ? [] : [{ row, scope }];
    // A yes names its pauses: those of an addendum are not in it. Any other delegation of the row stands as its words say.
    const mine = list('delegated').filter((d) => isObj(d) && d.row === row);
    if (list('allow').includes(row) || mine.some((d) => !Array.isArray(d.pauses))) return [];
    const gone = [...mine.flatMap((d) => d.pauses), ...list('declined').filter((d) => isObj(d) && d.row === row).map((d) => d.pause)];
    const pauses = freePauses(state, parts).filter((p) => !gone.includes(p));
    return pauses.length ? [{ row, scope: pauseScope(pauses), pauses }] : [];
  });
}

/**
 * What the person took out (`authority.declined`) leaves `authority.delegated` too, the profile's own included: each
 * entry of that row written before their word. With `pause`, an entry that names its pauses keeps the others; one that
 * does not goes whole, and the yes, or a question, takes the others (D-113). A later word of theirs stands.
 */
function takeOutDeclined(s) {
  const a = isObj(s.authority) ? s.authority : {};
  if (!Array.isArray(a.declined) || !Array.isArray(a.delegated)) return;
  for (const d of a.declined.filter((x) => isObj(x) && x.row in YES_ROWS)) {
    a.delegated = a.delegated.flatMap((e) => {
      if (!isObj(e) || e.row !== d.row || Date.parse(e.at) >= Date.parse(d.at)) return [e];
      if (d.pause === undefined || !Array.isArray(e.pauses)) return [];
      const pauses = e.pauses.filter((p) => p !== d.pause);
      return pauses.length ? [{ ...e, scope: pauseScope(pauses), pauses }] : [];
    });
  }
}

const pauseScope = (pauses) => `${YES_ROWS[PLAN_PAUSE]}: before ${pauses.join(', before ')}`;

/** The yes writes what its table said it includes (D-113). A table of a version before 0.8 said nothing, and writes nothing. */
function delegateYes(s, included, words, now) {
  if (!Array.isArray(included) || !included.length) return;
  s.authority = { ...(s.authority || {}), delegated: [...(s.authority?.delegated ?? []), ...included.map((d) => ({ ...d, at: now, words }))] };
}

/** The table that waits for its yes: the run's, or an addendum's. Null when none does. */
const openTable = (s) => (s.status === 'proposed' ? { entry: s.proposal, parts: s.parts } : isObj(s.addendum) ? { entry: s.addendum, parts: s.addendum.parts } : null);

/**
 * `pluginVersion` and `upgrades` (L11, D-101): the version of the plugin that proposed the run (null when its
 * plugin.json could not be read; absent in a state written before 0.6), and each update of baton with the
 * run alive, `{ at, from, to, by, applied, pending }`, written only by the `upgrade` event. The last one's
 * `to` is the state's `pluginVersion`.
 */
function checkUpgrades(state, errors) {
  if (state.pluginVersion !== undefined && state.pluginVersion !== null && (typeof state.pluginVersion !== 'string' || !state.pluginVersion)) errors.push('pluginVersion: the version of the plugin that proposed the run (its plugin.json), or null');
  if (state.upgrades === undefined) return;
  if (!Array.isArray(state.upgrades)) { errors.push('upgrades: a list of the updates of baton with the run alive (D-101)'); return; }
  state.upgrades.forEach((u, n) => {
    const at = `upgrades[${n}]`;
    if (!isObj(u)) { errors.push(`${at}: must be { at, from, to, by, applied, pending }`); return; }
    if (typeof u.at !== 'string' || !TIME_RE.test(u.at)) errors.push(`${at}.at: when it was written, ISO-8601 UTC`);
    if (u.from !== null && (typeof u.from !== 'string' || !u.from)) errors.push(`${at}.from: the version before, or null when the state did not hold it`);
    if (typeof u.to !== 'string' || !u.to) errors.push(`${at}.to: the version after`);
    else if (u.from === u.to) errors.push(`${at}: from and to are the same version`);
    if (!UPGRADE_BY.includes(u.by)) errors.push(`${at}.by: one of ${UPGRADE_BY.join(', ')}`);
    for (const k of ['applied', 'pending']) if (!Array.isArray(u[k]) || u[k].some((x) => typeof x !== 'string' || !x)) errors.push(`${at}.${k}: a list of profile changes, each a short text`);
  });
  const last = state.upgrades[state.upgrades.length - 1];
  if (isObj(last) && typeof last.to === 'string' && state.pluginVersion !== last.to) errors.push(`pluginVersion: ${state.pluginVersion ?? 'none'}, but the last upgrade went to ${last.to}`);
}

/**
 * `scheduledWake` (L2, D-99): null, or the one wake this chat scheduled for the usage limit's reset,
 * `{ id, resumeAt, wakeAt, scheduledAt, status, endedAt, why, early }`. Scheduled only with the row
 * `usage-limit-wake` delegated, five minutes after a known reset: the one of the limit the run is paused for, or, with
 * `early: true`, the week's, from the launch on and with the run at work (D-115), since a limit of the account stops this
 * chat too. Then fired (its turn came) or cancelled: the delivery, a stop, or a word of the person that pauses the run,
 * takes it up before, or says it is not to go on alone. Any other word leaves it.
 */
function checkScheduledWake(state, errors) {
  const w = state.scheduledWake;
  if (w === undefined || w === null) return;
  if (!isObj(w)) { errors.push('scheduledWake: null, or { id, resumeAt, wakeAt, scheduledAt, status, endedAt, why, early }'); return; }
  if (w.early !== undefined && typeof w.early !== 'boolean') errors.push('scheduledWake.early: true for the wake of the week\'s reset scheduled with the run at work, else left out (D-115)');
  if (typeof w.id !== 'string' || !w.id) errors.push('scheduledWake.id: the id CronCreate gave, which CronDelete takes');
  for (const k of ['resumeAt', 'wakeAt', 'scheduledAt']) if (typeof w[k] !== 'string' || !TIME_RE.test(w[k])) errors.push(`scheduledWake.${k}: a time in UTC`);
  if (!WAKE_STATUSES.includes(w.status)) { errors.push(`scheduledWake.status: one of ${WAKE_STATUSES.join(', ')}`); return; }
  if (typeof w.resumeAt === 'string' && typeof w.wakeAt === 'string' && Date.parse(w.wakeAt) - Date.parse(w.resumeAt) !== WAKE_AFTER_RESET_MS) errors.push('scheduledWake.wakeAt: five minutes after resumeAt, the reset the app named (D-99)');
  if (w.status === 'scheduled') {
    if (!rowDelegated(state, USAGE_LIMIT_WAKE)) errors.push(`scheduledWake: a wake is scheduled only with the row "${USAGE_LIMIT_WAKE}" delegated (authority.delegated or allow, by name; D-99)`);
    const p = state.paused;
    const limited = state.status === 'paused' && isObj(p) && p.reason === 'usage-limit';
    if (!limited && w.early === true) {
      if (!WAKE_AHEAD.includes(state.status)) errors.push(`scheduledWake: the run is "${state.status}" and its early wake is still scheduled: CronDelete ${w.id}, then "set" scheduledWake.status "cancelled", endedAt and why in this same event (${PLUGIN}/skills/event/limit.md, D-115)`);
    } else if (!limited) errors.push('scheduledWake: a wake is scheduled only while the run is paused for the usage limit (D-99), or with "early": true, for the week\'s reset, while it is at work (D-115); a run taken up before it cancels it first: CronDelete, then "set" scheduledWake.status "cancelled", endedAt and why in this same event');
    else if (Date.parse(p.resumeAt) !== Date.parse(w.resumeAt)) errors.push('scheduledWake.resumeAt: the paused run\'s resumeAt; with none (null) no wake is scheduled (D-99)');
    if (w.endedAt !== null && w.endedAt !== undefined) errors.push('scheduledWake.endedAt: null while the wake is scheduled');
    // A reset seen late (the limit stops this chat too) leaves nothing to schedule: a wake already past never fires (review-3-r1, F-01).
    if (typeof w.wakeAt === 'string' && typeof w.scheduledAt === 'string' && !(Date.parse(w.wakeAt) > Date.parse(w.scheduledAt))) errors.push('scheduledWake.wakeAt: later than scheduledAt; a reset more than 5 minutes past schedules no wake (D-99)');
  } else {
    if (typeof w.endedAt !== 'string' || !TIME_RE.test(w.endedAt)) errors.push(`scheduledWake.endedAt: when it ${w.status === 'fired' ? 'fired' : 'was cancelled'}`);
    if (w.status === 'cancelled' && (typeof w.why !== 'string' || !w.why)) errors.push('scheduledWake.why: what cancelled it (the person\'s word, a stop or a pause)');
  }
}

/**
 * `spend` (22, D-115), what `spend.mjs estimate` printed at the proposal: the figures `spend.mjs check` measures the next
 * part by (`basis`), the counters then, the cheaper versions, the person's word on a part that does not fit, with the
 * reset it holds until (`accept`), and the counters already warned of.
 */
function checkSpend(state, ids, errors) {
  const sp = state.spend;
  if (sp === undefined || sp === null) return;
  const from = 'as `spend.mjs estimate` prints it';
  if (!isObj(sp)) { errors.push(`spend: null, or the object "spend" ${from}`); return; }
  const known = new Set([...ids, ...(isObj(state.addendum) && Array.isArray(state.addendum.parts) ? state.addendum.parts.map((p) => p?.id) : [])]);
  const positive = (n) => Number.isFinite(n) && n > 0;
  const b = sp.basis;
  if (!isObj(b) || !isCount(b.runs) || !(b.usdPerWeight === null || positive(b.usdPerWeight)) || !(Number.isFinite(b.rest) && b.rest >= 0) || !positive(b.pace)) errors.push(`spend.basis: { runs, usdPerWeight, rest, pace }, ${from}; "usdPerWeight" null in a repo with no earlier run`);
  const time = (x) => x === undefined || x === null || (typeof x === 'string' && TIME_RE.test(x));
  if (isObj(sp.accept) && sp.accept.until !== undefined && !known.has(sp.accept.until)) errors.push(`spend.accept.until: the part their word holds up to, one of ${[...known].join(', ')}; got ${JSON.stringify(sp.accept.until)}`);
  if (!['all', 'fable'].every((k) => time(sp.counters?.[k]?.resetsAt))) errors.push(`spend.counters: { "all", "fable" }, each { "percent", "resetsAt" } with the reset in UTC, or null, ${from}`);
  if (![undefined, null, true, false].includes(sp.counters?.credits)) errors.push('spend.counters.credits: whether the account\'s credits are on, or null when it was not read');
  const a = sp.accept;
  if (a !== null && !(isObj(a) && SPEND_ACCEPTS.includes(a.word) && a.resetsAt !== undefined && time(a.resetsAt))) errors.push(`spend.accept: null, or what the person said to a part that does not fit, with the week's reset it holds until: { "word": "limit" | "credits", "resetsAt" }, "credits" only by the words that name them; got ${JSON.stringify(a ?? null)}`);
  if (!Array.isArray(sp.versions) || !sp.versions.every((v) => isObj(v) && isText(v.name) && isObj(v.parts))) errors.push('spend.versions: [{ "name", "parts": { "<part>": { "<role>": <its whole row> } }, "estimate" }], the cheaper versions, or an empty list');
  else for (const v of sp.versions) for (const id of Object.keys(v.parts)) if (!known.has(id)) errors.push(`spend.versions, ${v.name}: "${id}" is not a part`);
  if (sp.warnedAt !== undefined && (!isObj(sp.warnedAt) || !Object.entries(sp.warnedAt).every(([k, t]) => ['all', 'fable', 'unread'].includes(k) && (t === 'unknown' || (typeof t === 'string' && TIME_RE.test(t)))))) errors.push('spend.warnedAt: { "all", "fable" }, each the reset of the counter a push warned of, or "unknown"; and "unread", when one said that the limits could not be read');
}

function checkCriticRounds(state, part, label, errors) {
  if (Object.prototype.hasOwnProperty.call(part, 'reservedRound')) errors.push(`${label}.reservedRound: a 0.5 state has no reserved round; the review rounds a Critic round opens count apart, in criticReviewRounds, up to criticRoundLimit (D-88)`);
  const opened = part.criticReviewRounds;
  if (!isCount(opened)) return;
  if (isCount(part.rounds) && opened > part.rounds) errors.push(`${label}.criticReviewRounds: ${opened} review rounds opened by the Critic, more than the part's ${part.rounds} review rounds`);
  const past = pastCriticLimit(state, part, opened);
  if (past) errors.push(`${label}.criticReviewRounds: ${past}`);
}

/**
 * `tabs` (L10, D-87): the Terminal tabs this chat opened and has not closed yet, each
 * `{ id, title, part, by, openedAt }`. Whoever opens a tab closes it, since the app lets only the
 * session that opened one stop it: a tab of a part leaves the list when that part is done, and every
 * tab when the run is closed. A state without the field (before 0.5) has none.
 */
function checkTabs(state, ids, errors) {
  if (state.tabs === undefined || state.tabs === null) return;
  if (!Array.isArray(state.tabs)) { errors.push('tabs: must be a list of the Terminal tabs this chat opened and has not closed'); return; }
  const seen = new Set();
  state.tabs.forEach((t, n) => {
    const at = `tabs[${n}]`;
    if (!isObj(t) || typeof t.id !== 'string' || !t.id) { errors.push(`${at}: needs { id, title, part, by, openedAt }`); return; }
    if (seen.has(t.id)) errors.push(`${at}: the tab ${t.id} is listed twice`);
    seen.add(t.id);
    if (typeof t.by !== 'string' || !t.by) errors.push(`${at}.by: the session that opened it is missing (only that one can close it)`);
    if (typeof t.openedAt !== 'string') errors.push(`${at}.openedAt: missing`);
    if (t.title !== undefined && t.title !== null && typeof t.title !== 'string') errors.push(`${at}.title: must be text`);
    if (t.part !== null && t.part !== undefined) {
      if (!ids.has(t.part)) errors.push(`${at}.part: "${t.part}" is not a part`);
      else if (state.parts.find((p) => isObj(p) && p.id === t.part)?.status === 'done') errors.push(`${at}: part ${t.part} is done, so its tab ${t.id} is closed (stop_terminal_tab) and leaves the list`);
    }
  });
  if (state.tabs.length && typeof state.closedAt === 'string') errors.push(`tabs: a closed run holds no tab; close ${state.tabs.map((t) => (isObj(t) ? t.id : '?')).join(', ')} first`);
}

/**
 * The run's resources and who holds them (D11 of 0.3, D-95). `resources` is the profile's, copied by the
 * proposal: `{ "<name>": "exclusive" | ["<item>", …] }`, a list being a pool. A part's `uses` names some
 * of them. `locks` is `{ "<name>": [{ holder, item, at, lent }] }`: the holder a part (from its start to
 * its done) or "worker" (the pause worker, until its answer is decided); `item` the pool's item it got,
 * null for an exclusive resource; `lent` null, or `{ to: "worker", pause, at }` while the part, stopped at
 * a pause inside it, lends it to the worker.
 */
function checkLocks(state, errors) {
  const res = state.resources;
  if (res !== undefined && res !== null) {
    if (!isObj(res)) errors.push('resources: { "<name>": "exclusive" | ["<item>", …] }, the profile\'s (D-95)');
    else for (const [name, kind] of Object.entries(res)) {
      if (kind === 'exclusive') continue;
      if (!Array.isArray(kind) || kind.length === 0 || !kind.every((x) => typeof x === 'string' && x) || new Set(kind).size !== kind.length) errors.push(`resources.${name}: "exclusive", or a pool: the list of its items, each named once (D-95)`);
    }
  }
  const kinds = isObj(res) ? res : null;
  const parts = Array.isArray(state.parts) ? state.parts.filter(isObj) : [];
  if (kinds) for (const part of parts) {
    if (part.uses === undefined || part.uses === null) continue;
    if (!Array.isArray(part.uses) || !part.uses.every((x) => typeof x === 'string' && x)) { errors.push(`parts.${part.id}.uses: a list of the run's resources`); continue; }
    for (const name of part.uses) if (!Object.prototype.hasOwnProperty.call(kinds, name)) errors.push(`parts.${part.id}.uses: "${name}" is not a resource of the run (${Object.keys(kinds).join(', ') || 'none'}; the profile's resources, D-95)`);
    if (new Set(part.uses).size !== part.uses.length) errors.push(`parts.${part.id}.uses: a resource named twice`);
  }
  const locks = state.locks;
  if (locks === undefined || locks === null) return;
  if (!isObj(locks)) { errors.push('locks: { "<resource>": [{ holder, item, at, lent }] } (D-95)'); return; }
  for (const [name, held] of Object.entries(locks)) {
    const at = `locks.${name}`;
    if (!Array.isArray(held)) { errors.push(`${at}: the list of its holders, each { holder, item, at, lent } (D-95)`); continue; }
    if (held.length === 0) continue;
    const kind = kinds ? kinds[name] : undefined;
    if (kind === undefined) { errors.push(`${at}: "${name}" is not a resource of the run`); continue; }
    if (kind === 'exclusive' && held.length > 1) errors.push(`${at}: an exclusive resource has one holder; it has ${held.length}`);
    const items = new Set();
    const holders = new Set();
    held.forEach((h, k) => {
      const hat = `${at}[${k}]`;
      if (!isObj(h) || typeof h.holder !== 'string' || !h.holder || typeof h.at !== 'string') { errors.push(`${hat}: needs { holder, item, at, lent }`); return; }
      if (holders.has(h.holder)) errors.push(`${hat}: ${h.holder} holds ${name} twice`);
      holders.add(h.holder);
      const part = h.holder === WORKER ? null : parts.find((p) => p.id === h.holder);
      if (h.holder !== WORKER) {
        if (!part) errors.push(`${hat}.holder: "${h.holder}" is neither a part nor "${WORKER}"`);
        else {
          if (part.status !== 'working' && part.status !== 'paused') errors.push(`${hat}: part ${part.id} is "${part.status}"; a part holds its resources from its start to its done`);
          if (!(Array.isArray(part.uses) && part.uses.includes(name))) errors.push(`${hat}: part ${part.id} does not use ${name} (its uses)`);
        }
      }
      if (kind === 'exclusive' && h.item !== null && h.item !== undefined) errors.push(`${hat}.item: an exclusive resource has no item (null)`);
      if (Array.isArray(kind)) {
        if (!kind.includes(h.item)) errors.push(`${hat}.item: one of pool ${name}'s items (${kind.join(', ')})`);
        else if (items.has(h.item)) errors.push(`${hat}.item: ${h.item} is held twice; each holder of a pool gets an item of its own`);
        items.add(h.item);
      }
      if (h.lent === null || h.lent === undefined) return;
      const l = h.lent;
      if (h.holder === WORKER || !part) { errors.push(`${hat}.lent: only a part lends what it holds, to the worker`); return; }
      if (!isObj(l) || l.to !== WORKER || typeof l.pause !== 'string' || typeof l.at !== 'string') { errors.push(`${hat}.lent: { to: "${WORKER}", pause, at }`); return; }
      if (!(Array.isArray(part.pauses) && part.pauses.some((p) => isObj(p) && p.before === l.pause))) errors.push(`${hat}.lent.pause: "${l.pause}" is not a pause inside part ${part.id}`);
      // With its answer awaited the worker may be at work past the turn that lent it, and the run be paused, or ask something else, meanwhile (D-114).
      const awaited = isObj(state.pauseWorker?.call) && ['paused', 'waiting'].includes(state.status);
      if (state.current !== part.id || !(part.status === 'working' || (awaited && part.status === 'paused'))) errors.push(`${hat}.lent: lent while part ${part.id} is the part at work, stopped at its pause ${l.pause}`);
      if (awaited) return;
      const w = state.waiting;
      if (state.status === 'waiting') {
        if (!(isObj(w) && w.kind === 'pause' && w.part === part.id && w.inside === l.pause)) errors.push(`${hat}.lent: the run waits on something other than part ${part.id}'s pause ${l.pause}; the worker's loan ends with its answer (D-95)`);
      } else if (state.status !== 'running' && state.status !== 'reopened') errors.push(`${hat}.lent: a run "${state.status}" lends nothing; the part recovers ${name} when the worker ends (D-95)`);
    });
  }
}

/** `waiting` (kind prep) or `prepAhead`: the part with a prep pause and the step asked, not done yet. */
function checkPrepPointer(state, ptr, at, errors) {
  const part = isObj(ptr) && Array.isArray(state.parts) ? state.parts.find((p) => isObj(p) && p.id === ptr.part) : null;
  if (!part || !isObj(part.prep) || !Array.isArray(part.prep.steps)) { errors.push(`${at}.part: names a part with a prep pause`); return; }
  const n = ptr.step;
  if (!Number.isInteger(n) || n < 1 || n > part.prep.steps.length) errors.push(`${at}.step: one of part ${part.id}'s ${part.prep.steps.length} prep steps`);
  else if (isObj(part.prep.steps[n - 1]) && part.prep.steps[n - 1].doneAt) errors.push(`${at}.step: step ${n} of part ${part.id} is done already`);
}

/** The 1-based number of a prep step that exists in a part, or an error. */
function prepStepOf(part, step, what) {
  if (!isObj(part?.prep) || !Array.isArray(part.prep.steps)) throw new StateError(`${what}: part ${part?.id} has no prep pause`);
  if (!Number.isInteger(step) || step < 1 || step > part.prep.steps.length) throw new StateError(`${what}: step ${step} is not one of part ${part.id}'s ${part.prep.steps.length} prep steps`);
  return step;
}

/**
 * Every problem in a state, as a list of strings; empty when it is valid.
 * `text` is the file as read, for the duplicate-key check.
 */
export function validateState(state, { text = null, now = new Date() } = {}) {
  const errors = [];
  if (text !== null) for (const k of duplicateKeys(text)) errors.push(`duplicate key: ${k}`);
  if (!isObj(state)) return [...errors, 'the state is not a JSON object'];

  const version = state.version === undefined ? 1 : state.version;
  if (version !== 1 && version !== 2) errors.push(`version: ${state.version} is not 1 or 2`);
  walkTimes(state, '', now, errors);

  if (version === 1) {
    // baton 0.2: read and written back as it is, never upgraded in flight, with the statuses it had.
    if (typeof state.status !== 'string' || !state.status) errors.push('status: missing');
    if (state.baseSha) checkShaMap(state.baseSha, 'baseSha', errors, true);
    return errors;
  }
  if (!RUN_STATUSES.includes(state.status)) errors.push(`status: "${state.status}" is not one of ${RUN_STATUSES.join(', ')}`);

  for (const k of ['run', 'plan', 'title']) if (typeof state[k] !== 'string' || !state[k]) errors.push(`${k}: missing`);
  if (!isObj(state.proposal) || !isCount(state.proposal.revisions)) errors.push('proposal.revisions: missing');
  if (!Array.isArray(state.presses)) errors.push('presses: must be a list');
  if (!isCount(state.messagesSinceUser)) errors.push('messagesSinceUser: must be a count');
  if (!isCount(state.wakesSinceUser)) errors.push('wakesSinceUser: must be a count');
  if (typeof state.startedAt !== 'string') errors.push('startedAt: missing');
  if (typeof state.updatedAt !== 'string') errors.push('updatedAt: missing');
  if (!isObj(state.repos)) errors.push('repos: must be an object');
  // Fields that 0.3.1 added are required in a state that 0.3.1 started (it has `coordinators`).
  // A state of 0.3.0 (`legacy`) goes on to its end with what it was written with by hand: short
  // commits, a done part without `verified` or rounds, a critic row of its own shape (review r1 of the Critic, F-01).
  const v031 = Array.isArray(state.coordinators);
  const legacy = !v031;
  if (state.coordinators !== undefined && !v031) errors.push('coordinators: must be a list');
  // `coordinatorEvents` marks a state that 0.5 started (D-86): the proposal and the launch, apart from
  // the person's `presses`. A state of 0.4 or before goes on without it.
  const v05 = isV05(state);
  if (state.coordinatorEvents !== undefined && !v05) errors.push('coordinatorEvents: must be a list');
  // The most Critic rounds a part runs per set of rounds, and so the review rounds they open (L13, D-88).
  if (v05 && (!isCount(state.criticRoundLimit) || state.criticRoundLimit === 0)) errors.push('criticRoundLimit: a 0.5 state holds the Critic\'s round limit, a count from 1 (the plan\'s criticRounds=, else the profile\'s, else 3)');
  // The most rounds of a part's audit by batches (D-116); a run proposed before 0.8 has none.
  if (state.auditRoundLimit !== undefined && state.auditRoundLimit !== null && (!isCount(state.auditRoundLimit) || state.auditRoundLimit === 0)) errors.push('auditRoundLimit: the most rounds of a part\'s audit by batches, a count from 1 (the plan\'s auditRounds=, else the profile\'s, else 3; D-116)');
  // A part's review rounds (L15, D-90): the plan's reviewRounds=, else the profile's, else 3.
  if (v05 && (!isCount(state.reviewRounds) || state.reviewRounds === 0)) errors.push('reviewRounds: a 0.5 state holds a part\'s review rounds, a count from 1 (the plan\'s reviewRounds=, else the profile\'s, else 3; D-90)');
  // The sessions kept open ahead of the part at work (40, D-92): 0 opens none. A per-plan run has one session.
  if (state.openAhead !== undefined && state.openAhead !== null) {
    if (!isCount(state.openAhead)) errors.push('openAhead: the sessions kept open ahead of the part at work, a count; 0 opens none (the profile\'s openAhead, else 4; D-92, D-114)');
    else if (state.openAhead > 0 && state.sessions === 'per-plan') errors.push('openAhead: a per-plan run has one session for the plan, so it opens none ahead (0; D-92)');
  }
  // The repos the `snapshot` hook records (L15, D-90): the plan's snapshot=, or null for its default,
  // the run's repos other than the root, whose gitlinks are what a snapshot records.
  if (state.snapshotRepos !== undefined && state.snapshotRepos !== null) {
    const r = state.snapshotRepos;
    if (!Array.isArray(r) || r.length === 0 || !r.every((x) => typeof x === 'string' && x)) errors.push('snapshotRepos: the repos the snapshot hook records (the plan\'s snapshot=), a non-empty list of repo names, or null for its default (D-90)');
    else for (const name of r) {
      if (name === 'root') errors.push('snapshotRepos: "root" holds the gitlinks a snapshot records, never one of its repos (D-90)');
      else if (!isObj(state.repos) || !Object.prototype.hasOwnProperty.call(state.repos, name)) errors.push(`snapshotRepos: "${name}" is not a repo of the run`);
    }
  }
  if (v05) {
    // The pause worker's approved row (L10, D-89). `worker` is the one session of a 0.2 state, never this.
    const w = state.pauseWorker;
    if (!isObj(w) || typeof w.model !== 'string' || !w.model || typeof w.effort !== 'string' || !w.effort) errors.push('pauseWorker: a 0.5 state holds the pause worker\'s approved row, { model, effort }, the one the table recommended and the proposal wrote (D-89, D-97)');
    // Its call, while the answer is awaited: the app may give it in a later turn, as a notice (D-114).
    const call = isObj(w) ? w.call ?? null : null;
    if (call !== null && (!isObj(call) || (call.id !== null && !isText(call.id)) || typeof call.at !== 'string' || !TIME_RE.test(call.at) || !isText(call.for) || !(call.part === null || (Array.isArray(state.parts) && state.parts.some((p) => p?.id === call.part))) || (call.replaces !== undefined && !isText(call.replaces)))) errors.push('pauseWorker.call: { id, at, part, for }: the id the Agent call gave (null until it is written), when it was made, in UTC, the part that waits for its answer (null for a check after a wait), and what goes on with it; "replaces", the id of the one that stopped; null once the answer is decided (D-114)');
    if (state.worker !== undefined) errors.push('worker: the one session of a 0.2 state (version 1); the pause worker\'s row is pauseWorker (D-89)');
    checkDelegated(state, errors);
  }
  if (v05) {
    state.coordinatorEvents.forEach((e, n) => {
      if (!isObj(e) || typeof e.at !== 'string' || !COORDINATOR_EVENTS.includes(e.what)) errors.push(`coordinatorEvents[${n}]: must be { at, what: ${COORDINATOR_EVENTS.join(' | ')}, turn }`);
    });
  }

  const launched = LAUNCHED.includes(state.status);
  if (launched) {
    if (!isObj(state.proposal) || typeof state.proposal.approvedAt !== 'string') errors.push(`proposal.approvedAt: a run "${state.status}" must have an approved table`);
    if (typeof state.workerRunDir !== 'string' || !state.workerRunDir) errors.push(`workerRunDir: missing in a run "${state.status}"`);
  }
  if (isObj(state.repos)) {
    for (const [name, repo] of Object.entries(state.repos)) {
      if (!isObj(repo)) { errors.push(`repos.${name}: must be an object`); continue; }
      if (launched && (repo.baseSha === null || repo.baseSha === undefined)) errors.push(`repos.${name}.baseSha: missing in a run "${state.status}"`);
      checkShaMap(repo.baseSha, `repos.${name}.baseSha`, errors, legacy);
      checkShaMap(repo.branchSha, `repos.${name}.branchSha`, errors, legacy);
      // The repo's own gates (D-93), as the profile writes them: a command, or an object with `run`.
      if (repo.gates !== undefined && repo.gates !== null) {
        if (!Array.isArray(repo.gates)) errors.push(`repos.${name}.gates: must be a list of gates`);
        else repo.gates.forEach((g, k) => {
          if (!(typeof g === 'string' && g.trim()) && !(isObj(g) && typeof g.run === 'string' && g.run.trim())) errors.push(`repos.${name}.gates[${k}]: a command, or an object with "run"`);
        });
      }
    }
  }

  const ids = new Set();
  if (!Array.isArray(state.parts) || state.parts.length === 0) errors.push('parts: must be a non-empty list');
  else state.parts.forEach((part, n) => {
    const at = `parts[${n}]`;
    if (!isObj(part)) { errors.push(`${at}: must be an object`); return; }
    const pid = part.id;
    const label = typeof pid === 'string' ? `parts.${pid}` : at;
    if (typeof pid !== 'string' || !pid) errors.push(`${at}.id: missing`);
    else if (ids.has(pid)) errors.push(`${label}: the id is used twice`);
    else ids.add(pid);
    checkSize(part, label, errors);
    if (!PART_STATUSES.includes(part.status)) errors.push(`${label}.status: "${part.status}" is not one of ${PART_STATUSES.join(', ')}`);
    checkRow(part.implementer, `${label}.implementer`, errors);
    checkRow(part.reviewer, `${label}.reviewer`, errors);
    if (!legacy && part.critic !== null && part.critic !== undefined) checkRow(part.critic, `${label}.critic`, errors);
    if (!Array.isArray(part.repos)) errors.push(`${label}.repos: must be a list`);
    checkShaMap(part.startSha, `${label}.startSha`, errors, legacy);
    checkShaMap(part.endSha, `${label}.endSha`, errors, legacy);
    // `rounds` counts the part's review rounds and `criticRounds` its Critic rounds, apart (43);
    // `criticReviewRounds`, the review rounds among `rounds` that a Critic round opened (L13, D-88).
    for (const k of ['rounds', 'criticRounds', 'criticReviewRounds', 'extraCriticRounds', 'auditRounds', 'extraAuditRounds', 'inboxSent', 'inbox', 'inboxMessaged', 'retries']) if (part[k] !== undefined && !isCount(part[k])) errors.push(`${label}.${k}: must be a count`);
    if (v05) checkCriticRounds(state, part, label, errors);
    const pastAudit = isCount(part.auditRounds) ? pastAuditLimit(state, part, part.auditRounds) : null;
    if (pastAudit) errors.push(`${label}.auditRounds: ${pastAudit}`);
    const skipped = part.criticSkipped !== undefined && part.criticSkipped !== null;
    if (skipped && (!isText(part.criticSkipped) || !part.critic?.when || part.criticRounds > 0 || part.criticReviewRounds > 0)) errors.push(`${label}.criticSkipped: why the part's Critic did not run, in a part whose Critic row has a "when" and that ran no Critic round (D-110)`);
    // A pause's step of the person (L4, D-89): null when its text asks none, so a plan-pause delegated
    // for the pauses with no step of the person covers it; else the step, in a few words.
    if (part.pauseStep !== undefined && part.pauseStep !== null && (typeof part.pauseStep !== 'string' || !part.pauseStep)) errors.push(`${label}.pauseStep: the person's step at the pause before the part, in a few words, or null when its text asks none (D-89)`);
    if (Array.isArray(part.pauses)) part.pauses.forEach((p, k) => {
      if (isObj(p) && p.step !== undefined && p.step !== null && (typeof p.step !== 'string' || !p.step)) errors.push(`${label}.pauses[${k}].step: the person's step at that pause, or null when its text asks none (D-89)`);
    });
    // A session opened ahead keeps the chat that opened it and when (D-92): both, or neither.
    if (isObj(part.session) && (part.session.openedBy !== undefined || part.session.openedAt !== undefined)) {
      const { openedBy, openedAt } = part.session;
      if (typeof openedBy !== 'string' || !openedBy) errors.push(`${label}.session.openedBy: the session id of the chat that opened it ahead (D-92)`);
      if (typeof openedAt !== 'string' || !TIME_RE.test(openedAt)) errors.push(`${label}.session.openedAt: when it was opened ahead, in UTC (D-92)`);
    }
    if (part.replacedSessions !== undefined) {
      if (!Array.isArray(part.replacedSessions) || !part.replacedSessions.every((x) => typeof x === 'string' && x)) errors.push(`${label}.replacedSessions: must be a list of session ids`);
      else if (part.replacedSessions.includes(sessionIdOf(part))) errors.push(`${label}.session.id: a session this chat replaced is never the part's again (replacedSessions, D-81)`);
    }
    if (part.subagent !== undefined && part.subagent !== null) checkSubagent(part.subagent, `${label}.subagent`, errors);
    if (part.subagentIds !== undefined && (!Array.isArray(part.subagentIds) || !part.subagentIds.every(isText))) errors.push(`${label}.subagentIds: the ids of the part's subagents, a list the script keeps (D-114)`);
    const wait = part.monitorWait;
    if (wait !== undefined && wait !== null && (!isObj(wait) || !isCount(wait.n) || ['since', 'askedAt'].some((k) => wait[k] !== null && (typeof wait[k] !== 'string' || !TIME_RE.test(wait[k]))))) errors.push(`${label}.monitorWait: { n, since, askedAt }, the turn ends in a row with the session's own Monitor at work, when the first came and when the message went out, each null or in UTC (D-109)`);
    const miss = part.noBlock;
    if (miss !== undefined && miss !== null && (!isObj(miss) || !isCount(miss.n) || !isCount(miss.asked) || (miss.askedAt !== null && (typeof miss.askedAt !== 'string' || !TIME_RE.test(miss.askedAt))) || (miss.sentAt !== undefined && miss.sentAt !== null && (typeof miss.sentAt !== 'string' || !TIME_RE.test(miss.sentAt))) || (miss.skipped !== undefined && !isCount(miss.skipped)))) errors.push(`${label}.noBlock: { n, asked, askedAt, sentAt, skipped }, the turn ends in a row with no result, the messages that asked for it, when the first and the last went out, null or in UTC, and the "n" that came under a minute after one, if any (D-109)`);
    const raised = part.implementer?.raised;
    if (raised !== undefined && raised !== null && (!isObj(raised) || typeof raised.effort !== 'string' || typeof raised.at !== 'string' || !TIME_RE.test(raised.at))) errors.push(`${label}.implementer.raised: { "effort", "at": "$now" }, the effort the part's session was raised to after its start, with "refused": true when the raise was denied (D-109)`);
    const accepted = part.implementer?.accepted;
    if (accepted !== undefined && accepted !== null && !isText(accepted)) errors.push(`${label}.implementer.accepted: the effort, below its row, that the person let the part start at, written by the launch; null once they ask for its row ("The ceiling" in ${PLUGIN}/prompts/models.md)`);
    const offered = part.implementer?.raiseOffered;
    if (offered !== undefined && offered !== null && (typeof offered !== 'string' || !TIME_RE.test(offered))) errors.push(`${label}.implementer.raiseOffered: when the raise to the part's row was offered, in UTC, written by the script (D-109)`);
    const asked = part.implementer?.raiseAsked;
    if (asked !== undefined && asked !== null && (typeof asked !== 'string' || !TIME_RE.test(asked))) errors.push(`${label}.implementer.raiseAsked: "$now", when the person asked for the raise in a turn that says they are leaving (D-109)`);
    if (v031) for (const k of ['supervisorDecisions', 'rows']) if (!isCount(part[k])) errors.push(`${label}.${k}: must be a count`);
    checkPrep(part, label, errors);
    if (part.status === 'working' || part.status === 'paused' || part.status === 'done') {
      if (!isObj(part.startSha) || Object.keys(part.startSha).length === 0) errors.push(`${label}.startSha: missing in a part "${part.status}"`);
      // A part at work has no `startedAt` until its start goes out: its session, a card's session
      // adopted, a message to its session or the subagent (D-86). A part done had one.
      // A start by message whose `sent` went on another event of the list leaves it null (review-1-r6, F-01):
      // `set` may not write it, so the refusal names the event that does.
      if (v031 && part.status === 'done' && typeof part.startedAt !== 'string') errors.push(`${label}.startedAt: missing in a part "done"; apply first a "session" event for part ${part.id} with its session and "createdAt" the time its start went out (its "next" line in events.jsonl), which sets it`);
      if (part.startedAt !== null && part.startedAt !== undefined && typeof part.startedAt !== 'string') errors.push(`${label}.startedAt: a time, or null until the part's start goes out`);
    }
    if (part.status === 'done' && v05 && !Array.isArray(part.reviewerUsage)) errors.push(`${label}.reviewerUsage: missing in a part "done" of a 0.5 state (the result's reviewer_usage, D-86)`);
    if (part.status === 'done' && v031) {
      if (!isObj(part.endSha) || Object.keys(part.endSha).length === 0) errors.push(`${label}.endSha: missing in a part "done"`);
      if (!isObj(part.verified)) errors.push(`${label}.verified: missing in a part "done"`);
      if (!isCount(part.rounds) || part.rounds === 0) errors.push(`${label}.rounds: a part "done" had at least one review round`);
      if (isObj(part.critic) && !skipped && (!isCount(part.criticRounds) || part.criticRounds === 0)) errors.push(`${label}.criticRounds: a part "done" with a Critic had at least one Critic round`);
      if (typeof part.doneAt !== 'string') errors.push(`${label}.doneAt: missing in a part "done"`);
    }
  });

  if (state.current !== null && state.current !== undefined && !ids.has(state.current)) errors.push(`current: "${state.current}" is not a part`);
  if (state.status === 'running' || state.status === 'reopened') {
    if (state.current === null || state.current === undefined) errors.push(`current: a run "${state.status}" must name its current part`);
    else {
      // `done` is the moment between a part's done and what follows it (the next part, the delivery).
      const part = state.parts.find((p) => p && p.id === state.current);
      if (part && part.status !== 'working' && part.status !== 'done') errors.push(`current: part ${state.current} is "${part.status}", not at work or just done, in a run "${state.status}"`);
    }
  }
  checkReopens(state, ids, errors);
  if (state.status === 'waiting') {
    if (!isObj(state.waiting) || !WAITING_KINDS.includes(state.waiting.kind)) errors.push(`waiting.kind: a run "waiting" needs one of ${WAITING_KINDS.join(', ')}`);
    else if (state.waiting.kind === 'machine' && !ids.has(state.waiting.part)) errors.push('waiting.part: a run waiting on the machine check names the part it holds');
    else if (state.waiting.kind === 'prep') checkPrepPointer(state, state.waiting, 'waiting', errors);
    // The sessions never wait for a resource (D-95): the parts run one at a time and the worker ends in the
    // coordinator's turn, so a part stopped at a pause lends the worker what it holds instead.
    else if (state.waiting.kind === 'resource' && v05) errors.push('waiting.kind: "resource" is not used: no session waits for a resource; at a pause inside a part, the part lends the worker what it holds (D-95)');
  }
  checkLocks(state, errors);
  if (isObj(state.waiting) && state.waiting.findings !== undefined && state.waiting.findings !== null) checkFindingsHold(state, errors);
  if (isObj(state.waiting) && state.waiting.noResult === true && (state.waiting.kind !== 'blocked' || !ids.has(state.waiting.part) || registerHolds(state.waiting))) errors.push('waiting.noResult: true is a wait on a session\'s silence, of kind "blocked", with its "part" and no "findings" but "none" (D-109)');
  checkTabs(state, ids, errors);
  // A prep pause's step asked ahead, while the parts before it run (69, D-83).
  if (state.prepAhead !== undefined && state.prepAhead !== null) checkPrepPointer(state, state.prepAhead, 'prepAhead', errors);
  checkSheet(state, ids, errors);
  // The parts the profile's machine check runs before, as the proposal read them against the plan (D-82).
  if (state.machineParts !== undefined && state.machineParts !== null) {
    if (!Array.isArray(state.machineParts)) errors.push('machineParts: a list of part ids, or null without a machine check');
    else for (const id of state.machineParts) if (!ids.has(id)) errors.push(`machineParts: "${id}" is not a part`);
  }
  if (state.status === 'paused') {
    const p = state.paused;
    if (!isObj(p) || typeof p.at !== 'string' || typeof p.from !== 'string' || !Array.isArray(p.parts)) errors.push('paused: a run "paused" needs { at, from, parts }');
    else if (p.reason !== undefined && p.reason !== null) {
      if (!PAUSE_REASONS.includes(p.reason)) errors.push(`paused.reason: "${p.reason}" is not one of ${PAUSE_REASONS.join(', ')}`);
      // The usage limit's reset, when the app said it; null when it did not.
      else if (p.reason === 'usage-limit' && p.resumeAt !== null && (typeof p.resumeAt !== 'string' || !TIME_RE.test(p.resumeAt))) errors.push('paused.resumeAt: a pause for the usage limit holds the reset\'s time, or null when the app gave none');
    }
  }
  checkScheduledWake(state, errors);
  checkSpend(state, ids, errors);
  checkUpgrades(state, errors);
  if (state.status === 'closing') {
    const notDone = state.parts.find((p) => isObj(p) && p.id === state.current && p.status !== 'done');
    // `review`: the final review of the pull request runs in a session before the delivery publishes (D-78).
    if (!isObj(state.closing) || !CLOSING_PHASES.includes(state.closing.phase)) errors.push(`closing.phase: a run "closing" needs one of ${CLOSING_PHASES.join(', ')}, the phase that is on. When none is (the current part is not "done"${notDone ? `: ${notDone.id} is "${notDone.status}", so its own work goes on` : ''}; the person's answer ended it, or answers a pause, a prep step, the machine check, a yes to publish or the findings register), write "status": "running" with "closing.phase": null, or the status the run had when the wait was set over it ("delivered", say)`);
    // `local-ci`: the replica was sent, so the state says so and names the heads it runs on.
    else if (state.closing.phase === 'local-ci' && !(isObj(state.delivery) && isObj(state.delivery.localCi) && state.delivery.localCi.replica === 'sent' && isObj(state.delivery.localCi.heads) && Object.keys(state.delivery.localCi.heads).length)) errors.push('closing.phase: "local-ci" needs delivery.localCi with replica "sent" and the heads it runs on');
    // `steps`: one step at work, and none of its FIX parts still to finish: the close waits for them (D-94).
    else if (state.closing.phase === 'steps') {
      const w = Array.isArray(state.closing.steps) ? state.closing.steps.find((st) => isObj(st) && st.status === 'working') : null;
      if (!w) errors.push('closing.phase: "steps" needs the step at work, one "working" in closing.steps');
      else {
        const open = (Array.isArray(w.fix) ? w.fix : []).filter((id) => { const p = state.parts.find((q) => isObj(q) && q.id === id); return !p || p.status !== 'done'; });
        if (open.length) errors.push(`closing.phase: "steps" while ${open.join(', ')} of ${w.step} is not done; the close waits for its FIX`);
      }
    }
  }
  // The close's end writes `delivered` with the phase back to null (probe P9-a left "steps" there).
  if (state.status === 'delivered' && isObj(state.closing) && state.closing.phase === 'steps') errors.push('closing.phase: a delivered run is not on the close\'s steps: its end sets it to null with "delivered"');
  // With `merge` the close comes before the merge, whichever way step 0 led to step 1 (review-9-r2 F-01).
  if (state.status === 'delivered' && isObj(state.delivery) && state.delivery.mode === 'merge' && isObj(state.closing) && Array.isArray(state.closing.steps)) {
    const left = state.closing.steps.filter((st) => isObj(st) && (st.status === 'pending' || st.status === 'working')).map((st) => st.step);
    if (left.length) errors.push(`closing.steps: ${left.join(', ')} not finished, and a merge delivered: with merge the close ends before step 1 merges`);
  }
  checkCloseSteps(state, ids, errors);
  // The CI after publishing (D-93): what `delivery.mjs checks` said per repo, and the replica.
  if (isObj(state.delivery) && state.delivery.localCi !== undefined && state.delivery.localCi !== null) {
    const l = state.delivery.localCi;
    if (!isObj(l) || typeof l.at !== 'string') errors.push('delivery.localCi: needs { at, replica }');
    else {
      if (!REPLICA_STATES.includes(l.replica)) errors.push(`delivery.localCi.replica: "${l.replica}" is not one of ${REPLICA_STATES.join(', ')}`);
      for (const k of ['unavailable', 'red', 'pending']) if (l[k] !== undefined && !(Array.isArray(l[k]) && l[k].every((r) => isObj(state.repos) && Object.prototype.hasOwnProperty.call(state.repos, r)))) errors.push(`delivery.localCi.${k}: a list of the run's repos`);
      if (l.heads !== undefined && l.heads !== null) {
        if (!isObj(l.heads)) errors.push('delivery.localCi.heads: { "<repo>": "<its published head>" }');
        else for (const [repo, sha] of Object.entries(l.heads)) {
          if (!isObj(state.repos) || !Object.prototype.hasOwnProperty.call(state.repos, repo)) errors.push(`delivery.localCi.heads: "${repo}" is not a repo of the run`);
          else if (typeof sha !== 'string' || !/^[0-9a-f]{7,40}$/.test(sha)) errors.push(`delivery.localCi.heads.${repo}: a commit`);
        }
      }
    }
  }
  // The delivery's size, one entry per delivery (3, D-78), the plan's scope and the final review's row.
  if (isObj(state.delivery) && state.delivery.size !== undefined) {
    if (!Array.isArray(state.delivery.size)) errors.push('delivery.size: must be a list, one entry per delivery');
    else state.delivery.size.forEach((e, n) => {
      const at = `delivery.size[${n}]`;
      if (!isObj(e) || typeof e.at !== 'string' || !isObj(e.repos)) { errors.push(`${at}: needs { at, kind, repos }`); return; }
      if (e.kind !== undefined && !['final', 'partial'].includes(e.kind)) errors.push(`${at}.kind: "${e.kind}" is not final or partial`);
      if (e.outcome !== undefined && e.outcome !== null && !['published', 'branch', 'none'].includes(e.outcome)) errors.push(`${at}.outcome: "${e.outcome}" is not published, branch or none`);
      for (const [repo, c] of Object.entries(e.repos)) {
        if (!isObj(c) || !isCount(c.files) || !isCount(c.added) || !isCount(c.deleted)) errors.push(`${at}.repos.${repo}: needs the counts files, added and deleted`);
      }
    });
  }
  if (state.scope !== undefined && state.scope !== null) {
    if (!isObj(state.scope)) errors.push('scope: must be null or the files expected per repo');
    else for (const [repo, n] of Object.entries(state.scope)) if (!isCount(n)) errors.push(`scope.${repo}: must be a count of files`);
  }
  if (state.finalReview !== undefined && state.finalReview !== null) {
    checkRow(state.finalReview, 'finalReview', errors);
    const first = isObj(state.finalReview) ? state.finalReview.firstRound : null;
    if (first !== undefined && first !== null) checkRow(first, 'finalReview.firstRound', errors);
  }
  if (state.status === 'delivered' && (!isObj(state.delivery) || typeof state.delivery.mode !== 'string')) errors.push('delivery.mode: missing in a run "delivered"');
  return errors;
}

// ---------------------------------------------------------------- applying

function replaceNow(value, now) {
  if (value === '$now') return now;
  if (Array.isArray(value)) return value.map((v) => replaceNow(v, now));
  if (isObj(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, replaceNow(v, now)]));
  return value;
}

function setPath(target, dotted, value) {
  const keys = dotted.split('.');
  let obj = target;
  for (const k of keys.slice(0, -1)) {
    if (!isObj(obj[k])) obj[k] = {};
    obj = obj[k];
  }
  obj[keys[keys.length - 1]] = value;
}

function getPath(target, dotted) {
  return dotted.split('.').reduce((o, k) => (isObj(o) ? o[k] : undefined), target);
}

function guard(dotted, protectedSet, where) {
  for (const p of protectedSet) {
    if (dotted === p || dotted.startsWith(`${p}.`) || p.startsWith(`${dotted}.`)) {
      throw new StateError(`${where} may not set "${dotted}": the script writes it from the event itself`);
    }
  }
}

function findPart(state, id, event) {
  if (typeof id !== 'string' || !id) throw new StateError(`event "${event}" needs "part"`);
  const part = (state.parts || []).find((p) => p.id === id);
  if (!part) throw new StateError(`part "${id}" is not in the state`);
  return part;
}

/**
 * A `presses` entry: the person's message or button. In a 0.5 state each holds its turn
 * (`trace.turn`), and a turn of the person holds one entry, the first event's (D-86).
 */
function addPress(state, what, now, turn = null) {
  if (!Array.isArray(state.presses)) state.presses = [];
  if (!isV05(state)) { state.presses.push({ at: now, what }); return; }
  if (turn !== null && state.presses.some((p) => isObj(p) && p.turn === turn)) return;
  state.presses.push({ at: now, what, turn });
}

function personSpoke(state, what, now, turn = null) {
  state.messagesSinceUser = 0;
  state.wakesSinceUser = 0;
  addPress(state, what, now, turn);
}

/**
 * The `presses` entry an event writes, or null: `person`, or the person's yes in `words`
 * (`approve`, `propose` with `words`, `addendum` with `words`). A `reopen`'s `words` are the
 * person's report, written after the `update` with `person` that opens its turn: no entry.
 */
function pressOf(ev) {
  if (typeof ev.person === 'string' && ev.person) return ev.person;
  if (typeof ev.words !== 'string' || !ev.words) return null;
  if (ev.event === 'approve' || ev.event === 'propose') return 'approve';
  if (ev.event === 'addendum') return 'approve addendum';
  return null;
}

/**
 * A turn of the person (D-86), in a 0.5 state: an event with `trace.origin: "person"` names its
 * `trace.turn`, and is taken only when that turn already has its `presses` entry or the event
 * writes it (`person`, or the yes in `words`). A second event of the turn passes, adding nothing.
 */
function checkTurn(s, ev) {
  const t = isObj(ev.trace) ? ev.trace : {};
  // The scheduled wake's turn (L2, D-99) is not the person's, in a state of any version: it resets no count and writes no presses entry.
  if (t.origin === 'scheduled' && pressOf(ev) !== null) throw new StateError('the scheduled wake\'s turn ("trace.origin": "scheduled") is not the person\'s: no "person" or yes in "words" (D-99)');
  if (!isV05(s)) return;
  if (t.origin !== 'person') return;
  if (typeof t.turn !== 'string' || !t.turn) throw new StateError('an event of the person\'s turn ("trace.origin": "person") names its turn: "trace.turn"');
  if (pressOf(ev) !== null) return;
  const has = (Array.isArray(s.presses) ? s.presses : []).some((p) => isObj(p) && p.turn === t.turn);
  if (!has) throw new StateError(`turn ${t.turn} of the person has no presses entry yet: its first event carries "person" (or the person's yes in "words"), D-86`);
}

function newPartFields(part) {
  for (const [k, v] of Object.entries({ supervisorDecisions: 0, rows: 0, retries: 0, replanned: false, startedAt: null, doneAt: null })) {
    if (part[k] === undefined) part[k] = v;
  }
  if (part.decisions !== undefined) {
    // 0.3.0's single counter: kept as rows, the count of every decisions.md row (54).
    if (!part.rows) part.rows = part.decisions;
    delete part.decisions;
  }
}

// The id a part's `session` held before a write: a string, or null when it has none.
function sessionIdOf(part) {
  return isObj(part.session) && typeof part.session.id === 'string' ? part.session.id : null;
}

// A part whose session id changes keeps the id it lost in `replacedSessions` (D-81): a session
// this chat replaced (the watchdog's new session, a lost one started again) is never adopted again
// by its name, even when the turn breaks before the new id is written (review-5-r7, F-01).
function retireSession(part, before) {
  if (before === null || sessionIdOf(part) === before) return;
  if (!Array.isArray(part.replacedSessions)) part.replacedSessions = [];
  if (!part.replacedSessions.includes(before)) part.replacedSessions.push(before);
}

/**
 * What was said of the session a part lost is not its next one's (D-109, D-116): the counts of its silence, its raise
 * and what it attended of the inbox, which the next one reads from entry 1. A part already `done` keeps its raise and
 * `inbox`: the session of its delivery or its close takes its id, does no work of the part, and reads only what is
 * written after its start. So an entry that went to the one before it and that nobody attended is to send again; so too
 * one that a lost subagent of the phase got in its prompt (`subagent.read`), and none of those before it.
 */
function forgetSession(part) {
  for (const k of ['monitorWait', 'noBlock', 'inboxMessaged']) delete part[k];
  if (part.status === 'done') {
    if (isCount(part.subagent?.read)) part.inbox = part.subagent.read;
    return;
  }
  delete part.inbox;
  if (isObj(part.implementer)) for (const k of ['raised', 'raiseOffered']) delete part.implementer[k];
}

function switchCoordinator(state, coordinator, now) {
  if (!isObj(coordinator) || typeof coordinator.sessionId !== 'string') throw new StateError('"coordinator" needs { sessionId, model, effort }');
  // `coordinators` marks a state that 0.3.1 started (it is asked for 0.3.1's fields): a state of 0.3.0
  // goes on without the list, so its earlier parts are not asked for times they never had.
  if (Array.isArray(state.coordinators)) {
    const last = state.coordinators[state.coordinators.length - 1];
    if (!last || last.sessionId !== coordinator.sessionId) {
      state.coordinators.push({ sessionId: coordinator.sessionId, model: coordinator.model ?? null, effort: coordinator.effort ?? null, since: now });
    }
  }
  state.coordinator = { sessionId: coordinator.sessionId, model: coordinator.model ?? null, effort: coordinator.effort ?? null };
}

const INVENTORY_SHAPE = '{ "exit": 0 | 1 | 2, "applies": true | false }, with "counted": <the rows you counted> for exit 2, and "accepted": "<the person\'s words>" for exit 1';

/**
 * `inventory` and `batches` of a `done` (11, D-103): the exit code and `applies` of the two calls the
 * coordinator makes itself, `batches.mjs inventory` (check 3b, or 3d's with --after) and `batches.mjs
 * check` (3c). `applies: false` and exit 0 hold. Exit 1 sends the part back, so it is done only on the
 * person's words (`accepted`). Exit 2 is the script unable to read: the inventory needs the count made by
 * hand (`counted`), the audit batches do not. It checks that the answer is said, not that the call ran.
 * Returns the fields to keep on the part. An older state is asked for nothing.
 */
function checkDoneChecks(ev, id, required) {
  const out = {};
  for (const [key, title] of [['inventory', '"The inventory" (check 3b)'], ['batches', '"The audit batches" (check 3c)']]) {
    const v = ev[key];
    if (isObj(v)) out[key] = structuredClone(v);
    if (!required || (key === 'batches' && (v === undefined || v === null))) continue;
    const where = `${title}, in the checks of a "done" in ${PLUGIN}/skills/event/done.md`;
    const refuse = (why) => { throw new StateError(`part ${id}: ${why}. "${key}" is what \`batches.mjs ${key === 'batches' ? 'check' : 'inventory'}\` answered: ${key === 'batches' ? INVENTORY_SHAPE.replace(' "counted": <the rows you counted> for exit 2, and', '') : INVENTORY_SHAPE} (${where})`); };
    if (!isObj(v)) refuse(`"done" needs "${key}"`);
    if (v.applies === false) continue;
    if (![0, 1, 2].includes(v.exit)) refuse(`"${key}.exit" is the call's exit code, 0, 1 or 2; got ${JSON.stringify(v.exit)}`);
    if (v.exit === 1 && (typeof v.accepted !== 'string' || !v.accepted.trim())) refuse(`"${key}" with exit 1 does not hold, so the part goes back to its session, or to the person the second time; it is done only with "accepted", their words`);
    if (key === 'inventory' && v.exit === 2 && !isCount(v.counted)) refuse('"inventory" with exit 2 could not be checked: count the rows by hand and give "counted"');
  }
  return out;
}

// `trace` goes to events.jsonl, and since 0.5 also decides (D-86): `origin` and `turn` whether an
// event of the person's turn is taken (its `turn` goes into the presses entry), `start` the part's
// `startedAt` at a `next`. It never enters the state otherwise.
function checkTrace(trace, now) {
  if (trace === undefined) return;
  if (!isObj(trace)) throw new StateError('"trace" is { origin, turn, decision, start }, each optional');
  for (const k of Object.keys(trace)) {
    if (!['origin', 'turn', 'decision', 'start'].includes(k)) throw new StateError(`"trace" has no field "${k}": only origin, turn, decision and start`);
  }
  if (trace.turn !== undefined && trace.turn !== null) {
    if (typeof trace.turn !== 'string' || !TIME_RE.test(trace.turn) || Number.isNaN(Date.parse(trace.turn))) throw new StateError(`"trace.turn" is the turn's id: the UTC time the turn's first message of reads printed (date -u +%Y-%m-%dT%H:%M:%SZ); got "${trace.turn}"`);
    if (Date.parse(trace.turn) > Date.parse(now)) throw new StateError(`"trace.turn" ${trace.turn} is in the future (now ${now})`);
  }
  if (trace.origin !== undefined && trace.origin !== null && !TRACE_ORIGINS.includes(trace.origin)) throw new StateError(`"trace.origin" must be one of ${TRACE_ORIGINS.join(', ')}; got "${trace.origin}"`);
  if (trace.start !== undefined && trace.start !== null && !TRACE_STARTS.includes(trace.start)) throw new StateError(`"trace.start" must be one of ${TRACE_STARTS.join(', ')}; got "${trace.start}"`);
  if (trace.decision !== undefined && trace.decision !== null && (typeof trace.decision !== 'string' || trace.decision.length > TRACE_DECISION_MAX)) {
    throw new StateError(`"trace.decision" is a short text (at most ${TRACE_DECISION_MAX} characters): the decision in a few words, as its decisions.md row says it`);
  }
}

/**
 * The line an applied event adds to events.jsonl (12, D-84): when, what opened the turn, the part,
 * the decision, the counters as the event left them, and how a session was reached; since 0.5 also
 * the person's `turn` (D-86). Without a `trace.origin`, an event with `person` or the person's yes in
 * `words` came from the person, and one with `wake` from a session.
 */
export function traceLine(state, ev, now) {
  const t = isObj(ev.trace) ? ev.trace : {};
  const partId = typeof ev.part === 'string' ? ev.part : (state.current ?? null);
  const part = (state.parts || []).find((p) => isObj(p) && p.id === partId) || null;
  const origin = t.origin ?? (pressOf(ev) !== null || ev.person !== undefined ? 'person' : ev.wake === true ? 'session' : null);
  return {
    at: now,
    event: ev.event,
    origin,
    turn: t.turn ?? null,
    part: partId,
    decision: t.decision ?? null,
    start: t.start ?? null,
    status: state.status ?? null,
    counters: {
      messagesSinceUser: state.messagesSinceUser ?? 0,
      wakesSinceUser: state.wakesSinceUser ?? 0,
      presses: Array.isArray(state.presses) ? state.presses.length : 0,
      part: part ? { rows: part.rows ?? 0, supervisorDecisions: part.supervisorDecisions ?? 0, rounds: part.rounds ?? 0, criticRounds: part.criticRounds ?? 0, retries: part.retries ?? 0 } : null,
    },
    coordinator: state.coordinator?.sessionId ?? null,
    // The resources held after the event, when any is (D-95).
    ...(heldLocks(state) ? { locks: heldLocks(state) } : {}),
    // An update of baton with the run alive (L11, D-101): the line says from and to; the state's `upgrades` keeps the whole entry.
    ...(ev.event === 'upgrade' && Array.isArray(state.upgrades) && isObj(state.upgrades.at(-1)) ? { upgrade: { from: state.upgrades.at(-1).from, to: state.upgrades.at(-1).to } } : {}),
  };
}

/**
 * Apply one event to a state (a copy is returned; the input is not changed).
 * `state` is null for "propose" on a run folder with no state yet.
 */
export function applyEvent(state, rawEvent, { now = nowIso(), pluginVersion = loadedPluginVersion() } = {}) {
  if (!isObj(rawEvent)) throw new StateError('the event must be a JSON object');
  const ev = replaceNow(rawEvent, now);
  if (!EVENTS.includes(ev.event)) throw new StateError(`"event" must be one of ${EVENTS.join(', ')}; got "${ev.event}"`);
  checkTrace(ev.trace, now);
  const turn = isObj(ev.trace) && typeof ev.trace.turn === 'string' ? ev.trace.turn : null;
  let s = state === null ? null : structuredClone(state);
  if (s !== null) keepDone(s);

  if (ev.event === 'propose') {
    if (!isObj(ev.state)) throw new StateError('"propose" needs "state": the whole proposed run');
    // A 0.2 dry run (version 1) is reused by its plan's next proposal, in the same folder (run step 1.6).
    const reusedDryRun = s && s.status === 'dry-run' && (s.version === undefined || s.version === 1);
    if (s && s.status !== 'proposed' && !reusedDryRun) throw new StateError(`the run is "${s.status}": only a "proposed" run (or a 0.2 dry run) is proposed again`);
    const before = s;
    s = structuredClone(ev.state);
    s.version = 2;
    s.status = 'proposed';
    s.proposal = { ...(isObj(s.proposal) ? s.proposal : {}), revisions: before ? (before.proposal?.revisions ?? 0) + 1 : (s.proposal?.revisions ?? 1), approvedAt: null, words: null };
    // The proposal's own delegations (the profile's standingDelegations, `from: "profile"`, D-89) and
    // those the person gave an earlier proposal, kept; a standing one the profile no longer holds goes,
    // and so does one the person took back for this run (`authority.revokedStanding`, review-4-r1 F-02).
    const given = (before?.authority?.delegated ?? []).filter((d) => isObj(d) && d.from !== 'profile');
    const revoked = Array.isArray(before?.authority?.revokedStanding) ? before.authority.revokedStanding.filter(isObj) : [];
    if (given.length || revoked.length) {
      const isRevoked = (d) => isObj(d) && d.from === 'profile' && revoked.some((r) => r.row === d.row && r.scope === d.scope);
      const mine = (Array.isArray(s.authority?.delegated) ? s.authority.delegated : []).filter((d) => !isRevoked(d));
      const key = (d) => JSON.stringify([d?.row, d?.scope, d?.words]);
      const have = new Set(mine.map(key));
      s.authority = { ...(s.authority || {}), delegated: [...mine, ...given.filter((d) => !have.has(key(d)))] };
      if (revoked.length) s.authority.revokedStanding = revoked;
    }
    // What the person took out of the yes stays out of every table of the run (D-113).
    if (Array.isArray(before?.authority?.declined)) s.authority = { ...(s.authority || {}), declined: [...before.authority.declined, ...(s.authority?.declined ?? [])] };
    // An answer given to an earlier proposal stays with the same question (or item), same id and text (D-83).
    if (before) {
      for (const [key, text] of [['openQuestions', 'question'], ['sheetReview', 'text']]) {
        if (!Array.isArray(s[key]) || !Array.isArray(before[key])) continue;
        s[key] = s[key].map((item) => {
          const old = before[key].find((o) => isObj(o) && isObj(item) && o.id === item.id && o[text] === item[text]);
          return old && old.answer ? { ...item, answer: old.answer, answeredBy: old.answeredBy, words: old.words ?? null, at: old.at } : item;
        });
      }
    }
    s.parts = (s.parts || []).map((p) => {
      const part = { status: 'pending', session: null, startSha: null, endSha: null, rounds: 0, criticRounds: 0, criticReviewRounds: 0, verified: null, ...p };
      newPartFields(part);
      return part;
    });
    s.current = null;
    // The Critic's round limit (L13, D-88): the profile's, which the proposal writes, else 3.
    if (s.criticRoundLimit === undefined || s.criticRoundLimit === null) s.criticRoundLimit = 3;
    // The rounds of a part's audit by batches (D-116): the plan's auditRounds= or the profile's, which the proposal writes, else 3.
    if (s.auditRoundLimit === undefined || s.auditRoundLimit === null) s.auditRoundLimit = 3;
    // A part's review rounds (L15, D-90): the plan's reviewRounds= or the profile's, which the proposal writes, else 3.
    if (s.reviewRounds === undefined || s.reviewRounds === null) s.reviewRounds = 3;
    // The repos the snapshot hook records (L15, D-90): the plan's snapshot=, else null (its default).
    if (s.snapshotRepos === undefined) s.snapshotRepos = null;
    // The sessions kept open ahead (40, D-92): the profile's openAhead, which the proposal writes, else 4 (D-114); none
    // in a per-plan run, which has one session.
    if (s.openAhead === undefined || s.openAhead === null) s.openAhead = OPEN_AHEAD;
    // The pause worker's row (L10, D-89) is the table's recommendation, always in the proposal (D-97): the validation refuses a propose without it.
    // The Terminal tabs this chat opens (L10, D-87): none before the launch.
    if (!Array.isArray(s.tabs)) s.tabs = [];
    // The run's resources (D-95): the profile's, which the proposal copies, else none; no one holds any yet.
    if (!isObj(s.resources)) s.resources = {};
    s.locks = {};
    s.messagesSinceUser = 0;
    s.wakesSinceUser = 0;
    // The usage limit's scheduled wake (L2, D-99): none yet.
    s.scheduledWake = null;
    s.lastSentAt = null;
    // The version of the plugin that proposes the run, from its plugin.json, beside the schema's `version`,
    // so an update of baton with the run alive is seen and written down (`upgrades`, L11, D-101).
    s.pluginVersion = pluginVersion;
    s.upgrades = [];
    // `presses` holds the person's messages alone; the proposal and the launch are the coordinator's
    // (D-86). A proposal of 0.4 proposed again moves its own into `coordinatorEvents`, which marks the state 0.5.
    const kept = before ? before.presses || [] : [];
    s.presses = kept.filter((p) => !(isObj(p) && COORDINATOR_EVENTS.includes(p.what) && p.turn === undefined));
    s.coordinatorEvents = [
      ...(Array.isArray(before?.coordinatorEvents) ? before.coordinatorEvents : []),
      ...kept.filter((p) => isObj(p) && COORDINATOR_EVENTS.includes(p.what) && p.turn === undefined).map((p) => ({ at: p.at, what: p.what, turn: null })),
      { at: now, what: 'proposal', turn },
    ];
    s.coordinators = before?.coordinators || [];
    if (isObj(s.coordinator) && s.coordinator.sessionId) switchCoordinator(s, s.coordinator, now);
    s.startedAt = before?.startedAt || now;
    if (typeof ev.words === 'string') {
      // A yes to a dry run's table: the proposal is written already approved, as its first write.
      s.proposal.approvedAt = now;
      s.proposal.words = ev.words;
      addPress(s, 'approve', now, turn);
    }
  } else {
    if (!isObj(s)) throw new StateError(`event "${ev.event}" needs an existing state`);
  }
  checkTurn(s, ev);
  if (ev.answers !== undefined && ev.event !== 'approve') applyAnswers(s, ev.answers, now);

  if (ev.event === 'approve') {
    if (s.status !== 'proposed') throw new StateError(`only a "proposed" run is approved; this one is "${s.status}"`);
    if (s.proposal?.approvedAt) throw new StateError(`the table is already approved (${s.proposal.approvedAt})`);
    if (typeof ev.words !== 'string' || !ev.words) throw new StateError('"approve" needs "words": the person\'s yes, verbatim');
    for (const k of ['set', 'parts', 'push', 'sent', 'rows', 'supervisorDecisions', 'person', 'wake', 'answers', 'prepStep']) {
      if (ev[k] !== undefined) throw new StateError(`"approve" is written alone (47): "${k}" goes in the next event`);
    }
    s.proposal.approvedAt = now;
    s.proposal.words = ev.words;
    delegateYes(s, s.proposal.yesIncludes, ev.words, now);
    personSpoke(s, 'approve', now, turn);
  }

  if (ev.event === 'revise') {
    if (s.status !== 'proposed') throw new StateError(`only a "proposed" run is revised; this one is "${s.status}"`);
    if (s.proposal?.approvedAt) throw new StateError('the table is approved already: a change now is not a revision');
    s.proposal.revisions = (s.proposal.revisions ?? 0) + 1;
  }

  if (ev.event === 'launch') {
    if (s.status !== 'proposed') throw new StateError(`only a "proposed" run is launched; this one is "${s.status}"`);
    if (!s.proposal?.approvedAt) throw new StateError('the table is not approved: no launch without proposal.approvedAt');
    const part = findPart(s, ev.part, 'launch');
    if (!isObj(ev.startSha)) throw new StateError('"launch" needs "startSha": one commit per repo of the first part');
    // Every open question of the plan is answered before the launch, by the person or by its default (68).
    const open = (Array.isArray(s.openQuestions) ? s.openQuestions : []).filter((q) => isObj(q) && !q.answer).map((q) => q.id);
    if (open.length) throw new StateError(`open questions without an answer: ${open.join(', ')}; write them with "answers" (the person's words, or "default": true) before the launch (68)`);
    s.status = 'running';
    s.current = part.id;
    part.status = 'working';
    part.startSha = ev.startSha;
    // The part takes the resources it uses before it starts (D-95).
    takeUses(s, part, ev.items, now, '"launch"');
    // `startedAt` waits for the start to go out: the `session` event after start_session (D-86).
    // The launch is the coordinator's event, not the person's: a state of 0.4 keeps no entry for it.
    if (isV05(s)) s.coordinatorEvents.push({ at: now, what: 'launch', turn });
  }

  if (ev.event === 'next') {
    const part = findPart(s, ev.part, 'next');
    if (part.status === 'done') throw new StateError(`part ${part.id} is done already`);
    if (!isObj(ev.startSha)) throw new StateError('"next" needs "startSha": one commit per repo of the part');
    newPartFields(part);
    part.status = 'working';
    part.startSha = ev.startSha;
    // The part takes the resources it uses before it starts (D-95).
    takeUses(s, part, ev.items, now, '"next"');
    // A start by message goes out with this event when the part already has its session (a shared
    // one, `per-plan`, or one opened earlier), and so does the subagent's (D-81), which has none.
    // A part whose session starts after this event gets its `startedAt` from the `session` event (D-86).
    // A `next` that names another start (`start_session`, `card`, `create_session`: a replacement of a
    // session that is gone) sets nothing, though the part still holds the old id (critic-1-r1, F-01).
    // A start by message goes out only when this event counts its message (`sent` ≥ 1): one the app refused
    // counts none, and its `startedAt` waits until it goes (review-1-r5, F-01).
    const start = isObj(ev.trace) ? (ev.trace.start ?? null) : null;
    const counted = Number.isInteger(ev.sent) && ev.sent > 0;
    const byMessage = counted && (start === 'message' || (start === null && sessionIdOf(part) !== null));
    if (!part.startedAt && (byMessage || start === 'subagent')) part.startedAt = now;
    // What the session that takes it runs on: a `per-plan` part has no `session` event of its own (D-109).
    if (ev.actual !== undefined) part.implementer = { ...(part.implementer || {}), actual: actualOf(ev.actual, now) };
    s.current = part.id;
  }

  // The work of a phase that is over leaves with its subagent: what follows may find a session (D-114).
  if (phaseMoves(state, ev)) for (const p of s.parts) if (isObj(p) && p.id === state.current) { needsItsId(p); delete p.subagent; }

  if (ev.event === 'session') {
    const part = findPart(s, ev.part, 'session');
    const given = ev.session;
    if (!isObj(given) || !('id' in given)) throw new StateError('"session" needs "session": { id, name, transcript }');
    const byChat = (s.sessions === 'per-plan' ? s.parts : [part]).find((p) => isObj(p.subagent));
    if (byChat && (given.id || ev.subagent !== null)) throw new StateError(byItsSubagent(byChat));
    // A session this chat started reads this chat's effort, the ceiling of the start, in that same turn (2c, D-103).
    // The `session` that clears a lost session's id before its replacement starts has started nothing yet.
    const how = isObj(ev.trace) ? ev.trace.start : null;
    if ((how === 'start_session' || how === 'create_session') && given.id && atLeast(s.pluginVersion, '0.6.1') && !(isObj(ev.coordinator) && typeof ev.coordinator.effort === 'string' && ev.coordinator.effort.trim())) {
      throw new StateError(`a "session" event with "start": "${how}" needs "coordinator": { "sessionId", "model", "effort" }, this chat's as get_session gives them now, and, beside it, "startEffort": the effort the start asked for ("Started" in "The next part's session" of ${PLUGIN}/skills/event/start.md); this chat's effort is the ceiling of a start. When get_session fails, or gives no effort, write "effort": "unknown", never an earlier reading`);
    }
    // A card's session is adopted at its first event, after it started: `createdAt` is its creation
    // time as get_session gives it, the moment the part's start went out (D-86).
    if (ev.createdAt !== undefined) {
      if (typeof ev.createdAt !== 'string' || !TIME_RE.test(ev.createdAt) || Number.isNaN(Date.parse(ev.createdAt))) throw new StateError(`"createdAt" is the session's creation time as get_session gives it, in UTC; got "${ev.createdAt}"`);
      if (Date.parse(ev.createdAt) > Date.parse(now)) throw new StateError(`"createdAt" ${ev.createdAt} is in the future (now ${now})`);
      const approved = s.proposal?.approvedAt;
      if (typeof approved === 'string' && Date.parse(ev.createdAt) < Date.parse(approved)) throw new StateError(`"createdAt" ${ev.createdAt} is before the table's approval (${approved}): not this run's session`);
    }
    if (part.status === 'working' && !part.startedAt && given.id && ev.ahead !== true) part.startedAt = ev.createdAt ?? now;
    // A session opened ahead (openAhead, 40, D-92): the launch starts it for a part still `pending`,
    // which it keeps. The part's `startedAt` waits for the start message (`next`), and the session
    // keeps which chat opened it and when, since it wakes that chat alone.
    let opened = null;
    if (ev.ahead !== undefined) {
      if (ev.ahead !== true) throw new StateError('"ahead" is true for a session opened ahead, or left out');
      if (s.sessions === 'per-plan') throw new StateError('a per-plan run has one session for the plan: no session is opened ahead (D-92)');
      if (!isCount(s.openAhead) || s.openAhead === 0) throw new StateError('a session opened ahead needs the run\'s openAhead above 0 (the profile\'s, D-92)');
      if (part.status !== 'pending' && !(part.status === 'working' && !part.startedAt && waitsForWeek(s, part))) throw new StateError(`a session is opened ahead only for a part "pending", or for the first of a launch that waits for the week; part ${part.id} is "${part.status}"`);
      if (typeof given.id !== 'string' || !given.id) throw new StateError('a session opened ahead has its id');
      const by = isObj(ev.coordinator) && typeof ev.coordinator.sessionId === 'string' ? ev.coordinator.sessionId : s.coordinator?.sessionId;
      if (typeof by !== 'string' || !by) throw new StateError('a session opened ahead names the chat that opened it: "coordinator", or the state\'s');
      const already = s.parts.filter((p) => p !== part && openedAhead(p)).length;
      if (already + 1 > s.openAhead) throw new StateError(`openAhead is ${s.openAhead}: ${already} part(s) already hold a session opened ahead (D-92)`);
      opened = { openedBy: by, openedAt: now };
    }
    // A part already done takes the session that does the delivery's or the close's work (D-104), and stays as it
    // ended: its `startedAt`, and the model it ran on. That session's own model is written beside its id.
    const ofPart = part.status !== 'done' || (sessionIdOf(part) === given.id && !part.implementer?.actual && !(s.closing?.sessions ?? []).includes(given.id));
    // Outside a phase a part done keeps the session it ended with (D-109): another id is the next part's, or a lapse.
    const phaseSet = isObj(ev.set) && (ev.set['closing.phase'] || (isObj(ev.set.closing) && ev.set.closing.phase));
    if (part.status === 'done' && given.id && sessionIdOf(part) !== null && sessionIdOf(part) !== given.id && !phaseOn(s) && !phaseSet && atLeast(s.pluginVersion, '0.7.0')) {
      throw new StateError(`part ${part.id} is done and keeps its session (${sessionIdOf(part)}): a "session" event gives it another ("id": "${given.id}") only while "closing.phase" is set ("A session for the close's work" in ${PLUGIN}/skills/event/start.md). For the start of the next part, write its "next" and give that part's id in "part"`);
    }
    const targets = s.sessions === 'per-plan' ? s.parts : [part];
    for (const p of targets) {
      const before = sessionIdOf(p);
      const was = isObj(p.session) && p.session.id === given.id ? p.session : {};
      p.session = { archived: false, archiveTries: 0, ...was, ...given, ...(opened || {}) };
      // Another session for the part: what was said of the one before it is not its own (D-109).
      if (before !== null && before !== given.id && p === part) forgetSession(p);
      retireSession(p, before);
    }
    if (ev.actual !== undefined) {
      const actual = actualOf(ev.actual, now);
      if (ofPart) part.implementer = { ...(part.implementer || {}), actual };
      else part.session.actual = actual;
    }
  }

  if (ev.event === 'done') {
    const part = findPart(s, ev.part, 'done');
    if (part.status !== 'working' && part.status !== 'paused') throw new StateError(`part ${part.id} is "${part.status}": only a part at work is done`);
    if (!isObj(ev.endSha) || Object.keys(ev.endSha).length === 0) throw new StateError('"done" needs "endSha": each repo\'s top commit');
    if (!isCount(ev.rounds) || ev.rounds === 0) throw new StateError('"done" needs "rounds": the number of review rounds');
    if (ev.criticRounds !== undefined && !isCount(ev.criticRounds)) throw new StateError('"criticRounds" is the number of Critic rounds, a count');
    // A Critic whose condition did not hold (12, D-110): the reason stands for its rounds, both counts at 0.
    const skipped = ev.criticSkipped !== undefined && ev.criticSkipped !== null;
    if (skipped) {
      if (!isText(ev.criticSkipped)) throw new StateError('"criticSkipped" is the reason the part\'s Critic did not run, in a few words: the "critic skipped:" of the result\'s reviews: line (check 4 of done.md)');
      if (!isObj(part.critic) || !part.critic.when) throw new StateError(`part ${part.id} ${isObj(part.critic) ? 'has a Critic row with no "when", so its Critic always runs' : 'has no Critic'}: "criticSkipped" is only for a Critic row with a condition. A condition approved in the table's words and missing from the row is written first, "parts": { "${part.id}": { "critic.when": "<the condition>" } } (check 4 of done.md)`);
      if (ev.criticRounds > 0 || ev.criticReviewRounds > 0) throw new StateError(`part ${part.id}: "criticSkipped" and Critic rounds exclude each other: a Critic that ran a round was not skipped`);
    }
    // A part with a Critic row counts its Critic rounds apart from its review rounds (43), in a state of 0.3.1.
    if (Array.isArray(s.coordinators) && isObj(part.critic) && !skipped && (!isCount(ev.criticRounds) || ev.criticRounds === 0)) {
      throw new StateError(`part ${part.id} has a Critic: "done" needs "criticRounds", the number of Critic rounds${part.critic.when ? `, or "criticSkipped": "<why>" when the row's condition did not hold («${part.critic.when}»; check 4 of done.md)` : ''}`);
    }
    // The review rounds a Critic round opened, apart from reviewRounds and up to criticRoundLimit (L13, D-88).
    if (ev.criticReviewRounds !== undefined && !isCount(ev.criticReviewRounds)) throw new StateError('"criticReviewRounds" is the number of review rounds a Critic round opened, a count');
    if (isV05(s)) {
      if (isObj(part.critic) && !skipped && ev.criticReviewRounds === undefined) throw new StateError(`part ${part.id} has a Critic: "done" needs "criticReviewRounds", the review rounds its Critic rounds opened (0 when none did; D-88)`);
      const opened = ev.criticReviewRounds ?? 0;
      if (!isObj(part.critic) && opened > 0) throw new StateError(`part ${part.id} has no Critic: no review round was opened by one`);
      if (opened > ev.rounds) throw new StateError(`"criticReviewRounds" ${opened} is more than the part's ${ev.rounds} review rounds`);
      const past = pastCriticLimit(s, part, opened);
      if (past) throw new StateError(`part ${part.id}: ${past}, not done (D-88). A round granted without a replan is written before it runs, "parts": { "${part.id}": { "extraCriticRounds": <how many in all> } }, with the decisions.md row that grants it ("blocked on exhausted review rounds after a Critic FAIL" in ${PLUGIN}/skills/event/stops.md)`);
    }
    // The rounds of the part's audit by batches, up to auditRoundLimit (8, D-116).
    if (ev.auditRounds !== undefined && !isCount(ev.auditRounds)) throw new StateError('"auditRounds" is the rounds of the part\'s audit by batches, a count: the "round" that `batches.mjs check` printed (check 3c of done.md)');
    const pastAudit = pastAuditLimit(s, part, ev.auditRounds ?? 0);
    if (pastAudit) throw new StateError(`part ${part.id}: ${pastAudit}, not done (D-116). A round granted without a replan is written before it runs, "parts": { "${part.id}": { "extraAuditRounds": <how many in all> } }, with the decisions.md row that grants it ("blocked on exhausted audit rounds" in ${PLUGIN}/skills/event/stops.md)`);
    if (proposedSince(s, '0.8.0')) {
      if (isObj(ev.batches) && ev.batches.applies !== false && !ev.auditRounds) throw new StateError(`part ${part.id} has an audit by batches: "done" needs "auditRounds", its rounds, the "round" that \`batches.mjs check\` printed ("The audit batches", check 3c, in ${PLUGIN}/skills/event/done.md)`);
      // The part did not see what the inbox holds (7, D-116).
      const read = Math.max(part.inbox ?? 0, isCount(ev.inbox) ? ev.inbox : 0);
      if (read < (part.inboxSent ?? 0)) throw new StateError(`part ${part.id} is not done: inbox-${part.id}.md goes to entry ${part.inboxSent} and its result has attended ${read ? `to ${read}` : 'none'} ("inbox", the result's line, goes in this event). ${isObj(part.subagent) ? `A subagent has no inbox: they went in its prompt, and its "id" marks them read ("The call" in ${PLUGIN}/skills/event/subagent.md)` : (part.inboxMessaged ?? 0) >= part.inboxSent
        ? `They went to it as a message already, so they are not sent again: ask it once for its "inbox:" line ("The inbox first" in ${PLUGIN}/skills/event/SKILL.md)`
        : `Send it the entries it lacks as a normal message ("The inbox first" in ${PLUGIN}/skills/event/SKILL.md): this turn's STATE is an "update" with "part", "inbox": ${read}, "inboxMessaged": ${part.inboxSent} and "sent": 1`}`);
    }
    // The result's reviewer_usage, in its fixed shape, one entry per round (D-86); required in a 0.5 state.
    let usage = null;
    if (ev.reviewerUsage !== undefined) usage = parseReviewerUsage(ev.reviewerUsage, { rounds: ev.rounds, criticRounds: isCount(ev.criticRounds) ? ev.criticRounds : 0, auditRounds: isCount(ev.auditRounds) ? ev.auditRounds : null });
    else if (isV05(s)) throw new StateError('"done" needs "reviewerUsage": the result\'s reviewer_usage line, r<n> <USD> USD | <tokens> tokens | ?, and c<n> for the Critic\'s rounds (D-86)');
    needsItsId(part);
    // What the coordinator's own two calls of batches.mjs answered (11, D-103), required from 0.6.1 on.
    const checks = checkDoneChecks(ev, part.id, atLeast(s.pluginVersion, '0.6.1'));
    newPartFields(part);
    // The part's done releases what it holds (D-95).
    releaseHolder(s, part.id, '"done"');
    if (usage !== null) part.reviewerUsage = usage;
    Object.assign(part, checks);
    delete part.monitorWait;
    delete part.noBlock;
    delete part.subagent;
    part.status = 'done';
    part.endSha = ev.endSha;
    part.rounds = ev.rounds;
    part.verdict = ev.verdict ?? 'OK';
    part.verified = { at: now, clean: true, reviewerModel: ev.reviewerModel ?? null, deviations: Array.isArray(ev.deviations) ? ev.deviations : [] };
    if (ev.criticRounds !== undefined) part.criticRounds = ev.criticRounds;
    if (ev.criticReviewRounds !== undefined) part.criticReviewRounds = ev.criticReviewRounds;
    else if (isV05(s)) part.criticReviewRounds = 0;
    if (ev.auditRounds !== undefined) part.auditRounds = ev.auditRounds;
    if (skipped) part.criticSkipped = ev.criticSkipped;
    else delete part.criticSkipped;
    part.doneAt = now;
    // The branch's head in each repo the part touched is its endSha.
    for (const [repo, sha] of Object.entries(ev.endSha)) {
      if (isObj(s.repos?.[repo])) s.repos[repo].branchSha = sha;
    }
  }

  if (ev.event === 'addendum') applyAddendum(s, ev, now);
  if (ev.event === 'reopen') applyReopen(s, ev, now);
  if (ev.event === 'upgrade') applyUpgrade(s, ev, now, pluginVersion);
  if (ev.lock !== undefined) applyLock(s, ev.lock, now);

  // ---- what any event may carry
  if (ev.coordinator !== undefined && ev.event !== 'propose') switchCoordinator(s, ev.coordinator, now);
  if (ev.person !== undefined) {
    if (typeof ev.person !== 'string' || !ev.person) throw new StateError('"person" is what the person said or pressed, as a short text');
    personSpoke(s, ev.person, now, turn);
  }
  if (ev.wake === true) s.wakesSinceUser = (s.wakesSinceUser ?? 0) + 1;
  if (ev.monitor !== undefined) countMonitorWait(s, ev, now);
  if (ev.noBlock !== undefined) countNoBlock(s, ev, now);
  // Any other turn end that wakes this chat breaks the row: a `reviewing` says that the session goes on.
  // It may be another session's, since it names no part: the five minutes still count from the first message.
  else if (ev.wake === true && ev.monitor === undefined) breakRow(s.parts?.find((p) => isObj(p) && p.id === s.current));
  if (ev.sent !== undefined) {
    if (!Number.isInteger(ev.sent)) throw new StateError('"sent" is a whole number of messages or starts');
    // A part's start by message that the app refused (`sent` < 0 with `trace.start: "refused"`) never
    // went out: the `startedAt` its `next` set with that send is taken back (review-1-r5, F-01).
    if (ev.sent < 0 && isObj(ev.trace) && ev.trace.start === 'refused') {
      const part = findPart(s, ev.part, 'a refused start');
      if (part.status === 'working' && part.startedAt && part.startedAt === s.lastSentAt) part.startedAt = null;
    }
    s.messagesSinceUser = Math.max(0, (s.messagesSinceUser ?? 0) + ev.sent);
    if (ev.sent > 0) s.lastSentAt = now;
    if (ev.sent > 0) messageEndsWaits(s, ev, now);
  }
  if (ev.inboxSent !== undefined || ev.inbox !== undefined || ev.inboxMessaged !== undefined) applyInbox(s, ev);
  for (const k of ['rows', 'supervisorDecisions']) {
    if (ev[k] === undefined) continue;
    if (!isCount(ev[k])) throw new StateError(`"${k}" is a count`);
    const part = findPart(s, ev.part, `${k}`);
    newPartFields(part);
    part[k] += ev[k];
  }
  if (ev.retry === true) {
    const part = findPart(s, ev.part, 'retry');
    newPartFields(part);
    part.retries += 1;
  }
  if (ev.prepStep !== undefined) applyPrepStep(s, ev.prepStep, now);
  if (ev.set !== undefined) {
    if (!isObj(ev.set)) throw new StateError('"set" is an object of "dotted.path": value');
    for (const [k, v] of Object.entries(ev.set)) {
      guard(k, PROTECTED, '"set"');
      setPath(s, k, v);
    }
    // Only what this event writes: a value already stored never stops a run.
    if (Object.keys(ev.set).some((k) => k === 'waiting' || k.startsWith('waiting.push')) && isObj(s.waiting) && !['string', 'undefined'].includes(typeof (s.waiting.push ?? undefined))) throw new StateError(PUSH_IS_STRING);
    // A new question in the same `waiting` by its path (a `prep` pause's next step, a machine check's second file) needs its own push (15a, D-103).
    const asked = isObj(state?.waiting) ? state.waiting : null;
    if (asked && isObj(s.waiting) && 'push' in s.waiting && !('waiting' in ev.set) && !('waiting.push' in ev.set) && ['kind', 'part', 'step', 'file'].some((k) => asked[k] !== s.waiting[k])) delete s.waiting.push;
  }
  if (ev.parts !== undefined) {
    if (!isObj(ev.parts)) throw new StateError('"parts" is an object of part id → { "dotted.path": value }');
    for (const [id, fields] of Object.entries(ev.parts)) {
      const part = findPart(s, id, 'parts');
      if (!isObj(fields)) throw new StateError(`"parts.${id}" is an object of "dotted.path": value`);
      if ('status' in fields && fields.status !== 'done' && endedPart(part) && atLeast(s.pluginVersion, '0.7.0')) throw new StateError(`part ${id} ended at ${part.doneAt} and stays "done", not "${fields.status}": ${STAYS_DONE}`);
      const before = sessionIdOf(part);
      // The first write of a replacement comes before its start, so it is refused here, before a session goes out (D-114).
      if (isObj(part.subagent) && ev.subagent !== null && ('session' in fields || 'session.id' in fields)) throw new StateError(byItsSubagent(part));
      for (const [k, v] of Object.entries(fields)) {
        guard(k, PART_PROTECTED, `"parts.${id}"`);
        setPath(part, k, v);
      }
      // A result decided ends the wait on the session's own work, and the asking for one (8, D-109).
      if ('resultAt' in fields) for (const k of ['monitorWait', 'noBlock']) delete part[k];
      // A replacement clears the id here, before its `session` event brings the new one.
      if (before !== null && sessionIdOf(part) !== before) forgetSession(part);
      retireSession(part, before);
    }
  }
  if (ev.push !== undefined) {
    if (!isObj(ev.push)) throw new StateError('"push" is an object of "dotted.path": value to append');
    for (const [k, v] of Object.entries(ev.push)) {
      guard(k, PROTECTED, '"push"');
      if (/^(paused\.)?waiting\.push/.test(k)) throw new StateError(PUSH_IS_STRING);
      const list = getPath(s, k);
      if (list === undefined || list === null) setPath(s, k, [v]);
      else if (Array.isArray(list)) list.push(v);
      else throw new StateError(`"push" needs a list at "${k}"`);
    }
  }
  // A table with one session for the plan opens none ahead, whatever the profile says (D-114).
  if (['propose', 'revise'].includes(ev.event) && s.sessions === 'per-plan') s.openAhead = 0;
  takeOutDeclined(s);
  // Last, with the rows, the pauses and the delegations as this event leaves them (D-113).
  const table = openTable(s);
  const written = ['propose', 'revise'].includes(ev.event) || (ev.event === 'addendum' && ev.words === undefined);
  if (table && (written || (!table.entry?.approvedAt && Array.isArray(table.entry?.yesIncludes)))) {
    table.entry.yesIncludes = yesIncludesOf(s, table.parts);
    if (ev.event === 'propose' && s.proposal.approvedAt) delegateYes(s, s.proposal.yesIncludes, ev.words, now);
  }
  if (ev.event === 'launch') acceptEfforts(s, s.parts);
  if (ev.event === 'reopen' && ev.kind === 'addendum') acceptEfforts(s, s.parts.filter((p) => s.reopens.at(-1).parts.includes(p.id)));
  applyCi(state, s, ev, now);
  // After `set`, so one event can put the run in `closing` with phase "steps" and start a step (D-94).
  if (ev.closeStep !== undefined) applyCloseStep(s, ev.closeStep, now);
  if (ev.subagent !== undefined) applySubagent(s, ev, now);
  // A phase that ended leaves nothing of it at work in the part that did it.
  if (s.version === 2 && Array.isArray(s.parts) && !phaseOn(s)) for (const p of s.parts) if (isObj(p) && p.status === 'done') delete p.subagent;
  // What the person's merge leaves without an answer is said, not closed over (D-111).
  if (s.closedAt && !state?.closedAt && s.status === 'delivered') {
    const ci = [...new Set(['red', 'pending'].flatMap((k) => ciList(s, k)))];
    if (ci.length) throw new StateError(`the CI of ${ci.join(', ')} was red or running and nobody answered: say it, with a row, and put "ciAnswered": ${JSON.stringify(ci)} in this event ("The close" in hooks.md)`);
    const left = (Array.isArray(s.closing?.steps) ? s.closing.steps : []).filter((x) => isObj(x) && !['done', 'skipped'].includes(x.status)).map((x) => x.step);
    if (left.length) throw new StateError(`the close's steps are not over (${left.join(', ')}): "Merged before the close ended" in close.md says which run and which are skipped`);
  }
  if (s.version === 2 && Array.isArray(s.parts)) s.parts.forEach(newPartFields);
  // The pause worker's call that is awaited: one at a time, and nothing goes to the part that waits for it (D-114).
  const [awaited, was] = [s.pauseWorker?.call, state?.pauseWorker?.call];
  const settles = `("The pause worker's call" in ${PLUGIN}/skills/event/stops.md)`;
  if (isObj(awaited) && isObj(was) && isObj(ev.set?.['pauseWorker.call']) && !(isText(awaited.replaces) && (was.id === null || awaited.replaces === was.id))) {
    throw new StateError(`the pause worker is called already (${was.id ?? 'its id not written yet'}), for "${was.for}", and one at a time: this work is added to that "for" ("set": { "pauseWorker.call.for": … }, and its part in "pauseWorker.call.part"), and the write that decides the first answer makes the next call, after an event with "pauseWorker.call": null. One in place of it says "replaces": "${was.id ?? '<its id>'}" ${settles}`);
  }
  if (isObj(awaited) && awaited.part !== null && (ev.part ?? s.current) === awaited.part && (ev.event === 'next' || (ev.event === 'session' && ev.sent > 0 && ev.ahead !== true) || (ev.event === 'update' && (ev.sent > 0 || (isObj(ev.subagent) && ev.subagent.id === undefined))))) {
    throw new StateError(`part ${awaited.part} waits for the pause worker's answer ("${awaited.for}"): until the write that decides it ("set": { "pauseWorker.call": null }, in this event or before it) nothing is sent to it and it does not start, at a «para» or a «continúa» either ${settles}`);
  }
  // A message to a session goes out with nothing lent to the worker: the part recovers what it lent
  // before «Go on past» reaches it, in this event at the latest (D-95).
  if (Number.isInteger(ev.sent) && ev.sent > 0) {
    const out = lentOut(s);
    if (out && out.h.holder !== awaited?.part) throw new StateError(`${out.name} of part ${out.h.holder} is lent to the worker at pause ${out.h.lent.pause}: it is recovered ("lock": { "recover": "${out.name}", "by": "${out.h.holder}" }) before a message goes to a session, «Go on past» included (D-95)`);
  }
  settleSilence(state, s, ev, now);
  // A question asked in a pause does not end it: only «continúa», or the limit's wake, does, with `paused: null` (D-111).
  // With no `status` too: the run would stay paused with a question nobody sees. One of kind "start" has its own refusal, with the chain.
  const asksOver = isObj(s.waiting) && s.waiting.kind !== 'start' && isObj(ev.set) && (writesWaiting(ev) || (!isObj(state?.waiting) && Object.keys(ev.set).some((k) => k.startsWith('waiting.'))));
  if (atLeast(s.pluginVersion, '0.7.0') && state?.status === 'paused' && isObj(s.paused) && (s.status === 'waiting' || (s.status === 'paused' && asksOver))) {
    throw new StateError(`the run is paused, and a question does not end the pause: write it in "set": { "paused.waiting": { … } }, with its "push", and no "status" or "waiting"; «continúa» goes on with it. When this turn is that «continúa», or the limit's wake, the same "set" carries "paused": null ("Resuming a paused run" in ${PLUGIN}/skills/event/resume.md)`);
  }
  // While a reopening is at work, the run's "running" is "reopened" (every skill that sets running
  // after a wait means it); the delivery that follows it closes the reopening (5, D-80).
  const open = openReopening(s);
  if (open && s.status === 'running') s.status = 'reopened';
  if (s.status === 'delivered') for (const r of s.reopens || []) if (isObj(r) && !r.deliveredAt) r.deliveredAt = now;
  // When the wait began (L9, D-89, review-4-r1 F-05): stamped the first time the run waits on it and kept
  // through the wait's own writes (a quiet wake, a waiting rewritten for the same stop), so «more than 1 h»
  // is measured from the wait's start, never from the last write.
  if (s.status === 'waiting' && isObj(s.waiting) && typeof s.waiting.since !== 'string') {
    const old = state && state.status === 'waiting' && isObj(state.waiting) ? state.waiting : null;
    s.waiting.since = old && typeof old.since === 'string' && old.kind === s.waiting.kind && old.part === s.waiting.part ? old.since : now;
  }
  keepDone(s);
  if (atLeast(s.pluginVersion, '0.7.0') && isObj(ev.set)) {
    const isDone = (id) => s.parts.find((p) => p.id === id)?.status === 'done';
    if (('paused' in ev.set || 'paused.parts' in ev.set) && isObj(s.paused) && Array.isArray(s.paused.parts) && s.paused.parts.some(isDone)) throw new StateError(`paused.parts: ${s.paused.parts.filter(isDone).join(', ')} is done: ${STAYS_DONE}`);
    // The machine check holds a part that has not started; a phase's session starts with no check (D-107).
    if (('waiting' in ev.set || 'waiting.kind' in ev.set || 'waiting.part' in ev.set) && isObj(s.waiting) && s.waiting.kind === 'machine' && isDone(s.waiting.part)) throw new StateError(`waiting.part: part ${s.waiting.part} is done, and the machine check runs before a part starts, never before a session for the work of the delivery or the close: start that session ("A session for the close's work" in ${PLUGIN}/skills/event/start.md)`);
  }
  endPhase(state, s, ev);
  s.updatedAt = now;
  return s;
}

/**
 * The inbox of a part (7, D-116), `inbox-<part>.md`: a session at work reads no message until its turn ends, so what
 * this chat has for it is written there. `inboxSent` is its last entry; `inbox`, the last one a result of the
 * part says it attended, never past what was written; `inboxMessaged`, the last one that went as a normal message, at
 * the end of a turn that had not attended it. Each entry goes so once: a turn end that brings no `inbox` line (a
 * `waiting-monitor`, say) would send it again at every one.
 */
function applyInbox(s, ev) {
  const part = findPart(s, ev.part, 'the inbox');
  const last = part.inboxSent ?? 0;
  if (ev.inboxSent !== undefined) {
    if (isObj(part.subagent)) throw new StateError(`part ${part.id} is at work in a subagent of this chat, which reads a message between two calls and has no inbox: SendMessage to its id (${part.subagent.id ?? 'not written yet'}), with "sent": 1 ("Its notice and its messages" in ${PLUGIN}/skills/event/subagent.md)`);
    if (!isCount(ev.inboxSent) || ev.inboxSent === 0) throw new StateError(`"inboxSent" is the number of the last entry written in inbox-${part.id}.md, a count from 1 ("The inbox" in /baton:event)`);
    if (ev.inboxSent <= last && proposedSince(s, '0.8.0')) throw new StateError(`"inboxSent" ${ev.inboxSent}: inbox-${part.id}.md goes to entry ${last} already, so the new one is ${last + 1} ("The inbox" in /baton:event)`);
    part.inboxSent = Math.max(last, ev.inboxSent);
  }
  if (ev.inbox !== undefined) {
    if (!isCount(ev.inbox)) throw new StateError('"inbox" is the last entry of the inbox that the result says it attended, a count: its "inbox:" line ("The inbox" in /baton:event)');
    part.inbox = Math.max(part.inbox ?? 0, Math.min(ev.inbox, part.inboxSent ?? 0));
  }
  if (ev.inboxMessaged !== undefined) {
    const before = part.inboxMessaged ?? 0;
    if (!isCount(ev.inboxMessaged) || ev.inboxMessaged > (part.inboxSent ?? 0)) throw new StateError(`"inboxMessaged" is the last entry of inbox-${part.id}.md that goes to its session as a message, a count up to "inboxSent" (${part.inboxSent ?? 0}) ("The inbox first" in /baton:event)`);
    // A message the app refused never went: its "sent": -1 takes the mark back too.
    if (ev.sent < 0) part.inboxMessaged = Math.min(before, ev.inboxMessaged);
    else {
      if (!(ev.sent > 0)) throw new StateError('"inboxMessaged" goes with the message that takes the entries: "sent": 1 in the same event ("The inbox first" in /baton:event)');
      const gone = Math.max(before, part.inbox ?? 0);
      if (ev.inboxMessaged <= gone) throw new StateError(`the entries of inbox-${part.id}.md up to ${gone} are attended or went as a message already, and each goes so once: send nothing for them ("The inbox first" in /baton:event)`);
      part.inboxMessaged = ev.inboxMessaged;
    }
  }
}

/** The parts at work, or in a phase, with entries of their inbox that no result has attended. */
const inboxUnreadOf = (state) => (Array.isArray(state.parts) ? state.parts : [])
  .filter((p) => isObj(p) && (p.inboxSent ?? 0) > (p.inbox ?? 0) && (['working', 'paused'].includes(p.status) || (p.id === state.current && phaseOn(state))))
  .map((p) => {
    const [read, gone] = [p.inbox ?? 0, Math.max(p.inbox ?? 0, p.inboxMessaged ?? 0)];
    if (isObj(p.subagent)) {
      return { part: p.id, read, sent: p.inboxSent, inPrompt: { from: read + 1, to: p.inboxSent }, next: `entries ${read + 1} to ${p.inboxSent} of inbox-${p.id}.md were left unread by the session before, and a subagent has no inbox: they go whole in the prompt of its call, and count as read once STATE has that call\'s id ("The call" in subagent.md)` };
    }
    return {
      part: p.id, read, sent: p.inboxSent, toSend: gone < p.inboxSent ? { from: gone + 1, to: p.inboxSent } : null,
      next: `entries ${read + 1} to ${p.inboxSent} of inbox-${p.id}.md are not read: decide nothing as if part ${p.id} knew them, and list_events is no proof that it does. ${gone < p.inboxSent
        ? `When its turn ends, with any result or none, and get_session shows it at rest, ${gone + 1} to ${p.inboxSent} go to it as a normal message, once, with "inboxMessaged": ${p.inboxSent} ("The inbox first" in /baton:event)`
        : 'They went to it as a message already: nothing is sent again, and what is missing is its "inbox:" line, which a done waits for'}`,
    };
  });

/**
 * `monitorWait` (8, D-109): the turn ends in a row of a part at work, or of a phase, that open with the line of a
 * session whose own work still runs (a Monitor, a background command). `{ n, since, askedAt }`: how many, when the
 * first came, and when the message that ends the first silence went out. After that message the line is silent again, by
 * time alone, and what follows is the escalation. Written only by `"monitor": true`, a message, and a result.
 */
function countMonitorWait(s, ev, now) {
  if (ev.monitor !== true || ev.wake !== true) throw new StateError(`"monitor": true goes with "wake": true and "part": a turn end that opens with the line "${waitingLine('<X>')}" ("Turn ends that need no reads" in /baton:event)`);
  const part = atWorkPart(s, ev, 'monitor');
  if (isObj(part.subagent)) throw new StateError(`part ${part.id} is in a subagent of this chat, which writes no such line: one that left a command of its own running is told by cli-review.mjs, and any other turn end with no result is "noBlock": true ("Its notice and its messages" in ${PLUGIN}/skills/event/subagent.md)`);
  const old = isObj(part.monitorWait) ? part.monitorWait : {};
  part.monitorWait = { n: (old.n ?? 0) + 1, since: old.since ?? now, askedAt: old.askedAt ?? null };
  // The line answers the message that asked for a block.
  delete part.noBlock;
}

/**
 * `noBlock` (D-109): the turn ends in a row with no new result and no line. `{ n, asked, askedAt, sentAt }`: how many, how
 * many of them were asked about, and when the first message and the last went out; `skipped`, the `n` that came under a
 * minute after a message. None is silent for a session that really stopped: each message opens a turn whose end wakes
 * this chat, and a skipped one is asked about when `get_session` shows the session idle.
 */
function countNoBlock(s, ev, now) {
  if (ev.noBlock !== true) throw new StateError('"noBlock" is true for a turn end with no new result, with its "part" (step 2 of /baton:event)');
  const part = atWorkPart(s, ev, 'noBlock');
  const old = isObj(part.noBlock) ? part.noBlock : { n: 0, asked: 0, askedAt: null };
  part.noBlock = { ...old, n: old.n + 1 };
  const last = Math.max(...[old.sentAt, part.monitorWait?.askedAt].map((t) => (typeof t === 'string' ? Date.parse(t) : 0)));
  if (Date.parse(now) - last < NO_BLOCK_GAP_MS) part.noBlock.skipped = part.noBlock.n;
}

/** The row of turn ends with no result is broken, and the times of its messages are kept. */
function breakRow(part) {
  if (!isObj(part?.noBlock)) return;
  const { askedAt, sentAt } = part.noBlock;
  if (askedAt) part.noBlock = { n: 0, asked: 0, askedAt, sentAt };
  else delete part.noBlock;
}

/** The part of a turn end with no result: at work, `current` while a phase of the delivery or the close is on (D-107), or one whose session was opened ahead, for `noBlock`. */
function atWorkPart(s, ev, field) {
  const part = findPart(s, ev.part, `"${field}"`);
  if (!['working', 'paused'].includes(part.status) && !(part.id === s.current && phaseOn(s)) && !(field === 'noBlock' && openedAhead(part))) throw new StateError(`"${field}" is a turn end of a part at work, or of a phase's; part ${part.id} is "${part.status}" ("Turn ends that need no reads" in /baton:event)`);
  return part;
}

/** `subagent` in a part (1f, D-114): the background call of this chat that does it, or its phase's work, or null. */
function checkSubagent(sub, label, errors) {
  if (!isObj(sub) || (sub.id !== null && !isText(sub.id)) || typeof sub.step !== 'string' || !SUBAGENT_STEP_RE.test(sub.step) || typeof sub.at !== 'string' || !TIME_RE.test(sub.at) || (sub.read !== undefined && !isCount(sub.read))) {
    errors.push(`${label}: { id, step, at }: the id the Agent call gave (null until it is written), what it does (${SUBAGENT_STEPS.join(', ')}; "steps <step>" for one of the close), and when it was launched, in UTC (D-114); the script adds "read", the last entry of the inbox attended before its prompt took the rest`);
  }
}

/**
 * `subagent`, with `part` (1f, D-114): a background call of this chat that does what a session would, a part or the work
 * of the phase that the last one done does. `{}` goes before the call, and leaves `id` null and the `step` this script
 * works out; `{ id }` after it, with the id the call gave; `null` gives it up. A cut between the first two leaves a null
 * `id`, which says to look whether the call went out. Over an id another goes only with `gone`, the app's words when it cannot reach that one:
 * two at once would commit on the same branch, and a message to it resumes it. The part's `done`, the end of the phase
 * and the end of a step of the close take it out.
 * A subagent has no inbox (D-116): it reads a message between two calls. What a session before it left unread goes in
 * its prompt, and counts as read once the call has its id.
 */
function applySubagent(s, ev, now) {
  const part = findPart(s, ev.part, 'subagent');
  const [given, at] = [ev.subagent, isObj(part.subagent) ? part.subagent : null];
  // One that is lost or given up leaves what it was told as unsaid, as a session does.
  if (given === null) { if (at) forgetSession(part); delete part.subagent; return; }
  if (!isObj(given) || Object.keys(given).some((k) => !['id', 'gone'].includes(k))) throw new StateError(`"subagent" is {} before the Agent call, { "id" } after it, { "gone" } for another in its place, or null when it is given up, not ${JSON.stringify(given)}: its "step" is the script's to write ("The call" in ${PLUGIN}/skills/event/subagent.md)`);
  if (given.id !== undefined) {
    if (!isText(given.id)) throw new StateError('"subagent": { "id" } is the id the Agent call gave, as text');
    if (!at) throw new StateError(`part ${part.id} has no subagent: "subagent": {} goes before the Agent call, and its "id" after it`);
    if (at.id !== null && at.id !== given.id) throw new StateError(`part ${part.id} already has the subagent ${at.id} on "${at.step}", and never two at once`);
    at.id = given.id;
  } else {
    const closing = part.status === 'done';
    if (closing ? !(phaseOn(s) && part.id === s.current) : !['working', 'paused'].includes(part.status)) throw new StateError(`part ${part.id} is "${part.status}": a subagent does a part at work (its "next" goes first), or the phase ("closing.phase") that the last part done does`);
    if (!closing && sessionIdOf(part) !== null) throw new StateError(`part ${part.id} has its session (${sessionIdOf(part)}), and two on one part would commit on the same branch: a session that is gone is cleared first, "session" event with "session": { "name", "id": null }`);
    if (at && at.id !== null && !isText(given.gone)) throw new StateError(`part ${part.id} already has the subagent ${at.id} on "${at.step}": a message to that id resumes it, at work or ended. Only when the app says that it does not exist, or refuses the message twice with nothing of it at work ("Its notice and its messages" in ${PLUGIN}/skills/event/subagent.md), does another take the work, with "gone": "<the app's words>"`);
    if (at && isText(given.gone)) forgetSession(part);
    part.subagent = { id: null, step: subagentStep(s, part), at: now };
    if (!closing && !part.startedAt) part.startedAt = now;
  }
  const { id } = part.subagent;
  // Kept for the cost of the part (usage.mjs), which holds those it started too.
  if (id !== null) part.subagentIds = [...new Set([...(part.subagentIds ?? []), id])];
  if (id !== null && (part.inboxSent ?? 0) > (part.inbox ?? 0)) {
    part.subagent.read = part.inbox ?? 0;
    part.inbox = part.inboxSent;
  }
}

/** What a subagent of this chat does for a part: the part whole, or the work of the phase that is on, by its message. */
function subagentStep(state, part) {
  if (part?.status !== 'done') return 'part';
  const { phase, steps } = state.closing ?? {};
  return phase === 'steps' ? `steps ${(Array.isArray(steps) ? steps : []).find((x) => isObj(x) && x.status === 'working')?.step}` : phase;
}

/** The work of a subagent is not over while the state lacks its id: `usage.mjs` would count it as this chat's own (D-114). */
function needsItsId(part) {
  if (isObj(part.subagent) && part.subagent.id === null) throw new StateError(`part ${part.id}: its work was a subagent's of this chat whose id the state lacks, and its cost would be this chat's. First in this list, an "update" with "part": "${part.id}" and "subagent": { "id": "<the id of its notice>" }; with no notice at hand, \`cli-review.mjs calls\` gives it, and when it finds none, "subagent": null ("After a cut" in ${PLUGIN}/skills/event/subagent.md)`);
}

/** Why no session takes a part, or is about to: a subagent of this chat has it (D-114). */
const byItsSubagent = (part) => `part ${part.id} is at work in a subagent of this chat ("subagent": step "${part.subagent.step}", id ${part.subagent.id ?? 'not written yet'}), and two on one part would commit on the same branch: no session takes it, and none starts for it, while that field is set. After a cut, its id gets a message ("After a cut" in ${PLUGIN}/skills/event/subagent.md). To give the part to another, TaskStop with that id, then "subagent": null, in an event before this one or beside a "session" with "id": null ("A part stopped without a result" in ${PLUGIN}/skills/event/stops.md)`;

/** A part not started whose session was opened ahead (D-92): the first of a launch that waits is `working` already (D-115). */
const openedAhead = (part) => isObj(part) && (part.status === 'pending' || (part.status === 'working' && !part.startedAt)) && typeof part.session?.openedBy === 'string';

/** Whether part `p` is the one that waits for the week, as "The wait" in limit.md tells it: a pause that `spend.mjs check` wrote (D-115). */
const waitsForWeek = (state, p) => {
  const [w, reset] = [state.paused, state.spend?.warnedAt?.all];
  return state.status === 'paused' && isObj(w) && w.reason === 'usage-limit' && w.next === p?.id && isText(reset) && (w.resumeAt ?? 'unknown') === reset;
};

/** The part whose session's silence the run waits on (`waiting.noResult`, D-109), or null. */
const silentPart = (state) => (isObj(state) && isObj(state.waiting) && state.waiting.kind === 'blocked' && state.waiting.noResult === true ? state.waiting.part : null);

/** Whether a wait is the findings register's own: `none` only adds its words to another escalation (D-86). */
const registerHolds = (wait) => Boolean(wait.findings) && wait.findings !== 'none';

/** The question that stands before the person, and where it is: `waiting` or, in a run `paused`, the one the pause keeps. */
const standing = (state) => {
  const paused = state?.status === 'paused';
  const wait = paused ? state.paused?.waiting : state?.status === 'waiting' ? state.waiting : null;
  return isObj(wait) ? { at: paused ? 'paused.waiting' : 'waiting', wait } : null;
};

/** The part whose silence that question is about, or null. */
const silenceAsked = (state) => silentPart(state?.status === 'paused' ? state.paused : state);

/** Whether the run waits on something else than a session's silence: that question is never replaced by one. */
const otherWait = (state) => standing(state) !== null && silenceAsked(state) === null;

/** The part whose silence a pause keeps (`paused.waiting`) when this event decides that part's result, or null: the wait ended. */
function keptSilenceEnded(before, ev) {
  const part = silentPart(isObj(ev.set?.paused) ? ev.set.paused : writesKept(before, ev) ? { waiting: ev.set['paused.waiting'] } : before?.paused);
  return part !== null && decidedParts(before, ev).has(part) ? part : null;
}

/** The `closing.phase` an event writes, or undefined. */
const phaseWritten = (ev) => (!isObj(ev.set) ? undefined : 'closing.phase' in ev.set ? ev.set['closing.phase'] : isObj(ev.set.closing) ? ev.set.closing.phase ?? null : undefined);

/** Whether this event ends the work a phase had out: a step of the close ended, or `closing.phase` changed. */
function phaseMoves(before, ev) {
  if (!isObj(before) || !phaseOn(before)) return false;
  if (isObj(ev.closeStep) && ['done', 'skipped'].includes(ev.closeStep.status)) return true;
  return phaseWritten(ev) !== undefined && phaseWritten(ev) !== before.closing.phase;
}

/** Whether this event decides the result of a phase: it moves the phase on, or writes it again in the turn that session's end opened. */
const phaseDecided = (before, ev) => phaseMoves(before, ev) || (isObj(before) && phaseOn(before) && phaseWritten(ev) !== undefined && ev.wake === true);

/** Whether this event writes the question of a run already `paused`, which stays so (D-111). */
const writesKept = (before, ev) => before?.status === 'paused' && isObj(ev.set) && isObj(ev.set['paused.waiting']);

/** The parts of the results this event puts in `paused.held`: they came, whatever «continúa» does with them. */
function heldNow(before, ev) {
  const list = (v) => (Array.isArray(v) ? v : isObj(v) ? [v] : []);
  const old = new Set(list(before?.paused?.held).map((h) => JSON.stringify(h)));
  return [ev.set?.['paused.held'], ev.set?.paused?.held, ev.push?.['paused.held']].flatMap(list).filter((h) => isObj(h) && h.part && !old.has(JSON.stringify(h))).map((h) => h.part);
}

/** The parts whose result this event decides: its `done`, `resultAt` in its `parts`, a result a pause holds, or `current`, whose phase it moves on. */
const decidedParts = (before, ev) => new Set([...heldNow(before, ev), ...(ev.event === 'done' ? [ev.part] : []), ...(phaseDecided(before, ev) ? [before.current] : []), ...Object.entries(isObj(ev.parts) ? ev.parts : {}).filter(([, f]) => isObj(f) && f.resultAt).map(([id]) => id)]);

/** Whether this event ends a wait on a session's silence by the result it decides, and not by a `waiting` of its own. */
const endsSilence = (before, ev) => silentPart(before) !== null && decidedParts(before, ev).has(silentPart(before)) && !writesWaiting(ev);

/**
 * The wait a session's silence raises (D-109): the escalation of `noBlock`, of `monitorWait`, and the watchdog's. It is
 * marked `waiting.noResult`, by the event or here, from the part's own counts. The session is still at work, so its next
 * result, of any status, ends the wait. A wait of any other kind is a question of the run's, and no result answers it.
 * The person's answer ends it too, and then the counts start again: a later silence is asked and escalated anew.
 */
function settleSilence(before, s, ev, now) {
  const decided = decidedParts(before, ev);
  for (const id of decided) {
    const part = s.parts?.find((p) => isObj(p) && p.id === id);
    if (part) for (const k of ['monitorWait', 'noBlock']) delete part[k];
    if (part?.stalled && !(isObj(ev.parts?.[id]) && 'stalled' in ev.parts[id])) part.stalled = null;
  }
  const was = silenceAsked(before);
  const kept = writesKept(before, ev);
  const w = kept ? s.paused?.waiting : s.waiting;
  if ((kept || writesWaiting(ev)) && isObj(w) && w.kind === 'blocked') {
    const part = s.parts?.find((p) => isObj(p) && p.id === w.part);
    if (w.noResult === true && (decided.has(w.part) || (part?.status === 'done' && !(part.id === s.current && phaseOn(s))))) {
      const at = kept ? 'paused.waiting' : 'waiting';
      throw new StateError(`${at}.noResult: part ${w.part}'s result is decided, so its session is not silent: write "${at}": null, or the wait that result raises, with no "noResult" (D-109)`);
    }
    // Written again for the same silence only with the same question: with another, it asks something else.
    const same = was === w.part ? w.question === (kept ? before.paused : before).waiting?.question : part && silenceDue(part, w.question, Date.parse(now));
    if (part && same && !decided.has(w.part) && !registerHolds(w) && w.noResult === undefined) w.noResult = true;
  }
  // What the person had answered to it in the pause (`held`, D-111) is not lost with the question, whatever this event writes in its place: «continúa» uses it.
  if (before?.status === 'paused' && isObj(s.paused) && was !== null && decided.has(was)) {
    const words = (silentPart(s.paused) === was && s.paused.waiting.held) || before.paused.waiting.held;
    if (words) s.paused.answered = { part: was, words };
  }
  // The same wait, kept by a pause: «continúa» asks it no more.
  const keptPart = keptSilenceEnded(before, ev);
  if (keptPart !== null && isObj(s.paused)) {
    s.paused.waiting = null;
    if (s.paused.from === 'waiting') s.paused.from = phaseOn(before) ? 'closing' : 'running';
  }
  if (was === null) return;
  if (endsSilence(before, ev)) {
    if (silentPart(s) === was) s.waiting = null;
    if (s.status === 'waiting') s.status = phaseOn(before) && s.closing?.phase ? 'closing' : 'running';
  } else if (silentPart(s) !== was && silentPart(s.paused) !== was) {
    const part = s.parts?.find((p) => isObj(p) && p.id === was);
    if (!part) return;
    for (const k of ['monitorWait', 'noBlock']) delete part[k];
    if (part.stalled && !(isObj(ev.parts?.[was]) && 'stalled' in ev.parts[was])) part.stalled = null;
  }
}

/** The question of a silence, as `next` and the watchdog's rule word it, in English or Spanish: it tells that wait from another `blocked` of a part with `stalled`. */
const SILENCE_ASKED = /without a result|sin (un |ningún )?resultado/i;

/**
 * A state of 0.6 with the question of a session's silence, which that version wrote with no `noResult`: marked here, since
 * the part's result may come before the `upgrade` event (D-111). Only that one: `blocked`, on a part at work with its
 * `stalled` and no result since, in the watchdog's words, and not the register's.
 */
function markOldSilence(state) {
  if (!isObj(state) || state.version !== 2 || atLeast(state.pluginVersion, '0.7.0')) return state;
  const w = standing(state)?.wait;
  if (w?.kind !== 'blocked' || w.noResult !== undefined || registerHolds(w) || !SILENCE_ASKED.test(w.question ?? '')) return state;
  const part = state.parts?.find((p) => isObj(p) && p.id === w.part);
  if (!isObj(part?.stalled) || !['working', 'paused'].includes(part.status) || Date.parse(part.resultAt) > Date.parse(part.stalled.at)) return state;
  const s = structuredClone(state);
  standing(s).wait.noResult = true;
  return s;
}

/** Whether a part's own counts, or its `stalled` with that question, say that its session's silence is the person's now. */
const silenceDue = (part, question, at) => (Boolean(part.stalled) && SILENCE_ASKED.test(question ?? '')) || (noBlockDue(part) && noBlockOver(part.noBlock, at))
  || (isObj(part.monitorWait) && Boolean(part.monitorWait.askedAt) && monitorWaitOver(part.monitorWait, at));

/**
 * A message to the part's session starts both counts again, but for two. The one that asks for the block is counted in
 * `noBlock` and ends no silence of `monitorWait`; the one that ends the first silence is kept, so that no other follows it.
 * A part's start (`next`, `session`) is never the one that asks.
 */
function messageEndsWaits(s, ev, now) {
  const part = s.parts?.find((p) => isObj(p) && p.id === (ev.part ?? s.current));
  if (!part) return;
  const theirs = ev.person !== undefined || ev.trace?.origin === 'person';
  if (noBlockDue(part) && !theirs && ev.event === 'update') {
    part.noBlock = { n: part.noBlock.n, asked: part.noBlock.n, askedAt: part.noBlock.askedAt ?? now, sentAt: now };
    return;
  }
  delete part.noBlock;
  if (!isObj(part.monitorWait)) return;
  if (!theirs && (part.monitorWait.askedAt || monitorWaitOver(part.monitorWait, Date.parse(now)))) part.monitorWait = { n: 0, since: null, askedAt: now };
  else delete part.monitorWait;
}

/** Whether a turn end with no result is escalated and not asked again: the fourth in a row, or 5 minutes from the first message and not the first of its row. */
const noBlockOver = (w, at) => w.n >= NO_BLOCK_MAX || (w.n > 1 && typeof w.askedAt === 'string' && at - Date.parse(w.askedAt) >= NO_BLOCK_MS);

/** Whether the last turn end with no result has not been asked about yet. */
const noBlockDue = (part) => isObj(part?.noBlock) && part.noBlock.asked < part.noBlock.n;

/** Whether the silence is over: 30 minutes since its first turn end or, before the message, three in a row. */
const monitorWaitOver = (w, at) => (!w.askedAt && w.n >= MONITOR_WAIT_MAX) || (typeof w.since === 'string' && at - Date.parse(w.since) >= MONITOR_WAIT_MS);

/**
 * A phase of the delivery or the close is on (D-107): `closing.phase` set and the current part done, whatever
 * the run's status. It says whose turn a session's end is, so a status left "waiting" or "running" loses no result.
 */
function phaseOn(state) {
  if (!isObj(state.closing) || !state.closing.phase || !Array.isArray(state.parts)) return false;
  return state.parts.find((p) => isObj(p) && p.id === state.current)?.status === 'done';
}

/** What a session runs on, as get_session gives it, with the time it was read. */
function actualOf(given, now) {
  if (!isObj(given) || typeof given.model !== 'string') throw new StateError('"actual" needs { model, effort } as get_session gives them');
  return { model: given.model, effort: given.effort ?? null, at: now };
}

/** A part whose `done` was checked: nothing reopens it. What is found later is a part of its own, a `FIX-<n>` (D-107). */
const endedPart = (p) => isObj(p) && typeof p.doneAt === 'string' && isObj(p.verified);
const STAYS_DONE = 'the work of a phase ("closing.phase") is its session\'s, not the part\'s. Leave the part\'s status alone; a pause while a phase is on has "paused.parts": [] and keeps "closing.phase", and on «continúa» the phase\'s own message goes again ("The account\'s usage limit" in skills/event/limit.md, "Resuming a paused run" in skills/event/resume.md; D-107)'.replaceAll('skills/', `${PLUGIN}/skills/`);

/** A part ended that a version before 0.7.0 left "paused" or "working" (a usage limit in a phase) is `done` again, and out of the pause. */
function keepDone(s) {
  if (s.version !== 2 || !Array.isArray(s.parts)) return;
  for (const p of s.parts) {
    if (!endedPart(p) || !['paused', 'working'].includes(p.status)) continue;
    p.status = 'done';
    if (isObj(s.paused) && Array.isArray(s.paused.parts)) s.paused.parts = s.paused.parts.filter((id) => id !== p.id);
  }
}

/** The parts already ended that the state, or this event, puts back to "paused" or "working": `keepDone` leaves them `done`, and the output says so. */
const reopenedDone = (before, ev) => (before?.parts ?? []).filter((p) => endedPart(p) && [p.status, ev.parts?.[p.id]?.status].some((st) => ['paused', 'working'].includes(st))).map((p) => p.id);

/** A wait that is asked only with no phase on: a pause, its steps, the machine check, a yes to publish, the findings register's own. */
const waitsOutsidePhase = (state) => isObj(state) && state.status === 'waiting' && isObj(state.waiting)
  && (['pause', 'prep', 'machine'].includes(state.waiting.kind) || (state.waiting.kind === 'publish' && !state.waiting.localCi)
    || (state.waiting.kind === 'blocked' && ['start', 'delivery'].includes(state.waiting.findings)));

/**
 * A phase left behind where none can be on goes back to null (D-107), unless this event writes it: a part at
 * work (before this event too: a close step's FIX of 0.6.1 kept "steps" until its `done`), a run over, or a wait outside a phase, the one just answered included (a state of 0.6 may hold one
 * from a delivery that failed). "steps" in a run "delivered" is left for `validateState`, which refuses it.
 */
function endPhase(before, s, ev) {
  if (!isObj(s.closing) || !s.closing.phase) return;
  if (isObj(ev.set) && ('closing' in ev.set || 'closing.phase' in ev.set)) return;
  const unfinished = (x) => (x?.parts || []).some((p) => isObj(p) && p.id === x.current && !endedPart(p) && ['working', 'paused'].includes(p.status));
  const atWork = unfinished(before) || unfinished(s);
  const over = ['stopped', 'done-not-delivered'].includes(s.status) || (s.status === 'delivered' && s.closing.phase !== 'steps');
  if (atWork || over || waitsOutsidePhase(s) || waitsOutsidePhase(before)) s.closing.phase = null;
}

/**
 * `answers` (68, D-83): the person's answers to the plan's open questions and to the sheet review's
 * items, while the run is proposed. Each is `{ id, words }` (their words verbatim; `answer`, when
 * given, is the answer in short, else the words) or `{ id, default: true }` for a question the
 * person's yes left to the plan's default (`words` may then hold that yes).
 */
function applyAnswers(s, answers, now) {
  if (s.status !== 'proposed') throw new StateError(`"answers" are written while the run is proposed; this one is "${s.status}" (an answer after the launch is a settled.md line)`);
  if (!Array.isArray(answers) || answers.length === 0) throw new StateError('"answers" is a list of { id, words } or { id, default: true }');
  for (const a of answers) {
    if (!isObj(a) || typeof a.id !== 'string' || !a.id) throw new StateError('each answer needs the "id" of its question or item');
    const q = (Array.isArray(s.openQuestions) ? s.openQuestions : []).find((x) => isObj(x) && x.id === a.id);
    const r = q ? null : (Array.isArray(s.sheetReview) ? s.sheetReview : []).find((x) => isObj(x) && x.id === a.id);
    const item = q || r;
    if (!item) throw new StateError(`no open question or sheet review item "${a.id}"`);
    if (a.default === true) {
      if (!q) throw new StateError(`"${a.id}" is a sheet review item: only an open question has a default`);
      if (typeof q.default !== 'string' || !q.default) throw new StateError(`open question ${a.id} has no default: it needs the person's words`);
      // A default never replaces the person's own answer, given in a change before the yes (review-13-r1, F-01).
      if (q.answeredBy === 'person') throw new StateError(`open question ${a.id} is answered by the person already («${q.words}»): a default does not replace it`);
      item.answer = q.default;
      item.answeredBy = 'default';
      item.words = typeof a.words === 'string' && a.words ? a.words : null;
    } else {
      if (typeof a.words !== 'string' || !a.words) throw new StateError(`answer ${a.id} needs "words": the person's, verbatim`);
      item.answer = typeof a.answer === 'string' && a.answer ? a.answer : a.words;
      item.answeredBy = 'person';
      item.words = a.words;
    }
    item.at = now;
  }
}

/**
 * `prepStep` (69, D-83): `{ part, step, words }`, the person's word that a step of a prep pause is
 * done. Steps are done in their order; the step asked ahead (`prepAhead`) is cleared when it is this one.
 */
function applyPrepStep(s, ps, now) {
  if (!isObj(ps)) throw new StateError('"prepStep" is { part, step, words }');
  if (!LAUNCHED.includes(s.status)) throw new StateError(`a prep step is done in a launched run; this one is "${s.status}"`);
  const part = findPart(s, ps.part, 'prepStep');
  const n = prepStepOf(part, ps.step, 'prepStep');
  if (typeof ps.words !== 'string' || !ps.words) throw new StateError('"prepStep" needs "words": the person\'s, verbatim');
  const steps = part.prep.steps;
  if (steps[n - 1].doneAt) throw new StateError(`prep step ${n} of part ${part.id} is done already`);
  const ahead = steps.findIndex((st) => !st.doneAt);
  if (ahead !== n - 1) throw new StateError(`prep step ${ahead + 1} of part ${part.id} comes first: the steps are done in order`);
  steps[n - 1] = { ...steps[n - 1], doneAt: now, words: ps.words };
  if (isObj(s.prepAhead) && s.prepAhead.part === part.id && s.prepAhead.step === n) s.prepAhead = null;
}

/**
 * `closeStep` (D-94): `{ "steps": [<the profile's closing>] }` lists the close's steps once, at its
 * start, all pending; `{ "step", "status": "working" | "done" | "skipped", "why" }` moves the first
 * step not finished. A step done waits for the FIX-<n> parts its failures went to (`fix`).
 */
function applyCloseStep(s, cs, now) {
  if (!isObj(cs)) throw new StateError('"closeStep" is { steps } to list the close\'s steps, or { step, status, why } to move one');
  if (s.version !== 2) throw new StateError('only a version 2 run has the close\'s steps');
  if (!isObj(s.closing)) s.closing = { phase: null, steps: [], sessions: [] };
  if (cs.steps !== undefined) {
    if (Array.isArray(s.closing.steps) && s.closing.steps.length) throw new StateError('the close\'s steps are listed once, at its start, and these are listed already');
    if (!Array.isArray(cs.steps) || cs.steps.length === 0) throw new StateError('"closeStep.steps" lists the profile\'s closing, at least one step');
    let last = -1;
    for (const name of cs.steps) {
      const k = CLOSE_STEPS.indexOf(name);
      if (k < 0) throw new StateError(`"${name}" is not a step of the close (${CLOSE_STEPS.join(', ')})`);
      if (k <= last) throw new StateError(`"${name}" is out of order or twice; the close's order is ${CLOSE_STEPS.join(', ')}`);
      last = k;
    }
    s.closing.steps = cs.steps.map((step) => ({ step, status: 'pending', at: null, why: null, fix: [] }));
  }
  if (cs.step === undefined) {
    if (cs.steps === undefined) throw new StateError('"closeStep" needs "steps", or "step" with its "status"');
    return;
  }
  const steps = Array.isArray(s.closing.steps) ? s.closing.steps : [];
  const st = steps.find((x) => isObj(x) && x.step === cs.step);
  if (!st) throw new StateError(`"${cs.step}" is not a step of this close (${steps.map((x) => x.step).join(', ') || 'none listed'})`);
  if (!['working', 'done', 'skipped'].includes(cs.status)) throw new StateError('"closeStep.status" is working, done or skipped');
  const first = steps.find((x) => isObj(x) && (x.status === 'pending' || x.status === 'working'));
  if (st !== first) throw new StateError(`${first ? first.step : 'no step'} comes first: the close's steps go one at a time, in order (${cs.step} is "${st.status}")`);
  if (cs.status === 'working' && st.status !== 'pending') throw new StateError(`${st.step} is at work already`);
  if (cs.status === 'done' && st.status !== 'working') throw new StateError(`${st.step} is done once it was at work ("working")`);
  // Done or skipped, a step waits for the FIX parts its failures or the person's words went to (critic-9-r1 F-01).
  if (cs.status === 'done' || cs.status === 'skipped') {
    const open = (Array.isArray(st.fix) ? st.fix : []).filter((id) => (s.parts || []).find((p) => p.id === id)?.status !== 'done');
    if (open.length) throw new StateError(`${st.step} waits for ${open.join(', ')}: the close goes on once its FIX is done`);
  }
  if (cs.status === 'skipped') {
    if (typeof cs.why !== 'string' || !cs.why) throw new StateError('a step skipped says why ("why")');
    st.why = cs.why;
  }
  st.status = cs.status;
  st.at = now;
}

// ---- the resources (D11 of 0.3, D-95)

function resourceKind(s, name, what) {
  const res = isObj(s.resources) ? s.resources : {};
  if (typeof name !== 'string' || !name) throw new StateError(`${what}: names a resource of the run`);
  if (!Object.prototype.hasOwnProperty.call(res, name)) throw new StateError(`${what}: "${name}" is not a resource of the run (${Object.keys(res).join(', ') || 'none'}; the profile's resources)`);
  return res[name];
}

function holdingsOf(s, name) {
  if (!isObj(s.locks)) s.locks = {};
  if (!Array.isArray(s.locks[name])) s.locks[name] = [];
  return s.locks[name];
}

function dropEmptyLocks(s) {
  if (!isObj(s.locks)) return;
  for (const [k, v] of Object.entries(s.locks)) if (Array.isArray(v) && v.length === 0) delete s.locks[k];
}

function holderText(h) {
  return `${h.holder === WORKER ? 'the worker' : `part ${h.holder}`}${h.item ? ` (${h.item})` : ''}${isObj(h.lent) ? `, lent to the worker at pause ${h.lent.pause}` : ''}`;
}

/**
 * `by` takes `name`: an exclusive resource when no one holds it, a pool's item no one holds (`item`, or
 * the first free one in the pool's order). Already held by `by`: kept as it is. A holder that is in the
 * way is refused, never waited for: the sessions do not compete (D-95), so one left means a release missed.
 */
function takeResource(s, name, by, item, now, what) {
  const kind = resourceKind(s, name, what);
  const held = holdingsOf(s, name);
  const mine = held.find((h) => isObj(h) && h.holder === by);
  if (mine) {
    if (item !== undefined && item !== null && mine.item !== item) throw new StateError(`${what}: ${by} holds ${name}'s item ${mine.item} already, not ${item}`);
    return mine;
  }
  if (kind === 'exclusive') {
    if (item !== undefined && item !== null) throw new StateError(`${what}: ${name} is exclusive, with no items; "${item}" names none`);
    if (held.length) throw new StateError(`${what}: ${name} is held by ${holderText(held[0])}; an exclusive resource has one holder. The sessions never wait for one (D-95): at a pause inside a part the part lends it to the worker ("lend"), and a holder left behind is released first ("release")`);
    const h = { holder: by, item: null, at: now, lent: null };
    held.push(h);
    return h;
  }
  const busy = new Set(held.filter(isObj).map((h) => h.item));
  let got = item;
  if (got !== undefined && got !== null) {
    if (!kind.includes(got)) throw new StateError(`${what}: "${got}" is not an item of pool ${name} (${kind.join(', ')})`);
    if (busy.has(got)) throw new StateError(`${what}: ${name}'s item ${got} is held by ${holderText(held.find((h) => h.item === got))}; each holder gets an item of its own`);
  } else {
    got = kind.find((x) => !busy.has(x));
    if (got === undefined) throw new StateError(`${what}: every item of pool ${name} (${kind.join(', ')}) is held (${held.map(holderText).join('; ')}); at a pause inside the part, the part lends the worker its own item ("lend")`);
  }
  const h = { holder: by, item: got, at: now, lent: null };
  held.push(h);
  return h;
}

/** A part takes its `uses` with its start (`launch`, `next`); `items` may name a pool's item for it. */
function takeUses(s, part, items, now, what) {
  if (!isObj(s.resources)) {
    if (items !== undefined) throw new StateError(`${what}: "items" names pool items, and this run has no resources (a state before 0.5)`);
    return;
  }
  const uses = Array.isArray(part.uses) ? part.uses : [];
  if (items !== undefined) {
    if (!isObj(items)) throw new StateError(`${what}: "items" is { "<pool>": "<item>" } for the part's pools`);
    for (const k of Object.keys(items)) if (!uses.includes(k)) throw new StateError(`${what}: "items.${k}": part ${part.id} does not use ${k}`);
  }
  for (const name of uses) takeResource(s, name, part.id, items ? items[name] : undefined, now, `${what} (part ${part.id} uses ${name})`);
  dropEmptyLocks(s);
}

/** A part's done releases what it holds; what it lent is recovered first. */
function releaseHolder(s, holder, what) {
  if (!isObj(s.locks)) return;
  for (const [name, held] of Object.entries(s.locks)) {
    if (!Array.isArray(held)) continue;
    const lent = held.find((h) => isObj(h) && h.holder === holder && isObj(h.lent));
    if (lent) throw new StateError(`${what}: ${name} of part ${holder} is lent to the worker at pause ${lent.lent.pause}; the part recovers it ("lock": { "recover": "${name}", "by": "${holder}" }) when the worker ends`);
    s.locks[name] = held.filter((h) => !(isObj(h) && h.holder === holder));
  }
  dropEmptyLocks(s);
}

/** The first holding lent to the worker, or null. */
function lentOut(s) {
  if (!isObj(s.locks)) return null;
  for (const [name, held] of Object.entries(s.locks)) {
    const h = Array.isArray(held) ? held.find((x) => isObj(x) && isObj(x.lent)) : null;
    if (h) return { name, h };
  }
  return null;
}

/**
 * The event field `lock` (D-95): one entry or a list, applied in order.
 *   { "take": "<name>", "by": "worker", "item": "<pool item>"? }  the worker, before its call
 *   { "release": "<name>", "by": "worker" | "<part>" }            the worker when it ends; a holder left
 *   { "lend": "<name>", "from": "<part>", "pause": "<id>" }       the part, stopped at a pause inside it
 *   { "recover": "<name>", "by": "<part>" }                       when the worker ends, before «Go on past»
 */
function applyLock(s, ops, now) {
  const list = Array.isArray(ops) ? ops : [ops];
  if (list.length === 0) throw new StateError('"lock" is one entry or a list of them');
  if (!isObj(s.resources)) throw new StateError('"lock": this run has no resources (a state before 0.5, D-95)');
  list.forEach((op, n) => {
    const what = `"lock"${list.length > 1 ? `[${n}]` : ''}`;
    if (!isObj(op)) throw new StateError(`${what}: an object`);
    const verbs = LOCK_OPS.filter((k) => op[k] !== undefined);
    if (verbs.length !== 1) throw new StateError(`${what}: one of { take, by: "worker", item }, { release, by }, { lend, from, pause } or { recover, by }`);
    const verb = verbs[0];
    const name = op[verb];
    resourceKind(s, name, what);
    if (verb === 'take') {
      // A part takes its uses with its start; only the worker takes one by itself.
      if (op.by !== WORKER) throw new StateError(`${what}: a part takes its resources with its start ("launch" or "next", from its uses); "take" is the worker's ("by": "${WORKER}"), got "${op.by}"`);
      takeResource(s, name, WORKER, op.item, now, what);
    } else if (verb === 'release') {
      const held = holdingsOf(s, name);
      const h = held.find((x) => isObj(x) && x.holder === op.by);
      if (!h) throw new StateError(`${what}: ${op.by ?? '(no "by")'} holds no ${name}`);
      if (isObj(h.lent)) throw new StateError(`${what}: ${name} of part ${op.by} is lent to the worker at pause ${h.lent.pause}; it is recovered first`);
      s.locks[name] = held.filter((x) => x !== h);
    } else if (verb === 'lend') {
      const part = findPart(s, op.from, `${what} lend`);
      const h = holdingsOf(s, name).find((x) => isObj(x) && x.holder === part.id);
      if (!h) throw new StateError(`${what}: part ${part.id} holds no ${name}; only what a part holds is lent`);
      if (isObj(h.lent)) throw new StateError(`${what}: ${name} of part ${part.id} is lent already, at pause ${h.lent.pause}`);
      if (s.current !== part.id || part.status !== 'working') throw new StateError(`${what}: part ${part.id} is not the part at work; a part lends what it holds while it is stopped at a pause inside it`);
      const pauses = Array.isArray(part.pauses) ? part.pauses.filter(isObj) : [];
      if (typeof op.pause !== 'string' || !pauses.some((p) => p.before === op.pause)) throw new StateError(`${what}: "pause" names a pause inside part ${part.id} (${pauses.map((p) => p.before).join(', ') || 'it has none'}): a resource is lent only while its part is stopped there`);
      h.lent = { to: WORKER, pause: op.pause, at: now };
    } else {
      const h = holdingsOf(s, name).find((x) => isObj(x) && x.holder === op.by);
      if (!h || !isObj(h.lent)) throw new StateError(`${what}: ${name} of ${op.by ?? '(no "by")'} is not lent`);
      h.lent = null;
    }
  });
  dropEmptyLocks(s);
}

function refuseExtras(ev, what) {
  for (const k of ['set', 'parts', 'push', 'sent', 'rows', 'supervisorDecisions', 'person', 'wake', 'retry', 'answers', 'prepStep', 'closeStep', 'ciLook', 'ciAnswered']) {
    if (ev[k] !== undefined) throw new StateError(`${what} is written alone (47): "${k}" goes in the next event`);
  }
}

/**
 * The session a `per-plan` run's parts share, while it is not archived: the one its latest part
 * holds. Null in a `per-part` run, or when the plan's session is archived (a new one starts).
 */
function planSessionOf(s) {
  if (s.sessions !== 'per-plan') return null;
  const holder = [...s.parts].reverse().find((p) => sessionIdOf(p) !== null);
  if (!holder || holder.session.archived === true) return null;
  return holder.session;
}

/**
 * A part added after the delivery: the fields a proposed part gets, and who added it. In a
 * `per-plan` run it takes the plan's live session, as the launch gave it to every part then, so
 * its start by message sets its `startedAt` (`next`, or the `session` event of the first one, D-86).
 */
function addedPart(s, p, kind, now) {
  if (!isObj(p) || typeof p.id !== 'string' || !p.id) throw new StateError('each part added needs its "id"');
  if (!Array.isArray(p.repos) || p.repos.length === 0) throw new StateError(`part ${p.id} needs "repos": the repos it works in`);
  const part = { id: p.id, title: p.title ?? null, repos: p.repos, status: 'pending', session: null, startSha: null, endSha: null, startedAt: null, doneAt: null, rounds: 0, criticRounds: 0, criticReviewRounds: 0, verified: null, pauses: [], ...structuredClone(p) };
  part.status = 'pending';
  part.added = { kind, at: now };
  const shared = planSessionOf(s);
  if (shared && sessionIdOf(part) === null) part.session = structuredClone(shared);
  newPartFields(part);
  return part;
}

/**
 * `upgrade` (L11, D-101): baton was updated with the run alive. `by` says who noticed it: "person" (their
 * word that they updated it) or "version" (the loaded plugin.json's version differs from the state's
 * `pluginVersion`). The version before is the state's `pluginVersion`, or `from` for a state written before
 * 0.6, which holds none; the version after is the plugin that loads this script. `applied` and `pending`
 * are the profile changes the new version names ("Upgrading" in the README) that the profile already has
 * and that it lacks, each a short text; the person writes the profile, never the coordinator (L6).
 * The entry goes to `upgrades`, and `pluginVersion` becomes the new one.
 */
function applyUpgrade(s, ev, now, loaded) {
  if (s.version !== 2) throw new StateError('only a version 2 run records an update of baton: a run of 0.2 is written back in its own version (D-101)');
  if (!UPGRADE_BY.includes(ev.by)) throw new StateError(`"upgrade" needs "by": ${UPGRADE_BY.map((b) => `"${b}"`).join(' or ')} (D-101)`);
  if (typeof loaded !== 'string' || !loaded) throw new StateError('"upgrade": the plugin.json of the plugin that runs this script has no version');
  const stored = typeof s.pluginVersion === 'string' && s.pluginVersion ? s.pluginVersion : null;
  if (ev.from !== undefined && (typeof ev.from !== 'string' || !ev.from)) throw new StateError('"from" is the version before, as text');
  if (ev.from !== undefined && stored !== null && ev.from !== stored) throw new StateError(`"from" ${ev.from} is not the state's pluginVersion ${stored}: the state's is the version before`);
  const from = stored ?? ev.from ?? null;
  if (from === loaded) throw new StateError(`the plugin this chat loads is still ${loaded}: an update takes effect in a session started after it (restart the app; whether a new session is enough is not measured). Restarted already: this chat keeps the old skill's text, so load /baton:event again and use the scripts of the folder it names (D-101, D-112)`);
  const lists = {};
  for (const k of ['applied', 'pending']) {
    const v = ev[k] ?? [];
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !x)) throw new StateError(`"${k}" is a list of the profile changes the new version names, each a short text (D-101)`);
    lists[k] = v;
  }
  s.upgrades = [...(Array.isArray(s.upgrades) ? s.upgrades : []), { at: now, from, to: loaded, by: ev.by, ...lists }];
  s.pluginVersion = loaded;
}

/**
 * `addendum` (D-80): with `sheet` and `parts`, the sheet's parts proposed on a delivered run, nothing
 * created; with `words` alone, the person's yes to that table, written alone as the approval is (47).
 */
function applyAddendum(s, ev, now) {
  if (s.version !== 2) throw new StateError('only a version 2 run takes an addendum');
  if (s.status !== 'delivered' || s.closedAt) throw new StateError(`an addendum is added to a run "delivered" and not closed; this one is "${s.status}"${s.closedAt ? `, closed at ${s.closedAt}` : ''}`);
  if (typeof ev.words === 'string') {
    if (ev.sheet !== undefined || ev.addParts !== undefined) throw new StateError('"addendum" with "words" is the yes alone: no "sheet" or "addParts"');
    refuseExtras(ev, 'the addendum\'s approval');
    if (!isObj(s.addendum)) throw new StateError('no addendum is proposed: nothing to approve');
    if (s.addendum.approvedAt) throw new StateError(`the addendum is approved already (${s.addendum.approvedAt})`);
    if (!ev.words) throw new StateError('"words" is the person\'s yes, verbatim');
    s.addendum.approvedAt = now;
    s.addendum.words = ev.words;
    delegateYes(s, s.addendum.yesIncludes, ev.words, now);
    personSpoke(s, 'approve addendum', now, isObj(ev.trace) && typeof ev.trace.turn === 'string' ? ev.trace.turn : null);
    return;
  }
  if (typeof ev.sheet !== 'string' || !ev.sheet) throw new StateError('"addendum" needs "sheet" (the sheet\'s path) and "addParts", or "words" for the yes');
  if (!Array.isArray(ev.addParts) || ev.addParts.length === 0) throw new StateError('"addendum" needs "addParts": the sheet\'s parts with their rows');
  const before = isObj(s.addendum) ? s.addendum : null;
  if (before?.approvedAt) throw new StateError('the addendum is approved already: a change now is not a revision');
  s.addendum = {
    sheet: ev.sheet,
    hash: ev.hash ?? null,
    parts: ev.addParts.map((p) => structuredClone(p)),
    revisions: before && before.sheet === ev.sheet ? (before.revisions ?? 0) + 1 : 1,
    proposedAt: now,
    approvedAt: null,
    words: null,
  };
}

/**
 * `reopen` (5, D-80): parts added to a delivered run, which becomes "reopened" while they work.
 * kind "fix": the FIX-<n> parts of what the person saw in the pull request, in `addParts`;
 * kind "addendum": the approved addendum's parts. The first starts now, with `startSha`; a FIX
 * added while a reopening works waits as "pending" after the parts already added.
 */
function applyReopen(s, ev, now) {
  if (s.version !== 2) throw new StateError('only a version 2 run is reopened');
  if (!REOPEN_KINDS.includes(ev.kind)) throw new StateError('"reopen" needs "kind": fix or addendum');
  // A close step's failures (D-94): `step`, the step at work, in place of the person's words (which
  // userReview still carries). From a run "closing" on its steps, delivered (pr, branch, none) or
  // before a merge; its first FIX starts now, even with an earlier reopening of a close still open.
  const step = ev.step !== undefined && ev.step !== null ? ev.step : null;
  if (step === null && (typeof ev.words !== 'string' || !ev.words)) throw new StateError('"reopen" needs "words": the person\'s words, verbatim');
  if (step !== null && ev.words !== undefined && ev.words !== null && (typeof ev.words !== 'string' || !ev.words)) throw new StateError('"words" of a close step\'s reopening are the person\'s, verbatim, or left out');
  if (s.closedAt) throw new StateError(`the run was closed at ${s.closedAt}: what was merged is a new run's`);
  const open = openReopening(s);
  let closeStep = null;
  if (step !== null) {
    if (ev.kind !== 'fix') throw new StateError('a close step\'s failures go to FIX-<n> parts: "kind": "fix"');
    // By the phase, not the status (D-107): the step's result may find the run still "waiting" on its session.
    if (!phaseOn(s) || s.closing.phase !== 'steps' || !['closing', 'waiting', 'running', 'reopened'].includes(s.status)) throw new StateError(`a close step reopens the run while the close runs it ("closing", phase "steps"); this one is "${s.status}"`);
    closeStep = (Array.isArray(s.closing.steps) ? s.closing.steps : []).find((x) => isObj(x) && x.step === step);
    if (!closeStep || closeStep.status !== 'working') throw new StateError(`"step" is the close's step at work; ${step} is ${closeStep ? `"${closeStep.status}"` : 'not a step of this close'}`);
  }
  const fresh = step !== null || !open;
  if (step === null && fresh && s.status !== 'delivered') throw new StateError(`only a run "delivered" is reopened; this one is "${s.status}"`);
  if (step === null && open && (ev.kind !== 'fix' || phaseOn(s) || !['reopened', 'waiting', 'paused'].includes(s.status))) {
    throw new StateError(`a reopening is under way (${open.at}, run "${s.status}"): only a FIX is added to it, and not while it delivers`);
  }
  let parts;
  const entry = { at: now, kind: ev.kind, words: ev.words ?? null, from: step !== null ? 'closing' : s.status, parts: [], startSha: null, deliveredAt: null };
  if (step !== null) entry.step = step;
  if (ev.kind === 'addendum') {
    if (ev.addParts !== undefined) throw new StateError('an addendum\'s parts come from the approved addendum, not from the event');
    if (!isObj(s.addendum) || !s.addendum.approvedAt) throw new StateError('no approved addendum: its table needs the person\'s yes first ("addendum" with "words")');
    parts = s.addendum.parts.map((p) => addedPart(s, p, 'addendum', now));
    Object.assign(entry, { sheet: s.addendum.sheet, hash: s.addendum.hash ?? null, approvedAt: s.addendum.approvedAt, revisions: s.addendum.revisions });
    s.addendum = null;
  } else {
    if (!Array.isArray(ev.addParts) || ev.addParts.length === 0) throw new StateError('"reopen" of kind fix needs "addParts": the FIX-<n> parts with their rows');
    let n = lastFix(s);
    parts = ev.addParts.map((p) => {
      n += 1;
      if (!isObj(p) || p.id !== `FIX-${n}`) throw new StateError(`the next correction is FIX-${n}; got "${isObj(p) ? p.id : p}"`);
      return addedPart(s, p, 'fix', now);
    });
  }
  for (const p of parts) {
    if (s.parts.some((q) => q.id === p.id)) throw new StateError(`the run has a part ${p.id} already`);
  }
  entry.parts = parts.map((p) => p.id);
  if (fresh) {
    if (!isObj(ev.startSha) || Object.keys(ev.startSha).length === 0) throw new StateError('"reopen" needs "startSha": each repo\'s branch head, where the first part added starts');
    entry.startSha = ev.startSha;
    const first = parts[0];
    first.status = 'working';
    first.startSha = Object.fromEntries(first.repos.map((r) => [r, ev.startSha[r] ?? null]));
    // Its `startedAt` waits for its start to go out, as a launch's first part does (D-86): the
    // `session` event of its new session, or, sent to a `per-plan` run's live session by message,
    // the `session` event with that session's id and `trace.start: "message"`.
    if (Object.values(first.startSha).some((sha) => !sha)) throw new StateError(`"startSha" must give a commit for each repo of ${first.id} (${first.repos.join(', ')})`);
    s.current = first.id;
    // The part takes the resources it uses before it starts, as a launch's first part does (D-95).
    takeUses(s, first, ev.items, now, '"reopen"');
    s.status = 'reopened';
    s.waiting = null;
    if (isObj(s.closing)) s.closing.phase = null;
  }
  s.parts.push(...parts);
  if (!Array.isArray(s.reopens)) s.reopens = [];
  s.reopens.push(entry);
  // The step stays at work, and is done only once its FIX parts are (`closeStep`).
  if (closeStep) closeStep.fix = [...(Array.isArray(closeStep.fix) ? closeStep.fix : []), ...entry.parts];
}

/**
 * What the coordinator needs back after a write: the status and the counts (D10). baton has no cap of its own on the
 * messages or the wakes (D-114): the app took 21 in one turn, and what stops one is its refusal, `waiting.kind: "quota"`.
 */
export function summary(state, { pluginVersion = loadedPluginVersion(), at = Date.now(), noBlockOfPart = null } = {}) {
  const msgs = state.messagesSinceUser ?? 0;
  // The plugin that runs this script is not the one the state names (L11, D-101): baton was updated with the
  // run alive, or the state was written before 0.6 and names none. The coordinator writes the `upgrade` event.
  const stored = typeof state.pluginVersion === 'string' ? state.pluginVersion : null;
  // A run of 0.2 (version 1) is never written in another version (review-5-r1, critic-5-r1 notes): no upgrade there.
  const upgrade = state.version === 2 && pluginVersion && stored !== pluginVersion ? { state: stored, loaded: pluginVersion } : null;
  const wakes = state.wakesSinceUser ?? 0;
  const current = (state.parts || []).find((p) => p.id === state.current);
  // The part this event counted, then the current one, then one opened ahead; a quiet one only for its own turn end.
  const asking = [(state.parts || []).find((p) => p.id === noBlockOfPart), current, ...(state.parts || []).filter(openedAhead)]
    .find((p) => noBlockDue(p) && (p.id === noBlockOfPart || (!noBlockQuiet(state, p, at) && p.noBlock.skipped !== p.noBlock.n)));
  return {
    ok: true,
    run: state.run,
    status: state.status,
    current: state.current ?? null,
    messagesSinceUser: msgs,
    wakesSinceUser: wakes,
    ...(isObj(state.scheduledWake) && state.scheduledWake.status === 'scheduled' ? { scheduledWake: { id: state.scheduledWake.id, wakeAt: state.scheduledWake.wakeAt } } : {}),
    part: current ? { id: current.id, status: current.status, supervisorDecisions: current.supervisorDecisions, rows: current.rows } : null,
    updatedAt: state.updatedAt,
    ...(upgrade ? { upgrade } : {}),
    ...(openReopening(state) ? { reopened: openReopening(state).at } : {}),
    // Who holds each resource (D-95), so a part's pool item is read here for its start message.
    ...(heldLocks(state) ? { locks: heldLocks(state) } : {}),
    // The sessions to archive, not archived yet (5, D-103).
    ...(archiveDueOf(state).length ? { archiveDue: { why: ARCHIVE_DUE, sessions: archiveDueOf(state) } } : {}),
    // The silence of a turn end with the session's own work still running, and its end (8, D-109).
    ...((['working', 'paused'].includes(current?.status) || phaseOn(state)) && isObj(current?.monitorWait) && asking !== current ? { monitorWait: monitorWaitOf(state, current, at) } : {}),
    // A turn end with no result that nobody has asked about yet (D-109).
    ...(asking ? { noBlock: noBlockOf(state, asking, at) } : {}),
    ...(inboxUnreadOf(state).length ? { inboxUnread: inboxUnreadOf(state) } : {}),
    // The pause worker's call whose answer is not decided yet: it may come in a later turn, as a notice (D-114).
    ...(isObj(state.pauseWorker?.call) ? { pauseWorkerCall: { ...state.pauseWorker.call, next: `the pause worker's answer is awaited${state.pauseWorker.call.part ? `, and part ${state.pauseWorker.call.part} waits for it` : ''}. Every turn but «para», «stop» and the quiet ones settles it first: node "${PLUGIN}/scripts/cli-review.mjs" worker "<runDir>/state.json" ("The pause worker's call" in ${PLUGIN}/skills/event/stops.md)` } } : {}),
    // Checks still running at the last look, and red ones the person has not answered (3, D-111).
    ...(ciOf(state, 'pending').length ? { ciPending: { repos: ciOf(state, 'pending'), next: 'the checks of these pull requests were still running: look at them once more, in the reads of the run\'s next event or of the person\'s next word ("What the line says of them", step 4b of deliver.md)' } } : {}),
    ...(ciOf(state, 'red').length ? { ciRed: { repos: ciOf(state, 'red'), next: 'the CI of these pull requests is red and the person has not answered: the line says it and asks «Open FIX-<n>» / «Leave it red» ("A FIX for a red CI" in reopen.md); their answer goes in "ciAnswered", the repos it is for' } } : {}),
    // A wait with no push said (15a, D-103).
    ...pushDueOf(state),
  };
}

/** A question with no push said: the run's `waiting` and, in a run `paused`, the one the pause keeps, which may have come in it (D-111). */
function pushDueOf(state) {
  const [run, kept] = [state.waiting, state.status === 'paused' ? state.paused?.waiting : null];
  // A pause of 0.6 left `waiting` where it was and copied it: the same question, whose push is said in one of them.
  const copy = isObj(run) && isObj(kept) && run.kind === kept.kind && run.part === kept.part;
  const asks = [['waiting', run], ...(copy ? [] : [['paused.waiting', kept]])];
  const due = asks.find(([, w]) => isObj(w) && !(typeof w.push === 'string' && w.push));
  return due ? { pushDue: `"${due[0]}" (kind "${due[1].kind ?? '?'}") has no "push": ${PUSH_DUE.replaceAll('"waiting.push"', `"${due[0]}.push"`)}` } : {};
}

/** What is said once the run waits on the person for this same silence (`noResult`). */
const ASKED_ALREADY = 'the run already waits on the person for this session\'s silence ("noResult"): send nothing and push nothing. The quiet row of "Turn ends that need no reads" in /baton:event, and no more: the session\'s next result ends the wait.';

/** What is said when the run waits on the person for something else: one question at a time. */
const ASKED_ANOTHER = ({ at, wait }) => `the run already waits on the person for something else ("${at}" of kind "${wait.kind}"), and that question is never replaced: escalate nothing and send nothing. The quiet row of "Turn ends that need no reads" in /baton:event, and no more: once it is answered, a turn end like this one goes on.`;

/**
 * The `set` that puts a question before the person. A run `paused` keeps its status and takes it in `paused.waiting`:
 * `status: waiting` would end the pause, which only «continúa» or its wake ends (D-111).
 */
const askSet = (state, wait) => (state.status === 'paused'
  ? `"set": { "paused.waiting": ${wait} }, and no "status" or "waiting": the run stays paused, and the line says that «continúa» goes on with it`
  : `"set": { "status": "waiting", "waiting": ${wait} }`);

/** The escalation of a session's silence, with the exact wait (D-109). */
const escalateSilence = (state, part, says) => { const [{ id, subagent }, here] = [part, isObj(part.subagent)]; return `send no other. Escalate, with ${here ? 'its last words and the buttons «Stop it and start again»' : `the session's link, its last words and the buttons «Start a new session for ${id}»`} / «I'll look at it» ("A part stopped without a result" in ${PLUGIN}/skills/event/stops.md), in a STATE with no "wake" (this turn end is counted) and one decisions.md row, the escalation's, in place of the quiet one: ${askSet(state, `{ "kind": "blocked", "part": "${id}", "noResult": true, "question": "${here ? `The subagent of this chat that does part ${id}${subagent.step === 'part' ? '' : ` (${subagent.step})`} ${says} without a result. Stop it and start again` : `Part ${id}'s session ${says} without a result. Start a new session for it`}, or will you look at it?", "push": "$now" }`)}, the question in the conversation's language.`; };

/** The message a turn end asks for, and what is written with it. */
const sendNow = (part, message, row) => `in this turn, SendMessage to ${part.subagent?.id ? `the subagent that does it (${part.subagent.id})` : 'the part\'s session'}: "${message}" With it, STATE "update" with "part": "${part.id}", "sent": 1, "rows": 1 and no "wake" (this turn end is counted), and one decisions.md row, in place of the quiet one: "obs: ${row}".`;

/** `delivery.localCi`'s list of repos, `red` or `pending`; a state from before the lists has the pending ones in `checks`. */
function ciList(state, what) {
  const l = state?.delivery?.localCi;
  if (!isObj(l)) return [];
  if (Array.isArray(l[what])) return l[what];
  return what === 'pending' && isObj(l.checks) ? Object.keys(l.checks).filter((n) => l.checks[n] === 'pending') : [];
}

/**
 * The pull requests' CI (D-111). `ciAnswered`, the repos the person answered for, leave `red` and `pending`; then
 * `ciLook`, `{ "<repo>": { state, red, pending } }` as `delivery.mjs checks` prints it, moves the repos it names and
 * no other. A list written by hand over the one stored lost another repo's red, so `set` may not drop one.
 */
function applyCi(before, s, ev, now) {
  const kept = [...new Set(['red', 'pending'].flatMap((k) => ciList(s, k)))];
  const lost = ['red', 'pending'].flatMap((k) => ciList(before, k)).filter((n) => !kept.includes(n));
  if (lost.length) throw new StateError(`delivery.localCi: ${[...new Set(lost)].join(', ')} was red or pending and "set" may not drop it: "ciLook" joins a look at the checks, "ciAnswered" takes out the repos the person answered for`);
  if (ev.ciAnswered === undefined && ev.ciLook === undefined) return;
  const known = (n) => isObj(s.repos) && Object.prototype.hasOwnProperty.call(s.repos, n);
  const answered = ev.ciAnswered ?? [];
  // An old state may hold a name that is no repo of the run: an answer takes it out all the same.
  if (!Array.isArray(answered) || !answered.every((n) => known(n) || kept.includes(n))) throw new StateError('"ciAnswered" is a list of the run\'s repos');
  const look = ev.ciLook ?? {};
  if (!isObj(look) || !Object.entries(look).every(([n, r]) => known(n) && isObj(r))) throw new StateError('"ciLook" is { "<repo>": { "state", "red", "pending" } }, the "look" that delivery.mjs checks prints');
  const lists = Object.fromEntries(['red', 'pending'].map((k) => [k, ciList(s, k).filter((n) => known(n) && !answered.includes(n))]));
  if (!isObj(s.delivery)) s.delivery = {};
  const l = isObj(s.delivery.localCi) ? s.delivery.localCi : {};
  const checks = { ...(isObj(l.checks) ? l.checks : {}) };
  let unavailable = Array.isArray(l.unavailable) ? l.unavailable : [];
  const move = (list, n, on) => (on ? [...list.filter((x) => x !== n), n] : list.filter((x) => x !== n));
  for (const [n, r] of Object.entries(look)) {
    if (r.state !== undefined) {
      if (!CHECK_STATES.includes(r.state)) throw new StateError(`"ciLook.${n}.state": "${r.state}" is not one of ${CHECK_STATES.join(', ')}`);
      checks[n] = r.state;
      unavailable = move(unavailable, n, r.state === 'unavailable');
    }
    for (const k of ['red', 'pending']) {
      if (r[k] === undefined) continue;
      if (typeof r[k] !== 'boolean') throw new StateError(`"ciLook.${n}.${k}" is true or false`);
      // A replica's red is not in the pull request's own checks, so a look at those does not end it: the answer does,
      // or the next delivery, which sets `replica` anew.
      if (k === 'red' && !r.red && l.replica === 'red' && lists.red.includes(n)) continue;
      lists[k] = move(lists[k], n, r[k]);
    }
  }
  s.delivery.localCi = { replica: 'none', ...l, at: ev.ciLook === undefined ? l.at ?? now : now, checks, unavailable, ...lists };
}

/** The repos the last look at the checks left `red` or `pending`, once delivered: also during the close's steps, and never while a FIX works. A red one waits for step 5 while the replica runs, and opens nothing once merged (phase "close"). */
function ciOf(state, what) {
  const l = state.delivery?.localCi;
  if (!isObj(l) || state.closedAt || openReopening(state) || !['delivered', 'closing', 'waiting'].includes(state.status)) return [];
  if (what === 'red' && ['local-ci', 'close'].includes(state.closing?.phase)) return [];
  return ciList(state, what);
}

/** What the count of a part's `monitorWait` asks of this turn, read by a route that reads nothing else (8, D-109). */
function monitorWaitOf(state, part, at) {
  const w = part.monitorWait;
  const asked = silenceAsked(state) === part.id;
  const due = monitorWaitOver(w, at);
  const other = due && Boolean(w.askedAt) && otherWait(state);
  const over = due && !asked && !other;
  const minutes = MONITOR_WAIT_MS / 60000;
  return {
    part: part.id, n: w.n, since: w.since, askedAt: w.askedAt, silent: !over, escalate: over && Boolean(w.askedAt),
    next: asked
      ? ASKED_ALREADY
      : other
        ? ASKED_ANOTHER(standing(state))
      : w.askedAt && !w.n
        ? 'the message to go on in the foreground went out ("askedAt"): nothing to do until the next turn end.'
      : !over
        ? `work of the session's own runs: answer and escalate nothing. The silence ends at ${w.askedAt ? '' : `the turn end ${MONITOR_WAIT_MAX} in a row, or at `}the first ${minutes} minutes after "since".`
      : w.askedAt
        ? `${minutes} minutes of that line since "since", and the message to go on in the foreground went out already ("askedAt"): ${escalateSilence(state, part, `has said for ${minutes} minutes that its own work still runs,`)}`
        : `the silence is over: ${sendNow(part, `baton · part ${part.id}: go on, in the foreground: wait for that work inside your turn, with a command that blocks until it ends, never with the turn ended (rule 9 of implementer.md), and end with your baton-result block.`, `${w.n} turn ends with its own work running; told to go on in the foreground`)}`,
  };
}

/** Whether a turn end with no result sends nothing: the person was asked already, or, past the limit, is asked something else, or its part, opened ahead, has its start message still to come. */
const noBlockQuiet = (state, part, at) => silenceAsked(state) === part.id || ((openedAhead(part) || otherWait(state)) && noBlockOver(part.noBlock, at));

/** What about half of 159 real turn ends with no block were (D-109). */
const REVIEWER_OUT = 'If a reviewer or a Critic of yours has not given its verdict yet, that block is the one with `status: reviewing`.';

/** What a turn end with no result asks of this turn: the message once more, the escalation, or nothing (D-109). */
function noBlockOf(state, part, at) {
  const w = part.noBlock;
  const quiet = noBlockQuiet(state, part, at);
  const over = noBlockOver(w, at) && !quiet;
  const recent = !quiet && !over && w.skipped === w.n;
  // One told to go on in the foreground is not offered the line again; one opened ahead has no work of its own yet.
  const line = isObj(part.subagent) ? 'Nothing of yours goes on once your turn ends: wait inside it for what still runs.'
    : openedAhead(part) ? `Your part has not started: that block is \`status: waiting-start\` (rule 4 of implementer.md).`
    : part.monitorWait?.askedAt ? `${REVIEWER_OUT} Other work of yours that still runs is waited for inside the turn.` : `${REVIEWER_OUT} If other work of yours still runs (a Monitor, a background command), let the turn end with this line instead, first and alone in its paragraph, each time: ${waitingLine(part.id)}`;
  return {
    part: part.id, n: w.n, asked: w.asked, askedAt: w.askedAt, silent: quiet, escalate: over, ...(recent ? { recent } : {}),
    next: silenceAsked(state) === part.id
      ? ASKED_ALREADY
      : quiet && !openedAhead(part)
        ? ASKED_ANOTHER(standing(state))
      : quiet
        ? `${w.asked} message(s) sent to a session opened ahead, whose part has not started: send nothing and escalate nothing, since nothing waits on it. The quiet row of "Turn ends that need no reads" in /baton:event; its start message opens its next turn, and the count starts again there.`
      : over
        ? `${w.n} turn ends in a row with no result, and it was asked for one, the first time at ${w.askedAt}: ${escalateSilence(state, part, `has ended ${w.n} turns in a row`)}`
        : `${recent ? `the last message went out under a minute ago, so this may be the end of a turn that had not read it. ${isObj(part.subagent) ? `Call cli-review.mjs subagent ${part.subagent.id ?? '<its id>'} --model <its row's id>. At exit 3 it is at work again: send nothing,` : 'Call get_session for that session. With "isRunning": true, send nothing:'} the quiet row of "Turn ends that need no reads" in /baton:event, and no more. Idle, it stopped after that message: ` : ''}${sendNow(part, `baton · part ${part.id}: end your turn with the baton-result block and save it as \`<the result file's name>\`. ${line}`, `turn end ${w.n} in a row with no result; asked for the block`)}`,
  };
}

/** `locks` in short, `{ "<name>": ["<holder>[:<item>][ lent at <pause>]"] }`, or null when no one holds any. */
function heldLocks(state) {
  if (!isObj(state.locks)) return null;
  const out = {};
  for (const [name, held] of Object.entries(state.locks)) {
    if (!Array.isArray(held) || held.length === 0) continue;
    out[name] = held.filter(isObj).map((h) => `${h.holder}${h.item ? `:${h.item}` : ''}${isObj(h.lent) ? ` lent at ${h.lent.pause}` : ''}`);
  }
  return Object.keys(out).length ? out : null;
}

// ---------------------------------------------------------------- what the script reminds (0.6.1, D-103)
//
// A coordinator may have lost the skills' text (a compaction cuts it), and what this script prints or
// refuses always reaches it. So each reminder names the field, its shape and the section that asks for it.

// The one rule of loading /baton:event, in the words the skills say it.
const EVENT_SKILL = 'Before the first event\'s reads, load /baton:event with the Skill tool. It counts as loaded only when its text came from that tool and does not end in the notice that it was truncated; a Read of a piece of it does not count. When it is cut, Read PLUGIN/skills/event/SKILL.md whole before deciding. Its table names the files beside it that each event needs: Read those that are not whole in this conversation.';
// An update changes the skill's text, and the copy this chat loaded before it still looks whole (D-107).
const EVENT_SKILL_UPDATED = 'baton was updated: a copy of /baton:event, or of a file beside it, that this chat read before the update is the old version\'s and does not count as loaded, whole or not. Load it again now. ';
// The ways a `session` event starts its part (D-81): `subagent` has no session, and `refused` started nothing.
const SESSION_STARTS = ['start_session', 'card', 'message', 'create_session'];

/** Whether an event starts the wait for a session's turn end, which /baton:event reads: `launch`, `next`, `reopen`, or a `session` that starts its part. */
function remindsEventSkill(before, after, ev) {
  if (['launch', 'next', 'reopen'].includes(ev.event)) return true;
  if (ev.event !== 'session') return false;
  if (isObj(ev.trace) && SESSION_STARTS.includes(ev.trace.start)) return true;
  const startedAt = (s) => (s?.parts || []).find((p) => p.id === ev.part)?.startedAt ?? null;
  return startedAt(before) === null && startedAt(after) !== null;
}

/** The `set` of an event that writes `waiting`, whole, its `kind` or its card: the wait's own writes (`waiting.step`, `waiting.push`) are not. */
const writesWaiting = (ev) => isObj(ev) && isObj(ev.set) && ['waiting', 'waiting.kind', 'waiting.taskId'].some((k) => k in ev.set);

/**
 * The last event that writes a wait for a start, or -1. Any path of it counts, its `waiting.push` too: a silent
 * wait of 0.6.0 is told `pushDue`, and must not end as pushed with the run still going. Not in a run left
 * `paused`, whose wait is held until it resumes: there only a wait written anew counts.
 */
function lastStartWait(state, events) {
  if (!isObj(state.waiting) || state.waiting.kind !== 'start') return -1;
  return events.findLastIndex((ev) => writesWaiting(ev) || (state.status !== 'paused' && isObj(ev) && isObj(ev.set) && Object.keys(ev.set).some((k) => k.startsWith('waiting.'))));
}

/** Whether an event sends the start of that part: its `session` event, a `next` whose message is counted, or the subagent's. */
function startsPartOf(ev, partId) {
  if (!isObj(ev) || ev.part !== partId) return false;
  const start = isObj(ev.trace) ? (ev.trace.start ?? null) : null;
  if (start === 'refused') return false;
  if (start === 'subagent' || (isObj(ev.subagent) && ev.subagent.id === undefined)) return true;
  if (ev.event === 'session') return isObj(ev.session) && Boolean(ev.session.id);
  return ev.event === 'next' && start === 'message' && Number.isInteger(ev.sent) && ev.sent > 0;
}

// What an archive_session, a clear_session or a set_session_* call carries in `session`, from the first one (D-104).
const LABEL = '"session": the "label" that session\'s get_session gave in this turn';

// The live session emptied before it takes a part (L10, D-100), said only with its row delegated by name.
const clearFirst = (what, prompt) => ` The row "live-session-clear" is delegated: with the session taking the ${what}, clear_session on it, alone in its message, with the same "session", before the start message, which is then ${prompt}. A decisions.md row either way; refused, or in a chat without that tool, the ${what} goes without emptying`;
const CLEAR_FOR_PART = `${clearFirst('part', `the part's complete start (the prompt a start_session of the part would carry: implementer.md, the brief, the parts done and their results, settled.md, and, when that session's folder is not the part's, the folder's sentences of "The cwd" in ${PLUGIN}/skills/event/start.md)`)}, by a message that names its brief.`;
const CLEAR_FOR_CLOSING = `${clearFirst('work', 'the whole prompt the refused session would have had')}.`;

/**
 * The start of a session for the close's work (D-104): a `-final`, `-ci`, `-steps` or `-close` session becomes the
 * session of the last part, already done, with `closing.phase` set. A part's own start never has both. Null for a part's.
 */
function closingStart(state, partId) {
  return phaseOn(state) && state.parts.find((p) => p.id === partId)?.status === 'done' ? { part: partId, phase: state.closing.phase } : null;
}

/** Whether these events come from a turn of the person: their word in it, or the origin its trace gives. */
const personTurn = (events) => events.some((ev) => isObj(ev) && (ev.person !== undefined || ev.trace?.origin === 'person'));

/** Whether these events take the subagent of a part out: `"subagent": null`. */
const takesOut = (events, partId) => events.some((ev) => isObj(ev) && ev.part === partId && ev.subagent === null);

/**
 * Whether the app refused the subagent's own call: it is taken out in the events that write the wait for a start, the card
 * or the question of step 4. Taken out alone, it is «Stop it and start again», and its work goes down the whole chain.
 */
const callRefused = (state, partId, events) => takesOut(events, partId) && lastStartWait(state, events) !== -1;

// The chain of a part with no session (D-81; its order, D-114), with the numbers of its section: (1) is the start itself.
// `below` is this chat's effort when it is under the part's: then (1) is not tried, since the app would refuse it. With
// `closing` (closingStart) no part starts: the session is the done part's, and the run stays closing. With
// `subagent-implementer` in the yes nothing waits for a click: (3) ends the chain, and (4) is of a run without it, or of a
// subagent whose own call the app refused (`callRefused`).
function startChainSteps(state, partId, events, below = null) {
  const part = partId ?? '<part>';
  const closing = closingStart(state, partId);
  const what = closing ? 'work' : 'part';
  const { row, start } = effortsOf(state.parts.find((p) => p.id === partId));
  const session = closing
    ? `the message the refused session would have started with, saying that its result file goes under part ${part}'s id, and a "session" event for part ${part} with that session's id and name, "actual": { "model", "effort" } from that get_session, "coordinator": this chat's { "sessionId", "model", "effort" } from get_session, "sent": 1, "trace": { "start": "message" }, "set" { "status": "closing", "waiting": null }, never "running", and "push" { "closing.sessions": "<that session's id>" } (a question of another part keeps its "status" and its "waiting")`
    : 'the message that starts the part, and a "session" event for the part with that session\'s id and name, "actual": { "model", "effort" } from that get_session, "coordinator": this chat\'s { "sessionId", "model", "effort" } from get_session, "sent": 1, "trace": { "start": "message" } and, when the run was waiting for this start, "set" { "status": "running", "waiting": null }';
  const givenUp = callRefused(state, partId, events);
  const inChat = rowDelegated(state, SUBAGENT_IMPLEMENTER) && !givenUp;
  return [
    (state.status === 'paused' ? 'The run is still "paused": the "set" of the step that is taken also carries "paused": null, with the rest of step 3 of "Resuming a paused run" in PLUGIN/skills/event/resume.md. '.replace('PLUGIN', PLUGIN) : '')
      + (closing ? `The session has not started: it is the one for the work of "closing.phase": "${closing.phase}" ("A session for the close's work" in ${PLUGIN}/skills/event/start.md). Part ${part} stays "done", the session that takes the work becomes its session, and "closing.phase" stays as it is.` : `Part ${part} has not started.`)
      + (below ? ` (1) is not tried: this chat is at ${below}, below the ${start} the ${what} starts at, and the app starts no session above its chat.` : '')
      + ` What is left of "When the app will not start it" in ${PLUGIN}/skills/event/start.md, in this order and in this turn. This chain goes before the archives (a session that takes the ${what} is no longer due) and before a push asked in this same output (each step below carries its own):`,
    `(2) a live session of the run at the row takes the ${what}: the first of "sessions" whose get_session qualifies (not archived, not running, not needs_input, started by this chat). First, in a message of its own, set it to ${closing ? `part ${part}'s` : "the part's"} approved implementer row${start !== row ? ` (its effort ${start}, as the person let it go)` : ''} where it differs: set_session_effort, and set_session_model only when its model does (another version of the alias the row names is no difference), each with ${LABEL}, and neither above this chat (the effort up to its own, the model its own id or a cheaper family): for any other the app waits for a click with this turn open. Then get_session again: one that is not at the row in model and effort does not take the ${what} here.`
      + (rowDelegated(state, LIVE_SESSION_CLEAR) ? (closing ? CLEAR_FOR_CLOSING : CLEAR_FOR_PART) : '')
      + ` Then ${session}; with it, set_session_title to "baton · <plan title> · ${closing ? '<final, ci, steps or close>' : part}" when the session's label says "(title set by an agent)";`,
    ...(inChat ? [
      `(3) no session at the row: the ${what} is done in a subagent of this chat, in the background, as the yes that names "subagent-implementer" covers ("The call" in ${PLUGIN}/skills/event/subagent.md). STATE "update" with "part": "${part}", "subagent": {}, "trace": { "start": "subagent" } and, when the run was waiting for this start, "set" { "status": "${closing ? 'closing' : 'running'}", "waiting": null }; then the Agent call, with "run_in_background": true where the tool takes it; then "subagent": { "id": "<the id it gave>" }; and a push notification that says the ${what} is done in this chat and that nothing is asked of the person. No card, no question, and no start below the row.`,
    ] : [
      `(4) no session at the row, and ${givenUp ? 'the app refused the subagent\'s call too' : 'no yes for a subagent ("subagent-implementer")'}, each only when the one before it does not go: `
        + (below ? `(a) start_session at this chat's effort, ${below}, written as any start, whose raise is offered later; ` : '')
        + `${below ? '(b)' : '(a)'} the live session, though below the row, set as near to it as (2) lets, and started the same way; `
        + `${below ? '(c)' : '(b)'} the card, unless the app refused the card itself: start_session with "initiation": "own_initiative"; a refused start_session says nothing of the card. Taken: "set" { "status": "waiting", "waiting": { "kind": "start", "part": "${part}", "taskId": "<the card's task_id>", "push": "$now" } }, with a push notification that the ${closing ? 'session' : 'part'} starts with one click on its card; `
        + `${below ? '(d)' : '(c)'} with the card refused too, wait for the person: "set" { "status": "waiting", "waiting": { "kind": "start", "part": "${part}", "taskId": null, "push": "$now" } }, with a push notification${givenUp ? ', the question without its button «Run it in this chat as a subagent»' : ''}. When this turn already tried the card and each session, only this wait is left, and nothing once it is written.`,
    ]),
  ];
}

/**
 * The live sessions that may take a part (step 2 of the chain): the session of each part done, the
 * last done first, that the state does not know as archived or replaced, and never a `-final` or
 * `-close` one (0.6.0's words). A `-ci` or `-steps` one may take a part, a close step's FIX above all (D-104). Its
 * get_session decides.
 */
function liveCandidates(state) {
  const parts = (state.parts || []).filter(isObj);
  const gone = new Set(parts.flatMap((p) => [...(Array.isArray(p.replacedSessions) ? p.replacedSessions : []), ...(p.session?.archived === true ? [sessionIdOf(p)] : [])]));
  // By its name: 0.6.0 kept only a `-steps` session's id in `closing.sessions`.
  const { run12 } = runId(String(state.run));
  const neverAPart = (p) => [`baton-${run12}-final`, `baton-${run12}-close`].includes(p.session.name);
  const seen = new Set();
  return parts
    .map((p, n) => ({ p, n }))
    .filter(({ p }) => p.status === 'done' && sessionIdOf(p) !== null && !gone.has(sessionIdOf(p)) && !neverAPart(p))
    .sort((a, b) => (Date.parse(b.p.doneAt) || 0) - (Date.parse(a.p.doneAt) || 0) || b.n - a.n)
    .filter(({ p }) => !seen.has(sessionIdOf(p)) && seen.add(sessionIdOf(p)))
    .map(({ p }) => ({ part: p.id, id: sessionIdOf(p), name: p.session.name ?? null }));
}

/**
 * The start that this chat cannot ask for at the part's effort (1f, D-114): the current part at work, or the phase's, has no
 * session yet, and this chat's effort, as the state has it after these events, is below what it starts at. Null otherwise.
 */
function startBelowChat(state, events) {
  const part = GOES_ON.includes(state.status) ? state.parts.find((p) => p.id === state.current) : null;
  if (!part || sessionIdOf(part) !== null || isObj(part.subagent)) return null;
  // One that ran with no session of its own in 0.7 (a subagent, in the foreground) has its start and no `session`. One
  // whose subagent these events take out has neither, and starts again.
  const ran = !isObj(part.session) && !takesOut(events, part.id);
  if (phaseOn(state) ? ran : part.status !== 'working' || (part.startedAt && ran)) return null;
  const chat = state.coordinator?.effort;
  return effortRank(chat) !== -1 && effortRank(chat) < effortRank(effortsOf(part).start) ? { part: part.id, below: chat } : null;
}

/**
 * `startChain` (1a, D-103): what is left of the chain after a write that says the app refused a part's
 * start (`trace.start: "refused"`), that waits for a start with no card (`waiting.kind: "start"`
 * without `taskId`), or that leaves a part to start with this chat below it, whose first step is not tried
 * (D-114). Null when a later event of the list starts the part, when the list took a card, or
 * when it escalated something else (a message the app refused, held as `quota` or `blocked`). With
 * `subagent-implementer` in the yes a card is no end of it. It also comes out after a wait well written, whose
 * first two steps the state cannot show.
 */
function startChainOf(state, events) {
  if (state.version !== 2) return null;
  const waiting = isObj(state.waiting) ? state.waiting : null;
  const carded = Boolean(waiting?.taskId) && (!rowDelegated(state, SUBAGENT_IMPLEMENTER) || callRefused(state, waiting.part ?? state.current, events));
  if (events.some(writesWaiting) && waiting && (waiting.kind !== 'start' || carded)) return null;
  const stopped = [];
  events.forEach((ev, n) => {
    if (!isObj(ev) || !isObj(ev.trace) || ev.trace.start !== 'refused') return;
    const part = ev.part ?? state.current;
    // A session opened ahead that was refused holds nothing: its part starts at its turn (D-92), the one that waits for the week at its reset (D-115).
    const its = (state.parts || []).find((p) => p.id === part);
    if (its?.status !== 'pending' && !waitsForWeek(state, its)) stopped.push({ part, n });
  });
  const wrote = lastStartWait(state, events);
  if (wrote !== -1 && !carded) stopped.push({ part: waiting.part ?? state.current, n: wrote });
  const left = stopped.find(({ part, n }) => !events.slice(n + 1).some((ev) => startsPartOf(ev, part)));
  const untried = left ? null : startBelowChat(state, events);
  if (!left && !untried) return null;
  return { steps: startChainSteps(state, (left ?? untried).part, events, untried?.below), sessions: liveCandidates(state) };
}

// `pushDue` (15a, D-103) looks at `waiting` (`paused.waiting` too in a run paused) and not at the status, since two escalations leave the run
// `delivered` or as it was. A question that leaves no `waiting` is not seen here.
const PUSH_DUE = 'when it asks the person, send the push notification and write "set": { "waiting.push": "$now" }, or "no tool" as its value in a chat that has none ("Escalating" in /baton:event; the next escalation carries it in the same "set"); when a delegation decides this stop in this turn (the machine check), send none and write "set": { "waiting.push": "delegated" }';
// `push` is also the event's field that appends to a list, so `"push": { "waiting.push": … }` would store one.
const PUSH_IS_STRING = '"waiting.push" is a string, written with "set": { "waiting.push": "$now" } once the push notification is sent (or "no tool", or "delegated"; "paused.waiting.push" in a run paused), never with the event\'s "push", which appends to a list ("Escalating" in /baton:event)';
const ARCHIVE_DUE = `Due for archiving, and not archived in this state: archive_session for each, with ${LABEL}, in the writes of the next event that is not a quiet wake, and at the close before its line, unless the person's words keep it; then "parts": { "<part>": { "session.archived": true } } in the next STATE ("Archiving sessions" in ${PLUGIN}/skills/event/archive.md). One archived in this same message still shows here.`;

/**
 * `archiveDue` (5, D-103): the sessions "Archiving sessions" in archive.md says are due and the state does not know as
 * archived. By session, not by part: a session several parts held is due with the last of them. It trusts
 * what the coordinator wrote down, and never looks at the app.
 *
 * Before the close (1e, D-114), a session is due at its last part's `done` when every part left has its session, or is
 * done in a subagent. Not yet: while one of them has none, the session of the last part finished, which may have to take
 * it; the one of the last of the plan's parts that has a session, which does the final review and the close, though FIX
 * parts or an addendum's (`added`) come after it; the one of the current part with nothing left, while a phase is on, or
 * before a pause that publishes, since it does that work; and every one of a `per-plan` run. At
 * the close (`closedAt`) all of them are. Never: a session at work, one opened ahead whose part has not
 * started, one refused three times (`archiveTries`) or in use (`archiveInUse`), whose own rules say when they
 * are tried, and none with `archiveSessions` false or in a run of 0.2, which has one session outside its parts.
 */
function archiveDueOf(state) {
  if (state.version !== 2 || state.archiveSessions !== true || !Array.isArray(state.parts)) return [];
  const closed = typeof state.closedAt === 'string';
  if (!closed && state.sessions === 'per-plan') return [];
  const parts = state.parts.filter(isObj);
  const planLast = parts.findLastIndex((p) => !p.added && sessionIdOf(p) !== null);
  const left = parts.filter((p) => p.status !== 'done');
  const taker = left.some((p) => sessionIdOf(p) === null && !isObj(p.subagent)) ? liveCandidates(state)[0]?.id : null;
  const publishes = (p) => p?.status === 'pending' && Array.isArray(p.pauseDeliver) && p.pauseDeliver.length > 0;
  const currentWorks = !left.length || phaseOn(state) || publishes(left[0]);
  const bySession = new Map();
  parts.forEach((p, n) => {
    if (sessionIdOf(p) !== null) bySession.set(sessionIdOf(p), [...(bySession.get(sessionIdOf(p)) || []), n]);
  });
  const due = [];
  for (const [id, held] of [...bySession].sort((a, b) => a[1].at(-1) - b[1].at(-1))) {
    const last = held.at(-1);
    if (held.some((n) => parts[n].session.archived === true || parts[n].session.archiveInUse === true || (parts[n].session.archiveTries ?? 0) >= 3)) continue;
    // Its last part done, and none of its parts at work or waiting for its start.
    if (held.some((n) => parts[n].status !== 'done')) continue;
    if (!closed) {
      if (held.includes(planLast) || id === taker) continue;
      if (currentWorks && held.some((n) => parts[n].id === state.current)) continue;
    }
    due.push({ part: parts[last].id, id, name: parts[last].session.name ?? null });
  }
  return due;
}

const OPEN_DUE = `Pending parts with no session that this chat may open, in the plan's order, each with the "effort" its start asks for. First what the person asked for in this turn, and its writes. Then, node "${PLUGIN}/scripts/memory.mjs" once, and as many as its "fits" says (null: all of them), one at a time: the start and its "session" event with "ahead": true ("The sessions opened ahead" in ${PLUGIN}/skills/event/start.md). A "fits" of 0, or a start the app refuses (written with "trace": { "start": "refused" }), ends the openings of this turn, and nothing is asked: the parts left are named again in the person's next turn, and each starts at its own all the same.`;
const OPEN_DUE_UNREAD = 'Parts are pending with no session, and this turn has not read this chat\'s effort, above which the app starts none: get_session for "self", and "coordinator": { "sessionId", "model", "effort" } in an "update" of this turn, which prints here the parts to open. A turn that has just been refused a start opens none.';

/**
 * `openDue` (1d, D-114): in a turn of the person, the pending parts with no session that this chat may open ahead, never
 * more than `openAhead` leaves. The app starts sessions only in the person's turns, so each of theirs puts back what the
 * last automated ones used up, or what the memory left out. None above this chat's effort, or on a dearer family, as read
 * in this turn: the app closes a chat for memory and brings it back in `medium`, and a part opened there would work below
 * its row. That part goes down the chain at its turn, and `chatBelow` asks for this chat's effort once. A run that waits for
 * the week opens them too, the part that waits first (D-115): the wake's turn, an automated one, can open none.
 */
function openDueOf(state, events) {
  const held = state.version === 2 ? state.parts.find((p) => waitsForWeek(state, p)) : null;
  if (state.version !== 2 || !personTurn(events) || !(held || ['running', 'reopened'].includes(state.status)) || phaseOn(state)) return null;
  if (state.sessions === 'per-plan' || !isCount(state.openAhead) || events.some((ev) => ev?.trace?.start === 'refused')) return null;
  // First the part at work: until it has started, the turn is its own.
  const current = state.parts.find((p) => p.id === state.current);
  if (!held && (current?.status !== 'working' || (sessionIdOf(current) === null && !isObj(current.subagent)))) return null;
  const without = state.parts.filter((p) => (p.status === 'pending' || (p === held && !p.startedAt && !isObj(p.subagent))) && sessionIdOf(p) === null);
  const room = state.openAhead - state.parts.filter(openedAhead).length;
  if (!without.length || room <= 0) return null;
  const chat = events.findLast((ev) => isObj(ev?.coordinator) && isText(ev.coordinator.effort))?.coordinator;
  // Asked once, at the turn's first event: a later one of a turn that read it, or that a refusal ended, says nothing.
  if (!chat) return events.some((ev) => ev?.person !== undefined || (held && isObj(ev?.set?.paused))) ? { parts: [], why: OPEN_DUE_UNREAD } : null;
  const over = (rank, wants, has) => rank(has) !== -1 && rank(wants) > rank(has);
  const parts = without
    .filter((p) => !over(effortRank, effortsOf(p).start, chat.effort) && !over(familyRank, p.implementer?.model, chat.model))
    .slice(0, room).map((p) => ({ part: p.id, effort: effortsOf(p).start }));
  return parts.length ? { parts, why: OPEN_DUE } : null;
}

/**
 * `wakeDue` (D-115): the run waits for a reset of the limit still ahead, its row is delegated, and no wake is scheduled for
 * it. The pause is written before its wake, so a turn cut in between leaves it so. Null once a word of theirs cancelled
 * one in this pause; one cancelled by the pause itself, or one of another reset that no «para» cancelled, does not count. Null too with the row
 * declined, which the profile's `allow` still holds, unless a later word gave it back.
 */
function wakeDueOf(state, now) {
  const p = state.paused;
  if (state.version !== 2 || state.status !== 'paused' || !isObj(p) || p.reason !== 'usage-limit' || !(Date.parse(p.resumeAt) > now) || !rowDelegated(state, USAGE_LIMIT_WAKE)) return null;
  const of = (k) => Array.isArray(state.authority[k]) && state.authority[k].some((d) => isObj(d) && d.row === USAGE_LIMIT_WAKE);
  if (of('declined') && !of('delegated')) return null;
  const w = state.scheduledWake;
  if (isObj(w) && (w.status === 'scheduled' || (w.status === 'cancelled' && (w.why === 'pause' || Date.parse(w.resumeAt) === Date.parse(p.resumeAt)) && Date.parse(w.endedAt) > Date.parse(p.at)))) return null;
  return `The run waits for the reset at ${p.resumeAt} and no wake is scheduled for it: CronCreate, then "scheduledWake" in a STATE, then the push and the line ("With the row delegated" in ${PLUGIN}/skills/event/limit.md). A chat with no CronCreate, or whose call was refused, leaves it: the run waits for the person's word.`;
}

const VERSION_RE = /^\d+\.\d+\.\d+$/;

/**
 * The newest version of this plugin beside the one that runs, or null (19, D-114): the app keeps each in
 * `<plugin>/<version>/`, and an update leaves the new folder there while a run goes on with the old. Only its name and
 * whether it holds this script are read. A checkout is in no such folder.
 */
export function newerVersion(plugin = PLUGIN) {
  const here = path.basename(plugin);
  if (!VERSION_RE.test(here)) return null;
  const beside = path.dirname(plugin);
  let names;
  try { names = fs.readdirSync(beside); } catch { return null; }
  const version = names
    .filter((n) => VERSION_RE.test(n) && n !== here && atLeast(n, here) && fs.existsSync(path.join(beside, n, 'scripts', 'state.mjs')))
    .reduce((top, n) => (top === null || atLeast(n, top) ? n : top), null);
  return version && { version, path: `${beside}/${version}`.replaceAll('\\', '/') };
}

/** `newer` (19, D-114), said once for each version (`newerSeen`). A run of 0.2 is never written in another version. */
function newerDueOf(state) {
  const newer = state.version === 2 ? newerVersion() : null;
  if (!newer || state.newerSeen === newer.version) return null;
  return { ...newer, next: `baton ${newer.version} is installed beside the version this chat runs. Load /baton:event again now with the Skill tool, and read its files and run its scripts from the folder that load names. When that is still the old one, the app has not restarted since the update: the line says, this once, «restart the app to use ${newer.version}», in the person's language, and the run goes on as it is ("An update of baton" in /baton:event).` };
}

const START_BELOW = `Started below its row and below this chat: the ceiling of a start is this chat's effort, read with get_session in the turn that starts it. Raise it now to its "raiseTo", in any turn, since at or below this chat's effort the app asks no one: set_session_effort with ${LABEL} ("Started" in "The next part's session" of ${PLUGIN}/skills/event/start.md). A row still above that stays there: its raise is made only when the person asks for it. Ask the next start for the lower of its row's effort and this chat's.`;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const FAMILIES = ['haiku', 'sonnet', 'opus', 'fable'];
const effortRank = (effort) => EFFORTS.indexOf(effort);
const familyRank = (model) => FAMILIES.findIndex((f) => typeof model === 'string' && model.toLowerCase().includes(f));

/**
 * The efforts of a part's implementer (D-113): `row`, the one the person approved, and `start`, the one its session is
 * started at and compared with: `accepted`, when they let the part go below its row, else the row. Every start, and every
 * reminder of one, compares this chat with `start`; only the raise they are offered compares with `row`.
 */
export function effortsOf(part) {
  const { effort: row, accepted } = part?.implementer ?? {};
  return { row, start: effortRank(accepted) !== -1 && effortRank(accepted) < effortRank(row) ? accepted : row };
}

/**
 * The launch goes with this chat below some rows (D-113): denied the raise, or gone to sleep, the person let those parts
 * start at the chat's effort. Kept in `accepted`, so that no later turn raises them, nor stops, on its own.
 */
function acceptEfforts(s, parts) {
  const chat = s.coordinator?.effort;
  for (const p of parts) {
    if (!isObj(p.implementer)) continue;
    if (effortRank(chat) !== -1 && effortRank(p.implementer.effort) > effortRank(chat)) p.implementer.accepted = chat;
    else delete p.implementer.accepted;
  }
}

/**
 * `chatNeeds` (2, D-113): what this chat lacks to start every implementer of a table at its row, since the app starts no
 * session above its own effort, nor on a dearer family. `{ model, effort, parts }`: each value the highest row's, or null
 * when the chat reaches it, and the parts above the chat. Reviewers and Critics are subagents, with no such ceiling.
 * A model or an effort this list does not know compares with nothing.
 */
export function chatNeedsOf(state) {
  const { parts } = openTable(state) ?? {};
  if (!Array.isArray(parts) || !isObj(state.coordinator)) return null;
  const above = (key, rank) => {
    const chat = rank(state.coordinator[key]);
    const rows = chat === -1 ? [] : parts.filter((p) => isObj(p) && rank(p.implementer?.[key]) > chat);
    const top = rows.reduce((a, p) => (a === null || rank(p.implementer[key]) > rank(a) ? p.implementer[key] : a), null);
    return { rows, top };
  };
  const [model, effort] = [above('model', familyRank), above('effort', effortRank)];
  const ids = parts.filter((p) => model.rows.includes(p) || effort.rows.includes(p)).map((p) => p.id);
  return ids.length ? { model: model.top, effort: effort.top, parts: ids } : null;
}

/**
 * `startBelow` (2c, D-103): the effort the start asked for (`startEffort`) is below both what the part starts
 * at (`effortsOf`) and this chat's effort (`coordinator`, read in that turn). A row above the chat starts at the chat's,
 * and is no lapse. An effort this list does not know compares with nothing.
 */
function startBelowOf(state, ev) {
  if (ev.event !== 'session' || !isObj(ev.coordinator)) return [];
  const { row, start } = effortsOf(state.parts.find((p) => p.id === ev.part));
  const [asked, due, chat] = [ev.startEffort, start, ev.coordinator.effort].map(effortRank);
  if (asked === -1 || due === -1 || chat === -1 || asked >= Math.min(due, chat)) return [];
  return [{ part: ev.part, startEffort: ev.startEffort, row, coordinator: ev.coordinator.effort, raiseTo: EFFORTS[Math.min(due, chat)] }];
}

const CHAT_BELOW = `This chat's effort dropped since its last reading, and these rows ask for more: their parts would start below their row. Say it in the line and ask the person to put this chat back at its effort; call set_session_effort on "self" only when they ask for it ("Started" in "The next part's session" of ${PLUGIN}/skills/event/start.md).`;

const CHAT_BELOW_KEPT = `This chat's effort dropped since its last reading, and these rows ask for more: their parts start below their row. Nobody is in this turn to put it back: a decisions.md row says it, and the script prints it again in the person's next turn ("implementer" rows still below, "Started" in ${PLUGIN}/skills/event/start.md).`;

/**
 * `chatBelow` (2d, D-109): the coordinator's effort an event brings is lower than the one the state had, and below
 * the row of a part that has not started, or of the one this event starts. r0's chat went from xhigh to high in the
 * middle of the run, and two parts ran below their rows. One opened ahead has its effort already. An unknown one compares with nothing.
 */
function chatBelowOf(before, state, ev) {
  if (!isObj(ev.coordinator) || !isObj(before?.coordinator)) return [];
  const [was, now] = [before.coordinator.effort, ev.coordinator.effort].map((e) => EFFORTS.indexOf(e));
  if (now === -1 || was <= now) return [];
  const starts = (ev.event === 'session' && SESSION_STARTS.includes(ev.trace?.start)) || (ev.event === 'next' && ev.sent > 0) ? ev.part : null;
  const rows = rowsAbove(state, now, [starts]);
  return rows.length ? [{ from: EFFORTS[was], to: EFFORTS[now], rows }] : [];
}

/**
 * `criticLimit` (9, D-110): for each part with a Critic row that these events touch, the review rounds its Critic has
 * opened and the limit in force with its sum, so that nobody works it out. `opened` is the count an event brings
 * (`criticReviewRounds`; an `update` with "part" brings it only to be compared) or the done part's, else null.
 */
function criticLimitsOf(state, events) {
  if (!isV05(state)) return [];
  const touched = new Set(events.flatMap((ev) => [ev.part, ...Object.keys(isObj(ev.parts) ? ev.parts : {})]));
  return state.parts.filter((p) => isObj(p) && touched.has(p.id) && isObj(p.critic) && criticLimitOf(state, p)).map((p) => {
    const { limit, how } = criticLimitOf(state, p);
    const said = events.findLast((ev) => ev.part === p.id && isCount(ev.criticReviewRounds))?.criticReviewRounds;
    const opened = said ?? (p.status === 'done' ? p.criticReviewRounds ?? 0 : null);
    return { part: p.id, opened, limit, how: `${opened === null ? '' : `${opened} of `}${limit}${how === String(limit) ? '' : `: ${how}`}` };
  });
}

/**
 * `auditLimit` (8, D-116): the same for the part's audit by batches, when these events say its rounds, or grant some
 * by a replan or one by one: the number that the message to its session carries.
 */
function auditLimitsOf(state, events) {
  const touched = new Set(events.flatMap((ev) => [
    ...(isCount(ev.auditRounds) && ev.auditRounds > 0 ? [ev.part] : []),
    ...Object.entries(isObj(ev.parts) ? ev.parts : {}).filter(([, f]) => isObj(f) && ('extraAuditRounds' in f || f.replanned === true)).map(([id]) => id),
  ]));
  return state.parts.filter((p) => isObj(p) && touched.has(p.id) && auditLimitOf(state, p)).map((p) => {
    const { limit, how } = auditLimitOf(state, p);
    const rounds = events.findLast((ev) => ev.part === p.id && isCount(ev.auditRounds))?.auditRounds ?? null;
    return { part: p.id, rounds, limit, how: `${rounds === null ? '' : `${rounds} of `}${limit}${how === String(limit) ? '' : `: ${how}`}` };
  });
}

/** The parts that start above an effort and have not started, or that `started` names while at work; one opened ahead has its effort already. */
function rowsAbove(state, effort, started) {
  return state.parts
    .filter((p) => (p.status === 'pending' && typeof p.session?.openedBy !== 'string') || (p.status === 'working' && started.includes(p.id) && typeof p.session?.openedBy !== 'string'))
    .filter((p) => effortRank(effortsOf(p).start) > effort)
    .map((p) => ({ part: p.id, row: effortsOf(p).start }));
}

/**
 * A drop seen in an automated turn is said to nobody there, so the state keeps it (`chatBelowDue`, D-109) and the person's
 * next turn prints it, with the rows that this chat's effort still leaves below; none left, and it is dropped unsaid.
 */
function keepChatBelow(state, events, dropped, stamp) {
  const kept = isObj(state.chatBelowDue) ? state.chatBelowDue : null;
  const seen = dropped.at(-1) ?? null;
  if (!personTurn(events)) {
    if (seen) state.chatBelowDue = { from: kept?.from ?? seen.from, at: kept?.at ?? stamp, parts: [...new Set([...(kept?.parts ?? []), ...seen.rows.map((r) => r.part)])] };
    return seen && { why: CHAT_BELOW_KEPT, ...seen };
  }
  delete state.chatBelowDue;
  if (seen || !kept) return seen && { why: CHAT_BELOW, ...seen };
  const now = EFFORTS.indexOf(state.coordinator?.effort);
  const rows = now === -1 ? [] : rowsAbove(state, now, kept.parts);
  return rows.length ? { why: CHAT_BELOW, from: kept.from, to: EFFORTS[now], since: kept.at, rows } : null;
}

const RAISE_DUE = `This part works below its approved row. Its raise is offered, never made by itself: the app waits for their click with this turn open, and until then nothing of the run is handled. Unless their words of this turn ask for it, and unless get_session, read in this turn, shows the session at its row, say once, in this turn's line and in their language: «<part> works at <runs>, its row is <row>; say «raise <part>» and I ask the app, which waits for your click», with the button «Raise <part>» when the turn has a wrap_up. In a turn whose words say they are leaving, that line is the offer all the same, and no call goes; when those words ask for the raise too, write "implementer.raiseAsked": "$now" for the part, and it is offered again in their next turn. This state holds the offer ("implementer.raiseOffered"), so it is not printed again for this session and this row; without their word the part goes on as it is ("The pending raise" in ${PLUGIN}/skills/event/answer.md).`;

/**
 * `raiseDue` (2b, D-109): in a turn of the person, the current part at work in a session below its row, once per session and row.
 * It compares with the row, though the part was let go below it (`accepted`): at the launch, its line is the offer.
 * It orders an offer and no call: a raise above this chat stops the run until they click, and the very message that
 * would bring it may be the one that says they are leaving. `applyFile` writes the offer with the state it prints it for.
 * `raiseAsked`, their word for it as they left, is not spent by an offer: a later turn of theirs brings it once more.
 */
function raiseDueOf(state, events, stamp) {
  if (state.version !== 2 || !personTurn(events) || !['running', 'reopened', 'waiting'].includes(state.status)) return null;
  const part = state.parts.find((p) => p.id === state.current);
  if (part?.status !== 'working' || sessionIdOf(part) === null || !part.startedAt) return null;
  if (part.implementer?.raised?.refused === true) return null;
  const asked = part.implementer?.raiseAsked;
  if (asked) {
    const turn = events.map((ev) => ev?.trace?.turn).find((x) => typeof x === 'string') ?? stamp;
    if (!(Date.parse(turn) > Date.parse(asked))) return null;
  } else if (part.implementer?.raiseOffered) return null;
  const { row } = effortsOf(part);
  const runs = part.implementer?.raised?.effort ?? part.implementer?.actual?.effort;
  if (EFFORTS.indexOf(runs) === -1 || EFFORTS.indexOf(runs) >= EFFORTS.indexOf(row)) return null;
  return { part: part.id, id: part.session.id, runs, row, why: RAISE_DUE };
}

/**
 * A row whose effort went up is another raise (D-109): what was offered, denied or let go, for the one before it does not
 * answer it. What these same events wrote is of the new row, and stays. A session raised, by the person's word, above what
 * they had let go takes the part with it: another session of the part starts there (D-113).
 */
function forgetOldRaise(before, state) {
  for (const part of state.parts ?? []) {
    const old = before?.parts?.find((p) => p.id === part.id)?.implementer;
    const mine = part.implementer;
    if (isText(mine?.accepted) && isObj(mine.raised) && mine.raised.refused !== true && effortRank(mine.raised.effort) > effortRank(effortsOf(part).start)) mine.accepted = mine.raised.effort;
    if (!isObj(old) || !isObj(mine) || EFFORTS.indexOf(old.effort) === -1 || EFFORTS.indexOf(mine.effort) <= EFFORTS.indexOf(old.effort)) continue;
    if (mine.raiseOffered === old.raiseOffered) delete mine.raiseOffered;
    if (mine.accepted === old.accepted) delete mine.accepted;
    if (mine.raised?.refused === true && mine.raised.at === old.raised?.at) delete mine.raised.refused;
  }
}

/**
 * A wait for a part's start is an escalation (1b, D-103): a list that writes it leaves the run "waiting",
 * by its own `status` or because the run was waiting already (a card proposed again). In any other status,
 * "paused" included (the scheduled wake's turn, whose first write leaves it so), nobody is told: a pause
 * keeps the wait it found in `paused.waiting`, and never writes `waiting`. The other kinds are left alone: three routes
 * write one with another status on purpose (a pause for the usage limit, a `pull` that failed on a
 * delivered run, the local CI's comment). Read on the events, not on the state alone, since a `waiting`
 * already answered may stay in it.
 */
function refuseSilentStartWait(state, events) {
  if (state.status === 'waiting' || lastStartWait(state, events) === -1) return;
  const chain = state.waiting.taskId ? null : { steps: startChainSteps(state, state.waiting.part ?? state.current, events), sessions: liveCandidates(state) };
  throw new StateError(
    `"waiting" of kind "start" leaves the run "${state.status}": write "status": "waiting"${state.status === 'paused' ? ' and "paused": null' : ''} in the same "set" ("Escalating" in /baton:event), or the run stops with nobody told (or "waiting": null, once it has started); nothing was written`,
    chain ? chainLines(chain) : [],
  );
}

/** The chain as the lines of a refusal: its steps, then its sessions. */
const chainLines = ({ steps, sessions }) => [...steps, `"sessions", the last done first: ${sessions.map((x) => `${x.name ?? x.part} (part ${x.part}, ${x.id})`).join('; ') || 'none'}`];

// The statuses in which a run goes on by itself, with nobody asked anything.
const GOES_ON = ['running', 'reopened', 'closing'];

/**
 * A start the app refused goes with what came after it (1e, D-109), from 0.7.0: in the same event or a later one of the
 * list, the event that starts the part (the live session, the card's session, …) or the run left "waiting" (the card,
 * the question, a message held). Written alone it leaves a part at work with no session and nobody told, as a silent
 * wait does. A run left "paused" or over holds it too. A session opened ahead that was refused holds no part (D-92).
 */
function refuseLoneRefusedStart(state, events) {
  if (state.version !== 2 || !atLeast(state.pluginVersion, '0.7.0') || !GOES_ON.includes(state.status)) return;
  events.forEach((ev, n) => {
    if (!isObj(ev) || !isObj(ev.trace) || ev.trace.start !== 'refused') return;
    const id = ev.part ?? state.current;
    if ((state.parts || []).find((p) => p.id === id)?.status === 'pending' || events.slice(n + 1).some((later) => startsPartOf(later, id))) return;
    throw new StateError(
      `"trace": { "start": "refused" } leaves part ${id ?? '<part>'} with no session, in a run "${state.status}": a refused start is written with the next step of "When the app will not start it" in ${PLUGIN}/skills/event/start.md, once that step has answered, in the same event or a later one of the same list: the "session" event that starts the part ("trace": { "start": "message" }, or the start that went in), or "set": { "status": "waiting", "waiting": { … } } (the card with its "taskId", or the question). Nothing was written; the decisions.md row of the refusal can go now`,
      chainLines({ steps: startChainSteps(state, id, events), sessions: liveCandidates(state) }),
    );
  });
}

// ---------------------------------------------------------------- run id

/** The run id: the plan's file name, kebab-cased, at most 40 characters (D-21, D-73). */
export function runId(planPath, { suffix = null, part = null } = {}) {
  const base = path.basename(planPath).replace(/\.[^.]+$/, '');
  const tail = suffix === null ? '' : `-${suffix}`;
  let id = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!id) throw new StateError(`no run id can be made from "${planPath}"`);
  id = id.slice(0, RUN_ID_MAX - tail.length).replace(/-+$/, '') + tail;
  const run12 = id.slice(0, 12).replace(/-+$/, '');
  const out = { run: id, run12 };
  if (part !== null) {
    // A correction's session is `-f<n>`, so FIX-10 and later still fit in 24 characters (D-80).
    const fix = FIX_ID_RE.exec(String(part).toUpperCase());
    const session = `baton-${run12}-${fix ? `f${fix[1]}` : String(part).toLowerCase()}`;
    if (session.length > SESSION_NAME_MAX || !/^[a-z0-9-]+$/.test(session)) {
      throw new StateError(`the session name "${session}" is not [a-z0-9-] within ${SESSION_NAME_MAX} characters`);
    }
    out.session = session;
  }
  return out;
}

// ---------------------------------------------------------------- files and the command line

function readEvent(arg) {
  if (arg === '-') return parseJson(fs.readFileSync(0, 'utf8'), 'the event (stdin)');
  if (/^\s*[[{]/.test(arg)) return parseJson(arg, 'the event');
  return parseJson(fs.readFileSync(arg, 'utf8'), `the event (${arg})`);
}

function writeAtomic(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

/**
 * Apply one event, or a list of events in order, to a state file: validated once, written once. With `write` false
 * (`preview`, a dry run's table), all the same but the writing.
 */
export function applyFile(stateFile, eventOrList, { now = new Date(), write = true } = {}) {
  const events = Array.isArray(eventOrList) ? eventOrList : [eventOrList];
  if (events.length === 0) throw new StateError('the list of events is empty');
  let state = null;
  let repaired = [];
  if (fs.existsSync(stateFile)) {
    const text = fs.readFileSync(stateFile, 'utf8');
    state = markOldSilence(parseJson(text, stateFile));
    // Written back through JSON.stringify, a key read twice is kept once (the last, as JSON.parse reads it).
    repaired = duplicateKeys(text);
    refuseOldCopy(state);
  } else if (!isObj(events[0]) || events[0].event !== 'propose') {
    throw new StateError(`${stateFile} does not exist: only "propose" creates a state`);
  }
  const stamp = nowIso(now);
  let next = state;
  const trace = [];
  let startsPart = false;
  const below = [];
  const dropped = [];
  const kept = new Set();
  let ended = null;
  events.forEach((ev, n) => {
    try {
      const before = next;
      next = applyEvent(next, ev, { now: stamp });
      for (const id of reopenedDone(before, ev)) if (next.parts?.find((p) => p.id === id)?.status === 'done') kept.add(id);
      startsPart = startsPart || remindsEventSkill(before, next, ev);
      below.push(...startBelowOf(next, ev));
      dropped.push(...chatBelowOf(before, next, ev));
      if (endsSilence(before, ev)) ended = { part: before.waiting.part, status: next.status, why: `its result ended the wait on its session's silence ("waiting.noResult", D-109), whose question needs no answer now. This event goes on as its own case says, the next part included, and the line says that part ${before.waiting.part} answered by itself.` };
      const keptPart = keptSilenceEnded(before, ev);
      if (keptPart !== null) ended = { part: keptPart, status: next.status, why: `its result ended the wait on its session's silence that the pause kept ("paused.waiting", D-109): «continúa» does not ask it again, and nothing starts until then.${isObj(next.paused?.answered) ? ` The person had answered it («${next.paused.answered.words}»): "paused.answered" keeps their words for «continúa» (step 2 of "Resuming a paused run" in resume.md), and the line says so.` : ''}` };
      trace.push(traceLine(next, ev, stamp));
    } catch (e) {
      if (e instanceof StateError && events.length > 1) e.message = `event ${n + 1} of ${events.length}: ${e.message}; nothing was written`;
      throw e;
    }
  });
  forgetOldRaise(state, next);
  const chatBelow = keepChatBelow(next, events, dropped, stamp);
  const raise = raiseDueOf(next, events, stamp);
  if (raise) {
    const { implementer } = next.parts.find((p) => p.id === raise.part);
    implementer.raiseOffered = stamp;
    delete implementer.raiseAsked;
  }
  const newer = newerDueOf(next);
  if (newer) next.newerSeen = newer.version;
  const errors = validateState(next, { now });
  if (errors.length) throw new StateError(`the event would leave ${stateFile} invalid; nothing was written`, errors);
  refuseSilentStartWait(next, events);
  refuseLoneRefusedStart(next, events);
  if (write) writeAtomic(stateFile, next);
  const out = summary(next, { at: Date.parse(stamp), noBlockOfPart: events.findLast((ev) => ev.noBlock === true)?.part ?? null });
  const updated = events.some((ev) => ev.event === 'upgrade');
  if (startsPart || updated) out.eventSkill = `${updated ? EVENT_SKILL_UPDATED : ''}${EVENT_SKILL} PLUGIN is ${PLUGIN}`;
  // A table proposed, changed or approved, or this chat read again before the launch (D-113).
  const table = openTable(next);
  if (table && events.some((ev) => ['propose', 'revise', 'approve', 'addendum'].includes(ev.event) || ev.coordinator !== undefined)) {
    const needs = chatNeedsOf(next);
    if (needs) out.chatNeeds = needs;
    if (!table.entry.approvedAt && Array.isArray(table.entry.yesIncludes)) out.yesIncludes = table.entry.yesIncludes;
  }
  const chain = startChainOf(next, events);
  if (chain) out.startChain = chain;
  const open = chain ? null : openDueOf(next, events);
  if (open) out.openDue = open;
  const wakeDue = wakeDueOf(next, Date.parse(stamp));
  if (wakeDue) out.wakeDue = wakeDue;
  if (newer) out.newer = newer;
  if (below.length) out.startBelow = { why: START_BELOW, starts: below };
  if (chatBelow) out.chatBelow = chatBelow;
  if (raise) out.raiseDue = raise;
  if (ended) out.waitEnded = ended;
  const critics = criticLimitsOf(next, events);
  if (critics.length) out.criticLimit = critics;
  const audits = auditLimitsOf(next, events);
  if (audits.length) out.auditLimit = audits;
  const said = [...repaired.map((k) => `duplicate key kept once: ${k}`), ...[...kept].map((id) => `part ${id} stays "done": it ended at ${next.parts.find((p) => p.id === id).doneAt}, and a phase's work or a pause does not reopen it (D-107)`)];
  if (said.length) out.repaired = said;
  if (!write) return out;
  // The trace is written after the state, so a lost line never loses the state; a failure is said.
  const traceFile = path.join(path.dirname(stateFile), 'events.jsonl');
  try {
    fs.appendFileSync(traceFile, trace.map((l) => `${JSON.stringify(l)}\n`).join(''), 'utf8');
  } catch (e) {
    out.trace = `not written to ${traceFile}: ${e.message}`;
  }
  return out;
}

export function validateFile(stateFile, { now = new Date() } = {}) {
  if (!fs.existsSync(stateFile)) throw new StateError(`${stateFile} does not exist`);
  const text = fs.readFileSync(stateFile, 'utf8');
  const state = parseJson(text, stateFile);
  return validateState(state, { text, now });
}

const USAGE = `usage:
  node state.mjs apply <state.json> <event.json | - | '{...}'>
  node state.mjs preview <state.json> <event.json | - | '{...}'>   what apply would answer; nothing is written
  node state.mjs validate <state.json>
  node state.mjs runid <plan.md> [--suffix <n>] [--part <id>]`;

export function main(argv) {
  const [cmd, ...args] = argv;
  try {
    if ((cmd === 'apply' || cmd === 'preview') && args.length === 2) {
      const out = applyFile(args[0], readEvent(args[1]), { write: cmd === 'apply' });
      process.stdout.write(`${JSON.stringify(out)}\n`);
      return 0;
    }
    if (cmd === 'validate' && args.length === 1) {
      const errors = validateFile(args[0]);
      if (errors.length) {
        process.stderr.write(`${args[0]} is not valid:\n${errors.map((e) => `- ${e}`).join('\n')}\n`);
        return 1;
      }
      process.stdout.write(`${args[0]} is valid\n`);
      return 0;
    }
    if (cmd === 'runid' && args.length >= 1) {
      const opts = {};
      for (let n = 1; n < args.length; n += 2) {
        if (args[n] === '--suffix') opts.suffix = Number.parseInt(args[n + 1], 10);
        else if (args[n] === '--part') opts.part = args[n + 1];
        else throw new StateError(`unknown option ${args[n]}\n${USAGE}`);
        if (args[n + 1] === undefined || (args[n] === '--suffix' && !(opts.suffix >= 2))) throw new StateError(`${args[n]} needs a value (--suffix: 2 or more)`);
      }
      process.stdout.write(`${JSON.stringify(runId(args[0], opts))}\n`);
      return 0;
    }
    process.stderr.write(`${USAGE}\n`);
    return 2;
  } catch (e) {
    if (e instanceof StateError) {
      process.stderr.write(`${e.message}\n${e.errors.map((x) => `- ${x}`).join('\n')}${e.errors.length ? '\n' : ''}`);
      return 1;
    }
    process.stderr.write(`${e.stack || e}\n`);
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
