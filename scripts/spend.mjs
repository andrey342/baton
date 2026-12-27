#!/usr/bin/env node
// What a run will spend of the account's weekly limit, before it starts and while it runs (22, D-115).
//
//   node spend.mjs estimate <runsDir> [--projects <dir>] [--dry-run] < { "parts", "finalReview", "versions", "usage", "wake" }
//   node spend.mjs check <runDir>/state.json < get_usage's answer
//
// `estimate` reads the table (its parts with `size` and rows), the cheaper versions (`[{ "what", "loses", "parts":
// { "B": { "implementer": { "model", "effort" } } } }]`: what it changes, what it may lose as a sentence, and only the
// rows it changes), get_usage's answer and `wake`, false when nothing will take the run up after a reset. It prints
// `block`, what the person reads, a line each, in English, for the coordinator to put in their language with these
// figures; `versions`, what each one spends; and `spend`, the state's field, with the cheaper versions worth showing:
// their rows, whole, and their `estimate`.
//
// `check`, before a part's start, compares its estimate with what the week's counter has left, which other chats fill
// too: it starts, or it waits for the reset. It writes nothing: `set` in what it prints goes in the next STATE.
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
import { USAGE_LIMIT_WAKE, finalReviewSince, needsFinalReview, nowIso, rowDelegated } from './state.mjs';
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
/** The counter that warns. */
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
 * a fifth of the reviewer's and the Critic's), and that of Sonnet and Haiku. With `reserve`, a row on Fable counts as its
 * reserve, which runs. A Critic with a condition counts whole. Null when a row has no figure.
 */
export function weightOf(parts, { reserve = false } = {}) {
  let [total, fable, small] = [0, 0, 0];
  for (const p of parts) {
    const size = SIZES[p.size] ?? SIZE_UNKNOWN;
    for (const role of ROLES) {
      let row = p[role];
      if (!isObj(row)) continue;
      if (reserve && familyOf(row.model) === 'fable' && isObj(row.reserve)) row = row.reserve;
      const f = factorOf(row, p.size);
      if (f === null) return null;
      const w = size * f * (role === 'implementer' ? 1 : READER);
      total += w;
      if (familyOf(row.model) === 'fable') fable += w;
      if (['sonnet', 'haiku'].includes(familyOf(row.model))) small += w;
    }
  }
  return { total, fable, small };
}

// ---------------------------------------------------------------- the account

/**
 * get_usage's answer: the plan, the week's counter and Fable's, whether it has a 5-hour limit (by its plan, or by a window
 * of the answer), and whether credits pay what passes the limit; null when it was not read. A counter whose reset is past is one of the week before: the new one is empty.
 */
export function countersOf(answer, now = 0) {
  const plan = isObj(answer?.plan) ? answer.plan : null;
  if (!plan || plan.status !== 'ok') return null;
  const of = (re) => {
    const w = list(plan.windows).find((x) => /^weekly\b/i.test(x.label) && re.test(x.label));
    if (!w || !Number.isFinite(w.percentUsed)) return null;
    // The app gives one same reset as 20:59:59.893 and as 21:00:00.000: to the minute, the two are one.
    const at = Math.round(Date.parse(w.resetsAt) / 60_000) * 60_000;
    if (at <= now) return { percent: 0, resetsAt: null };
    return { percent: w.percentUsed, resetsAt: Number.isNaN(at) ? null : nowIso(new Date(at)) };
  };
  const name = Object.keys(WEEK).find((k) => k.toLowerCase() === String(plan.plan ?? '').trim().toLowerCase());
  return { plan: name ?? (typeof plan.plan === 'string' ? plan.plan : null), known: name !== undefined, all: of(/all models/i), fable: of(/fable/i), fiveHours: FIVE_HOURS.includes(name) || list(plan.windows).some((x) => /\b(5|five)[- ]?h/i.test(x?.label)), credits: plan.extraUsage?.enabled ?? null };
}

/** Whether Fable's rows run on their reserve: its own limit is full, or the plan does not include it, and nobody chose to pay. */
const onReserve = (counters, pays = false) => !pays && (counters?.fable?.percent >= 100 || outside(counters));
const outside = (counters) => counters?.known === true && WEEK[counters.plan].fable === null;

const onFable = (part) => ROLES.some((r) => familyOf(part[r]?.model) === 'fable');
const onFinal = ({ finalReview }) => [finalReview, finalReview?.firstRound].some((r) => familyOf(r?.model) === 'fable');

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
 * the limit before that reset, by the estimate and by its high end.
 */
function against(total, rate, counter, pace, now, outsideShare = 0) {
  const per = rate * (now < Date.parse(PROMOTION.until) ? PROMOTION.share : 1);
  const before = counter.resetsAt === null ? total : Math.min(total, pace * Math.max(0, (Date.parse(counter.resetsAt) - now) / HOUR));
  const free = Math.max(0, 100 - counter.percent);
  const halves = [[before, free], [total - before, 100]].filter(([usd]) => usd > 0);
  return {
    total: rangeOf(total * per),
    share: total * per,
    before: rangeOf(before * per),
    after: Math.round((total - before) * per),
    free,
    verdict: worst(['fits', ...halves.map(([usd, room]) => verdictOf(rangeOf(usd * per), room))]),
    over: [1, MARGIN[1]].map((times) => Math.round(before * outsideShare * times + (Math.max(0, (before * times - free / per) * (1 - outsideShare)) || 0))),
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
  if (counters.all) out.week = against(total, rate, counters.all, basis.pace, now, f.fable === null ? fable / total : 0);
  if (counters.fable && f.fableOwn !== null && fable > 0) out.fable = against(total, fable / f.fableOwn / total, counters.fable, basis.pace, now);
  // Too few runs behind it: never surely. Fable's own limit, alone, stops nothing: its rows go to their reserve.
  if (out.week) out.verdict = out.week.verdict === 'fits' && basis.runs < ENOUGH_RUNS ? 'tight' : out.week.verdict;
  return out;
}

/** What one part takes of the week before its reset, with its range; null when it has no figure. */
function takesOf(part, basis, counters, now, reserve) {
  const weight = weightOf([part], { reserve });
  return weight && counters?.all ? spendOf(weight, basis, counters, now).week?.before ?? null : null;
}
/** Credits not known are not credits off: until a reading says so, they may pay (final review, F-4). */
const mayPay = (credits) => credits !== false;
/** Whether a part waits for the reset: its middle does not fit, or its high end where credits nobody chose may pay. Never at a counter just emptied: each week starts a part. */
const isShort = (takes, week, credits) => takes !== null && week.percent > EMPTIED && takes[mayPay(credits) ? 'high' : 'mid'] > 100 - week.percent;
/** Nothing is left of the week, and credits may pay: a part does not fit, with a figure for it or without (critic of 0.8, F-1). */
const isSpent = (counters) => counters?.all?.percent >= 100 && mayPay(counters.credits);
/** What paying with credits costs until the reset, with every row on Fable staying there. */
const overOf = (parts, counters, basis, now) => spendOf(weightOf(parts, { reserve: onReserve(counters, true) }), basis, counters, now).week.over;
const moneyOf = ([mid, high], counters, parts) => {
  const apart = [...(counters.fiveHours ? ['the 5-hour limit'] : []), ...(!outside(counters) && parts.some(onFable) ? ["Fable's own"] : [])];
  return `${mid > 0 ? `about ${mid} USD (up to ${high})` : `up to ${Math.max(1, high)} USD`}${apart.length ? `, what goes past ${apart.join(' or ')} apart` : ''}`;
};
/** The plans that always have a 5-hour limit, which nothing here counts; with credits on it charges, as the week's does. */
const FIVE_HOURS = ['Pro', 'Max'];
const ifOn = (credits) => (credits ? '' : ', if they are on');
/** What may be charged, said before it is. `held`: whether `check` keeps a part back that may not fit. */
const chargedOf = (credits, held = false) => (credits ? `Your credits are on: ${held ? 'a part starts only if what it may take fits your week, but ' : ''}past any limit, whatever is at work is charged, a fix, the final review and the close too; turned off in your account (Settings › Usage), nothing is.`
  : 'I could not read whether your credits are on: if they are, whatever the run does past a limit is charged.');
/** Whether the final review of what is delivered has run: the run is past it, or one ended after its last part (final review 3, F-2). */
function reviewed(state) {
  const ends = list(state.parts).map((p) => p.doneAt).filter((at) => typeof at === 'string').sort((a, b) => Date.parse(b) - Date.parse(a));
  return state.status === 'delivered' || state.closing?.phase === 'steps' || (ends.length > 0 && finalReviewSince(state, ends[0]));
}
/** Fable's own limit stops nothing with credits on: the round that crosses it is charged, and the reserve is for the next. */
const crossedOf = (credits) => (mayPay(credits) ? `; the round that crosses it is charged to your credits${ifOn(credits)}` : '');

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
const partCost = (u, id) => sum(PART_ROLES.map((r) => u.parts[id]?.[r]?.usd ?? 0));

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
const wakeOf = (week) => `on ${local(week.resetsAt, 5)}`;
/** With no wake, or no reset to set it for, the run is taken up by the person. */
const handOf = (week) => `your «go on» after the reset${week.resetsAt ? `, on ${local(week.resetsAt)}` : ''}`;
const ends = (s) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/** What becomes of the rows on Fable where it cannot run: their reserve, or, where the person refused one, the question of start.md. */
function offFable({ parts, finalReview }) {
  const rows = [...list(parts).flatMap((p) => ROLES.map((r) => [`part ${p.id}`, p[r]])), ['the final review', finalReview], ['the final review', finalReview?.firstRound]].filter(([, row]) => familyOf(row?.model) === 'fable');
  const none = [...new Set(rows.filter(([, row]) => !isObj(row.reserve)).map(([where]) => where))];
  return [...(rows.some(([, row]) => isObj(row.reserve)) ? ['its rows run on their reserve'] : []), ...(none.length ? [`I stop and ask you at ${none.join(' and ')}, with no reserve`] : [])].join(', and ');
}

/** What may happen to the rows on Fable, in one sentence at most. */
function fableOf(input, s, counters, basis) {
  const { fable } = weightOf(list(input.parts));
  if (!counters || (fable <= 0 && !(outside(counters) && onFinal(input)))) return '';
  const paid = fable > 0 && basis.usdPerWeight ? `, about ${Math.round(fable * basis.usdPerWeight)} USD` : '';
  if (outside(counters)) return ` ${counters.plan} does not include Fable: ${offFable(input)}${mayPay(counters.credits) ? `, unless you pay with credits${paid}` : ''}.`;
  if (counters.fable?.percent >= 100) return ` Fable's limit is at ${counters.fable.percent} %: ${offFable(input)}.`;
  const crossed = crossedOf(counters.credits);
  if (s.fable) return s.fable.verdict === 'fits' ? '' : ` Fable's own limit ${s.fable.verdict === 'no' ? 'does' : 'may'} not reach: then ${offFable(input)}${crossed}.`;
  // With no figure for its share, its meter alone says whether its rows may meet the limit.
  if (!counters.fable) return ` Fable's meter was not given: if it fills, ${offFable(input)}${crossed}.`;
  return counters.fable.percent <= 40 ? '' : ` Fable's limit is at ${counters.fable.percent} %: at 100 % ${offFable(input)}${crossed}.`;
}

/** Whether the run may cost money. */
function creditsOf(input, counters, basis) {
  const credits = counters?.credits ?? null;
  if (!mayPay(credits)) return ' Your credits are off: nothing is charged.';
  if (!credits) return ` ${chargedOf(credits)}`;
  // A part whose high end no week has room for, once the promotion is over, starts all the same, and so does one with no figure.
  const empty = { ...counters, all: counters.all && { percent: EMPTIED, resetsAt: null } };
  const held = basis.usdPerWeight !== null && list(input.parts).every((p) => takesOf(p, basis, empty, Infinity, onReserve(counters))?.high <= 100 - EMPTIED);
  return ` ${chargedOf(credits, held)}`;
}

const fiveHours = (credits) => (credits ? ' The 5-hour limit is not in the count: past it, your credits pay.'
  : ` The 5-hour limit, not in the count, may pause it on the way${mayPay(credits) ? ', or spend your credits, if they are on' : ''}.`);

/** How long the parts work, by the pace: what the run waits for is not in it. */
function hoursLine({ usd }, { pace }) {
  const [low, mid, high] = [usd.low, usd.mid, usd.high].map((x) => x / pace);
  if (high < 1) return 'Under an hour of work, without the stops and the waits.';
  const about = Math.max(1, Math.round(mid));
  return `About ${about} hour${about > 1 ? 's' : ''} of work (${Math.max(1, Math.floor(low))} to ${Math.ceil(high)}), without the stops and the waits.`;
}

/** The spend's line of the block. */
function lineFor(input, s, weight, counters, basis) {
  const { all = null, fable = null } = counters ?? {};
  const f = counters?.known ? WEEK[counters.plan] : null;
  const review = onFinal(input) && !outside(counters) ? ', plus the final review on Fable, which is not measured' : '';
  const at = all ? ` You are at ${all.percent} % of the week${s.fable ? ` and ${fable.percent} % of Fable's` : ''}; ${all.resetsAt ? `${s.fable && fable.resetsAt === all.resetsAt ? 'they reset' : 'it resets'} on ${local(all.resetsAt)}` : 'the reset was not given'}.` : '';
  const end = `${fableOf(input, s, counters, basis)}${counters?.fiveHours ? fiveHours(counters.credits) : ''}${creditsOf(input, counters, basis)}`;
  if (basis.usdPerWeight === null) return `Spend: with no earlier run in this repo, it cannot be estimated${review}.${at}${end}`;
  const few = basis.runs < ENOUGH_RUNS ? `there ${basis.runs > 1 ? 'are' : 'is'} only ${basis.runs} run${basis.runs > 1 ? 's' : ''} to estimate it by` : null;
  if (!s.week) return `Spend: about ${s.usd.mid} USD at the API price (3 times in 4, between ${s.usd.low} and ${s.usd.high})${review}${few ? `; ${few}` : ''}; its per cent of your week is not known.${isSpent(counters) ? at : ''}${end}`;
  const { total, before, after, free, verdict } = s.week;
  // The figure nobody measured is the one that says so: the plan's, that of a table mostly on Sonnet or Haiku, or Fable's.
  const guess = (on) => (on ? ' (estimated)' : '');
  const guessed = s.fableUsd > 0 && f.estimated.includes('fable');
  const own = s.fable ? ` and ${s.fable.total.mid} %${guess(guessed)} of Fable's limit${s.fable.verdict === 'fits' ? '' : ` (between ${s.fable.total.low} and ${s.fable.total.high})`}` : '';
  const long = total.mid > 100;
  // Beside a sum over 100 %, «It fits» needs it too.
  const split = (verdict !== 'fits' || total.high > free) && !long && before.mid > 0 && after > 0 ? ` Before the reset, ${before.mid} %, with ${free} % left; the rest, in the new week.` : '';
  const weeks = Math.ceil((total.mid - free) / 100);
  const says = long ? `It is more than a week of your limit: this one and about ${weeks} more, going on after each reset`
    : { fits: few ? 'It seems to fit' : 'It fits', tight: 'It is tight: it may not fit', no: 'It does not fit' }[verdict];
  return `Spend: about ${total.mid} %${guess(f.estimated.includes('opus') || weight.small > weight.total / 2 || (guessed && !s.fable))} of your week on ${counters.plan} (3 times in 4, between ${total.low} and ${total.high})${own}${review}, other chats not counted.${at}${split} ${says}${few ? `; ${few}` : ''}.${end}`;
}

/** A cheaper version's line: what it changes, what is left of the figure, what it may lose, and whether it fits where the table does not. */
function versionLine(v, n, first) {
  let takes = `${v.savesPercent} % less than the table`;
  if (v.week) {
    const same = v.week.total.mid === first.week.total.mid;
    takes = same ? 'almost the same of your week' : `${v.week.total.mid} % of your week${n ? '' : ` instead of ${first.week.total.mid}`}`;
    if (first.fable && v.fable?.total.mid !== first.fable.total.mid) takes += v.fable ? ` and ${v.fable.total.mid} % of Fable's limit` : ", without using Fable's limit";
  }
  const [table, own] = [first.week?.verdict, v.week?.verdict];
  const room = !table || table === 'fits' || own === 'fits' ? '' : own === 'no' ? '; it does not fit either' : `; it may ${table === 'no' ? 'fit' : 'not fit either'}`;
  return `${v.name[0].toUpperCase()}${v.name.slice(1)} · ${v.what}: ${takes}${room}. ${ends(v.loses)}`;
}

/** The app gives one same reset a moment apart, and the coordinator writes it as it read it. */
const sameReset = (a, b) => a === b || Math.abs(Date.parse(a) - Date.parse(b)) < 60_000;

/** The first part that waits when they start one after another, at the pace; -1 when none does before the reset. */
function firstWait(parts, basis, counters, now, reserve) {
  const week = { ...counters.all };
  let at = now;
  return parts.findIndex((p) => {
    if (week.resetsAt !== null && at >= Date.parse(week.resetsAt)) return false;
    const takes = takesOf(p, basis, { ...counters, all: week }, at, reserve);
    if (isShort(takes, week, counters.credits)) return true;
    week.percent += takes.mid;
    at += (spendOf(weightOf([p], { reserve }), basis, counters, at).usd.mid / basis.pace) * HOUR;
    return false;
  });
}

/** When it is tight or does not fit: what the run does as it is, and what the person can say instead. */
function waysLine(input, first, cheaper, counters, basis, now) {
  const { all: week, credits } = counters;
  const parts = list(input.parts);
  const reserve = onReserve(counters);
  // With no figure it is written only where nothing is left: the first part waits.
  const over = first.week && overOf(parts, counters, basis, now);
  const stop = first.week ? firstWait(parts, basis, counters, now, reserve) : 0;
  const alone = input.wake !== false && week.resetsAt !== null;
  // The script does not know the plan's stops, so it promises no end.
  const then = alone ? `go on by myself ${wakeOf(week)}, up to the next stop, if any` : `wait for ${handOf(week)}`;
  const A = parts[0].id;
  const each = first.week?.total.mid > 100 ? `I do what fits each week and ${alone ? 'go on by myself' : 'wait for your «go on»'} after each reset` : null;
  // The first part held back is said first, however long the run (review r3, F-2).
  const asIs = stop === 0 && mayPay(credits) ? `${A} waits for ${alone ? `the reset, and I start it by myself ${wakeOf(week)}` : handOf(week)}${each ? `; from there ${each}` : ''}`
    : each ? `${each}${alone ? `, the next one ${wakeOf(week)}` : ''}`
      : stop > 0 ? `I do what fits (up to ${parts[stop - 1].id}, more or less) and ${then}`
        : stop < 0 ? `I start, and if something does not fit, I ${then}`
          : `I start ${A}, and if the limit cuts it I ${then}`;
  const fits = cheaper.find((v) => v.week?.verdict === 'fits') ?? (first.week?.verdict === 'no' ? cheaper.find((v) => v.week.verdict === 'tight') : null);
  const ways = [
    ...(fits ? [`«${fits.name}», which ${fits.week.verdict === 'fits' ? 'fits' : 'may fit'}`] : []),
    ...(mayPay(credits) && (!over || over[1] > 0) ? [`«pay with credits»${credits ? '' : `${ifOn(credits)},`} until that reset${over ? `, ${moneyOf(over, counters, parts)}` : ''}`] : []),
    'a saved limit reset, if you have one: I cannot see it',
  ];
  return `As it is: ${asIs}. Or ${ways.join('; or ')}.`;
}

/** The proposal's estimate: see the head of this file. */
export function estimate(input, history, { now = Date.now() } = {}) {
  if (!isObj(input)) throw new UsageError('estimate reads { "parts", "finalReview", "versions", "usage", "wake" } from its standard input');
  checkTable(input);
  const parts = list(input.parts);
  const counters = countersOf(input.usage, now);
  const basis = basisOf(history);
  const reserve = onReserve(counters);
  const table = weightOf(parts, { reserve });
  const figure = (weight) => ({ weight: cents(weight.total), ...(basis.usdPerWeight === null ? { usd: null, week: null, fable: null, verdict: null } : spendOf(weight, basis, counters, now)) });
  const first = figure(table);
  const costOf = (v) => v.week?.share ?? v.weight;
  // Only the versions that save, each over the one before: where Fable's rows run on their reserve, taking one off it saves nothing.
  // Where the table fits, one that saves less than a point of the week is no choice: the next, which is on top of it, says its change too.
  const cheaper = [];
  let small = null;
  list(input.versions).forEach((v, n) => {
    const weight = weightOf(withVersion(parts, v), { reserve });
    if (weight.total >= table.total && weightOf(withVersion(parts, v)).total >= weightOf(parts).total) throw new UsageError(`cheaper version ${n + 1} is not cheaper than the table: it weighs ${cents(weight.total)}, and the table ${first.weight}`);
    const of = figure(weight);
    const saves = costOf(cheaper.at(-1) ?? first) - costOf(of);
    if (saves <= 0) return;
    const said = small ? { what: `${small.what}; ${v.what}`, loses: `${ends(small.loses)} ${v.loses}` } : { what: v.what, loses: v.loses };
    small = first.week?.verdict === 'fits' && saves < 1 ? said : null;
    if (!small) cheaper.push({ name: 'the cheaper one', ...said, rows: rowsOf(parts, v), savesPercent: Math.round(100 * (1 - weight.total / table.total)), ...of });
  });
  if (cheaper.length > 1) cheaper.forEach((v, n) => { v.name = `cheaper ${n + 1}`; });
  const said = (v) => ({ usd: v.usd, week: v.week?.total ?? null, fable: v.fable?.total ?? null, verdict: v.verdict });
  return {
    block: [
      lineFor(input, first, table, counters, basis),
      ...(first.usd ? [hoursLine(first, basis)] : []),
      ...(cheaper.length ? cheaper.map((v, n) => versionLine(v, n, first)) : ['I would recommend no cheaper version: it would lose what the parts need, or save too little.']),
      ...((first.week ? first.week.verdict !== 'fits' : isSpent(counters)) ? [waysLine(input, first, cheaper, counters, basis, now)] : []),
    ],
    basis,
    versions: [{ name: 'recommended', ...first }, ...cheaper.map(({ rows, ...v }) => v)],
    spend: {
      at: nowIso(new Date(now)),
      plan: counters?.plan ?? null,
      basis,
      estimate: said(first),
      counters: { all: counters?.all ?? null, fable: counters?.fable ?? null, credits: counters?.credits ?? null },
      versions: cheaper.map((v) => ({ name: v.name, parts: v.rows, estimate: said(v) })),
      accept: null,
      warnedAt: {},
    },
  };
}

// ---------------------------------------------------------------- a part's start

/**
 * Whether the next part fits in what the week's counter has left. Pure: `state` holds the rows, the sizes and `spend`;
 * `answer` is get_usage's. Prints `do`: "nothing", it starts, or "wait", for the reset; and `reserve`, true when its rows
 * on Fable go on their reserve: its meter is full, or the plan does not include it and nobody chose to pay. What may be
 * charged and nobody was told goes in a push.
 */
export function check(before, answer, { now = Date.now() } = {}) {
  // The part that has just ended is still `working` where its `done` goes in one STATE with the `next` (start.md): it counts as done, now.
  const state = { ...before, parts: list(before.parts).map((p) => (p.status === 'working' && p.startedAt ? { ...p, status: 'done', doneAt: nowIso(new Date(now)) } : p)) };
  const spend = isObj(state.spend) ? state.spend : null;
  const counters = countersOf(answer, now);
  const { parts } = state;
  // A launch has its first part `working` before its session starts; at a part's change the next one is still pending.
  const next = parts.find((p) => !p.status || p.status === 'pending' || (p.status === 'working' && !p.startedAt)) ?? null;
  const out = { do: 'nothing', why: null, next: next?.id ?? null, takes: null, counters: null, set: {} };
  // What this reading says of the credits, or what the last one did.
  const [read, told] = [counters?.credits ?? null, spend?.counters?.credits ?? null];
  const credits = read ?? told;
  const pay = mayPay(credits);
  if (!spend) return { ...out, why: 'the state has no "spend": a run proposed before 0.8, or with no estimate', ...(pay ? { push: [chargedOf(credits)] } : {}) };
  const [week, fable] = [counters?.all ?? null, counters?.fable ?? null];
  // A reading with no reset: the one the run already knows, while it is ahead.
  const wake = state.scheduledWake?.status === 'scheduled' && state.scheduledWake.early ? state.scheduledWake.resumeAt : null;
  if (week?.percent > 0 && week.resetsAt === null) week.resetsAt = [wake, spend.counters?.all?.resetsAt].find((t) => Date.parse(t) > now) ?? null;
  out.counters = counters && { plan: counters.plan, all: week, fable, credits };

  // Their word is for the reset it was said for, and up to the part they named (`accept.until`), if any.
  const reached = isObj(spend.accept) && parts.some((p) => p.id === spend.accept.until && p.status === 'done');
  const holds = (a) => (week ? sameReset(a.resetsAt, week.resetsAt) : Date.parse(a.resetsAt) > now);
  const said = isObj(spend.accept) && !reached && holds(spend.accept) ? spend.accept.word : null;
  const pays = pay && said === 'credits';
  if (isObj(spend.accept) && week && !said) out.set['spend.accept'] = null;
  if (read !== null && read !== told) out.set['spend.counters.credits'] = read;
  const reserve = onReserve(counters, pays);
  const over = !next && reviewed(state);
  // None runs with no row for it, nor in a delivery that publishes nothing.
  const review = !over && isObj(state.finalReview) && needsFinalReview(state);

  const figure = spend.basis?.usdPerWeight > 0;
  const spent = week?.percent >= 100;
  let fix = false;
  if (figure && next) out.takes = takesOf(next, spend.basis, counters, now, reserve);
  const left = week && Math.max(0, 100 - week.percent);
  if (!next) out.why = 'nothing is left to start';
  else if (!week) out.why = "the week's counter could not be read";
  else if (said && (pays || !pay)) out.why = pays ? 'the person chose to pay with credits until this reset' : 'the person said to go on until the limit';
  else if (!spent && !out.takes) out.why = figure ? 'no figure for this plan' : 'no earlier run to estimate with';
  else if (!spent && !isShort(out.takes, week, credits)) out.why = out.takes[pay ? 'high' : 'mid'] > left ? `the week has just started: part ${next.id} would fit no better after another reset` : `part ${next.id} fits: ${out.takes.mid} % of the week, and ${left} % is left`;
  else if (/^FIX-/.test(next.id)) { out.why = `part ${next.id} never waits: it is short, and the delivery waits for it`; fix = pay; }
  // The turn of a launch, an addendum's too, is the person's, the one that opens sessions, and with no credits the limit costs nothing.
  else if (!pay && next.status === 'working') out.why = `the launch starts part ${next.id} though it does not fit`;
  else {
    out.do = 'wait';
    out.why = `${out.takes ? `part ${next.id} takes ${out.takes.mid} % of the week, up to ${out.takes.high} %, and ${left} % is left` : `nothing is left of the week, and part ${next.id} has no figure`}${pay ? ', and nobody chose to pay with credits' : ''}`;
    out.resumeAt = week.resetsAt;
  }
  // Left for the start: the reset that ends a wait mostly empties both meters.
  if (reserve && out.do !== 'wait' && (next ? onFable(next) : review && onFinal(state))) out.reserve = true;

  // One push for each counter and each reset (12), at 90 %; a wait always says itself, and what happens next.
  const alone = week?.resetsAt && rowDelegated(state, USAGE_LIMIT_WAKE);
  const resetOf = (counter) => counter.resetsAt ?? 'unknown';
  const due = (k, counter) => counter?.percent >= FULL && spend.warnedAt?.[k] !== resetOf(counter);
  const push = {};
  const rest = review ? 'the final review, the delivery and the close go' : !over || state.delivery?.mode === 'merge' ? 'the delivery and the close go' : 'the close goes';
  const atWeek = `Your week is at ${week?.percent} %`;
  if (out.do === 'wait') {
    const then = alone ? `I start it by myself after the reset, ${wakeOf(week)}, if the app is open; if it was not, say «go on».` : `It waits for ${handOf(week)}.`;
    const undone = parts.filter((p) => p.status !== 'done');
    const cost = pay && out.takes && overOf(undone, counters, spend.basis, now);
    push.all = `${atWeek}, and part ${next.id} ${pay ? `${spent ? 'would' : 'might'} go past the limit, which your credits would pay${ifOn(credits)}` : 'does not fit in what is left'}. ${then} To start it now, say ${pay ? `«go on, and pay with credits»${cost ? `: until that reset, ${moneyOf(cost, counters, undone)}` : `, which holds until that reset; ${figure ? `what is left of the run is about ${spendOf(weightOf(undone), spend.basis, counters, now).usd.mid} USD at the API price` : 'I cannot estimate how much'}`}` : '«go on»: it spends what is left of your week, and nothing else waits until that reset'}.`;
  } else if (fix) {
    push.all = `${atWeek}, and ${next.id} starts all the same: it ${spent ? 'goes' : 'might go'} past the limit, which your credits would pay${ifOn(credits)}. To stop it, say «pause».`;
  } else if (due('all', week)) {
    const goes = !pay ? `The run goes on; if the limit stops it, ${alone ? `I pick it up by myself ${wakeOf(week)}, if the app is open` : `it waits for ${handOf(week)}`}.`
      : next ? `Part ${next.id} starts${spent ? ' past the limit, and' : '; if it goes past the limit,'} it spends your credits${ifOn(credits)}. To stop it, say «pause».`
        : `From here ${rest} on${spent ? ' past the limit, paid by' : ', and what goes past the limit spends'} your credits${ifOn(credits)}. To hold it, turn the credits off in the app: the limit then stops the run until the reset.`;
    push.all = `${atWeek}. ${goes}`;
  }
  // With no counter nothing can be held: said once, where money may go.
  if (!week && pay && !pays && !spend.warnedAt?.unread) {
    push.unread = `I could not read your limits, and ${next ? `part ${next.id} starts` : `${rest} on`}: past any limit, your credits pay${ifOn(credits)}. To stop it, say «pause».`;
    out.set['spend.warnedAt.unread'] = nowIso(new Date(now));
  }
  const full = fable?.percent >= 100;
  if (due('fable', fable) && !(full && out.do === 'wait') && parts.some((p) => p.status !== 'done' && onFable(p))) {
    const off = pays ? `its rows stay on it, and your credits pay${ifOn(credits)}, as you chose` : `${offFable({ ...state, parts: parts.filter((p) => p.status !== 'done') })}${full ? '' : crossedOf(credits)}`;
    push.fable = `Fable is at ${fable.percent} %: ${full ? '' : 'at 100 %, '}${off}.`;
  }
  // Turned on, or known to be, after the table said otherwise.
  if (read === true && told !== true && !pays) push.credits = chargedOf(true, figure);
  for (const k of ['all', 'fable'].filter((c) => push[c])) out.set[`spend.warnedAt.${k}`] = resetOf(counters[k]);
  if (Object.keys(push).length) out.push = Object.values(push);
  return out;
}

// ---------------------------------------------------------------- the command line

const USAGE = 'usage: node spend.mjs estimate <runsDir> [--projects <dir>] [--dry-run] < {"parts","finalReview","versions","usage","wake"}\n       node spend.mjs check <runDir>/state.json < get_usage\'s answer';

function readInput() {
  const text = fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '');
  if (!text.trim()) return null;
  try { return JSON.parse(text); } catch (e) { throw new UsageError(`the standard input is not JSON: ${e.message}\n${USAGE}`); }
}

export function main(argv) {
  try {
    const [command, target, ...rest] = argv;
    if (!['estimate', 'check'].includes(command) || !target || target.startsWith('--')) throw new UsageError(USAGE);
    let projects = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
    let dry = false;
    for (let i = 0; i < rest.length; i += 1) {
      if (command === 'estimate' && rest[i] === '--dry-run') dry = true;
      else if (command === 'estimate' && rest[i] === '--projects' && rest[i + 1] !== undefined) projects = rest[i += 1];
      else throw new UsageError(`unknown option ${rest[i]}, or with no value\n${USAGE}`);
    }
    const input = readInput();
    let out;
    if (command === 'estimate') {
      const history = readHistory(target);
      const added = missingLines(target, { projects, history });
      if (!dry) for (const l of added) writeLine(target, l);
      out = estimate(input, [...history, ...added].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)));
    } else {
      if (!fs.existsSync(target)) throw new UsageError(`${target} does not exist`);
      out = check(JSON.parse(readText(target)), input);
    }
    process.stdout.write(`${JSON.stringify(out, null, 1)}\n`);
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
