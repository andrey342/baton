import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { applyEvent, validateState } from '../state.mjs';
import { MARGIN, SIZES, SIZE_UNKNOWN, basisOf, check, correctionOf, countersOf, estimate, hoursOf, lineOf, median, rangeOf, readHistory, spendOf, weightOf, withVersion, writeLine } from '../spend.mjs';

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
const CHEAP = { what: 'a row lower', loses: 'a little' };
const CHEAPER = [
  { ...CHEAP, name: 'cheaper 1', parts: { B: { implementer: opus('high') }, C: { implementer: opus('high') } } },
  { ...CHEAP, name: 'cheaper 2', parts: { B: { implementer: opus('medium') }, C: { implementer: opus('low') } } },
];
/** So many runs of a repo that each spent `usd` for each unit of weight, their coordinator at the rest of the default. */
const past = (n, usd = 5, more = {}) => Array.from({ length: n }, (_, i) => ({ run: `r${i}`, at: `2027-02-0${i + 1}T00:00:00Z`, usd: usd * 100, weight: 100, restUsd: null, hours: null, plan: 'Ultra', ...more }));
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

test('the correction at each part change of the measured runs leaves the total below the real one no more often than the launch did (22, D-115)', () => {
  let [n, launch, corrected] = [0, 0, 0];
  for (const { run, basis } of measured) {
    const said = sum(run.parts, 'w') * basis.usdPerWeight;
    run.parts.slice(0, -1).forEach((_, k) => {
      const [done, left] = [run.parts.slice(0, k + 1), run.parts.slice(k + 1)];
      const spent = sum(done, 'usd');
      const times = correctionOf(spent, sum(done, 'w') * basis.usdPerWeight);
      assert.ok(times >= 1, 'what is left is never below what the launch said');
      n += 1;
      if (said < sum(run.parts, 'usd')) launch += 1;
      if (spent + sum(left, 'w') * basis.usdPerWeight * times < sum(run.parts, 'usd')) corrected += 1;
    });
  }
  assert.ok(corrected <= launch, `${corrected} of ${n}, and the launch ${launch}`);
  assert.deepEqual([n, launch, corrected], [97, 59, 57]);
});

// ---------------------------------------------------------------- the estimate

test("the person's example: half of an Ultra week, 30 % left, 48 hours to the reset (22, D-115)", () => {
  const basis = { usdPerWeight: 1, rest: 0, pace: 15.4, runs: 5 };
  const at = (plan) => spendOf({ total: 1475, fable: 0 }, basis, countersOf(account({ plan, week: 70 })), NOW);
  const ultra = at('Ultra');
  assert.deepEqual(ultra.week.total, { low: 35, mid: 50, high: 95 });
  const { low, mid, high, free, verdict } = ultra.week.before;
  assert.deepEqual([low, mid, high, free, verdict], [17, 25, 48, 30, 'tight']);
  assert.deepEqual([ultra.week.after.mid, ultra.week.after.free, ultra.week.after.verdict, ultra.verdict], [25, 100, 'fits', 'tight']);
  const max = at('Max');
  assert.deepEqual([max.week.before.mid, max.week.before.verdict, max.verdict], [53, 'no', 'no']);
});

test('the estimate is the weight by the repo\'s USD per weight, plus the coordinator, against the plan\'s week', () => {
  const r = propose();
  // A 7.2, B and C 4 × (4.8 + 0.6) = 21.6 each: 50.4 × 5 = 252, and 9 % more.
  assert.equal(r.versions[0].weight, 50.4);
  assert.deepEqual(r.versions[0].usd, { low: 192, mid: 275, high: 522 });
  assert.deepEqual(r.versions[0].week.total, { low: 6, mid: 9, high: 18 });
  assert.equal(r.versions[0].verdict, 'fits');
  assert.equal(r.options, null);
  assert.deepEqual(r.versions.map((v) => v.savesPercent), [undefined, 29, 41]);
  assert.match(r.block[0], /^Spend: 9 % \(between 6 and 18\) of your week on Ultra, other chats not counted\. You are at 40 %; it resets on [^.]*\. It fits\.$/);
  assert.deepEqual([r.spend.version, r.spend.ifShort, r.spend.payCredits, r.spend.basis.usdPerWeight, r.spend.versions.length], ['recommended', 'cheaper', false, 5, 2]);
  assert.deepEqual(r.spend.notes, []);
});

test('the range: the low end is rounded down, the high one to the nearest, and what is spent is never 0', () => {
  assert.deepEqual([rangeOf(9), rangeOf(8), rangeOf(0.2), rangeOf(0)], [{ low: 6, mid: 9, high: 17 }, { low: 5, mid: 8, high: 15 }, { low: 0, mid: 1, high: 1 }, { low: 0, mid: 0, high: 0 }]);
});

test('a repo with no run says so, and the cheaper versions still say what they save', () => {
  const r = propose({}, []);
  assert.match(r.block[0], /^Spend: with no earlier run in this repo, it cannot be estimated\. You are at 40 %/);
  assert.deepEqual(r.versions.map((v) => [v.usd, v.verdict]), [[null, null], [null, null], [null, null]]);
  assert.deepEqual(r.versions.slice(1).map((v) => v.savesPercent), [29, 41]);
  assert.match(r.block[1], /^Cheaper 1 · a row lower: 29 % less than the table\. What it risks: a little\.$/);
  assert.equal(r.options, null);
  assert.equal(r.spend.basis.usdPerWeight, null);
  // A run whose transcripts are gone is no run to estimate with.
  assert.match(propose({}, past(2, 5, { usd: null })).block[0], /^Spend: with no earlier run/);
});

test('with fewer than 3 runs it never surely fits, and says how many it stands on; its options wait for figures that do not fit', () => {
  const one = propose({}, past(1));
  assert.equal(one.versions[0].verdict, 'tight');
  assert.match(one.block[0], /It fits, estimated with 1 run\.$/);
  assert.equal(one.options, null);
  assert.match(propose({}, past(2)).block[0], /It fits, estimated with 2 runs\.$/);
  assert.equal(propose({}, past(3)).versions[0].verdict, 'fits');
  assert.match(propose({}, past(3)).block[0], /It fits\.$/);
});

test('an unknown plan, or get_usage not read: the USD with no per cent, and it is said', () => {
  const team = propose({ usage: account({ plan: 'Team' }) });
  assert.equal(team.versions[0].usd.mid, 275);
  assert.deepEqual([team.versions[0].week, team.versions[0].verdict, team.options], [null, null, null]);
  assert.match(team.spend.notes[0], /no figure for the plan Team/);
  assert.match(team.block[0], /^Spend: about 275 USD \(between 192 and 522\) at the API price; its per cent of your week is not known\.$/);
  for (const usage of [undefined, null, { plan: { status: 'unavailable' } }, { plan: { status: 'not_applicable' } }]) {
    const none = propose({ usage });
    assert.deepEqual([none.versions[0].usd.mid, none.versions[0].week], [275, null]);
    assert.match(none.spend.notes[0], /could not be read/);
  }
  assert.match(propose({ usage: account({ week: null }) }).spend.notes[0], /week's counter/);
});

test('what is estimated is called so: Max, Pro, Sonnet; the 5-hour limit; the credits', () => {
  const max = propose({ parts: [part('A', 'M'), part('B', 'L', opus('xhigh'), FABLE), part('C', 'L', opus('xhigh'))], usage: account({ plan: 'max', credits: true }) });
  assert.match(max.spend.notes[0], /Fable's share on Max/);
  assert.match(max.block[0], /^Spend \(estimated\): .*5-hour/);
  // Opus alone on Max is measured.
  assert.match(propose({ usage: account({ plan: 'Max' }) }).block[0], /^Spend: /);
  assert.match(max.block.at(-1), /if none does, a part that does not fit in what is left of the week, or any at 90 %, waits for the reset\. .* the app charges credits\.$/);
  const pro = propose({ parts: [part('A', 'M', { model: 'sonnet', effort: 'high' }), part('B', 'L', opus('xhigh'), FABLE), part('C', 'L', opus('xhigh'))], usage: account({ plan: 'Pro', fable: null }) });
  assert.match(pro.spend.notes.join('; '), /the week of Pro.*Sonnet and Haiku/);
  assert.match(pro.block[0], /^Spend \(estimated\): .*does not include Fable/);
  assert.equal(pro.versions[0].fable, null);
});

test('the promotion halves what a use takes until its date, and only the part of the run before it', () => {
  const week = (now, resetsAt) => propose({ usage: account({ week: 0, resetsAt }), versions: [] }, past(5), Date.parse(now)).versions[0].week;
  const inside = week('2026-12-28T00:00:00Z', '2027-01-03T21:00:00Z');
  const after = week('2027-01-04T00:00:00Z', '2027-01-10T21:00:00Z');
  assert.deepEqual([inside.total.mid, after.total.mid], [5, 9]);
  // 12 hours of it at 11.5 USD an hour are half of the run's 275 USD.
  assert.equal(week('2027-01-03T12:00:00Z', '2027-01-10T21:00:00Z').total.mid, 7);
});

test('Fable counts in the week and in its own limit, by the weight of its rows; none in a table without it', () => {
  assert.equal(propose().versions[0].fable, null);
  const parts = [part('A', 'M'), part('B', 'L', opus('high'), FABLE)];
  const r = propose({ parts, versions: [{ ...CHEAP, name: 'cheaper 1', parts: { B: { critic: opus('high') } } }] });
  // Its Critic: 4 × 10.5 / 5 = 8.4 of weight, 42 USD.
  assert.equal(r.versions[0].fableUsd, 42);
  assert.deepEqual(r.versions[0].fable.total, { low: 4, mid: 7, high: 13 });
  assert.equal(r.versions[0].week.total.mid, Math.round((30 * 5 * 1.09 - 42) / 29.5 + 42 / 12));
  assert.equal(r.versions[1].fable, null);
  assert.match(r.block[0], /and 7 % \(between 4 and 13\) of Fable's limit/);
  // Its own limit alone does not turn the run's verdict; its rows have a reserve, and at 100 % they already run on it.
  const short = propose({ parts, versions: [], usage: account({ fable: 95 }) });
  assert.deepEqual([short.versions[0].verdict, short.versions[0].fable.verdict], ['fits', 'no']);
  assert.match(short.block[0], /It fits\. Fable's own limit does not reach: its rows then run on their reserve\.$/);
  assert.equal(propose({ parts, versions: [], usage: account({ fable: 100 }) }).versions[0].fableUsd, 0);
});

test("with no estimate, Fable's meter is said when its rows may meet its limit", () => {
  const parts = [part('A', 'M'), part('B', 'L', opus('high'), FABLE)];
  const line = (fable, more = {}) => propose({ parts, versions: [], usage: account({ fable }), ...more }, []).block[0];
  assert.match(line(71), /Fable's limit is at 71 %: at 100 % its rows run on their reserve\.$/);
  assert.match(line(null), /Fable's meter was not given/);
  for (const l of [line(40), line(71, { parts: TABLE }), propose({ parts, versions: [], usage: account({ fable: 71 }) }).block[0]]) assert.doesNotMatch(l, /limit is at|meter/);
});

test('the final review on Fable, its first round too, is said and not counted', () => {
  assert.match(propose({ finalReview: FABLE }).block[0], /not measured/);
  assert.match(propose({ finalReview: { ...opus('high'), firstRound: FABLE } }).block[0], /not measured/);
  assert.doesNotMatch(propose({ finalReview: opus('high') }).block[0], /final review/);
  assert.deepEqual(propose({ finalReview: FABLE }).versions, propose().versions);
});

test('the reset splits the spend: in an hour nearly all goes after it, in six days all before', () => {
  const usage = account({ week: 97 });
  const soon = propose({ usage }, past(5), before(1)).versions[0];
  assert.deepEqual([soon.week.before.usd, soon.week.before.mid, soon.week.after.mid, soon.verdict], [11.5, 1, 9, 'fits']);
  const far = propose({ usage }, past(5), before(6 * 24)).versions[0];
  assert.deepEqual([far.week.before.mid, far.week.after, far.verdict], [9, null, 'no']);
  assert.match(propose({ usage }, past(5), before(1)).block[0], /Before the reset, 1 % .* with 3 % left; after it, 9 % /);
});

test('when it is tight or does not fit: what is cheaper, the parts of now, the wait, the credits and a saved reset', () => {
  const none = propose({ usage: account({ week: 97 }) }, past(5), before(100));
  assert.equal(none.versions[0].verdict, 'no');
  assert.deepEqual(none.options.cheaper, []);
  assert.deepEqual(none.options.partsNow, { parts: ['A'], holdBefore: 'B', resumeAt: RESET });
  assert.deepEqual(none.options.wait, { resumeAt: RESET, verdict: 'fits' });
  assert.equal(none.options.credits, undefined);
  assert.match(none.options.savedReset, /cannot see it/);
  // Launched knowing it does not fit, it goes on.
  assert.equal(none.spend.ifShort, 'go-on');
  const paid = propose({ usage: account({ week: 97, credits: true }) }, past(5), before(100));
  assert.ok(paid.options.credits.usd.mid > 100 && paid.options.credits.usd.high > paid.options.credits.usd.mid, JSON.stringify(paid.options.credits));
  assert.deepEqual([paid.spend.ifShort, paid.spend.payCredits], ['cheaper', false]);
  const tight = propose({ usage: account({ week: 88 }) });
  assert.equal(tight.versions[0].verdict, 'tight');
  assert.deepEqual(tight.options.cheaper, [{ name: 'cheaper 2', verdict: 'fits' }]);
  assert.equal(tight.spend.ifShort, 'cheaper');
  // The version chosen brings the state's fields with it: what went on knowing it did not fit now has a way down.
  assert.deepEqual(none.versions[2].pick.set['spend.version'], 'cheaper 2');
  const down = propose({ usage: account({ week: 78 }) }, past(5), before(100));
  assert.deepEqual([down.spend.ifShort, down.versions.map((v) => v.pick?.set['spend.ifShort'])], ['cheaper', [undefined, 'cheaper', 'cheaper']]);
});

test('the block: a line for the spend and one for each cheaper version when it fits; the ways out only when it may not', () => {
  const fits = propose().block;
  assert.equal(fits.length, 3);
  assert.match(fits[1], /^Cheaper 1 · a row lower: 2 % less of your week\. What it risks: a little\.$/);
  assert.match(fits[2], /^Cheaper 2 · .* If it stops fitting half way, the parts left take the first cheaper one that fits\.$/);
  for (const l of fits) assert.doesNotMatch(l, /weight|median|USD|\br\d\b/);
  // Little of the week is still a saving.
  assert.match(propose({}, past(5, 0.5)).block[1], /: under 1 % less of your week\./);
  assert.deepEqual(propose({ versions: [] }).block.slice(1), ['No cheaper version keeps what the parts need.']);
  const none = propose({ usage: account({ week: 97 }) }, past(5), before(100)).block;
  assert.equal(none.length, 4);
  assert.equal(none[3], 'To make it fit: «A now», the rest after the reset; «launch it after the reset»; or a saved limit reset, if you have one: I cannot see it. Launched as it is, the limit stops it on the way and it goes on after the reset.');
  assert.doesNotMatch(none[2], /half way/);
  assert.match(propose({ usage: account({ week: 88 }) }).block[3], /^To make it fit: «cheaper 2» \(it fits\);/);
  const paid = propose({ usage: account({ week: 97, credits: true }) }, past(5), before(100)).block;
  assert.match(paid[3], /«launch, and pay with credits», about \d+ USD \(up to \d+\)/);
  assert.match(paid[4], /^If it stops fitting half way, the parts left take a cheaper version that fits; if none does, a part that does not fit/);
  assert.match(propose({ usage: account({ week: 88, credits: true }) }).block[3], /«launch, and pay with credits», up to \d+ USD;/);
  // With nothing to estimate by, 90 % still holds what nobody approved to pay.
  assert.match(propose({ usage: account({ credits: true }) }, []).block.at(-1), /^At 90 % of the week, the next part waits for the reset\./);
});

test("a version's pick holds whole rows: nothing of the state's row is lost when it takes its place (review r1, F-6)", () => {
  const parts = [part('A', 'M'), { ...part('B', 'L', { ...opus('xhigh'), skills: ['ui'], reason: 'why' }, { ...FABLE, skills: ['api'], when: 'the diff touches the API' }), reviewer: { ...opus('high'), skills: ['x'] } }];
  const r = propose({ parts, versions: [{ ...CHEAP, name: 'cheaper 1', parts: { B: { implementer: opus('high'), critic: opus('high') } } }] });
  assert.deepEqual(r.versions[1].pick.parts, { B: {
    implementer: { model: 'opus', effort: 'high', skills: ['ui'], reason: 'cheaper 1: a row lower' },
    critic: { model: 'opus', effort: 'high', skills: ['api'], when: 'the diff touches the API', reason: 'cheaper 1: a row lower' },
  } });
  assert.equal(r.versions[0].pick, undefined);
});

test('what the table cannot mean is refused, and says which row', () => {
  const refuses = (input, re) => assert.throws(() => propose(input), re);
  refuses({ parts: [] }, /"parts" is the table/);
  refuses({ parts: [{ ...part('A', 'M'), size: undefined }], versions: [] }, /part A: "size" is S, M or L/);
  refuses({ parts: [part('A', 'M', { model: 'gpt', effort: 'high' })], versions: [] }, /part A, implementer: "gpt"/);
  refuses({ versions: [{ ...CHEAP, name: 'x', parts: { Z: {} } }] }, /no part Z/);
  refuses({ versions: [{ name: 'x', parts: { B: { implementer: opus('high') } } }] }, /what it risks losing/);
  refuses({ versions: [{ ...CHEAP, name: 'x', parts: { B: { reviewer: null } } }] }, /never takes a review out/);
  refuses({ versions: [{ ...CHEAP, name: 'x', parts: { A: { implementer: opus('xhigh') } } }] }, /x is not cheaper/);
});

test('the weight is the rule of models.md: the size by the implementer and a fifth of each reader, Haiku by its size', () => {
  assert.deepEqual(weightOf([part('A', 'S', { model: 'haiku', effort: 'high' })]), { total: 0.05 * 1.5 + 0.6, fable: 0 });
  const w = weightOf([part('B', 'L', opus('high'), FABLE)]);
  assert.ok(Math.abs(w.total - 22.8) < 1e-9 && Math.abs(w.fable - 8.4) < 1e-9);
  assert.equal(weightOf([part('A', 'M', opus('huge'))]), null);
  // A row that leaves Fable leaves its reserve.
  assert.equal(withVersion([part('B', 'L', opus('high'), FABLE)], { parts: { B: { critic: opus('high') } } })[0].critic.reserve, undefined);
});

// ---------------------------------------------------------------- the part change

/** A run at the change after A, with what A spent. */
function running({ history = past(5), now = NOW, spentA = 36, status = ['done', 'pending', 'pending'], usage, parts = TABLE, versions = CHEAPER, ...spend } = {}) {
  const r = propose({ parts, versions, ...(usage ? { usage } : {}) }, history, now);
  return {
    coordinator: { model: 'opus', effort: 'xhigh' },
    parts: parts.map((p, n) => ({ ...p, status: status[n], session: null })),
    spend: { ...r.spend, parts: { A: { usd: spentA, fableUsd: 0 } }, ...spend },
  };
}
const at = (state, usage, now = NOW) => check(state, account(usage), { now });

test('check: what is left, corrected upwards alone, against the counter, which other chats fill too', () => {
  const ok = at(running(), { week: 45 });
  assert.deepEqual([ok.do, ok.correction, ok.left.verdict, ok.push], ['nothing', 1, 'fits', undefined]);
  assert.equal(ok.left.usd.mid, Math.round(43.2 * 5 * 1.09));
  assert.deepEqual(ok.set, {});
  // A spent half of what was said: what is left stays. Twice as much: it doubles.
  assert.equal(at(running({ spentA: 18 }), {}).left.usd.mid, ok.left.usd.mid);
  const more = at(running({ spentA: 72 }), {});
  assert.deepEqual([more.correction, more.left.usd.mid], [2, Math.round(2 * 43.2 * 5 * 1.09)]);
});

test('check with «cheaper»: the first version that stops being a «no», with its rows for the STATE', () => {
  // B and C: 235 USD, 8 % (to 15) of the week.
  const tight = at(running(), { week: 90 });
  assert.deepEqual([tight.do, tight.left.verdict], ['nothing', 'tight']);
  const r = at(running(), { week: 93 });
  assert.deepEqual([r.do, r.version, r.left.verdict], ['cheaper', 'cheaper 1', 'tight']);
  assert.equal(r.set['spend.version'], 'cheaper 1');
  assert.deepEqual(Object.keys(r.parts), ['B', 'C']);
  assert.deepEqual([r.parts.B.implementer.effort, r.parts.B.reviewer], ['high', undefined]);
  assert.match(r.push[0], /week is at 93 %.*the parts left go on with cheaper 1/);
  assert.equal(at(running(), { week: 96 }).version, 'cheaper 2');
});

test('check with «cheaper» and no version that fits lowers nothing, and the run goes on', () => {
  const r = at(running(), { week: 99 });
  assert.deepEqual([r.do, r.parts, r.set['spend.version']], ['nothing', undefined, undefined]);
  assert.match(r.why, /no cheaper version does/);
  assert.match(r.push[0], /the run goes on/);
  // After the rows were lowered, only what is cheaper than them is looked at.
  const lowered = running();
  lowered.parts = withVersion(lowered.parts, CHEAPER[1]);
  assert.equal(at(lowered, { week: 97 }).do, 'nothing');
});

test('check lowers a session already open only when the chat is at the new row or above', () => {
  const open = running();
  open.parts[1].session = { id: 'local_b' };
  const r = at(open, { week: 93 });
  assert.deepEqual([r.kept, r.sessions], [[], [{ part: 'B', session: 'local_b', model: 'opus', effort: 'high' }]]);
  open.coordinator.effort = 'medium';
  const kept = at(open, { week: 93 });
  assert.deepEqual([kept.version, kept.kept, Object.keys(kept.parts)], ['cheaper 1', ['B'], ['C']]);
  assert.deepEqual(kept.sessions, []);
});

test('check never lowers a part that has started, nor waits before it (review r1, F-8)', () => {
  for (const status of ['working', 'paused']) {
    const s = running({ status: ['done', status, 'pending'] });
    s.parts[1].session = { id: 'local_b' };
    const r = at(s, { week: 93 });
    assert.deepEqual([r.do, Object.keys(r.parts), r.kept, r.sessions], ['cheaper', ['C'], [], []], status);
    // What it still spends counts in what is left.
    assert.equal(at(s, { week: 45 }).left.usd.mid, at(running(), { week: 45 }).left.usd.mid);
  }
  const last = running({ status: ['done', 'done', 'working'], ifShort: 'wait' });
  assert.deepEqual([at(last, { week: 98 }).do, at(last, { week: 98 }).why], ['nothing', 'nothing is left to start']);
});

test('check with «wait» and with «go-on»', () => {
  const wait = at(running({ ifShort: 'wait' }), { week: 95 });
  assert.deepEqual([wait.do, wait.resumeAt], ['wait', RESET]);
  assert.match(wait.push[0], /waits for the reset/);
  assert.equal(at(running({ ifShort: 'wait' }), { week: 60 }).do, 'nothing');
  const on = at(running({ ifShort: 'go-on' }), { week: 95 });
  assert.deepEqual([on.do, on.left.verdict], ['nothing', 'no']);
  // What does not fit is after the reset: waiting now changes nothing.
  const long = running({ ifShort: 'wait', history: past(5, 80) });
  const after = at(long, { week: 0 }, before(1));
  assert.deepEqual([after.left.week.before.verdict, after.left.week.after.verdict, after.do], ['fits', 'no', 'nothing']);
});

test('a run of more than a week goes on week by week, each with a part at least, and spends no credits without their word', () => {
  // Four parts of some 50 % of a Pro week each (95 % at the high end): more than two weeks of it.
  const parts = ['A', 'B', 'C', 'D', 'E'].map((id) => part(id, 'L'));
  const pro = (week, resetsAt, credits) => account({ plan: 'Pro', fable: null, week, resetsAt, credits });
  const WEEK_MS = 7 * 24 * 3600_000;
  const first = propose({ parts, versions: [], usage: pro(1, RESET, true) }, past(5, 9), before(150));
  assert.ok(first.versions[0].week.total.mid > 200, JSON.stringify(first.versions[0].week.total));
  assert.match(first.block[0], /It does not fit\. It is more than a week of your limit: it goes on after each reset\./);
  assert.doesNotMatch(propose({ usage: account({ week: 97 }) }).block.join(), /more than a week/);
  for (const [credits, ifShort] of [[true, 'cheaper'], [true, 'go-on'], [false, 'wait']]) {
    const s = { coordinator: { model: 'opus', effort: 'high' }, parts: parts.map((p, n) => ({ ...p, status: n ? 'pending' : 'done', session: null })), spend: { ...first.spend, ifShort, parts: { A: { usd: 129.6, fableUsd: 0 } } } };
    let [used, reset, now] = [60, Date.parse(RESET), before(100)];
    const started = [];
    for (let turn = 0; turn < 20 && s.parts.some((p) => p.status !== 'done'); turn += 1) {
      const next = s.parts.find((p) => p.status !== 'done');
      const r = check(s, pro(used, new Date(reset).toISOString(), credits), { now });
      if (r.do === 'wait') {
        assert.equal(Date.parse(r.resumeAt), reset);
        [used, now, reset] = [1, reset + 300_000, reset + WEEK_MS];
        started.push('|');
        continue;
      }
      assert.equal(r.do, 'nothing', r.why);
      next.status = 'done';
      s.spend.parts[next.id] = { usd: 129.6, fableUsd: 0 };
      used += 50;
      if (credits) assert.ok(used <= 100, 'no credits spent');
      started.push(next.id);
    }
    // Without credits to spend, a last part whose middle fits is tried.
    assert.equal(started.join(''), credits ? '|B|C|D|E' : '|B|C|DE', `${credits} ${ifShort}`);
  }
  // A part of more than a week by itself waits for no third reset.
  const huge = { ...first.spend, basis: { ...first.spend.basis, usdPerWeight: 40 }, parts: {} };
  const run = { coordinator: { model: 'opus', effort: 'high' }, parts: [{ ...part('B', 'L'), status: 'pending', session: null }], spend: huge };
  assert.deepEqual([40, 2, 8].map((w) => check(run, pro(w, RESET, true), { now: before(100) }).do), ['wait', 'nothing', 'nothing']);
  assert.match(check(run, pro(2, RESET, true), { now: before(100) }).why, /would fit no better after another reset/);
});

test('check after a launch that was known not to fit goes on', () => {
  const s = running({ usage: account({ week: 97 }), now: before(100) });
  assert.equal(s.spend.ifShort, 'go-on');
  assert.equal(at(s, { week: 98 }, before(90)).do, 'nothing');
});

test('check with the credits on: nothing nobody approved is paid', () => {
  const on = { credits: true };
  // Not chosen: a cheaper version, and with none that fits, or at 90 % of the week, the reset.
  const spent = { history: past(5, 10), spentA: 72 };
  assert.deepEqual([at(running(spent), { ...on, week: 89 }).do, at(running(spent), { ...on, week: 89 }).version], ['cheaper', 'cheaper 1']);
  assert.equal(at(running({ history: past(5, 30), spentA: 216 }), { ...on, week: 89 }).do, 'wait');
  const ninety = at(running(), { ...on, week: 90 });
  assert.deepEqual([ninety.do, ninety.left.verdict], ['wait', 'tight']);
  // The same after a launch that did not fit.
  const s = running({ usage: account({ week: 97, credits: true }), now: before(100) });
  assert.equal(at(s, { ...on, week: 98 }, before(90)).do, 'wait');
  // «Go on» does not choose them; naming them does.
  const word = at(running({ history: past(5, 30), spentA: 216, ifShort: 'go-on' }), { ...on, week: 89 });
  assert.deepEqual([word.do, /has to name them/.test(word.why)], ['wait', true]);
  assert.equal(at(running({ ifShort: 'go-on', payCredits: true }), { ...on, week: 95 }).do, 'nothing');
});

test("Fable's counter alone never holds the run: at 90 % it warns, and at 100 % its rows count as their reserve", () => {
  const parts = [part('A', 'M'), part('B', 'L', opus('high'), FABLE), part('C', 'L')];
  const s = running({ parts, versions: [], spentA: 36 });
  const r = at(s, { fable: 92 });
  assert.deepEqual([r.do, r.left.verdict, Object.keys(r.set)], ['nothing', 'fits', ['spend.warnedAt.fable']]);
  assert.match(r.push[0], /Fable is at 92 %/);
  assert.equal(at(s, { fable: 100 }).left.fableUsd, 0);
  // With no row on it left, nobody is told.
  assert.equal(at(running(), { fable: 92 }).push, undefined);
});

test('one push for each counter and each reset (12)', () => {
  const s = running();
  const first = at(s, { week: 91 });
  assert.equal(first.push.length, 1);
  assert.equal(first.set['spend.warnedAt.all'], RESET);
  s.spend.warnedAt = { all: RESET };
  assert.equal(at(s, { week: 95 }).push, undefined);
  assert.equal(at(s, { week: 95, resetsAt: '2027-03-15T21:00:00Z' }).push.length, 1);
});

test('one same reset read a moment apart is one: no second push, and the wake of the launch still matches (review r1, F-3)', () => {
  const early = '2027-03-08T20:59:59.893Z';
  assert.deepEqual([early, '2027-03-08T21:00:00.000Z', '2027-03-08T21:00:00.107Z'].map((resetsAt) => countersOf(account({ resetsAt })).all.resetsAt), [RESET, RESET, RESET]);
  assert.equal(countersOf(account({ resetsAt: null })).all.resetsAt, null);
  const s = running({ ifShort: 'wait' });
  const first = at(s, { week: 95, resetsAt: early });
  assert.deepEqual([first.push.length, first.resumeAt], [1, RESET]);
  s.spend.warnedAt = { all: first.set['spend.warnedAt.all'] };
  assert.equal(at(s, { week: 96 }).push, undefined);
});

test('holdBefore: the run waits at that part until the reset the launch saw, and goes on after it', () => {
  const s = running({ holdBefore: 'B' });
  const r = at(s, { week: 45 });
  assert.deepEqual([r.do, r.resumeAt], ['wait', RESET]);
  assert.equal(at({ ...s, spend: { ...s.spend, holdBefore: 'C' } }, { week: 45 }).do, 'nothing');
  const after = at(s, { week: 1, resetsAt: '2027-03-15T21:00:00Z' }, Date.parse(RESET) + 1000);
  assert.deepEqual([after.do, after.set['spend.holdBefore']], ['nothing', null]);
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

test('check on the command line adds what the part that ended spent, and writes nothing', () => {
  const l = repo();
  const r = propose({ parts: [part('A', 'M'), part('B', 'L'), part('C', 'L')], versions: [] });
  const s = { ...l.state, status: 'running', parts: [...l.state.parts.map((p) => (p.id === 'B' ? { ...p, status: 'working' } : p)), { ...part('C', 'L'), status: 'pending' }], spend: { ...r.spend, parts: { A: { usd: 24, fableUsd: 0 } } } };
  l.save(s);
  const before_ = fs.readFileSync(l.stateFile, 'utf8');
  const out = l.run(['check', l.stateFile, '--part', 'B'], account());
  assert.equal(out.status, 0, out.stderr);
  const printed = JSON.parse(out.stdout);
  assert.deepEqual(printed.set['spend.parts'], { A: { usd: 24, fableUsd: 0 }, B: { usd: 72, fableUsd: 48 } });
  // B has ended for it, before the state says so: C alone is left.
  assert.equal(printed.left.usd.mid, Math.round(14.4 * 5 * 1.09));
  assert.equal(fs.readFileSync(l.stateFile, 'utf8'), before_);
  // The rounds by claude -p that its result declares, before the state has them.
  const cli = l.run(['check', l.stateFile, '--part', 'B', '--reviewer-usage', 'r1 41200 tokens; a1 14.10 USD (claude -p)'], account());
  assert.deepEqual(JSON.parse(cli.stdout).set['spend.parts'].B, { usd: 86.1, fableUsd: 48 });
  assert.equal(l.run(['check', l.stateFile, '--part', 'B', '--reviewer-usage', 'r1 cheap'], account()).status, 2);
  const gone = l.run(['check', l.stateFile, '--part', 'C'], account());
  assert.match(JSON.parse(gone.stdout).notMeasured, /part C's transcript was not found/);
  assert.match(l.run(['check', l.stateFile, '--part', 'Z'], account()).stderr, /no part Z/);
  assert.equal(l.run(['spend'], {}).status, 2);
});

test('check on a part that a subagent of the chat did, with what it started itself, and nothing of the rest of the chat (D-114)', () => {
  const l = repo({ transcripts: ['A'] });
  const r = propose({ parts: [part('A', 'M'), part('B', 'L'), part('C', 'L')], versions: [] });
  const b = { ...l.state.parts[1], status: 'working', session: null, subagentIds: ['w1'] };
  l.save({ ...l.state, status: 'running', parts: [l.state.parts[0], b, { ...part('C', 'L'), status: 'pending' }], spend: { ...r.spend, parts: { A: { usd: 24, fableUsd: 0 } } } });
  const dir = path.join(l.projects, 'C--repo', 'chat', 'subagents');
  fs.mkdirSync(dir, { recursive: true });
  const agent = (id, meta, model) => {
    fs.writeFileSync(path.join(dir, `agent-${id}.jsonl`), `${JSON.stringify({ type: 'assistant', timestamp: '2026-12-03T09:00:00Z', message: { id: `m-${id}`, model, usage: { input_tokens: 1e6, output_tokens: 1e6 } } })}\n`);
    fs.writeFileSync(path.join(dir, `agent-${id}.meta.json`), JSON.stringify(meta));
  };
  agent('w1', { agentType: 'general-purpose' }, 'claude-opus-5-6');
  agent('c1', { agentType: 'baton:reviewer', parentAgentId: 'w1' }, 'claude-fable-5-2');
  agent('x1', { agentType: 'baton:worker' }, 'claude-opus-5-6'); // the chat's own
  const out = l.run(['check', l.stateFile, '--part', 'B', '--coordinator-title', 'Launch demo'], account());
  assert.equal(out.status, 0, out.stderr);
  const printed = JSON.parse(out.stdout);
  assert.deepEqual(printed.set['spend.parts'].B, { usd: 72, fableUsd: 48 });
  assert.equal(printed.notMeasured, undefined);
  // With no title the chat is not found, and it says so.
  assert.match(JSON.parse(l.run(['check', l.stateFile, '--part', 'B'], account()).stdout).notMeasured ?? '', /part B/);
});

test("the run past its estimate at a part's change: what check prints goes in the state as it is, the week's wake serves the wait, and its turn goes on (22, D-115)", () => {
  const at = '2026-11-01T12:00:00Z';
  const RESETS = '2026-11-02T21:00:00Z';
  const wake = (over = {}) => ({ id: 'cron_w', resumeAt: RESETS, wakeAt: '2026-11-02T21:05:00Z', scheduledAt: at, status: 'scheduled', endedAt: null, why: null, early: true, ...over });
  const template = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'templates', 'state.json'), 'utf8'));
  const launched = (spend = {}) => {
    const s = structuredClone(template);
    s.authority.delegated.push({ row: 'usage-limit-wake', scope: 'this run', at, words: 'sí, lanza' });
    // P3 has a dearer row, which its cheaper version lowers.
    Object.assign(s.parts[2].implementer, { model: 'opus', effort: 'max' });
    s.spend = { ...s.spend, versions: [{ name: 'cheaper 1', parts: { P3: { implementer: opus('high') } } }], ...spend };
    s.scheduledWake = wake();
    return s;
  };
  const valid = (s, now) => assert.deepEqual(validateState(s, { now: new Date(now) }), []);
  const ended = (s, answer, now = at) => check({ ...s, parts: s.parts.map((p) => (p.id === 'P2' ? { ...p, status: 'done' } : p)) }, answer, { now: Date.parse(now) });
  const week = (percent, credits = false) => account({ week: percent, resetsAt: RESETS, credits });
  valid(launched(), at);

  // `cheaper`: P3 on its cheaper row, one push, and nothing to answer.
  const s = launched();
  const down = ended(s, week(97));
  assert.deepEqual([down.do, down.version, down.push.length], ['cheaper', 'cheaper 1', 1]);
  const lowered = applyEvent(s, { event: 'update', set: down.set, parts: down.parts }, { now: at });
  valid(lowered, at);
  assert.deepEqual([lowered.parts[2].implementer.effort, lowered.spend.version, lowered.spend.warnedAt.all, lowered.waiting], ['high', 'cheaper 1', RESETS, null]);

  // Credits on, and nobody chose them: at 90 % it waits for the reset, and the wake of the launch is the one that ends the pause.
  const paid = launched();
  const hold = ended(paid, week(97, true));
  assert.deepEqual([hold.do, hold.resumeAt], ['wait', RESETS]);
  const paused = applyEvent(paid, { event: 'update', set: { ...hold.set, status: 'paused', paused: { at: '$now', from: 'running', parts: [], next: 'P3', held: [], waiting: null, reason: 'usage-limit', resumeAt: hold.resumeAt } } }, { now: at });
  valid(paused, at);
  const then = '2026-11-02T21:05:10Z';
  const fired = applyEvent(paused, { event: 'update', wake: true, trace: { origin: 'scheduled' }, set: { 'scheduledWake.status': 'fired', 'scheduledWake.endedAt': '$now' } }, { now: then });
  const on = applyEvent(fired, { event: 'update', set: { status: 'running', paused: null, scheduledWake: wake({ id: 'cron_x', resumeAt: '2026-11-09T21:00:00Z', wakeAt: '2026-11-09T21:05:00Z', scheduledAt: '$now' }) } }, { now: then });
  valid(on, then);
  assert.deepEqual([on.status, on.scheduledWake.id, on.scheduledWake.scheduledAt], ['running', 'cron_x', then]);
  // The new week holds nothing back, and nothing is asked.
  assert.equal(ended(on, account({ week: 1, credits: true, resetsAt: '2026-11-09T21:00:00Z' }), then).do, 'nothing');
});
