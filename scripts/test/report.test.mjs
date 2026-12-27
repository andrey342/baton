import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { addRows } from '../decisions.mjs';
import { ORDER, comparePresses, modelName, obsKind, observationsBlock, oldNames, personMessages, rebuild, report } from '../report.mjs';
import { applyEvent } from '../state.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'report.mjs');
const template = fs.readFileSync(path.join(here, '..', '..', 'templates', 'report.md'), 'utf8');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baton-report-'));
const jsonl = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;
const SHA = (c) => c.repeat(40);
const msg = (id, model = 'claude-opus-5-6') => ({ type: 'assistant', timestamp: '2026-12-03T12:00:00Z', message: { id, model, usage: { input_tokens: 1e6, output_tokens: 0 } } });
const human = (timestamp, content) => ({ type: 'user', uuid: `u-${timestamp}`, timestamp, origin: { kind: 'human' }, message: { role: 'user', content } });

const DECISIONS = `# Decisions

| When | Part | Stop | Decision | Why |
|---|---|---|---|---|
| 2026-12-03 10:05 | A | obs | obs: start_session refused in an automated turn | the card started it |
| 2026-12-03 10:06 | A | plan | keep the table as it is | the plan's «A» says so |
| 2026-12-03 10:30 | B | obs | obs: start_session refused again | the card |
| 2026-12-03 10:40 | B | obs | obs: archive_session \\| still has live work | not tried again |
`;

/** A run delivered, reopened for FIX-1 and delivered again, with its transcripts. */
function lab({ report, chat = true } = {}) {
  const root = tmpDir();
  const runDir = path.join(root, 'run');
  const projects = path.join(root, 'projects');
  const proj = path.join(projects, 'C--repo');
  fs.mkdirSync(proj, { recursive: true });
  fs.mkdirSync(runDir);
  const title = (t) => ({ type: 'custom-title', customTitle: t });
  const start = (part) => ({ type: 'queue-operation', content: `baton · part ${part} from root ${SHA('a')}: read and follow C:/repo/.baton/runs/demo/brief.md` });
  for (const p of ['A', 'B', 'FIX-1']) fs.writeFileSync(path.join(proj, `${p}.jsonl`), jsonl([start(p), title(`baton · Demo · ${p}`), msg(`m-${p}`)]));
  if (chat) {
    fs.writeFileSync(path.join(proj, 'chat.jsonl'), jsonl([title('Launch demo'),
      human('2026-12-03T10:00:00Z', 'yes, launch it'),
      human('2026-12-03T11:00:00Z', 'how is it going? (a private aside)'),
      human('2026-12-04T09:00:00Z', 'I saw this in the PR: the total is not rounded'),
      msg('k1')]));
  }
  const part = (id, doneAt) => ({ id, title: id, repos: ['root'], status: 'done', doneAt, session: { id: `local_${id}`, name: `baton-demo-${id.toLowerCase()}` }, reviewerUsage: [{ round: 'r1', usd: 0.5 }] });
  const state = {
    version: 2, run: 'demo', plan: 'docs/plans/demo.md', title: 'Demo', mode: 'normal', iteration: 1, status: 'delivered', pluginVersion: '0.7.0',
    runDir: 'C:\\repo\\.baton\\runs\\demo', startedAt: '2026-12-03T10:00:00Z', coordinator: { sessionId: 'local_c' }, closedAt: null,
    repos: { root: { path: 'C:/repo', branch: 'baton/demo', base: 'main', baseSha: SHA('a') } },
    parts: [part('A', '2026-12-03T10:20:00Z'), part('B', '2026-12-03T10:50:00Z'), part('FIX-1', '2026-12-04T09:40:00Z')],
    delivery: { mode: 'pr', worktree: 'none: checkout', repos: { root: { outcome: 'pr', url: 'https://example.test/pr/7', head: SHA('d') } } },
    reopens: [{ at: '2026-12-04T09:05:00Z', kind: 'fix', words: 'the total is not rounded', parts: ['FIX-1'], deliveredAt: '2026-12-04T10:00:00Z' }],
    presses: [{ at: '2026-12-03T10:00:30Z', turn: '2026-12-03T10:00:10Z', what: 'yes, launch it' }, { at: '2026-12-04T09:01:00Z', turn: '2026-12-04T09:00:20Z', what: 'the total is not rounded, $& and $1' }],
  };
  const write = (name, text) => fs.writeFileSync(path.join(runDir, name), text);
  write('state.json', JSON.stringify(state));
  write('decisions.md', DECISIONS);
  write('events.jsonl', jsonl([{ at: '2026-12-03T10:00:00Z', status: 'running' }, { at: '2026-12-03T11:30:00Z', status: 'delivered' }, { at: '2026-12-04T10:00:00Z', status: 'delivered' }]));
  if (report !== null) write('report.md', report ?? template);
  const run = (...args) => {
    const r = spawnSync(process.execPath, [script, path.join(runDir, 'state.json'), '--projects', projects, '--coordinator-title', 'Launch demo', ...args], { encoding: 'utf8' });
    return { code: r.status, err: r.stderr, out: r.status === 0 ? JSON.parse(r.stdout) : null };
  };
  return { runDir, run, state, write, read: () => fs.readFileSync(path.join(runDir, 'report.md'), 'utf8') };
}
/** The text between a section's comments, and the report with every such text taken out. */
const inside = (text, key) => new RegExp(`<!-- baton:${key}(?: \\w+)? -->([\\s\\S]*?)<!-- /baton:${key} -->`).exec(text)[1];
const others = (text) => text.replace(/<!-- baton:(\w+)(?: \w+)? -->[\s\S]*?(<!-- \/baton:\1 -->)/g, '$1$2');

test('a reopening and its redelivery: the FIX in the cost, the header up to date, the rest byte for byte (7, D-111)', () => {
  const l = lab();
  const r = l.run('--plan-usage', '5-hour 12 %');
  assert.equal(r.code, 0, r.err);
  const text = l.read();
  assert.equal(others(text), others(template));
  assert.equal(r.out.before, undefined);
  assert.match(inside(text, 'cost'), /\*\*Per part:\*\* [^\n]*FIX-1 4\.00 \(implementer 4\.00\)/);
  assert.match(inside(text, 'cost'), /5-hour 12 %/);
  const header = inside(text, 'header');
  assert.match(header, /- \*\*Delivery:\*\* pr · pull request https:\/\/example\.test\/pr\/7 \(head `dddddddd`\)/);
  assert.match(header, /- \*\*Delivered again:\*\* 2026-12-04 10:00Z: FIX-1 \(a fix\)/);
  assert.match(header, /2026-12-03 10:00Z → delivered 2026-12-04 10:00Z/);
  // Run again it changes nothing but the time measured.
  l.run('--plan-usage', '5-hour 12 %');
  const still = (t) => t.replace(/measured \d{4}-[^;.]*/, '').replace(/baton:cost \w+/, '');
  assert.equal(still(l.read()), still(text));
});

test("each delivery leaves the run's line in the runs' spend.jsonl, one a run, and a report of a run at work leaves none (22, D-115)", () => {
  const l = lab();
  const file = path.join(path.dirname(l.runDir), 'spend.jsonl');
  const lines = () => fs.readFileSync(file, 'utf8').trim().split('\n').map((x) => JSON.parse(x));
  const rows = { size: 'M', implementer: { model: 'opus', effort: 'high' }, reviewer: { model: 'opus', effort: 'high' }, critic: null };
  l.state.parts = l.state.parts.map((p, n) => ({ ...p, ...rows, startedAt: p.doneAt.replace(/T(\d\d):\d\d/, `T0${9 - n}:00`) }));
  l.write('state.json', JSON.stringify({ ...l.state, status: 'running' }));
  assert.equal(l.run().out.spend, undefined);
  assert.equal(fs.existsSync(file), false);
  l.write('state.json', JSON.stringify(l.state));
  const { out } = l.run();
  assert.deepEqual(lines(), [out.spend]);
  assert.deepEqual([out.spend.run, out.spend.at, out.spend.weight, out.spend.restUsd > 0], ['demo', '2026-12-04T09:40:00Z', 21.6, true]);
  assert.equal(out.spend.usd + out.spend.restUsd, out.total);
  // The chat led another run later: its report rebuilt, this one keeps only what went before that one began.
  const next = path.join(path.dirname(l.runDir), 'later');
  fs.mkdirSync(next);
  const other = (coordinator, startedAt) => fs.writeFileSync(path.join(next, 'state.json'), JSON.stringify({ version: 2, run: 'later', startedAt, coordinator }));
  other({ sessionId: 'local_c' }, '2026-12-03T11:00:00Z'); // the chat's one message is of 12:00
  l.run();
  assert.deepEqual(lines().map((x) => [x.run, x.restUsd]), [['demo', 0]]);
  other({ sessionId: 'local_other' }, '2026-12-03T11:00:00Z');
  l.run();
  assert.equal(lines()[0].restUsd, out.spend.restUsd);
});

test('an audit run by `claude -p` is shown apart, and a run with none has no such line (14, D-115)', () => {
  const l = lab();
  l.run();
  assert.doesNotMatch(l.read(), /Audits by batches run by/);
  l.state.parts[0].reviewerUsage.push({ round: 'r2', usd: 1.5, tokens: null, cli: true }, { round: 'a2', usd: 14.1, tokens: null, cli: true });
  l.write('state.json', JSON.stringify(l.state));
  assert.equal(l.run().code, 0);
  const cost = inside(l.read(), 'cost');
  assert.match(cost, /\*\*Rounds run by `claude -p`\*\*[^\n]* 15\.60 USD \(A r2, A a2\)/);
  assert.match(cost, /\*\*Audits by batches run by `claude -p`\*\*[^\n]* 14\.10 USD \(A a2\)/);
  assert.match(cost, /A: [^\n]*a2 14\.10 USD \(claude -p\)/);
});

test('each kind of `obs:` row is one line, with its count, its parts and an example (7, D-111)', () => {
  const l = lab();
  l.run();
  const lines = inside(l.read(), 'observations').trim().split('\n');
  assert.deepEqual(lines.slice(0, 2), [
    '- `obs: start_session` × 2 (parts A, B): refused in an automated turn',
    '- `obs: archive_session` × 1 (part B): | still has live work',
  ]);
  assert.equal(lines.at(-1), 'The rows themselves: `.baton/runs/demo/decisions.md`');
  assert.doesNotMatch(lines.join('\n'), /keep the table/);
  assert.deepEqual(observationsBlock(null, 'x'), ['None.']);
  const kinds = { "FIX-2's start_session refused in this turn": 'start_session', 'P3 started in a session of its own': 'part started', 'quiet wake, part P2 (reviewing)': 'quiet wake', 'turn end 2 in a row with no result; asked for the block': 'turn end with no result', '3 turn ends with its own work running; told to go on in the foreground': 'turn ends with its own work running', 'the stack was down': null };
  assert.deepEqual(Object.fromEntries(Object.keys(kinds).map((t) => [t, obsKind(t)])), kinds);
});

test('an `obs:` label in the Stop column counts as one in the Decision, in one table as decisions.mjs writes it (the round of 0.8)', () => {
  const row = (part, stop, decision) => ({ part, stop, decision, why: 'w' });
  const table = addRows(null, [
    row('A', 'obs', 'obs: start_session refused in an automated turn'),
    row('B', 'obs: start_session', 'refused; no live session of the run to take it'),
    row('C', 'obs: start_session', 'obs: start_session refused again'),
    row('A', 'obs: usage', 'all models 40 %, at the start of A'),
    row('B', 'obs', 'usage: all models 41 %'),
    row('B', 'obs: effort', 'the chat is at medium'),
    row('B', 'obs: result-B.md taken from C:/notes', 'as it was'),
    row(null, 'obs:', 'the stack was down'),
    row('A', 'start', 'decided under delegation'),
    row('A', 'observed', 'no observation'),
  ], { now: '2026-12-27T10:00:00Z' });
  assert.deepEqual(observationsBlock(table, 'd.md'), [
    '- `obs: start_session` × 3 (parts A, B, C): refused in an automated turn',
    '- `obs: usage` × 2 (parts A, B): all models 40 %, at the start of A',
    '- `obs: effort` × 1 (part B): the chat is at medium',
    '- `obs: file taken from the notes folder` × 1 (part B): as it was',
    '- Other notes × 1: the stack was down',
    '',
    'The rows themselves: `d.md`',
  ]);
});

test('the presses against the chat: a message with none is in the report by its time alone (7, D-111)', () => {
  const l = lab();
  const { out } = l.run();
  assert.equal(out.presses, 2);
  assert.deepEqual(out.messagesWithoutPress, [{ at: '2026-12-03T11:00:00Z', text: 'how is it going? (a private aside)' }]);
  assert.deepEqual(out.pressesWithoutMessage, []);
  const needed = inside(l.read(), 'needed');
  assert.match(needed, /The chat holds 1 more that the state did not note: 2026-12-03 11:00Z\./);
  assert.doesNotMatch(needed, /private aside/);
  // Words with a replacement pattern of JavaScript go in as they are.
  assert.ok(needed.includes('the total is not rounded, $& and $1'));
  // An entry with no message near it, and what is no message of the person.
  assert.equal(comparePresses([{ at: '2026-12-03T10:00:00Z' }], [{ at: '2026-12-03T08:00:00Z', text: 'x' }]).alone.length, 1);
  const rows = [human('2026-12-03T10:00:00Z', '<command-name>/model</command-name>'), { ...human('2026-12-03T10:01:00Z', 'a session'), origin: { kind: 'peer' } }, human('2026-12-03T10:02:00Z', '<command-name>/baton:status</command-name>'),
    // What the app writes after a usage limit's reset, as its older records and the later ones are (D-107).
    human('2026-12-03T10:03:00Z', 'I hit my usage limit while you were working, but it has reset now. Please continue from where you left off.'),
    human('2026-12-03T10:04:00Z', 'Alcancé mi límite de uso mientras trabajabas, pero ya se restableció.'), { ...human('2026-12-03T10:05:00Z', 'in another language'), appContinue: true }];
  assert.deepEqual(personMessages(rows).map((m) => m.at), ['2026-12-03T10:02:00Z']);
});

test('what cannot be known is said, never 0 (7, D-111)', () => {
  const l = lab({ chat: false });
  fs.rmSync(path.join(l.runDir, 'events.jsonl'));
  fs.writeFileSync(path.join(l.runDir, 'state.json'), JSON.stringify({ ...l.state, parts: [...l.state.parts, { id: 'Z', status: 'done', session: { id: 'local_z', name: 'baton-demo-z' } }] }));
  const { out } = l.run();
  assert.deepEqual([out.notMeasured.coordinator, out.notMeasured.parts], [true, ['Z']]);
  const cost = inside(l.read(), 'cost');
  assert.match(cost, /\| Coordinator \(this chat\) \| not measured \| — \| — \| — \|/);
  assert.match(cost, /without what was not measured: the coordinator, part Z/);
  assert.match(cost, /`get_usage`, at the delivery\): not read/);
  assert.match(cost, /no events\.jsonl/);
  assert.match(inside(l.read(), 'needed'), /Not compared with the chat/);
});

test('a report with no comments gets them, keeps every other section and leaves a copy (7, D-111)', () => {
  for (const eol of ['\n', '\r\n']) {
    const hand = ['# Demo — baton report', '', '- **Plan:** `old`', '- **Repos:**', '  - root', '- **Workspace:** a line of a hand', '', '## Parts', '', 'Part A, by hand  ', '', '```md', '## Cost', '```', '', '## Cost', '', 'old figures', '', '## Verdict of the bench', '', 'a section of its own', ''].join(eol);
    const l = lab({ report: hand });
    const { out, code, err } = l.run();
    assert.equal(code, 0, err);
    assert.equal(fs.readFileSync(out.before, 'utf8'), hand);
    const text = l.read();
    assert.doesNotMatch(text, /old figures|`old`|\n {2}- root/);
    assert.ok(text.includes(`- **Workspace:** a line of a hand${eol}`));
    assert.ok(text.includes(['## Parts', '', 'Part A, by hand  ', '', '```md', '## Cost', '```', ''].join(eol)));
    assert.ok(text.includes(['## Verdict of the bench', '', 'a section of its own', ''].join(eol)));
    if (eol === '\r\n') assert.doesNotMatch(text, /[^\r]\n/);
    // The sections it lacked are in their place in the template's order, one of each.
    const heads = [...text.matchAll(/^## (.+?)\r?$/gm)].map((m) => m[1]);
    assert.ok(heads.indexOf('Observations') < heads.lastIndexOf('Cost') && heads.includes('What needed you'));
    // The next run finds the comments: no second copy.
    assert.equal(l.run().out.before, undefined);
  }
});

test('what it cannot place is refused with nothing written (7, D-111)', () => {
  const cases = [
    [template.replace('<!-- /baton:cost -->', ''), /go once each/],
    [template.replace('<!-- baton:cost -->', '<!-- baton:cost -->\n<!-- baton:cost -->'), /go once each/],
    ['# T\n\n## Cost\n\na\n\n## Cost\n\nb\n', /"## Cost" 2 times/],
    ['## Cost\n\na\n', /has no title/],
    // The closing comment moved below another section: that section would have gone with it (F-4).
    [template.replace('<!-- /baton:observations -->\n', '').replace('## Notes', '<!-- /baton:observations -->\n\n## Notes'), /hold «## Reviews»/],
    [template.replace('<!-- /baton:cost -->\n', '').replace('<!-- /baton:needed -->', '<!-- /baton:cost -->\n<!-- /baton:needed -->'), /hold «## What needed you»/],
  ];
  for (const [text, why] of cases) {
    const l = lab({ report: text });
    const r = l.run();
    assert.equal(r.code, 2);
    assert.match(r.err, why);
    assert.equal(l.read(), text);
    assert.deepEqual(fs.readdirSync(l.runDir).sort(), ['decisions.md', 'events.jsonl', 'report.md', 'state.json']);
  }
  const none = lab({ report: null }).run();
  assert.equal(none.code, 2);
  assert.match(none.err, /write it from templates\/report\.md first/);
  assert.equal(lab().run('--pr', 'backend=https://example.test/pr/1').code, 2);
});

test('a pull request opened a moment ago comes as --pr (7, D-111)', () => {
  const l = lab();
  fs.writeFileSync(path.join(l.runDir, 'state.json'), JSON.stringify({ ...l.state, status: 'running', delivery: { mode: 'pr' }, reopens: [] }));
  assert.equal(l.run().code, 0);
  assert.match(inside(l.read(), 'header'), /pr · not delivered yet/);
  assert.equal(l.run('--pr', 'root=https://example.test/pr/9').code, 0);
  assert.match(inside(l.read(), 'header'), /pull request https:\/\/example\.test\/pr\/9/);
  // One that replaces a pull request closed without a merge: the state still has the closed one's link.
  const again = lab();
  assert.match(again.state.delivery.repos.root.url, /pr\/7$/);
  again.run('--delivering', 'root', '--pr', 'root=https://example.test/pr/9');
  assert.match(inside(again.read(), 'header'), /pull request https:\/\/example\.test\/pr\/9/);
  assert.doesNotMatch(inside(again.read(), 'header'), /pr\/7/);
  // A run never reopened was finished at its first delivery, which only the trace holds.
  const once = lab();
  fs.writeFileSync(path.join(once.runDir, 'state.json'), JSON.stringify({ ...once.state, reopens: [] }));
  once.run();
  assert.match(inside(once.read(), 'header'), /→ delivered 2026-12-03 11:30Z/);
});

test('a line of a hand between the comments is not lost: the report is kept, and the section named (F-4 of the review of part 9, D-111)', () => {
  for (const eol of ['\n', '\r\n']) {
    const l = lab({ report: template.replaceAll('\n', eol) });
    assert.equal(l.run().out.before, undefined);
    // Its own text again, whatever changed in the figures: no copy.
    assert.equal(l.run('--plan-usage', '5-hour 1 %').out.before, undefined);
    const mine = l.read().replace(`<!-- /baton:cost -->`, `A note of a hand.${eol}<!-- /baton:cost -->`);
    l.write('report.md', mine);
    const { out } = l.run();
    assert.equal(fs.readFileSync(out.before, 'utf8'), mine);
    assert.match(out.next, /^The text of Cost was replaced/);
    assert.doesNotMatch(l.read(), /A note of a hand/);
  }
  // An editor, or git, that changes every line end is no hand.
  const l = lab();
  l.run();
  l.write('report.md', l.read().replaceAll('\r\n', '\n').replaceAll('\n', '\r\n'));
  assert.equal(l.run().out.before, undefined);
  // A comment with no mark holds the template's words, or a hand's.
  assert.deepEqual(rebuild(template.replace('<Written by `report.mjs`: the cost', 'By hand: the cost'), { cost: ['x'] }).replaced, ['cost']);
});

test('a report published while the run is delivered says so, and what the state writes after leaves it as it is (F-1 of the review of part 9, D-111)', () => {
  const at = '2026-12-05T08:30:10Z';
  const url = 'https://example.test/pr/7';
  const written = { status: 'delivered', 'delivery.repos': { root: { outcome: 'pr', url, head: SHA('e') } } };
  const start = (s) => ({ ...s, updatedAt: s.startedAt, messagesSinceUser: 0, wakesSinceUser: 0 });
  const cases = {
    // The first delivery, and a redelivery to the pull request that is open.
    running: (s) => ({ ...start(s), status: 'running', reopens: [], delivery: { mode: 'pr', worktree: 'none: checkout', repos: {} } }),
    reopened: (s) => ({ ...start(s), status: 'reopened', reopens: s.reopens.map((r) => ({ ...r, deliveredAt: null })) }),
  };
  for (const [status, of] of Object.entries(cases)) {
    const l = lab();
    const file = path.join(l.runDir, 'state.json');
    const before = of(l.state);
    l.write('state.json', JSON.stringify(before));
    if (status === 'running') l.write('events.jsonl', jsonl([{ at: '2026-12-03T10:00:00Z', status: 'running' }]));
    const opts = { projects: path.join(l.runDir, '..', 'projects'), coordinatorTitles: ['Launch demo'], now: at };
    report(file, opts);
    assert.match(inside(l.read(), 'header'), new RegExp(`not finished: ${status}`));
    report(file, { ...opts, prs: { root: url }, delivering: { root: SHA('e') } });
    const published = l.read();
    const header = inside(published, 'header');
    assert.doesNotMatch(header, /not finished|not yet|not delivered|dddddddd/);
    assert.match(header, /pull request https:\/\/example\.test\/pr\/7 \(head `eeeeeeee`\)/);
    assert.match(header, /→ delivered 2026-12-05 08:30Z/);
    if (status === 'reopened') assert.match(header, /Delivered again:\*\* 2026-12-05 08:30Z: FIX-1/);
    // Step 5 of deliver.md: the state is written, and the script says the same of it.
    const after = applyEvent(before, { event: 'update', set: written }, { now: at });
    l.write('state.json', JSON.stringify(after));
    fs.appendFileSync(path.join(l.runDir, 'events.jsonl'), jsonl([{ at, status: 'delivered' }]));
    report(file, opts);
    assert.equal(l.read().replace(/, \d+ lines:/, ''), published.replace(/, \d+ lines:/, '').replace(/baton:cost \w+/, /baton:cost \w+/.exec(l.read())[0]));
  }
  // By the command, a head left out until it is final; a repo that is not the run's is refused.
  const l = lab();
  l.write('state.json', JSON.stringify(cases.running(l.state)));
  assert.equal(l.run('--delivering', 'root').code, 0);
  assert.match(inside(l.read(), 'header'), /pr · pull request\n/);
  assert.equal(l.run('--delivering', 'backend').code, 2);
  assert.equal(l.run('--delivering', 'root=main').code, 2);
});

test('old figures under a Spanish name are named, not left unsaid (F-7 of the review of part 9, D-111)', () => {
  const l = lab({ report: '# Demo\n\n- **Entrega:** pr\n- **Workspace:** x\n\n## Partes\n\n## Coste\n\n100\n\n## Observaciones\n\n## Qué te necesitó\n' });
  const { out } = l.run();
  assert.deepEqual(out.oldNames, ['- **Entrega:**', '## Coste', '## Observaciones', '## Qué te necesitó']);
  assert.match(out.oldNamesNext, /not rebuilt/);
  assert.equal(lab().run().out.oldNames, undefined);
  assert.deepEqual(oldNames('# T\n\n```\n## Coste\n```\n'), []);
});

test('three repos: the header says which are out after a stop, and a redelivery of one keeps the others\' links and heads (7, D-111)', () => {
  const l = lab();
  const url = (n) => `https://example.test/${n}/pr/1`;
  const repos = Object.fromEntries(['api', 'web', 'root'].map((n) => [n, { ...l.state.repos.root, path: `C:/repo/${n}` }]));
  const put = (s) => { l.write('state.json', JSON.stringify({ ...l.state, repos, ...s })); };
  const line = (n) => inside(l.read(), 'header').split(/\r?\n/).find((x) => x.startsWith(`  - ${n}: `));
  const out = (n, c) => ({ outcome: 'pr', url: url(n), head: SHA(c) });
  put({ status: 'done-not-delivered', reopens: [], delivery: { mode: 'pr', order: ['api', 'web', 'root'], repos: { api: out('api', 'a') } } });
  l.run();
  assert.deepEqual(['api', 'web', 'root'].map((n) => /not delivered yet/.test(line(n))), [false, true, true]);
  assert.match(inside(l.read(), 'header'), /not finished: done-not-delivered/);
  // One repo moved: the others keep what the delivery before gave them.
  put({ status: 'reopened', reopens: l.state.reopens.map((r) => ({ ...r, deliveredAt: null })), delivery: { mode: 'pr', order: ['api', 'web', 'root'], repos: { api: out('api', 'a'), web: out('web', 'b'), root: out('root', 'c') } } });
  l.run('--delivering', `web=${SHA('e')}`, '--pr', `web=${url('web')}`);
  assert.deepEqual(['api', 'web', 'root'].map((n) => /head `(\w)/.exec(line(n))[1]), ['a', 'e', 'c']);
  assert.doesNotMatch(inside(l.read(), 'header'), /not finished|not yet/);
});

test('a comment of baton quoted inside a line is text, and the next rebuild takes it (F-6 of round 2 of part 9, D-111)', () => {
  const once = rebuild(template, { needed: ['- «the <!-- baton:cost --> comment shows twice»'] }).text;
  const twice = rebuild(once, { needed: ['- again'] });
  assert.deepEqual(twice.replaced, []);
  assert.match(inside(twice.text, 'needed'), /- again/);
  assert.throws(() => rebuild(once.replace('- «the', '<!-- /baton:observations -->\n- «the'), { needed: ['x'] }), /hold|go once each/);
});

// A made-up home folder, on any system: the shell's HOME is one of those the script reads.
const HOME = 'C:/Users/Jo Doe';
const NAMES_IT = /jo(?: |%20|-)doe|users[\\/]/i;

test('the whole report leaves with no folder of the machine in it, what a hand wrote included (0.7.0, D-111)', () => {
  const l = lab({ report: template.replace('## Reviews\n', '## Reviews\n\nMine: C:\\\\Users\\\\Jo Doe\\\\shop\\\\out\\\\a.log and /c/users/jo doe/notes.txt\n') });
  const shop = `${HOME}/shop`;
  l.write('state.json', JSON.stringify({
    ...l.state, checkout: shop, runDir: 'C:\\Users\\Jo Doe\\shop\\.baton\\runs\\demo', plan: 'docs/plans/demo.md',
    repos: { root: { ...l.state.repos.root, path: shop }, api: { ...l.state.repos.root, path: `${shop}/api` } },
    presses: [{ at: '2026-12-04T09:01:00Z', turn: '2026-12-04T09:00:20Z', what: 'look at C:\\Users\\Jo Doe\\Desktop\\shot.png' }],
  }));
  l.write('decisions.md', DECISIONS.replace('still has live work', 'C:/Users/Jo Doe/shop/x still has live work'));
  const before = process.env.HOME;
  process.env.HOME = HOME;
  try {
    const { out } = l.run();
    assert.equal(out.pathsCleaned, 2);
    const text = l.read();
    assert.doesNotMatch(text, NAMES_IT);
    assert.match(text, /Mine: out\/a\.log and ~\/notes\.txt/);
    assert.match(inside(text, 'header'), /\(once you have merged, from the checkout\): `git switch main` · `git -C api switch main`/);
    assert.match(inside(text, 'observations'), /The rows themselves: `\.baton\/runs\/demo\/decisions\.md`/);
    assert.match(inside(text, 'cost'), /\*\*Trace:\*\* `\.baton\/runs\/demo\/events\.jsonl`, 3 lines/);
    assert.match(inside(text, 'needed'), /look at ~\/Desktop\/shot\.png/);
    // Its own text, cleaned, is still its own: no copy the next time.
    const again = l.run().out;
    assert.deepEqual([again.before, again.pathsCleaned], [undefined, undefined]);
    // A worktree run: its folder is said from the checkout.
    l.write('state.json', JSON.stringify({ ...l.state, checkout: shop, worktree: `${shop}/.claude/worktrees/baton-demo` }));
    l.run();
    assert.match(inside(l.read(), 'header'), /worktree `\.claude\/worktrees\/baton-demo`/);
  } finally {
    if (before === undefined) delete process.env.HOME; else process.env.HOME = before;
  }
});

test('the commits a report cites are looked up in the run\'s repos, and a repo with none of its own has nothing to publish (0.7.0, D-111)', () => {
  const dir = tmpDir();
  const git = (repo, ...args) => {
    const r = spawnSync('git', ['-C', path.join(dir, repo), '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const commit = (repo, text) => { git(repo, 'commit', '--allow-empty', '-q', '-m', text); return git(repo, 'rev-parse', 'HEAD'); };
  const repos = {};
  for (const n of ['api', 'root']) {
    fs.mkdirSync(path.join(dir, n));
    git(n, 'init', '-q', '-b', 'main');
    repos[n] = { path: path.join(dir, n), branch: 'baton/demo', base: 'main', baseSha: commit(n, 'base') };
    git(n, 'switch', '-q', '-c', 'baton/demo');
  }
  const [one, two] = [commit('api', 'one'), commit('api', 'two')];
  git('api', 'switch', '-q', '-c', 'other', 'main');
  const elsewhere = commit('api', 'elsewhere');
  const l = lab({ report: template.replace(/## Parts\n[\s\S]*?\n(?=## Added)/, `## Parts\n\n- **Commits:** \`api ${one.slice(0, 7)}\` one · \`${elsewhere.slice(0, 8)}\` · \`abc1234\` · \`20261222\`\n\n`) });
  const put = (delivery) => l.write('state.json', JSON.stringify({ ...l.state, repos, reopens: [], delivery: { mode: 'pr', repos: {}, ...delivery } }));
  const root = () => /  - root: (.*)/.exec(inside(l.read(), 'header'))[1].trim();
  put({});
  const { commits } = l.run('--delivering', `api=${two}`).out;
  assert.deepEqual([commits.notOnBranch, commits.unknown, commits.headNotCited], [[elsewhere.slice(0, 8)], ['abc1234'], [`api ${two.slice(0, 8)}`]]);
  assert.equal(root(), 'nothing to publish: no commit of the run');
  // The next report, with the state's word for that repo, says the same.
  put({ repos: { api: { outcome: 'pr', url: 'https://example.test/pr/7', head: two }, root: { outcome: 'branch' } } });
  l.write('report.md', l.read().replace(elsewhere.slice(0, 8), two.slice(0, 7)).replace('`abc1234` · ', ''));
  assert.equal(l.run('--delivering', `api=${two}`).out.commits, undefined);
  assert.equal(root(), 'nothing to publish: no commit of the run');
  // A repo git cannot read is said, never taken as good.
  fs.renameSync(path.join(dir, 'api'), path.join(dir, 'gone'));
  assert.deepEqual(l.run('--delivering', `api=${two}`).out.commits.notChecked, ['api']);
});

test('the template holds the four pairs of comments and the script\'s order of sections (7, D-111)', () => {
  for (const key of ['header', 'observations', 'cost', 'needed']) assert.equal(rebuild(template, { [key]: ['x'] }).replaced.length, 0, key);
  assert.deepEqual([...template.matchAll(/^## (.+)$/gm)].map((m) => m[1]), ORDER);
  // It is published: it asks for no path of the machine.
  assert.doesNotMatch(template, /<(?:runDir|checkout|workerRunDir)>/);
  assert.deepEqual(['claude-opus-5-6', 'claude-fable-5', 'claude-haiku-4-5-20251001', 'other'].map(modelName), ['Opus 5.6', 'Fable 5', 'Haiku 4.5', 'other']);
});
