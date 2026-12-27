#!/usr/bin/env node
// What a run will spend of the account's weekly limit, before it starts and while it runs (22, D-115).
//
//   node spend.mjs estimate <runsDir> [--projects <dir>] [--dry-run]            < { "parts", "finalReview", "versions", "usage" }
//   node spend.mjs check <runDir>/state.json [--part <id> [--reviewer-usage "<the result's line>"]] [--projects <dir>] [--coordinator-title <title> ...]   < get_usage's answer
//
// `estimate` reads the table (its parts with `size` and rows), the cheaper versions (`[{ "what", "loses", "parts":
// { "B": { "implementer": { "model", "effort" } } } }]`: what it changes, what it may lose as a sentence, and only the
// rows it changes) and get_usage's answer. It prints `block`, what the person reads, a line each, in English, for the
// coordinator to put in their language with these figures; `versions`, what each one spends; and `spend`, the state's
// field, with the cheaper versions worth showing: their rows, whole, and their `estimate`.
//
// `check`, at a part's change, adds what the part that ended spent, corrects the next one's figure (never below what the
// launch said) and compares it with what the week's counter has left, which other chats fill too: it starts, or it waits
// for the reset. It writes nothing: `set` in what it prints goes in the coordinator's next STATE. --reviewer-usage gives
// the result's `reviewer_usage` when the state does not hold it yet: its rounds by `claude -p` are in no transcript.
//
// The history is <runsDir>/spend.jsonl, one line a run, which report.mjs writes at each delivery. The last finished runs
// with no line get theirs from their transcripts, once: `usd` is null when those are gone.
//
// A dollar here is the equivalent API price (usage.mjs), not money paid. The figures are those of prompts/model-data.md
// ("The week's limit"), which model-data.test.mjs compares with these. In the foreground; Node 18 or later, no dependencies.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StateError, USAGE_LIMIT_WAKE, nowIso, parseReviewerUsage, rowDelegated } from './state.mjs';
import { UsageError, usage } from './usage.mjs';

/** USD that 1 % of the week takes, by the plan's name in get_usage: Opus's, Fable's, and Fable's of 1 % of its own limit. */
export const WEEK = {
  Pro: { opus: 2.9, fable: null, fableOwn: null, estimated: ['opus'] },
  Max: { opus: 13.9, fable: 6, fableOwn: 3, estimated: ['fable'] },
  Ultra: { opus: 29.5, fable: 12, fableOwn: 6, estimated: [] },
};
/** Until then the same use takes half of the limit. */
export const PROMOTION = { until: '2027-01-04T00:00:00Z', share: 0.5 };
/** What a run really spent, against its estimate. */
export const MARGIN = [0.7, 1.9];
/** USD an hour, until the repo has PACE_RUNS runs of its own. */
export const PACE = 11.5;
const PACE_RUNS = 3;
/** The coordinator's share over the parts, until a run of the repo has it measured. */
export const REST = 0.09;
/** The runs a repo's figure comes from, and how many make it one to trust. */
const LAST_RUNS = 5;
const ENOUGH_RUNS = 3;
/** The counter that warns, and that holds a part whose credits nobody approved. */
export const FULL = 90;
/** A counter up to here has just been emptied: another reset would give a part hardly more room. */
const EMPTIED = 10;

export const SIZES = { S: 1, M: 2, L: 4 };
/** A part whose size nobody wrote down (a run of before 0.8, a FIX): the mean of the 140 measured. */
export const SIZE_UNKNOWN = 3;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
/** Each family's weight and what each effort costs against `high` (the Weight table of prompts/models.md). */
export const FACTORS = {
  haiku: { weight: { S: 0.05, M: 0.25, L: 0.25 }, efforts: [0.35, 0.65, 1, 1.5, 2.5] },
  sonnet: { weight: 1, efforts: [0.45, 0.57, 1, 1.8, 4.4] },
  opus: { weight: 2, efforts: [0.72, 0.77, 1, 1.6, 6.5] },
  fable: { weight: 7, efforts: [0.39, 0.45, 1, 1.7, 4.1] },
};
const HIGH = 1.5;
/** A review reads far less than an implementation writes. */
const READER = 1 / 5;
const ROLES = ['implementer', 'reviewer', 'critic'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v.filter(isObj) : []);
const sum = (a) => a.reduce((s, x) => s + x, 0);
const cents = (n) => Math.round(n * 100) / 100;
const HOUR = 3600_000;

export function median(values) {
  const a = [...values].sort((x, y) => x - y);
  if (!a.length) return null;
  return a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
}

// ---------------------------------------------------------------- the weight

const familyOf = (model) => (/mythos/i.test(String(model)) ? 'fable' : Object.keys(FACTORS).find((f) => String(model).toLowerCase().includes(f)) ?? null);

/** A row's factor in a part of this size; null for a model or an effort with no figure. */
function factorOf(row, size) {
  const f = FACTORS[familyOf(row?.model)];
  const cost = f?.efforts[EFFORTS.indexOf(row?.effort)];
  if (cost === undefined) return null;
  return (isObj(f.weight) ? f.weight[size] ?? f.weight.L : f.weight) * cost * HIGH;
}

/**
 * The weight of parts, and Fable's share of it, by the rule of prompts/models.md ("Weight"): size × (implementer +
 * a fifth of the reviewer's and the Critic's). With `fableFull`, a row on Fable counts as its reserve, which runs. A
 * Critic with a condition counts whole. Null when a row has no figure.
 */
export function weightOf(parts, { fableFull = false } = {}) {
  let [total, fable] = [0, 0];
  for (const p of parts) {
    const size = SIZES[p.size] ?? SIZE_UNKNOWN;
    for (const role of ROLES) {
      let row = p[role];
      if (!isObj(row)) continue;
      if (fableFull && familyOf(row.model) === 'fable' && isObj(row.reserve)) row = row.reserve;
      const f = factorOf(row, p.size);
      if (f === null) return null;
      const w = size * f * (role === 'implementer' ? 1 : READER);
      total += w;
      if (familyOf(row.model) === 'fable') fable += w;
    }
  }
  return { total, fable };
}

// ---------------------------------------------------------------- the account

/** get_usage's answer: the plan, the week's counter and Fable's, and whether credits pay what passes the limit; null when it was not read. */
export function countersOf(answer) {
  const plan = isObj(answer?.plan) ? answer.plan : null;
  if (!plan || plan.status !== 'ok') return null;
  const of = (re) => {
    const w = list(plan.windows).find((x) => /^weekly\b/i.test(x.label) && re.test(x.label));
    if (!w || !Number.isFinite(w.percentUsed)) return null;
    // The app gives one same reset as 20:59:59.893 and as 21:00:00.000: to the minute, the two are one.
    const at = Math.round(Date.parse(w.resetsAt) / 60_000) * 60_000;
    return { percent: w.percentUsed, resetsAt: Number.isNaN(at) ? null : nowIso(new Date(at)) };
  };
  const name = Object.keys(WEEK).find((k) => k.toLowerCase() === String(plan.plan ?? '').trim().toLowerCase());
  return { plan: name ?? (typeof plan.plan === 'string' ? plan.plan : null), known: name !== undefined, all: of(/all models/i), fable: of(/fable/i), credits: plan.extraUsage?.enabled === true };
}

/** A per cent with its range: the low end rounded down, the high one to the nearest. Something spent is never 0. */
export function rangeOf(p) {
  const least = p > 0 ? 1 : 0;
  return { low: Math.floor(p * MARGIN[0] + 1e-9), mid: Math.max(least, Math.round(p)), high: Math.max(least, Math.round(p * MARGIN[1])) };
}

const ORDER = ['fits', 'tight', 'no'];
const worst = (a) => a.filter(Boolean).sort((x, y) => ORDER.indexOf(y) - ORDER.indexOf(x))[0] ?? null;
const verdictOf = (r, free) => (r.high <= free ? 'fits' : r.mid <= free ? 'tight' : 'no');

/**
 * The share of a limit that some USD take: before its reset, what the pace gives time for, against what the counter has
 * left; the rest, against a limit at zero. `rate` is each USD's per cent at the normal rate. `over` is the USD past
 * the limit, by the estimate and by its high end.
 */
function against(total, rate, counter, pace, now) {
  const per = rate * (now < Date.parse(PROMOTION.until) ? PROMOTION.share : 1);
  const before = counter.resetsAt === null ? total : Math.min(total, pace * Math.max(0, (Date.parse(counter.resetsAt) - now) / HOUR));
  const free = Math.max(0, 100 - counter.percent);
  const halves = [[before, free], [total - before, 100]].filter(([usd]) => usd > 0);
  return {
    total: rangeOf(total * per),
    share: total * per,
    before: Math.round(before * per),
    after: Math.round((total - before) * per),
    free,
    verdict: worst(['fits', ...halves.map(([usd, room]) => verdictOf(rangeOf(usd * per), room))]),
    over: [1, MARGIN[1]].map((times) => Math.round(sum(halves.map(([usd, room]) => Math.max(0, usd * times - room / per))))),
  };
}

/** What parts of this weight spend: `basis` is `{ usdPerWeight, rest, pace, runs }`, `counters` what countersOf gives. */
export function spendOf(weight, basis, counters, now) {
  const total = weight.total * basis.usdPerWeight * (1 + basis.rest);
  const fable = weight.fable * basis.usdPerWeight;
  const out = { usd: { low: Math.round(total * MARGIN[0]), mid: Math.round(total), high: Math.round(total * MARGIN[1]) }, fableUsd: Math.round(fable), week: null, fable: null, verdict: null };
  const f = counters?.known ? WEEK[counters.plan] : null;
  if (!f) return out;
  // Fable's outside the plan is not of the week: only credits pay it.
  const rate = ((total - fable) / f.opus + (f.fable === null ? 0 : fable / f.fable)) / total;
  if (counters.all) out.week = against(total, rate, counters.all, basis.pace, now);
  if (counters.fable && f.fableOwn !== null && fable > 0) out.fable = against(total, fable / f.fableOwn / total, counters.fable, basis.pace, now);
  // Too few runs behind it: never surely. Fable's own limit, alone, stops nothing: its rows go to their reserve.
  if (out.week) out.verdict = out.week.verdict === 'fits' && basis.runs < ENOUGH_RUNS ? 'tight' : out.week.verdict;
  return out;
}

/** What one part takes of the week from now on, with its range; null when it has no figure. */
function takesOf(part, basis, counters, now, fableFull) {
  const weight = weightOf([part], { fableFull });
  return weight && counters?.all ? spendOf(weight, basis, { ...counters, all: { ...counters.all, resetsAt: null } }, now).week?.total ?? null : null;
}
/** Whether a part waits for the reset: its middle does not fit, or its high end where credits nobody chose would pay. Never at a counter just emptied: each week starts a part. */
const isShort = (takes, week, credits) => takes !== null && week.percent > EMPTIED && takes[credits ? 'high' : 'mid'] > 100 - week.percent;

// ---------------------------------------------------------------- the history

const FILE = 'spend.jsonl';
const readText = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '') : null);
const jsonLines = (text) => String(text ?? '').split('\n').filter((l) => l.trim()).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }).filter(isObj);

/** The runs' lines, the earliest first. */
export const readHistory = (runsDir) => jsonLines(readText(path.join(runsDir, FILE))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

/** Write a run's line in the history, in the place of the one it had. */
export function writeLine(runsDir, line) {
  const file = path.join(runsDir, FILE);
  const lines = [...readHistory(runsDir).filter((l) => l.run !== line.run), line];
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  fs.renameSync(tmp, file);
}

/** The hours a run worked: from each part's start to its end, once where two overlap, without the waits its trace holds. */
export function hoursOf(state, events = []) {
  const work = list(state.parts).map((p) => [Date.parse(p.startedAt), Date.parse(p.doneAt)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const trace = events.filter((e) => typeof e.at === 'string');
  const idle = trace.map((e, n) => [e.status, Date.parse(e.at), Date.parse(trace[n + 1]?.at ?? e.at)]).filter(([s]) => ['waiting', 'paused'].includes(s));
  let [ms, end] = [0, -Infinity];
  for (const [from, to] of work) {
    const start = Math.max(from, end);
    if (to <= start) continue;
    ms += to - start - sum(idle.map(([, a, b]) => Math.max(0, Math.min(b, to) - Math.max(a, start))));
    end = to;
  }
  return Math.round((ms / HOUR) * 100) / 100;
}

const PART_ROLES = ['implementer', 'work', 'explorer', 'reviewer', 'critic'];
const partCost = (u, id, key = 'usd') => sum(PART_ROLES.map((r) => u.parts[id]?.[r]?.[key] ?? 0));

/** When a run's work ended: its last part's end. */
const endOf = (state) => list(state.parts).map((p) => p.doneAt).filter(Boolean).sort().at(-1) ?? null;

/**
 * A run's line of the history, from its state and what usage() measured: `usd` is its parts' (the final review and the
 * close included, which run in a part's session), `restUsd` the coordinating chat's on this run (`nextRunAt` ends it),
 * null when its transcript was not found. A run with a part not measured has no `usd`: half of a run against its whole weight would lie.
 */
export function lineOf(state, u, { events = [] } = {}) {
  const parts = list(state.parts).filter((p) => p.status === 'done');
  const weight = weightOf(parts);
  const whole = parts.length > 0 && !parts.some((p) => u.partsWithoutTranscript.includes(p.id));
  const usd = whole ? cents(sum(parts.map((p) => partCost(u, p.id)))) : null;
  const unsized = parts.filter((p) => !SIZES[p.size]).map((p) => p.id);
  return {
    run: String(state.run),
    at: endOf(state) ?? nowIso(),
    usd: usd > 0 ? usd : null,
    restUsd: u.coordinatorFound ? u.coordinatorSinceStart : null,
    fableUsd: cents(sum(Object.values(u.roles).map((r) => r.fable))),
    weight: weight?.total > 0 ? cents(weight.total) : null,
    hours: hoursOf(state, events) || null,
    plan: state.spend?.plan ?? null,
    ...(unsized.length ? { unsized } : {}),
  };
}

/** Each run under a folder of runs, `[{ dir, state }]`; one with no state, or a broken one, is left out. */
function runsIn(runsDir) {
  if (!fs.existsSync(runsDir)) return [];
  return fs.readdirSync(runsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => {
    const dir = path.join(runsDir, d.name);
    try { const state = JSON.parse(readText(path.join(dir, 'state.json'))); return isObj(state) && state.run ? [{ dir, state }] : []; } catch { return []; }
  });
}

/** When the chat that led this run last began the next one it led, so that what it spends on that one is not this one's. */
export function nextRunAt(state, runsDir) {
  const chat = state.coordinator?.sessionId;
  if (!chat) return null;
  return runsIn(runsDir).map((r) => r.state).filter((s) => String(s.run) !== String(state.run) && Date.parse(s.startedAt) > Date.parse(state.startedAt)
    && [s.coordinator, ...list(s.coordinators)].some((c) => c?.sessionId === chat)).map((s) => s.startedAt).sort()[0] ?? null;
}

/** The lines of the last finished runs that have none, from their transcripts. */
export function missingLines(runsDir, { projects = null, history = readHistory(runsDir) } = {}) {
  const runs = runsIn(runsDir).flatMap(({ dir, state }) => {
    if (state.version !== 2 || !(state.closedAt || ['delivered', 'closed'].includes(state.status))) return [];
    const at = endOf(state) ?? state.updatedAt ?? state.startedAt;
    return Number.isNaN(Date.parse(at)) ? [] : [{ dir, state, at }];
  });
  const last = [...history.map((l) => ({ at: l.at })), ...runs.filter((r) => !history.some((l) => l.run === String(r.state.run)))]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, LAST_RUNS).filter((r) => r.state);
  return last.map(({ dir, state, at }) => ({ ...lineOf(state, usage(state, { projects }), { events: jsonLines(readText(path.join(dir, 'events.jsonl'))) }), at: nowIso(new Date(at)) }));
}

/** What the repo's last runs say of the next one: USD per weight, the coordinator's share and the pace, each a median. */
export function basisOf(history) {
  const last = history.filter((l) => l.usd > 0 && l.weight > 0).slice(-LAST_RUNS);
  const rests = last.filter((l) => l.restUsd > 0).map((l) => l.restUsd / l.usd);
  const rest = median(rests) ?? REST;
  const paces = last.filter((l) => l.hours > 0).map((l) => (l.usd + (l.restUsd > 0 ? l.restUsd : l.usd * rest)) / l.hours);
  return {
    runs: last.length,
    usdPerWeight: median(last.map((l) => l.usd / l.weight)),
    rest,
    pace: paces.length >= PACE_RUNS ? median(paces) : PACE,
    measured: { rest: rests.length > 0, pace: paces.length >= PACE_RUNS },
  };
}

// ---------------------------------------------------------------- the proposal

/** The parts with a version's rows in place of theirs; a row keeps what the version does not change of it. */
export function withVersion(parts, version) {
  return parts.map((p) => {
    const change = version?.parts?.[p.id];
    if (!isObj(change)) return p;
    const out = { ...p };
    for (const role of ROLES) {
      if (!isObj(change[role]) || !isObj(p[role])) continue;
      const row = { ...p[role], ...change[role], reason: `cheaper version: ${version.what}` };
      if (familyOf(row.model) !== 'fable' && !isObj(change[role].reserve)) delete row.reserve;
      out[role] = row;
    }
    return out;
  });
}

/** The rows a version changes, whole, as `parts` of an event takes them: one there takes the place of the state's, its skills and condition with it. */
const rowsOf = (parts, version) => Object.fromEntries(withVersion(parts, version).filter((p, n) => p !== parts[n])
  .map((p) => [p.id, Object.fromEntries(ROLES.filter((r) => isObj(version.parts[p.id][r])).map((r) => [r, p[r]]))]));

function checkTable(input) {
  const parts = list(input.parts);
  if (!parts.length) throw new UsageError('"parts" is the table: [{ "id", "size": "S|M|L", "implementer": { "model", "effort" }, "reviewer", "critic" }]');
  const rows = (p, what) => {
    for (const role of ROLES) {
      if (role === 'critic' && !isObj(p.critic)) continue;
      if (factorOf(p[role], p.size) === null) throw new UsageError(`${what}, ${role}: ${JSON.stringify(p[role]?.model ?? null)} at ${JSON.stringify(p[role]?.effort ?? null)} has no weight: a model of ${Object.keys(FACTORS).join(', ')}, and an effort of ${EFFORTS.join(', ')}`);
    }
  };
  for (const p of parts) {
    if (!SIZES[p.size]) throw new UsageError(`part ${p.id}: "size" is S, M or L, as its row of the table says`);
    rows(p, `part ${p.id}`);
  }
  list(input.versions).forEach((v, n) => {
    const name = `cheaper version ${n + 1}`;
    if (!isObj(v.parts) || !v.what || !v.loses) throw new UsageError(`${name} is { "what", "loses", "parts": { "<part>": { "implementer|reviewer|critic": { "model", "effort" } } } }: what it changes, what it may lose, as a sentence in plain words, and only the rows it changes ("Cheaper versions" in prompts/models.md)`);
    for (const [id, change] of Object.entries(v.parts)) {
      const part = parts.find((p) => p.id === id);
      if (!part) throw new UsageError(`${name}: the table has no part ${id}`);
      for (const role of Object.keys(change)) if (!ROLES.includes(role) || !isObj(change[role]) || !isObj(part[role])) throw new UsageError(`${name}, part ${id}, ${role}: a cheaper version lowers a row the table has, and never takes a review out`);
      rows(withVersion([part], v)[0], `${name}, part ${id}`);
    }
  });
}

const local = (iso, minutes = 0) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(Date.parse(iso) + minutes * 60_000)).replace(',', '');
/** The wake goes five minutes after the reset (D-99). */
const wakeOf = (week) => (week.resetsAt ? `on ${local(week.resetsAt, 5)}` : 'after the reset');
const ends = (s) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/** What the figures stand on and the person need not read, for the state. */
function notesOf(input, weight, counters, basis) {
  const f = counters?.known ? WEEK[counters.plan] : null;
  if (!counters) return ["your plan's use could not be read"];
  if (!f) return [`no figure for the plan ${counters.plan ?? '(not given)'}: the spend goes without a per cent`];
  return [
    ...(counters.all ? [] : ["the week's counter could not be read"]),
    ...(basis.runs > 0 && f.estimated.includes('opus') ? [`estimated: the week of ${counters.plan} is worked out from Ultra's`] : []),
    ...(basis.runs > 0 && weight.fable > 0 && f.estimated.includes('fable') ? [`estimated: Fable's share on ${counters.plan} is worked out from Ultra's`] : []),
    ...(basis.runs > 0 && list(input.parts).some((p) => ROLES.some((r) => ['sonnet', 'haiku'].includes(familyOf(p[r]?.model)))) ? ['estimated: Sonnet and Haiku are taken as Opus for each dollar'] : []),
  ];
}

/** What may happen to the rows on Fable, in one sentence at most. */
function fableOf(s, weight, counters, basis) {
  if (weight.fable <= 0 || !counters) return '';
  if (counters.known && WEEK[counters.plan].fable === null) return ` ${counters.plan} does not include Fable: only credits pay its rows.`;
  if (s.fable) return s.fable.verdict === 'fits' ? '' : ` Fable's own limit ${s.fable.verdict === 'no' ? 'does' : 'may'} not reach: its rows then run on their reserve.`;
  // With no figure for its share, its meter alone says whether its rows may meet the limit.
  if (!counters.fable) return " Fable's meter was not given: if it fills, its rows run on their reserve.";
  return counters.fable.percent <= 40 ? '' : ` Fable's limit is at ${counters.fable.percent} %: at 100 % its rows run on their reserve.`;
}

/** The spend's line of the block. */
function lineFor(input, s, weight, counters, basis) {
  const { all = null, fable = null } = counters ?? {};
  const f = counters?.known ? WEEK[counters.plan] : null;
  const review = [input.finalReview, input.finalReview?.firstRound].some((r) => familyOf(r?.model) === 'fable') ? ', plus the final review on Fable, which is not measured' : '';
  const at = all ? ` You are at ${all.percent} %${s.fable ? ` and ${fable.percent} %` : ''}; ${all.resetsAt ? `${s.fable && fable.resetsAt === all.resetsAt ? 'they reset' : 'it resets'} on ${local(all.resetsAt)}` : 'the reset was not given'}.` : '';
  const end = `${fableOf(s, weight, counters, basis)}${['Pro', 'Max'].includes(counters?.plan) ? ' The 5-hour limit, not in the count, may pause it on the way.' : ''}${counters?.credits ? ' Your credits are on: a part at work that goes past the limit spends them.' : ''}`;
  if (basis.usdPerWeight === null) return `Spend: with no earlier run in this repo, it cannot be estimated${review}.${at}${end}`;
  const few = basis.runs < ENOUGH_RUNS ? `there ${basis.runs > 1 ? 'are' : 'is'} only ${basis.runs} run${basis.runs > 1 ? 's' : ''} to estimate it by` : null;
  if (!s.week) return `Spend: about ${s.usd.mid} USD at the API price (3 times in 4, between ${s.usd.low} and ${s.usd.high})${review}${few ? `; ${few}` : ''}; its per cent of your week is not known.${end}`;
  const { total, before, after, free, verdict } = s.week;
  // The figure nobody measured is the one that says so: the plan's, or Fable's on it.
  const guess = (on) => (on ? ' (estimated)' : '');
  const guessed = s.fableUsd > 0 && f.estimated.includes('fable');
  const own = s.fable ? ` and ${s.fable.total.mid} %${guess(guessed)} of Fable's limit${s.fable.verdict === 'fits' ? '' : ` (between ${s.fable.total.low} and ${s.fable.total.high})`}` : '';
  const split = verdict !== 'fits' && before > 0 && after > 0 ? ` Before the reset, ${before} %, with ${free} % left; the rest, in the new week.` : '';
  const says = total.mid > 100 ? 'It is more than a week of your limit: it goes on after each reset'
    : { fits: few ? 'It seems to fit' : 'It fits', tight: 'It is tight: it may not fit', no: 'It does not fit' }[verdict];
  return `Spend: about ${total.mid} %${guess(f.estimated.includes('opus') || (guessed && !s.fable))} of your week on ${counters.plan} (3 times in 4, between ${total.low} and ${total.high})${own}${review}, other chats not counted.${at}${split} ${says}${few ? `; ${few}` : ''}.${end}`;
}

/** A cheaper version's line: what it changes, what is left of the figure, and what it may lose. */
function versionLine(v, n, first) {
  let takes = `${v.savesPercent} % less than the table`;
  if (v.week) {
    const same = v.week.total.mid === first.week.total.mid;
    takes = same ? 'under 1 % less of your week' : `${v.week.total.mid} % of your week${n ? '' : ` instead of ${first.week.total.mid}`}`;
    if (first.fable && v.fable?.total.mid !== first.fable.total.mid) takes += v.fable ? ` and ${v.fable.total.mid} % of Fable's limit` : " and nothing of Fable's limit";
  }
  return `${v.name[0].toUpperCase()}${v.name.slice(1)} · ${v.what}: ${takes}. ${ends(v.loses)}`;
}

/** When it is tight or does not fit: what the run does as it is, and what the person can say instead. */
function waysLine(input, first, cheaper, counters, basis, now, fableFull) {
  const { all: week, credits } = counters;
  const parts = list(input.parts);
  // The parts that start before the wait, one after another, as `check` will look at them.
  let used = week.percent;
  const stop = parts.findIndex((p) => {
    const takes = takesOf(p, basis, counters, now, fableFull);
    if (isShort(takes, { percent: used }, credits) || (credits && used >= FULL)) return true;
    used += takes.mid;
    return false;
  });
  const on = wakeOf(week);
  const asIs = first.week.total.mid > 100 ? `I do what fits each week and go on alone after each reset, the next one ${on}`
    : stop > 0 ? `I do what fits (up to ${parts[stop - 1].id}, more or less) and go on alone ${on}`
      : stop < 0 ? `I go on, and what does not fit I finish alone ${on}`
        : credits ? `${parts[0].id} waits for the reset, and I start it alone ${on}` : `I start ${parts[0].id}, and if the limit cuts it I go on alone ${on}`;
  const fits = cheaper.find((v) => v.week.verdict === 'fits') ?? (first.week.verdict === 'no' ? cheaper.find((v) => v.week.verdict === 'tight') : null);
  const [mid, high] = first.week.over;
  const ways = [
    ...(fits ? [`«${fits.name}», which ${fits.week.verdict === 'fits' ? 'fits' : 'may fit'}`] : []),
    ...(credits ? [`«pay with credits», ${mid > 0 ? `about ${mid} USD (up to ${high})` : `up to ${high} USD`}`] : []),
    'a saved limit reset, if you have one: I cannot see it',
  ];
  return `As it is: ${asIs}. Or ${ways.join('; or ')}.`;
}

/** The proposal's estimate: see the head of this file. */
export function estimate(input, history, { now = Date.now() } = {}) {
  if (!isObj(input)) throw new UsageError('estimate reads { "parts", "finalReview", "versions", "usage" } from its standard input');
  checkTable(input);
  const parts = list(input.parts);
  const counters = countersOf(input.usage);
  const basis = basisOf(history);
  const fableFull = (counters?.fable?.percent ?? 0) >= 100;
  const table = weightOf(parts, { fableFull });
  const figure = (weight) => ({ weight: cents(weight.total), ...(basis.usdPerWeight === null ? { usd: null, week: null, fable: null, verdict: null } : spendOf(weight, basis, counters, now)) });
  const first = figure(table);
  const costOf = (v) => v.week?.share ?? v.weight;
  // Only the versions that save, each over the one before: on a plan whose week Fable is not in, taking a row off it adds.
  const cheaper = [];
  list(input.versions).forEach((v, n) => {
    const weight = weightOf(withVersion(parts, v), { fableFull });
    if (weight.total >= table.total) throw new UsageError(`cheaper version ${n + 1} is not cheaper than the table: it weighs ${cents(weight.total)}, and the table ${first.weight}`);
    const of = figure(weight);
    if (costOf(of) < costOf(cheaper.at(-1) ?? first)) cheaper.push({ name: `cheaper ${cheaper.length + 1}`, what: v.what, loses: v.loses, rows: rowsOf(parts, v), savesPercent: Math.round(100 * (1 - weight.total / table.total)), ...of });
  });
  const said = (v) => ({ usd: v.usd, week: v.week?.total ?? null, fable: v.fable?.total ?? null, verdict: v.verdict });
  return {
    block: [
      lineFor(input, first, table, counters, basis),
      ...(cheaper.length ? cheaper.map((v, n) => versionLine(v, n, first)) : ['No cheaper version: it would lose what the parts need, or save nothing.']),
      ...(first.week && first.week.verdict !== 'fits' ? [waysLine(input, first, cheaper, counters, basis, now, fableFull)] : []),
    ],
    basis,
    versions: [{ name: 'recommended', ...first }, ...cheaper.map(({ rows, ...v }) => v)],
    spend: {
      at: nowIso(new Date(now)),
      plan: counters?.plan ?? null,
      basis: { runs: basis.runs, usdPerWeight: basis.usdPerWeight, rest: basis.rest, pace: basis.pace },
      estimate: said(first),
      counters: { all: counters?.all ?? null, fable: counters?.fable ?? null },
      versions: cheaper.map((v) => ({ name: v.name, parts: v.rows, estimate: said(v) })),
      accept: null,
      parts: {},
      warnedAt: {},
      notes: notesOf(input, table, counters, basis),
    },
  };
}

// ---------------------------------------------------------------- the part change

/**
 * How many times over the launch's figure the next part is taken, from what the ended ones spent and were said to. It
 * only rises: the first half of a run spends less for its weight than the rest (18 of 21 runs).
 */
export const correctionOf = (real, said) => (said > 0 ? Math.max(1, Math.round((real / said) * 100) / 100) : 1);

/**
 * Whether the next part fits in what the week's counter has left. Pure: `state` holds the rows, the sizes and `spend`,
 * with what each part spent; `answer` is get_usage's. Prints `do`: "nothing", it starts, or "wait", for the reset.
 */
export function check(state, answer, { now = Date.now() } = {}) {
  const spend = isObj(state.spend) ? state.spend : null;
  const counters = countersOf(answer);
  const [week, fable, credits] = [counters?.all ?? null, counters?.fable ?? null, counters?.credits === true];
  const parts = list(state.parts);
  // The launch has its first part `working` before its session starts.
  const next = parts.find((p) => !p.status || p.status === 'pending' || (p.status === 'working' && !p.startedAt)) ?? null;
  const out = { do: 'nothing', why: null, next: next?.id ?? null, takes: null, correction: null, counters: counters && { plan: counters.plan, all: week, fable, credits }, set: {} };
  if (!spend) return { ...out, why: 'the state has no "spend": a run proposed before 0.8, or with no estimate' };

  if (spend.basis?.usdPerWeight > 0 && next) {
    const done = parts.filter((p) => p.status === 'done' && spend.parts?.[p.id]?.usd > 0);
    out.correction = correctionOf(sum(done.map((p) => spend.parts[p.id].usd)), (weightOf(done)?.total ?? 0) * spend.basis.usdPerWeight);
    out.takes = takesOf(next, { ...spend.basis, usdPerWeight: spend.basis.usdPerWeight * out.correction }, counters, now, fable?.percent >= 100);
  }
  const resetOf = (counter) => counter.resetsAt ?? 'unknown';
  // Their «go on» is for the reset of the wait it answered, the one the push named.
  let accept = spend.accept ?? null;
  if (accept === 'limit' && week && spend.warnedAt?.all !== resetOf(week)) out.set['spend.accept'] = accept = null;
  const short = week !== null && isShort(out.takes, week, credits);
  const left = week && Math.max(0, 100 - week.percent);
  if (!next) out.why = 'nothing is left to start';
  else if (!week) out.why = "the week's counter could not be read";
  else if (accept === 'credits' || (accept === 'limit' && !credits)) out.why = accept === 'credits' ? 'the person chose to pay with credits' : 'the person said to go on until the limit';
  else if (short || (credits && week.percent >= FULL)) {
    out.do = 'wait';
    out.why = `${short ? `part ${next.id} takes ${out.takes.mid} % of the week, up to ${out.takes.high} %, and ${left} % is left` : `the week is at ${week.percent} %`}${credits ? ', and nobody chose to pay with credits' : ''}`;
    out.resumeAt = week.resetsAt;
  } else if (!out.takes) out.why = spend.basis?.usdPerWeight > 0 ? 'no figure for this plan' : 'no earlier run to estimate with';
  else out.why = out.takes.mid > left || (credits && out.takes.high > left) ? `the week has just started: part ${next.id} would fit no better after another reset` : `part ${next.id} fits: ${out.takes.mid} % of the week, and ${left} % is left`;

  // One push for each counter and each reset (12), at 90 %; a wait always says itself, and what happens next.
  const alone = week?.resetsAt && rowDelegated(state, USAGE_LIMIT_WAKE);
  const push = [];
  if (out.do === 'wait') {
    const then = alone ? `I start it alone after the reset, ${wakeOf(week)}, with the app open.` : `It waits for your «go on» after the reset${week.resetsAt ? `, on ${local(week.resetsAt)}` : ''}.`;
    push.push(['all', `Your week is at ${week.percent} %, and part ${next.id} ${credits ? 'might go past the limit, which your credits would pay' : 'does not fit in what is left'}. ${then} Say ${credits ? '«go on, and pay with credits»' : '«go on»'} to start it now.`]);
  } else if (week?.percent >= FULL && spend.warnedAt?.all !== resetOf(week)) {
    push.push(['all', `Your week is at ${week.percent} %. The run goes on${accept === 'credits' ? ', and past the limit it spends your credits, as you chose' : `; if the limit stops it, ${alone ? `I pick it up alone ${wakeOf(week)}` : 'it waits for your «go on» after the reset'}`}.`]);
  }
  if (fable?.percent >= FULL && spend.warnedAt?.fable !== resetOf(fable) && parts.some((p) => p.status !== 'done' && ROLES.some((r) => familyOf(p[r]?.model) === 'fable'))) push.push(['fable', `Fable is at ${fable.percent} %: at 100 %, its rows run on their reserve, and the run goes on.`]);
  for (const [k] of push) out.set[`spend.warnedAt.${k}`] = resetOf(counters[k]);
  if (push.length) out.push = push.map(([, text]) => text);
  return out;
}

/** What a part spent, from its transcripts alone and its declared rounds. */
export function spentBy(state, part, opts) {
  const u = usage(state, { ...opts, only: part });
  if (u.partsWithoutTranscript.includes(part)) return null;
  return { usd: cents(partCost(u, part)), fableUsd: cents(partCost(u, part, 'fable')) };
}

// ---------------------------------------------------------------- the command line

const USAGE = 'usage: node spend.mjs estimate <runsDir> [--projects <dir>] [--dry-run] < {"parts","finalReview","versions","usage"}\n       node spend.mjs check <runDir>/state.json [--part <id> [--reviewer-usage "<the result\'s line>"]] [--projects <dir>] [--coordinator-title <title> ...] < get_usage\'s answer';

function readInput() {
  const text = fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '');
  if (!text.trim()) return null;
  try { return JSON.parse(text); } catch (e) { throw new UsageError(`the standard input is not JSON: ${e.message}\n${USAGE}`); }
}

export function main(argv) {
  try {
    const [command, target, ...rest] = argv;
    if (!['estimate', 'check'].includes(command) || !target || target.startsWith('--')) throw new UsageError(USAGE);
    const opts = { projects: path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects'), coordinatorTitles: [] };
    let [part, dry, declared] = [null, false, null];
    for (let i = 0; i < rest.length; i += 1) {
      const k = rest[i];
      if (k === '--dry-run' && command === 'estimate') { dry = true; continue; }
      const v = rest[i += 1];
      if (v === undefined) throw new UsageError(`${k} needs a value\n${USAGE}`);
      if (k === '--projects') opts.projects = v;
      else if (k === '--part' && command === 'check') part = v;
      else if (k === '--reviewer-usage' && command === 'check') declared = parseReviewerUsage(v);
      else if (k === '--coordinator-title' && command === 'check') opts.coordinatorTitles.push(v);
      else throw new UsageError(`unknown option ${k}\n${USAGE}`);
    }
    const input = readInput();
    let out;
    if (command === 'estimate') {
      const history = readHistory(target);
      const added = missingLines(target, { projects: opts.projects, history });
      if (!dry) for (const l of added) writeLine(target, l);
      out = estimate(input, [...history, ...added].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)));
    } else {
      if (!fs.existsSync(target)) throw new UsageError(`${target} does not exist`);
      const state = JSON.parse(readText(target));
      let spent;
      if (part !== null) {
        if (!list(state.parts).some((p) => p.id === part)) throw new UsageError(`--part ${part}: the run has no part ${part}`);
        // It has ended, whether the state says so yet or not: this answer goes in the STATE that does.
        state.parts = state.parts.map((p) => (p.id === part ? { ...p, status: 'done', ...(declared ? { reviewerUsage: declared } : {}) } : p));
        if (isObj(state.spend)) {
          spent = spentBy(state, part, opts);
          if (spent) state.spend = { ...state.spend, parts: { ...state.spend.parts, [part]: spent } };
        }
      }
      out = check(state, input);
      // Whole: a part's id may hold a dot, which a path of `set` would split.
      if (spent) out.set['spend.parts'] = state.spend.parts;
      else if (spent === null) out.notMeasured = `part ${part}'s transcript was not found: its spend is not in the correction`;
    }
    process.stdout.write(`${JSON.stringify(out, null, 1)}\n`);
    return 0;
  } catch (e) {
    const said = e instanceof UsageError || e instanceof StateError;
    process.stderr.write(`${said ? e.message : e.stack || e}\n`);
    return said ? 2 : 1;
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
