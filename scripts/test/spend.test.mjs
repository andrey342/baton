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
const CHEAP = { what: 'a row lower', loses: 'It may lose a little' };
const CHEAPER = [
  { ...CHEAP, parts: { B: { implementer: opus('high') }, C: { implementer: opus('high') } } },
  { ...CHEAP, parts: { B: { implementer: opus('medium') }, C: { implementer: opus('low') } } },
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
  assert.deepEqual([ultra.week.before, ultra.week.free, ultra.week.after, ultra.verdict], [25, 30, 25, 'tight']);
  const max = at('Max');
  assert.deepEqual([max.week.before, max.verdict], [53, 'no']);
});

test('the estimate is the weight by the repo\'s USD per weight, plus the coordinator, against the plan\'s week', () => {
  const r = propose();
  // A 7.2, B and C 4 × (4.8 + 0.6) = 21.6 each: 50.4 × 5 = 252, and 9 % more.
  assert.equal(r.versions[0].weight, 50.4);
  assert.deepEqual(r.versions[0].usd, { low: 192, mid: 275, high: 522 });
  assert.deepEqual(r.versions[0].week.total, { low: 6, mid: 9, high: 18 });
  assert.equal(r.versions[0].verdict, 'fits');
  assert.deepEqual(r.versions.map((v) => v.savesPercent), [undefined, 29, 41]);
  assert.match(r.block[0], /^Spend: about 9 % of your week on Ultra \(3 times in 4, between 6 and 18\), other chats not counted\. You are at 40 %; it resets on [^.]*\. It fits\.$/);
  assert.deepEqual([r.spend.accept, r.spend.basis.usdPerWeight, r.spend.versions.map((v) => v.name)], [null, 5, ['cheaper 1', 'cheaper 2']]);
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
  assert.match(r.block[1], /^Cheaper 1 · a row lower: 29 % less than the table\. It may lose a little\.$/);
  assert.equal(r.spend.basis.usdPerWeight, null);
  // A run whose transcripts are gone is no run to estimate with.
  assert.match(propose({}, past(2, 5, { usd: null })).block[0], /^Spend: with no earlier run/);
});

test('with fewer than 3 runs it never surely fits, and says how many it stands on', () => {
  const one = propose({}, past(1));
  assert.equal(one.versions[0].verdict, 'tight');
  assert.match(one.block[0], /It seems to fit; there is only 1 run to estimate it by\.$/);
  // The ways out are for figures that do not fit.
  assert.equal(one.block.length, 3);
  assert.match(propose({}, past(2)).block[0], /there are only 2 runs to estimate it by\.$/);
  assert.match(propose({ usage: account({ week: 88 }) }, past(1)).block[0], /It is tight: it may not fit; there is only 1 run to estimate it by\.$/);
  assert.equal(propose({}, past(3)).versions[0].verdict, 'fits');
  assert.match(propose({}, past(3)).block[0], /It fits\.$/);
});

test('an unknown plan, or get_usage not read: the USD with no per cent, and it is said', () => {
  const team = propose({ usage: account({ plan: 'Team' }) });
  assert.equal(team.versions[0].usd.mid, 275);
  assert.deepEqual([team.versions[0].week, team.versions[0].verdict, team.block.length], [null, null, 3]);
  assert.match(team.spend.notes[0], /no figure for the plan Team/);
  assert.match(team.block[0], /^Spend: about 275 USD at the API price \(3 times in 4, between 192 and 522\); its per cent of your week is not known\.$/);
  for (const usage of [undefined, null, { plan: { status: 'unavailable' } }, { plan: { status: 'not_applicable' } }]) {
    const none = propose({ usage });
    assert.deepEqual([none.versions[0].usd.mid, none.versions[0].week], [275, null]);
    assert.match(none.spend.notes[0], /could not be read/);
  }
  assert.match(propose({ usage: account({ week: null }) }).spend.notes[0], /week's counter/);
});

test('a figure that nobody measured says so beside it, on the screen: the week of Pro, Fable on Max', () => {
  const parts = [part('A', 'M', { model: 'sonnet', effort: 'high' }), part('B', 'L', opus('xhigh'), FABLE), part('C', 'L', opus('xhigh'))];
  const max = propose({ parts, usage: account({ plan: 'max' }) });
  assert.match(max.block[0], /^Spend: about \d+ % of your week on Max .* and \d+ % \(estimated\) of Fable's limit.*5-hour/);
  assert.match(max.spend.notes[0], /Fable's share on Max/);
  // With no meter of Fable's its figure is only in the week's.
  assert.match(propose({ parts, usage: account({ plan: 'Max', fable: null }) }).block[0], /% \(estimated\) of your week/);
  for (const plan of ['Max', 'Ultra']) assert.doesNotMatch(propose({ usage: account({ plan }) }).block[0], /estimated/);
  const pro = propose({ parts, usage: account({ plan: 'Pro', fable: null }) });
  assert.match(pro.block[0], /^Spend: about \d+ % \(estimated\) of your week on Pro/);
  assert.match(pro.spend.notes.join('; '), /the week of Pro.*Sonnet and Haiku/);
  assert.equal(pro.versions[0].fable, null);
});

test("a cheaper version that saves nothing of the week is not shown, and the line has one sentence on Fable at most (critic-3-r1, F-5)", () => {
  const parts = [part('A', 'M'), part('B', 'L', opus('xhigh'), FABLE)];
  const versions = [{ ...CHEAP, parts: { B: { implementer: opus('high') } } }, { ...CHEAP, what: 'the Critic on Opus too', parts: { B: { implementer: opus('high'), critic: opus('high') } } }];
  // Fable is not in a Pro week, so its Critic on Opus adds to it.
  const pro = propose({ parts, versions, usage: account({ plan: 'Pro', fable: 80 }) });
  assert.deepEqual(pro.spend.versions.map((v) => v.name), ['cheaper 1']);
  assert.equal(pro.block.filter((l) => /^Cheaper/.test(l)).length, 1);
  assert.match(pro.block[0], /only credits pay its rows/);
  assert.doesNotMatch(pro.block[0], /reserve/);
  const ultra = propose({ parts, versions });
  assert.match(ultra.block[2], /^Cheaper 2 · the Critic on Opus too: \d+ % of your week and nothing of Fable's limit\. It may lose a little\.$/);
  // One that only trades a row on Fable: nothing saved, nothing shown, and it is said.
  const only = propose({ parts, versions: [{ ...CHEAP, parts: { B: { critic: opus('high') } } }], usage: account({ plan: 'Pro', fable: null }) });
  assert.deepEqual([only.spend.versions, only.block[1]], [[], 'No cheaper version: it would lose what the parts need, or save nothing.']);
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
  assert.match(propose({ finalReview: FABLE }).block[0], /, plus the final review on Fable, which is not measured, other chats/);
  assert.match(propose({ finalReview: { ...opus('high'), firstRound: FABLE } }).block[0], /not measured/);
  assert.doesNotMatch(propose({ finalReview: opus('high') }).block[0], /final review/);
  assert.deepEqual(propose({ finalReview: FABLE }).versions, propose().versions);
});

test('the reset splits the spend: in an hour nearly all goes after it, in six days all before', () => {
  const usage = account({ week: 97 });
  const soon = propose({ usage }, past(5), before(1)).versions[0];
  assert.deepEqual([soon.week.before, soon.week.after, soon.verdict], [0, 9, 'fits']);
  const far = propose({ usage }, past(5), before(6 * 24)).versions[0];
  assert.deepEqual([far.week.before, far.week.after, far.verdict], [9, 0, 'no']);
  // Said only when it may not fit, and with no ranges.
  assert.doesNotMatch(propose({ usage }, past(5), before(1)).block[0], /Before the reset/);
  assert.match(propose({ usage }, past(5), before(10)).block[0], /Before the reset, 4 %, with 3 % left; the rest, in the new week\. It does not fit\./);
});

test('the block: a line for the spend and one for each cheaper version when it fits; one more, only when it may not, says what happens and what to say instead', () => {
  const fits = propose().block;
  assert.equal(fits.length, 3);
  assert.equal(fits[1], 'Cheaper 1 · a row lower: 7 % of your week instead of 9. It may lose a little.');
  assert.equal(fits[2], 'Cheaper 2 · a row lower: 6 % of your week. It may lose a little.');
  for (const l of fits) assert.doesNotMatch(l, /weight|median|USD|half way|\br\d\b/);
  assert.match(propose({}, past(5, 0.5)).block[1], /: under 1 % less of your week\./);
  assert.deepEqual(propose({ versions: [] }).block.slice(1), ['No cheaper version: it would lose what the parts need, or save nothing.']);

  const last = (usage, more = {}, hours = 100) => propose({ usage: account(usage), ...more }, past(5), before(hours)).block.at(-1);
  const saved = 'a saved limit reset, if you have one: I cannot see it.';
  const wake = /on Mon \d\d:05/;
  const said = (l) => l.replace(wake, 'on <wake>');
  // Tight: all of it by its middle, and a version that fits.
  assert.equal(said(last({ week: 88 })), `As it is: I go on, and what does not fit I finish alone on <wake>. Or «cheaper 2», which fits; or ${saved}`);
  assert.equal(said(last({ week: 94 })), `As it is: I do what fits (up to B, more or less) and go on alone on <wake>. Or «cheaper 2», which may fit; or ${saved}`);
  assert.equal(said(last({ week: 100 })), `As it is: I start A, and if the limit cuts it I go on alone on <wake>. Or ${saved}`);
  // With credits on, what they would cost; and the first part waits too.
  assert.match(last({ week: 88, credits: true }), /; or «pay with credits», up to \d+ USD; or a saved/);
  assert.match(last({ week: 97, credits: true }), /^As it is: A waits for the reset, and I start it alone on .*«pay with credits», about \d+ USD \(up to \d+\)/);
  assert.match(propose({ usage: account({ credits: true }) }).block[0], /It fits\. Your credits are on: a part at work that goes past the limit spends them\.$/);
  // More than a week.
  const long = propose({ usage: account({ plan: 'Pro', fable: null }) }, past(5, 9), before(100));
  assert.match(long.block[0], /\. It is more than a week of your limit: it goes on after each reset\./);
  assert.match(long.block.at(-1), /^As it is: I do what fits each week and go on alone after each reset, the next one on Mon/);
  assert.match(last({ week: 99, resetsAt: null }), /go on alone after the reset\./);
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
    parts: parts.map((p, n) => ({ ...p, status: status[n], startedAt: status[n] === 'pending' ? null : '2027-03-01T00:00:00Z', session: null })),
    spend: { ...r.spend, parts: { A: { usd: spentA, fableUsd: 0 } }, ...spend },
  };
}
const at = (state, usage, now = NOW) => check(state, account(usage), { now });

test('check: the next part alone, its figure corrected upwards alone, against what the counter has left (22 g, D-115)', () => {
  // B weighs 21.6: 118 USD, 4 % (to 8) of the week.
  const ok = at(running(), { week: 45 });
  assert.deepEqual([ok.do, ok.next, ok.takes, ok.correction, ok.push, ok.set], ['nothing', 'B', { low: 2, mid: 4, high: 8 }, 1, undefined, {}]);
  // A spent half of what was said: B's figure stays. Twice as much: it doubles.
  assert.equal(at(running({ spentA: 18 }), {}).takes.mid, 4);
  assert.deepEqual([at(running({ spentA: 72 }), {}).correction, at(running({ spentA: 72 }), {}).takes.mid], [2, 8]);
  // Its middle has to fit; that C does not is C's to say.
  assert.deepEqual([95, 96, 97].map((week) => at(running(), { week }).do), ['nothing', 'nothing', 'wait']);
  const wait = at(running(), { week: 97 });
  assert.equal(wait.resumeAt, RESET);
  assert.match(wait.why, /part B takes 4 % of the week, up to 8 %, and 3 % is left/);
  // A part that has started is not looked at, and with none left to start nothing waits.
  assert.equal(at(running({ status: ['done', 'working', 'pending'] }), { week: 45 }).next, 'C');
  // But for the first of a launch, `working` before its session starts.
  const launch = running({ status: ['working', 'pending', 'pending'] });
  launch.parts[0].startedAt = null;
  assert.equal(at(launch, { week: 45 }).next, 'A');
  const last = at(running({ status: ['done', 'done', 'working'] }), { week: 98 });
  assert.deepEqual([last.do, last.why], ['nothing', 'nothing is left to start']);
});

test('check with the credits on: nothing that nobody approved is paid', () => {
  const on = { credits: true };
  // Its high end has to fit, and at 90 % of the week nothing starts, whatever it takes.
  const big = { history: past(5, 10), spentA: 72 };
  assert.deepEqual([80, 86].map((week) => at(running(big), { ...on, week }).do), ['nothing', 'wait']);
  assert.equal(at(running(big), { week: 86 }).do, 'nothing');
  assert.deepEqual([89, 90].map((week) => at(running(), { ...on, week }).do), ['nothing', 'wait']);
  assert.match(at(running(), { ...on, week: 90 }).why, /nobody chose to pay with credits/);
  // With nothing to estimate by, 90 % still holds.
  assert.equal(at(running({ history: [] }), { ...on, week: 95 }).do, 'wait');
});

test('their word on the wait: «go on» holds until its reset and never chooses the credits; naming them does (review r1, F-2)', () => {
  const said = (accept, usage, now) => at(running({ accept, warnedAt: { all: RESET } }), usage, now);
  assert.deepEqual(['limit', 'credits'].map((a) => said(a, { week: 97 }).do), ['nothing', 'nothing']);
  assert.deepEqual(['limit', 'credits'].map((a) => said(a, { week: 97, credits: true }).do), ['wait', 'nothing']);
  assert.equal(said('limit', { week: 97 }).set['spend.accept'], undefined);
  // The next week's wait is another one: «limit» is over, and the credits stay chosen.
  const next = { week: 97, resetsAt: '2027-03-15T21:00:00Z' };
  const later = said('limit', next, Date.parse(RESET) + 3600_000);
  assert.deepEqual([later.do, later.set['spend.accept']], ['wait', null]);
  const paid = said('credits', { ...next, credits: true }, Date.parse(RESET) + 3600_000);
  assert.deepEqual([paid.do, 'spend.accept' in paid.set], ['nothing', false]);
  assert.match(paid.push[0], /past the limit it spends your credits, as you chose/);
});

test('a run of more than a week goes on week by week, each with a part at least, and spends no credits without their word (review r1, F-1)', () => {
  // Five parts of some 49 % of a Pro week each (93 % at the high end).
  const parts = ['A', 'B', 'C', 'D', 'E'].map((id) => part(id, 'L'));
  const pro = (week, resetsAt, credits) => account({ plan: 'Pro', fable: null, week, resetsAt, credits });
  const first = propose({ parts, versions: [], usage: pro(1, RESET, true) }, past(5, 9), before(150));
  assert.ok(first.versions[0].week.total.mid > 200, JSON.stringify(first.versions[0].week.total));
  for (const [credits, order] of [[true, '|B|C|D|E'], [false, '|B|CD|E']]) {
    const s = { parts: parts.map((p, n) => ({ ...p, status: n ? 'pending' : 'done', session: null })), spend: { ...first.spend, parts: { A: { usd: 129.6, fableUsd: 0 } } } };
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
      s.spend.parts[next.id] = { usd: 129.6, fableUsd: 0 };
      used += 49;
      if (credits) assert.ok(used <= 100, 'no credits spent');
      started.push(next.id);
    }
    assert.equal(started.join(''), order, `credits ${credits}`);
  }
  // A part of more than a week by itself waits for no third reset.
  const run = { parts: [{ ...part('B', 'L'), status: 'pending', session: null }], spend: { ...first.spend, basis: { ...first.spend.basis, usdPerWeight: 40 } } };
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
  // With no row on it left, nobody is told.
  assert.equal(at(running(), { fable: 92 }).push, undefined);
});

test('the push: what happens next and what to say, once for each counter and reset at 90 %, and always at a wait (12)', () => {
  const s = running();
  const first = at(s, { week: 91 });
  assert.deepEqual([first.push.length, first.set['spend.warnedAt.all']], [1, RESET]);
  assert.match(first.push[0], /^Your week is at 91 %\. The run goes on; if the limit stops it, it waits for your «go on» after the reset\.$/);
  s.spend.warnedAt = { all: RESET };
  assert.equal(at(s, { week: 95 }).push, undefined);
  assert.equal(at(s, { week: 95, resetsAt: '2027-03-15T21:00:00Z' }).push.length, 1);
  // Warned already, a wait still says itself.
  assert.match(at(s, { week: 97 }).push[0], /^Your week is at 97 %, and part B does not fit in what is left\. It waits for your «go on» after the reset, on Mon \d\d:00\. Say «go on» to start it now\.$/);
  // With the wake in the yes, it starts alone.
  const alone = { ...s, authority: { delegated: [{ row: 'usage-limit-wake' }] } };
  assert.match(at(alone, { week: 97 }).push[0], /I start it alone after the reset, on Mon \d\d:05, with the app open\. Say «go on» to start it now\.$/);
  assert.match(at(alone, { week: 97, resetsAt: null }).push[0], /It waits for your «go on» after the reset\./);
  assert.match(at(alone, { week: 97, credits: true }).push[0], /part B might go past the limit, which your credits would pay\. .* Say «go on, and pay with credits» to start it now\.$/);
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
  assert.equal(printed.next, 'C');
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

test('a night whose next part does not fit, through the state: the wait, its wake, two resets, a wake lost, and each word of the person in it (22, D-115)', () => {
  const night = '2026-11-02T03:00:00Z';
  const [RESETS, LATER] = ['2026-11-02T21:00:00Z', '2026-11-09T21:00:00Z'];
  const wake = (resetsAt, at) => ({ id: `cron ${resetsAt}`, resumeAt: resetsAt, wakeAt: resetsAt.replace(':00:00Z', ':05:00Z'), scheduledAt: at, status: 'scheduled', endedAt: null, why: null, early: true });
  const template = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'templates', 'state.json'), 'utf8'));
  const week = (percent, { credits = false, resetsAt = RESETS } = {}) => account({ week: percent, resetsAt, credits });
  const apply = (s, ev, now) => { const out = applyEvent(s, { event: 'update', ...ev }, { now }); assert.deepEqual(validateState(out, { now: new Date(now) }), []); return out; };
  const look = (s, answer, now) => check({ ...s, parts: s.parts.map((p) => (p.id === 'P2' ? { ...p, status: 'done' } : p)) }, answer, { now: Date.parse(now) });
  /** The run at the change after P2, with P3 left: some 50 USD, 1 % of the week (to 3), or `times` as much. */
  const launched = (times = 1) => {
    const s = structuredClone(template);
    s.authority.delegated.push({ row: 'usage-limit-wake', scope: 'this run', at: '2026-11-01T10:05:00Z', words: 'sí, lanza' });
    const { accepted, actual, ...row } = { ...s.parts[2].implementer, model: 'opus', effort: 'max' };
    s.parts[2].implementer = { ...row, actual: null };
    s.spend = { ...s.spend, basis: { ...s.spend.basis, usdPerWeight: 5 * times }, parts: {}, versions: [{ name: 'cheaper 1', parts: { P3: { implementer: { ...row, effort: 'medium', reason: 'cheaper version: P3 at medium' } } } }] };
    s.scheduledWake = wake(RESETS, '2026-11-01T10:10:00Z');
    return s;
  };
  const pause = (s, r, now) => apply(s, { set: { ...r.set, status: 'paused', paused: { at: '$now', from: 'running', parts: [], next: 'P3', held: [], waiting: null, reason: 'usage-limit', resumeAt: r.resumeAt } } }, now);
  const wait = (credits, percent, times) => {
    const s = launched(times);
    const r = look(s, week(percent, { credits }), night);
    assert.deepEqual([r.do, r.next, r.resumeAt, r.push.length], ['wait', 'P3', RESETS, 1]);
    return pause(s, r, night);
  };
  const up = (s, more, now) => apply(s, { ...more, set: { status: 'running', paused: null, ...more.set } }, now);

  // Credits off and on: the wake of the launch ends the pause, the new week starts the part, and the next wake is set.
  for (const [credits, percent] of [[false, 98], [true, 92]]) {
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
  const went = up(wait(false, 98), { person: 'sigue', set: { 'spend.accept': 'limit' } }, early);
  assert.deepEqual([look(went, week(99), early).do, look(went, week(99), early).push, went.scheduledWake.status], ['nothing', undefined, 'scheduled']);
  // With the credits on it is no choice of them; the words that name them are.
  assert.equal(look(up(wait(true, 92), { person: 'sigue', set: { 'spend.accept': 'limit' } }, early), week(92, { credits: true }), early).do, 'wait');
  const pays = up(wait(true, 92), { person: 'sigue, y paga con créditos', set: { 'spend.accept': 'credits' } }, early);
  assert.equal(look(pays, week(99, { credits: true }), early).do, 'nothing');

  // «baja a la más barata 1»: its rows, whole, as the state holds them. The part fits now, or the wait stands.
  const held = wait(false, 96, 1.5);
  const lowered = apply(held, { person: 'baja a la más barata 1', parts: held.spend.versions[0].parts, set: { 'spend.estimate': held.spend.versions[0].estimate ?? null } }, early);
  assert.deepEqual([lowered.parts[2].implementer.effort, lowered.status], ['medium', 'paused']);
  assert.deepEqual([96, 100].map((p) => look(lowered, week(p), early).do), ['nothing', 'wait']);
});
