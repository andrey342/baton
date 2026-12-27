// The models' figures live in prompts/model-data.md; prompts/models.md, scripts/usage.mjs and
// skills/event/start.md repeat some of them. Each test here fails when one of the files changes alone (D-108).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FACTORS, MARGIN, PACE, PROMOTION, REST, SIZES, SIZE_UNKNOWN, WEEK } from '../spend.mjs';
import { PRICES, messageCost } from '../usage.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const DATA = read('prompts/model-data.md');
const MODELS = read('prompts/models.md');
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

/** The rows of the first table under a heading, as cells. */
function table(text, heading) {
  const lines = text.split(`\n${heading}\n`)[1]?.split('\n') ?? [];
  const from = lines.findIndex((l) => l.startsWith('|'));
  assert.ok(from >= 0, `no table under "${heading}"`);
  const rows = [];
  for (const l of lines.slice(from)) { if (!l.startsWith('|')) break; rows.push(l.split('|').slice(1, -1).map((c) => c.trim())); }
  return rows.slice(2);
}
const code = (cell) => cell.replaceAll('`', '');
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a}, not ${b}`);

const models = table(DATA, '## Models').map(([name, alias, id, weight]) => ({ name, alias: code(alias), id: code(id), weight }));
const ratios = new Map(table(DATA, '## Cost by effort').map(([name, ...cells]) => [name, cells.slice(0, 5)]));

test('usage.mjs prices each model as model-data.md, in the same order, Haiku above 100K included', () => {
  const rows = table(DATA, '## Prices').map(([id, ...n]) => [id, ...n.map(Number)]);
  const long = rows.pop();
  assert.deepEqual(rows.map(([id, i, o, r]) => [code(id), { in: i, out: o, read: r }]), PRICES);
  assert.equal(long[0], '`haiku`, prompt over 100K tokens');
  const cost = (usage) => messageCost(usage, 'claude-haiku-5-5');
  near(cost({ input_tokens: 1e6 }), long[1], 'input');
  near(cost({ input_tokens: 1e6, output_tokens: 1e6 }) - long[1], long[2], 'output');
  near(cost({ cache_read_input_tokens: 1e6 }), long[3], 'cache read');
  near(cost({ input_tokens: 1e5 }), rows.at(-1)[1] / 10, 'at 100K, the short price');
  const [, write, hour] = DATA.match(/A cache write costs ([\d.]+) times the input, a one-hour write ([\d.]+) times/).map(Number);
  const opus = (usage) => messageCost(usage, 'claude-opus-5-6') / PRICES.find(([k]) => k === 'opus')[1].in;
  near(opus({ cache_creation_input_tokens: 1e6 }), write, 'cache write');
  near(opus({ cache_creation_input_tokens: 1e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } }), hour, 'one-hour write');
});

test('usage.mjs and models.md give the reading dates of model-data.md', () => {
  const checked = DATA.match(/^Checked: (\d{4}-\d{2}-\d{2})$/m)[1];
  assert.equal(MODELS.match(/`model-data\.md`, checked (\d{4}-\d{2}-\d{2})/)[1], checked);
  const priced = DATA.match(/\*Pricing\* page \([^)]*\), read (\d{4}-\d{2}-\d{2})/)[1];
  const dates = [...read('scripts/usage.mjs').matchAll(/\bread (\d{4}-\d{2}-\d{2})/g)].map((m) => m[1]);
  assert.deepEqual(dates, [priced, priced]);
  const days = (t) => t.match(/\b(\d+) days (?:after|old)/)[1];
  assert.equal(days(MODELS), days(DATA), 'the days after which the data is due');
});

test('the ratios are what their rule gives from the sources: the geometric mean, and † past 1.25 times', () => {
  const measured = new Map();
  for (const [name, , ...cells] of table(DATA, '### What each source measured')) {
    const usd = cells.map((c) => Number(c.split(' · ')[0]));
    measured.set(name, [...(measured.get(name) ?? []), usd.map((x) => x / usd[2])]);
  }
  assert.deepEqual([...measured.keys()].sort(), [...ratios.keys()].filter((n) => !n.startsWith('Haiku')).sort());
  for (const [name, sources] of measured) {
    assert.deepEqual(EFFORTS.map((_, i) => {
      const r = sources.map((s) => s[i]);
      const mean = Math.exp(r.reduce((t, x) => t + Math.log(x), 0) / r.length);
      const text = i === 2 ? '1' : mean < 1 ? mean.toFixed(2) : mean.toFixed(1);
      return Math.max(...r) / Math.min(...r) > 1.25 ? `${text} †` : text;
    }), ratios.get(name), name);
  }
  // The weights: each model's cost at `high` against the one below it, in the sources that have both.
  const usd = new Map(table(DATA, '### What each source measured').map(([name, source, ...c]) => [`${name.split(' ')[0]} ${source}`, Number(c[2].split(' · ')[0])]));
  const weight = Object.fromEntries(models.map((m) => [m.name.split(' ')[0], Number(m.weight)]));
  const pairs = [...DATA.matchAll(/(\w+)\/(\w+) ([\d.]+) \(([\d.]+) to ([\d.]+)\)/g)];
  assert.deepEqual(pairs.map(([, a, b]) => `${a}/${b}`), ['Opus/Sonnet', 'Fable/Opus', 'Fable/Sonnet']);
  const ratio = {};
  for (const [, a, b, mean, low, top] of pairs) {
    const r = ['AA', 'FC', 'CB', 'BH'].filter((s) => usd.has(`${a} ${s}`) && usd.has(`${b} ${s}`)).map((s) => usd.get(`${a} ${s}`) / usd.get(`${b} ${s}`));
    const got = Math.exp(r.reduce((t, x) => t + Math.log(x), 0) / r.length);
    assert.deepEqual([got, Math.min(...r), Math.max(...r)].map((x) => x.toFixed(2)), [mean, low, top], `${a}/${b}`);
    ratio[`${a}/${b}`] = got;
  }
  assert.equal(weight.Sonnet, 1);
  assert.equal(weight.Opus, Math.round(ratio['Opus/Sonnet']), 'the weight of Opus');
  const far = (w) => Math.abs(Math.log(w / weight.Opus / ratio['Fable/Opus'])) + Math.abs(Math.log(w / ratio['Fable/Sonnet']));
  const closest = Array.from({ length: 20 }, (_, i) => i + 1).reduce((best, w) => (far(w) < far(best) ? w : best));
  assert.equal(weight.Fable, closest, 'the weight of Fable: the integer closest to both of its ratios');
  // Haiku's come from one source's output tokens, rounded.
  const tokens = DATA.match(/thousands of output tokens in AA: ([\d., ]+)\./)[1].split(', ').map(Number);
  ratios.get('Haiku 5.5').forEach((c, i) => assert.ok(Math.abs(Number(c) / (tokens[i] / tokens[2]) - 1) < 0.05, `Haiku ${EFFORTS[i]}: ${c}`));
});

test('models.md has the weights and the ratios of model-data.md, and each factor is weight × ratio × 1.5', () => {
  const rows = table(MODELS, '## Weight');
  const want = models.flatMap(({ name, weight }) => {
    const tiers = [...weight.matchAll(/([\d.]+) \(([^)]+)\)/g)];
    return tiers.length ? tiers.map(([, w, size]) => [`${name} (${w} in ${size})`, name, Number(w)]) : [[`${name} (${weight})`, name, Number(weight)]];
  });
  assert.deepEqual(rows.map(([label]) => label), want.map(([label]) => label));
  want.forEach(([label, name, weight], r) => {
    const cells = ratios.get(name).map((c) => {
      const factor = weight * Number(c.replace(' †', '')) * 1.5;
      return `${c} → ${Number((factor < 10 ? Math.round((factor + 1e-9) * 100) / 100 : Math.round((factor + 1e-9) * 10) / 10))}`;
    });
    assert.deepEqual(rows[r].slice(1), cells, label);
  });
});

test("spend.mjs has the week's limit, the weights and the ratios of model-data.md (22, D-115)", () => {
  const rows = table(DATA, "## The week's limit").map(([plan, ...c]) => [plan, ...c.slice(0, 3).map((x) => (x === '—' ? null : Number(x)))]);
  assert.deepEqual(rows, Object.entries(WEEK).map(([plan, f]) => [plan, f.opus, f.fable, f.fableOwn]));
  // What the table calls estimated is what the person is told so.
  for (const [plan, , , , how] of table(DATA, "## The week's limit")) assert.deepEqual([/^estimated/.test(how), /Fable estimated/.test(how)], [WEEK[plan].estimated.includes('opus'), WEEK[plan].estimated.includes('fable')], plan);
  const text = DATA.split("\n## The week's limit\n")[1].split('\n## ')[0];
  const [, share, until] = text.match(/use takes (half) of the limit until (\S+Z)\./);
  assert.deepEqual([share === 'half' ? 0.5 : null, Date.parse(until.replace(/T(\d\d:\d\d)Z/, 'T$1:00Z'))], [PROMOTION.share, Date.parse(PROMOTION.until)]);
  assert.deepEqual(text.match(/between ([\d.]+) and ([\d.]+) times its estimate/).slice(1).map(Number), MARGIN);
  assert.equal(Number(text.match(/([\d.]+) USD an hour/)[1]), PACE);
  assert.equal(Number(text.match(/(\d+) % over the parts/)[1]) / 100, REST);
  assert.equal(Number(text.match(/counts (\d+), the mean/)[1]), SIZE_UNKNOWN);
  assert.deepEqual(MODELS.match(/\*\*Size:\*\* (S \d, M \d, L \d)/)[1], Object.entries(SIZES).map(([k, n]) => `${k} ${n}`).join(', '));
  for (const m of models) {
    const f = FACTORS[m.alias];
    assert.deepEqual(f.efforts, ratios.get(m.name).map((c) => Number(c.replace(' †', ''))), m.name);
    if (typeof f.weight === 'number') assert.equal(f.weight, Number(m.weight), m.name);
    else assert.equal(`${f.weight.S} (S), ${f.weight.M} (M, L)`, m.weight, m.name);
  }
});

/** Every «<Model> `<effort>` (<factor>)» of a text, with its factor in the Weight table (Haiku's in M and L). */
function quoted(text) {
  const factors = new Map(table(MODELS, '## Weight').map(([label, ...cells]) => [label.split(' ')[0], cells.map((c) => Number(c.split(' → ')[1]))]));
  return [...text.matchAll(/\b(Haiku|Sonnet|Opus|Fable) `(low|medium|high|xhigh|max)` \((\d+(?:\.\d+)?)\)/g)]
    .map(([all, model, effort, n]) => [all, Number(n), factors.get(model)[EFFORTS.indexOf(effort)]]);
}

test('the factors quoted in the order of a raise and in the FIX example are those of the Weight table', () => {
  for (const [file, text, least] of [['models.md', MODELS, 7], ['reopen.md', read('skills/event/reopen.md'), 2]]) {
    const found = quoted(text);
    assert.ok(found.length >= least, `${file}: ${found.length} quoted`);
    for (const [all, given, real] of found) assert.equal(given, real, `${file}: ${all}`);
  }
});

test('the ids and aliases are the same in model-data.md, models.md and start.md', () => {
  const ids = (text) => [...text.matchAll(/`(\w+)`,? `(claude-[\w-]+)`/g)].map((m) => `${m[1]} ${m[2]}`).sort();
  const want = models.map((m) => `${m.alias} ${m.id}`).sort();
  assert.deepEqual(ids(MODELS.match(/^Models \(.*$/m)[0]), want, 'models.md');
  assert.deepEqual(ids(read('skills/event/start.md').match(/^- `model` and `effort` of the part's approved.*$/m)[0]), want, 'start.md');
  // The ids that a round on an exact model takes to the Agent tool first (10c, D-110).
  const which = read('prompts/implementer.md').match(/^\*\*Which way it runs\.\*\*(.*?) are what their aliases give today/m)[1];
  assert.deepEqual([...which.matchAll(/`(claude-[\w-]+)`/g)].map((m) => m[1]).sort(), models.map((m) => m.id).sort(), 'implementer.md');
  for (const { name } of models) assert.ok(MODELS.includes(`**${name}:**`), `models.md: no starting point for ${name}`);
});
