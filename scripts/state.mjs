#!/usr/bin/env node
// baton's run state, written by a script instead of by hand (D-73).
//
//   node state.mjs apply <state.json> <event.json | - | '{…}'>   (one event, or a list applied in order)
//   node state.mjs validate <state.json>
//   node state.mjs runid <plan.md> [--suffix <n>] [--part <id>]
//
// Node 18 or later, no dependencies. The time always comes from this
// machine's clock, in UTC: an event never carries its own time, and the
// token "$now" anywhere in an event's values is replaced by it.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RUN_STATUSES = ['proposed', 'running', 'waiting', 'paused', 'closing', 'done-not-delivered', 'delivered', 'stopped', 'dry-run'];
export const PART_STATUSES = ['pending', 'working', 'done', 'paused'];
export const WAITING_KINDS = ['question', 'pause', 'blocked', 'publish', 'quota', 'start', 'resource'];
export const CLOSING_PHASES = ['review', 'deliver', 'close'];
export const EVENTS = ['propose', 'revise', 'approve', 'launch', 'next', 'session', 'done', 'update'];
const LAUNCHED = ['running', 'waiting', 'paused', 'closing', 'done-not-delivered', 'delivered'];
const FUTURE_ALLOWED = new Set(['resumeAt']);
const TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;
const SHA_RE = /^[0-9a-f]{40}$/;
const RUN_ID_MAX = 40;
const SESSION_NAME_MAX = 24;
// Fields only the script's own event logic writes: `set` and `parts` may not touch them.
// The parts change only through `parts` (by id) and the part events.
const PROTECTED = new Set(['version', 'updatedAt', 'presses', 'messagesSinceUser', 'wakesSinceUser', 'lastSentAt', 'proposal.approvedAt', 'proposal.words', 'coordinators', 'coordinator', 'parts']);
const PART_PROTECTED = new Set(['id', 'supervisorDecisions', 'rows', 'startedAt', 'doneAt', 'verified', 'retries']);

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

function isCount(v) {
  return Number.isInteger(v) && v >= 0;
}

function walkTimes(value, at, now, errors) {
  if (typeof value === 'string') {
    if (TIME_RE.test(value)) {
      const key = at.split('.').pop().replace(/\[\d+\]$/, '');
      const t = Date.parse(value);
      if (Number.isNaN(t)) errors.push(`${at}: "${value}" is not a real time`);
      else if (!FUTURE_ALLOWED.has(key) && t > now.getTime()) errors.push(`${at}: ${value} is in the future (now ${nowIso(now)})`);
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
  if (typeof row.model !== 'string' || !row.model) errors.push(`${at}.model: missing`);
  if (typeof row.effort !== 'string' || !row.effort) errors.push(`${at}.effort: missing`);
  if (row.actual !== undefined && row.actual !== null) {
    if (!isObj(row.actual)) errors.push(`${at}.actual: must be an object (model, effort, at)`);
    else if (typeof row.actual.model !== 'string') errors.push(`${at}.actual.model: missing`);
  }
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
    if (!PART_STATUSES.includes(part.status)) errors.push(`${label}.status: "${part.status}" is not one of ${PART_STATUSES.join(', ')}`);
    checkRow(part.implementer, `${label}.implementer`, errors);
    checkRow(part.reviewer, `${label}.reviewer`, errors);
    if (!legacy && part.critic !== null && part.critic !== undefined) checkRow(part.critic, `${label}.critic`, errors);
    if (!Array.isArray(part.repos)) errors.push(`${label}.repos: must be a list`);
    checkShaMap(part.startSha, `${label}.startSha`, errors, legacy);
    checkShaMap(part.endSha, `${label}.endSha`, errors, legacy);
    // `rounds` counts the part's review rounds and `criticRounds` its Critic rounds, apart (43).
    for (const k of ['rounds', 'criticRounds', 'retries']) if (part[k] !== undefined && !isCount(part[k])) errors.push(`${label}.${k}: must be a count`);
    if (v031) for (const k of ['supervisorDecisions', 'rows']) if (!isCount(part[k])) errors.push(`${label}.${k}: must be a count`);
    if (part.status === 'working' || part.status === 'paused' || part.status === 'done') {
      if (!isObj(part.startSha) || Object.keys(part.startSha).length === 0) errors.push(`${label}.startSha: missing in a part "${part.status}"`);
      if (v031 && typeof part.startedAt !== 'string') errors.push(`${label}.startedAt: missing in a part "${part.status}"`);
    }
    if (part.status === 'done' && v031) {
      if (!isObj(part.endSha) || Object.keys(part.endSha).length === 0) errors.push(`${label}.endSha: missing in a part "done"`);
      if (!isObj(part.verified)) errors.push(`${label}.verified: missing in a part "done"`);
      if (!isCount(part.rounds) || part.rounds === 0) errors.push(`${label}.rounds: a part "done" had at least one review round`);
      if (isObj(part.critic) && (!isCount(part.criticRounds) || part.criticRounds === 0)) errors.push(`${label}.criticRounds: a part "done" with a Critic had at least one Critic round`);
      if (typeof part.doneAt !== 'string') errors.push(`${label}.doneAt: missing in a part "done"`);
    }
  });

  if (state.current !== null && state.current !== undefined && !ids.has(state.current)) errors.push(`current: "${state.current}" is not a part`);
  if (state.status === 'running') {
    if (state.current === null || state.current === undefined) errors.push('current: a run "running" must name its current part');
    else {
      // `done` is the moment between a part's done and what follows it (the next part, the delivery).
      const part = state.parts.find((p) => p && p.id === state.current);
      if (part && part.status !== 'working' && part.status !== 'done') errors.push(`current: part ${state.current} is "${part.status}", not at work or just done, in a run "running"`);
    }
  }
  if (state.status === 'waiting') {
    if (!isObj(state.waiting) || !WAITING_KINDS.includes(state.waiting.kind)) errors.push(`waiting.kind: a run "waiting" needs one of ${WAITING_KINDS.join(', ')}`);
  }
  if (state.status === 'paused') {
    const p = state.paused;
    if (!isObj(p) || typeof p.at !== 'string' || typeof p.from !== 'string' || !Array.isArray(p.parts)) errors.push('paused: a run "paused" needs { at, from, parts }');
  }
  if (state.status === 'closing') {
    // `review`: the final review of the pull request runs in a session before the delivery publishes (D-78).
    if (!isObj(state.closing) || !CLOSING_PHASES.includes(state.closing.phase)) errors.push(`closing.phase: a run "closing" needs one of ${CLOSING_PHASES.join(', ')}`);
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

function addPress(state, what, now) {
  if (!Array.isArray(state.presses)) state.presses = [];
  state.presses.push({ at: now, what });
}

function personSpoke(state, what, now) {
  state.messagesSinceUser = 0;
  state.wakesSinceUser = 0;
  state.warnedAt8 = null;
  addPress(state, what, now);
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

/**
 * Apply one event to a state (a copy is returned; the input is not changed).
 * `state` is null for "propose" on a run folder with no state yet.
 */
export function applyEvent(state, rawEvent, { now = nowIso() } = {}) {
  if (!isObj(rawEvent)) throw new StateError('the event must be a JSON object');
  const ev = replaceNow(rawEvent, now);
  if (!EVENTS.includes(ev.event)) throw new StateError(`"event" must be one of ${EVENTS.join(', ')}; got "${ev.event}"`);
  let s = state === null ? null : structuredClone(state);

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
    if (before && before.authority?.delegated?.length && !s.authority?.delegated) {
      s.authority = { ...(s.authority || {}), delegated: before.authority.delegated };
    }
    s.parts = (s.parts || []).map((p) => {
      const part = { status: 'pending', session: null, startSha: null, endSha: null, rounds: 0, criticRounds: 0, logged: 0, verified: null, ...p };
      newPartFields(part);
      return part;
    });
    s.current = null;
    s.messagesSinceUser = 0;
    s.wakesSinceUser = 0;
    s.warnedAt8 = null;
    s.lastSentAt = null;
    s.presses = before ? before.presses || [] : [];
    addPress(s, 'proposal', now);
    s.coordinators = before?.coordinators || [];
    if (isObj(s.coordinator) && s.coordinator.sessionId) switchCoordinator(s, s.coordinator, now);
    s.startedAt = before?.startedAt || now;
    if (typeof ev.words === 'string') {
      // A yes to a dry run's table: the proposal is written already approved, as its first write.
      s.proposal.approvedAt = now;
      s.proposal.words = ev.words;
      addPress(s, 'approve', now);
    }
  } else {
    if (!isObj(s)) throw new StateError(`event "${ev.event}" needs an existing state`);
  }

  if (ev.event === 'approve') {
    if (s.status !== 'proposed') throw new StateError(`only a "proposed" run is approved; this one is "${s.status}"`);
    if (s.proposal?.approvedAt) throw new StateError(`the table is already approved (${s.proposal.approvedAt})`);
    if (typeof ev.words !== 'string' || !ev.words) throw new StateError('"approve" needs "words": the person\'s yes, verbatim');
    for (const k of ['set', 'parts', 'push', 'sent', 'rows', 'supervisorDecisions', 'person', 'wake']) {
      if (ev[k] !== undefined) throw new StateError(`"approve" is written alone (47): "${k}" goes in the next event`);
    }
    s.proposal.approvedAt = now;
    s.proposal.words = ev.words;
    personSpoke(s, 'approve', now);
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
    s.status = 'running';
    s.current = part.id;
    part.status = 'working';
    part.startSha = ev.startSha;
    part.startedAt = now;
    addPress(s, 'launch', now);
  }

  if (ev.event === 'next') {
    const part = findPart(s, ev.part, 'next');
    if (part.status === 'done') throw new StateError(`part ${part.id} is done already`);
    if (!isObj(ev.startSha)) throw new StateError('"next" needs "startSha": one commit per repo of the part');
    newPartFields(part);
    part.status = 'working';
    part.startSha = ev.startSha;
    if (!part.startedAt) part.startedAt = now;
    s.current = part.id;
  }

  if (ev.event === 'session') {
    const part = findPart(s, ev.part, 'session');
    const given = ev.session;
    if (!isObj(given) || !('id' in given)) throw new StateError('"session" needs "session": { id, name, transcript }');
    const targets = s.sessions === 'per-plan' ? s.parts : [part];
    for (const p of targets) {
      const was = isObj(p.session) && p.session.id === given.id ? p.session : {};
      p.session = { archived: false, archiveTries: 0, ...was, ...given };
    }
    if (ev.actual !== undefined) {
      if (!isObj(ev.actual) || typeof ev.actual.model !== 'string') throw new StateError('"actual" needs { model, effort } as get_session gives them');
      part.implementer = { ...(part.implementer || {}), actual: { model: ev.actual.model, effort: ev.actual.effort ?? null, at: now } };
    }
  }

  if (ev.event === 'done') {
    const part = findPart(s, ev.part, 'done');
    if (part.status !== 'working' && part.status !== 'paused') throw new StateError(`part ${part.id} is "${part.status}": only a part at work is done`);
    if (!isObj(ev.endSha) || Object.keys(ev.endSha).length === 0) throw new StateError('"done" needs "endSha": each repo\'s top commit');
    if (!isCount(ev.rounds) || ev.rounds === 0) throw new StateError('"done" needs "rounds": the number of review rounds');
    if (ev.criticRounds !== undefined && !isCount(ev.criticRounds)) throw new StateError('"criticRounds" is the number of Critic rounds, a count');
    // A part with a Critic row counts its Critic rounds apart from its review rounds (43), in a state of 0.3.1.
    if (Array.isArray(s.coordinators) && isObj(part.critic) && (!isCount(ev.criticRounds) || ev.criticRounds === 0)) {
      throw new StateError(`part ${part.id} has a Critic: "done" needs "criticRounds", the number of Critic rounds`);
    }
    newPartFields(part);
    part.status = 'done';
    part.endSha = ev.endSha;
    part.rounds = ev.rounds;
    part.verdict = ev.verdict ?? 'OK';
    part.verified = { at: now, clean: true, reviewerModel: ev.reviewerModel ?? null, deviations: Array.isArray(ev.deviations) ? ev.deviations : [] };
    if (ev.criticRounds !== undefined) part.criticRounds = ev.criticRounds;
    part.doneAt = now;
    // The branch's head in each repo the part touched is its endSha.
    for (const [repo, sha] of Object.entries(ev.endSha)) {
      if (isObj(s.repos?.[repo])) s.repos[repo].branchSha = sha;
    }
  }

  // ---- what any event may carry
  if (ev.coordinator !== undefined && ev.event !== 'propose') switchCoordinator(s, ev.coordinator, now);
  if (ev.person !== undefined) {
    if (typeof ev.person !== 'string' || !ev.person) throw new StateError('"person" is what the person said or pressed, as a short text');
    personSpoke(s, ev.person, now);
  }
  if (ev.wake === true) s.wakesSinceUser = (s.wakesSinceUser ?? 0) + 1;
  if (ev.sent !== undefined) {
    if (!Number.isInteger(ev.sent)) throw new StateError('"sent" is a whole number of messages or starts');
    s.messagesSinceUser = Math.max(0, (s.messagesSinceUser ?? 0) + ev.sent);
    if (ev.sent > 0) s.lastSentAt = now;
  }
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
  if (ev.set !== undefined) {
    if (!isObj(ev.set)) throw new StateError('"set" is an object of "dotted.path": value');
    for (const [k, v] of Object.entries(ev.set)) {
      guard(k, PROTECTED, '"set"');
      setPath(s, k, v);
    }
  }
  if (ev.parts !== undefined) {
    if (!isObj(ev.parts)) throw new StateError('"parts" is an object of part id → { "dotted.path": value }');
    for (const [id, fields] of Object.entries(ev.parts)) {
      const part = findPart(s, id, 'parts');
      if (!isObj(fields)) throw new StateError(`"parts.${id}" is an object of "dotted.path": value`);
      for (const [k, v] of Object.entries(fields)) {
        guard(k, PART_PROTECTED, `"parts.${id}"`);
        setPath(part, k, v);
      }
    }
  }
  if (ev.push !== undefined) {
    if (!isObj(ev.push)) throw new StateError('"push" is an object of "dotted.path": value to append');
    for (const [k, v] of Object.entries(ev.push)) {
      guard(k, PROTECTED, '"push"');
      const list = getPath(s, k);
      if (list === undefined || list === null) setPath(s, k, [v]);
      else if (Array.isArray(list)) list.push(v);
      else throw new StateError(`"push" needs a list at "${k}"`);
    }
  }
  if (s.version === 2 && Array.isArray(s.parts)) s.parts.forEach(newPartFields);
  s.updatedAt = now;
  return s;
}

/** What the coordinator needs back after a write: the status and the quota (D10). */
export function summary(state) {
  const msgs = state.messagesSinceUser ?? 0;
  const wakes = state.wakesSinceUser ?? 0;
  const top = Math.max(msgs, wakes);
  const quota = top >= 9 ? 'hold' : top === 8 && !state.warnedAt8 ? 'warn' : null;
  const current = (state.parts || []).find((p) => p.id === state.current);
  return {
    ok: true,
    run: state.run,
    status: state.status,
    current: state.current ?? null,
    messagesSinceUser: msgs,
    wakesSinceUser: wakes,
    quota,
    part: current ? { id: current.id, status: current.status, supervisorDecisions: current.supervisorDecisions, rows: current.rows } : null,
    updatedAt: state.updatedAt,
  };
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
    const session = `baton-${run12}-${String(part).toLowerCase()}`;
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

/** Apply one event, or a list of events in order, to a state file: validated once, written once. */
export function applyFile(stateFile, eventOrList, { now = new Date() } = {}) {
  const events = Array.isArray(eventOrList) ? eventOrList : [eventOrList];
  if (events.length === 0) throw new StateError('the list of events is empty');
  let state = null;
  let repaired = [];
  if (fs.existsSync(stateFile)) {
    const text = fs.readFileSync(stateFile, 'utf8');
    state = parseJson(text, stateFile);
    // Written back through JSON.stringify, a key read twice is kept once (the last, as JSON.parse reads it).
    repaired = duplicateKeys(text);
  } else if (!isObj(events[0]) || events[0].event !== 'propose') {
    throw new StateError(`${stateFile} does not exist: only "propose" creates a state`);
  }
  const stamp = nowIso(now);
  let next = state;
  events.forEach((ev, n) => {
    try {
      next = applyEvent(next, ev, { now: stamp });
    } catch (e) {
      if (e instanceof StateError && events.length > 1) e.message = `event ${n + 1} of ${events.length}: ${e.message}; nothing was written`;
      throw e;
    }
  });
  const errors = validateState(next, { now });
  if (errors.length) throw new StateError(`the event would leave ${stateFile} invalid; nothing was written`, errors);
  writeAtomic(stateFile, next);
  const out = summary(next);
  if (repaired.length) out.repaired = repaired.map((k) => `duplicate key kept once: ${k}`);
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
  node state.mjs validate <state.json>
  node state.mjs runid <plan.md> [--suffix <n>] [--part <id>]`;

export function main(argv) {
  const [cmd, ...args] = argv;
  try {
    if (cmd === 'apply' && args.length === 2) {
      const out = applyFile(args[0], readEvent(args[1]));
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
