#!/usr/bin/env node
// What a run will spend of the account's weekly limit, before it starts and while it runs (22, D-115).
//
//   node spend.mjs estimate <runsDir> [--projects <dir>] [--dry-run]            < { "parts", "finalReview", "versions", "usage" }
//   node spend.mjs check <runDir>/state.json [--part <id> [--reviewer-usage "<the result's line>"]] [--projects <dir>] [--coordinator-title <title> ...]   < get_usage's answer
//
// `estimate` reads the table (its parts with `size` and rows), the cheaper versions (`[{ "name", "what", "loses",
// "parts": { "B": { "implementer": { "model", "effort" } } } }]`: what it changes and what it risks, in plain words, and
// only the rows it changes) and get_usage's answer, and prints what each one spends: USD, the per cent of the week and of
// Fable's own limit, each with its range, split at the week's reset, and a verdict. `block` is what the person reads, a
// line each, in English, for the coordinator to put in their language with these figures. `spend` is the state's field,
// as the proposal writes it, its `notes` what the person need not read; a version's `pick`, the `parts`
// (whole rows) and the `set` of the event that chooses it.
//
// `check`, at a part's change, adds what the part that ended spent, corrects what is left (never below what the launch
// said) and compares it with the counter, which other chats fill too. It decides nothing out of the state's `ifShort`,
// and writes nothing: `set` and `parts` in what it prints go in the coordinator's next STATE. --reviewer-usage gives the
// result's `reviewer_usage` when the state does not hold it yet: its rounds by `claude -p` are in no transcript.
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
import { StateError, nowIso, parseReviewerUsage } from './state.mjs';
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
/** The counter that warns, and that holds a part nobody approved to pay. */
export const FULL = 90;
/** A counter up to here has just been emptied: another reset would leave a part hardly more room. */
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
 * The share of a limit that some USD take, split at its reset: before it, what the pace gives time for, against what the
 * counter has left; after it, the rest against a limit at zero. `rate` is each USD's per cent at the normal rate.
 */
function against(total, rate, counter, pace, now) {
  if (total <= 0) return { total: rangeOf(0), verdict: 'fits', before: null, after: null };
  const hours = (t) => Math.max(0, (Date.parse(t) - now) / HOUR);
  const before = counter.resetsAt === null ? total : Math.min(total, pace * hours(counter.resetsAt));
  const cheap = Math.min(total, pace * hours(PROMOTION.until));
  // The first `cheap` USD of the run fall inside the promotion.
  const per = (from, to) => { const inside = Math.max(0, Math.min(to, cheap) - from); return rate * (to - from - inside * (1 - PROMOTION.share)); };
  const half = (p, free) => { const r = rangeOf(p); return { ...r, free, verdict: verdictOf(r, free) }; };
  const b = half(per(0, before), Math.max(0, 100 - counter.percent));
  const a = before < total ? half(per(before, total), 100) : null;
  return { total: rangeOf(per(0, total)), verdict: worst([b.verdict, a?.verdict]), before: before > 0 ? { ...b, usd: cents(before) } : null, after: a };
}

/** What parts of this weight spend: `basis` is `{ usdPerWeight, rest, pace, runs }`, `counters` what countersOf gives. */
export function spendOf(weight, basis, counters, now) {
  const { low, mid, high } = { low: MARGIN[0], mid: 1, high: MARGIN[1] };
  const parts = weight.total * basis.usdPerWeight;
  const total = parts * (1 + basis.rest);
  const fable = weight.fable * basis.usdPerWeight;
  const out = { usd: { low: Math.round(total * low), mid: Math.round(total * mid), high: Math.round(total * high) }, fableUsd: Math.round(fable), week: null, fable: null, verdict: null };
  const f = counters?.known ? WEEK[counters.plan] : null;
  if (!f) return out;
  // Fable's outside the plan is not of the week: only credits pay it.
  const rate = ((total - fable) / f.opus + (f.fable === null ? 0 : fable / f.fable)) / total;
  if (counters.all) out.week = against(total, rate, counters.all, basis.pace, now);
  if (counters.fable && f.fableOwn !== null && fable > 0) out.fable = against(total, fable / f.fableOwn / total, counters.fable, basis.pace, now);
  // Too few runs behind it: never surely.
  const sure = (v) => (v === 'fits' && basis.runs < ENOUGH_RUNS ? 'tight' : v);
  // Fable's own limit, alone, stops nothing: its rows go to their reserve.
  if (out.fable) Object.assign(out.fable, { short: { fits: null, tight: 'may not reach', no: 'does not reach' }[out.fable.verdict], verdict: sure(out.fable.verdict) });
  out.verdict = out.week ? sure(out.week.verdict) : null;
  return out;
}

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
export function withVersion(parts, version, keep = []) {
  return parts.map((p) => {
    const change = keep.includes(p.id) ? null : version?.parts?.[p.id];
    if (!isObj(change)) return p;
    const out = { ...p };
    for (const role of ROLES) {
      if (!isObj(change[role]) || !isObj(p[role])) continue;
      const row = { ...p[role], ...change[role] };
      if (familyOf(row.model) !== 'fable' && !isObj(change[role].reserve)) delete row.reserve;
      out[role] = row;
    }
    return out;
  });
}

/** The rows a version changes, whole, as `parts` of an event takes them: a row there takes the place of the state's, its skills and condition with it. */
function rowsOf(parts, version, why, keep = []) {
  const rows = withVersion(parts, version, keep);
  return Object.fromEntries(rows.filter((p, n) => p !== parts[n]).map((p) => [p.id, Object.fromEntries(ROLES.filter((r) => isObj(version.parts[p.id][r]) && isObj(p[r])).map((r) => [r, { ...p[r], reason: `${version.name}: ${why}` }]))]));
}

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
  for (const v of list(input.versions)) {
    if (typeof v.name !== 'string' || !isObj(v.parts) || !v.what || !v.loses) throw new UsageError('a cheaper version is { "name", "what", "loses", "parts": { "<part>": { "implementer|reviewer|critic": { "model", "effort" } } } }: what it changes and what it risks losing, in a few plain words, and only the rows it changes ("Cheaper versions" in prompts/models.md)');
    for (const [id, change] of Object.entries(v.parts)) {
      const part = parts.find((p) => p.id === id);
      if (!part) throw new UsageError(`${v.name}: the table has no part ${id}`);
      for (const role of Object.keys(change)) if (!ROLES.includes(role) || !isObj(change[role]) || !isObj(part[role])) throw new UsageError(`${v.name}, part ${id}, ${role}: a cheaper version lowers a row the table has, and never takes a review out`);
      rows(withVersion([part], v)[0], `${v.name}, part ${id}`);
    }
  }
}

const local = (iso) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const span = (r) => `${r.mid} % (between ${r.low} and ${r.high})`;
const FITS = { fits: 'It fits', tight: 'It is tight: it may not fit', no: 'It does not fit' };

/** What the estimate leaves out or does not know, a sentence each: `screen`, what may change what the person chooses; `notes`, the rest, for the state. */
function saidOf(input, weight, counters, basis) {
  const [screen, notes] = [[], []];
  const f = counters?.known ? WEEK[counters.plan] : null;
  if (!counters) notes.push("your plan's use could not be read");
  else if (!f) notes.push(`no figure for the plan ${counters.plan ?? '(not given)'}: the spend goes without a per cent`);
  else if (!counters.all) notes.push("the week's counter could not be read");
  if (f && basis.runs > 0) {
    if (f.estimated.includes('opus')) notes.push(`estimated: the week of ${counters.plan} is worked out from Ultra's`);
    if (weight.fable > 0 && f.estimated.includes('fable')) notes.push(`estimated: Fable's share on ${counters.plan} is worked out from Ultra's`);
    if (list(input.parts).some((p) => ROLES.some((r) => ['sonnet', 'haiku'].includes(familyOf(p[r]?.model))))) notes.push('estimated: Sonnet and Haiku are taken as Opus for each dollar');
  }
  if ([input.finalReview, input.finalReview?.firstRound].some((r) => familyOf(r?.model) === 'fable')) screen.push('The final review on Fable, not measured, is on top.');
  if (f && f.fable === null && weight.fable > 0) screen.push(`${counters.plan} does not include Fable: only credits pay its rows.`);
  // With no figure for its share, its meter alone says whether its rows may meet the limit.
  if (weight.fable > 0 && counters && !(f?.fable && basis.runs > 0) && !(counters.fable?.percent <= 40)) screen.push(counters.fable ? `Fable's limit is at ${counters.fable.percent} %: at 100 % its rows run on their reserve.` : "Fable's meter was not given: if it fills, its rows run on their reserve.");
  if (['Pro', 'Max'].includes(counters?.plan)) screen.push('The 5-hour limit, not in the count, may pause it on the way.');
  return { screen, notes };
}

/** The spend's line of the block, in English. */
function lineFor(s, counters, basis, screen) {
  const { all = null, fable = null } = counters ?? {};
  const end = screen.length ? ` ${screen.join(' ')}` : '';
  const at = all ? ` You are at ${all.percent} %${s.fable ? ` and ${fable.percent} %` : ''}; ${all.resetsAt ? `${s.fable && fable.resetsAt === all.resetsAt ? 'they reset' : 'it resets'} on ${local(all.resetsAt)}` : 'the reset was not given'}.` : '';
  // One word for a figure nobody measured, the plan's or Fable's on it; which one is in the notes.
  const guess = s.week && WEEK[counters.plan].estimated.some((k) => k === 'opus' || s.fableUsd > 0) ? ' (estimated)' : '';
  if (basis.usdPerWeight === null) return `Spend: with no earlier run in this repo, it cannot be estimated.${at}${end}`;
  const few = basis.runs < ENOUGH_RUNS ? `, estimated with ${basis.runs} run${basis.runs > 1 ? 's' : ''}` : '';
  if (!s.week) return `Spend: about ${s.usd.mid} USD (between ${s.usd.low} and ${s.usd.high}) at the API price${few}; its per cent of your week is not known.${end}`;
  const own = s.fable ? ` and ${span(s.fable.total)} of Fable's limit` : '';
  const split = s.week.before && s.week.after && s.week.total.high > s.week.before.free ? ` Before the reset, ${span(s.week.before)}, with ${s.week.before.free} % left; after it, ${span(s.week.after)} of a new week.` : '';
  const ownShort = s.fable?.short && s.verdict !== 'no' ? ` Fable's own limit ${s.fable.short}: its rows then run on their reserve.` : '';
  return `Spend${guess}: ${span(s.week.total)} of your week on ${counters.plan}${own}, other chats not counted.${at}${split} ${FITS[s.week.verdict === 'fits' ? 'fits' : s.verdict]}${few}.${s.week.total.mid > 100 ? ' It is more than a week of your limit: it goes on after each reset.' : ''}${ownShort}${end}`;
}

/** What the person reads of the spend under the table, a line each, in English: the spend, each cheaper version, how to make it fit, and the credits. */
function blockFor(input, all, options, counters, basis, screen) {
  const [first, ...cheaper] = all;
  const out = [lineFor(first, counters, basis, screen)];
  const less = (a, b) => { const n = a.mid - (b?.mid ?? 0); return n > 0 ? `${n} %` : 'under 1 %'; };
  cheaper.forEach((v, n) => {
    const { what, loses } = input.versions[n];
    const own = first.fable && (v.fable?.total.mid ?? 0) < first.fable.total.mid ? ` and ${less(first.fable.total, v.fable?.total)} less of Fable's limit` : '';
    out.push(`${v.name[0].toUpperCase()}${v.name.slice(1)} · ${what}: ${v.week ? `${less(first.week.total, v.week.total)} less of your week${own}` : `${v.savesPercent} % less than the table`}. What it risks: ${loses}.`);
  });
  if (!cheaper.length) out.push('No cheaper version keeps what the parts need.');
  const credits = counters?.credits === true;
  if (cheaper.length && !credits && first.week && first.verdict !== 'no') out[out.length - 1] += ' If it stops fitting half way, the parts left take the first cheaper one that fits.';
  if (options) {
    const { partsNow: now, wait } = options;
    const ways = [
      ...options.cheaper.slice(0, 1).map((v) => `«${v.name}» (${v.verdict === 'fits' ? 'it fits' : 'tight'})`),
      ...(now ? [`«${now.parts.join(', ')} now», the rest after the reset`] : []),
      ...(wait && wait.verdict !== 'no' ? ['«launch it after the reset»'] : []),
      ...(options.credits ? [`«launch, and pay with credits», ${options.credits.usd.mid > 0 ? `about ${options.credits.usd.mid} USD (up to ${options.credits.usd.high})` : `up to ${options.credits.usd.high} USD`}`] : []),
      options.savedReset,
    ];
    out.push(`To make it fit: ${ways.join('; ')}.${first.verdict === 'no' && !credits && first.week.total.mid <= 100 ? ' Launched as it is, the limit stops it on the way and it goes on after the reset.' : ''}`);
  }
  if (credits) out.push(`${basis.usdPerWeight !== null && first.week ? `If it stops fitting half way, ${cheaper.length ? 'the parts left take a cheaper version that fits; if none does, a part' : 'a part'} that does not fit in what is left of the week, or any at ${FULL} %, waits for the reset` : `At ${FULL} % of the week, the next part waits for the reset`}. The one at work finishes, and past the limit the app charges credits.`);
  return out;
}

/** What the person can do when the figures do not fit, or barely: null when they do. */
function optionsFor(input, weights, all, basis, counters, now) {
  const [first, ...cheaper] = all;
  const w = first.week;
  if (!w || w.verdict === 'fits') return null;
  const out = { cheaper: cheaper.filter((v) => v.week.verdict === 'fits' || (w.verdict === 'no' && v.week.verdict === 'tight')).map((v) => ({ name: v.name, verdict: v.verdict })).sort((a, b) => (b.verdict === 'fits') - (a.verdict === 'fits')) };
  const { all: week } = counters;
  if (week.resetsAt) {
    // The parts that fit in what is left now, whenever they run: by the high end, or by the middle when not even the first one does.
    const parts = list(input.parts);
    const free = 100 - week.percent;
    const upTo = (end) => {
      const k = parts.findIndex((_, i) => {
        const s = spendOf(weightOf(parts.slice(0, i + 1)), { ...basis, pace: 1e9 }, { ...counters, all: { ...week, percent: 0 } }, now);
        return s.week.total[end] > free;
      });
      return k === -1 ? parts.length : k;
    };
    const k = upTo('high') || upTo('mid');
    if (k > 0 && k < parts.length) out.partsNow = { parts: parts.slice(0, k).map((p) => p.id), holdBefore: parts[k].id, resumeAt: week.resetsAt };
    out.wait = { resumeAt: week.resetsAt, verdict: spendOf(weights[0], basis, { ...counters, all: { percent: 0, resetsAt: null } }, Date.parse(week.resetsAt)).verdict };
  }
  if (counters.credits) {
    const over = (end) => sum([w.before, w.after].filter(Boolean).map((h) => (h[end] > h.free ? (h[end] - h.free) / h[end] : 0) * (h === w.before ? h.usd : first.usd.mid - (w.before?.usd ?? 0)) * (end === 'high' ? MARGIN[1] : 1)));
    out.credits = { usd: { mid: Math.round(over('mid')), high: Math.round(over('high')) } };
  }
  out.savedReset = 'or a saved limit reset, if you have one: I cannot see it';
  return out;
}

/** The proposal's estimate: see the head of this file. */
export function estimate(input, history, { now = Date.now() } = {}) {
  if (!isObj(input)) throw new UsageError('estimate reads { "parts", "finalReview", "versions", "usage" } from its standard input');
  checkTable(input);
  const counters = countersOf(input.usage);
  const basis = basisOf(history);
  const versions = list(input.versions);
  const fableFull = (counters?.fable?.percent ?? 0) >= 100;
  const weights = [null, ...versions].map((v) => weightOf(withVersion(list(input.parts), v), { fableFull }));
  const all = weights.map((weight, n) => ({
    name: n ? versions[n - 1].name : 'recommended',
    weight: cents(weight.total),
    ...(n ? { savesPercent: Math.round(100 * (1 - weight.total / weights[0].total)) } : {}),
    ...(basis.usdPerWeight === null ? { usd: null, week: null, fable: null, verdict: null } : spendOf(weight, basis, counters, now)),
  }));
  for (const v of all.slice(1)) if (v.weight >= all[0].weight) throw new UsageError(`${v.name} is not cheaper than the table: it weighs ${v.weight}, and the table ${all[0].weight}`);
  const first = all[0];
  const options = basis.usdPerWeight === null ? null : optionsFor(input, weights, all, basis, counters, now);
  const { screen, notes } = saidOf(input, weights[0], counters, basis);
  const figures = (v) => ({ usd: v.usd, week: v.week?.total ?? null, fable: v.fable?.total ?? null, verdict: v.verdict });
  // Launched knowing it does not fit, it goes on, unless credits would pay what nobody approved.
  const ifShort = (v) => (v.verdict === 'no' && !counters?.credits ? 'go-on' : 'cheaper');
  return {
    block: blockFor(input, all, options, counters, basis, screen),
    versions: all.map((v, n) => (n ? { ...v, pick: { parts: rowsOf(list(input.parts), versions[n - 1], versions[n - 1].what), set: { 'spend.version': v.name, 'spend.estimate': figures(v), 'spend.ifShort': ifShort(v) } } } : v)),
    options,
    basis,
    spend: {
      at: nowIso(new Date(now)),
      plan: counters?.plan ?? null,
      basis: { runs: basis.runs, usdPerWeight: basis.usdPerWeight, rest: basis.rest, pace: basis.pace },
      estimate: figures(first),
      counters: { all: counters?.all ?? null, fable: counters?.fable ?? null },
      version: 'recommended',
      versions: versions.map(({ name, parts }) => ({ name, parts })),
      ifShort: ifShort(first),
      payCredits: false,
      holdBefore: null,
      parts: {},
      warnedAt: {},
      notes,
    },
  };
}

// ---------------------------------------------------------------- the part change

const rank = (list_, v) => list_.indexOf(v);
/** Whether a chat may set this row on a session already open with no question of the app: it is at the row or above. */
const reaches = (chat, row) => rank(EFFORTS, chat?.effort) >= rank(EFFORTS, row.effort) && rank(Object.keys(FACTORS), familyOf(chat?.model)) >= rank(Object.keys(FACTORS), familyOf(row.model));

/**
 * How many times over the launch's figure the parts left are taken, from what the ended ones spent and were said to. It
 * only rises: the first half of a run spends less for its weight than the rest (18 of 21 runs).
 */
export const correctionOf = (real, said) => (said > 0 ? Math.max(1, Math.round((real / said) * 100) / 100) : 1);

/**
 * What is left of a run against what the account has left, and what to do about it. Pure: `state` holds the rows, the
 * sizes and `spend`, with what each part spent; `answer` is get_usage's. Prints `do`: "nothing", "cheaper" or "wait".
 */
export function check(state, answer, { now = Date.now() } = {}) {
  const spend = isObj(state.spend) ? state.spend : null;
  const counters = countersOf(answer);
  const parts = list(state.parts);
  const pending = parts.filter((p) => p.status !== 'done');
  const fableFull = (counters?.fable?.percent ?? 0) >= 100;
  const out = { do: 'nothing', why: null, left: null, correction: null, counters: counters ? { plan: counters.plan, all: counters.all, fable: counters.fable, credits: counters.credits } : null, set: {} };

  const basis = isObj(spend?.basis) && spend.basis.usdPerWeight > 0 ? { ...spend.basis } : null;
  const spendWith = (rows) => { const w = weightOf(rows, { fableFull }); return w && spendOf(w, basis, counters, now); };
  if (basis && pending.length) {
    const done = parts.filter((p) => p.status === 'done' && spend.parts?.[p.id]?.usd > 0);
    const said = (weightOf(done)?.total ?? 0) * basis.usdPerWeight;
    const real = sum(done.map((p) => spend.parts[p.id].usd));
    out.correction = correctionOf(real, said);
    basis.usdPerWeight *= out.correction;
    out.left = spendWith(pending);
  }
  const verdict = out.left?.verdict ?? null;
  const week = counters?.all ?? null;
  const wait = (why) => Object.assign(out, { do: 'wait', why, resumeAt: week?.resetsAt ?? null });

  // The run's own word of the launch: some parts now, the rest after the reset that the launch saw.
  // A part that has started keeps its rows, and no wait is before it.
  const started = pending.filter((p) => p.status && p.status !== 'pending').map((p) => p.id);
  const next = pending.find((p) => !started.includes(p.id))?.id ?? null;
  // A wait looks at the next part alone, never at all that is left: so each week starts at least one, and a run of more than a week goes on.
  const partOf = (rows) => (out.left && week && next !== null ? spendOf(weightOf([rows.find((p) => p.id === next)], { fableFull }), { ...basis, pace: 1e9 }, counters, now).week.total : null);
  const isShort = (p) => p !== null && (week.percent >= FULL || (p.high > 100 - week.percent && week.percent > EMPTIED));
  const part = partOf(pending);
  const nextShort = isShort(part);
  const short = part && `part ${next} may take up to ${part.high} % of the week, and ${Math.max(0, 100 - week.percent)} % is left`;
  const starts = part && (week.percent <= EMPTIED && part.high > 100 - week.percent ? `part ${next} would fit no better after another reset: it starts` : `part ${next} fits in what is left of the week: it starts`);
  const heldTo = spend?.counters?.all?.resetsAt ?? null;
  const hold = next !== null && spend?.holdBefore === next;
  const unpaid = counters?.credits === true && spend?.payCredits !== true;
  if (!spend || next === null) out.why = spend ? 'nothing is left to start' : 'the state has no "spend": a run proposed before 0.8, or with no estimate';
  else if (hold && heldTo && Date.parse(heldTo) > now) { wait('holdBefore: the parts of now are done, and the rest go after the reset'); out.resumeAt = heldTo; }
  else if (unpaid && week && week.percent >= FULL) wait(`the week is at ${week.percent} %, and nobody chose to pay with credits`);
  else if (verdict === null) out.why = !counters ? 'the counters could not be read' : basis ? 'no figure for this plan or its counter' : 'no earlier run to estimate with';
  // Credits that nobody chose hold a part that may reach them even when the middle of what is left fits.
  else if (verdict !== 'no' && !(unpaid && nextShort)) out.why = verdict === 'fits' ? 'it fits' : 'it is tight, and it goes on';
  else if (spend.ifShort === 'wait') {
    if (nextShort) wait(`${short}, and the person chose to wait for the reset`);
    else out.why = `not all that is left fits, but ${starts}`;
  } else if (spend.ifShort === 'cheaper') {
    const now_ = weightOf(pending, { fableFull }).total;
    for (const v of list(spend.versions)) {
      // A session already open is lowered only by a chat at the new row or above: the app would ask for a click.
      const kept = pending.filter((p) => !started.includes(p.id) && p.session && isObj(v.parts?.[p.id]?.implementer) && !reaches(state.coordinator, withVersion([p], v)[0].implementer)).map((p) => p.id);
      const rows = withVersion(pending, v, [...started, ...kept]);
      if (weightOf(rows, { fableFull }).total >= now_) continue;
      const left = spendWith(rows);
      if (left.verdict === 'no' || (unpaid && isShort(partOf(rows)))) continue;
      const changed = rows.filter((p, n) => p !== pending[n]);
      Object.assign(out, { do: 'cheaper', why: `it ${verdict === 'no' ? 'does' : 'may'} not fit, and with ${v.name} it ${left.verdict === 'fits' ? 'does' : 'may'}`, version: v.name, left, kept });
      out.parts = rowsOf(pending, v, 'what is left did not fit in the week', [...started, ...kept]);
      out.sessions = changed.filter((p) => p.session && isObj(v.parts[p.id].implementer)).map((p) => ({ part: p.id, session: p.session.id ?? null, model: p.implementer.model, effort: p.implementer.effort }));
      out.set['spend.version'] = v.name;
      break;
    }
    if (out.do === 'nothing') {
      if (unpaid && nextShort) wait(`no cheaper version fits, ${short}, and nobody chose to pay with credits`);
      else if (unpaid) out.why = `not all that is left fits, but ${starts}`;
      else out.why = 'it does not fit, and no cheaper version does: lowering a row would lose quality and the limit would cut all the same';
    }
  } else if (unpaid && nextShort) wait(`${short}, and «go on» does not choose credits: the person has to name them`);
  else out.why = 'it does not fit, and the person chose to go on';
  if (hold && out.do !== 'wait') out.set['spend.holdBefore'] = null;

  // One push for each counter and each reset (12): the week's at 90 % or with a «no», Fable's at 90 %.
  const due = [];
  if (week && (week.percent >= FULL || verdict === 'no')) due.push('all');
  if (counters?.fable && counters.fable.percent >= FULL && pending.some((p) => ROLES.some((r) => familyOf(p[r]?.model) === 'fable'))) due.push('fable');
  const push = due.filter((k) => spend && spend.warnedAt?.[k] !== (counters[k].resetsAt ?? 'unknown'));
  for (const k of push) out.set[`spend.warnedAt.${k}`] = counters[k].resetsAt ?? 'unknown';
  if (push.length) out.push = push.map((k) => (k === 'all' ? `your week is at ${week.percent} %${verdict === 'no' ? ', and what is left of the run does not fit' : ''}: ${{ nothing: `the run goes on (${out.why ?? 'nothing to change'})`, cheaper: `the parts left go on with ${out.version}`, wait: `the run waits for the reset${out.resumeAt ? ` (${local(out.resumeAt)})` : ''}` }[out.do]}` : `Fable is at ${counters.fable.percent} %: at 100 %, its rows run on their reserve, and the run goes on`));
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
