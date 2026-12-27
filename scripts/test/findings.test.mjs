import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { parseRound, parseHeading, logPart, repeated, readRegister, registerOf } from '../findings.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'findings.mjs');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baton-findings-'));

const REVIEW_NO = `Verdict: NO
Model: claude-opus-5-5

### F-01 · P2 · tests · scripts/a.mjs:12 · The test does not cover the empty list
The scenario.

### F-02 · P3 · docs · README.md:40 · A name · with the separator inside

\`\`\`md
### F-99 · P1 · build · quoted.md:1 · a heading quoted in a sample is not a finding
\`\`\`

### Criteria
- holds

### Gates
- 0

### What I checked
- fine
`;

const CRITIC_FAIL = `Verdict: FAIL
Model: claude-opus-5-5

### F-01 · P2 · error-handling · scripts/b.mjs:7 · A state of 0.3.0 cannot be written

### Criteria
- does not hold

### Gates
- 0

### What I checked
- the rest
`;

const FIELDS = ['plan', 'part', 'kind', 'round', 'verdict', 'id', 'priority', 'category', 'file', 'title', 'at', 'model', 'effort'];

/** A run's state file and the register it logs in: <runsDir>/<run>/state.json and <runsDir>/findings.jsonl. */
function runState(runsDir = tmpDir()) {
  const state = path.join(runsDir, 'plan-x', 'state.json');
  fs.mkdirSync(path.dirname(state), { recursive: true });
  fs.writeFileSync(state, '{}');
  return { state, register: path.join(runsDir, 'findings.jsonl') };
}

function runFolder() {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'review-4-r1.md'), REVIEW_NO);
  fs.writeFileSync(path.join(dir, 'critic-4-r1.md'), CRITIC_FAIL);
  fs.writeFileSync(path.join(dir, 'review-4-r2.md'), 'Verdict: OK\nModel: claude-opus-5-5\n\n### Criteria\n\n### Gates\n');
  // Another part's round, and a part whose id starts the same way: neither is part 4's.
  fs.writeFileSync(path.join(dir, 'review-3-r1.md'), REVIEW_NO);
  fs.writeFileSync(path.join(dir, 'review-40-r1.md'), REVIEW_NO);
  // Each round's time is its file's.
  fs.utimesSync(path.join(dir, 'review-4-r1.md'), new Date('2026-12-03T15:00:00Z'), new Date('2026-12-03T15:00:00Z'));
  fs.utimesSync(path.join(dir, 'critic-4-r1.md'), new Date('2026-12-03T15:30:00Z'), new Date('2026-12-03T15:30:00Z'));
  return dir;
}

test('a heading gives id, priority, category, file and title', () => {
  assert.deepEqual(parseHeading('F-01', '· P2 · tests · src/a.js:12 · The title'), {
    id: 'F-01', priority: 'P2', category: 'tests', file: 'src/a.js:12', title: 'The title',
  });
  assert.equal(parseHeading('F-02', '· P3 · docs · a.md:1 · one · two').title, 'one · two');
  assert.equal(parseHeading('F-03', '| P1 | build | x.cs:3 | broken').category, 'build');
});

test('a review read whole: its verdict, and fenced headings are not findings', () => {
  const r = parseRound(REVIEW_NO);
  assert.equal(r.verdict, 'NO');
  assert.deepEqual(r.findings.map((f) => f.id), ['F-01', 'F-02']);
  const wrapped = parseRound(`\`\`\`\n${CRITIC_FAIL}\`\`\`\n`);
  assert.equal(wrapped.verdict, 'FAIL');
  assert.equal(wrapped.findings.length, 1);
  assert.equal(parseRound('Veredicto: NO\nModel: x\n\n### F-01 · P2 · tests · a:1 · t\n').verdict, 'NO');
});

test('a heading for what there is not is no finding, and one that only lacks its fields still is (0.7.0, D-111)', () => {
  const ids = (body) => parseRound(`Verdict: OK\nModel: x\n\n${body}\n\n### Criteria\n- none\n`).findings.map((f) => f.id);
  for (const none of ['### F-01 notes\nNone. No finding of P1, P2 or P3.', '### F-01 notes\n\n- None', '### F-01 · None', '### F-00\n**No findings.**', '### F-01 notas\n\nNinguno.']) assert.deepEqual(ids(none), [], none);
  for (const real of ['### F-01 the total is wrong\nNone of the callers rounds it.', '### F-01 the total is wrong', '### F-01 · P2 · tests · a.js:1 · t\nNone.', '### F-01 notes\nThe total is not rounded.']) assert.deepEqual(ids(real), ['F-01'], real);
});

test('log, over a NO review and a FAIL Critic, writes one line per ### F- heading, in one format, with its round\'s at', () => {
  const dir = runFolder();
  const register = path.join(tmpDir(), 'findings.jsonl');
  const out = logPart(dir, '4', register, 'plan-x');
  assert.equal(out.added, 3);
  const lines = readRegister(register);
  assert.equal(lines.length, 3);
  for (const l of lines) assert.deepEqual(Object.keys(l), FIELDS, 'every line has the same fields, in the same order');
  const [r1, r2, c1] = lines;
  assert.deepEqual(
    { kind: r1.kind, round: r1.round, verdict: r1.verdict, id: r1.id, priority: r1.priority, category: r1.category, file: r1.file, at: r1.at },
    { kind: 'review', round: 1, verdict: 'NO', id: 'F-01', priority: 'P2', category: 'tests', file: 'scripts/a.mjs:12', at: '2026-12-03T15:00:00Z' },
  );
  assert.equal(r2.title, 'A name · with the separator inside');
  assert.deepEqual(
    { plan: c1.plan, part: c1.part, kind: c1.kind, round: c1.round, verdict: c1.verdict, category: c1.category, at: c1.at },
    { plan: 'plan-x', part: '4', kind: 'critic', round: 1, verdict: 'FAIL', category: 'error-handling', at: '2026-12-03T15:30:00Z' },
  );
});

test('log again writes nothing twice, and keeps a line of 0.3 for the same round', () => {
  const dir = runFolder();
  const register = path.join(tmpDir(), 'findings.jsonl');
  // What a 0.3 coordinator wrote by hand for review r1's F-01: no kind, no id, no verdict.
  fs.writeFileSync(register, `${JSON.stringify({ plan: 'plan-x', part: '4', round: 1, priority: 'P2', category: 'tests', file: 'scripts/a.mjs:12', title: 'The test does not cover the empty list', at: '2026-12-03T15:01:00Z' })}\n`);
  assert.equal(logPart(dir, '4', register, 'plan-x').added, 2);
  assert.equal(logPart(dir, '4', register, 'plan-x').added, 0);
  assert.equal(readRegister(register).length, 3);
});

test('each finding carries the model its round says and the effort of the row it ran on (D-108)', () => {
  const dir = runFolder();
  fs.writeFileSync(path.join(dir, 'audit-4-r1-b1.md'), '### F-07 · P3 · docs · README.md:1 · An audit with no Model line');
  fs.writeFileSync(path.join(dir, 'final-root-r1-b1.md'), REVIEW_NO.replace('claude-opus-5-5', 'claude-fable-5-2'));
  fs.writeFileSync(path.join(dir, 'final-root-r2-b1.md'), REVIEW_NO);
  const { state, register } = runState();
  fs.writeFileSync(state, JSON.stringify({
    parts: [
      { id: '3', reviewer: { model: 'haiku', effort: 'low' } },
      { id: '4', reviewer: { model: 'sonnet', effort: 'high' }, critic: { model: 'claude-fable-5-2', effort: 'high', reserve: { model: 'opus', effort: 'medium' } } },
    ],
    finalReview: { model: 'opus', effort: 'xhigh', firstRound: { model: 'fable', effort: 'high' } },
  }));
  const r = spawnSync(process.execPath, [script, 'log', dir, '4', register, '--plan', 'plan-x', '--state', state, '--final', 'root'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const got = new Map(readRegister(register).map((l) => [`${l.kind} r${l.round}`, `${l.model} ${l.effort}`]));
  assert.deepEqual(Object.fromEntries(got), {
    // The round's own line gives the model, even one that is not the row's; the row gives the effort.
    'review r1': 'claude-opus-5-5 high',
    // The Critic ran on the reserve, not on Fable: its effort is the reserve's.
    'critic r1': 'claude-opus-5-5 medium',
    'audit r1': 'sonnet high',
    'final r1': 'claude-fable-5-2 high',
    'final r2': 'claude-opus-5-5 xhigh',
  });
});

test('a register from before 0.7, with no model or effort, is read and counted, and its rounds are not logged again (D-108)', () => {
  const dir = runFolder();
  const register = path.join(tmpDir(), 'findings.jsonl');
  const state = { parts: [{ id: '4', reviewer: { model: 'opus', effort: 'high' }, critic: { model: 'opus', effort: 'high' } }] };
  logPart(dir, '4', register, 'plan-x');
  const old = readRegister(register).map(({ model, effort, ...line }) => line);
  fs.writeFileSync(register, `${old.map((l) => JSON.stringify(l)).join('\n')}\n`);
  assert.equal(logPart(dir, '4', register, 'plan-x', { state }).added, 0);
  assert.deepEqual(readRegister(register), old, 'the old lines stay as they were');
  assert.equal(logPart(dir, '4', register, 'plan-y', { state }).added, 3);
  assert.deepEqual(readRegister(register).slice(3).map((l) => [l.model, l.effort]), Array(3).fill(['claude-opus-5-5', 'high']));
  assert.deepEqual(repeated([register]).map((r) => [r.category, r.plans, r.findings]), [['docs', 2, 2], ['error-handling', 2, 2], ['tests', 2, 2]]);
});

test('repeated, over two plans with the same category, gives it; one plan alone does not', () => {
  const register = path.join(tmpDir(), 'findings.jsonl');
  const older = path.join(tmpDir(), 'findings.jsonl');
  const line = (plan, category) => JSON.stringify({ plan, part: '1', kind: 'review', round: 1, category });
  fs.writeFileSync(register, [line('a', 'docs'), line('a', 'docs'), line('a', 'tests'), line('b', 'docs')].join('\n'));
  fs.writeFileSync(older, `${line('c', 'Docs')}\n`);
  assert.deepEqual(repeated([register]), [{ category: 'docs', plans: 2, findings: 3, planIds: ['a', 'b'] }]);
  // A register of 0.3.0 runs counts too, and a file that does not exist is empty.
  const both = repeated([register, older, path.join(tmpDir(), 'none.jsonl')]);
  assert.deepEqual(both.map((r) => [r.category, r.plans]), [['docs', 3]]);
  assert.deepEqual(repeated([register], { min: 1 }).map((r) => r.category), ['docs', 'tests']);
});

test('repeated reads a register given twice once: the same path, another spelling, or through a junction', () => {
  const dir = tmpDir();
  const register = path.join(dir, 'findings.jsonl');
  const line = (plan, category) => JSON.stringify({ plan, part: '1', kind: 'review', round: 1, category });
  fs.writeFileSync(register, [line('a', 'docs'), line('b', 'docs')].join('\n'));
  const once = [{ category: 'docs', plans: 2, findings: 2, planIds: ['a', 'b'] }];
  // deliver.md with runsDir `.claude/runs`: the run's register and the repo's are one file.
  assert.deepEqual(repeated([register, register]), once);
  const spellings = [path.join(dir, '.', 'findings.jsonl')];
  if (process.platform === 'win32') spellings.push(register.toUpperCase());
  for (const other of spellings) assert.deepEqual(repeated([register, other]), once);
  // The folder reached through a junction (a directory link Windows makes without rights).
  const link = path.join(tmpDir(), 'linked');
  fs.symlinkSync(dir, link, 'junction');
  assert.deepEqual(repeated([register, path.join(link, 'findings.jsonl')]), once);
  // Two files with the same lines are still two registers.
  const copy = path.join(tmpDir(), 'findings.jsonl');
  fs.copyFileSync(register, copy);
  assert.equal(repeated([register, copy])[0].findings, 4);
  // A missing file given twice is still empty.
  const none = path.join(tmpDir(), 'none.jsonl');
  assert.deepEqual(repeated([register, none, none]), once);
});

test('the command line: log and repeated print JSON and exit 0; a bad call exits non-zero', () => {
  const dir = runFolder();
  const { state, register } = runState();
  const log = spawnSync(process.execPath, [script, 'log', dir, '4', register, '--plan', 'plan-x', '--state', state], { encoding: 'utf8' });
  assert.equal(log.status, 0, log.stderr);
  assert.equal(JSON.parse(log.stdout).added, 3);
  logPart(dir, '3', register, 'plan-y');
  const rep = spawnSync(process.execPath, [script, 'repeated', register], { encoding: 'utf8' });
  assert.equal(rep.status, 0, rep.stderr);
  assert.deepEqual(JSON.parse(rep.stdout).map((r) => r.category), ['docs', 'tests']);
  const noPlan = spawnSync(process.execPath, [script, 'log', dir, '4', register, '--state', state], { encoding: 'utf8' });
  assert.equal(noPlan.status, 1);
  assert.equal(spawnSync(process.execPath, [script, 'nothing'], { encoding: 'utf8' }).status, 2);
  fs.writeFileSync(register, 'not json\n');
  assert.equal(spawnSync(process.execPath, [script, 'repeated', register], { encoding: 'utf8' }).status, 1);
});

// ---------------------------------------------------------------- 0.5: final, audit and question lines (D-86)

const AUDIT = `Verdict: NO
Model: claude-opus-5-5

### Inventory
| # | file | fact |
|---|---|---|
| 1 | scripts/a.mjs | x |

### F-01 · P2 · contract · scripts/a.mjs:3 · The batch's finding

### Criteria
- holds

### Gates
- 0
`;

test('log reads an audit\'s batch answers, audit-<part>-r<n>-b<k>.md, with their round, batch and file (D-86)', () => {
  const dir = runFolder();
  fs.writeFileSync(path.join(dir, 'audit-4-r1-b1.md'), AUDIT);
  fs.writeFileSync(path.join(dir, 'audit-4-r1-b2.md'), AUDIT.replace('F-01', 'F-07'));
  fs.writeFileSync(path.join(dir, 'audit-40-r1-b1.md'), AUDIT);
  const register = path.join(tmpDir(), 'findings.jsonl');
  const out = logPart(dir, '4', register, 'plan-x');
  assert.equal(out.added, 5);
  const audits = readRegister(register).filter((l) => l.kind === 'audit');
  assert.deepEqual(audits.map((l) => [l.part, l.round, l.batch, l.id, l.priority, l.category, l.source]), [
    ['4', 1, 1, 'F-01', 'P2', 'contract', 'audit-4-r1-b1.md'],
    ['4', 1, 2, 'F-07', 'P2', 'contract', 'audit-4-r1-b2.md'],
  ]);
  assert.equal(logPart(dir, '4', register, 'plan-x').added, 0, 'a batch is logged once');
});

test('log --final reads the final review\'s batches: the first delivery\'s under the part given, a reopening\'s under its own (D-86)', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'final-root-r1-b1.md'), AUDIT);
  fs.writeFileSync(path.join(dir, 'final-backend-r1-b1.md'), AUDIT.replace('F-01', 'F-02'));
  fs.writeFileSync(path.join(dir, 'final-backend-r2-b1.md'), 'Verdict: OK\nModel: claude-opus-5-5\n\n### F-01 · P3 · docs · README.md:1 · a note\n');
  fs.writeFileSync(path.join(dir, 'final-root-FIX-1-r1-b1.md'), AUDIT.replace('F-01', 'F-05'));
  // The answer of a batch that was sent back steps aside, and is no round of the register (D-114).
  for (const thrown of ['thrown-final-root-r1-b1.md', 'thrown-audit-11-r1-b1.md']) fs.writeFileSync(path.join(dir, thrown), AUDIT.replace('F-01', 'F-09'));
  const register = path.join(tmpDir(), 'findings.jsonl');
  // deliver.md step 0 at the first delivery: the run's last part, here 11.
  logPart(dir, '11', register, 'plan-x', { final: ['backend', 'root'] });
  let lines = readRegister(register);
  assert.deepEqual(lines.map((l) => [l.kind, l.part, l.repo, l.round, l.batch, l.id, l.verdict]), [
    ['final', '11', 'backend', 1, 1, 'F-02', 'NO'],
    ['final', '11', 'backend', 2, 1, 'F-01', 'OK'],
    ['final', '11', 'root', 1, 1, 'F-01', 'NO'],
  ]);
  // The reopening's FIX-1 logs its own round; the first delivery's are not logged again under it.
  logPart(dir, 'FIX-1', register, 'plan-x', { final: ['backend', 'root'] });
  lines = readRegister(register);
  assert.equal(lines.length, 4);
  assert.deepEqual(lines.at(-1).part, 'FIX-1');
  assert.deepEqual(lines.at(-1).source, 'final-root-FIX-1-r1-b1.md');
  // Without --final, no final round is read.
  assert.equal(logPart(dir, '11', path.join(tmpDir(), 'f.jsonl'), 'plan-x').found, 0);
});

test('log --question writes an escalated question as a line of category question (D-86)', () => {
  const dir = runFolder();
  fs.writeFileSync(path.join(dir, 'result-4.md'), '```baton-result\nstatus: question\npart: 4\nsummary: x\nquestion: Is the old /login route kept for one release?\nneeds: human\n```\n');
  fs.utimesSync(path.join(dir, 'result-4.md'), new Date('2026-12-03T16:00:00Z'), new Date('2026-12-03T16:00:00Z'));
  const { state, register } = runState();
  const run = spawnSync(process.execPath, [script, 'log', dir, '4', register, '--plan', 'plan-x', '--state', state, '--question', 'result-4.md'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const q = readRegister(register).find((l) => l.kind === 'question');
  assert.deepEqual(q, {
    plan: 'plan-x', part: '4', kind: 'question', round: null, verdict: null, id: 'Q', priority: null, category: 'question',
    file: null, title: 'Is the old /login route kept for one release?', needs: 'human', at: '2026-12-03T16:00:00Z', source: 'result-4.md',
  });
  assert.equal(logPart(dir, '4', register, 'plan-x', { question: 'result-4.md' }).added, 0, 'a question is logged once');
  // A result that is not a question is an error, and nothing is written.
  fs.writeFileSync(path.join(dir, 'result-5.md'), 'status: done\npart: 5\n');
  const before = fs.readFileSync(register, 'utf8');
  const bad = spawnSync(process.execPath, [script, 'log', dir, '4', register, '--plan', 'plan-x', '--state', state, '--question', 'result-5.md'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /not a question/);
  assert.equal(fs.readFileSync(register, 'utf8'), before);
});

test('log over a register with a broken line exits 1 and writes nothing (D-86)', () => {
  const dir = runFolder();
  const { state, register } = runState();
  logPart(dir, '4', register, 'plan-x');
  const broken = `${fs.readFileSync(register, 'utf8')}{"plan":"plan-x","part":\n`;
  fs.writeFileSync(register, broken);
  fs.writeFileSync(path.join(dir, 'audit-4-r1-b1.md'), AUDIT);
  const run = spawnSync(process.execPath, [script, 'log', dir, '4', register, '--plan', 'plan-x', '--state', state], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /is not a JSON line/);
  assert.equal(fs.readFileSync(register, 'utf8'), broken, 'nothing was written');
  assert.deepEqual(fs.readdirSync(path.dirname(register)).sort(), ['findings.jsonl', 'plan-x'], 'no temporary file left');
});

// ---------------------------------------------------------------- 0.6.1: the register is the run's (D-105)

test('log writes only the register of the run\'s state: another path writes nothing, prints the good one and exits 2 (D-105)', () => {
  const dir = runFolder();
  const checkout = tmpDir();
  const { state, register } = runState(path.join(checkout, '.baton', 'runs'));
  const log = (file, ...more) => spawnSync(process.execPath, [script, 'log', dir, '4', file, '--plan', 'plan-x', ...more], { encoding: 'utf8' });
  // r1-kit-ia's case: the older folder of the same checkout.
  const other = path.join(checkout, '.claude', 'runs', 'findings.jsonl');
  const wrong = log(other, '--state', state);
  assert.equal(wrong.status, 2);
  assert.equal(wrong.stdout, '');
  assert.ok(wrong.stderr.includes(register), wrong.stderr);
  assert.match(wrong.stderr, /nothing was written/);
  // Another file name in the right folder is another register too.
  assert.equal(log(path.join(path.dirname(register), 'other.jsonl'), '--state', state).status, 2);
  // No --state, or one that is not a run's state.json: the call is wrong, not the register.
  assert.equal(log(register).status, 2);
  assert.match(log(register).stderr, /--state/);
  const bare = log(register, '--state');
  assert.equal(bare.status, 2, 'a --state with no value is a wrong call too');
  assert.match(bare.stderr, /--state needs a value/);
  assert.equal(log(register, '--state', path.join(checkout, 'none', 'state.json')).status, 2);
  assert.equal(log(register, '--state', dir).status, 2);
  assert.ok(!fs.existsSync(other) && !fs.existsSync(path.dirname(other)) && !fs.existsSync(register), 'nothing was written');
  // The path printed is the one that passes; so does the same file reached through a link, before it exists.
  const link = path.join(tmpDir(), 'linked');
  fs.symlinkSync(checkout, link, 'junction');
  const linked = log(path.join(link, '.baton', 'runs', 'findings.jsonl'), '--state', state);
  assert.equal(linked.status, 0, linked.stderr);
  assert.equal(log(register, '--state', state).status, 0);
  assert.equal(readRegister(register).length, 3);
  // A run of 0.3.0 or before, under .claude/runs, logs there by the same rule.
  const old = runState(path.join(checkout, '.claude', 'runs'));
  assert.equal(registerOf(old.state), old.register);
  assert.equal(log(other, '--state', old.state).status, 0);
});
