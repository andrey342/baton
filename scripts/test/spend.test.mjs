import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { applyEvent, validateState } from '../state.mjs';
import { MARGIN, SIZES, SIZE_UNKNOWN, basisOf, check, countersOf, estimate, hoursOf, lineOf, median, rangeOf, readHistory, spendOf, weightOf, withVersion, writeLine } from '../spend.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'spend.mjs');
const RUNS = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'spend-runs.json'), 'utf8'));
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baton-spend-'));
const sum = (a, k) => a.reduce((s, x) => s + x[k], 0);

const RESET = '2027-03-08T21:00:00Z';
/** So many hours before the reset, once the promotion is over. */
const before = (hours) => Date.parse(RESET) - hours * 3600_000;
const NOW = before(48);
/** get_usage's answer, in the app's own shape. */
const account = ({ plan = 'Ultra', week = 40, fable = 30, credits = false, resetsAt = RESET.replace('Z', '.000Z') } = {}) => ({
  plan: {
    status: 'ok', plan,
    windows: [
      ...(week === null ? [] : [{ label: 'Weekly · all models', percentUsed: week, resetsAt, resetsIn: '2d' }]),
      ...(fable === null ? [] : [{ label: 'Weekly · Fable', percentUsed: fable, resetsAt, resetsIn: '2d' }]),
    ],
    extraUsage: { enabled: credits, unit: 'credits' },
  },
});
const opus = (effort) => ({ model: 'opus', effort });
const FABLE = { model: 'claude-fable-5-2', effort: 'high', reserve: opus('high') };
const part = (id, size, implementer = opus('high'), critic = null) => ({ id, size, implementer, reviewer: opus('high'), critic });
// opus high and its reviewer: 3 + 3/5 for each unit of size, so an L weighs 14.4.
const TABLE = [part('A', 'M'), part('B', 'L', opus('xhigh')), part('C', 'L', opus('xhigh'))];
const CHEAP = { what: 'a row lower', loses: 'It may lose a little' };
const CHEAPER = [
  { ...CHEAP, parts: { B: { implementer: opus('high') }, C: { implementer: opus('high') } } },
  { ...CHEAP, parts: { B: { implementer: opus('medium') }, C: { implementer: opus('low') } } },
];
/** So many runs of a repo that each spent `usd` for each unit of weight, their coordinator at the rest of the default. */
const past = (n, usd = 5, more = {}) => Array.from({ length: n }, (_, i) => ({ run: `r${i}`, at: `2027-02-0${i + 1}T00:00:00Z`, usd: usd * 100, weight: 100, restUsd: null, hours: null, plan: 'Ultra', ...more }));
const NONE = 'I would recommend no cheaper version: it would lose what the parts need, or save too little.';
const propose = (input = {}, history = past(5), now = NOW) => estimate({ parts: TABLE, versions: CHEAPER, usage: account(), ...input }, history, { now });

// ---------------------------------------------------------------- the 21 measured runs

/** Each run with its earlier ones of the same repo, and its estimate by them. */
const measured = RUNS.map((run, n) => ({ run, earlier: RUNS.slice(0, n).filter((r) => r.repo === run.repo) })).filter((x) => x.earlier.length)
  .map(({ run, earlier }) => ({ run, basis: basisOf(earlier) }));

test('the 21 measured runs, each estimated with the earlier ones of its repo: the median and the range hold (22, D-115)', () => {
  assert.equal(measured.length, 19);
  const real = measured.map(({ run, basis }) => run.usd / (run.weight * basis.usdPerWeight));
  const mid = median(real);
  const inside = real.filter((r) => r >= MARGIN[0] && r <= MARGIN[1]).length;
  assert.ok(mid >= 0.9 && mid <= 1.2, `median ${mid}`);
  assert.ok(inside >= 13, `${inside} inside the range`);
  assert.deepEqual([mid.toFixed(2), inside], ['1.04', 14]); // what model-data.md says
  // With no size written in the earlier ones, as in every run of before 0.8, the mean in its place does as well.
  const unsized = (r) => ({ ...r, weight: r.parts.reduce((s, p) => s + (p.w / SIZES[p.size]) * SIZE_UNKNOWN, 0) });
  const blind = RUNS.map((run, n) => [run, basisOf(RUNS.slice(0, n).filter((r) => r.repo === run.repo).map(unsized))]).filter(([, b]) => b.runs).map(([run, b]) => run.usd / (run.weight * b.usdPerWeight));
  assert.deepEqual([median(blind).toFixed(2), blind.filter((r) => r >= MARGIN[0] && r <= MARGIN[1]).length], ['0.96', 14]);
});

test('the hours of the 21 runs, by the pace: within double in 15 of 19, and inside the range in 13 (D-115)', () => {
  // The fixture's `hours`: the last 5 runs', by hoursOf; the rest hold no hour of a part's end, so theirs run from the
  // yes to the last file of a part, with 3 hours at most between two files, since more was a wait.
  const real = measured.map(({ run, basis }) => run.hours / ((run.weight * basis.usdPerWeight * (1 + basis.rest)) / basis.pace));
  const off = real.map((r) => Math.max(r, 1 / r));
  assert.deepEqual([median(real).toFixed(2), median(off).toFixed(2), off.filter((x) => x <= 2).length, real.filter((r) => r >= MARGIN[0] && r <= MARGIN[1]).length], ['0.81', '1.38', 15, 13]);
});

// ---------------------------------------------------------------- the estimate

test("the person's example: half of an Ultra week, 30 % left, 48 hours to the reset (22, D-115)", () => {
  const basis = { usdPerWeight: 1, rest: 0, pace: 15.4, runs: 5 };
  const at = (plan) => spendOf({ total: 1475, fable: 0 }, basis, countersOf(account({ plan, week: 70 })), NOW);
  const ultra = at('Ultra');
  assert.deepEqual(ultra.week.total, { low: 35, mid: 50, high: 95 });
  assert.deepEqual([ultra.week.before, ultra.week.free, ultra.week.after, ultra.verdict], [{ low: 17, mid: 25, high: 48 }, 30, 25, 'tight']);
  const max = at('Max');
  assert.deepEqual([max.week.before.mid, max.verdict], [53, 'no']);
});

test('the estimate is the weight by the repo\'s USD per weight, plus the coordinator, against the plan\'s week', () => {
  const r = propose();
  // A 7.2, B and C 4 × (4.8 + 0.6) = 21.6 each: 50.4 × 5 = 252, and 9 % more.
  assert.equal(r.versions[0].weight, 50.4);
  assert.deepEqual(r.versions[0].usd, { low: 192, mid: 275, high: 522 });
  assert.deepEqual(r.versions[0].week.total, { low: 6, mid: 9, high: 18 });
  assert.equal(r.versions[0].verdict, 'fits');
  assert.deepEqual(r.versions.map((v) => v.savesPercent), [undefined, 29, 41]);
  assert.match(r.block[0], /^Spend: about 9 % of your week on Ultra \(3 times in 4, between 6 and 18\), other chats not counted\. You are at 40 % of the week; it resets on [^.]*\. It fits\. Your credits are off: nothing is charged\.$/);
  assert.deepEqual([r.spend.accept, r.spend.basis.usdPerWeight, r.spend.versions.map((v) => v.name)], [null, 5, ['cheaper 1', 'cheaper 2']]);
});

test('the range: the low end is rounded down, the high one to the nearest, and what is spent is never 0', () => {
  assert.deepEqual([rangeOf(9), rangeOf(8), rangeOf(0.2), rangeOf(0)], [{ low: 6, mid: 9, high: 17 }, { low: 5, mid: 8, high: 15 }, { low: 0, mid: 1, high: 1 }, { low: 0, mid: 0, high: 0 }]);
});

test('a repo with no run says so, and the cheaper versions still say what they save', () => {
  const r = propose({}, []);
  assert.match(r.block[0], /^Spend: with no earlier run in this repo, it cannot be estimated\. You are at 40 %/);
  assert.deepEqual(r.versions.map((v) => [v.usd, v.verdict]), [[null, null], [null, null], [null, null]]);
  assert.deepEqual(r.versions.slice(1).map((v) => v.savesPercent), [29, 41]);
  // No figure, no hours.
  assert.match(r.block[1], /^Cheaper 1 · a row lower: 29 % less than the table\. It may lose a little\.$/);
  assert.equal(r.spend.basis.usdPerWeight, null);
  // A run whose transcripts are gone is no run to estimate with.
  assert.match(propose({}, past(2, 5, { usd: null })).block[0], /^Spend: with no earlier run/);
});

test('with fewer than 3 runs it never surely fits, and says how many it stands on', () => {
  const one = propose({}, past(1));
  assert.equal(one.versions[0].verdict, 'tight');
  assert.match(one.block[0], /It seems to fit; there is only 1 run to estimate it by\. Your/);
  // The ways out are for figures that do not fit.
  assert.equal(one.block.length, 4);
  assert.match(propose({}, past(2)).block[0], /there are only 2 runs to estimate it by\. Your/);
  assert.match(propose({ usage: account({ week: 88 }) }, past(1)).block[0], /It is tight: it may not fit; there is only 1 run to estimate it by\. Your/);
  assert.equal(propose({}, past(3)).versions[0].verdict, 'fits');
  assert.match(propose({}, past(3)).block[0], /It fits\. Your/);
});

test('an unknown plan, or get_usage not read: the USD with no per cent, and it is said', () => {
  const team = propose({ usage: account({ plan: 'Team' }) });
  assert.equal(team.versions[0].usd.mid, 275);
  assert.deepEqual([team.versions[0].week, team.versions[0].verdict, team.block.length], [null, null, 4]);
  assert.match(team.block[0], /^Spend: about 275 USD at the API price \(3 times in 4, between 192 and 522\); its per cent of your week is not known\. Your credits are off: nothing is charged\.$/);
  for (const usage of [undefined, null, { plan: { status: 'unavailable' } }, { plan: { status: 'not_applicable' } }]) {
    const none = propose({ usage });
    assert.deepEqual([none.versions[0].usd.mid, none.versions[0].week], [275, null]);
    assert.match(none.block[0], /its per cent of your week is not known/);
  }
  assert.match(propose({ usage: account({ week: null }) }).block[0], /is not known/);
});

test('a figure that nobody measured says so beside it, on the screen: the week of Pro, Fable on Max, a table on Sonnet', () => {
  const parts = [part('A', 'M', { model: 'sonnet', effort: 'high' }), part('B', 'L', opus('xhigh'), FABLE), part('C', 'L', opus('xhigh'))];
  const max = propose({ parts, usage: account({ plan: 'max' }) });
  assert.match(max.block[0], /^Spend: about \d+ % of your week on Max .* and \d+ % \(estimated\) of Fable's limit.*5-hour/);
  // With no meter of Fable's its figure is only in the week's.
  assert.match(propose({ parts, usage: account({ plan: 'Max', fable: null }) }).block[0], /% \(estimated\) of your week/);
  for (const plan of ['Max', 'Ultra']) assert.doesNotMatch(propose({ usage: account({ plan }) }).block[0], /estimated/);
  const pro = propose({ parts, usage: account({ plan: 'Pro', fable: null }) });
  assert.match(pro.block[0], /^Spend: about \d+ % \(estimated\) of your week on Pro/);
  // Sonnet and Haiku count as Opus for each dollar, which nobody measured: said when most of the table is theirs.
  const sonnet = (n) => propose({ versions: [], parts: ['A', 'B', 'C'].map((id, k) => ({ ...part(id, 'M'), ...(k < n ? Object.fromEntries(['implementer', 'reviewer'].map((r) => [r, { model: 'sonnet', effort: 'high' }])) : {}) })) }).block[0];
  assert.match(sonnet(3), /^Spend: about \d+ % \(estimated\) of your week on Ultra/);
  assert.doesNotMatch(sonnet(1), /estimated/);
  assert.equal(pro.versions[0].fable, null);
});

test("a cheaper version that saves nothing of the week is not shown, and the line has one sentence on Fable at most (critic-3-r1, F-5)", () => {
  const parts = [part('A', 'M'), part('B', 'L', opus('xhigh'), FABLE)];
  const versions = [{ ...CHEAP, parts: { B: { implementer: opus('high') } } }, { ...CHEAP, what: 'the Critic on Opus too', parts: { B: { implementer: opus('high'), critic: opus('high') } } }];
  // Fable is not in a Pro week: its rows run on their reserve, and taking one off it saves nothing.
  const pro = propose({ parts, versions, usage: account({ plan: 'Pro', fable: 80 }) });
  assert.deepEqual(pro.spend.versions.map((v) => v.name), ['the cheaper one']);
  assert.equal(pro.block.filter((l) => /cheaper/i.test(l)).length, 1);
  assert.equal(pro.versions[0].fableUsd, 0);
  assert.match(pro.block[0], / Pro does not include Fable: its rows run on their reserve\. The 5-hour/);
  assert.equal(pro.block[0].match(/reserve/g).length, 1);
  assert.match(propose({ parts, versions, usage: account({ plan: 'Pro', credits: true }) }).block[0], /on their reserve, unless you pay with credits, about 42 USD\. /);
  // A row whose reserve the person refused is asked, not moved (review r3, F-4).
  const refused = (id) => ({ ...part(id, 'M', opus('high'), { ...FABLE, reserve: false }) });
  const onPro = (input) => propose({ versions: [], usage: account({ plan: 'Pro', fable: null }), ...input }).block[0];
  assert.match(onPro({ parts: [refused('A')] }), /does not include Fable: I stop and ask you at part A, with no reserve\. /);
  assert.match(onPro({ parts: [refused('A'), part('B', 'M', opus('high'), FABLE)], finalReview: { ...FABLE, reserve: false } }), /: its rows run on their reserve, and I stop and ask you at part A and the final review, with no reserve\. /);
  const ultra = propose({ parts, versions });
  assert.match(ultra.block[3], /^Cheaper 2 · the Critic on Opus too: \d+ % of your week, without using Fable's limit\. It may lose a little\.$/);
  // One that only trades a row on Fable: nothing saved, nothing shown, and it is said.
  const only = propose({ parts, versions: [{ ...CHEAP, parts: { B: { critic: opus('high') } } }], usage: account({ plan: 'Pro', fable: null }) });
  assert.deepEqual([only.spend.versions, only.block[2]], [[], NONE]);
});

test('the promotion halves what a use takes until its date', () => {
  const week = (now) => propose({ usage: account({ week: 0, resetsAt: '2027-01-10T21:00:00Z' }), versions: [] }, past(5), Date.parse(now)).versions[0].week.total.mid;
  assert.deepEqual([week('2027-01-03T23:00:00Z'), week('2027-01-04T00:00:00Z')], [5, 9]);
});

test('Fable counts in the week and in its own limit, by the weight of its rows; none in a table without it', () => {
  assert.equal(propose().versions[0].fable, null);
  const parts = [part('A', 'M'), part('B', 'L', opus('high'), FABLE)];
  const r = propose({ parts, versions: [{ ...CHEAP, parts: { B: { critic: opus('high') } } }] });
  // Its Critic: 4 × 10.5 / 5 = 8.4 of weight, 42 USD.
  assert.equal(r.versions[0].fableUsd, 42);
  assert.deepEqual(r.versions[0].fable.total, { low: 4, mid: 7, high: 13 });
  assert.equal(r.versions[0].week.total.mid, Math.round((30 * 5 * 1.09 - 42) / 29.5 + 42 / 12));
  assert.equal(r.versions[1].fable, null);
  assert.match(r.block[0], /and 7 % of Fable's limit, other/);
  // Its own limit alone does not turn the run's verdict; its rows have a reserve, and at 100 % they already run on it.
  const short = propose({ parts, versions: [], usage: account({ fable: 95 }) });
  assert.deepEqual([short.versions[0].verdict, short.versions[0].fable.verdict], ['fits', 'no']);
  // Its range, only then.
  assert.match(short.block[0], /and 7 % of Fable's limit \(between 4 and 13\), other/);
  assert.match(short.block[0], /It fits\. Fable's own limit does not reach: then its rows run on their reserve\. Your/);
  assert.equal(propose({ parts, versions: [], usage: account({ fable: 100 }) }).versions[0].fableUsd, 0);
});

test("with no estimate, Fable's meter is said when its rows may meet its limit", () => {
  const parts = [part('A', 'M'), part('B', 'L', opus('high'), FABLE)];
  const line = (fable, more = {}) => propose({ parts, versions: [], usage: account({ fable }), ...more }, []).block[0];
  assert.match(line(71), /Fable's limit is at 71 %: at 100 % its rows run on their reserve\. Your/);
  assert.match(line(null), /Fable's meter was not given/);
  for (const l of [line(40), line(71, { parts: TABLE }), propose({ parts, versions: [], usage: account({ fable: 71 }) }).block[0]]) assert.doesNotMatch(l, /limit is at|meter/);
});

test('the final review on Fable, its first round too, is said and not counted', () => {
  assert.match(propose({ finalReview: FABLE }).block[0], /, plus the final review on Fable, which is not measured, other chats/);
  assert.match(propose({ finalReview: { ...opus('high'), firstRound: FABLE } }).block[0], /not measured/);
  assert.doesNotMatch(propose({ finalReview: opus('high') }).block[0], /final review/);
  assert.deepEqual(propose({ finalReview: FABLE }).versions, propose().versions);
});

test('the reset splits the spend: in an hour nearly all goes after it, in six days all before', () => {
  const usage = account({ week: 97 });
  const soon = propose({ usage }, past(5), before(1)).versions[0];
  assert.deepEqual([soon.week.before.mid, soon.week.after, soon.verdict], [1, 9, 'fits']);
  const far = propose({ usage }, past(5), before(6 * 24)).versions[0];
  assert.deepEqual([far.week.before.mid, far.week.after, far.verdict], [9, 0, 'no']);
  // Said with no ranges when it may not fit, and beside «It fits» when the figure and the counter pass 100 (final review, F-6).
  assert.match(propose({ usage }, past(5), before(1)).block[0], /between 6 and 18\).* Before the reset, 1 %, with 3 % left; the rest, in the new week\. It fits\./);
  assert.doesNotMatch(propose({}, past(5), before(1)).block[0], /Before the reset/);
  assert.match(propose({ usage }, past(5), before(10)).block[0], /Before the reset, 4 %, with 3 % left; the rest, in the new week\. It does not fit\./);
});

test('the block: a line for the spend and one for each cheaper version when it fits; one more, only when it may not, says what happens and what to say instead', () => {
  const fits = propose().block;
  assert.equal(fits.length, 4);
  assert.equal(fits[2], 'Cheaper 1 · a row lower: 7 % of your week instead of 9. It may lose a little.');
  assert.equal(fits[3], 'Cheaper 2 · a row lower: 6 % of your week. It may lose a little.');
  for (const l of fits) assert.doesNotMatch(l, /weight|median|USD|half way|\br\d\b/);
  assert.deepEqual(propose({ versions: [] }).block.slice(2), [NONE]);

  const last = (usage, more = {}, hours = 100) => propose({ usage: account(usage), ...more }, past(5), before(hours)).block.at(-1);
  const saved = 'a saved limit reset, if you have one: I cannot see it.';
  const wake = /on Mon \d\d:05/;
  const said = (l) => l.replace(wake, 'on <wake>');
  // Tight: all of it by its middle, and a version that fits.
  assert.equal(said(last({ week: 88 })), `As it is: I start, and if something does not fit, I go on by myself on <wake>, up to the next stop, if any. Or «cheaper 2», which fits; or ${saved}`);
  assert.equal(said(last({ week: 94 })), `As it is: I do what fits (up to B, more or less) and go on by myself on <wake>, up to the next stop, if any. Or «cheaper 2», which may fit; or ${saved}`);
  assert.equal(said(last({ week: 100 })), `As it is: I start A, and if the limit cuts it I go on by myself on <wake>, up to the next stop, if any. Or ${saved}`);
  // With credits on, what they would cost; and the first part waits too.
  assert.match(last({ week: 88, credits: true }), /; or «pay with credits» until that reset, up to \d+ USD; or a saved/);
  assert.match(last({ week: 98, credits: true }), /^As it is: A waits for the reset, and I start it by myself on .*«pay with credits» until that reset, about \d+ USD \(up to \d+\)/);
  // More than a week.
  const long = propose({ usage: account({ plan: 'Pro', fable: null }) }, past(5, 9), before(100));
  assert.match(long.block[0], /\. It is more than a week of your limit: this one and about 2 more, going on after each reset\./);
  assert.match(long.block.at(-1), /^As it is: I do what fits each week and go on by myself after each reset, the next one on Mon/);
  // What this week still has room for is not in the weeks more (review r3, F-5).
  assert.match(propose({ usage: account({ plan: 'Pro', fable: null, week: 20 }) }, past(5, 9), before(100)).block[0], /this one and about 1 more, /);
  // Its split at the reset, over a whole week, would say nothing.
  assert.doesNotMatch(propose({ usage: account({ plan: 'Pro', fable: null, week: 20 }) }, past(5, 9), before(30)).block[0], /Before the reset/);
  // With no wake in the yes, or no reset to set one for, nothing goes on by itself.
  for (const [usage, more] of [[{ week: 94 }, { wake: false }], [{ week: 100 }, { wake: false }], [{ week: 100, resetsAt: null }, {}], [{ week: 98, credits: true }, { wake: false }], [{ week: 88 }, { wake: false }]]) {
    assert.match(last(usage, more), /wait(s)? for your «go on» after the reset(, on Mon \d\d:00)?\. Or/);
    assert.doesNotMatch(last(usage, more), /by myself/);
  }
  assert.match(propose({ wake: false, usage: account({ plan: 'Pro', fable: null }) }, past(5, 9), before(100)).block.at(-1), /and wait for your «go on» after each reset\./);
});

test('how long it works, from the pace, in a line of its own; none with no figure (six readers)', () => {
  const hours = (usd, more = {}) => propose({}, past(5, usd, more)).block[1];
  // 275 USD at 11.5 an hour, and at the repo's own pace: 545 USD in 109 hours.
  assert.equal(hours(5), 'About 24 hours of work (16 to 46), without the stops and the waits.');
  assert.equal(hours(5, { hours: 109 }), 'About 55 hours of work (38 to 105), without the stops and the waits.');
  assert.equal(hours(0.2), 'About 1 hour of work (1 to 2), without the stops and the waits.');
  assert.equal(hours(0.1), 'Under an hour of work, without the stops and the waits.');
  for (const l of [...propose({}, []).block, ...propose({}, past(5, null)).block]) assert.doesNotMatch(l, /hours? of work/);
});

test('money is said whenever the reading gives the credits, and no more than what is true (six readers)', () => {
  const line = (more, history) => propose({ versions: [], ...more }, history).block[0];
  const on = account({ credits: true });
  const { extraUsage, ...plan } = on.plan;
  assert.equal(extraUsage.enabled, true);
  // Not read is not off (final review, F-4).
  for (const usage of [{ plan }, null]) assert.match(line({ usage }), / I could not read whether your credits are on: if they are, whatever the run does past a limit is charged\.$/);
  assert.match(line({}), /It fits\. Your credits are off: nothing is charged\.$/);
  assert.match(line({ usage: on }), /It fits\. Your credits are on: a part starts only if what it may take fits your week, but past any limit, whatever is at work is charged, a fix, the final review and the close too; turned off in your account \(Settings › Usage\), nothing is\.$/);
  // Where check holds no part, it promises nothing: no figure, an unknown plan, a part no week has room for.
  const bare = /Your credits are on: past any limit, whatever is at work is charged, a fix, the final review and the close too; turned off/;
  assert.match(line({ usage: on }, []), bare);
  assert.match(line({ usage: account({ plan: 'Team', credits: true }) }), bare);
  assert.match(line({ usage: account({ plan: 'Pro', credits: true }) }, past(5, 9)), bare);
});

test('what a limit charges with credits on is never said to pause or to move to the reserve: the 5-hour one and Fable\'s own (final review, F-1, F-2)', () => {
  const parts = [part('A', 'M'), part('B', 'L', opus('high'), FABLE)];
  const read = (plan, credits, more = {}) => { const u = account({ plan, credits: credits === true, week: 30, ...more }); if (credits === null) delete u.plan.extraUsage; return u; };
  const line = (plan, credits, more) => propose({ parts, versions: [], usage: read(plan, credits, more) }).block[0];
  for (const plan of ['Pro', 'Max']) {
    assert.match(line(plan, false), / The 5-hour limit, not in the count, may pause it on the way\. Your credits are off/);
    assert.match(line(plan, true), / The 5-hour limit is not in the count: past it, your credits pay\. Your credits are on/);
    assert.match(line(plan, null), / may pause it on the way, or spend your credits, if they are on\. I could not read/);
    assert.doesNotMatch(line(plan, true), /may pause it|only one/);
    assert.match(propose({ parts, versions: [], usage: read(plan, true, { week: 97 }) }).block.at(-1), /«pay with credits» until that reset, .*USD.*, what goes past the 5-hour limit (or Fable's own )?apart; or/);
  }
  for (const credits of [true, false, null]) assert.doesNotMatch(line('Ultra', credits), /5-hour/);
  // Fable's own, in the block with a figure and without one, and in the push.
  const charged = { true: '; the round that crosses it is charged to your credits.', null: '; the round that crosses it is charged to your credits, if they are on.', false: '.' };
  for (const credits of [true, false, null]) {
    const usage = read('Ultra', credits, { fable: 97 });
    const [says, bare] = [propose({ parts, versions: [], usage }).block[0], propose({ parts, versions: [], usage }, []).block[0]];
    assert.ok(says.includes(`Fable's own limit does not reach: then its rows run on their reserve${charged[credits]}`), says);
    assert.ok(bare.includes(`at 100 % its rows run on their reserve${charged[credits]}`), bare);
    const push = check(running({ parts, versions: [], usage }), usage, { now: NOW }).push.find((l) => l.startsWith('Fable'));
    assert.equal(push, `Fable is at 97 %: at 100 %, its rows run on their reserve${charged[credits]}`);
  }
  // Full, its rows go on the reserve, the final review's too, once no part is left.
  const full = account({ fable: 100, credits: true });
  assert.equal(check(running({ parts, versions: [], usage: full }), full, { now: NOW }).reserve, true);
  assert.equal(check({ ...running({ usage: full, status: ['done', 'done', 'done'] }), finalReview: FABLE }, full, { now: NOW }).reserve, true);
  assert.equal(check(running({ usage: full }), full, { now: NOW }).reserve, undefined);
  // Their word keeps them on it, and the figure they read says what it leaves out.
  const paying = running({ parts, versions: [], usage: full });
  paying.spend.accept = { word: 'credits', resetsAt: RESET };
  assert.equal(check(paying, full, { now: NOW }).reserve, undefined);
  assert.match(propose({ parts, versions: [], usage: read('Ultra', true, { week: 97 }) }).block.at(-1), /«pay with credits» until that reset, .*USD.*, what goes past Fable's own apart; or/);
  assert.match(propose({ parts, versions: [], usage: read('Max', true, { week: 97 }) }).block.at(-1), /, what goes past the 5-hour limit or Fable's own apart; or/);
});

test('a cheaper version that does not fit either says so; one that saves under a point where the table fits is not shown (six readers)', () => {
  const lines = (week, more = {}, history = past(5)) => propose({ usage: account({ week }), ...more }, history, before(100)).block.filter((l) => /^(The c|C)heaper/.test(l));
  assert.deepEqual(lines(97).map((l) => /; it does not fit either\. It may lose/.test(l)), [true, true]);
  assert.deepEqual(lines(88).map((l) => /; it may not fit either\. /.test(l)), [true, false]);
  assert.match(lines(94)[1], /; it may fit\. /);
  for (const l of lines(40)) assert.doesNotMatch(l, / fit/);
  // One alone has no number, in the state neither.
  const one = propose({ versions: CHEAPER.slice(0, 1), usage: account({ week: 88 }) }, past(5), before(100));
  assert.deepEqual([one.spend.versions[0].name, /^The cheaper one · a row lower: 7 % of your week instead of 9/.test(one.block[2])], ['the cheaper one', true]);
  assert.match(propose({ versions: CHEAPER.slice(1), usage: account({ week: 88 }) }, past(5), before(100)).block.at(-1), /Or «the cheaper one», which fits;/);
  // At 0.5 USD the table takes 0.9 % of the week, and no version saves a point of it.
  const none = propose({}, past(5, 0.5));
  assert.deepEqual([none.spend.versions, none.block.length, none.block[2]], [[], 3, NONE]);
  // Where the table does not fit, the little it saves counts.
  assert.match(lines(100, {}, past(5, 0.5))[0], /: almost the same of your week; it does not fit either\. /);
  // At 1.8 USD the first saves 0.98 and the second, on top of it, 1.4: one line says both changes.
  const both = propose({ versions: CHEAPER.map((v, n) => ({ ...v, what: `change ${n + 1}`, loses: `Loses ${n + 1}` })) }, past(5, 1.8));
  assert.match(both.block[2], /^The cheaper one · change 1; change 2: 2 % of your week instead of 3\. Loses 1\. Loses 2\.$/);
  assert.equal(both.spend.versions[0].parts.C.implementer.effort, 'low');
});

test("the state's cheaper versions hold whole rows: nothing of the row they replace is lost (review r1, F-6)", () => {
  const parts = [part('A', 'M'), { ...part('B', 'L', { ...opus('xhigh'), skills: ['ui'], reason: 'why' }, { ...FABLE, skills: ['api'], when: 'the diff touches the API' }), reviewer: { ...opus('high'), skills: ['x'] } }];
  const r = propose({ parts, versions: [{ ...CHEAP, parts: { B: { implementer: opus('high'), critic: opus('high') } } }] });
  const reason = 'cheaper version: a row lower';
  assert.deepEqual(r.spend.versions[0].parts, { B: {
    implementer: { model: 'opus', effort: 'high', skills: ['ui'], reason },
    critic: { model: 'opus', effort: 'high', skills: ['api'], when: 'the diff touches the API', reason },
  } });
  // With its figures, which take the place of the table's.
  assert.deepEqual(r.spend.versions[0].estimate, { usd: r.versions[1].usd, week: r.versions[1].week.total, fable: null, verdict: 'fits' });
});

test('what the table cannot mean is refused, and says which row', () => {
  const refuses = (input, re) => assert.throws(() => propose(input), re);
  refuses({ parts: [] }, /"parts" is the table/);
  refuses({ parts: [{ ...part('A', 'M'), size: undefined }], versions: [] }, /part A: "size" is S, M or L/);
  refuses({ parts: [part('A', 'M', { model: 'gpt', effort: 'high' })], versions: [] }, /part A, implementer: "gpt"/);
  refuses({ versions: [{ ...CHEAP, parts: { Z: {} } }] }, /no part Z/);
  refuses({ versions: [{ what: 'x', parts: { B: { implementer: opus('high') } } }] }, /what it may lose/);
  refuses({ versions: [{ ...CHEAP, parts: { B: { reviewer: null } } }] }, /never takes a review out/);
  refuses({ versions: [{ ...CHEAP, parts: { A: { implementer: opus('xhigh') } } }] }, /cheaper version 1 is not cheaper/);
});

test('the weight is the rule of models.md: the size by the implementer and a fifth of each reader, Haiku by its size', () => {
  assert.deepEqual(weightOf([part('A', 'S', { model: 'haiku', effort: 'high' })]), { total: 0.05 * 1.5 + 0.6, fable: 0, small: 0.05 * 1.5 });
  const w = weightOf([part('B', 'L', opus('high'), FABLE)]);
  assert.ok(Math.abs(w.total - 22.8) < 1e-9 && Math.abs(w.fable - 8.4) < 1e-9);
  assert.equal(weightOf([part('A', 'M', opus('huge'))]), null);
  // A row that leaves Fable leaves its reserve.
  assert.equal(withVersion([part('B', 'L', opus('high'), FABLE)], { parts: { B: { critic: opus('high') } } })[0].critic.reserve, undefined);
});

// ---------------------------------------------------------------- a part's start

/** A run at the change after A. */
function running({ history = past(5), now = NOW, status = ['done', 'pending', 'pending'], usage, parts = TABLE, versions = CHEAPER, ...spend } = {}) {
  const r = propose({ parts, versions, ...(usage ? { usage } : {}) }, history, now);
  return {
    parts: parts.map((p, n) => ({ ...p, status: status[n], startedAt: status[n] === 'pending' ? null : '2027-03-01T00:00:00Z', session: null })),
    spend: { ...r.spend, ...spend },
  };
}
const at = (state, usage, now = NOW) => check(state, account(usage), { now });

test('check: the next part alone, by its estimate, against what the counter has left (22 g, D-115)', () => {
  // B weighs 21.6: 118 USD, 4 % (to 8) of the week.
  const ok = at(running(), { week: 45 });
  assert.deepEqual([ok.do, ok.next, ok.takes, ok.push, ok.set], ['nothing', 'B', { low: 2, mid: 4, high: 8 }, undefined, {}]);
  // Its middle has to fit; that C does not is C's to say.
  assert.deepEqual([95, 96, 97].map((week) => at(running(), { week }).do), ['nothing', 'nothing', 'wait']);
  const wait = at(running(), { week: 97 });
  assert.equal(wait.resumeAt, RESET);
  assert.match(wait.why, /part B takes 4 % of the week, up to 8 %, and 3 % is left/);
  // Only what it takes before the reset counts, by the pace, as in the table.
  assert.equal(at(running(), { week: 97 }, before(2)).do, 'nothing');
  // A part that has started is not looked at, and with none left to start nothing waits.
  assert.equal(at(running({ status: ['done', 'working', 'pending'] }), { week: 45 }).next, 'C');
  const last = at(running({ status: ['done', 'done', 'working'] }), { week: 98 });
  assert.deepEqual([last.do, last.why], ['nothing', 'nothing is left to start']);
});

test('check with the credits on, nobody having chosen them: the high end of the next part has to fit, and nothing else holds it', () => {
  const on = { credits: true };
  assert.deepEqual([92, 93].map((week) => at(running(), { ...on, week }).do), ['nothing', 'wait']);
  assert.equal(at(running(), { week: 93 }).do, 'nothing');
  assert.match(at(running(), { ...on, week: 93 }).why, /nobody chose to pay with credits/);
  assert.equal(at(running({ history: [] }), { ...on, week: 95 }).do, 'nothing');
});

test('with nothing left of the week and credits that may pay, a part waits with no figure too, and the block and the push say so with no USD (critic of 0.8, F-1)', () => {
  const none = (week, plan = 'Ultra') => { const u = account({ week, plan }); delete u.plan.extraUsage; return u; };
  const on = (week, plan = 'Ultra') => account({ week, plan, credits: true });
  // No earlier run, and a plan with no figure.
  for (const [history, plan] of [[[], 'Ultra'], [[], 'Pro'], [past(5), 'Team'], [[], 'Team']]) for (const usage of [on, none]) {
    const { r, s } = launching({ usage: usage(100, plan) }, history);
    const c = check(s, usage(100, plan), { now: NOW });
    assert.deepEqual([c.do, c.next, c.resumeAt, c.push.length], ['wait', 'A', RESET, 1]);
    assert.match(c.why, /nothing is left of the week, and part A has no figure, and nobody chose to pay with credits/);
    assert.match(c.push[0], /^Your week is at 100 %, and part A would go past the limit, which your credits would pay(, if they are on)?\. .*To start it now, say «go on, and pay with credits», which holds until that reset; (I cannot estimate how much|what is left of the run is about \d+ USD at the API price)\.$/);
    // Its USD where the block has them, on a plan not in the table (critic of 0.8, N-2).
    assert.equal(/at the API price\.$/.test(c.push[0]), history.length > 0);
    assert.doesNotMatch(c.push[0], /NaN|undefined/);
    assert.match(r.block[0], /You are at 100 % of the week; it resets on Mon/);
    assert.match(r.block.at(-1), /^As it is: A waits for the reset, and I start it by myself on Mon \d\d:05\. Or «pay with credits»(, if they are on,)? until that reset; or a saved limit reset/);
    // Short of it, it starts, and the block says no more than before.
    const under = launching({ usage: usage(99, plan) }, history);
    assert.deepEqual([check(under.s, usage(99, plan), { now: NOW }).do, /^As it is/.test(under.r.block.at(-1))], ['nothing', false]);
    // At a part's change too; with their word it starts, and the push says that it is past the limit.
    const later = running({ history, usage: usage(40, plan) });
    assert.equal(check(later, usage(100, plan), { now: NOW }).do, 'wait');
    later.spend.accept = { word: 'credits', resetsAt: RESET };
    const goes = check(later, usage(100, plan), { now: NOW });
    assert.equal(goes.do, 'nothing');
    assert.match(goes.push[0], /Part B starts past the limit, and it spends your credits/);
  }
  // Credits off: the launch starts, and the limit is what stops it.
  const off = launching({ usage: account({ week: 100 }) }, []);
  assert.deepEqual([check(off.s, account({ week: 100 }), { now: NOW }).do, off.r.block.some((l) => l.startsWith('As it is'))], ['nothing', false]);
  // A part that is not the launch's waits, as with a figure (N-3); «go on» starts it.
  const change = running({ history: [], usage: account({ week: 40 }) });
  const held = check(change, account({ week: 100 }), { now: NOW });
  assert.equal(held.do, 'wait');
  assert.match(held.push[0], /part B does not fit in what is left\. .*say «go on»: it spends/);
  assert.doesNotMatch(held.push[0], /credits/);
  assert.equal(check(change, account({ week: 99 }), { now: NOW }).do, 'nothing');
  change.spend.accept = { word: 'limit', resetsAt: RESET };
  assert.equal(check(change, account({ week: 100 }), { now: NOW }).do, 'nothing');
  // A FIX goes, and says it; so do the final review and what follows.
  const fix = { ...running({ history: [], usage: on(40), status: ['done', 'done', 'done'] }), finalReview: opus('high') };
  assert.match(check(fix, on(100), { now: NOW }).push[0], /From here the final review, the delivery and the close go on past the limit, paid by your credits\./);
  fix.parts.push({ ...part('FIX-1'), status: 'working', startedAt: null });
  const goes = check(fix, on(100), { now: NOW });
  assert.deepEqual([goes.do, goes.push], ['nothing', ['Your week is at 100 %, and FIX-1 starts all the same: it goes past the limit, which your credits would pay. To stop it, say «pause».']]);
});

/** The launch: the first part `working`, its session not started. An addendum's has the run's own parts before it. */
const launching = (input, history, now, earlier = []) => { const r = propose(input, history, now); return { r, s: { parts: [...earlier, ...(input.parts ?? TABLE).map((p, n) => ({ ...p, status: n ? 'pending' : 'working', startedAt: null, session: null }))], spend: r.spend } }; };

test('at the launch, a table that says that it fits never waits, and its line says what the first part does (review r2, F-1)', () => {
  const small = [part('A', 'S'), part('B', 'S'), part('C', 'M')];
  const large = ['A', 'B', 'C', 'D', 'E', 'F'].map((id) => part(id, 'L', opus('xhigh'))); // more than a week of Pro (review r3, F-2)
  let [fits, waits] = [0, 0];
  const ran = [{ ...part('Z', 'M'), status: 'done', startedAt: '2027-03-01T00:00:00Z' }];
  for (const [parts, plan] of [[small, 'Ultra'], [TABLE, 'Ultra'], [large, 'Pro']]) for (const earlier of [[], ran]) for (const credits of [true, false]) for (const hours of [1, 6, 30, 144]) for (let week = 0; week <= 100; week += 1) {
    const usage = account({ week, credits, plan });
    const { r, s } = launching({ parts, versions: [], usage }, past(5), before(hours), earlier);
    const c = check(s, usage, { now: before(hours) });
    assert.equal(c.next, 'A');
    if (/It fits/.test(r.block[0])) { fits += 1; assert.equal(c.do, 'nothing', `${week} % ${credits} ${hours} h`); }
    // With credits off the first part starts, whatever is left: only the person's turn opens sessions.
    if (!credits) assert.equal(c.do, 'nothing');
    if (c.do === 'wait') waits += 1;
    assert.equal(c.do === 'wait', / A waits for the reset, and I start it by myself /.test(r.block.at(-1)), `${week} % ${credits} ${hours} h: ${r.block.at(-1)}`);
  }
  assert.match(propose({ parts: large, versions: [], usage: account({ plan: 'Pro', week: 90, credits: true }) }, past(5), before(144)).block.at(-1), /^As it is: A waits for the reset, and I start it by myself on Mon \d\d:05; from there I do what fits each week and go on by myself after each reset\. Or/);
  assert.ok(fits > 500 && waits > 5, `${fits} ${waits}`);
  // With no earlier run, or on a plan with no figure, the line and the check agree too (critic of 0.8, F-1).
  for (const [history, plan] of [[[], 'Ultra'], [[], 'Pro'], [past(5), 'Team']]) for (const credits of [true, false]) for (const hours of [1, 144]) for (let week = 0; week <= 100; week += 1) {
    const usage = account({ week, credits, plan });
    const { r, s } = launching({ parts: small, versions: [], usage }, history, before(hours));
    const c = check(s, usage, { now: before(hours) });
    assert.deepEqual([c.do === 'wait', / A waits for the reset, /.test(r.block.at(-1))], [credits && week === 100, credits && week === 100], `${plan} ${week} % ${credits}`);
  }
});

test('a first part that waited is looked at again as it is taken up, and a FIX never waits (review r3, F-1)', () => {
  const on = account({ week: 98, credits: true });
  const { s } = launching({ usage: on });
  assert.equal(check(s, on, { now: NOW }).do, 'wait');
  // Taken up: still short with the credits on; with them turned off, or in the new week, it starts.
  const NEXT = '2027-03-15T21:00:00Z';
  assert.deepEqual([at(s, { week: 98, credits: true }).do, at(s, { week: 98 }).do, at(s, { week: 1, credits: true, resetsAt: NEXT }, Date.parse(RESET) + 300_000).do], ['wait', 'nothing', 'nothing']);
  const done = TABLE.map((p) => ({ ...p, status: 'done', startedAt: '2027-03-01T00:00:00Z' }));
  for (const status of ['working', 'pending']) for (const credits of [true, false]) {
    const fix = at({ ...s, parts: [...done, { ...part('FIX-1', undefined), status, startedAt: null }] }, { week: 100, credits });
    assert.deepEqual([fix.do, fix.next], ['nothing', 'FIX-1']);
  }
});

test('their word on a part that does not fit holds until the reset it was said for, both words alike; «go on» never chooses the credits (review r1, F-2; critic r2, F-2)', () => {
  const said = (word, usage, now) => at(running({ accept: { word, resetsAt: RESET } }), usage, now);
  assert.deepEqual(['limit', 'credits'].map((a) => said(a, { week: 97 }).do), ['nothing', 'nothing']);
  assert.deepEqual(['limit', 'credits'].map((a) => said(a, { week: 97, credits: true }).do), ['wait', 'nothing']);
  assert.equal(said('limit', { week: 97 }).set['spend.accept'], undefined);
  assert.match(said('credits', { week: 97, credits: true }).push[0], /if it goes past the limit, it spends your credits/);
  // As get_usage gives it, to the millisecond.
  assert.equal(at(running({ accept: { word: 'limit', resetsAt: '2027-03-08T20:59:59.893Z' } }), { week: 97 }).do, 'nothing');
  // The next week's wait is another one.
  const next = { week: 97, credits: true, resetsAt: '2027-03-15T21:00:00Z' };
  for (const word of ['limit', 'credits']) {
    const later = said(word, next, Date.parse(RESET) + 3600_000);
    assert.deepEqual([later.do, later.set['spend.accept']], ['wait', null], word);
  }
});

test('check prints the same with the ended part\'s `done` in the state or not, since it goes in one STATE with the `next` (final review 4, F-1)', () => {
  const [START, END] = ['2027-03-05T00:00:00Z', new Date(NOW).toISOString().replace('.000Z', 'Z')];
  const parts = [part('A', 'M', opus('high'), FABLE), part('B', 'L', opus('high'), FABLE), part('C', 'S', opus('medium'), FABLE)];
  const early = { status: 'done', startedAt: '2027-03-01T00:00:00Z', doneAt: '2027-03-02T00:00:00Z' };
  const reviewedAt = { finalReview: [{ at: '2027-03-03T00:00:00Z', rounds: 1 }] };
  const row = { finalReview: { ...FABLE } };
  /** The part that ends in each moment, the ones before it done, and what the run holds then. */
  const moments = [
    ...parts.map((p, n) => [parts, n, { ...row, status: 'running', delivery: { mode: 'pr' } }]),
    [parts, 2, { status: 'running', delivery: { mode: 'branch' } }],
    [[...parts, part('FIX-1')], 3, { ...row, status: 'reopened', delivery: { mode: 'pr', ...reviewedAt } }],
    [[...parts, part('FIX-1')], 3, { ...row, status: 'running', delivery: { mode: 'merge', ...reviewedAt } }],
    [[...parts, part('FIX-1'), part('FIX-2')], 3, { ...row, status: 'reopened', delivery: { mode: 'pr', ...reviewedAt } }],
    [[...parts, part('D', 'M')], 2, { ...row, status: 'reopened', delivery: { mode: 'pr', ...reviewedAt } }],
  ];
  const seen = { cases: 0, wait: 0, reserve: 0, push: 0, ended: 0 };
  for (const [table, n, run] of moments) for (const history of [past(5), []]) for (const plan of ['Pro', 'Max', 'Ultra', 'Team']) for (const credits of [true, false, null]) {
    const from = propose({ parts: table.map((p) => ({ ...p, size: p.size ?? 'M' })), versions: [], usage: account({ plan, credits: credits === true }) }, history).spend;
    for (const accept of [null, 'limit', 'credits', ...table.map((p) => p.id)]) for (const week of [20, 90, 97, 100, null]) for (const fable of [30, 95, 100]) {
      const usage = week === null ? {} : account({ plan, week, fable, credits: credits === true });
      if (credits === null && usage.plan) delete usage.plan.extraUsage;
      const word = accept && { word: accept === 'limit' ? 'limit' : 'credits', resetsAt: RESET, ...(table.some((p) => p.id === accept) ? { until: accept } : {}) };
      const state = (ended) => ({ ...run, authority: { allow: [], delegated: [] }, spend: { ...from, accept: word }, parts: table.map((p, k) => ({ ...p, ...(k < n ? early : k === n ? ended : { status: 'pending', startedAt: null }) })) });
      const [written, not] = [{ status: 'done', startedAt: START, doneAt: END }, { status: 'working', startedAt: START, doneAt: null }].map((ended) => check(state(ended), usage, { now: NOW }));
      assert.deepEqual(not, written, `${table[n].id} of ${table.length}, ${plan} ${week} % ${fable} % ${credits} ${accept}`);
      seen.cases += 1;
      seen.wait += not.do === 'wait';
      seen.reserve += not.reserve === true;
      seen.push += Boolean(not.push);
      if (week === 100 && credits && accept === table[n].id && table[n + 1] && !/^FIX/.test(table[n + 1].id)) { seen.ended += 1; assert.deepEqual([not.do, not.set['spend.accept']], ['wait', null]); }
    }
  }
  assert.ok(Object.values(seen).every((v) => v > 50), JSON.stringify(seen));
  // Checked by name: the USD of a wait leaves the ended part out, and a FIX's final review is still ahead.
  const on = account({ week: 97, credits: true });
  const wait = (ended) => check({ ...running({ parts: TABLE, usage: account({ credits: true }) }), parts: TABLE.map((p, k) => ({ ...p, ...(k ? { status: 'pending', startedAt: null } : ended) })) }, on, { now: NOW }).push[0];
  assert.equal(wait({ status: 'working', startedAt: START }), wait(early));
});

test('a word up to a part ends when that part is done (six readers)', () => {
  const s = (status) => running({ status, accept: { word: 'credits', resetsAt: RESET, until: 'B' } });
  const on = { week: 97, credits: true };
  const upTo = at(s(['done', 'pending', 'pending']), on);
  assert.deepEqual([upTo.do, upTo.next, 'spend.accept' in upTo.set], ['nothing', 'B', false]);
  const past = at(s(['done', 'done', 'pending']), on);
  assert.deepEqual([past.do, past.next, past.set['spend.accept']], ['wait', 'C', null]);
});

test('a run of more than a week goes on week by week, each with a part at least, and spends no credits without their word (review r1, F-1)', () => {
  // Five parts of some 49 % of a Pro week each (93 % at the high end).
  const parts = ['A', 'B', 'C', 'D', 'E'].map((id) => part(id, 'L'));
  const pro = (week, resetsAt, credits) => account({ plan: 'Pro', fable: null, week, resetsAt, credits });
  const first = propose({ parts, versions: [], usage: pro(1, RESET, true) }, past(5, 9), before(150));
  assert.ok(first.versions[0].week.total.mid > 200, JSON.stringify(first.versions[0].week.total));
  for (const [credits, order] of [[true, '|B|C|D|E'], [false, '|B|CD|E']]) {
    const s = { parts: parts.map((p, n) => ({ ...p, status: n ? 'pending' : 'done', startedAt: n ? null : '2027-03-01T00:00:00Z', session: null })), spend: first.spend };
    let [used, reset, now] = [60, Date.parse(RESET), before(100)];
    const started = [];
    for (let turn = 0; turn < 20 && s.parts.some((p) => p.status !== 'done'); turn += 1) {
      const next = s.parts.find((p) => p.status !== 'done');
      const r = check(s, pro(used, new Date(reset).toISOString(), credits), { now });
      if (r.do === 'wait') {
        assert.equal(Date.parse(r.resumeAt), reset);
        // The second week's counter starts at 3 %, the third at 1.
        [used, now, reset] = [started.length < 2 ? 3 : 1, reset + 300_000, reset + 7 * 24 * 3600_000];
        started.push('|');
        continue;
      }
      next.status = 'done';
      used += 49;
      if (credits) assert.ok(used <= 100, 'no credits spent');
      started.push(next.id);
    }
    assert.equal(started.join(''), order, `credits ${credits}`);
  }
  // A part of more than a week by itself waits for no third reset.
  const run = { parts: [{ ...part('A', 'S'), status: 'done', startedAt: '2027-03-01T00:00:00Z' }, { ...part('B', 'L'), status: 'pending', session: null }], spend: { ...first.spend, basis: { ...first.spend.basis, usdPerWeight: 40 } } };
  for (const credits of [true, false]) assert.deepEqual([40, 2, 8].map((w) => check(run, pro(w, RESET, credits), { now: before(100) }).do), ['wait', 'nothing', 'nothing']);
  assert.match(check(run, pro(2, RESET, true), { now: before(100) }).why, /would fit no better after another reset/);
});

test("Fable's counter alone never holds the run: at 90 % it warns, and at 100 % its rows count as their reserve", () => {
  const parts = [part('A', 'M'), part('B', 'L', opus('high'), FABLE), part('C', 'L')];
  const s = running({ parts, versions: [] });
  const r = at(s, { fable: 92 });
  assert.deepEqual([r.do, Object.keys(r.set)], ['nothing', ['spend.warnedAt.fable']]);
  assert.match(r.push[0], /Fable is at 92 %/);
  assert.deepEqual([r.takes.mid, at(s, { fable: 100 }).takes.mid], [6, 3]);
  // On a plan that does not include it, its rows go on their reserve, unless they named the credits (review r2, F-10).
  assert.equal(r.reserve, undefined);
  const pro = { plan: 'Pro', fable: null, credits: true, week: 0 };
  assert.deepEqual([at(s, pro).reserve, at({ ...s, spend: { ...s.spend, accept: { word: 'credits', resetsAt: RESET } } }, pro).reserve], [true, undefined]);
  // The credits turned off after the word: nothing pays them (review r3, F-5).
  assert.equal(at({ ...s, spend: { ...s.spend, accept: { word: 'credits', resetsAt: RESET } } }, { ...pro, credits: false }).reserve, true);
  const over = { ...s, parts: s.parts.map((p) => ({ ...p, status: 'done' })) };
  assert.deepEqual([at(over, pro).reserve, at({ ...over, finalReview: { ...opus('high'), firstRound: FABLE } }, pro).reserve], [undefined, true]);
  // With no row on it left, nobody is told.
  assert.equal(at(running(), { fable: 92 }).push, undefined);
});

test('the push: what happens next and what to say, once for each counter and reset at 90 %, and always at a wait (12)', () => {
  const s = running();
  const first = at(s, { week: 91 });
  assert.deepEqual([first.push.length, first.set['spend.warnedAt.all']], [1, RESET]);
  assert.match(first.push[0], /^Your week is at 91 %\. The run goes on; if the limit stops it, it waits for your «go on» after the reset, on Mon \d\d:00\.$/);
  s.spend.warnedAt = { all: RESET };
  assert.equal(at(s, { week: 95 }).push, undefined);
  assert.equal(at(s, { week: 95, resetsAt: '2027-03-15T21:00:00Z' }).push.length, 1);
  // Warned already, a wait still says itself.
  assert.match(at(s, { week: 97 }).push[0], /^Your week is at 97 %, and part B does not fit in what is left\. It waits for your «go on» after the reset, on Mon \d\d:00\. To start it now, say «go on»: it spends what is left of your week, and nothing else waits until that reset\.$/);
  // With the wake in the yes, it starts alone, if the app is still open.
  const alone = { ...s, authority: { delegated: [{ row: 'usage-limit-wake' }] } };
  assert.match(at(alone, { week: 97 }).push[0], /I start it by myself after the reset, on Mon \d\d:05, if the app is open; if it was not, say «go on»\. To start it now/);
  const paid = { ...alone, spend: running({ usage: account({ credits: true }) }).spend };
  assert.match(at(paid, { week: 97, credits: true }).push[0], /part B might go past the limit, which your credits would pay\. .* say «go on, and pay with credits»: until that reset, about \d+ USD \(up to \d+\)\.$/);
});

test('with the credits on, the push at 90 % never says that the limit stops the run (review r2, F-2)', () => {
  const on = { week: 91, credits: true };
  const table = { usage: account({ credits: true }) };
  const next = at(running(table), on).push[0];
  assert.match(next, /Part B starts; if it goes past the limit, it spends your credits\. To stop it, say «pause»\.$/);
  const last = at({ ...running({ ...table, status: ['done', 'done', 'done'] }), finalReview: opus('high') }, { ...on, week: 96 }).push[0];
  assert.match(last, /From here the final review, the delivery and the close go on, and what goes past the limit spends your credits\. To hold it, turn the credits off in the app/);
  for (const l of [next, last]) assert.doesNotMatch(l, /if the limit stops it/);
});

test('the final review\'s row goes on its reserve until it has run, and again at a redelivery; no wait touches a row (final review 3, F-2, F-4)', () => {
  const full = account({ fable: 100, credits: true });
  const ended = (more) => { const s = running({ usage: full, status: ['done', 'done', 'done'] }); s.parts.forEach((p, i) => { p.doneAt = `2027-03-01T1${i}:00:00Z`; }); return { ...s, finalReview: FABLE, status: 'running', delivery: { mode: 'merge', finalReview: [] }, ...more }; };
  const reserve = (s) => check(s, full, { now: NOW }).reserve;
  const ran = (at) => ({ delivery: { mode: 'merge', finalReview: [{ at, rounds: 1 }] } });
  assert.equal(reserve(ended()), true);
  // Run: by its entry, by a run already delivered, and by the close at its steps, though its findings were published open.
  assert.deepEqual([ended(ran('2027-03-01T12:30:00Z')), ended({ status: 'delivered' }), ended({ status: 'closing', closing: { phase: 'steps' } })].map(reserve), [undefined, undefined, undefined]);
  // A partial delivery's is not the last one's, nor the first delivery's that of a FIX after it: at its start, and once done.
  assert.equal(reserve(ended(ran('2027-03-01T11:30:00Z'))), true);
  const fix = (more) => { const s = ended(ran('2027-03-01T12:30:00Z')); return { ...s, status: 'reopened', parts: [...s.parts, { ...part('FIX-1', 'S'), ...more }] }; };
  assert.equal(reserve(fix({ status: 'done', doneAt: '2027-03-02T09:00:00Z' })), true);
  assert.deepEqual([reserve(fix({ status: 'working', critic: FABLE })), reserve(fix({ status: 'working' }))], [true, undefined]);
  // A wait: the check at the reset decides.
  const both = account({ week: 99, fable: 100, credits: true });
  const waits = check(running({ parts: [part('A', 'M'), part('B', 'L', opus('high'), FABLE)], versions: [], usage: both }), both, { now: NOW });
  assert.deepEqual([waits.do, waits.next, waits.reserve, waits.push.some((l) => l.startsWith('Fable'))], ['wait', 'B', undefined, false]);
});

test('the pushes say what is still ahead: at Fable\'s 100 %, with credits chosen, and at the close (final review 3, F-5)', () => {
  const parts = [part('A', 'M'), part('B', 'L', opus('high'), FABLE)];
  const says = (fable, accept) => { const u = account({ fable, credits: true }); const s = running({ parts, versions: [], usage: u }); s.spend.accept = accept ?? null; return check(s, u, { now: NOW }).push; };
  assert.deepEqual(says(100), ['Fable is at 100 %: its rows run on their reserve.']);
  const word = { word: 'credits', resetsAt: RESET };
  assert.deepEqual([says(100, word), says(95, word)], [['Fable is at 100 %: its rows stay on it, and your credits pay, as you chose.'], ['Fable is at 95 %: at 100 %, its rows stay on it, and your credits pay, as you chose.']]);
  // Credits not read: as every other push says it (final review 4, F-4).
  const unread = account({ fable: 100 });
  delete unread.plan.extraUsage;
  const chose = running({ parts, versions: [], usage: unread });
  chose.spend.accept = word;
  assert.deepEqual(check(chose, unread, { now: NOW }).push, ['Fable is at 100 %: its rows stay on it, and your credits pay, if they are on, as you chose.']);
  assert.match(propose({ parts, versions: [], usage: account({ fable: 100, credits: true }) }).block[0], / Fable's limit is at 100 %: its rows run on their reserve\. Your credits/);
  const on = account({ week: 96, credits: true });
  const last = (more, usage = on) => check({ ...running({ usage: account({ credits: true }), status: ['done', 'done', 'done'] }), ...more }, usage, { now: NOW }).push[0];
  // No final review runs with no row for it, nor in a delivery that publishes nothing (final review 4, F-4).
  for (const more of [{ finalReview: null, delivery: { mode: 'pr' } }, { finalReview: opus('high'), delivery: { mode: 'branch' } }, { finalReview: null, gates: [{ cmd: 'ci', ci: true }], delivery: { mode: 'pr' } }]) assert.match(last(more), /From here the delivery and the close go on,/);
  assert.match(last({ finalReview: opus('high'), delivery: { mode: 'pr' } }), /From here the final review, the delivery and the close go on,/);
  assert.match(last({ status: 'delivered', delivery: { mode: 'pr' } }), /From here the close goes on, and what goes past the limit spends your credits\./);
  assert.match(last({ closing: { phase: 'steps' }, delivery: { mode: 'merge' } }), /From here the delivery and the close go on,/);
  assert.match(last({ status: 'delivered' }, {}), /^I could not read your limits, and the close goes on: past any limit, your credits pay\./);
});

test('their word that the credits are off counts while the reading says nothing, and a listed 5-hour window is that limit on any plan (final review 3, F-3, F-7)', () => {
  const none = (week) => { const u = account({ week }); delete u.plan.extraUsage; return u; };
  const s = running({ usage: none(40) });
  s.spend.accept = { word: 'limit', resetsAt: RESET };
  assert.equal(check(s, none(93), { now: NOW }).do, 'wait');
  s.spend.counters.credits = false;
  assert.equal(check(s, none(93), { now: NOW }).do, 'nothing');
  assert.deepEqual([check(s, none(93), { now: NOW }).push.some((l) => /credits/.test(l)), check(s, account({ week: 93, credits: true }), { now: NOW }).do], [false, 'wait']);
  const listed = (label) => { const u = account({ credits: true }); u.plan.windows.unshift({ label, percentUsed: 12, resetsAt: RESET }); return propose({ usage: u }).block[0]; };
  for (const label of ['5-hour limit', '5h', 'Five-hour · all models']) assert.match(listed(label), /The 5-hour limit is not in the count: past it, your credits pay/, label);
  assert.doesNotMatch(listed('Monthly · extra'), /5-hour/);
});

test('credits not read are what the run last read, and not known are not off; a reading that fails is said once (final review, F-4)', () => {
  const none = (week) => { const u = account({ week }); delete u.plan.extraUsage; return u; };
  const s = (credits) => { const usage = account({ credits: credits === true }); if (credits === null) delete usage.plan.extraUsage; return running({ usage }); };
  assert.deepEqual([true, false, null].map((c) => s(c).spend.counters.credits), [true, false, null]);
  // B takes 4 % of the week, up to 8: at 93 % only its middle fits.
  assert.deepEqual([true, false, null].map((c) => check(s(c), none(93), { now: NOW }).do), ['wait', 'nothing', 'wait']);
  assert.match(check(s(null), none(93), { now: NOW }).push[0], /which your credits would pay, if they are on\. .*say «go on, and pay with credits»/);
  const paying = s(null);
  paying.spend.accept = { word: 'credits', resetsAt: RESET };
  assert.equal(check(paying, none(97), { now: NOW }).do, 'nothing');
  for (const usage of [{}, { plan: { status: 'unavailable' } }]) {
    const lost = check(s(true), usage, { now: NOW });
    assert.deepEqual([lost.do, lost.push, lost.set], ['nothing', ['I could not read your limits, and part B starts: past any limit, your credits pay. To stop it, say «pause».'], { 'spend.warnedAt.unread': new Date(NOW).toISOString().replace('.000Z', 'Z') }]);
    assert.match(check(s(null), usage, { now: NOW }).push[0], /your credits pay, if they are on\./);
    assert.equal(check(s(false), usage, { now: NOW }).push, undefined);
    const again = s(true);
    again.spend.warnedAt.unread = '2027-03-06T00:00:00Z';
    assert.equal(check(again, usage, { now: NOW }).push, undefined);
    assert.equal(check({ ...s(true), spend: { ...s(true).spend, accept: { word: 'credits', resetsAt: RESET } } }, usage, { now: NOW }).push, undefined);
  }
});

test('credits turned on after the table said otherwise are said once, and a run with no `spend` says them too (final review)', () => {
  const on = account({ credits: true });
  const s = running();
  const first = check(s, on, { now: NOW });
  assert.deepEqual([first.do, first.push.length, first.set], ['nothing', 1, { 'spend.counters.credits': true }]);
  assert.match(first.push[0], /^Your credits are on: a part starts only if .* past any limit, whatever is at work is charged/);
  s.spend.counters.credits = true;
  assert.equal(check(s, on, { now: NOW }).push, undefined);
  assert.deepEqual(check(s, account(), { now: NOW }).set, { 'spend.counters.credits': false });
  // A run of 0.7: nothing is held, and only credits off say nothing.
  const old = (usage) => check({ parts: TABLE }, usage, { now: NOW });
  assert.match(old(on).push[0], /^Your credits are on: past any limit/);
  assert.match(old({}).push[0], /^I could not read whether your credits are on/);
  assert.deepEqual([old(account()).push, old(account()).set], [undefined, {}]);
});

test('a FIX never waits, and with credits on it says each time that it may spend them (final review, F-3)', () => {
  const s = (credits) => { const r = running({ usage: account({ credits }), status: ['done', 'done', 'done'], warnedAt: { all: RESET } }); return { ...r, parts: [...r.parts, { ...part('FIX-1'), status: 'working', startedAt: null }] }; };
  const says = at(s(true), { week: 100, credits: true });
  assert.deepEqual([says.do, says.push], ['nothing', ['Your week is at 100 %, and FIX-1 starts all the same: it goes past the limit, which your credits would pay. To stop it, say «pause».']]);
  assert.deepEqual([at(s(true), { week: 40, credits: true }).push, at(s(false), { week: 100 }).push], [undefined, undefined]);
});

test('a reading with no reset takes the one the run knows, and one whose reset is past is a new week (review r2, F-6, F-7)', () => {
  const s = running();
  const none = { week: 97, resetsAt: null };
  assert.deepEqual([at(s, none).do, at(s, none).resumeAt], ['wait', RESET]);
  const NEXT = '2027-03-15T21:00:00Z';
  const later = Date.parse(RESET) + 3600_000;
  const waked = { ...s, scheduledWake: { status: 'scheduled', early: true, resumeAt: NEXT } };
  assert.equal(at(waked, none, later).resumeAt, NEXT);
  // Nothing known: it waits for their word alone.
  const blind = at({ ...s, authority: { allow: ['usage-limit-wake'] } }, none, later);
  assert.deepEqual([blind.resumeAt, /It waits for your «go on» after the reset\. /.test(blind.push[0])], [null, true]);
  assert.equal(at({ ...s, spend: { ...s.spend, accept: { word: 'limit', resetsAt: null } } }, none, later).do, 'nothing');
  // The old week's counter, read just after its reset.
  const stale = at(s, { week: 97 }, Date.parse(RESET) + 10_000);
  assert.deepEqual([stale.do, stale.push, stale.counters.all.percent], ['nothing', undefined, 0]);
});

test('one same reset read a moment apart is one: no second push, and the wake of the launch still matches (review r1, F-3)', () => {
  const early = '2027-03-08T20:59:59.893Z';
  assert.deepEqual([early, '2027-03-08T21:00:00.000Z', '2027-03-08T21:00:00.107Z'].map((resetsAt) => countersOf(account({ resetsAt })).all.resetsAt), [RESET, RESET, RESET]);
  assert.equal(countersOf(account({ resetsAt: null })).all.resetsAt, null);
  const s = running();
  const first = at(s, { week: 91, resetsAt: early });
  s.spend.warnedAt = { all: first.set['spend.warnedAt.all'] };
  assert.equal(at(s, { week: 92 }).push, undefined);
  assert.equal(at(s, { week: 97, resetsAt: early }).resumeAt, RESET);
});

test('check with nothing to compare says why and stops nothing: a state of 0.7, no history, no counters, nothing left', () => {
  const s = running();
  assert.match(at({ ...s, spend: undefined }, { week: 95 }).why, /no "spend"/);
  assert.equal(at({ ...s, spend: undefined }, { week: 95 }).push, undefined);
  assert.match(at(running({ history: [] }), {}).why, /no earlier run/);
  assert.match(check(s, null, { now: NOW }).why, /could not be read/);
  assert.match(at(running({ status: ['done', 'done', 'done'] }), { week: 95 }).why, /nothing is left/);
  // With no history the counter still warns.
  assert.equal(at(running({ history: [] }), { week: 95 }).push.length, 1);
});

// ---------------------------------------------------------------- the history and the command line

test('the basis is the median of the last 5 runs, with the pace of the repo from 3 on', () => {
  const lines = [...past(1, 99), ...past(5).map((l, n) => ({ ...l, run: `s${n}`, usd: (n + 1) * 100, restUsd: n < 2 ? (n + 1) * 20 : null, hours: n < 3 ? 10 : null }))];
  const b = basisOf(lines);
  assert.deepEqual([b.runs, b.usdPerWeight, b.rest, b.pace], [5, 3, 0.2, 24]);
  assert.deepEqual([basisOf(lines.slice(0, 3)).pace, basisOf([]).rest, basisOf([]).usdPerWeight], [11.5, 0.09, null]);
});

test('the hours are those of the parts, once where two overlap, without the waits of the trace', () => {
  const T = (h) => `2027-02-01T${h}:00:00Z`;
  const parts = [{ startedAt: T('08'), doneAt: T('12') }, { startedAt: T('11'), doneAt: T('14') }, { startedAt: T('20'), doneAt: T('21') }, { startedAt: T('22') }];
  assert.equal(hoursOf({ parts }), 7);
  assert.equal(hoursOf({ parts }, [{ at: T('08'), status: 'running' }, { at: T('09'), status: 'waiting' }, { at: T('11'), status: 'running' }, { at: T('14'), status: 'paused' }, { at: T('20'), status: 'running' }]), 5);
});

/** A repo with a delivered run, its parts' transcripts and the coordinator's. */
function repo({ transcripts = ['A', 'B'] } = {}) {
  const root = tmpDir();
  const runsDir = path.join(root, '.baton', 'runs');
  const projects = path.join(root, 'projects');
  const proj = path.join(projects, 'C--repo');
  fs.mkdirSync(path.join(runsDir, 'demo'), { recursive: true });
  fs.mkdirSync(proj, { recursive: true });
  // One message of 1M tokens in and out: 24 USD on Opus, 48 on Fable.
  const msg = (id, model = 'claude-opus-5-6') => ({ type: 'assistant', timestamp: '2026-12-03T09:00:00Z', message: { id, model, usage: { input_tokens: 1e6, output_tokens: 1e6 } } });
  const write = (file, rows) => fs.writeFileSync(path.join(proj, file), rows.map((r) => `${JSON.stringify(r)}\n`).join(''));
  for (const id of transcripts) write(`${id}.jsonl`, [{ type: 'queue-operation', content: `baton · part ${id} from root ${'a'.repeat(40)}: read and follow ${runsDir.replace(/\\/g, '/')}/demo/brief.md` }, { type: 'custom-title', customTitle: `baton · Demo · ${id}` }, msg(`m-${id}`), ...(id === 'B' ? [msg('f', 'claude-fable-5-2')] : [])]);
  write('chat.jsonl', [{ type: 'custom-title', customTitle: 'Launch demo' }, { ...msg('old'), timestamp: '2026-11-01T00:00:00Z' }, msg('k')]);
  const done = (p, h) => ({ ...p, status: 'done', startedAt: `2026-12-03T0${h}:00:00Z`, doneAt: `2026-12-03T0${h + 1}:00:00Z`, session: { id: `local_${p.id}`, name: `baton-demo-${p.id.toLowerCase()}` } });
  const state = { version: 2, run: 'demo', title: 'Demo', status: 'delivered', runDir: path.join(runsDir, 'demo'), startedAt: '2026-12-01T00:00:00Z', parts: [done(part('A', 'M'), 7), done(part('B', 'L'), 8)] };
  const save = (s) => fs.writeFileSync(path.join(runsDir, 'demo', 'state.json'), JSON.stringify(s));
  save(state);
  const run = (args, input) => spawnSync(process.execPath, [script, ...args, '--projects', projects], { encoding: 'utf8', input: JSON.stringify(input) });
  return { runsDir, projects, state, save, run, stateFile: path.join(runsDir, 'demo', 'state.json') };
}

test('estimate gives a finished run with no line its own, from its transcripts, once; a dry run writes nothing', () => {
  const l = repo();
  const input = { parts: TABLE, versions: CHEAPER, usage: account() };
  const dry = l.run(['estimate', l.runsDir, '--dry-run'], input);
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(JSON.parse(dry.stdout).basis.runs, 1);
  assert.deepEqual(readHistory(l.runsDir), []);
  assert.equal(l.run(['estimate', l.runsDir], input).status, 0);
  assert.deepEqual(readHistory(l.runsDir), [{ run: 'demo', at: '2026-12-03T09:00:00Z', usd: 96, restUsd: null, fableUsd: 48, weight: 21.6, hours: 2, plan: null }]);
  // The line is there: the transcripts are not read again.
  fs.rmSync(l.projects, { recursive: true });
  assert.equal(JSON.parse(l.run(['estimate', l.runsDir], input).stdout).basis.usdPerWeight, 96 / 21.6);
});

test('a run whose transcripts are gone, or only in part, has a line with no usd, and is not estimated with', () => {
  const l = repo({ transcripts: ['A'] });
  const r = l.run(['estimate', l.runsDir], { parts: TABLE, usage: account() });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readHistory(l.runsDir)[0].usd, null);
  assert.equal(JSON.parse(r.stdout).basis.runs, 0);
});

test('a line: a part with no size counts as the mean and is named; a second delivery takes the place of the first', () => {
  const l = repo();
  const u = { roles: { implementer: { fable: 0 } }, parts: { A: { implementer: { usd: 10 } }, B: { implementer: { usd: 20 } } }, partsWithoutTranscript: [], coordinatorFound: true, coordinatorSinceStart: 3 };
  const unsized = { ...l.state, parts: l.state.parts.map(({ size, ...p }) => p), spend: { plan: 'Max' } };
  const line = lineOf(unsized, u);
  assert.deepEqual([line.weight, line.unsized, line.usd, line.restUsd, line.plan], [21.6, ['A', 'B'], 30, 3, 'Max']); // 2 × 3 × 3.6
  writeLine(l.runsDir, line);
  writeLine(l.runsDir, { ...line, usd: 40 });
  assert.deepEqual(readHistory(l.runsDir).map((x) => x.usd), [40]);
});

test('check on the command line reads the state and get_usage\'s answer, and writes nothing', () => {
  const l = repo();
  const r = propose({ parts: [part('A', 'M'), part('B', 'L')], versions: [] });
  l.save({ ...l.state, status: 'running', parts: l.state.parts.map((p) => (p.id === 'B' ? { ...p, status: 'pending', startedAt: null, doneAt: null } : p)), spend: r.spend });
  const before_ = fs.readFileSync(l.stateFile, 'utf8');
  const cli = (args, input) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', input: JSON.stringify(input) });
  const out = cli(['check', l.stateFile], account());
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual([JSON.parse(out.stdout).do, JSON.parse(out.stdout).next], ['nothing', 'B']);
  assert.equal(fs.readFileSync(l.stateFile, 'utf8'), before_);
  assert.match(JSON.parse(cli(['check', l.stateFile], {}).stdout).why, /could not be read/);
  for (const args of [['spend'], ['check', `${l.stateFile}.none`], ['check', l.stateFile, '--part', 'B']]) assert.equal(cli(args, {}).status, 2, args.join(' '));
});

test('a night whose next part does not fit, through the state: the wait, its wake, two resets, a wake lost, and each word of the person in it (22, D-115)', () => {
  const night = '2026-11-02T03:00:00Z';
  const [RESETS, LATER] = ['2026-11-02T21:00:00Z', '2026-11-09T21:00:00Z'];
  const wake = (resetsAt, at) => ({ id: `cron ${resetsAt}`, resumeAt: resetsAt, wakeAt: resetsAt.replace(':00:00Z', ':05:00Z'), scheduledAt: at, status: 'scheduled', endedAt: null, why: null, early: true });
  const template = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'templates', 'state.json'), 'utf8'));
  const week = (percent, { credits = false, resetsAt = RESETS } = {}) => account({ week: percent, resetsAt, credits });
  const apply = (s, ev, now) => { const out = applyEvent(s, { event: 'update', ...ev }, { now }); assert.deepEqual(validateState(out, { now: new Date(now) }), []); return out; };
  const look = (s, answer, now) => check({ ...s, parts: s.parts.map((p) => (p.id === 'P2' ? { ...p, status: 'done' } : p)) }, answer, { now: Date.parse(now) });
  /** The run at the change after P2, with P3 left: 4 % of the week (to 7) before its reset, or `times` as much. */
  const launched = (times = 1, credits = false) => {
    const s = structuredClone(template);
    s.spend.counters.credits = credits;
    s.authority.delegated.push({ row: 'usage-limit-wake', scope: 'this run', at: '2026-11-01T10:05:00Z', words: 'sí, lanza' });
    const { accepted, actual, ...row } = { ...s.parts[2].implementer, model: 'opus', effort: 'max' };
    s.parts[2].implementer = { ...row, actual: null };
    s.spend = { ...s.spend, basis: { ...s.spend.basis, usdPerWeight: 5 * times, pace: s.spend.basis.pace * times }, versions: [{ name: 'cheaper 1', parts: { P3: { implementer: { ...row, effort: 'medium', reason: 'cheaper version: P3 at medium' } } } }] };
    s.scheduledWake = wake(RESETS, '2026-11-01T10:10:00Z');
    return s;
  };
  const pause = (s, r, now) => apply(s, { set: { ...r.set, status: 'paused', paused: { at: '$now', from: 'running', parts: [], next: 'P3', held: [], waiting: null, reason: 'usage-limit', resumeAt: r.resumeAt } } }, now);
  const wait = (credits, percent, times) => {
    const s = launched(times, credits);
    const r = look(s, week(percent, { credits }), night);
    assert.deepEqual([r.do, r.next, r.resumeAt, r.push.length], ['wait', 'P3', RESETS, 1]);
    return pause(s, r, night);
  };
  const up = (s, more, now) => apply(s, { ...more, set: { status: 'running', paused: null, ...more.set } }, now);

  // Credits off and on: the wake of the launch ends the pause, the new week starts the part, and the next wake is set.
  for (const [credits, percent] of [[false, 98], [true, 94]]) {
    const paused = wait(credits, percent);
    assert.equal(paused.scheduledWake.status, 'scheduled');
    const then = '2026-11-02T21:05:10Z';
    const fired = apply(paused, { wake: true, trace: { origin: 'scheduled' }, set: { 'scheduledWake.status': 'fired', 'scheduledWake.endedAt': '$now' } }, then);
    assert.equal(look(fired, week(1, { credits, resetsAt: LATER }), then).do, 'nothing');
    const on = up(fired, { set: { scheduledWake: wake(LATER, '$now') } }, then);
    assert.deepEqual([on.status, on.scheduledWake.resumeAt], ['running', LATER]);
    // The second reset of the same run: its wait is another one, on that week's wake.
    const second = look(on, week(98, { credits, resetsAt: LATER }), '2026-11-08T03:00:00Z');
    assert.deepEqual([second.do, second.resumeAt, second.push.length], ['wait', LATER, 1]);
    pause(on, second, '2026-11-08T03:00:00Z');
  }

  // The app closed and its wake lost: their «continúa» after the reset takes it up, with nothing to choose.
  const lost = wait(false, 98);
  const monday = '2026-11-03T08:00:00Z';
  assert.equal(look(lost, week(4, { resetsAt: LATER }), monday).do, 'nothing');
  assert.equal(up(lost, { person: 'continúa', set: { scheduledWake: wake(LATER, '$now') } }, monday).status, 'running');

  // «sigue» in the wait: the part starts now, the week's wake stays, and nothing waits again before that reset.
  const early = '2026-11-02T07:00:00Z';
  const went = up(wait(false, 98), { person: 'sigue', set: { 'spend.accept': { word: 'limit', resetsAt: RESETS } } }, early);
  assert.deepEqual([look(went, week(99), early).do, look(went, week(99), early).push, went.scheduledWake.status], ['nothing', undefined, 'scheduled']);
  // With the credits on it is no choice of them; the words that name them are.
  assert.equal(look(up(wait(true, 94), { person: 'sigue', set: { 'spend.accept': { word: 'limit', resetsAt: RESETS } } }, early), week(96, { credits: true }), early).do, 'wait');
  const pays = up(wait(true, 94), { person: 'sigue, y paga con créditos', set: { 'spend.accept': { word: 'credits', resetsAt: RESETS } } }, early);
  assert.equal(look(pays, week(99, { credits: true }), early).do, 'nothing');

  // «baja a la más barata 1»: its rows, whole, as the state holds them. The part fits now, or the wait stands.
  const held = wait(false, 96, 1.5);
  const lowered = apply(held, { person: 'baja a la más barata 1', parts: held.spend.versions[0].parts, set: { 'spend.estimate': held.spend.versions[0].estimate ?? null } }, early);
  assert.deepEqual([lowered.parts[2].implementer.effort, lowered.status], ['medium', 'paused']);
  assert.deepEqual([96, 100].map((p) => look(lowered, week(p), early).do), ['nothing', 'wait']);
});
