import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { applyEvent, applyFile, atLeast, effortsOf, rowDelegated, proposedSince, validateState, validateFile, duplicateKeys, runId, nowIso, StateError, summary, traceLine, loadedPluginVersion, newerVersion, parseReviewerUsage, yesIncludesOf } from '../state.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'state.mjs');
const template = path.join(here, '..', '..', 'templates', 'state.json');
const readTemplate = () => JSON.parse(fs.readFileSync(template, 'utf8'));
const SHA = (c) => c.repeat(40);
const NOW = '2026-12-03T12:00:00Z';
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baton-state-'));

function proposedState() {
  return applyEvent(null, {
    event: 'propose',
    state: {
      run: 'demo', plan: 'docs/plans/demo.md', title: 'Demo', mode: 'normal', workspace: 'worktree', sessions: 'per-part',
      checkout: 'C:/repo', runDir: 'C:/repo/.baton/runs/demo', iteration: 1, gates: [], install: '', reviewRounds: 3,
      coordinator: { sessionId: 'local_coord1', model: 'opus', effort: 'high' },
      repos: { root: { path: 'C:/repo', branch: 'baton/demo', base: 'main', baseSha: null } },
      pauseWorker: { model: 'opus', effort: 'medium' },
      parts: [
        { id: 'A', title: 'One', repos: ['root'], implementer: { model: 'sonnet', effort: 'medium', skills: [] }, reviewer: { model: 'opus', effort: 'high', skills: [] }, critic: null },
        { id: 'B', title: 'Two', repos: ['root'], implementer: { model: 'opus', effort: 'high', skills: [] }, reviewer: { model: 'opus', effort: 'high', skills: [] }, critic: null },
      ],
    },
  }, { now: '2026-12-03T10:00:00Z' });
}

// The inventory check's answer that every done carries since 0.6.1 (D-103).
const INVENTORY = { exit: 0, applies: true };
// The coordinating chat of a session event that starts a part, which 0.6.1 asks for (D-103).
const COORD = { sessionId: 'local_coord1', model: 'opus', effort: 'high' };

// A result's reviewer_usage for n review rounds and c Critic rounds (D-86).
const USAGE = (n, c = 0) => [...Array.from({ length: n }, (_, k) => `r${k + 1} 0.5 USD`), ...Array.from({ length: c }, (_, k) => `c${k + 1} ?`)].join('; ');

// Its table said nothing of what the yes includes, as one of 0.7: the tests delegate what they need (D-113).
function launchedState() {
  let s = proposedState();
  delete s.proposal.yesIncludes;
  s = applyEvent(s, { event: 'approve', words: 'sí, lanza' }, { now: '2026-12-03T10:01:00Z' });
  return applyEvent(s, {
    event: 'launch', part: 'A', startSha: { root: SHA('a') },
    set: { workerRunDir: 'C:/repo/.baton/worktrees/w/.baton/runs/demo', 'repos.root.baseSha': SHA('a') },
  }, { now: '2026-12-03T10:02:00Z' });
}

// Launched, with the first part's session started (its `startedAt`, D-86).
function runningState() {
  return applyEvent(launchedState(), { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' } }, { now: '2026-12-03T10:03:00Z' });
}

test('the template is valid', () => {
  assert.deepEqual(validateFile(template), []);
  const t = readTemplate();
  for (const p of t.parts) {
    for (const k of ['supervisorDecisions', 'rows', 'startedAt', 'doneAt']) assert.ok(k in p, `${p.id} has ${k}`);
    assert.ok('actual' in p.implementer, `${p.id} has the actual model next to the approved one`);
  }
  assert.ok(Array.isArray(t.coordinators));
});

test('applying a done fills endSha, rounds, verified, doneAt, branchSha and the counters', () => {
  const s = runningState();
  const done = applyEvent(s, {
    event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 2, verdict: 'OK', reviewerModel: 'claude-opus-5-5',
    reviewerUsage: USAGE(2), wake: true, rows: 2, supervisorDecisions: 1,
  }, { now: NOW });
  const a = done.parts.find((p) => p.id === 'A');
  assert.equal(a.status, 'done');
  assert.deepEqual(a.endSha, { root: SHA('b') });
  assert.equal(a.rounds, 2);
  assert.deepEqual(a.verified, { at: NOW, clean: true, reviewerModel: 'claude-opus-5-5', deviations: [] });
  assert.equal(a.doneAt, NOW);
  assert.equal(a.rows, 2);
  assert.equal(a.supervisorDecisions, 1);
  assert.equal(done.wakesSinceUser, 1);
  assert.equal(done.repos.root.branchSha, SHA('b'));
  assert.equal(done.updatedAt, NOW);
  // The next part then starts, with its session counted as a message.
  const next = applyEvent(done, { event: 'next', part: 'B', startSha: { root: SHA('b') }, sent: 1 }, { now: NOW });
  assert.equal(next.current, 'B');
  assert.equal(next.messagesSinceUser, 1);
  assert.equal(next.lastSentAt, NOW);
  assert.deepEqual(validateState(next, { now: new Date(NOW) }), []);
});

test('a done needs endSha and rounds, and only a part at work is done', () => {
  const s = runningState();
  assert.throws(() => applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW }), StateError);
  assert.throws(() => applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, reviewerUsage: USAGE(1) }, { now: NOW }), StateError);
  assert.throws(() => applyEvent(s, { event: 'done', part: 'B', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW }), /only a part at work/);
});

test('a part with a Critic counts its Critic rounds apart from its review rounds (43)', () => {
  let s = runningState();
  s = applyEvent(s, { event: 'update', parts: { A: { critic: { model: 'opus', effort: 'high', skills: [] } } } }, { now: NOW });
  // A late Critic FAIL: four review rounds, the fourth opened by the Critic and counted apart (D-88), and two Critic rounds.
  assert.throws(() => applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 4, criticReviewRounds: 1, reviewerUsage: USAGE(4) }, { now: NOW }), /criticRounds/);
  assert.throws(() => applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 4, criticRounds: -1, criticReviewRounds: 1, reviewerUsage: USAGE(4) }, { now: NOW }), /criticRounds/);
  const done = applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 4, criticRounds: 2, criticReviewRounds: 1, reviewerUsage: USAGE(4, 2) }, { now: NOW });
  const a = done.parts.find((p) => p.id === 'A');
  assert.equal(a.rounds, 4);
  assert.equal(a.criticRounds, 2);
  assert.equal(a.criticReviewRounds, 1);
  assert.deepEqual(validateState(done, { now: new Date(NOW) }), []);
  // A done part with a Critic and no Critic round written is refused by validate too.
  const bad = structuredClone(done);
  bad.parts[0].criticRounds = 0;
  assert.ok(validateState(bad, { now: new Date(NOW) }).some((e) => e.includes('criticRounds')));
  // A part without a Critic needs none, and a proposed part starts at 0.
  assert.equal(proposedState().parts[1].criticRounds, 0);
  const plain = applyEvent(runningState(), { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  assert.deepEqual(validateState(plain, { now: new Date(NOW) }), []);
});

test('validate rejects a duplicate key (closedAt, as in fase4b)', () => {
  const text = fs.readFileSync(template, 'utf8').replace('"closedAt": null,', '"closedAt": null,\n  "closedAt": "2026-11-02T09:00:00Z",');
  assert.deepEqual(duplicateKeys(text), ['closedAt']);
  const errors = validateState(JSON.parse(text), { text });
  assert.ok(errors.includes('duplicate key: closedAt'), errors.join('\n'));
  // Nested keys report their path.
  assert.deepEqual(duplicateKeys('{"a":{"b":1,"b":2},"c":[{"d":1,"d":2}]}'), ['a.b', 'c[0].d']);
});

test('validate rejects a time in the future', () => {
  const t = readTemplate();
  t.updatedAt = '2999-01-01T00:00:00Z';
  const errors = validateState(t);
  assert.ok(errors.some((e) => e.startsWith('updatedAt:') && e.includes('future')), errors.join('\n'));
  // resumeAt is the one time meant to lie ahead.
  const r = readTemplate();
  r.resumeAt = '2999-01-01T00:00:00Z';
  assert.deepEqual(validateState(r), []);
});

test('validate rejects a short SHA', () => {
  const t = readTemplate();
  t.parts[0].endSha.root = 'bcd2345';
  t.repos.root.baseSha = 'abc1234';
  const errors = validateState(t);
  assert.ok(errors.some((e) => e.startsWith('parts.P1.endSha.root')), errors.join('\n'));
  assert.ok(errors.some((e) => e.startsWith('repos.root.baseSha')), errors.join('\n'));
});

test('validate rejects a running run without current', () => {
  const t = readTemplate();
  t.current = null;
  const errors = validateState(t);
  assert.ok(errors.some((e) => e.includes('a run "running" must name its current part')), errors.join('\n'));
  // Its current part is at work, or just done (the last part, before the delivery writes its status).
  t.current = 'P3';
  assert.ok(validateState(t).some((e) => e.startsWith('current: part P3 is "pending"')));
  t.current = 'P1';
  assert.deepEqual(validateState(t), []);
});

test('validate asks each status for its fields', () => {
  const t = readTemplate();
  t.status = 'waiting';
  t.waiting = null;
  assert.ok(validateState(t).some((e) => e.startsWith('waiting.kind')));
  t.waiting = { kind: 'pause', part: 'P3' };
  assert.deepEqual(validateState(t), []);
  const p = readTemplate();
  p.status = 'paused';
  assert.ok(validateState(p).some((e) => e.startsWith('paused:')));
  const c = readTemplate();
  c.status = 'closing';
  assert.ok(validateState(c).some((e) => e.startsWith('closing.phase')));
  const d = readTemplate();
  d.parts[0].verified = null;
  d.parts[0].doneAt = null;
  const errors = validateState(d);
  assert.ok(errors.some((e) => e.startsWith('parts.P1.verified')));
  assert.ok(errors.some((e) => e.startsWith('parts.P1.doneAt')));
});

test('the plan\'s open questions and the sheet review are answered with "answers", and the launch needs every question answered (68, D-83)', () => {
  const T = (m) => `2026-12-03T10:0${m}:00Z`;
  const withSheet = (s) => applyEvent(s, {
    event: 'propose',
    state: {
      ...structuredClone(s), proposal: undefined,
      openQuestions: [
        { id: 'Q1', question: 'Which database?', default: 'SQLite', parts: ['A'], answer: null, answeredBy: null },
        { id: 'Q2', question: 'Who signs the release?', default: null, parts: null, answer: null, answeredBy: null },
      ],
      sheetReview: [{ id: 'R1', list: 'requirement', part: 'B', text: 'DB_URL set', evidence: 'unset', state: 'missing', answer: null, answeredBy: null }],
    },
  }, { now: T(1) });
  let s = withSheet(proposedState());
  assert.deepEqual(validateState(s, { now: new Date(T(9)) }), []);
  // Written only through answers: set and push are refused.
  assert.throws(() => applyEvent(s, { event: 'update', set: { 'openQuestions': [] } }, { now: T(2) }), /may not set/);
  // A question without a default needs the person's words; an unknown id is refused.
  assert.throws(() => applyEvent(s, { event: 'update', answers: [{ id: 'Q2', default: true }] }, { now: T(2) }), /no default/);
  assert.throws(() => applyEvent(s, { event: 'update', answers: [{ id: 'Q9', words: 'x' }] }, { now: T(2) }), /no open question/);
  assert.throws(() => applyEvent(s, { event: 'update', answers: [{ id: 'R1', default: true }] }, { now: T(2) }), /only an open question/);
  // A change answers one; a new proposal of the same question keeps it.
  s = applyEvent(s, { event: 'revise', person: 'change', answers: [{ id: 'R1', words: 'R1: la pongo yo' }] }, { now: T(2) });
  assert.equal(s.sheetReview[0].answer, 'R1: la pongo yo');
  s = withSheet(s);
  assert.equal(s.sheetReview[0].answeredBy, 'person');
  // An answer given in a change is never replaced by a default after the yes; new words of the person do replace it (review-13-r1, F-01).
  const changed = applyEvent(s, { event: 'revise', person: 'change', answers: [{ id: 'Q1', words: 'Q1: Postgres' }] }, { now: T(2) });
  const yes = applyEvent(changed, { event: 'approve', words: 'sí, lanza' }, { now: T(3) });
  assert.throws(() => applyEvent(yes, { event: 'update', answers: [{ id: 'Q1', default: true, words: 'sí, lanza' }] }, { now: T(3) }), /answered by the person already/);
  assert.equal(applyEvent(yes, { event: 'update', answers: [{ id: 'Q1', words: 'Q1: MySQL' }] }, { now: T(3) }).openQuestions[0].answer, 'Q1: MySQL');
  assert.deepEqual([changed.openQuestions[0].answer, changed.openQuestions[0].answeredBy], ['Q1: Postgres', 'person']);
  // The yes is written alone (47): its answers go in the next event, before the launch.
  s = applyEvent(s, { event: 'approve', words: 'sí, lanza; Q2: Ana' }, { now: T(3) });
  assert.throws(() => applyEvent(s, { event: 'approve', words: 'sí', answers: [{ id: 'Q2', words: 'Ana' }] }, { now: T(3) }), /alone|already approved/);
  const launch = { event: 'launch', part: 'A', startSha: { root: SHA('a') }, set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') } };
  assert.throws(() => applyEvent(s, launch, { now: T(4) }), /open questions without an answer: Q1, Q2/);
  s = applyEvent(s, { event: 'update', answers: [{ id: 'Q1', default: true, words: 'sí, lanza; Q2: Ana' }, { id: 'Q2', answer: 'Ana', words: 'sí, lanza; Q2: Ana' }] }, { now: T(4) });
  assert.deepEqual(s.openQuestions.map((q) => [q.id, q.answer, q.answeredBy]), [['Q1', 'SQLite', 'default'], ['Q2', 'Ana', 'person']]);
  s = applyEvent(s, launch, { now: T(5) });
  assert.deepEqual(validateState(s, { now: new Date(T(9)) }), []);
  // After the launch an answer is a settled.md line, not the state's.
  assert.throws(() => applyEvent(s, { event: 'update', answers: [{ id: 'R1', words: 'x' }] }, { now: T(6) }), /proposed/);
  // Written by hand, a launched run with an open question unanswered is refused.
  const bad = structuredClone(s);
  bad.openQuestions[1].answer = null;
  bad.openQuestions[1].answeredBy = null;
  assert.ok(validateState(bad, { now: new Date(T(9)) }).some((e) => e.startsWith('openQuestions.Q2: a launched run')));
  const dup = structuredClone(s);
  dup.sheetReview[0].id = 'Q1';
  assert.ok(validateState(dup, { now: new Date(T(9)) }).some((e) => e.includes('the id is used twice')));
});

test('a prep pause: steps in order, those that expire last, done one by one with the person\'s words (69, D-83)', () => {
  const t = readTemplate();
  assert.deepEqual(validateState(t), []);
  // The template's P3: the sudo step done, the OAuth step left; the run waits on it.
  t.status = 'waiting';
  t.waiting = { kind: 'prep', part: 'P3', step: 2 };
  assert.deepEqual(validateState(t), []);
  t.waiting.step = 1;
  assert.ok(validateState(t).some((e) => e === 'waiting.step: step 1 of part P3 is done already'));
  t.waiting = { kind: 'prep', part: 'P2', step: 1 };
  assert.ok(validateState(t).some((e) => e.startsWith('waiting.part')));
  // A step that expires before one that waits for the person, or a step done out of order, is refused.
  const o = readTemplate();
  o.parts[2].prep.steps.reverse();
  assert.ok(validateState(o).some((e) => e.includes('comes before the steps that expire')));
  const g = readTemplate();
  g.parts[2].prep.steps[0].doneAt = null;
  g.parts[2].prep.steps[1].doneAt = '2026-11-01T11:40:00Z';
  assert.ok(validateState(g).some((e) => e.includes('done before a step ahead of it')));
  const np = readTemplate();
  delete np.parts[2].pauseBefore;
  assert.ok(validateState(np).some((e) => e.includes('a prep pause is a pause before the part')));
  // prepStep marks the step, in order, and clears the step asked ahead.
  const s = readTemplate();
  s.prepAhead = { part: 'P3', step: 2 };
  assert.deepEqual(validateState(s), []);
  assert.throws(() => applyEvent(s, { event: 'update', parts: { P3: { 'prep.steps': [] } } }, { now: NOW }), /may not set/);
  assert.throws(() => applyEvent(s, { event: 'update', prepStep: { part: 'P3', step: 1, words: 'hecho' } }, { now: NOW }), /done already/);
  assert.throws(() => applyEvent(s, { event: 'update', prepStep: { part: 'P3', step: 2 } }, { now: NOW }), /words/);
  assert.throws(() => applyEvent(s, { event: 'update', prepStep: { part: 'P2', step: 1, words: 'hecho' } }, { now: NOW }), /no prep pause/);
  const r = applyEvent(s, { event: 'update', person: 'hecho', prepStep: { part: 'P3', step: 2, words: 'hecho, ya entré' } }, { now: NOW });
  assert.equal(r.parts[2].prep.steps[1].doneAt, NOW);
  assert.equal(r.parts[2].prep.steps[1].words, 'hecho, ya entré');
  assert.equal(r.prepAhead, null);
  assert.deepEqual(validateState(r, { now: new Date(NOW) }), []);
  // In order: with step 1 open, step 2 is refused.
  const f = readTemplate();
  f.parts[2].prep.steps[0].doneAt = null;
  assert.throws(() => applyEvent(f, { event: 'update', prepStep: { part: 'P3', step: 2, words: 'hecho' } }, { now: NOW }), /step 1 of part P3 comes first/);
});

test('a part held by the machine check, and a run paused for the usage limit with its reset (D-82)', () => {
  const m = readTemplate();
  m.status = 'waiting';
  m.waiting = { kind: 'machine', part: 'P2', file: 'machine-P2.md' };
  assert.deepEqual(validateState(m), []);
  m.waiting.part = 'P9';
  assert.ok(validateState(m).some((e) => e.startsWith('waiting.part')));
  // The parts it runs before are the run's own ids.
  const k = readTemplate();
  k.machineParts = ['P2', 'P3'];
  assert.deepEqual(validateState(k), []);
  k.machineParts = ['P2', 'docker'];
  assert.ok(validateState(k).some((e) => e === 'machineParts: "docker" is not a part'));
  k.machineParts = 'P2';
  assert.ok(validateState(k).some((e) => e.startsWith('machineParts:')));
  const base = () => {
    const t = readTemplate();
    t.status = 'paused';
    t.parts[0].status = 'paused';
    t.paused = { at: '2026-12-03T11:00:00Z', from: 'running', parts: ['P1'], next: null, held: [], waiting: null };
    return t;
  };
  // A pause of the person's, as before, with or without its reason.
  assert.deepEqual(validateState(base()), []);
  const u = base();
  u.paused.reason = 'usage-limit';
  u.paused.resumeAt = '2999-01-01T03:00:00Z';
  assert.deepEqual(validateState(u), []);
  // The app may give no reset time: null, said, never left out.
  u.paused.resumeAt = null;
  assert.deepEqual(validateState(u), []);
  delete u.paused.resumeAt;
  assert.ok(validateState(u).some((e) => e.startsWith('paused.resumeAt')));
  u.paused.resumeAt = 'at 3am';
  assert.ok(validateState(u).some((e) => e.startsWith('paused.resumeAt')));
  const o = base();
  o.paused.reason = 'tired';
  assert.ok(validateState(o).some((e) => e.startsWith('paused.reason')));
});

test('the final review is a closing phase, and the delivery keeps one size entry per delivery (D-78)', () => {
  const c = readTemplate();
  c.status = 'closing';
  c.closing.phase = 'review';
  assert.deepEqual(validateState(c), []);
  // A size entry pushed with "$now", as /baton:event does.
  const s = applyEvent(runningState(), { event: 'update', push: { 'delivery.size': { at: '$now', kind: 'final', outcome: 'published', repos: { root: { files: 16, added: 40, deleted: 2, kinds: {} } } } } }, { now: NOW });
  assert.equal(s.delivery.size[0].at, NOW);
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
  const bad = readTemplate();
  bad.delivery.size = [{ at: NOW, kind: 'twice', outcome: 'stopped', repos: { root: { files: -1 } } }];
  const errors = validateState(bad);
  assert.ok(errors.some((e) => e.startsWith('delivery.size[0].kind')));
  assert.ok(errors.some((e) => e.startsWith('delivery.size[0].outcome')));
  assert.ok(errors.some((e) => e.startsWith('delivery.size[0].repos.root')));
  const scope = readTemplate();
  scope.scope = { root: 'many' };
  assert.ok(validateState(scope).some((e) => e.startsWith('scope.root')));
  const fr = readTemplate();
  fr.finalReview = { model: 'opus', effort: 'high', firstRound: { model: 'fable' } };
  assert.ok(validateState(fr).some((e) => e.startsWith('finalReview.firstRound.effort')));
});

test('the local CI is a closing phase, with its replica and the heads it runs on, and each repo keeps its gates (D-93)', () => {
  const s = applyEvent(runningState(), { event: 'update', set: { 'repos.root.gates': ['npm run lint', { run: 'npm test', ci: true }] } }, { now: NOW });
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
  // The replica sent: the run is closing on it, and the state names the heads.
  const sent = applyEvent(s, { event: 'update', set: { status: 'closing', 'closing.phase': 'local-ci', 'delivery.localCi': { at: '$now', unavailable: ['root'], replica: 'sent', heads: { root: SHA('c') } } } }, { now: NOW });
  assert.equal(sent.closing.phase, 'local-ci');
  assert.equal(sent.delivery.localCi.at, NOW);
  assert.deepEqual(validateState(sent, { now: new Date(NOW) }), []);
  // Back from the replica: red, and no longer closing.
  const red = applyEvent(sent, { event: 'update', set: { status: 'running', 'closing.phase': null, 'delivery.localCi.replica': 'red' } }, { now: NOW });
  assert.deepEqual(validateState(red, { now: new Date(NOW) }), []);
  // "local-ci" without a replica sent, or without heads, says nothing true.
  const none = structuredClone(sent);
  none.delivery.localCi.replica = 'none';
  assert.ok(validateState(none).some((e) => e.startsWith('closing.phase: "local-ci"')));
  const headless = structuredClone(sent);
  headless.delivery.localCi.heads = {};
  assert.ok(validateState(headless).some((e) => e.startsWith('closing.phase: "local-ci"')));
  const unknown = structuredClone(sent);
  unknown.closing.phase = 'ci';
  assert.ok(validateState(unknown).some((e) => e.startsWith('closing.phase: a run "closing"')));
  const bad = structuredClone(red);
  bad.delivery.localCi.replica = 'maybe';
  bad.delivery.localCi.unavailable = ['backend'];
  bad.delivery.localCi.heads = { backend: SHA('c'), root: 'main' };
  bad.repos.root.gates = ['npm test', { ci: true }, ''];
  const errors = validateState(bad);
  assert.ok(errors.some((e) => e.startsWith('delivery.localCi.replica')));
  assert.ok(errors.some((e) => e.startsWith('delivery.localCi.unavailable')));
  assert.ok(errors.some((e) => e.startsWith('delivery.localCi.heads: "backend"')));
  assert.ok(errors.some((e) => e.startsWith('delivery.localCi.heads.root')));
  assert.ok(errors.some((e) => e.startsWith('repos.root.gates[1]')));
  assert.ok(errors.some((e) => e.startsWith('repos.root.gates[2]')));
  assert.ok(!errors.some((e) => e.startsWith('repos.root.gates[0]')));
  const notList = structuredClone(red);
  notList.repos.root.gates = 'npm test';
  assert.ok(validateState(notList).some((e) => e.startsWith('repos.root.gates: must be a list')));
});

test('the approval is written alone, first, and no launch goes without it (47)', () => {
  const s = proposedState();
  assert.throws(() => applyEvent(s, { event: 'launch', part: 'A', startSha: { root: SHA('a') } }, { now: NOW }), /not approved/);
  assert.throws(() => applyEvent(s, { event: 'approve', words: 'sí', set: { archiveSessions: true } }, { now: NOW }), /alone/);
  const a = applyEvent(s, { event: 'approve', words: 'sí, lanza' }, { now: NOW });
  assert.equal(a.proposal.approvedAt, NOW);
  assert.equal(a.proposal.words, 'sí, lanza');
  assert.equal(a.status, 'proposed');
  assert.deepEqual(a.presses.map((p) => p.what), ['approve']);
  assert.deepEqual(a.coordinatorEvents.map((p) => p.what), ['proposal']);
  assert.throws(() => applyEvent(a, { event: 'approve', words: 'sí' }, { now: NOW }), /already approved/);
  // A launched run without its worker folder or base is not valid.
  const bad = applyEvent(a, { event: 'launch', part: 'A', startSha: { root: SHA('a') } }, { now: NOW });
  assert.ok(validateState(bad, { now: new Date(NOW) }).some((e) => e.startsWith('workerRunDir')));
});

test('a proposal proposed again counts its revision and keeps its delegations', () => {
  let s = proposedState();
  s = applyEvent(s, { event: 'update', person: 'autorizo push', push: { 'authority.delegated': { row: 'publish', scope: 'push', at: '$now', words: 'autorizo push' } } }, { now: NOW });
  assert.equal(s.authority.delegated[0].at, NOW);
  const again = applyEvent(s, { event: 'propose', state: { ...proposedState(), authority: undefined } }, { now: NOW });
  assert.equal(again.proposal.revisions, 2);
  assert.equal(again.authority.delegated.length, 1);
  const revised = applyEvent(again, { event: 'revise', person: 'change: baja B a sonnet', parts: { B: { 'implementer.model': 'sonnet' } } }, { now: NOW });
  assert.equal(revised.proposal.revisions, 3);
  assert.equal(revised.parts[1].implementer.model, 'sonnet');
  assert.equal(revised.presses.at(-1).what, 'change: baja B a sonnet');
});

test('a dry run\'s yes writes the proposal already approved', () => {
  const s = applyEvent(null, { event: 'propose', words: 'sí', state: { ...proposedState(), proposal: undefined } }, { now: NOW });
  assert.equal(s.proposal.approvedAt, NOW);
  assert.deepEqual(s.presses.map((p) => p.what), ['approve']);
  assert.deepEqual(s.coordinatorEvents.map((p) => p.what), ['proposal']);
});

test('a word of the person resets the counts and leaves a press', () => {
  let s = runningState();
  s = applyEvent(s, { event: 'update', wake: true, sent: 3 }, { now: NOW });
  assert.equal(s.wakesSinceUser, 1);
  assert.equal(s.messagesSinceUser, 3);
  s = applyEvent(s, { event: 'update', person: 'Continue' }, { now: NOW });
  assert.equal(s.wakesSinceUser, 0);
  assert.equal(s.messagesSinceUser, 0);
  assert.deepEqual(s.presses.at(-1), { at: NOW, what: 'Continue', turn: null });
  // A refused message is undone.
  s = applyEvent(s, { event: 'update', sent: 1 }, { now: NOW });
  s = applyEvent(s, { event: 'update', sent: -1 }, { now: NOW });
  assert.equal(s.messagesSinceUser, 0);
});

test('a session keeps its id, transcript, the actual model and the coordinators', () => {
  let s = runningState();
  s = applyEvent(s, {
    event: 'session', part: 'A', sent: 1,
    session: { id: 'local_a', name: 'baton-demo-a', transcript: 'x.jsonl' },
    actual: { model: 'claude-sonnet-5-5', effort: 'medium' },
    coordinator: { sessionId: 'local_coord2', model: 'opus', effort: 'xhigh' },
  }, { now: NOW });
  const a = s.parts[0];
  assert.deepEqual(a.session, { archived: false, archiveTries: 0, id: 'local_a', name: 'baton-demo-a', transcript: 'x.jsonl' });
  assert.equal(a.implementer.model, 'sonnet', 'the approved row stays');
  assert.deepEqual(a.implementer.actual, { model: 'claude-sonnet-5-5', effort: 'medium', at: NOW });
  assert.deepEqual(s.coordinators.map((c) => c.sessionId), ['local_coord1', 'local_coord2']);
  assert.equal(s.coordinator.sessionId, 'local_coord2');
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
});

test('a session the part lost is kept in replacedSessions, before and after its replacement starts (D-81)', () => {
  let s = launchedState();
  s = applyEvent(s, { event: 'session', part: 'A', sent: 1, session: { id: 'local_s1', name: 'baton-demo-a' } }, { now: NOW });
  // The watchdog's «Start a new session for A»: the first write message clears the id, with the start.
  s = applyEvent(s, { event: 'update', parts: { A: { session: { name: 'baton-demo-a', id: null } } } }, { now: NOW });
  let a = s.parts[0];
  assert.equal(a.session.id, null);
  assert.deepEqual(a.replacedSessions, ['local_s1'], 'kept even if the turn breaks before the new id');
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
  s = applyEvent(s, { event: 'session', part: 'A', sent: 1, session: { id: 'local_s2', name: 'baton-demo-a' } }, { now: NOW });
  a = s.parts[0];
  assert.equal(a.session.id, 'local_s2');
  assert.deepEqual(a.replacedSessions, ['local_s1']);
  // A lost session started again straight over the old id: the old one is kept too, once.
  s = applyEvent(s, { event: 'session', part: 'A', sent: 1, session: { id: 'local_s3', name: 'baton-demo-a' } }, { now: NOW });
  s = applyEvent(s, { event: 'session', part: 'A', session: { id: 'local_s3', name: 'baton-demo-a', transcript: 't.jsonl' } }, { now: NOW });
  assert.deepEqual(s.parts[0].replacedSessions, ['local_s1', 'local_s2'], 'the same id written again replaces nothing');
  // Archiving or a part sent to an earlier part's session replaces nothing.
  s = applyEvent(s, { event: 'update', parts: { A: { 'session.archived': true } } }, { now: NOW });
  s = applyEvent(s, { event: 'session', part: 'B', session: { id: 'local_s3', name: 'baton-demo-a' } }, { now: NOW });
  assert.equal(s.parts[1].replacedSessions, undefined);
  // Only the script writes the list, and a replaced id is never the part's again.
  assert.throws(() => applyEvent(s, { event: 'update', parts: { A: { replacedSessions: [] } } }, { now: NOW }), /may not set/);
  const bad = structuredClone(s);
  bad.parts[0].session.id = 'local_s1';
  assert.ok(validateState(bad, { now: new Date(NOW) }).some((e) => /replacedSessions, D-81/.test(e)));
});

test('set may not touch what the script writes itself', () => {
  const s = runningState();
  for (const k of ['updatedAt', 'messagesSinceUser', 'presses', 'proposal.approvedAt', 'parts']) {
    assert.throws(() => applyEvent(s, { event: 'update', set: { [k]: 1 } }, { now: NOW }), /may not set/, k);
  }
  assert.throws(() => applyEvent(s, { event: 'update', parts: { A: { rows: 9 } } }, { now: NOW }), /may not set/);
});

test('a 0.3.0 part keeps its decisions as rows', () => {
  const t = readTemplate();
  delete t.coordinators;
  for (const p of t.parts) { p.decisions = 2; delete p.rows; delete p.supervisorDecisions; }
  assert.deepEqual(validateState(t), []);
  const s = applyEvent(t, { event: 'update', part: 'P2', supervisorDecisions: 1 }, { now: NOW });
  assert.equal(s.parts[1].rows, 2);
  assert.equal(s.parts[1].supervisorDecisions, 1);
  assert.equal('decisions' in s.parts[1], false);
  // A new session with this chat as coordinator keeps it a 0.3.0 state: no list, no 0.3.1 fields asked.
  for (const p of t.parts) { delete p.startedAt; delete p.doneAt; }
  const started = applyEvent(t, {
    event: 'session', part: 'P2', session: { id: 'local_b', name: 'baton-example-p2' },
    coordinator: { sessionId: 'local_new', model: 'opus', effort: 'high' },
  }, { now: NOW });
  assert.equal(started.coordinators, undefined);
  assert.equal(started.coordinator.sessionId, 'local_new');
  assert.deepEqual(validateState(started, { now: new Date(NOW) }), []);
});

test('a 0.3.0 state written by hand goes on to its end (Critic r1, F-01)', () => {
  // As fase4a-limites left it: short commits, a done part without verified and with rounds 0, a critic row of its own shape.
  const t = readTemplate();
  delete t.coordinators;
  delete t.tabs;
  t.status = 'delivered';
  t.current = null;
  t.repos.root.branchSha = 'c0f338c';
  t.parts[0].endSha = { root: 'bf54f0b' };
  t.parts[0].verified = null;
  t.parts[0].rounds = 0;
  t.parts[0].critic = 'skipped';
  for (const p of t.parts) { delete p.startedAt; delete p.doneAt; }
  assert.deepEqual(validateState(t), []);
  const closed = applyEvent(t, { event: 'update', set: { closedAt: '$now' } }, { now: NOW });
  assert.equal(closed.closedAt, NOW);
  assert.deepEqual(validateState(closed, { now: new Date(NOW) }), []);
  // Something that is no commit at all is still refused.
  t.parts[0].endSha = { root: 'HEAD' };
  assert.ok(validateState(t).some((e) => e.startsWith('parts.P1.endSha.root')));
  // A 0.3.1 state keeps the full rules.
  const strict = readTemplate();
  strict.parts[0].endSha = { root: 'bf54f0b' };
  assert.ok(validateState(strict).some((e) => e.includes('full 40-character')));
});

test('a 0.2 state keeps its own statuses, and its dry run is proposed again (Critic r1, F-02)', () => {
  const v1 = { status: 'closed-merged', worktree: 'C:/w', branch: 'baton/x', baseSha: 'abc1234', presses: [] };
  assert.deepEqual(validateState(v1), []);
  const dry = { ...v1, status: 'dry-run' };
  const s = applyEvent(dry, { event: 'propose', state: { ...proposedState(), proposal: undefined } }, { now: NOW });
  assert.equal(s.version, 2);
  assert.equal(s.status, 'proposed');
  assert.equal(s.proposal.revisions, 1);
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
  assert.throws(() => applyEvent({ ...readTemplate(), status: 'delivered' }, { event: 'propose', state: proposedState() }, { now: NOW }), /only a "proposed" run/);
});

test('the command runs when reached through a link to its folder', () => {
  const dir = tmpDir();
  const link = path.join(dir, 'scripts-link');
  fs.symlinkSync(path.dirname(script), link, 'junction');
  const r = spawnSync(process.execPath, [path.join(link, 'state.mjs'), 'validate', path.join(dir, 'missing.json')], { encoding: 'utf8' });
  assert.equal(r.status, 1, `stdout: ${r.stdout} stderr: ${r.stderr}`);
  assert.match(r.stderr, /missing\.json/);
  const ok = spawnSync(process.execPath, [path.join(link, 'state.mjs'), 'validate', template], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /is valid/);
});

test('apply writes the file only when the result is valid', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'state.json');
  fs.writeFileSync(file, `${JSON.stringify(runningState(), null, 2)}\n`);
  const before = fs.readFileSync(file, 'utf8');
  assert.throws(() => applyFile(file, { event: 'update', set: { status: 'waiting' } }), (e) => e.errors.some((x) => x.startsWith('waiting.kind')));
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'nothing was written');
  const out = applyFile(file, { event: 'update', set: { status: 'waiting', waiting: { kind: 'question', part: 'A' } } });
  assert.equal(out.status, 'waiting');
  assert.deepEqual(validateFile(file), []);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['events.jsonl', 'state.json'], 'no temporary file left, and the trace next to the state');
  assert.equal(fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8').trim().split('\n').length, 1, 'the refused event left no line');
});

test('applying an event adds its line to events.jsonl: when, origin, part, decision, counters and start (12, D-84)', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'state.json');
  const trace = path.join(dir, 'events.jsonl');
  fs.writeFileSync(file, JSON.stringify(runningState()));
  applyFile(file, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 2, reviewerUsage: USAGE(2), wake: true, rows: 1, trace: { decision: 'review OK, next part' } }, { now: new Date(NOW) });
  let lines = fs.readFileSync(trace, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 1);
  assert.deepEqual(lines[0], {
    at: NOW, event: 'done', origin: 'session', turn: null, part: 'A', decision: 'review OK, next part', start: null, status: 'running',
    counters: { messagesSinceUser: 0, wakesSinceUser: 1, presses: 1, part: { rows: 1, supervisorDecisions: 0, rounds: 2, criticRounds: 0, retries: 0 } },
    coordinator: 'local_coord1',
  });
  // A list of events adds one line each, in order, with the counters each one left; the state is written first.
  applyFile(file, [
    { event: 'next', part: 'B', startSha: { root: SHA('b') }, trace: { origin: 'session' } },
    { event: 'session', part: 'B', session: { id: 'local_b', name: 'baton-demo-b' }, sent: 1, trace: { start: 'card' } },
    { event: 'update', person: 'sigue' },
  ], { now: new Date(NOW) });
  lines = fs.readFileSync(trace, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => [l.event, l.part, l.origin, l.start, l.counters.messagesSinceUser]), [
    ['done', 'A', 'session', null, 0],
    ['next', 'B', 'session', null, 0],
    ['session', 'B', null, 'card', 1],
    ['update', 'B', 'person', null, 0],
  ]);
  // A trace the script does not know is refused with the event: no state and no line written.
  const before = fs.readFileSync(file, 'utf8');
  for (const bad of [{ origin: 'cron' }, { start: 'teleport' }, { decision: 'x'.repeat(301) }, { why: 'x' }, 'text']) {
    assert.throws(() => applyFile(file, { event: 'update', wake: true, trace: bad }), StateError);
  }
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.equal(fs.readFileSync(trace, 'utf8').trim().split('\n').length, 4);
  // The trace never enters the state.
  assert.ok(!('trace' in JSON.parse(before)));
});

test('a list of events is applied in order and written once, or not at all', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'state.json');
  fs.writeFileSync(file, JSON.stringify(runningState()));
  const before = fs.readFileSync(file, 'utf8');
  assert.throws(() => applyFile(file, [
    { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1), wake: true },
    { event: 'next', part: 'B' },
  ]), /event 2 of 2: .*startSha.*nothing was written/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  const out = applyFile(file, [
    { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1), wake: true, rows: 1 },
    { event: 'next', part: 'B', startSha: { root: SHA('b') }, sent: 1 },
  ]);
  assert.equal(out.current, 'B');
  assert.equal(out.wakesSinceUser, 1);
  assert.equal(out.messagesSinceUser, 1);
});

test('apply repairs a duplicate key by writing it once', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'state.json');
  const text = fs.readFileSync(template, 'utf8').replace('"closedAt": null,', '"closedAt": null,\n  "closedAt": null,');
  fs.writeFileSync(file, text);
  const out = applyFile(file, { event: 'update', wake: true });
  assert.deepEqual(out.repaired, ['duplicate key kept once: closedAt']);
  assert.deepEqual(duplicateKeys(fs.readFileSync(file, 'utf8')), []);
});

test('fifteen messages and twenty wakes are counted, and nothing warns, pushes or holds (3, D-114)', () => {
  const file = fileOf(runningState());
  let out;
  for (let n = 1; n <= 15; n += 1) {
    out = applyFile(file, { event: 'update', part: 'A', sent: 1 });
    assert.equal(out.messagesSinceUser, n);
    assert.equal('quota' in out, false, `${n} messages`);
  }
  for (let n = 1; n <= 20; n += 1) out = applyFile(file, { event: 'update', wake: true });
  assert.deepEqual([out.status, out.messagesSinceUser, out.wakesSinceUser], ['running', 15, 20]);
  assert.equal(Object.keys(out).some((k) => /quota|warn|push|hold/i.test(k)), false);
  // The state of a run keeps no mark of a warning, and a word of theirs starts both counts again.
  const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual([kept.warnedAt8, kept.wakePushedAt], [undefined, undefined]);
  out = applyFile(file, { event: 'update', person: 'sigue' });
  assert.deepEqual([out.messagesSinceUser, out.wakesSinceUser], [0, 0]);
});

test('the command line: apply from stdin and validate', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'state.json');
  fs.writeFileSync(file, JSON.stringify(runningState()));
  const r = spawnSync(process.execPath, [script, 'apply', file, '-'], { input: '{"event":"update","person":"«Sí»"}', encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).status, 'running');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).presses.at(-1).what, '«Sí»');
  const v = spawnSync(process.execPath, [script, 'validate', template], { encoding: 'utf8' });
  assert.equal(v.status, 0, v.stderr);
  const bad = spawnSync(process.execPath, [script, 'apply', file, '{"event":"done","part":"A"}'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /endSha/);
});

test('runid: up to 40 characters, and the session name within 24 (D-21)', () => {
  assert.deepEqual(runId('docs/plans/PLAN-0.4.es.md'), { run: 'plan-0-4-es', run12: 'plan-0-4-es' });
  const long = runId('docs/plans/Fase 4c: idempotencia de los conectores y más.md', { part: 'P7' });
  assert.ok(long.run.length <= 40, long.run);
  assert.equal(long.run, 'fase-4c-idempotencia-de-los-conectores-y');
  assert.equal(long.run12, 'fase-4c-idem');
  assert.equal(long.session, 'baton-fase-4c-idem-p7');
  assert.ok(long.session.length <= 24);
  const suffixed = runId('x/' + 'a'.repeat(60) + '.md', { suffix: 3 });
  assert.equal(suffixed.run.length, 40);
  assert.ok(suffixed.run.endsWith('-3'));
  assert.equal(runId('plan.md', { part: 'abcdefghijklm' }).session.length, 24);
  assert.throws(() => runId('plan.md', { part: 'abcdefghijklmn' }), /24/);
  assert.equal(nowIso(new Date('2026-12-03T12:00:00.123Z')), '2026-12-03T12:00:00Z');
  // A correction's session is -f<n>, so FIX-10 still fits (D-80).
  assert.equal(runId('docs/plans/Fase 4c: idempotencia.md', { part: 'FIX-1' }).session, 'baton-fase-4c-idem-f1');
  assert.ok(runId('x/' + 'a'.repeat(30) + '.md', { part: 'FIX-12' }).session.length <= 24);
});

// ---------------------------------------------------------------- reopening a delivered run (5, D-80)

const LATER = '2026-12-04T09:00:00Z';
const fixPart = (n, extra = {}) => ({
  id: `FIX-${n}`, title: `Fix ${n}`, repos: ['root'],
  implementer: { model: 'opus', effort: 'medium', skills: [], reason: "B's row" }, reviewer: { model: 'opus', effort: 'high', skills: [], reason: "B's row" }, critic: null, weight: 'S',
  ...extra,
});

function deliveredState() {
  let s = runningState();
  s = applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  s = applyEvent(s, { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW });
  s = applyEvent(s, { event: 'session', part: 'B', session: { id: 'local_b', name: 'baton-demo-b' } }, { now: NOW });
  s = applyEvent(s, { event: 'done', part: 'B', inventory: INVENTORY, endSha: { root: SHA('c') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  return applyEvent(s, { event: 'update', set: { status: 'delivered', 'delivery.mode': 'pr', 'delivery.repos': { root: { outcome: 'pr', url: 'https://example.test/pr/7' } } } }, { now: NOW });
}

test('a red CI is printed as ciRed until the person answers it, in the close too, and its FIX opens at userReview (F-3 and F-9 of the review of part 9, D-111)', () => {
  const ci = (s, l) => applyEvent(s, { event: 'update', set: { 'delivery.localCi': { at: '$now', checks: { root: 'fail' }, unavailable: [], red: [], pending: [], replica: 'none', ...l } } }, { now: LATER });
  const red = ci(deliveredState(), { red: ['root'] });
  assert.deepEqual(summary(red).ciRed.repos, ['root']);
  assert.match(summary(red).ciRed.next, /"ciAnswered"/);
  assert.equal(summary(applyEvent(red, { event: 'update', ciAnswered: ['root'] }, { now: LATER })).ciRed, undefined);
  // While the replica runs, the line that says it is step 5's.
  assert.equal(summary(applyEvent(red, { event: 'update', set: { status: 'closing', 'closing.phase': 'local-ci', 'delivery.localCi.replica': 'sent', 'delivery.localCi.heads': { root: SHA('c') } } }, { now: LATER })).ciRed, undefined);
  // During the close: the pending ones are still looked at, and one that turned red is kept.
  const step = closeOn(ci(deliveredState(), { checks: { root: 'pending' }, pending: ['root'] }), ['userReview', 'qaMatrix']);
  assert.deepEqual([step.status, summary(step).ciPending.repos], ['closing', ['root']]);
  const turned = applyEvent(step, { event: 'update', ciLook: { root: { state: 'fail', red: true, pending: false } } }, { now: LATER });
  assert.deepEqual([summary(turned).ciRed.repos, summary(turned).ciPending], [['root'], undefined]);
  const reopen = { event: 'reopen', kind: 'fix', words: 'Open FIX-1', startSha: { root: SHA('c') }, addParts: [fixPart(1)] };
  assert.throws(() => applyEvent(turned, reopen, { now: LATER }), StateError);
  const fix = applyEvent(turned, { ...reopen, step: 'userReview' }, { now: LATER });
  assert.deepEqual([fix.status, fix.current, summary(fix).ciRed], ['reopened', 'FIX-1', undefined]);
  // Redelivered, the step goes back to work: the person has not reviewed yet.
  let s = applyEvent(fix, { event: 'session', part: 'FIX-1', session: { id: 'local_f', name: 'baton-demo-f1' } }, { now: LATER });
  // The FIX that waits on a question is already the answer: the red is not asked again.
  assert.equal(summary(applyEvent(s, { event: 'update', set: { status: 'waiting', waiting: { kind: 'question', part: 'FIX-1', question: 'q', push: '$now' } } }, { now: LATER })).ciRed, undefined);
  s = applyEvent(s, { event: 'done', part: 'FIX-1', inventory: INVENTORY, endSha: { root: SHA('d') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: LATER });
  s = applyEvent(s, { event: 'update', set: { status: 'delivered' }, ciLook: { root: { state: 'pass', red: false, pending: false } } }, { now: LATER });
  s = applyEvent(s, { event: 'update', set: { status: 'closing', 'closing.phase': 'steps' } }, { now: LATER });
  assert.deepEqual(stepsOf(s), ['userReview:working', 'qaMatrix:pending']);
  assert.deepEqual(validateState(s), []);
  assert.ok(validateState(ci(deliveredState(), {})).length === 0);
  const bad = structuredClone(red);
  bad.delivery.localCi.red = ['backend'];
  assert.ok(validateState(bad).some((e) => e.startsWith('delivery.localCi.red')));
});

test('checks left running at the delivery are printed as ciPending until a look gives them (3, D-111)', () => {
  const look = (checks, set = {}) => summary(applyEvent(deliveredState(), { event: 'update', set: { 'delivery.localCi': { at: '$now', checks, unavailable: [], replica: 'none' }, ...set } }, { now: LATER })).ciPending;
  assert.deepEqual(look({ root: 'pending' }).repos, ['root']);
  assert.match(look({ root: 'pending' }).next, /step 4b of deliver\.md/);
  assert.equal(look({ root: 'pass' }), undefined);
  assert.throws(() => look({ root: 'pending' }, { closedAt: '$now' }), /"ciAnswered": \["root"\]/);
  assert.equal(summary(deliveredState()).ciPending, undefined);
});

/** A delivered run of three repos, with the last look at their checks. */
function threeRepos(look) {
  const s = deliveredState();
  for (const n of ['backend', 'web']) s.repos[n] = { ...s.repos.root, path: `${s.repos.root.path}/${n}` };
  return applyEvent(s, { event: 'update', ciLook: look }, { now: LATER });
}
const RED = { state: 'fail', red: true, pending: false };
const RUNS = { state: 'pending', red: false, pending: true };
const PASS = { state: 'pass', red: false, pending: false };

test('a look at some repos\' checks moves those alone, and an answer takes out the repos it is for (F-2 and F-5 of round 2 of part 9, D-111)', () => {
  const lists = (s) => [s.delivery.localCi.red, s.delivery.localCi.pending, s.delivery.localCi.unavailable];
  const upd = (s, more) => applyEvent(s, { event: 'update', ...more }, { now: LATER });
  const s = threeRepos({ root: RED, backend: RUNS, web: { state: 'unavailable', red: false, pending: true } });
  assert.deepEqual(validateState(s), []);
  assert.deepEqual([lists(s), s.delivery.localCi.at, s.delivery.localCi.replica], [[['root'], ['backend', 'web'], ['web']], LATER, 'none']);
  // backend's checks end: root's red, unanswered, stays.
  assert.deepEqual(lists(upd(s, { ciLook: { backend: PASS } })), [['root'], ['web'], ['web']]);
  assert.deepEqual(lists(upd(s, { ciLook: { backend: RED, web: PASS } })), [['root', 'backend'], [], []]);
  assert.deepEqual(upd(s, { ciLook: { backend: PASS } }).delivery.localCi.checks, { root: 'fail', backend: 'pass', web: 'unavailable' });
  // A look that could not answer keeps the repo pending.
  assert.deepEqual(lists(upd(s, { ciLook: { backend: { state: 'error' } } })), [['root'], ['backend', 'web'], ['web']]);
  // The word about root comes in the turn whose reads found backend red: root alone is answered.
  const turn = upd(s, { person: 'Leave it red', ciAnswered: ['root'], ciLook: { backend: RED } });
  assert.deepEqual([lists(turn), summary(turn).ciRed.repos], [[['backend'], ['web'], ['web']], ['backend']]);
  // What a replica found: nothing said of the pull request's own checks.
  assert.deepEqual([upd(s, { ciLook: { web: { red: true } } }).delivery.localCi.red, upd(s, { ciLook: { web: { red: true } } }).delivery.localCi.checks.web], [['root', 'web'], 'unavailable']);
  // A replica's red is not in the pull request's own checks: the look at a pending one keeps it, the next delivery's does not.
  const replica = upd(s, { set: { 'delivery.localCi.replica': 'red' }, ciLook: { backend: { red: true } } });
  assert.deepEqual(lists(upd(replica, { ciLook: { backend: PASS } })), [['root', 'backend'], ['web'], ['web']]);
  assert.deepEqual(lists(upd(replica, { set: { 'delivery.localCi.replica': 'none' }, ciLook: { backend: PASS } })), [['root'], ['web'], ['web']]);
  assert.deepEqual(lists(upd(replica, { ciAnswered: ['backend'] })), [['root'], ['web'], ['web']]);
  // An old state's pending name that is no repo of the run: answered, or left out by the next look, and the run closes.
  const old = structuredClone(deliveredState());
  old.delivery.localCi = { at: LATER, checks: { gone: 'pending', root: 'pass' }, unavailable: [], replica: 'none' };
  const shut = { event: 'update', set: { closedAt: '$now' } };
  assert.throws(() => applyEvent(old, shut, { now: LATER }), /"ciAnswered": \["gone"\]/);
  assert.deepEqual(validateState(applyEvent(old, { ...shut, ciAnswered: ['gone'] }, { now: LATER })), []);
  assert.deepEqual(validateState(upd(old, { ciLook: { root: PASS } })), []);
  // By hand, a list that loses one is refused, whole or by its path.
  for (const set of [{ 'delivery.localCi.red': [] }, { 'delivery.localCi': { at: '$now', checks: { backend: 'pass' }, unavailable: [], red: [], pending: [], replica: 'none' } }, { 'delivery.localCi': null }]) assert.throws(() => upd(s, { set }), /root.* was red or pending/);
  for (const bad of [{ ciLook: { other: PASS } }, { ciLook: { root: { state: 'red' } } }, { ciLook: { root: { red: 'yes' } } }, { ciLook: [] }, { ciAnswered: 'root' }, { ciAnswered: ['other'] }]) assert.throws(() => upd(s, bad), StateError);
});

test('a run whose merge left a red CI or the close\'s steps without an answer is not closed in silence (F-3 of round 2 of part 9, D-111)', () => {
  const close = (s, more = {}) => applyEvent(s, { event: 'update', set: { closedAt: '$now', status: 'delivered', 'closing.phase': null }, ...more }, { now: LATER });
  const s = threeRepos({ root: RED, backend: RUNS, web: PASS });
  assert.throws(() => close(s), /root, backend was red or running/);
  assert.throws(() => close(s, { ciAnswered: ['root'] }), /backend was red or running/);
  assert.equal(close(s, { ciAnswered: ['root', 'backend'] }).closedAt, LATER);
  // Merged with the first step at work: the steps that look for what to fix are skipped, the short report runs.
  const step = closeOn(deliveredState(), ['userReview', 'qaMatrix', 'shortReport']);
  assert.throws(() => close(step), /not over \(userReview, qaMatrix, shortReport\)/);
  const why = 'not run: merged first';
  let m = step;
  for (const closeStep of [{ step: 'userReview', status: 'skipped', why }, { step: 'qaMatrix', status: 'skipped', why }, { step: 'shortReport', status: 'working' }, { step: 'shortReport', status: 'done' }]) m = applyEvent(m, { event: 'update', closeStep }, { now: LATER });
  assert.deepEqual(validateState(close(m)), []);
  // A stopped run merged nothing: it closes as before.
  const stopped = applyEvent(s, { event: 'update', set: { status: 'stopped' } }, { now: LATER });
  assert.equal(applyEvent(stopped, { event: 'update', set: { closedAt: '$now' } }, { now: LATER }).closedAt, LATER);
});

test('the example of a reopened run is valid, with its FIX part', () => {
  const file = path.join(here, '..', '..', 'templates', 'state-reopened.example.json');
  assert.deepEqual(validateFile(file), []);
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(s.status, 'reopened');
  assert.equal(s.current, 'FIX-1');
  assert.deepEqual(s.reopens[0].parts, ['FIX-1']);
  assert.ok('reopens' in readTemplate() && 'addendum' in readTemplate());
});

test('"he visto esto en la PR" reopens a delivered run with FIX-1 at work, and the redelivery closes it', () => {
  const d = deliveredState();
  const words = 'He visto esto en la PR: el total no redondea';
  const r = applyEvent(d, { event: 'reopen', kind: 'fix', words, person: 'he visto esto en la PR', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, { now: LATER });
  assert.equal(r.status, 'reopened');
  assert.equal(r.current, 'FIX-1');
  const fix = r.parts.find((p) => p.id === 'FIX-1');
  assert.equal(fix.status, 'working');
  assert.deepEqual(fix.startSha, { root: SHA('c') });
  assert.equal(fix.startedAt, null, 'its start goes out after the reopen (D-86)');
  assert.deepEqual(fix.added, { kind: 'fix', at: LATER });
  assert.equal(fix.rows, 0);
  assert.deepEqual(r.reopens, [{ at: LATER, kind: 'fix', words, from: 'delivered', parts: ['FIX-1'], startSha: { root: SHA('c') }, deliveredAt: null }]);
  assert.equal(r.messagesSinceUser, 0);
  assert.deepEqual(validateState(r, { now: new Date(LATER) }), []);
  // Back from a wait, "running" is written "reopened" while the reopening works.
  const w = applyEvent(r, { event: 'update', set: { status: 'waiting', waiting: { kind: 'question', part: 'FIX-1' } } }, { now: LATER });
  const back = applyEvent(w, { event: 'update', person: 'sí', set: { status: 'running', waiting: null } }, { now: LATER });
  assert.equal(back.status, 'reopened');
  // A second correction while FIX-1 works waits after it.
  const two = applyEvent(back, { event: 'reopen', kind: 'fix', words: 'y también esto', addParts: [fixPart(2)] }, { now: LATER });
  assert.equal(two.current, 'FIX-1');
  assert.equal(two.parts.find((p) => p.id === 'FIX-2').status, 'pending');
  assert.equal(two.reopens[1].from, 'reopened');
  // FIX-1 and FIX-2 done, then the redelivery: the reopenings get their deliveredAt.
  let s = applyEvent(two, { event: 'session', part: 'FIX-1', session: { id: 'local_f1', name: 'baton-demo-f1' } }, { now: LATER });
  assert.equal(s.parts.find((p) => p.id === 'FIX-1').startedAt, LATER);
  s = applyEvent(s, { event: 'done', part: 'FIX-1', inventory: INVENTORY, endSha: { root: SHA('d') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: LATER });
  s = applyEvent(s, { event: 'next', part: 'FIX-2', startSha: { root: SHA('d') } }, { now: LATER });
  s = applyEvent(s, { event: 'session', part: 'FIX-2', session: { id: 'local_f2', name: 'baton-demo-f2' } }, { now: LATER });
  s = applyEvent(s, { event: 'done', part: 'FIX-2', inventory: INVENTORY, endSha: { root: SHA('e') }, rounds: 2, reviewerUsage: USAGE(2) }, { now: LATER });
  assert.deepEqual(validateState(s, { now: new Date(LATER) }), []);
  s = applyEvent(s, { event: 'update', set: { status: 'closing', 'closing.phase': 'review' } }, { now: LATER });
  s = applyEvent(s, { event: 'update', set: { status: 'delivered', 'closing.phase': null } }, { now: LATER });
  assert.equal(s.status, 'delivered');
  assert.deepEqual(s.reopens.map((x) => x.deliveredAt), [LATER, LATER]);
  assert.deepEqual(validateState(s, { now: new Date(LATER) }), []);
  // Delivered again, it may be reopened again: FIX-3 is next.
  assert.throws(() => applyEvent(s, { event: 'reopen', kind: 'fix', words: 'otra', startSha: { root: SHA('e') }, addParts: [fixPart(1)] }, { now: LATER }), /FIX-3/);
  assert.equal(applyEvent(s, { event: 'reopen', kind: 'fix', words: 'otra', startSha: { root: SHA('e') }, addParts: [fixPart(3)] }, { now: LATER }).current, 'FIX-3');
});

test('a reopening needs a delivered run not closed, the words, the next FIX number and each repo\'s start', () => {
  const d = deliveredState();
  const ok = { event: 'reopen', kind: 'fix', words: 'x', startSha: { root: SHA('c') }, addParts: [fixPart(1)] };
  assert.throws(() => applyEvent(runningState(), ok, { now: LATER }), /only a run "delivered"/);
  assert.throws(() => applyEvent(applyEvent(d, { event: 'update', set: { closedAt: '$now' } }, { now: LATER }), ok, { now: LATER }), /closed/);
  assert.throws(() => applyEvent(d, { ...ok, words: undefined }, { now: LATER }), /words/);
  assert.throws(() => applyEvent(d, { ...ok, addParts: [fixPart(2)] }, { now: LATER }), /FIX-1/);
  assert.throws(() => applyEvent(d, { ...ok, startSha: undefined }, { now: LATER }), /startSha/);
  assert.throws(() => applyEvent(d, { ...ok, startSha: { backend: SHA('c') } }, { now: LATER }), /each repo/);
  assert.throws(() => applyEvent(d, { ...ok, addParts: [fixPart(1, { repos: [] })] }, { now: LATER }), /repos/);
  assert.throws(() => applyEvent(d, { ...ok, kind: 'other' }, { now: LATER }), /fix or addendum/);
  // While the redelivery is under way, nothing is added to it.
  const r = applyEvent(d, ok, { now: LATER });
  const closing = applyEvent(r, { event: 'update', set: { status: 'closing', 'closing.phase': 'deliver' } }, { now: LATER });
  assert.throws(() => applyEvent(closing, { event: 'reopen', kind: 'fix', words: 'y', addParts: [fixPart(2)] }, { now: LATER }), /under way/);
  // `set` may not write the reopenings nor a part's `added`.
  assert.throws(() => applyEvent(r, { event: 'update', set: { reopens: [] } }, { now: LATER }), /reopens/);
  assert.throws(() => applyEvent(r, { event: 'update', parts: { 'FIX-1': { added: null } } }, { now: LATER }), /added/);
});

test('validate: a reopened run has a reopening open, a delivered one none, and a FIX part says who added it', () => {
  const r = applyEvent(deliveredState(), { event: 'reopen', kind: 'fix', words: 'x', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, { now: LATER });
  const now = { now: new Date(LATER) };
  const a = structuredClone(r);
  a.reopens[0].deliveredAt = LATER;
  assert.ok(validateState(a, now).some((e) => e.startsWith('reopens: a run "reopened"')));
  const b = structuredClone(r);
  b.status = 'delivered';
  assert.ok(validateState(b, now).some((e) => e.includes('not delivered (deliveredAt)')));
  const c = structuredClone(r);
  delete c.parts.find((p) => p.id === 'FIX-1').added;
  assert.ok(validateState(c, now).some((e) => e.startsWith('parts.FIX-1.added')));
  const e = structuredClone(r);
  e.parts.find((p) => p.id === 'FIX-1').id = 'FIX-01';
  assert.ok(validateState(e, now).some((x) => x.startsWith('parts.FIX-01: a correction')));
  const f = structuredClone(r);
  f.reopens[0].words = '';
  assert.ok(validateState(f, now).some((x) => x.startsWith('reopens[0].words')));
});

const LATER2 = '2026-12-04T10:00:00Z';
// The run back in `closing` on its steps, the first one at work (D-94).
const closeOn = (s, steps, now = LATER) => applyEvent(s, { event: 'update', set: { status: 'closing', 'closing.phase': 'steps' }, closeStep: { steps, step: steps[0], status: 'working' } }, { now });
const stepsOf = (s) => s.closing.steps.map((x) => `${x.step}:${x.status}`);

test('the close\'s steps: listed once, then moved one at a time and in order, the phase "steps" on the one at work (D-94)', () => {
  const d = deliveredState();
  const s = closeOn(d, ['userReview', 'shortReport']);
  assert.equal(s.status, 'closing');
  assert.deepEqual(stepsOf(s), ['userReview:working', 'shortReport:pending']);
  assert.deepEqual(s.closing.steps[0], { step: 'userReview', status: 'working', at: LATER, why: null, fix: [] });
  assert.deepEqual(validateState(s, { now: new Date(LATER) }), []);
  // One step advances: userReview done, shortReport at work.
  const next = applyEvent(s, { event: 'update', closeStep: { step: 'userReview', status: 'done' } }, { now: LATER });
  const two = applyEvent(next, { event: 'update', closeStep: { step: 'shortReport', status: 'working' } }, { now: LATER });
  assert.deepEqual(stepsOf(two), ['userReview:done', 'shortReport:working']);
  assert.deepEqual(validateState(two, { now: new Date(LATER) }), []);
  // In a file, the step's end alone is refused, and nothing is written; the end and the next start in one list
  // are one STATE (close.md, "One STATE for a step and the next"; review-9-r1 F-04).
  const file = path.join(tmpDir(), 'state.json');
  fs.writeFileSync(file, JSON.stringify(s));
  assert.throws(() => applyFile(file, { event: 'update', closeStep: { step: 'userReview', status: 'done' } }, { now: new Date(LATER) }), (e) => e.errors.some((x) => x.startsWith('closing.phase: "steps" needs the step at work')));
  assert.deepEqual(stepsOf(JSON.parse(fs.readFileSync(file, 'utf8'))), ['userReview:working', 'shortReport:pending']);
  applyFile(file, [{ event: 'update', closeStep: { step: 'userReview', status: 'done' } }, { event: 'update', closeStep: { step: 'shortReport', status: 'working' }, sent: 1 }], { now: new Date(LATER) });
  assert.deepEqual(stepsOf(JSON.parse(fs.readFileSync(file, 'utf8'))), ['userReview:done', 'shortReport:working']);
  assert.deepEqual(validateFile(file), []);
  // The last one done, the run back to delivered.
  const end = applyEvent(two, { event: 'update', set: { status: 'delivered', 'closing.phase': null }, closeStep: { step: 'shortReport', status: 'done' } }, { now: LATER });
  assert.deepEqual(stepsOf(end), ['userReview:done', 'shortReport:done']);
  assert.deepEqual(validateState(end, { now: new Date(LATER) }), []);
  // The phase left on "steps" at the end (probe P9-a): refused.
  const left = applyEvent(two, { event: 'update', set: { status: 'delivered' }, closeStep: { step: 'shortReport', status: 'done' } }, { now: LATER });
  assert.deepEqual(validateState(left, { now: new Date(LATER) }), ['closing.phase: a delivered run is not on the close\'s steps: its end sets it to null with "delivered"']);
  // Out of order, twice, unknown, skipped without why, listed again, or written by `set`: refused.
  assert.throws(() => applyEvent(s, { event: 'update', closeStep: { step: 'shortReport', status: 'working' } }, { now: LATER }), /userReview comes first/);
  assert.throws(() => applyEvent(s, { event: 'update', closeStep: { step: 'userReview', status: 'working' } }, { now: LATER }), /at work already/);
  assert.throws(() => applyEvent(next, { event: 'update', closeStep: { step: 'shortReport', status: 'done' } }, { now: LATER }), /done once it was at work/);
  assert.throws(() => applyEvent(s, { event: 'update', closeStep: { step: 'userReview', status: 'skipped' } }, { now: LATER }), /says why/);
  assert.throws(() => applyEvent(s, { event: 'update', closeStep: { steps: ['shortReport'] } }, { now: LATER }), /listed once/);
  assert.throws(() => closeOn(d, ['shortReport', 'userReview']), /out of order/);
  assert.throws(() => closeOn(d, ['deliver']), /not a step of the close/);
  assert.throws(() => applyEvent(s, { event: 'update', set: { 'closing.steps': [] } }, { now: LATER }), /closing\.steps/);
  // A step skipped, with its why, lets the next one start.
  const skip = applyEvent(closeOn(d, ['freshReviewPerRepo', 'shortReport']), { event: 'update', closeStep: { step: 'freshReviewPerRepo', status: 'skipped', why: 'no final review ran: delivery branch' } }, { now: LATER });
  assert.equal(skip.closing.steps[0].why, 'no final review ran: delivery branch');
  // validate: the phase "steps" with no step at work, two at work, a step done after one pending.
  const idle = structuredClone(next);
  assert.ok(validateState(idle, { now: new Date(LATER) }).some((e) => e.startsWith('closing.phase: "steps" needs the step at work')));
  const both = structuredClone(s);
  both.closing.steps[1].status = 'working';
  assert.ok(validateState(both, { now: new Date(LATER) }).some((e) => e.startsWith('closing.steps[1]: shortReport is working while userReview')));
  const late = structuredClone(s);
  late.closing.steps[0].status = 'pending';
  late.closing.steps[1].status = 'done';
  assert.ok(validateState(late, { now: new Date(LATER) }).some((e) => e.startsWith('closing.steps[1]: shortReport is done while userReview')));
  const bad = structuredClone(s);
  bad.closing.steps[1] = { step: 'qa', status: 'later' };
  assert.ok(validateState(bad, { now: new Date(LATER) }).some((e) => e.startsWith('closing.steps[1].step')));
  const order = structuredClone(s);
  order.closing.steps.reverse();
  order.closing.steps.forEach((x) => { x.status = 'pending'; });
  order.closing.phase = null;
  assert.ok(validateState(order, { now: new Date(LATER) }).some((e) => e.startsWith('closing.steps[1]: userReview is out of order or twice')));
  const status = structuredClone(s);
  status.closing.steps[1].status = 'later';
  assert.ok(validateState(status, { now: new Date(LATER) }).some((e) => e.startsWith('closing.steps[1].status')));
  const why = structuredClone(skip);
  why.closing.steps[0].why = null;
  assert.ok(validateState(why, { now: new Date(LATER) }).some((e) => e.startsWith('closing.steps[0].why')));
  const after = applyEvent(skip, { event: 'update', closeStep: { step: 'shortReport', status: 'working' } }, { now: LATER });
  assert.deepEqual(validateState(after, { now: new Date(LATER) }), []);
});

test('a close step reopens a run delivered by pr: FIX-1 with "step" in place of the words, the close waits for it (D-94)', () => {
  const d = deliveredState();
  let s = closeOn(d, ['userReview', 'qaMatrix', 'shortReport']);
  // userReview's FIX comes from the person's observations: with their words, never without (critic-9-r1, its note).
  const seen = { event: 'reopen', kind: 'fix', step: 'userReview', startSha: { root: SHA('c') }, addParts: [fixPart(1)] };
  assert.deepEqual(validateState(applyEvent(s, { ...seen, words: 'el botón no guarda' }, { now: LATER }), { now: new Date(LATER) }), []);
  assert.ok(validateState(applyEvent(s, seen, { now: LATER }), { now: new Date(LATER) }).some((e) => e.startsWith('reopens[0].words: userReview\'s FIX')));
  s = applyEvent(s, { event: 'update', closeStep: { step: 'userReview', status: 'done' } }, { now: LATER });
  s = applyEvent(s, { event: 'update', closeStep: { step: 'qaMatrix', status: 'working' }, sent: 1 }, { now: LATER });
  const ok = { event: 'reopen', kind: 'fix', step: 'qaMatrix', startSha: { root: SHA('c') }, addParts: [fixPart(1)] };
  const r = applyEvent(s, ok, { now: LATER });
  assert.equal(r.status, 'reopened');
  assert.equal(r.current, 'FIX-1');
  assert.equal(r.closing.phase, null);
  assert.deepEqual(r.reopens, [{ at: LATER, kind: 'fix', words: null, from: 'closing', step: 'qaMatrix', parts: ['FIX-1'], startSha: { root: SHA('c') }, deliveredAt: null }]);
  assert.deepEqual(r.closing.steps[1], { step: 'qaMatrix', status: 'working', at: LATER, why: null, fix: ['FIX-1'] });
  assert.deepEqual(validateState(r, { now: new Date(LATER) }), []);
  // Only the step at work, only while the close runs it, only as a FIX.
  assert.throws(() => applyEvent(s, { ...ok, step: 'shortReport' }, { now: LATER }), /step at work; shortReport is "pending"/);
  assert.throws(() => applyEvent(d, ok, { now: LATER }), /while the close runs it/);
  assert.throws(() => applyEvent(s, { ...ok, kind: 'addendum', addParts: undefined }, { now: LATER }), /FIX-<n> parts/);
  assert.throws(() => applyEvent(s, { ...ok, step: undefined }, { now: LATER }), /words/);
  // The close waits for FIX-1: its step is not done, and the phase "steps" is refused, until FIX-1 is.
  assert.throws(() => applyEvent(r, { event: 'update', closeStep: { step: 'qaMatrix', status: 'done' } }, { now: LATER }), /waits for FIX-1/);
  const early = applyEvent(r, { event: 'update', set: { status: 'closing', 'closing.phase': 'steps' } }, { now: LATER });
  assert.ok(validateState(early, { now: new Date(LATER) }).some((e) => e.startsWith('closing.phase: "steps" while FIX-1 of qaMatrix is not done')));
  // FIX-1 done, the redelivery to the same pull request, then the close goes on from qaMatrix.
  let f = applyEvent(r, { event: 'session', part: 'FIX-1', session: { id: 'local_f1', name: 'baton-demo-f1' } }, { now: LATER });
  f = applyEvent(f, { event: 'done', part: 'FIX-1', inventory: INVENTORY, endSha: { root: SHA('d') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: LATER });
  f = applyEvent(f, { event: 'update', set: { status: 'delivered', 'closing.phase': null } }, { now: LATER2 });
  assert.equal(f.reopens[0].deliveredAt, LATER2);
  assert.deepEqual(validateState(f, { now: new Date(LATER2) }), []);
  f = applyEvent(f, { event: 'update', set: { status: 'closing', 'closing.phase': 'steps' }, closeStep: { step: 'qaMatrix', status: 'done' } }, { now: LATER2 });
  assert.throws(() => applyEvent(f, { event: 'update', closeStep: { step: 'qaMatrix', status: 'done' } }, { now: LATER2 }), /shortReport comes first/);
  f = applyEvent(f, { event: 'update', closeStep: { step: 'shortReport', status: 'working' } }, { now: LATER2 });
  assert.deepEqual(stepsOf(f), ['userReview:done', 'qaMatrix:done', 'shortReport:working']);
  assert.deepEqual(validateState(f, { now: new Date(LATER2) }), []);
  // validate: a step reopening says its step, a close's step, with words or null.
  const v = structuredClone(r);
  v.reopens[0].step = 'qa';
  v.reopens[0].words = '';
  const errs = validateState(v, { now: new Date(LATER) });
  assert.ok(errs.some((e) => e.startsWith('reopens[0].step: "qa"')));
  assert.ok(errs.some((e) => e.startsWith('reopens[0].words')));
  const k = structuredClone(r);
  k.reopens[0].kind = 'addendum';
  assert.ok(validateState(k, { now: new Date(LATER) }).some((e) => e.startsWith('reopens[0].step: a close step\'s failures are FIX-<n> parts')));
  const w = structuredClone(r);
  w.closing.steps[1].fix = ['FIX-9'];
  assert.ok(validateState(w, { now: new Date(LATER) }).some((e) => e.startsWith('closing.steps[1].fix')));
});

test('a close step before a merge adds FIX-1, and the delivery goes back to step 0 before it merges (D-94)', () => {
  // The last part done, the final review row set, step 0 done: the close runs before step 1 (merge).
  let s = runningState();
  s = applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  s = applyEvent(s, { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW });
  s = applyEvent(s, { event: 'session', part: 'B', session: { id: 'local_b', name: 'baton-demo-b' } }, { now: NOW });
  s = applyEvent(s, { event: 'done', part: 'B', inventory: INVENTORY, endSha: { root: SHA('c') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  s = applyEvent(s, { event: 'update', set: { finalReview: { model: 'opus', effort: 'high', skills: [] }, status: 'closing', 'closing.phase': 'review' } }, { now: NOW });
  const reviewed = (at) => ({ at: '$now', repos: ['root'], rounds: 1, orange: 0, yellow: 0, open: 0, heads: { root: at } });
  s = applyEvent(s, { event: 'update', push: { 'delivery.finalReview': reviewed(SHA('c')) }, set: { status: 'running', 'closing.phase': null } }, { now: NOW });
  s = closeOn(s, ['qaMatrix', 'shortReport']);
  assert.equal(s.delivery.mode ?? null, null, 'nothing delivered yet');
  // qaMatrix fails: FIX-1, added before the merge.
  const r = applyEvent(s, { event: 'reopen', kind: 'fix', step: 'qaMatrix', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, { now: LATER });
  assert.equal(r.status, 'reopened');
  assert.equal(r.reopens[0].from, 'closing');
  assert.deepEqual(validateState(r, { now: new Date(LATER) }), []);
  // Skipped waits for the FIX too, as done does, in the event and in a state written by hand (critic-9-r1 F-01).
  assert.throws(() => applyEvent(r, { event: 'update', closeStep: { step: 'qaMatrix', status: 'skipped', why: 'Skip the step' } }, { now: LATER }), /qaMatrix waits for FIX-1/);
  const byHand = structuredClone(r);
  Object.assign(byHand.closing.steps[0], { status: 'skipped', why: 'Skip the step' });
  assert.ok(validateState(byHand, { now: new Date(LATER) }).includes('closing.steps[0]: qaMatrix is skipped while FIX-1 is not done; the close waits for its FIX'));
  let f = applyEvent(r, { event: 'session', part: 'FIX-1', session: { id: 'local_f1', name: 'baton-demo-f1' } }, { now: LATER });
  f = applyEvent(f, { event: 'done', part: 'FIX-1', inventory: INVENTORY, endSha: { root: SHA('d') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: LATER });
  // Merged without step 0 again: the reopening cannot be delivered.
  const skipped = applyEvent(f, { event: 'update', set: { status: 'delivered', 'delivery.mode': 'merge', 'closing.phase': null } }, { now: LATER2 });
  assert.ok(validateState(skipped, { now: new Date(LATER2) }).some((e) => e.startsWith('reopens[0]: delivered with no final review after the FIX of qaMatrix')));
  // A final review of the same instant counts, whichever of the two times has milliseconds (D-112).
  const sameTime = structuredClone(skipped);
  sameTime.reopens[0].at = '2026-12-04T10:00:00Z';
  sameTime.delivery.finalReview = [{ at: '2026-12-04T10:00:00.000Z' }];
  assert.ok(!validateState(sameTime, { now: new Date(LATER2) }).some((e) => e.startsWith('reopens[0]: delivered with no final review')));
  // ...nor merged with the close not over, whichever way step 0 led there (review-9-r2 F-01).
  assert.ok(validateState(skipped, { now: new Date(LATER2) }).includes('closing.steps: qaMatrix, shortReport not finished, and a merge delivered: with merge the close ends before step 1 merges'));
  const pr = structuredClone(skipped);
  pr.delivery.mode = 'pr';
  assert.ok(!validateState(pr, { now: new Date(LATER2) }).some((e) => e.startsWith('closing.steps:')), 'with pr the close comes after delivered');
  // Step 0 again, from FIX-1's startSha: its final review ends done, then the close goes on, then the merge.
  let g = applyEvent(f, { event: 'update', set: { status: 'closing', 'closing.phase': 'review' } }, { now: LATER2 });
  g = applyEvent(g, { event: 'update', push: { 'delivery.finalReview': reviewed(SHA('d')) }, set: { status: 'running', 'closing.phase': null } }, { now: LATER2 });
  assert.equal(g.status, 'reopened', 'running is reopened while the reopening is open');
  g = applyEvent(g, { event: 'update', set: { status: 'closing', 'closing.phase': 'steps' }, closeStep: { step: 'qaMatrix', status: 'done' } }, { now: LATER2 });
  g = applyEvent(g, { event: 'update', closeStep: { step: 'shortReport', status: 'working' } }, { now: LATER2 });
  // A second step that fails before the merge, with FIX-1's reopening still open: FIX-2 starts at once.
  const again = applyEvent(g, { event: 'reopen', kind: 'fix', step: 'shortReport', startSha: { root: SHA('d') }, addParts: [fixPart(2)] }, { now: LATER2 });
  assert.equal(again.current, 'FIX-2');
  assert.equal(again.parts.find((p) => p.id === 'FIX-2').status, 'working');
  assert.deepEqual(again.reopens.map((x) => [x.step, x.deliveredAt]), [['qaMatrix', null], ['shortReport', null]]);
  assert.deepEqual(validateState(again, { now: new Date(LATER2) }), []);
  g = applyEvent(g, { event: 'update', closeStep: { step: 'shortReport', status: 'done' }, set: { status: 'running', 'closing.phase': null } }, { now: LATER2 });
  g = applyEvent(g, { event: 'update', set: { status: 'delivered', 'delivery.mode': 'merge' } }, { now: LATER2 });
  assert.equal(g.reopens[0].deliveredAt, LATER2);
  assert.deepEqual(validateState(g, { now: new Date(LATER2) }), []);
  // A ci gate asks for step 0 too, with no final review row; a branch delivery does not.
  const ci = structuredClone(skipped);
  ci.finalReview = null;
  ci.repos.root.gates = [{ run: 'npm test', ci: true }];
  assert.ok(validateState(ci, { now: new Date(LATER2) }).some((e) => e.startsWith('reopens[0]: delivered with no final review')));
  const branch = structuredClone(skipped);
  branch.delivery.mode = 'branch';
  assert.deepEqual(validateState(branch, { now: new Date(LATER2) }), []);
});

// A run with an exclusive resource and a pool (D-95): part A uses both and stops at a pause inside it
// before its step A.2; part B uses the pool alone.
function resourceRun({ bUses = ['browser'] } = {}) {
  let s = applyEvent(null, {
    event: 'propose',
    state: {
      run: 'demo', plan: 'docs/plans/demo.md', title: 'Demo', mode: 'normal', workspace: 'worktree', sessions: 'per-part',
      checkout: 'C:/repo', runDir: 'C:/repo/.baton/runs/demo', iteration: 1, gates: [], install: '', reviewRounds: 3,
      coordinator: { sessionId: 'local_coord1', model: 'opus', effort: 'high' },
      repos: { root: { path: 'C:/repo', branch: 'baton/demo', base: 'main', baseSha: null } },
      resources: { 'docker-stack': 'exclusive', browser: ['playwright', 'builtin'] },
      pauseWorker: { model: 'sonnet', effort: 'low' },
      parts: [
        { id: 'A', title: 'One', repos: ['root'], uses: ['docker-stack', 'browser'], pauses: [{ before: 'A.2', text: 'Parada antes de A.2', step: null }], implementer: { model: 'sonnet', effort: 'medium', skills: [] }, reviewer: { model: 'opus', effort: 'high', skills: [] }, critic: null },
        { id: 'B', title: 'Two', repos: ['root'], uses: bUses, implementer: { model: 'opus', effort: 'high', skills: [] }, reviewer: { model: 'opus', effort: 'high', skills: [] }, critic: null },
      ],
    },
  }, { now: '2026-12-03T10:00:00Z' });
  s = applyEvent(s, { event: 'approve', words: 'sí, lanza' }, { now: '2026-12-03T10:01:00Z' });
  s = applyEvent(s, { event: 'launch', part: 'A', startSha: { root: SHA('a') }, set: { workerRunDir: 'C:/repo/.baton/worktrees/w/.baton/runs/demo', 'repos.root.baseSha': SHA('a') } }, { now: '2026-12-03T10:02:00Z' });
  return applyEvent(s, { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' } }, { now: '2026-12-03T10:03:00Z' });
}
const DONE_A = { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) };

test('a part takes the resources it uses at its start, a pool\'s first free item, and the worker takes its own (D-95)', () => {
  const s = resourceRun();
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
  assert.deepEqual(s.locks['docker-stack'], [{ holder: 'A', item: null, at: '2026-12-03T10:02:00Z', lent: null }]);
  assert.deepEqual(s.locks.browser, [{ holder: 'A', item: 'playwright', at: '2026-12-03T10:02:00Z', lent: null }]);
  // The summary and the trace say who holds what, so the start message can name the pool's item.
  assert.deepEqual(summary(s).locks, { 'docker-stack': ['A'], browser: ['A:playwright'] });
  assert.deepEqual(traceLine(s, { event: 'next', part: 'A' }, NOW).locks, { 'docker-stack': ['A'], browser: ['A:playwright'] });
  // The worker takes an exclusive resource no part holds; one a part holds it is lent, never taken.
  assert.throws(() => applyEvent(s, { event: 'update', lock: { take: 'docker-stack', by: 'worker' } }, { now: NOW }), /held by part A.*lend/);
  // A part never takes one by itself: it takes its uses with its start.
  assert.throws(() => applyEvent(s, { event: 'update', lock: { take: 'browser', by: 'A' } }, { now: NOW }), /with its start/);
  assert.throws(() => applyEvent(s, { event: 'update', lock: { take: 'gpu', by: 'worker' } }, { now: NOW }), /"gpu" is not a resource of the run/);
  // A part that uses an exclusive resource another holds does not start: no session waits for one.
  const held = applyEvent(resourceRun({ bUses: ['docker-stack'] }), { event: 'update', parts: { A: { status: 'paused' } } }, { now: NOW });
  assert.throws(() => applyEvent(held, { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW }), /docker-stack is held by part A/);
  // The script writes locks and resources from the events alone.
  assert.throws(() => applyEvent(s, { event: 'update', set: { locks: {} } }, { now: NOW }), /may not set "locks"/);
  assert.throws(() => applyEvent(s, { event: 'update', set: { 'resources.gpu': 'exclusive' } }, { now: NOW }), /may not set "resources.gpu"/);
  // A part's uses are the run's resources, and the run never waits for one.
  const bad = structuredClone(s);
  bad.parts[1].uses = ['gpu'];
  assert.ok(validateState(bad, { now: new Date(NOW) }).some((e) => e.includes('parts.B.uses: "gpu" is not a resource')));
  const waits = structuredClone(s);
  Object.assign(waits, { status: 'waiting', waiting: { kind: 'resource', part: 'A' } });
  assert.ok(validateState(waits, { now: new Date(NOW) }).some((e) => e.includes('"resource" is not used')));
});

test('a part\'s done releases what it holds, and the worker releases what it took when it ends (D-95)', () => {
  const s = resourceRun();
  const done = applyEvent(s, DONE_A, { now: NOW });
  assert.deepEqual(done.locks, {});
  assert.equal(summary(done).locks, undefined);
  // The next part then takes them.
  const next = applyEvent(done, { event: 'next', part: 'B', startSha: { root: SHA('b') }, sent: 1 }, { now: NOW });
  assert.deepEqual(next.locks.browser.map((h) => [h.holder, h.item]), [['B', 'playwright']]);
  // At a pause between parts the worker takes a resource no one holds and releases it when it ends.
  const w = applyEvent(done, { event: 'update', lock: { take: 'docker-stack', by: 'worker' } }, { now: NOW });
  assert.deepEqual(w.locks['docker-stack'], [{ holder: 'worker', item: null, at: NOW, lent: null }]);
  assert.deepEqual(validateState(w, { now: new Date(NOW) }), []);
  // A part does not start while the worker holds what it uses: the worker ends in this chat's turn first.
  const wB = applyEvent(applyEvent(resourceRun({ bUses: ['docker-stack'] }), DONE_A, { now: NOW }), { event: 'update', lock: { take: 'docker-stack', by: 'worker' } }, { now: NOW });
  assert.throws(() => applyEvent(wB, { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW }), /docker-stack is held by the worker/);
  const r = applyEvent(w, { event: 'update', lock: { release: 'docker-stack', by: 'worker' } }, { now: NOW });
  assert.deepEqual(r.locks, {});
  assert.throws(() => applyEvent(r, { event: 'update', lock: { release: 'docker-stack', by: 'worker' } }, { now: NOW }), /worker holds no docker-stack/);
  // A part done that still holds a resource is refused by validate.
  const left = structuredClone(done);
  left.locks = { 'docker-stack': [{ holder: 'A', item: null, at: NOW, lent: null }] };
  assert.ok(validateState(left, { now: new Date(NOW) }).some((e) => e.includes('part A is "done"; a part holds its resources from its start to its done')));
});

test('at a pause inside a part, the part lends the worker what it holds and recovers it before «Go on past» (D-95)', () => {
  const s = resourceRun();
  // The pause escalated: the run waits on A's pause A.2, and the person's answer comes.
  const waiting = applyEvent(s, { event: 'update', set: { status: 'waiting', waiting: { kind: 'pause', part: 'A', inside: 'A.2' } }, wake: true }, { now: NOW });
  const lent = applyEvent(waiting, { event: 'update', lock: { lend: 'docker-stack', from: 'A', pause: 'A.2' } }, { now: NOW });
  assert.deepEqual(lent.locks['docker-stack'][0].lent, { to: 'worker', pause: 'A.2', at: NOW });
  assert.deepEqual(validateState(lent, { now: new Date(NOW) }), []);
  assert.deepEqual(summary(lent).locks['docker-stack'], ['A lent at A.2']);
  // «Go on past» does not go out while the worker has it, nor does the part's done.
  const goOn = { event: 'update', person: 'Go on past A.2', set: { status: 'running', waiting: null }, sent: 1 };
  assert.throws(() => applyEvent(lent, goOn, { now: NOW }), /lent to the worker at pause A\.2: it is recovered/);
  assert.throws(() => applyEvent(lent, DONE_A, { now: NOW }), /recovers it/);
  // Recovered in the same event as the message, it goes out.
  const back = applyEvent(lent, { ...goOn, lock: { recover: 'docker-stack', by: 'A' } }, { now: NOW });
  assert.equal(back.locks['docker-stack'][0].lent, null);
  assert.equal(back.locks['docker-stack'][0].holder, 'A');
  assert.equal(back.messagesSinceUser, 1);
  // Delegated, the run never waits: lend, the worker, then recover and the message.
  const del = applyEvent(s, { event: 'update', lock: [{ lend: 'docker-stack', from: 'A', pause: 'A.2' }, { recover: 'docker-stack', by: 'A' }], sent: 1 }, { now: NOW });
  assert.equal(del.locks['docker-stack'][0].lent, null);
  // Only at a pause inside the part that holds it, and only what it holds.
  assert.throws(() => applyEvent(s, { event: 'update', lock: { lend: 'docker-stack', from: 'A', pause: 'A.9' } }, { now: NOW }), /names a pause inside part A \(A\.2\)/);
  assert.throws(() => applyEvent(s, { event: 'update', lock: { lend: 'docker-stack', from: 'B', pause: 'A.2' } }, { now: NOW }), /part B holds no docker-stack/);
  assert.throws(() => applyEvent(lent, { event: 'update', lock: { lend: 'docker-stack', from: 'A', pause: 'A.2' } }, { now: NOW }), /lent already/);
  assert.throws(() => applyEvent(s, { event: 'update', lock: { recover: 'docker-stack', by: 'A' } }, { now: NOW }), /is not lent/);
  assert.throws(() => applyEvent(lent, { event: 'update', lock: { release: 'docker-stack', by: 'A' } }, { now: NOW }), /recovered first/);
  // A loan the run waits through on anything else is refused: it ends with the worker's answer.
  const other = structuredClone(lent);
  other.waiting = { kind: 'question', part: 'A' };
  assert.ok(validateState(other, { now: new Date(NOW) }).some((e) => e.includes('the worker\'s loan ends with its answer')));
});

test('a pool gives the part and the worker an item each, and refuses one held or one it does not have (D-95)', () => {
  const s = resourceRun();
  // The worker gets the pool's other item, at a pause inside A or anywhere else.
  const w = applyEvent(s, { event: 'update', lock: { take: 'browser', by: 'worker' } }, { now: NOW });
  assert.deepEqual(w.locks.browser.map((h) => [h.holder, h.item]), [['A', 'playwright'], ['worker', 'builtin']]);
  assert.deepEqual(validateState(w, { now: new Date(NOW) }), []);
  assert.deepEqual(summary(w).locks.browser, ['A:playwright', 'worker:builtin']);
  // Taken again, the worker keeps its item.
  assert.deepEqual(applyEvent(w, { event: 'update', lock: { take: 'browser', by: 'worker' } }, { now: NOW }).locks.browser.length, 2);
  // Every item held: none is given twice; at a pause the part lends its own.
  const none = applyEvent(w, DONE_A, { now: NOW });
  const busy = applyEvent(applyEvent(none, { event: 'update', lock: { release: 'browser', by: 'worker' } }, { now: NOW }), { event: 'next', part: 'B', startSha: { root: SHA('b') }, items: { browser: 'builtin' } }, { now: NOW });
  assert.deepEqual(busy.locks.browser.map((h) => [h.holder, h.item]), [['B', 'builtin']]);
  assert.throws(() => applyEvent(busy, { event: 'update', lock: { take: 'browser', by: 'worker', item: 'builtin' } }, { now: NOW }), /builtin is held by part B/);
  const full = applyEvent(busy, { event: 'update', lock: { take: 'browser', by: 'worker' } }, { now: NOW });
  assert.deepEqual(full.locks.browser.map((h) => h.item), ['builtin', 'playwright']);
  // Both items held, a third holder gets none.
  const fullA = applyEvent(s, { event: 'update', lock: { take: 'browser', by: 'worker' } }, { now: NOW });
  const noItem = structuredClone(fullA);
  noItem.locks.browser[1].holder = 'B';
  noItem.parts[1].status = 'working';
  assert.throws(() => applyEvent(noItem, { event: 'update', lock: { take: 'browser', by: 'worker' } }, { now: NOW }), /every item of pool browser \(playwright, builtin\) is held/);
  assert.throws(() => applyEvent(busy, { event: 'update', lock: { take: 'browser', by: 'worker', item: 'firefox' } }, { now: NOW }), /"firefox" is not an item of pool browser/);
  // The pool's items in validate: one of its own, never two holders on one.
  const twice = structuredClone(busy);
  twice.locks.browser.push({ holder: 'worker', item: 'builtin', at: NOW, lent: null });
  assert.ok(validateState(twice, { now: new Date(NOW) }).some((e) => e.includes('builtin is held twice')));
  const exclusiveTwo = structuredClone(s);
  exclusiveTwo.locks['docker-stack'].push({ holder: 'worker', item: null, at: NOW, lent: null });
  assert.ok(validateState(exclusiveTwo, { now: new Date(NOW) }).some((e) => e.includes('an exclusive resource has one holder; it has 2')));
  // `items` names an item for a pool the part uses, at its start.
  assert.throws(() => applyEvent(none, { event: 'next', part: 'B', startSha: { root: SHA('b') }, items: { 'docker-stack': 'x' } }, { now: NOW }), /part B does not use docker-stack/);
});

test('resources and locks: the proposal\'s, a FIX\'s take at its reopen, and every shape validate checks (D-95)', () => {
  // A proposal without resources has none, and a proposal never carries a holder.
  const p = proposedState();
  assert.deepEqual(p.resources, {});
  assert.deepEqual(p.locks, {});
  const again = applyEvent(p, { event: 'propose', state: { ...structuredClone(p), locks: { x: [{ holder: 'A', item: null, at: NOW, lent: null }] } } }, { now: NOW });
  assert.deepEqual(again.locks, {});
  // A state with no resources (before 0.5): nothing to take or lend, and no pool item to name.
  const r0 = runningState();
  assert.throws(() => applyEvent(r0, { event: 'update', lock: { take: 'docker-stack', by: 'worker' } }, { now: NOW }), /"docker-stack" is not a resource of the run \(none/);
  const r0old = structuredClone(r0);
  delete r0old.resources;
  assert.throws(() => applyEvent(r0old, { event: 'update', lock: { take: 'docker-stack', by: 'worker' } }, { now: NOW }), /this run has no resources/);
  assert.throws(() => applyEvent(applyEvent(r0old, DONE_A, { now: NOW }), { event: 'next', part: 'B', startSha: { root: SHA('b') }, items: { browser: 'builtin' } }, { now: NOW }), /this run has no resources/);
  // A FIX that uses a resource takes it at the reopen that starts it.
  let s = applyEvent(resourceRun(), DONE_A, { now: NOW });
  s = applyEvent(s, { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW });
  s = applyEvent(s, { event: 'session', part: 'B', session: { id: 'local_b', name: 'baton-demo-b' } }, { now: NOW });
  s = applyEvent(s, { event: 'done', part: 'B', inventory: INVENTORY, endSha: { root: SHA('c') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  s = applyEvent(s, { event: 'update', set: { status: 'delivered', 'delivery.mode': 'pr' } }, { now: NOW });
  const fix = applyEvent(s, { event: 'reopen', kind: 'fix', words: 'he visto esto', person: 'he visto esto', startSha: { root: SHA('c') }, addParts: [fixPart(1, { uses: ['docker-stack'] })] }, { now: LATER });
  assert.deepEqual(fix.locks['docker-stack'].map((h) => h.holder), ['FIX-1']);
  // An exclusive resource names no item; a holder that is taken again keeps its own.
  assert.throws(() => applyEvent(applyEvent(resourceRun(), DONE_A, { now: NOW }), { event: 'update', lock: { take: 'docker-stack', by: 'worker', item: 'x' } }, { now: NOW }), /exclusive, with no items/);
  const w = applyEvent(resourceRun(), { event: 'update', lock: { take: 'browser', by: 'worker' } }, { now: NOW });
  assert.throws(() => applyEvent(w, { event: 'update', lock: { take: 'browser', by: 'worker', item: 'playwright' } }, { now: NOW }), /holds browser's item builtin already/);
  // One verb per entry, and only the part at work lends.
  assert.throws(() => applyEvent(w, { event: 'update', lock: { take: 'browser', release: 'browser', by: 'worker' } }, { now: NOW }), /one of \{ take/);
  const pausedA = applyEvent(resourceRun(), { event: 'update', parts: { A: { status: 'paused' } } }, { now: NOW });
  assert.throws(() => applyEvent(pausedA, { event: 'update', lock: { lend: 'docker-stack', from: 'A', pause: 'A.2' } }, { now: NOW }), /not the part at work/);
  // validate: each shape.
  const base = resourceRun();
  const errs = (mut) => { const x = structuredClone(base); mut(x); return validateState(x, { now: new Date(NOW) }); };
  const has = (mut, text) => assert.ok(errs(mut).some((e) => e.includes(text)), text);
  has((x) => { x.resources.browser = ['a', 'a']; }, 'resources.browser: "exclusive", or a pool');
  has((x) => { x.parts[0].uses = ['browser', 'browser']; }, 'parts.A.uses: a resource named twice');
  has((x) => { x.locks = 'x'; }, 'locks: { "<resource>"');
  has((x) => { x.locks.browser = 'A'; }, 'locks.browser: the list of its holders');
  has((x) => { x.locks.gpu = [{ holder: 'A', item: null, at: NOW, lent: null }]; }, 'locks.gpu: "gpu" is not a resource of the run');
  has((x) => { x.locks.browser.push({ holder: 'A', item: 'builtin', at: NOW, lent: null }); }, 'A holds browser twice');
  has((x) => { x.locks.browser[0].holder = 'Z'; }, '"Z" is neither a part nor "worker"');
  has((x) => { x.parts[0].uses = ['browser']; }, 'part A does not use docker-stack');
  has((x) => { x.locks['docker-stack'][0].item = 'x'; }, 'an exclusive resource has no item');
  has((x) => { x.locks.browser[0].item = 'firefox'; }, "one of pool browser's items");
  has((x) => { x.locks.browser.push({ holder: 'worker', item: 'builtin', at: NOW, lent: { to: 'worker', pause: 'A.2', at: NOW } }); }, 'only a part lends what it holds');
  has((x) => { x.locks['docker-stack'][0].lent = { to: 'someone', pause: 'A.2', at: NOW }; }, '.lent: { to: "worker", pause, at }');
  has((x) => { x.locks['docker-stack'][0].lent = { to: 'worker', pause: 'A.9', at: NOW }; }, '"A.9" is not a pause inside part A');
  has((x) => { x.locks['docker-stack'][0].lent = { to: 'worker', pause: 'A.2', at: NOW }; x.parts[0].status = 'paused'; }, 'lent while part A is the part at work');
  has((x) => { x.locks['docker-stack'][0].lent = { to: 'worker', pause: 'A.2', at: NOW }; Object.assign(x, { status: 'paused', paused: { at: NOW, from: 'local_coord1', parts: ['A'] } }); }, 'a run "paused" lends nothing');
  // With the worker's answer awaited the loan lasts: a pause of the run, or another question, may come meanwhile (D-114).
  const lent = (x) => { x.locks['docker-stack'][0].lent = { to: 'worker', pause: 'A.2', at: NOW }; x.pauseWorker.call = { id: 'w1', at: NOW, part: 'A', for: 'the pause A.2' }; };
  const loan = (mut) => errs((x) => { lent(x); mut(x); }).filter((e) => e.includes('.lent'));
  assert.deepEqual(loan((x) => { x.status = 'paused'; x.parts[0].status = 'paused'; }), []);
  assert.deepEqual(loan((x) => { x.status = 'waiting'; x.waiting = { kind: 'question', part: 'A', push: NOW }; }), []);
  for (const [mut, why] of [[(x) => { x.status = 'stopped'; }, 'a run "stopped" lends nothing'], [(x) => { x.parts[0].status = 'paused'; }, 'lent while part A is the part at work'], [(x) => { x.status = 'paused'; x.pauseWorker.call = null; }, 'a run "paused" lends nothing']]) assert.ok(loan(mut).some((e) => e.includes(why)), why);
});

test('--addendum: the sheet\'s parts proposed on a delivered run, approved alone, then added to the same run', () => {
  const d = deliveredState();
  const sheetParts = [
    { id: 'C', title: 'Three', repos: ['root'], implementer: { model: 'sonnet', effort: 'medium', skills: [] }, reviewer: { model: 'opus', effort: 'high', skills: [] }, critic: null },
    { id: 'D', title: 'Four', repos: ['root'], pauseBefore: true, implementer: { model: 'sonnet', effort: 'medium', skills: [] }, reviewer: { model: 'opus', effort: 'high', skills: [] }, critic: null },
  ];
  // Without the yes, no part is added.
  const p = applyEvent(d, { event: 'addendum', sheet: 'docs/plans/demo-addendum.md', hash: SHA('f'), addParts: sheetParts, person: '/baton:run --addendum' }, { now: LATER });
  assert.equal(p.status, 'delivered');
  assert.equal(p.parts.length, 2);
  assert.equal(p.addendum.revisions, 1);
  assert.deepEqual(validateState(p, { now: new Date(LATER) }), []);
  assert.throws(() => applyEvent(p, { event: 'reopen', kind: 'addendum', words: 'sí', startSha: { root: SHA('c') } }, { now: LATER }), /approved addendum/);
  const revised = applyEvent(p, { event: 'addendum', sheet: 'docs/plans/demo-addendum.md', addParts: sheetParts }, { now: LATER });
  assert.equal(revised.addendum.revisions, 2);
  // The yes, alone (47).
  assert.throws(() => applyEvent(p, { event: 'addendum', words: 'sí', set: { archiveSessions: true } }, { now: LATER }), /alone/);
  const yes = applyEvent(p, { event: 'addendum', words: 'Sí, añade estas partes' }, { now: LATER });
  assert.equal(yes.addendum.approvedAt, LATER);
  assert.equal(yes.presses.at(-1).what, 'approve addendum');
  assert.throws(() => applyEvent(yes, { event: 'addendum', sheet: 'x.md', addParts: sheetParts }, { now: LATER }), /approved already/);
  // The launch: same run, same branch, C at work, D pending with its pause, the addendum moved into the reopening.
  const r = applyEvent(yes, { event: 'reopen', kind: 'addendum', words: 'Sí, añade estas partes', startSha: { root: SHA('c') } }, { now: LATER });
  assert.equal(r.status, 'reopened');
  assert.equal(r.current, 'C');
  assert.equal(r.repos.root.branch, d.repos.root.branch);
  assert.deepEqual(r.parts.map((x) => [x.id, x.status]), [['A', 'done'], ['B', 'done'], ['C', 'working'], ['D', 'pending']]);
  assert.equal(r.parts[3].pauseBefore, true);
  assert.equal(r.addendum, null);
  assert.equal(r.reopens[0].sheet, 'docs/plans/demo-addendum.md');
  assert.equal(r.reopens[0].approvedAt, LATER);
  assert.deepEqual(validateState(r, { now: new Date(LATER) }), []);
  // Ids the run has, FIX ids, and a run not delivered are refused.
  const clash = structuredClone(p);
  clash.addendum.parts[0].id = 'A';
  assert.ok(validateState(clash, { now: new Date(LATER) }).some((e) => e.startsWith('addendum.parts.A')));
  assert.throws(() => applyEvent(runningState(), { event: 'addendum', sheet: 'x.md', addParts: sheetParts }, { now: LATER }), /delivered/);
  assert.throws(() => applyEvent(r, { event: 'reopen', kind: 'addendum', words: 'otra' }, { now: LATER }), /only a FIX/);
});

test('an addendum left pending does not block a FIX: it waits for the redelivery, then is approved or launched (review r1 of part 10, F-01)', () => {
  const sheetParts = [{ id: 'C', title: 'Three', repos: ['root'], implementer: { model: 'sonnet', effort: 'medium', skills: [] }, reviewer: { model: 'opus', effort: 'high', skills: [] }, critic: null }];
  const EARLY = '2026-12-04T08:00:00Z';
  const LAST = '2026-12-04T10:00:00Z';
  const fixEv = { event: 'reopen', kind: 'fix', words: 'He visto esto en la PR: y', startSha: { root: SHA('c') }, addParts: [fixPart(1)], part: 'FIX-1', rows: 1 };
  const proposed = applyEvent(deliveredState(), { event: 'addendum', sheet: 'docs/plans/add.md', addParts: sheetParts }, { now: EARLY });
  for (const pending of [proposed, applyEvent(proposed, { event: 'addendum', words: 'sí' }, { now: EARLY })]) {
    const r = applyEvent(pending, fixEv, { now: LATER });
    assert.equal(r.status, 'reopened');
    assert.deepEqual(r.addendum, pending.addendum);
    assert.deepEqual(validateState(r, { now: new Date(LAST) }), []);
    // While the FIX works, the addendum may be neither proposed again nor approved.
    assert.throws(() => applyEvent(r, { event: 'addendum', words: 'sí' }, { now: LAST }), /delivered/);
    let s = applyEvent(r, { event: 'session', part: 'FIX-1', session: { id: 'local_f1', name: 'baton-demo-f1' } }, { now: LAST });
    s = applyEvent(s, { event: 'done', part: 'FIX-1', inventory: INVENTORY, endSha: { root: SHA('d') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: LAST });
    s = applyEvent(s, { event: 'update', set: { status: 'delivered' } }, { now: LAST });
    if (!s.addendum.approvedAt) s = applyEvent(s, { event: 'addendum', words: 'sí, ahora' }, { now: LAST });
    const launched = applyEvent(s, { event: 'reopen', kind: 'addendum', words: 'sí', startSha: { root: SHA('d') } }, { now: LAST });
    assert.equal(launched.current, 'C');
    assert.deepEqual(validateState(launched, { now: new Date(LAST) }), []);
  }
  // Written by hand while a reopening works, it is refused.
  const late = applyEvent(proposed, fixEv, { now: LATER });
  late.addendum.proposedAt = LAST;
  assert.ok(validateState(late, { now: new Date(LAST) }).some((e) => e.startsWith('addendum: proposed or approved while')));
  // Times are compared as times: the same instant without milliseconds is not after the reopening (D-112).
  Object.assign(late.reopens.at(-1), { at: '2026-12-04T10:00:00.000Z' });
  late.addendum.proposedAt = '2026-12-04T10:00:00Z';
  assert.ok(!validateState(late, { now: new Date(LAST) }).some((e) => e.startsWith('addendum: proposed or approved while')));
});

// ---------------------------------------------------------------- 0.5: presses, turns, startedAt, reviewer_usage (D-86)

const T0 = '2026-12-03T09:59:00Z';
const T1 = '2026-12-03T10:00:30Z';
const T2 = '2026-12-03T10:04:00Z';

test('the proposal and the launch go to coordinatorEvents, never to presses, and mark a 0.5 state (D-86)', () => {
  let s = applyEvent(null, { event: 'propose', person: '/baton:run docs/plans/demo.md', trace: { origin: 'person', turn: T0 }, state: proposedState() }, { now: '2026-12-03T10:00:00Z' });
  assert.deepEqual(s.coordinatorEvents, [{ at: '2026-12-03T10:00:00Z', what: 'proposal', turn: T0 }]);
  assert.deepEqual(s.presses, [{ at: '2026-12-03T10:00:00Z', what: '/baton:run docs/plans/demo.md', turn: T0 }]);
  s = applyEvent(s, { event: 'approve', words: 'sí, lanza', trace: { origin: 'person', turn: T1 } }, { now: '2026-12-03T10:01:00Z' });
  s = applyEvent(s, { event: 'launch', part: 'A', startSha: { root: SHA('a') }, set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') }, trace: { origin: 'person', turn: T1 } }, { now: '2026-12-03T10:02:00Z' });
  assert.deepEqual(s.presses.map((p) => [p.what, p.turn]), [['/baton:run docs/plans/demo.md', T0], ['approve', T1]]);
  assert.deepEqual(s.coordinatorEvents.map((e) => [e.what, e.turn]), [['proposal', T0], ['launch', T1]]);
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
  // `set`, `push` and `update` may not write them.
  for (const k of ['coordinatorEvents', 'presses']) assert.throws(() => applyEvent(s, { event: 'update', set: { [k]: [] } }, { now: NOW }), /may not set/);
  // A proposal of 0.4 proposed again moves its own entries out of presses.
  const old = structuredClone(s);
  delete old.coordinatorEvents;
  old.status = 'proposed';
  old.proposal.approvedAt = null;
  old.presses = [{ at: '2026-12-03T09:00:00Z', what: 'proposal' }, { at: '2026-12-03T09:30:00Z', what: 'change: B a opus' }];
  const again = applyEvent(old, { event: 'propose', person: 'change', state: proposedState() }, { now: NOW });
  assert.deepEqual(again.presses.map((p) => p.what), ['change: B a opus', 'change']);
  assert.deepEqual(again.coordinatorEvents.map((e) => e.what), ['proposal', 'proposal']);
});

test('a turn of the person leaves exactly one presses entry: its first event carries person or words (D-86)', () => {
  let s = runningState();
  // A first event of the person's turn without person or words is refused; without its turn, too.
  assert.throws(() => applyEvent(s, { event: 'update', set: { archiveSessions: false }, trace: { origin: 'person', turn: T2 } }, { now: NOW }), /no presses entry yet/);
  assert.throws(() => applyEvent(s, { event: 'update', person: 'sigue', trace: { origin: 'person' } }, { now: NOW }), /trace\.turn/);
  assert.throws(() => applyEvent(s, { event: 'update', person: 'sigue', trace: { origin: 'person', turn: '2099-01-01T00:00:00Z' } }, { now: NOW }), /future/);
  assert.throws(() => applyEvent(s, { event: 'update', person: 'sigue', trace: { origin: 'person', turn: 'turn-1' } }, { now: NOW }), /turn's id/);
  const before = s.presses.length;
  s = applyEvent(s, { event: 'update', person: 'no archives', set: { archiveSessions: false }, trace: { origin: 'person', turn: T2 } }, { now: NOW });
  assert.equal(s.presses.length, before + 1);
  // A second event of the same turn without person passes and adds nothing; with person, it adds no second entry.
  s = applyEvent(s, { event: 'update', sent: 1, trace: { origin: 'person', turn: T2 } }, { now: NOW });
  s = applyEvent(s, { event: 'update', person: 'no archives', trace: { origin: 'person', turn: T2 } }, { now: NOW });
  assert.equal(s.presses.length, before + 1);
  assert.deepEqual(s.presses.at(-1), { at: NOW, what: 'no archives', turn: T2 });
  // Another session's turn end is no turn of the person.
  s = applyEvent(s, { event: 'update', wake: true, trace: { origin: 'session' } }, { now: NOW });
  assert.equal(s.presses.length, before + 1);
  // An approve with words is the first event of its turn, and writes the entry itself.
  let p = proposedState();
  p = applyEvent(p, { event: 'approve', words: 'sí, lanza', trace: { origin: 'person', turn: T1 } }, { now: '2026-12-03T10:01:00Z' });
  assert.deepEqual(p.presses.at(-1), { at: '2026-12-03T10:01:00Z', what: 'approve', turn: T1 });
  // A reopen's words are the report, not a press: its turn opens with the update that carries person.
  const d = deliveredState();
  const fix = { event: 'reopen', kind: 'fix', words: 'He visto esto en la PR', startSha: { root: SHA('c') }, addParts: [fixPart(1)], trace: { origin: 'person', turn: T2 } };
  assert.throws(() => applyEvent(d, fix, { now: LATER }), /no presses entry yet/);
  const opened = applyEvent(d, { event: 'update', person: 'he visto esto en la PR', trace: { origin: 'person', turn: T2 } }, { now: LATER });
  assert.equal(applyEvent(opened, fix, { now: LATER }).presses.length, opened.presses.length);
  // A state of 0.4 (no coordinatorEvents) keeps its rules: no turn asked.
  const old = structuredClone(runningState());
  delete old.coordinatorEvents;
  assert.doesNotThrow(() => applyEvent(old, { event: 'update', sent: 1, trace: { origin: 'person' } }, { now: NOW }));
  // The trace line names the turn.
  const dir = tmpDir();
  const file = path.join(dir, 'state.json');
  fs.writeFileSync(file, JSON.stringify(runningState()));
  applyFile(file, [{ event: 'update', person: 'sigue', trace: { origin: 'person', turn: T2 } }, { event: 'update', sent: 1, trace: { origin: 'person', turn: T2 } }], { now: new Date(NOW) });
  const lines = fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => [l.origin, l.turn, l.counters.presses]), [['person', T2, 2], ['person', T2, 2]]);
});

test('a session opened ahead keeps who opened it and when, and its part starts with the start message (openAhead, D-92)', () => {
  // With no openAhead in the profile, 4; the profile's own as it is, 0 and 7 too; none with one session for the plan (D-114).
  assert.equal(proposedState().openAhead, 4);
  const asks = (openAhead, sessions) => applyEvent(null, { event: 'propose', state: { ...structuredClone(proposedState()), openAhead, sessions, status: undefined } }, { now: NOW });
  assert.deepEqual([undefined, null, 0, 2, 7].map((n) => asks(n, 'per-part').openAhead), [4, 4, 0, 2, 7]);
  assert.deepEqual([undefined, 7].map((n) => asks(n, 'per-plan').openAhead), [0, 0]);
  assert.equal(applyEvent(asks(7, 'per-part'), { event: 'revise', set: { sessions: 'per-plan' } }, { now: NOW }).openAhead, 0);
  const three = (openAhead, sessions = 'per-part') => {
    const base = proposedState();
    const parts = [...base.parts.map((p) => ({ id: p.id, title: p.title, repos: p.repos, implementer: p.implementer, reviewer: p.reviewer, critic: null })),
      { id: 'C', title: 'Three', repos: ['root'], implementer: { model: 'opus', effort: 'xhigh', skills: [] }, reviewer: { model: 'opus', effort: 'high', skills: [] }, critic: null }];
    let s = applyEvent(null, { event: 'propose', state: { ...structuredClone(base), parts, openAhead, sessions, status: undefined } }, { now: '2026-12-03T10:00:00Z' });
    s = applyEvent(s, { event: 'approve', words: 'sí, lanza' }, { now: '2026-12-03T10:01:00Z' });
    return applyEvent(s, { event: 'launch', part: 'A', startSha: { root: SHA('a') }, set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') } }, { now: '2026-12-03T10:02:00Z' });
  };
  // A list of events, applied in order as applyFile does with one STATE.
  const all = (state, list, opts) => list.reduce((st, ev) => applyEvent(st, ev, opts), state);
  // The launch: A's session, then B's opened ahead, in one list, as batch 9 writes them.
  const coord = { sessionId: 'local_coord1', model: 'opus', effort: 'high' };
  let s = all(three(1), [
    { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, sent: 1, coordinator: coord, trace: { start: 'start_session' } },
    { event: 'session', part: 'B', session: { id: 'local_b', name: 'baton-demo-b' }, ahead: true, sent: 1, coordinator: coord, trace: { start: 'start_session' } },
  ], { now: '2026-12-03T10:03:00Z' });
  const b = s.parts.find((p) => p.id === 'B');
  assert.equal(b.status, 'pending');
  assert.equal(b.startedAt, null, 'a session event on a pending part leaves startedAt null');
  assert.equal(b.session.openedBy, 'local_coord1');
  assert.equal(b.session.openedAt, '2026-12-03T10:03:00Z');
  assert.equal(s.parts[0].session.openedBy, undefined, 'a session started for its part is not one opened ahead');
  assert.equal(s.messagesSinceUser, 2);
  assert.deepEqual(validateState(s, { now: new Date('2026-12-03T10:03:00Z') }), []);
  // More than openAhead, a part at work, a per-plan run, openAhead 0, ahead not true: refused.
  assert.throws(() => applyEvent(s, { event: 'session', part: 'C', session: { id: 'local_c' }, ahead: true }, { now: NOW }), /openAhead is 1/);
  assert.throws(() => applyEvent(s, { event: 'session', part: 'A', session: { id: 'local_a' }, ahead: true }, { now: NOW }), /only for a part "pending"/);
  assert.throws(() => applyEvent(three(0), { event: 'session', part: 'B', session: { id: 'local_b' }, ahead: true }, { now: NOW }), /openAhead above 0/);
  assert.throws(() => applyEvent(three(0, 'per-plan'), { event: 'session', part: 'B', session: { id: 'local_b' }, ahead: true }, { now: NOW }), /per-plan/);
  assert.throws(() => applyEvent(s, { event: 'session', part: 'C', session: { id: 'local_c' }, ahead: 'yes' }, { now: NOW }), /"ahead" is true/);
  assert.throws(() => applyEvent(three(2), { event: 'session', part: 'C', session: { id: '' }, ahead: true }, { now: NOW }), /has its id/);
  const nobody = three(2);
  delete nobody.coordinator;
  assert.throws(() => applyEvent(nobody, { event: 'session', part: 'C', session: { id: 'local_c' }, ahead: true }, { now: NOW }), /names the chat that opened it/);
  // The chat that opened it is the event's coordinator, else the state's.
  const other = applyEvent(three(2), { event: 'session', part: 'C', session: { id: 'local_c', name: 'baton-demo-c' }, ahead: true, coordinator: { sessionId: 'local_coord2', model: 'opus', effort: 'high' } }, { now: NOW });
  assert.equal(other.parts[2].session.openedBy, 'local_coord2');
  assert.equal(applyEvent(three(2), { event: 'session', part: 'C', session: { id: 'local_c' }, ahead: true }, { now: NOW }).parts[2].session.openedBy, 'local_coord1');
  // Its part starts by the start message: the next with the message counted sets startedAt then.
  s = applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: '2026-12-03T11:00:00Z' });
  const sent = applyEvent(s, { event: 'next', part: 'B', startSha: { root: SHA('b') }, sent: 1, trace: { start: 'message' } }, { now: NOW });
  assert.equal(sent.parts[1].startedAt, NOW, 'the start message sets it, not the session event of the launch');
  assert.equal(sent.parts[1].session.openedBy, 'local_coord1');
  assert.deepEqual(validateState(sent, { now: new Date(NOW) }), []);
  // Another chat took the run: its session is stopped, and a new one replaces it, without openedBy.
  const replaced = all(s, [
    { event: 'next', part: 'B', startSha: { root: SHA('b') }, trace: { start: 'start_session' } },
    { event: 'session', part: 'B', session: { id: 'local_b2', name: 'baton-demo-b' }, sent: 1, coordinator: { sessionId: 'local_coord2', model: 'opus', effort: 'high' }, trace: { start: 'start_session' } },
  ], { now: NOW });
  assert.equal(replaced.parts[1].session.openedBy, undefined);
  assert.deepEqual(replaced.parts[1].replacedSessions, ['local_b']);
  assert.equal(replaced.parts[1].startedAt, NOW);
  // validate: openAhead any count, none in a per-plan run; openedBy and openedAt together.
  const bad = structuredClone(s);
  for (const n of [0, 4, 7]) assert.deepEqual(validateState({ ...bad, openAhead: n }, { now: new Date(NOW) }), [], String(n));
  for (const n of [-1, 1.5, '4']) assert.match(validateState({ ...bad, openAhead: n }, { now: new Date(NOW) }).join('\n'), /openAhead: .*a count; 0 opens none/, String(n));
  bad.openAhead = 1;
  bad.sessions = 'per-plan';
  assert.match(validateState(bad, { now: new Date(NOW) }).join('\n'), /per-plan run has one session/);
  const half = structuredClone(s);
  delete half.parts[1].session.openedAt;
  assert.match(validateState(half, { now: new Date(NOW) }).join('\n'), /session\.openedAt/);
  const nobodyOpened = structuredClone(s);
  delete nobodyOpened.parts[1].session.openedBy;
  assert.match(validateState(nobodyOpened, { now: new Date(NOW) }).join('\n'), /session\.openedBy/);
});

test('startedAt is the moment a part\'s start goes out: session, card, message or subagent (D-86)', () => {
  // The launch and a reopen write no startedAt, and the state is valid without it.
  const launched = launchedState();
  assert.equal(launched.parts[0].startedAt, null);
  assert.deepEqual(validateState(launched, { now: new Date(NOW) }), []);
  const reopened = applyEvent(deliveredState(), { event: 'reopen', kind: 'fix', words: 'x', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, { now: LATER });
  assert.equal(reopened.parts.find((p) => p.id === 'FIX-1').startedAt, null);
  assert.deepEqual(validateState(reopened, { now: new Date(LATER) }), []);
  // The session event after start_session sets it; a later session (a replacement) keeps it.
  let s = applyEvent(launched, { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' } }, { now: '2026-12-03T10:03:00Z' });
  assert.equal(s.parts[0].startedAt, '2026-12-03T10:03:00Z');
  s = applyEvent(s, { event: 'session', part: 'A', session: { id: 'local_a2', name: 'baton-demo-a' } }, { now: NOW });
  assert.equal(s.parts[0].startedAt, '2026-12-03T10:03:00Z');
  // A session on a part not at work (a session opened ahead) leaves it null.
  assert.equal(applyEvent(launched, { event: 'session', part: 'B', session: { id: 'local_b', name: 'baton-demo-b' } }, { now: NOW }).parts[1].startedAt, null);
  // A card: its session is adopted at its first event, with get_session's creation time.
  const card = applyEvent(launched, { event: 'session', part: 'A', session: { id: null, name: 'baton-demo-a' }, trace: { start: 'card' } }, { now: '2026-12-03T10:03:00Z' });
  assert.equal(card.parts[0].startedAt, null, 'a card not started yet has no start');
  const adopted = applyEvent(card, { event: 'session', part: 'A', session: { id: 'local_card', name: 'baton-demo-a' }, createdAt: '2026-12-03T10:40:00Z' }, { now: NOW });
  assert.equal(adopted.parts[0].startedAt, '2026-12-03T10:40:00Z');
  assert.throws(() => applyEvent(card, { event: 'session', part: 'A', session: { id: 'local_card' }, createdAt: '2099-01-01T00:00:00Z' }, { now: NOW }), /future/);
  assert.throws(() => applyEvent(card, { event: 'session', part: 'A', session: { id: 'local_card' }, createdAt: '2026-12-03T09:00:00Z' }, { now: NOW }), /before the table's approval/);
  assert.throws(() => applyEvent(card, { event: 'session', part: 'A', session: { id: 'local_card' }, createdAt: 'ayer' }, { now: NOW }), /creation time/);
  // next: a part without a session waits for its session event; a subagent's start sets it.
  const done = applyEvent(runningState(), { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  assert.equal(applyEvent(done, { event: 'next', part: 'B', startSha: { root: SHA('b') }, trace: { start: 'start_session' } }, { now: NOW }).parts[1].startedAt, null);
  assert.equal(applyEvent(done, { event: 'next', part: 'B', startSha: { root: SHA('b') }, trace: { start: 'subagent' } }, { now: NOW }).parts[1].startedAt, NOW);
  // A per-plan run: the next part goes to the same session by message, and starts with the next.
  let pp = applyEvent(proposedState(), { event: 'revise', set: { sessions: 'per-plan' } }, { now: '2026-12-03T10:00:10Z' });
  pp = applyEvent(pp, { event: 'approve', words: 'sí' }, { now: '2026-12-03T10:01:00Z' });
  pp = applyEvent(pp, { event: 'launch', part: 'A', startSha: { root: SHA('a') }, set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') } }, { now: '2026-12-03T10:02:00Z' });
  pp = applyEvent(pp, { event: 'session', part: 'A', session: { id: 'local_one', name: 'baton-demo-a' } }, { now: '2026-12-03T10:03:00Z' });
  assert.equal(pp.parts[1].startedAt, null, 'B shares the session, but has not started');
  pp = applyEvent(pp, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  pp = applyEvent(pp, { event: 'next', part: 'B', startSha: { root: SHA('b') }, sent: 1, trace: { start: 'message' } }, { now: NOW });
  assert.equal(pp.parts[1].startedAt, NOW);
  assert.deepEqual(validateState(pp, { now: new Date(NOW) }), []);
  // The plan's session gone: the next part starts in a new session (a card here). A next that names
  // that start sets nothing, before or after the replacement's session with id null; the card's
  // adoption sets startedAt to its creation time (critic-1-r1, F-01).
  let lost = applyEvent(proposedState(), { event: 'revise', set: { sessions: 'per-plan' } }, { now: '2026-12-03T10:00:10Z' });
  lost = applyEvent(lost, { event: 'approve', words: 'sí' }, { now: '2026-12-03T10:01:00Z' });
  lost = applyEvent(lost, { event: 'launch', part: 'A', startSha: { root: SHA('a') }, set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') } }, { now: '2026-12-03T10:02:00Z' });
  lost = applyEvent(lost, { event: 'session', part: 'A', session: { id: 'local_one', name: 'baton-demo-a' } }, { now: '2026-12-03T10:03:00Z' });
  lost = applyEvent(lost, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: '2026-12-03T11:00:00Z' });
  const replacement = { event: 'session', part: 'B', session: { id: null, name: 'baton-demo-b' } };
  const nextByCard = { event: 'next', part: 'B', startSha: { root: SHA('b') }, trace: { start: 'card' } };
  for (const order of [[nextByCard, replacement], [replacement, nextByCard]]) {
    let r = lost;
    for (const ev of order) r = applyEvent(r, ev, { now: '2026-12-03T11:00:00Z' });
    assert.equal(r.parts[1].startedAt, null, `${order.map((e) => e.event).join(' then ')}: no start went out yet`);
    r = applyEvent(r, { event: 'session', part: 'B', session: { id: 'local_card_b', name: 'baton-demo-b' }, createdAt: '2026-12-03T14:30:00Z', trace: { start: 'card' } }, { now: '2026-12-03T15:00:00Z' });
    assert.equal(r.parts[1].startedAt, '2026-12-03T14:30:00Z');
  }
  // A next with no start named, on a part holding its session, is a start by message, as before,
  // when it counts its message: with no `sent`, nothing went out (review-1-r5, F-01).
  assert.equal(applyEvent(lost, { event: 'next', part: 'B', startSha: { root: SHA('b') }, sent: 1 }, { now: '2026-12-03T11:00:00Z' }).parts[1].startedAt, '2026-12-03T11:00:00Z');
  assert.equal(applyEvent(lost, { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: '2026-12-03T11:00:00Z' }).parts[1].startedAt, null);
  // A start by message the app refused, held for their word: its next counts none and sets nothing; «Continuar»
  // sends it to the plan's session, and that session event sets it (review-1-r5, F-01).
  let held = applyEvent(lost, { event: 'next', part: 'B', startSha: { root: SHA('b') }, trace: { start: 'message' } }, { now: '2026-12-03T11:00:00Z' });
  held = applyEvent(held, { event: 'update', set: { status: 'waiting', waiting: { kind: 'quota', part: 'B', held: 'the start of B' } } }, { now: '2026-12-03T11:00:00Z' });
  assert.equal(held.parts[1].startedAt, null, 'a start the app refused has not gone out');
  assert.deepEqual(validateState(held, { now: new Date('2026-12-03T11:00:00Z') }), []);
  held = applyEvent(held, { event: 'update', person: 'Continuar', set: { status: 'running', waiting: null } }, { now: '2026-12-03T14:00:00Z' });
  held = applyEvent(held, { event: 'session', part: 'B', session: { id: 'local_one', name: 'baton-demo-a' }, sent: 1, trace: { start: 'message' } }, { now: '2026-12-03T14:00:00Z' });
  assert.equal(held.parts[1].startedAt, '2026-12-03T14:00:00Z');
  assert.deepEqual(validateState(held, { now: new Date('2026-12-03T14:00:00Z') }), []);
  // A start the app refused: the update that takes the message back (`sent: -1`, `trace.start:
  // "refused"`) takes back the startedAt its next set; a later message refused leaves a real start.
  let refused = applyEvent(lost, { event: 'next', part: 'B', startSha: { root: SHA('b') }, sent: 1, trace: { start: 'message' } }, { now: '2026-12-03T11:00:00Z' });
  assert.equal(refused.parts[1].startedAt, '2026-12-03T11:00:00Z');
  refused = applyEvent(refused, { event: 'update', part: 'B', sent: -1, set: { current: 'A', status: 'waiting', waiting: { kind: 'quota', part: 'B', held: 'the start of B' } }, trace: { start: 'refused' } }, { now: '2026-12-03T11:00:05Z' });
  assert.equal(refused.parts[1].startedAt, null, 'a start the app refused never went out');
  assert.deepEqual(validateState(refused, { now: new Date('2026-12-03T11:00:05Z') }), []);
  let later = applyEvent(pp, { event: 'update', sent: 1 }, { now: LATER });
  later = applyEvent(later, { event: 'update', part: 'B', sent: -1, trace: { start: 'refused' } }, { now: LATER });
  assert.equal(later.parts[1].startedAt, NOW, 'only the start that send carried is taken back');
  // A part done without a start is not valid.
  const bad = structuredClone(done);
  bad.parts[0].startedAt = null;
  assert.ok(validateState(bad, { now: new Date(NOW) }).some((e) => e.startsWith('parts.A.startedAt')));
});

test('a start message counted on another event of the list leaves startedAt null; the done\'s refusal names the session event that sets it (review-1-r6 F-01)', () => {
  // A per-plan run where A ends: the coordinator puts the message's `sent` on A's done, not on B's next.
  let pp = applyEvent(proposedState(), { event: 'revise', set: { sessions: 'per-plan' } }, { now: '2026-12-03T10:00:10Z' });
  pp = applyEvent(pp, { event: 'approve', words: 'sí' }, { now: '2026-12-03T10:01:00Z' });
  pp = applyEvent(pp, { event: 'launch', part: 'A', startSha: { root: SHA('a') }, set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') } }, { now: '2026-12-03T10:02:00Z' });
  pp = applyEvent(pp, { event: 'session', part: 'A', session: { id: 'local_one', name: 'baton-demo-a' } }, { now: '2026-12-03T10:03:00Z' });
  // (The list's events, applied in its order as apply does.)
  pp = applyEvent(pp, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1), wake: true, sent: 1 }, { now: '2026-12-03T11:00:00Z' });
  pp = applyEvent(pp, { event: 'next', part: 'B', startSha: { root: SHA('b') }, trace: { start: 'message' } }, { now: '2026-12-03T11:00:00Z' });
  assert.equal(pp.parts[1].startedAt, null, 'the next counted no message');
  // B's done is refused (validate, which apply runs before it writes), and the refusal names the way out.
  const doneB = { event: 'done', part: 'B', inventory: INVENTORY, endSha: { root: SHA('c') }, rounds: 1, reviewerUsage: USAGE(1) };
  const refused = validateState(applyEvent(pp, doneB, { now: '2026-12-03T12:00:00Z' }), { now: new Date('2026-12-03T12:00:00Z') });
  assert.ok(refused.some((e) => /^parts\.B\.startedAt: missing in a part "done"; apply first a "session" event for part B with its session and "createdAt" the time its start went out/.test(e)), refused.join('\n'));
  // set may not write it: the skills' «an update that sets the field right» does not pass.
  assert.throws(() => applyEvent(pp, { event: 'update', parts: { B: { startedAt: '2026-12-03T11:00:00Z' } } }, { now: '2026-12-03T12:00:00Z' }), /startedAt/);
  // The way out it names: a session event with the plan's session and the start's time; then the done passes.
  const fixed = applyEvent(pp, { event: 'session', part: 'B', session: { id: 'local_one', name: 'baton-demo-a' }, createdAt: '2026-12-03T11:00:00Z' }, { now: '2026-12-03T12:00:00Z' });
  assert.equal(fixed.parts[1].startedAt, '2026-12-03T11:00:00Z');
  const ended = applyEvent(fixed, doneB, { now: '2026-12-03T12:00:00Z' });
  assert.equal(ended.parts[1].status, 'done');
  assert.deepEqual(validateState(ended, { now: new Date('2026-12-03T12:00:00Z') }), []);
});

test('a per-plan run\'s parts added after the delivery take the plan\'s session, and their starts by message set startedAt (D-86, review-1-r1 F-01)', () => {
  const T = (m) => `2026-12-04T09:${String(m).padStart(2, '0')}:00Z`;
  // A per-plan run, delivered: one session for every part.
  let d = applyEvent(proposedState(), { event: 'revise', set: { sessions: 'per-plan' } }, { now: '2026-12-03T10:00:10Z' });
  d = applyEvent(d, { event: 'approve', words: 'sí' }, { now: '2026-12-03T10:01:00Z' });
  d = applyEvent(d, { event: 'launch', part: 'A', startSha: { root: SHA('a') }, set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') } }, { now: '2026-12-03T10:02:00Z' });
  d = applyEvent(d, { event: 'session', part: 'A', session: { id: 'local_plan', name: 'baton-demo-a' } }, { now: '2026-12-03T10:03:00Z' });
  d = applyEvent(d, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  d = applyEvent(d, { event: 'next', part: 'B', startSha: { root: SHA('b') }, sent: 1, trace: { start: 'message' } }, { now: NOW });
  d = applyEvent(d, { event: 'done', part: 'B', inventory: INVENTORY, endSha: { root: SHA('c') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  d = applyEvent(d, { event: 'update', set: { status: 'delivered', 'delivery.mode': 'pr', 'delivery.repos': { root: { outcome: 'pr', url: 'https://example.test/pr/7' } } } }, { now: NOW });

  // A FIX: reopen leaves no startedAt; the message to the plan's session, with its session event, sets it.
  let s = applyEvent(d, { event: 'reopen', kind: 'fix', words: 'He visto esto en la PR', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, { now: T(0) });
  const fix1 = () => s.parts.find((p) => p.id === 'FIX-1');
  assert.equal(fix1().session.id, 'local_plan', 'the added part holds the plan\'s session');
  assert.equal(fix1().startedAt, null);
  assert.deepEqual(validateState(s, { now: new Date(T(0)) }), []);
  s = applyEvent(s, { event: 'session', part: 'FIX-1', session: { id: 'local_plan', name: 'baton-demo-a' }, sent: 1, trace: { start: 'message' } }, { now: T(1) });
  assert.equal(fix1().startedAt, T(1));
  // A second FIX added while the first works waits with the same session; its next sets startedAt.
  s = applyEvent(s, { event: 'reopen', kind: 'fix', words: 'y otra cosa', addParts: [fixPart(2)] }, { now: T(2) });
  s = applyEvent(s, { event: 'done', part: 'FIX-1', inventory: INVENTORY, endSha: { root: SHA('d') }, rounds: 1, reviewerUsage: 'r1 ?' }, { now: T(3) });
  assert.deepEqual(validateState(s, { now: new Date(T(3)) }), []);
  s = applyEvent(s, { event: 'next', part: 'FIX-2', startSha: { root: SHA('d') }, sent: 1, trace: { start: 'message' } }, { now: T(4) });
  assert.equal(s.parts.find((p) => p.id === 'FIX-2').startedAt, T(4));
  s = applyEvent(s, { event: 'done', part: 'FIX-2', inventory: INVENTORY, endSha: { root: SHA('e') }, rounds: 1, reviewerUsage: 'r1 ?' }, { now: T(5) });
  assert.deepEqual(validateState(s, { now: new Date(T(5)) }), []);

  // An addendum of two parts in the same per-plan run: the first by its session event, the second by next.
  const sheet = [
    { id: 'C', title: 'Three', repos: ['root'], implementer: { model: 'sonnet', effort: 'medium', skills: [] }, reviewer: { model: 'opus', effort: 'high', skills: [] }, critic: null },
    { id: 'D', title: 'Four', repos: ['root'], implementer: { model: 'sonnet', effort: 'medium', skills: [] }, reviewer: { model: 'opus', effort: 'high', skills: [] }, critic: null },
  ];
  let a = applyEvent(d, { event: 'addendum', sheet: 'docs/plans/demo-addendum.md', addParts: sheet }, { now: T(10) });
  a = applyEvent(a, { event: 'addendum', words: 'Sí, añade estas partes' }, { now: T(11) });
  a = applyEvent(a, { event: 'reopen', kind: 'addendum', words: 'Sí, añade estas partes', startSha: { root: SHA('c') } }, { now: T(12) });
  assert.equal(a.parts.find((p) => p.id === 'C').startedAt, null);
  a = applyEvent(a, { event: 'session', part: 'C', session: { id: 'local_plan', name: 'baton-demo-a' }, sent: 1, trace: { start: 'message' } }, { now: T(13) });
  a = applyEvent(a, { event: 'done', part: 'C', inventory: INVENTORY, endSha: { root: SHA('d') }, rounds: 1, reviewerUsage: 'r1 ?' }, { now: T(14) });
  a = applyEvent(a, { event: 'next', part: 'D', startSha: { root: SHA('d') }, sent: 1, trace: { start: 'message' } }, { now: T(15) });
  a = applyEvent(a, { event: 'done', part: 'D', inventory: INVENTORY, endSha: { root: SHA('e') }, rounds: 1, reviewerUsage: 'r1 ?' }, { now: T(16) });
  assert.deepEqual(a.parts.filter((p) => p.added).map((p) => [p.id, p.startedAt]), [['C', T(13)], ['D', T(15)]]);
  assert.deepEqual(validateState(a, { now: new Date(T(16)) }), []);

  // The plan's session archived: the added part takes none, and its new session's event sets startedAt.
  const archived = structuredClone(d);
  for (const p of archived.parts) p.session.archived = true;
  let n = applyEvent(archived, { event: 'reopen', kind: 'fix', words: 'x', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, { now: T(20) });
  assert.equal(n.parts.find((p) => p.id === 'FIX-1').session, null);
  n = applyEvent(n, { event: 'session', part: 'FIX-1', session: { id: 'local_new', name: 'baton-demo-f1' }, coordinator: COORD, trace: { start: 'start_session' } }, { now: T(21) });
  assert.equal(n.parts.find((p) => p.id === 'FIX-1').startedAt, T(21));
  // A per-part run's added part takes no session.
  assert.equal(applyEvent(deliveredState(), { event: 'reopen', kind: 'fix', words: 'x', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, { now: LATER }).parts.find((p) => p.id === 'FIX-1').session, null);
});

test('waiting.findings: the register\'s exit 1 never replaces another escalation, and holds a delivery only after a final review done (D-86, review-1-r3 F-01)', () => {
  const done = applyEvent(runningState(), { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) }, { now: NOW });
  const errorsOf = (s, waiting) => validateState(applyEvent(s, { event: 'update', set: { status: 'waiting', waiting } }, { now: NOW }), { now: new Date(NOW) });
  // The register's own escalation holds the next start, or nothing.
  assert.deepEqual(errorsOf(done, { kind: 'blocked', part: 'A', findings: 'start' }), []);
  assert.deepEqual(errorsOf(done, { kind: 'blocked', part: 'A', findings: 'none' }), []);
  // Inside another escalation of the same event it is "none": a question, a part blocked, a pause keep their kind.
  for (const kind of ['question', 'pause']) assert.deepEqual(errorsOf(done, { kind, part: 'A', findings: 'none' }), [], kind);
  for (const held of ['start', 'delivery']) {
    assert.ok(errorsOf(done, { kind: 'question', part: 'A', findings: held }).some((e) => /register's own escalation/.test(e)), held);
  }
  assert.ok(errorsOf(done, { kind: 'blocked', part: 'A', findings: 'later' }).some((e) => /one of start, delivery, none/.test(e)));
  // "delivery" only after a final review that ended done: its entry in delivery.finalReview.
  assert.ok(errorsOf(done, { kind: 'blocked', part: 'A', findings: 'delivery' }).some((e) => /delivery\.finalReview has no entry/.test(e)));
  const reviewed = applyEvent(done, { event: 'update', push: { 'delivery.finalReview': { at: '$now', repos: ['root'], rounds: 1, orange: 0, yellow: 0, open: 0, heads: { root: SHA('b') } } } }, { now: NOW });
  assert.deepEqual(errorsOf(reviewed, { kind: 'blocked', part: 'A', findings: 'delivery' }), []);
  // The STATE that would replace a question with the register's hold is refused, and nothing is written.
  const dir = tmpDir();
  const file = path.join(dir, 'state.json');
  fs.writeFileSync(file, JSON.stringify(done));
  assert.throws(() => applyFile(file, { event: 'update', set: { status: 'waiting', waiting: { kind: 'question', part: 'A', findings: 'start' } } }, { now: new Date(NOW) }), /invalid; nothing was written/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), done);
});

test('reviewer_usage: a fixed shape, one entry per round, checked by done and kept in reviewerUsage (D-86)', () => {
  const s = applyEvent(runningState(), { event: 'update', parts: { A: { critic: { model: 'opus', effort: 'high', skills: [] } } } }, { now: NOW });
  const done = (usage, extra = {}) => applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 2, criticRounds: 1, criticReviewRounds: 0, reviewerUsage: usage, ...extra }, { now: NOW });
  const ok = done('r1 1.84 USD; r2 41200 tokens; c1 ?');
  assert.deepEqual(ok.parts[0].reviewerUsage, [
    { round: 'r1', usd: 1.84, tokens: null, cli: false }, { round: 'r2', usd: null, tokens: 41200, cli: false }, { round: 'c1', usd: null, tokens: null, cli: false },
  ]);
  assert.deepEqual(validateState(ok, { now: new Date(NOW) }), []);
  assert.doesNotThrow(() => done('r1 ?; r2 ?; c1 ?'));
  // A round run by claude -p is tagged (D-91): its USD, or ? when its JSON was lost; never tokens.
  assert.deepEqual(done('r1 1.84 USD; r2 ? (claude -p); c1 4.61 USD (claude -p)').parts[0].reviewerUsage, [
    { round: 'r1', usd: 1.84, tokens: null, cli: false }, { round: 'r2', usd: null, tokens: null, cli: true }, { round: 'c1', usd: 4.61, tokens: null, cli: true },
  ]);
  assert.throws(() => done('r1 41200 tokens (claude -p); r2 ?; c1 ?'), /a round run by claude -p gives the USD of its JSON/);
  assert.throws(() => done('r1 1.84 USD (agent); r2 ?; c1 ?'), /is not r<n>/);
  // Malformed, 0, missing or extra rounds, a round twice: refused, and nothing is written.
  for (const [bad, why] of [
    ['r1 lots; r2 ?; c1 ?', /is not r<n>/],
    ['r1 1.84; r2 ?; c1 ?', /is not r<n>/],
    ['r1 0 USD; r2 ?; c1 ?', /0 is not a measure/],
    ['r1 ?; c1 ?', /missing r2/],
    ['r1 ?; r2 ?; r3 ?; c1 ?', /no such round r3/],
    ['r1 ?; r2 ?', /missing c1/],
    ['r1 ?; r1 ?; r2 ?; c1 ?', /twice/],
    ['', /reviewer_usage/],
  ]) assert.throws(() => done(bad), why, bad);
  // In a 0.5 state a done without it is refused; a state of 0.4 goes on without it.
  assert.throws(() => applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 2, criticRounds: 1, criticReviewRounds: 0 }, { now: NOW }), /needs "reviewerUsage"/);
  const old = structuredClone(s);
  delete old.coordinatorEvents;
  assert.doesNotThrow(() => applyEvent(old, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 2, criticRounds: 1 }, { now: NOW }));
  // Only the done writes it.
  assert.throws(() => applyEvent(s, { event: 'update', parts: { A: { reviewerUsage: [] } } }, { now: NOW }), /may not set/);
  const missing = structuredClone(ok);
  delete missing.parts[0].reviewerUsage;
  assert.ok(validateState(missing, { now: new Date(NOW) }).some((e) => e.startsWith('parts.A.reviewerUsage')));
});

test('the review rounds a Critic round opens count apart, up to criticRoundLimit, and a 0.5 state has no reservedRound (L13, D-88)', () => {
  // The proposal writes the limit: the profile's, else 3.
  assert.equal(proposedState().criticRoundLimit, 3);
  const s = applyEvent(runningState(), { event: 'update', parts: { A: { critic: { model: 'opus', effort: 'high', skills: [] } } } }, { now: NOW });
  const done = (rounds, critic, opened, state = s) => applyEvent(state, {
    event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds, criticRounds: critic, criticReviewRounds: opened, reviewerUsage: USAGE(rounds, critic),
  }, { now: NOW });
  // Three review rounds of the brief's three; critic r1 FAIL, r4; critic r2 FAIL, r5; critic r3 PASS with notes, r6 checks them:
  // three review rounds after the first Critic round, at the limit.
  const atLimit = done(6, 3, 3);
  assert.equal(atLimit.parts[0].criticReviewRounds, 3);
  assert.deepEqual(validateState(atLimit, { now: new Date(NOW) }), []);
  // A fourth review round after a Critic round is past the limit: critic rounds exhausted, not done.
  assert.throws(() => done(7, 3, 4), /past criticRoundLimit 3.*critic rounds exhausted/);
  // A round the Critic opened that reads NO sends back another, counted the same way (review-3-r1, F-01):
  // r1 NO; r2 OK; critic r1 PASS with notes; r3 NO (critic); r4 OK (critic).
  assert.equal(done(4, 1, 2).parts[0].criticReviewRounds, 2);
  // A replan gives the limit again; the profile's own limit is used.
  const replanned = applyEvent(s, { event: 'update', parts: { A: { replanned: true } } }, { now: NOW });
  assert.doesNotThrow(() => done(10, 7, 6, replanned));
  assert.throws(() => done(10, 8, 7, replanned), /twice \(replanned\)/);
  const one = applyEvent(s, { event: 'update', set: { criticRoundLimit: 1 } }, { now: NOW });
  assert.throws(() => done(4, 3, 2, one), /past criticRoundLimit 1/);
  // Never more than the review rounds; a part with a Critic says how many (0 too).
  assert.throws(() => done(1, 3, 2), /more than the part's 1 review rounds/);
  assert.throws(() => applyEvent(s, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 2, criticRounds: 1, reviewerUsage: USAGE(2, 1) }, { now: NOW }), /needs "criticReviewRounds"/);
  assert.throws(() => applyEvent(runningState(), { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 2, criticReviewRounds: 1, reviewerUsage: USAGE(2) }, { now: NOW }), /has no Critic/);
  // Only the done writes the count, and validate checks the limit too.
  assert.throws(() => applyEvent(s, { event: 'update', parts: { A: { criticReviewRounds: 9 } } }, { now: NOW }), /may not set/);
  const over = structuredClone(atLimit);
  over.parts[0].criticReviewRounds = 4;
  over.parts[0].criticRounds = 5;
  over.parts[0].rounds = 7;
  assert.ok(validateState(over, { now: new Date(NOW) }).some((e) => e.includes('critic rounds exhausted')));
  const fewRounds = structuredClone(atLimit);
  fewRounds.parts[0].rounds = 2;
  assert.ok(validateState(fewRounds, { now: new Date(NOW) }).some((e) => e.includes("more than the part's 2 review rounds")));
  const noLimit = structuredClone(atLimit);
  delete noLimit.criticRoundLimit;
  assert.ok(validateState(noLimit, { now: new Date(NOW) }).some((e) => e.startsWith('criticRoundLimit')));
  // reservedRound: refused in a 0.5 state, set or null...
  const reserved = applyEvent(s, { event: 'update', parts: { A: { reservedRound: null } } }, { now: NOW });
  assert.ok(validateState(reserved, { now: new Date(NOW) }).some((e) => e.startsWith('parts.A.reservedRound')));
  const reservedSet = applyEvent(s, { event: 'update', parts: { A: { reservedRound: NOW } } }, { now: NOW });
  assert.ok(validateState(reservedSet, { now: new Date(NOW) }).some((e) => e.includes('has no reserved round')));
  // ...and kept, with no limit asked, in a state from before 0.5 (no coordinatorEvents).
  const old = structuredClone(s);
  delete old.coordinatorEvents;
  delete old.criticRoundLimit;
  const oldReserved = applyEvent(old, { event: 'update', parts: { A: { reservedRound: NOW } } }, { now: NOW });
  assert.deepEqual(validateState(oldReserved, { now: new Date(NOW) }), []);
  const oldDone = applyEvent(oldReserved, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 4, criticRounds: 2 }, { now: NOW });
  assert.equal(oldDone.parts[0].reservedRound, NOW);
  assert.deepEqual(validateState(oldDone, { now: new Date(NOW) }), []);
});

const criticRow = (extra = {}) => ({ model: 'opus', effort: 'high', skills: [], ...extra });
const withCritic = (extra = {}, fields = {}) => applyEvent(runningState(), { event: 'update', parts: { A: { critic: criticRow(extra), ...fields } } }, { now: NOW });
const criticDone = (rounds, criticRounds, criticReviewRounds, more = {}) => ({ event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds, criticRounds, criticReviewRounds, reviewerUsage: USAGE(rounds, criticRounds), ...more });

test('a Critic round granted without a replan raises that part\'s limit alone, and the output says the limit in force (9, D-110)', () => {
  // r1 P1: a fourth review round opened by the Critic, granted by the person; until 0.6 only a made-up replan passed it.
  const s = withCritic();
  assert.throws(() => applyEvent(s, criticDone(7, 4, 4), { now: NOW }), /past criticRoundLimit 3: critic rounds exhausted, not done.*"extraCriticRounds": <how many in all>.*"blocked on exhausted review rounds after a Critic FAIL"/);
  const granted = withCritic({}, { extraCriticRounds: 1 });
  const done = applyEvent(granted, criticDone(7, 4, 4), { now: NOW });
  assert.equal(done.parts[0].extraCriticRounds, 1);
  assert.equal(done.parts[0].replanned, false);
  assert.deepEqual(validateState(done, { now: new Date(NOW) }), []);
  assert.throws(() => applyEvent(granted, criticDone(8, 5, 5), { now: NOW }), /past criticRoundLimit 3 and 1 granted/);
  const both = withCritic({}, { extraCriticRounds: 1, replanned: true });
  assert.doesNotThrow(() => applyEvent(both, criticDone(10, 7, 7), { now: NOW }));
  assert.throws(() => applyEvent(both, criticDone(11, 8, 8), { now: NOW }), /twice \(replanned\) and 1 granted/);
  // validate counts it too, and refuses what is no count.
  const over = structuredClone(done);
  over.parts[0].extraCriticRounds = 0;
  assert.ok(validateState(over, { now: new Date(NOW) }).some((e) => e.includes('critic rounds exhausted')));
  over.parts[0].extraCriticRounds = 'one';
  assert.ok(validateState(over, { now: new Date(NOW) }).some((e) => e.startsWith('parts.A.extraCriticRounds: must be a count')));

  // The output: r0 P2's coordinator read 3 where the replanned part had 6, and asked the person for a round it had.
  const dir = tmpDir();
  const file = path.join(dir, 'state.json');
  const limit = (state, ev) => {
    fs.writeFileSync(file, JSON.stringify(state));
    return applyFile(file, ev, { now: new Date(NOW) }).criticLimit;
  };
  assert.deepEqual(limit(withCritic({}, { replanned: true }), { event: 'update', part: 'A', criticReviewRounds: 4 }), [{ part: 'A', opened: 4, limit: 6, how: '4 of 6: 3 × 2, replanned' }]);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).parts[0].criticReviewRounds, 0); // only compared: the done writes it
  assert.deepEqual(limit(withCritic(), { event: 'update', parts: { A: { extraCriticRounds: 1 } } }), [{ part: 'A', opened: null, limit: 4, how: '4: 3 + 1 granted' }]);
  assert.deepEqual(limit(both, criticDone(7, 4, 4)), [{ part: 'A', opened: 4, limit: 7, how: '4 of 7: 3 × 2, replanned, + 1 granted' }]);
  assert.deepEqual(limit(withCritic(), criticDone(2, 1, 1)), [{ part: 'A', opened: 1, limit: 3, how: '1 of 3' }]);
  // Nothing of a part without a Critic, nor of an event that touches none.
  assert.equal(limit(runningState(), { event: 'update', part: 'A' }), undefined);
  assert.equal(limit(withCritic(), { event: 'update', wake: true }), undefined);
});

test('a Critic row with a condition, and a done that says why the Critic did not run (12, D-110)', () => {
  const when = 'the diff touches the public API';
  const s = withCritic({ when });
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
  const skip = (more = {}, state = s) => applyEvent(state, { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 2, reviewerUsage: USAGE(2), criticSkipped: 'the diff touches no public API', ...more }, { now: NOW });
  const done = skip();
  const a = done.parts[0];
  assert.equal(a.criticSkipped, 'the diff touches no public API');
  assert.deepEqual([a.criticRounds, a.criticReviewRounds, a.critic.when], [0, 0, when]);
  assert.deepEqual(validateState(done, { now: new Date(NOW) }), []);
  assert.doesNotThrow(() => skip({ criticRounds: 0, criticReviewRounds: 0 }));
  // The condition held: the Critic ran and the done is as ever.
  assert.equal(applyEvent(s, criticDone(2, 1, 0), { now: NOW }).parts[0].criticSkipped, undefined);
  // Without the reason, the refusal says both ways.
  assert.throws(() => skip({ criticSkipped: undefined }), /needs "criticRounds".*or "criticSkipped": "<why>" when the row's condition did not hold \(«the diff touches the public API»/);
  assert.throws(() => skip({ criticSkipped: ' ' }), /"criticSkipped" is the reason/);
  assert.throws(() => skip({ criticRounds: 1, criticReviewRounds: 0, reviewerUsage: USAGE(2, 1) }), /exclude each other/);
  assert.throws(() => skip({}, withCritic()), /has a Critic row with no "when", so its Critic always runs.*"critic.when": "<the condition>"/);
  assert.throws(() => skip({}, runningState()), /has no Critic: "criticSkipped" is only/);
  // Only the done writes the reason, and validate reads it against the row and the counts.
  assert.throws(() => applyEvent(s, { event: 'update', parts: { A: { criticSkipped: 'x' } } }, { now: NOW }), /may not set/);
  for (const change of [(p) => { p.criticRounds = 1; }, (p) => { delete p.critic.when; }, (p) => { p.criticSkipped = ''; }]) {
    const bad = structuredClone(done);
    change(bad.parts[0]);
    assert.ok(validateState(bad, { now: new Date(NOW) }).some((e) => e.startsWith('parts.A.criticSkipped')));
  }
  // The condition is text, in the Critic's row alone, beside its reserve and not inside it.
  const wrong = (parts) => validateState(applyEvent(runningState(), { event: 'update', parts: { A: parts } }, { now: NOW }), { now: new Date(NOW) });
  assert.ok(wrong({ critic: criticRow({ when: true }) }).some((e) => e.startsWith('parts.A.critic.when: the condition')));
  assert.ok(wrong({ 'reviewer.when': when }).some((e) => e.startsWith("parts.A.reviewer.when: only a part's Critic row")));
  assert.ok(wrong({ critic: criticRow({ reserve: { model: 'opus', effort: 'high', when } }) }).some((e) => e.includes('critic.reserve.when') && e.includes('beside "reserve"')));
  assert.deepEqual(wrong({ critic: criticRow({ when, reserve: { model: 'opus', effort: 'high' } }) }), []);
});

test('state.tabs: whoever opens a Terminal tab closes it, at its part\'s done or at the close (L10, D-87)', () => {
  // The proposal starts with none.
  assert.deepEqual(proposedState().tabs, []);
  const tab = (id, part) => ({ id, title: `${id} server`, part, by: 'local_coord1', openedAt: '$now' });
  const opened = applyEvent(runningState(), { event: 'update', push: { tabs: tab('tab_a', 'A') } }, { now: NOW });
  const withRun = applyEvent(opened, { event: 'update', push: { tabs: tab('tab_run', null) } }, { now: NOW });
  assert.deepEqual(withRun.tabs.map((t) => [t.id, t.part, t.openedAt]), [['tab_a', 'A', NOW], ['tab_run', null, NOW]]);
  assert.deepEqual(validateState(withRun, { now: new Date(NOW) }), []);
  // A's done with its tab still listed is refused; dropping it in the same STATE passes.
  const doneEv = { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, verdict: 'OK', reviewerUsage: USAGE(1) };
  const kept = applyEvent(withRun, doneEv, { now: NOW });
  assert.ok(validateState(kept, { now: new Date(NOW) }).some((e) => e.includes('part A is done, so its tab tab_a')));
  const done = applyEvent(withRun, { ...doneEv, set: { tabs: [withRun.tabs[1]] } }, { now: NOW });
  assert.deepEqual(validateState(done, { now: new Date(NOW) }), []);
  // The run's tab stays until the close, which may not write closedAt over it.
  const closedOver = applyEvent(done, { event: 'update', set: { closedAt: '$now' } }, { now: NOW });
  assert.ok(validateState(closedOver, { now: new Date(NOW) }).some((e) => e.includes('a closed run holds no tab; close tab_run')));
  const closed = applyEvent(done, { event: 'update', set: { tabs: [], closedAt: '$now' } }, { now: NOW });
  assert.deepEqual(validateState(closed, { now: new Date(NOW) }), []);
  // The shape: a list, each tab once, with who opened it, of a part that exists.
  for (const [tabs, why] of [
    [{}, /tabs: must be a list/],
    [[tab('tab_a', 'A'), tab('tab_a', 'A')], /listed twice/],
    [[{ ...tab('tab_a', 'A'), by: '' }], /tabs\[0\]\.by/],
    [[tab('tab_z', 'Z')], /"Z" is not a part/],
    [[{ title: 'no id' }], /needs \{ id/],
  ]) {
    const bad = applyEvent(runningState(), { event: 'update', set: { tabs } }, { now: NOW });
    assert.ok(validateState(bad, { now: new Date(NOW) }).some((e) => why.test(e)), String(why));
  }
  // A state from before 0.5 has no tabs and needs none.
  const old = runningState();
  delete old.tabs;
  assert.deepEqual(validateState(old, { now: new Date(NOW) }), []);
});

test('the pause worker\'s row is pauseWorker, never worker, and the standing delegations go to authority.delegated (L4, L10, D-89)', () => {
  const v = (st) => validateState(st, { now: new Date(NOW) });
  // The proposal stores the table's row; a 0.5 propose without one is refused, with no default filled in (D-97).
  assert.deepEqual(proposedState().pauseWorker, { model: 'opus', effort: 'medium' });
  const { pauseWorker: _pw, ...withoutRow } = proposedState();
  const noRow = applyEvent(null, { event: 'propose', state: { ...withoutRow, status: undefined } }, { now: '2026-12-03T10:00:00Z' });
  assert.equal(noRow.pauseWorker, undefined);
  assert.ok(v(noRow).some((e) => /^pauseWorker: a 0\.5 state holds the pause worker's approved row/.test(e)));
  const file = path.join(tmpDir(), 'state.json');
  for (const pw of [undefined, { model: 'sonnet' }]) {
    const state = { ...withoutRow, status: undefined };
    if (pw) state.pauseWorker = pw;
    assert.throws(() => applyFile(file, { event: 'propose', state }, { now: new Date(NOW) }), (e) => e.errors.some((x) => x.startsWith('pauseWorker: a 0.5 state')));
    assert.equal(fs.existsSync(file), false);
  }
  const haiku = applyEvent(null, { event: 'propose', state: { ...proposedState(), pauseWorker: { model: 'haiku', effort: 'low' } } }, { now: NOW });
  assert.deepEqual(haiku.pauseWorker, { model: 'haiku', effort: 'low' });
  assert.deepEqual(v(runningState()), []);
  // A 0.5 state holds it, whole; `worker` is a 0.2 state's one session and is refused here.
  for (const [pw, why] of [[undefined, /pauseWorker: a 0\.5 state/], [{ model: 'sonnet' }, /pauseWorker: a 0\.5 state/], [{ model: '', effort: 'low' }, /pauseWorker: a 0\.5 state/]]) {
    const bad = structuredClone(runningState());
    if (pw === undefined) delete bad.pauseWorker; else bad.pauseWorker = pw;
    assert.ok(v(bad).some((e) => why.test(e)), JSON.stringify(pw));
  }
  const withWorker = structuredClone(runningState());
  withWorker.worker = { model: 'sonnet', effort: 'medium' };
  assert.ok(v(withWorker).some((e) => e.startsWith('worker: the one session of a 0.2 state')));
  // Its call, while the answer is awaited, since the app may give it in a later turn: printed at each STATE, null once decided (D-114).
  const on = (state, set) => applyEvent(state, { event: 'update', set }, { now: NOW });
  const called = on(runningState(), { 'pauseWorker.call': { id: null, at: '$now', part: 'B', for: 'the plan-pause before B: its check, then B' } });
  assert.deepEqual([v(called), called.pauseWorker.call.at], [[], NOW]);
  const outside = on(called, { 'pauseWorker.call.id': 'w1' });
  assert.deepEqual(v(outside), []);
  assert.deepEqual([outside.pauseWorker.model, summary(outside).pauseWorkerCall.id, summary(outside).pauseWorkerCall.for], ['opus', 'w1', 'the plan-pause before B: its check, then B']);
  assert.match(summary(outside).pauseWorkerCall.next, /part B waits for it\. Every turn but «para», «stop» and the quiet ones settles it first: node "[^"]*cli-review\.mjs" worker/);
  const decided = on(outside, { 'pauseWorker.call': null });
  assert.deepEqual([v(decided), summary(decided).pauseWorkerCall], [[], undefined]);
  for (const call of ['w1', { id: 'w1' }, { id: '', at: NOW, part: 'B', for: 'x' }, { id: null, at: 'today', part: 'B', for: 'x' }, { id: null, at: NOW, part: 'B' }, { id: null, at: NOW, for: 'x' }, { id: null, at: NOW, part: 'Z', for: 'x' }]) {
    assert.ok(v(on(runningState(), { 'pauseWorker.call': call })).some((e) => e.startsWith('pauseWorker.call: { id, at, part, for }')), JSON.stringify(call));
  }
  // The part that waits gets nothing and does not start before the write that decides the answer; another part does.
  const step = (state, ev) => applyEvent(state, ev, { now: NOW });
  const inside = on(runningState(), { 'pauseWorker.call': { id: 'w1', at: NOW, part: 'A', for: 'the pause A.2' } });
  const bySub = structuredClone(inside);
  Object.assign(bySub.parts[0], { session: { id: null, name: null }, subagent: { id: 'a1', step: 'part', at: NOW } });
  // Nor does a new session take its place: only one opened ahead, which waits for its own start.
  const session = { event: 'session', part: 'A', session: { id: 'local_new', name: 'baton-demo-a-2' }, coordinator: { sessionId: 'local_c', model: 'opus', effort: 'high' }, trace: { origin: 'notification', start: 'start_session' } };
  assert.throws(() => step(inside, { ...session, sent: 1 }), /part A waits for the pause worker's answer/);
  for (const [state, ev] of [[inside, { part: 'A', sent: 1 }], [inside, { sent: 1 }], [bySub, { part: 'A', subagent: { gone: 'No task found' } }]]) assert.throws(() => step(state, { event: 'update', ...ev }), /part A waits for the pause worker's answer \("the pause A\.2"\).*nothing is sent to it.*at a «para» or a «continúa» either/, JSON.stringify(ev));
  assert.throws(() => step({ ...outside, parts: outside.parts.map((p) => (p.id === 'A' ? { ...p, status: 'done' } : p)) }, { event: 'next', part: 'B', startSha: { root: SHA('b') } }), /part B waits for the pause worker's answer/);
  assert.equal(step(inside, { event: 'update', part: 'B', sent: 1 }).messagesSinceUser, inside.messagesSinceUser + 1);
  assert.equal(step(inside, { event: 'update', part: 'A', sent: 1, set: { 'pauseWorker.call': null } }).pauseWorker.call, null);
  // One at a time: a second call over one awaited would take its answer for its own. One that replaces it says so.
  const second = { id: null, at: '$now', part: 'A', for: 'another check' };
  assert.throws(() => on(inside, { 'pauseWorker.call': second }), /the pause worker is called already \(w1\), for "the pause A\.2", and one at a time/);
  assert.throws(() => on(inside, { 'pauseWorker.call': { ...second, replaces: 'w0' } }), /one at a time/);
  assert.equal(on(inside, { 'pauseWorker.call': { ...second, replaces: 'w1' } }).pauseWorker.call.replaces, 'w1');
  assert.equal(on(inside, { 'pauseWorker.call.for': 'the pause A.2; then another check' }).pauseWorker.call.id, 'w1');
  assert.equal(on(on(inside, { 'pauseWorker.call': null }), { 'pauseWorker.call': second }).pauseWorker.call.for, 'another check');
  // A state from before 0.5 needs no pauseWorker.
  const old = runningState();
  delete old.coordinatorEvents;
  delete old.criticRoundLimit;
  delete old.pauseWorker;
  assert.deepEqual(v(old), []);

  // A standing delegation of the profile comes with the proposal, marked from: "profile".
  const standing = { row: 'plan-pause', scope: 'the plan\'s pauses whose text asks no step of the person', words: 'las pausas sin paso mío, sigue solo', at: '2026-10-20T08:00:00Z', from: 'profile' };
  const p = applyEvent(null, { event: 'propose', state: { ...proposedState(), authority: { delegated: [standing] } } }, { now: NOW });
  assert.deepEqual(p.authority.delegated, [standing]);
  assert.deepEqual(v(p), []);
  // Proposed again: the person's own delegation is kept beside the new standing ones, a standing one the
  // profile no longer holds goes, and one already written is not doubled.
  const given = applyEvent(p, { event: 'update', person: 'autorizo push', push: { 'authority.delegated': { row: 'publish', scope: 'push', at: '$now', words: 'autorizo push' } } }, { now: NOW });
  const again = applyEvent(given, { event: 'propose', state: { ...proposedState(), authority: { delegated: [standing] } } }, { now: NOW });
  assert.deepEqual(again.authority.delegated.map((d) => [d.row, d.from ?? null]), [['plan-pause', 'profile'], ['publish', null]]);
  const dropped = applyEvent(given, { event: 'propose', state: { ...proposedState(), authority: undefined } }, { now: NOW });
  assert.deepEqual(dropped.authority.delegated.map((d) => d.row), ['publish']);
  const twice = applyEvent(given, { event: 'propose', state: { ...proposedState(), authority: { delegated: [standing, given.authority.delegated[1]] } } }, { now: NOW });
  assert.equal(twice.authority.delegated.length, 2);
  // A standing delegation the person took back while proposed stays out of the next proposal (review-4-r1 F-02).
  const back = { row: 'plan-pause', scope: standing.scope, at: '$now', words: 'ya no sigas solo en las pausas' };
  const takenBack = applyEvent(given, { event: 'update', person: 'ya no sigas solo en las pausas', set: { 'authority.delegated': [given.authority.delegated[1]] }, push: { 'authority.revokedStanding': back } }, { now: NOW });
  assert.deepEqual(v(takenBack), []);
  const reproposed = applyEvent(takenBack, { event: 'propose', state: { ...proposedState(), authority: { delegated: [standing] } } }, { now: NOW });
  assert.deepEqual(reproposed.authority.delegated.map((d) => d.row), ['publish']);
  assert.equal(reproposed.authority.revokedStanding[0].words, 'ya no sigas solo en las pausas');
  const stillThere = structuredClone(reproposed);
  stillThere.authority.delegated.push(standing);
  assert.ok(v(stillThere).some((e) => e.includes('took back the standing plan-pause')));
  const badBack = structuredClone(reproposed);
  badBack.authority.revokedStanding = [{ row: 'plan-pause' }];
  assert.ok(v(badBack).some((e) => e.startsWith('authority.revokedStanding[0]: must be')));
  // Each entry is { row, scope, at, words }, from only "profile", and never a row that is never delegated.
  for (const [entry, why] of [
    [{ ...standing, words: '' }, /delegated\[0\]\.words: missing/],
    [{ row: 'plan-pause', scope: 'all', at: NOW }, /delegated\[0\]\.words: missing/],
    [{ ...standing, from: 'plan' }, /delegated\[0\]\.from/],
    [{ ...standing, row: 'credentials' }, /"credentials" is never delegated/],
    [{ ...standing, row: 'permissions' }, /"permissions" is never delegated/],
  ]) {
    const bad = applyEvent(null, { event: 'propose', state: { ...proposedState(), authority: { delegated: [entry] } } }, { now: NOW });
    assert.ok(v(bad).some((e) => why.test(e)), String(why));
  }
  // The profile's neverDelegate, which the launch copies, is refused too.
  const launched = applyEvent(runningState(), { event: 'update', set: { 'authority.neverDelegate': ['ui-design'], 'authority.delegated': [{ ...standing, row: 'ui-design' }] } }, { now: NOW });
  assert.ok(v(launched).some((e) => /"ui-design" is never delegated/.test(e)));
  // The proposal writes the profile's neverDelegate with the standing ones, so it is refused there too (review-4-r1 F-03).
  const atProposal = applyEvent(null, { event: 'propose', state: { ...proposedState(), authority: { neverDelegate: ['ui-design'], delegated: [{ ...standing, row: 'ui-design' }] } } }, { now: NOW });
  assert.ok(v(atProposal).some((e) => /"ui-design" is never delegated/.test(e)));
  assert.ok(v(applyEvent(runningState(), { event: 'update', set: { 'authority.delegated': {} } }, { now: NOW })).some((e) => e.startsWith('authority.delegated: must be a list')));

  // When the wait began (L9, review-4-r1 F-05): stamped once, kept by a quiet wake and by the same stop's
  // waiting rewritten, new for another stop.
  const waits = applyEvent(runningState(), { event: 'update', set: { status: 'waiting', waiting: { kind: 'pause', part: 'A', inside: 'A.2' } } }, { now: '2026-12-03T11:00:00Z' });
  assert.equal(waits.waiting.since, '2026-12-03T11:00:00Z');
  const woke = applyEvent(waits, { event: 'update', wake: true }, { now: '2026-12-03T13:50:00Z' });
  assert.equal(woke.waiting.since, '2026-12-03T11:00:00Z');
  assert.equal(woke.updatedAt, '2026-12-03T13:50:00Z');
  const rewritten = applyEvent(woke, { event: 'update', set: { waiting: { kind: 'pause', part: 'A', inside: 'A.2', findings: 'none' } } }, { now: NOW });
  assert.equal(rewritten.waiting.since, '2026-12-03T11:00:00Z');
  const other = applyEvent(woke, { event: 'update', set: { waiting: { kind: 'question', part: 'A' } } }, { now: NOW });
  assert.equal(other.waiting.since, NOW);

  // A pause's step of the person: null when its text asks none, else a few words.
  const steps = applyEvent(runningState(), { event: 'update', parts: { B: { pauseBefore: true, pauseStep: null, pauses: [{ before: 'B.2', text: 'stop', step: 'check the login page' }] } } }, { now: NOW });
  assert.deepEqual(v(steps), []);
  for (const [fields, why] of [[{ pauseStep: '' }, /parts\.B\.pauseStep/], [{ pauseStep: 3 }, /parts\.B\.pauseStep/], [{ pauses: [{ before: 'B.2', text: 'x', step: '' }] }, /parts\.B\.pauses\[0\]\.step/]]) {
    const bad = applyEvent(runningState(), { event: 'update', parts: { B: fields } }, { now: NOW });
    assert.ok(v(bad).some((e) => why.test(e)), String(why));
  }
});

test('a row of neverDelegate is delegated only as an exception of one case, and credentials, credential-stores and permissions never (L12, D-101)', () => {
  const v = (st) => validateState(st, { now: new Date(NOW) });
  const never = ['ui-design', 'install-software'];
  const plugin = { row: 'install-software', exception: 'updating the baton plugin', scope: 'updating the baton plugin', at: NOW, words: 'instala solo la actualización de baton' };
  const withDelegated = (d) => applyEvent(runningState(), { event: 'update', set: { 'authority.neverDelegate': never, 'authority.delegated': [d] } }, { now: NOW });
  // install-software with its exception passes, in a run and from the profile at the proposal.
  assert.deepEqual(v(withDelegated(plugin)), []);
  const atProposal = applyEvent(null, { event: 'propose', state: { ...proposedState(), authority: { neverDelegate: never, delegated: [{ ...plugin, from: 'profile' }] } } }, { now: NOW });
  assert.deepEqual(v(atProposal), []);
  // Without the exception it is refused; so is an empty one, and a scope wider than its one case.
  const { exception: _e, ...noException } = plugin;
  assert.ok(v(withDelegated(noException)).some((e) => /"install-software" is never delegated \(the profile's neverDelegate\) but as an exception/.test(e)));
  assert.ok(v(withDelegated({ ...plugin, exception: ' ' })).some((e) => /delegated\[0\]\.exception: the one case/.test(e)));
  assert.ok(v(withDelegated({ ...plugin, scope: 'any install' })).some((e) => /delegated\[0\]\.scope: an exception's scope is its one case/.test(e)));
  // A row outside neverDelegate takes no exception.
  assert.ok(v(withDelegated({ ...plugin, row: 'plan-pause' })).some((e) => /only a row of neverDelegate takes an exception/.test(e)));
  // credentials, credential-stores and permissions with the exception are refused, even when the profile lists them in neverDelegate.
  for (const row of ['credentials', 'credential-stores', 'permissions']) {
    const st = applyEvent(runningState(), { event: 'update', set: { 'authority.neverDelegate': [...never, row], 'authority.delegated': [{ ...plugin, row }] } }, { now: NOW });
    assert.ok(v(st).some((e) => e.includes(`"${row}" is never delegated, not even as an exception`)), row);
  }
});

test('propose saves the version of the plugin that loads state.mjs, and the upgrade event writes an update of baton with the run alive (L11, D-101)', () => {
  const v = (st) => validateState(st, { now: new Date(NOW) });
  const pluginJson = JSON.parse(fs.readFileSync(path.join(here, '..', '..', '.claude-plugin', 'plugin.json'), 'utf8'));
  // propose reads PLUGIN/.claude-plugin/plugin.json: the run starts with no update.
  const proposed = proposedState();
  assert.equal(proposed.pluginVersion, pluginJson.version);
  assert.deepEqual(proposed.upgrades, []);
  assert.equal(applyEvent(null, { event: 'propose', state: { ...proposedState() } }, { now: NOW, pluginVersion: '0.6.0' }).pluginVersion, '0.6.0');
  // The same plugin: summary names no update, and an upgrade is refused.
  const s = runningState();
  assert.equal(summary(s, { pluginVersion: s.pluginVersion }).upgrade, undefined);
  assert.throws(() => applyEvent(s, { event: 'upgrade', by: 'version' }, { now: NOW, pluginVersion: s.pluginVersion }), /still [^]*Restarted already: [^]*load \/baton:event again and use the scripts of the folder it names/);
  // Another plugin loads it: summary says so, and the event saves before, after, time, who saw it and the profile changes.
  const old = { ...s, pluginVersion: '0.5.0' };
  assert.deepEqual(summary(old, { pluginVersion: '0.6.0' }).upgrade, { state: '0.5.0', loaded: '0.6.0' });
  const up = applyEvent(old, { event: 'upgrade', by: 'version', applied: ['hooks.beforePart as a list'], pending: ['standingDelegations: the person writes them'] }, { now: NOW, pluginVersion: '0.6.0' });
  assert.deepEqual(up.upgrades, [{ at: NOW, from: '0.5.0', to: '0.6.0', by: 'version', applied: ['hooks.beforePart as a list'], pending: ['standingDelegations: the person writes them'] }]);
  assert.equal(up.pluginVersion, '0.6.0');
  assert.deepEqual(v(up), []);
  assert.equal(summary(up, { pluginVersion: '0.6.0' }).upgrade, undefined);
  // The trace line says from and to (D-84).
  assert.deepEqual(traceLine(up, { event: 'upgrade', by: 'version' }, NOW).upgrade, { from: '0.5.0', to: '0.6.0' });
  // A state of 0.5 holds no pluginVersion: the person's word gives the version before, else null.
  const v05 = structuredClone(s);
  delete v05.pluginVersion; delete v05.upgrades;
  assert.deepEqual(summary(v05, { pluginVersion: '0.6.0' }).upgrade, { state: null, loaded: '0.6.0' });
  const fromWord = applyEvent(v05, { event: 'upgrade', by: 'person', from: '0.5.0' }, { now: NOW, pluginVersion: '0.6.0' });
  assert.deepEqual(fromWord.upgrades[0], { at: NOW, from: '0.5.0', to: '0.6.0', by: 'person', applied: [], pending: [] });
  assert.equal(applyEvent(v05, { event: 'upgrade', by: 'version' }, { now: NOW, pluginVersion: '0.6.0' }).upgrades[0].from, null);
  // A run of 0.2 (version 1) is never upgraded in flight: no upgrade printed, the event refused.
  const v1 = { ...v05, version: 1 };
  assert.equal(summary(v1, { pluginVersion: '0.6.0' }).upgrade, undefined);
  assert.throws(() => applyEvent(v1, { event: 'upgrade', by: 'version' }, { now: NOW, pluginVersion: '0.6.0' }), /only a version 2 run/);
  // Refused: no "by", a "from" that is not the state's, a change that is not text; the fields are the event's alone.
  assert.throws(() => applyEvent(old, { event: 'upgrade' }, { now: NOW, pluginVersion: '0.6.0' }), /needs "by"/);
  assert.throws(() => applyEvent(old, { event: 'upgrade', by: 'person', from: '0.4.0' }, { now: NOW, pluginVersion: '0.6.0' }), /is not the state's pluginVersion/);
  assert.throws(() => applyEvent(old, { event: 'upgrade', by: 'person', pending: [3] }, { now: NOW, pluginVersion: '0.6.0' }), /"pending" is a list/);
  for (const k of ['pluginVersion', 'upgrades']) assert.throws(() => applyEvent(s, { event: 'update', set: { [k]: '0.9.0' } }, { now: NOW }), StateError, k);
  // The validation: the last update's "to" is the state's pluginVersion, and each entry has its fields.
  const off = structuredClone(up);
  off.pluginVersion = '0.5.0';
  assert.ok(v(off).some((e) => e.startsWith('pluginVersion: 0.5.0, but the last upgrade went to 0.6.0')));
  const badEntry = structuredClone(up);
  badEntry.upgrades[0] = { at: 'yesterday', from: '0.6.0', to: '0.6.0', by: 'chat', applied: 'x' };
  const errs = v(badEntry);
  for (const re of [/upgrades\[0\]\.at/, /upgrades\[0\]: from and to are the same/, /upgrades\[0\]\.by/, /upgrades\[0\]\.applied/, /upgrades\[0\]\.pending/]) assert.ok(errs.some((e) => re.test(e)), String(re));
});

test('the plan\'s reviewRounds=, criticRounds= and snapshot= reach the state, and an unpinned tool is a sheet review item (L15, 11, D-90)', () => {
  const v = (st) => validateState(st, { now: new Date(NOW) });
  const base = () => proposedState();
  // Without them: 3 review rounds, 3 Critic rounds, the snapshot hook's default.
  const plain = base();
  assert.equal(plain.reviewRounds, 3);
  assert.equal(plain.criticRoundLimit, 3);
  assert.equal(plain.snapshotRepos, null);
  const noRounds = structuredClone(plain);
  delete noRounds.reviewRounds;
  const defaulted = applyEvent(null, { event: 'propose', state: { ...noRounds, status: undefined } }, { now: NOW });
  assert.equal(defaulted.reviewRounds, 3);

  // The plan's reviewRounds=2 and criticRounds=2 are the state's reviewRounds and criticRoundLimit, never a part's criticRounds.
  const twoRepos = { root: { path: 'C:/repo', branch: 'baton/demo', base: 'main', baseSha: null }, backend: { path: 'C:/repo/backend', branch: 'baton/demo', base: 'develop', baseSha: null }, frontend: { path: 'C:/repo/frontend', branch: 'baton/demo', base: 'develop', baseSha: null } };
  const fromPlan = applyEvent(null, { event: 'propose', state: { ...base(), status: undefined, reviewRounds: 2, criticRoundLimit: 2, repos: twoRepos, snapshotRepos: ['backend'] } }, { now: NOW });
  assert.deepEqual(v(fromPlan), []);
  assert.equal(fromPlan.reviewRounds, 2);
  assert.equal(fromPlan.criticRoundLimit, 2);
  assert.ok(fromPlan.parts.every((p) => p.criticRounds === 0));
  assert.deepEqual(fromPlan.snapshotRepos, ['backend']);

  // Bad values.
  for (const [field, value, why] of [
    ['reviewRounds', 0, /^reviewRounds: a 0\.5 state/],
    ['reviewRounds', 'two', /^reviewRounds: a 0\.5 state/],
    ['snapshotRepos', [], /^snapshotRepos: the repos/],
    ['snapshotRepos', 'backend', /^snapshotRepos: the repos/],
    ['snapshotRepos', ['root'], /"root" holds the gitlinks/],
    ['snapshotRepos', ['mobile'], /"mobile" is not a repo of the run/],
  ]) {
    const bad = structuredClone(fromPlan);
    bad[field] = value;
    assert.ok(v(bad).some((e) => why.test(e)), `${field} ${JSON.stringify(value)}`);
  }
  // A state of 0.4 or before keeps what it had.
  const old = structuredClone(fromPlan);
  delete old.coordinatorEvents;
  old.reviewRounds = 0;
  assert.ok(!v(old).some((e) => e.startsWith('reviewRounds')));

  // An @latest in a hook or a gate is the sheet review's sixth list (11).
  const sheet = applyEvent(null, { event: 'propose', state: { ...base(), status: undefined, sheetReview: [{ id: 'R1', list: 'unpinned', part: null, text: 'gate `npx playwright@latest test` runs whatever version is out that day', evidence: '.claude/baton.json gates[1]', state: 'not pinned', answer: null }, { id: 'R2', list: 'ci-system', part: null, text: 'CI job `test` runs on Linux and the gates on Windows', evidence: '.github/workflows/ci.yml:8', state: 'red only after publishing', answer: null }] } }, { now: NOW });
  assert.deepEqual(v(sheet), []);
  const badList = structuredClone(sheet);
  badList.sheetReview[0].list = 'latest';
  assert.ok(v(badList).some((e) => /^sheetReview.*\.list: "latest" is not one of .*unpinned/.test(e)));
});

// A run paused for the usage limit (36, D-82), and a delegation of a row by name (D-89).
function pausedForLimit(resumeAt = '2999-01-01T03:00:00Z') {
  const s = runningState();
  s.status = 'paused';
  s.parts.find((p) => p.id === 'A').status = 'paused';
  s.paused = { at: '2026-12-03T11:00:00Z', from: 'running', parts: ['A'], next: null, held: [], waiting: null, reason: 'usage-limit', resumeAt };
  return s;
}
function delegate(s, row, scope = 'this run') {
  s.authority = { ...(s.authority || {}), delegated: [...(s.authority?.delegated || []), { row, scope, at: '2026-12-03T10:01:00Z', words: `delego ${row}` }] };
  return s;
}
const WAKE = (over = {}) => ({ id: 'cron_1', resumeAt: '2999-01-01T03:00:00Z', wakeAt: '2999-01-01T03:05:00Z', scheduledAt: '2026-12-03T11:00:00Z', status: 'scheduled', endedAt: null, why: null, ...over });

test('the usage limit\'s scheduled wake: only with usage-limit-wake delegated by name, five minutes after a known reset, at a run paused for the limit (L2, D-99)', () => {
  const v = (s) => validateState(s);
  const wakeErrors = (s) => v(s).filter((e) => e.startsWith('scheduledWake'));
  // Without the row delegated, a wake is refused.
  const none = pausedForLimit();
  none.scheduledWake = WAKE();
  assert.ok(wakeErrors(none).some((e) => e.includes('only with the row "usage-limit-wake" delegated')), JSON.stringify(v(none)));
  // A delegation of every row does not cover it: it is taken by name.
  const star = delegate(pausedForLimit(), '*', 'every delegable row');
  star.scheduledWake = WAKE();
  assert.ok(wakeErrors(star).some((e) => e.includes('"usage-limit-wake" delegated')));
  // Delegated, or in the repo's allow, it holds; wakeAt may be in the future.
  const ok = delegate(pausedForLimit(), 'usage-limit-wake');
  ok.scheduledWake = WAKE();
  assert.deepEqual(v(ok), []);
  const allowed = pausedForLimit();
  allowed.authority = { ...(allowed.authority || {}), allow: ['usage-limit-wake'] };
  allowed.scheduledWake = WAKE();
  assert.deepEqual(v(allowed), []);
  // Five minutes after the reset, and the reset is the paused run's.
  const early = delegate(pausedForLimit(), 'usage-limit-wake');
  early.scheduledWake = WAKE({ wakeAt: '2999-01-01T03:00:00Z' });
  assert.ok(wakeErrors(early).some((e) => e.startsWith('scheduledWake.wakeAt: five minutes after resumeAt')));
  // With no reset known (null), nothing is scheduled.
  const unknown = delegate(pausedForLimit(null), 'usage-limit-wake');
  unknown.scheduledWake = WAKE();
  assert.ok(wakeErrors(unknown).some((e) => e.startsWith('scheduledWake.resumeAt')));
  // Only while the run is paused for the limit.
  const running = delegate(runningState(), 'usage-limit-wake');
  running.scheduledWake = WAKE();
  assert.ok(wakeErrors(running).some((e) => e.includes('only while the run is paused for the usage limit')));
  // Fired or cancelled, it says when, and a cancelled one why; neither needs the row any more.
  const fired = runningState();
  fired.scheduledWake = WAKE({ status: 'fired', endedAt: '2026-12-03T11:30:00Z' });
  assert.deepEqual(v(fired), []);
  const cancelled = runningState();
  cancelled.scheduledWake = WAKE({ status: 'cancelled', endedAt: '2026-12-03T11:30:00Z', why: 'the person\'s word: «sigue»' });
  assert.deepEqual(v(cancelled), []);
  cancelled.scheduledWake.why = null;
  assert.ok(wakeErrors(cancelled).some((e) => e.startsWith('scheduledWake.why')));
  // A reset already past when it is seen schedules nothing: a wake at or before the time it was scheduled is refused.
  const late = delegate(pausedForLimit('2026-12-03T10:00:00Z'), 'usage-limit-wake');
  late.scheduledWake = WAKE({ resumeAt: '2026-12-03T10:00:00Z', wakeAt: '2026-12-03T10:05:00Z', scheduledAt: '2026-12-03T11:00:00Z' });
  assert.ok(wakeErrors(late).some((e) => e.startsWith('scheduledWake.wakeAt: later than scheduledAt')), JSON.stringify(v(late)));
  late.scheduledWake.scheduledAt = '2026-12-03T10:01:00Z';
  assert.deepEqual(wakeErrors(late), []);
  const noId = delegate(pausedForLimit(), 'usage-limit-wake');
  noId.scheduledWake = WAKE({ id: '' });
  assert.ok(wakeErrors(noId).some((e) => e.startsWith('scheduledWake.id')));
  const badStatus = delegate(pausedForLimit(), 'usage-limit-wake');
  badStatus.scheduledWake = WAKE({ status: 'pending' });
  assert.ok(wakeErrors(badStatus).some((e) => e.startsWith('scheduledWake.status')));
  const badTime = delegate(pausedForLimit(), 'usage-limit-wake');
  badTime.scheduledWake = WAKE({ scheduledAt: 'now' });
  assert.ok(wakeErrors(badTime).some((e) => e.startsWith('scheduledWake.scheduledAt')));
  const notObj = delegate(pausedForLimit(), 'usage-limit-wake');
  notObj.scheduledWake = 'cron_1';
  assert.ok(wakeErrors(notObj).some((e) => e.startsWith('scheduledWake: null, or')));
  // The summary names a scheduled wake, and no longer once it fired.
  assert.deepEqual(summary(ok).scheduledWake, { id: 'cron_1', wakeAt: '2999-01-01T03:05:00Z' });
  assert.equal(summary(fired).scheduledWake, undefined);
  const scheduledEnded = delegate(pausedForLimit(), 'usage-limit-wake');
  scheduledEnded.scheduledWake = WAKE({ endedAt: '2026-12-03T11:30:00Z' });
  assert.ok(wakeErrors(scheduledEnded).some((e) => e.startsWith('scheduledWake.endedAt: null')));
  // A new run starts with none.
  assert.equal(proposedState().scheduledWake, null);
  // A question of the person leaves it (D-115); the word that takes the run up before it cancels it in the same event.
  const spoken = delegate(pausedForLimit(), 'usage-limit-wake');
  spoken.scheduledWake = WAKE();
  assert.deepEqual(v(applyEvent(spoken, { event: 'update', person: '¿cómo va?' }, { now: NOW })), []);
  const go = { status: 'running', paused: null };
  assert.ok(wakeErrors(applyEvent(spoken, { event: 'update', person: 'sigue', set: go }, { now: NOW })).some((e) => /CronDelete/.test(e)));
  const after = applyEvent(spoken, { event: 'update', person: 'sigue', set: { ...go, 'scheduledWake.status': 'cancelled', 'scheduledWake.endedAt': '$now', 'scheduledWake.why': 'the person\'s word: sigue' } }, { now: NOW });
  assert.deepEqual([after.scheduledWake.status, wakeErrors(after)], ['cancelled', []]);
});

test('the scheduled wake\'s turn counts as a wake, resets no count, writes no presses entry and is traced as scheduled (L2, D-99)', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'state.json');
  const s = runningState();
  s.messagesSinceUser = 2;
  s.wakesSinceUser = 4;
  fs.writeFileSync(file, JSON.stringify(s));
  const presses = s.presses.length;
  const out = applyFile(file, { event: 'update', wake: true, trace: { origin: 'scheduled', decision: 'scheduled wake after the usage limit' } }, { now: new Date(NOW) });
  assert.equal(out.wakesSinceUser, 5);
  assert.equal(out.messagesSinceUser, 2);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).presses.length, presses);
  const line = fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).at(-1);
  assert.equal(line.origin, 'scheduled');
  // It is never the person's: an event of that turn with "person" is refused, and nothing is written.
  const before = fs.readFileSync(file, 'utf8');
  assert.throws(() => applyFile(file, { event: 'update', wake: true, person: 'sigue', trace: { origin: 'scheduled' } }), /not the person's/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  // In a state of 0.4 too (no coordinatorEvents), the scheduled turn is never the person's.
  const old = runningState();
  delete old.coordinatorEvents;
  assert.throws(() => applyEvent(old, { event: 'update', wake: true, person: 'sigue', trace: { origin: 'scheduled' } }, { now: NOW }), /not the person's/);
  // The person's word, later, resets the counts as always.
  assert.equal(applyFile(file, { event: 'update', person: 'sigue' }).wakesSinceUser, 0);
});

test('a run of 0.6 or 0.7 stopped at its quota is valid, goes on with any word of theirs, and keeps nothing of the old cap (D-114)', () => {
  const wait = { kind: 'quota', part: 'A', held: 'baton · answer for part A: yes', question: 'Nine messages since your last word', push: '2026-12-03T10:00:00Z' };
  for (const [pluginVersion, marks] of [['0.6.1', { warnedAt8: '2026-12-03T09:50:00Z', wakePushedAt: null }], ['0.7.0', { warnedAt8: '2026-12-03T09:50:00Z', wakePushedAt: 8, openAhead: 3 }]]) {
    const held = { ...runningState(), pluginVersion, upgrades: [], status: 'waiting', waiting: wait, messagesSinceUser: 9, wakesSinceUser: 9, ...marks };
    assert.deepEqual(validateState(held), [], pluginVersion);
    for (const words of ['Continuar', 'sigue', '¿cómo va?']) {
      const file = fileOf(held);
      const upgraded = applyFile(file, { event: 'upgrade', by: 'version' });
      assert.deepEqual([upgraded.status, upgraded.messagesSinceUser], ['waiting', 9]);
      const out = applyFile(file, [{ event: 'update', person: words, set: { status: 'running', waiting: null } }, { event: 'update', part: 'A', sent: 1 }]);
      assert.deepEqual([out.status, out.messagesSinceUser, out.wakesSinceUser], ['running', 1, 0], words);
      assert.equal('quota' in out, false);
      assert.deepEqual(validateFile(file), []);
    }
  }
});

test('a script of an older baton than the state writes nothing, offers no upgrade and says how to load the new one; it still reads (D-112)', () => {
  const [, major, minor, patch] = /^(\d+)\.(\d+)\.(\d+)/.exec(loadedPluginVersion());
  // The next power of ten sorts before this version as text (0.10.0 < 0.7.0), and after it as numbers.
  const later = `${major}.${10 ** minor.length}.0`;
  assert.ok(later < loadedPluginVersion());
  for (const stored of [later, `${major}.${minor}.${Number(patch) + 1}`]) {
    const file = fileOf({ ...runningState(), pluginVersion: stored, upgrades: [] });
    const before = fs.readFileSync(file, 'utf8');
    for (const ev of [{ event: 'update', wake: true }, { event: 'upgrade', by: 'version' }, [{ event: 'update', person: 'sigue' }]]) {
      const out = spawnSync(process.execPath, [script, 'apply', file, JSON.stringify(ev)], { encoding: 'utf8' });
      assert.equal(out.status, 1, JSON.stringify(ev));
      assert.equal(out.stdout, '', 'no upgrade is offered');
      for (const says of ['an old copy of baton', `${loadedPluginVersion()}'s`, `the state is of ${stored}`, 'Load /baton:event again', 'two levels above', 'repeat this write with PLUGIN/scripts/state.mjs']) assert.ok(out.stderr.includes(says), says);
    }
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    assert.equal(fs.existsSync(path.join(path.dirname(file), 'events.jsonl')), false);
    assert.equal(spawnSync(process.execPath, [script, 'validate', file]).status, 0, 'reading works');
  }
  // The same version, an earlier one and none, as before: written, with the `upgrade` offered for the last two.
  for (const [stored, offered] of [[loadedPluginVersion(), false], ['0.6.1', true], [undefined, true]]) {
    const s = { ...runningState(), pluginVersion: stored };
    if (stored === undefined) delete s.upgrades;
    assert.equal('upgrade' in applyFile(fileOf(s), { event: 'update', wake: true }), offered, String(stored));
  }
});

// ---- what the script reminds and checks since 0.6.1 (D-103)

// A state file in a folder of its own, and what `apply` prints for an event or a list of them.
const folders = [];
after(() => folders.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
function fileOf(state) {
  folders.push(tmpDir());
  const file = path.join(folders.at(-1), 'state.json');
  fs.writeFileSync(file, JSON.stringify(state));
  return file;
}
const applyTo = (state, events, at = NOW) => applyFile(fileOf(state), events, { now: new Date(at) });
const partOf = (s, id) => s.parts.find((p) => p.id === id);
// The same run launched by 0.6.1, which takes a refused start written alone (0.7.0 refuses it, D-109) and prints the chain.
const by061 = (s) => ({ ...s, pluginVersion: '0.6.1' });
const END_A = { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: USAGE(1) };
const doneA = (s = runningState()) => applyEvent(s, END_A, { now: NOW });

test('launch, next, reopen and a session event that starts a part print the rule for loading /baton:event (0a, D-103)', () => {
  const rule = /load \/baton:event with the Skill tool.*does not end in the notice.*Read PLUGIN\/skills\/event\/SKILL\.md whole.*names the files beside it that each event needs/;
  const approved = applyEvent(proposedState(), { event: 'approve', words: 'sí' }, { now: '2026-12-03T10:01:00Z' });
  assert.match(applyTo(approved, { event: 'launch', part: 'A', startSha: { root: SHA('a') }, set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') } }).eventSkill, rule);
  assert.match(applyTo(doneA(), { event: 'next', part: 'B', startSha: { root: SHA('b') } }).eventSkill, rule);
  assert.match(applyTo(deliveredState(), { event: 'reopen', kind: 'fix', words: 'x', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, LATER).eventSkill, rule);
  for (const start of ['start_session', 'create_session', 'card', 'message']) {
    assert.match(applyTo(launchedState(), { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, coordinator: COORD, trace: { start } }).eventSkill, rule, start);
  }
  // Without its `trace`, a session event that sets the part's startedAt starts it all the same.
  assert.match(applyTo(launchedState(), { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' } }).eventSkill, rule);
  // Anywhere in a list.
  assert.match(applyTo(runningState(), [END_A, { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { event: 'update', rows: 1, part: 'B' }]).eventSkill, rule);
  // An event that starts nothing says nothing: a quiet wake, a done, the transcript of a session at work.
  assert.equal(applyTo(runningState(), { event: 'update', wake: true }).eventSkill, undefined);
  assert.equal(applyTo(runningState(), END_A).eventSkill, undefined);
  assert.equal(applyTo(runningState(), { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a', transcript: 't.jsonl' } }).eventSkill, undefined);
});

test('the skills say the rule for loading /baton:event in the words the script prints (0a, D-104)', () => {
  const rule = applyTo(launchedState(), { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' } }).eventSkill.split(' PLUGIN is ')[0];
  const skill = (name) => fs.readFileSync(path.join(here, '..', '..', 'skills', name, 'SKILL.md'), 'utf8');
  const times = (text) => text.split(rule).length - 1;
  assert.deepEqual([times(skill('event')), times(skill('run')), times(skill('status'))], [1, 2, 3]);
  // A skill comes back from a compaction cut at about 60,000 characters: the order is in what comes back.
  for (const name of ['event', 'run']) assert.equal(times(skill(name).slice(0, 60000)), 1, name);
  // /baton:run does not fit: what comes back says where the steps past the cut are.
  const [back, lost] = [skill('run').slice(0, 60000), skill('run').slice(60000)];
  const told = back.split('**A compaction gives this text back cut**')[1]?.split('\n')[0] ?? '';
  for (const title of ['3. The person\'s answer', '4. The launch', 'Adding to a delivered run']) assert.ok(lost.includes(`\n## ${title}`) && told.includes(`"${title}"`), title);
});

test('the reviewer, the implementer, the brief and the list for a 0.6.0 run say how a gate of another folder runs in the same words (10a, D-104)', () => {
  const said = ['agents/reviewer.md', 'prompts/implementer.md', 'templates/brief.md', 'README.md'].map((f) => {
    const found = fs.readFileSync(path.join(here, '..', '..', f), 'utf8').match(/A gate with no expansion, a variable set in front .*? too(?: \(D-104, D-110\))?\./g);
    assert.equal(found?.length, 1, f);
    return found[0].replace(' (D-104, D-110)', '');
  });
  assert.equal(new Set(said).size, 1);
});

// r1 as it stood at 2026-12-21T00:08:40Z: delivered, reopened, FIX-1 done in its own session, FIX-2 next.
function r1State() {
  const T = (m) => `2026-12-04T09:${String(m).padStart(2, '0')}:00Z`;
  const delivered = deliveredState();
  delivered.parts.forEach((p) => { p.session = { archived: true, archiveTries: 0, id: `local_${p.id.toLowerCase()}`, name: `baton-demo-${p.id.toLowerCase()}` }; });
  let s = applyEvent(delivered, { event: 'reopen', kind: 'fix', words: 'he visto esto', startSha: { root: SHA('c') }, addParts: [fixPart(1), fixPart(2)] }, { now: T(0) });
  s = applyEvent(s, { event: 'session', part: 'FIX-1', session: { id: 'local_f1', name: 'baton-demo-f1' }, coordinator: COORD, sent: 1, trace: { start: 'start_session' } }, { now: T(1) });
  s = applyEvent(s, { event: 'done', part: 'FIX-1', inventory: INVENTORY, endSha: { root: SHA('d') }, rounds: 1, reviewerUsage: 'r1 ?' }, { now: T(8) });
  return applyEvent(s, { event: 'next', part: 'FIX-2', startSha: { root: SHA('d') }, trace: { start: 'start_session' } }, { now: T(8) });
}
// Its write of 00:09:00Z, as it was sent (the question shortened).
const R1_WRITE = { event: 'update', part: 'FIX-2', rows: 1, set: { waiting: { kind: 'start', question: 'FIX-2 starts on the person\'s next message', since: '$now' } }, trace: { origin: 'session', decision: 'FIX-2 start refused by the app on this event\'s turn', start: 'refused' } };
const R1_AT = '2026-12-04T09:09:00Z';

test('a refused start prints what is left of the chain, with the live sessions the state knows (1a, D-103)', () => {
  const r1 = r1State();
  assert.equal(r1.status, 'reopened');
  // r1's write, with the status it lacked: written, and the chain said with FIX-1's session.
  const waits = structuredClone(R1_WRITE);
  waits.set.status = 'waiting';
  const out = applyTo(r1, waits, R1_AT);
  assert.equal(out.status, 'waiting');
  assert.deepEqual(out.startChain.sessions, [{ part: 'FIX-1', id: 'local_f1', name: 'baton-demo-f1' }]);
  const steps = out.startChain.steps.join('\n');
  assert.match(steps, /"When the app will not start it" in \S+\/skills\/event\/start\.md[\s\S]*a live session of the run at the row takes the part[\s\S]*the card[\s\S]*own_initiative[\s\S]*with the card refused too, wait for the person/);
  assert.match(steps, /"status": "waiting", "waiting": \{ "kind": "start", "part": "FIX-2", "taskId": null/);
  // Read without the skill in front: the row comes before the message, and each dictated wait carries its push.
  const [head, live, asks] = out.startChain.steps;
  // The section's own numbers: with no yes for the subagent, (2) and (4); what is left after a wait well written; and the order with the other reminders.
  assert.deepEqual([live, asks].map((x) => x.slice(0, 3)), ['(2)', '(4)']);
  assert.match(head, /goes before the archives .*no longer due.*before a push/);
  assert.match(live, /approved implementer row where it differs.*set_session_effort.*set_session_model only when.*another version of the alias.*neither above this chat.*not at the row in model and effort does not take the part here.*the message that starts the part.*"actual": \{ "model", "effort" \}/);
  assert.match(asks, /\(a\) the live session, though below the row.*\(b\) the card.*"push": "\$now" \} \}, with a push notification.*\(c\) .*"push": "\$now" \} \}, with a push notification.*already tried the card and each session, only this wait is left, and nothing once it is written/);
  // A refused start written alone, before the next step of the chain, prints it too.
  assert.ok(applyTo(by061(r1), { event: 'update', part: 'FIX-2', trace: { start: 'refused' } }, R1_AT).startChain);
  // r0's list of 2026-12-16T22:07:35Z: the refused start, then the session event of the live session that takes the part.
  const r0 = [
    { event: 'update', part: 'FIX-2', sent: -1, trace: { origin: 'session', decision: 'start_session refused; no card taken', start: 'refused' } },
    { event: 'session', part: 'FIX-2', session: { id: 'local_f1', name: 'baton-demo-f1' }, actual: { model: 'opus', effort: 'medium' }, sent: 1, rows: 3, supervisorDecisions: 1, trace: { origin: 'session', start: 'message' } },
  ];
  const took = applyTo(r1, r0, R1_AT);
  assert.equal(took.startChain, undefined);
  assert.equal(took.status, 'reopened');
  // In the other order, the start came before the refusal: nothing carries the part.
  assert.ok(applyTo(by061(r1), [r0[1], r0[0]], R1_AT).startChain);
  // Another part's start does not carry this one.
  assert.ok(applyTo(by061(r1), [r0[0], { ...r0[1], part: 'FIX-1' }], R1_AT).startChain);
  // A session with no id yet has started nothing.
  assert.ok(applyTo(by061(r1), [r0[0], { event: 'session', part: 'FIX-2', session: { id: null, name: 'baton-demo-f2' } }], R1_AT).startChain);
  // The subagent, on the person's yes, carries it; the card taken leaves nothing of the chain.
  assert.equal(applyTo(r1, [r0[0], { event: 'next', part: 'FIX-2', startSha: { root: SHA('d') }, trace: { start: 'subagent' } }], R1_AT).startChain, undefined);
  assert.equal(applyTo(r1, [r0[0], { event: 'update', set: { status: 'waiting', waiting: { kind: 'start', part: 'FIX-2', taskId: 'task_1' } } }], R1_AT).startChain, undefined);
  // A session opened ahead that the app refused holds no part: no chain (D-92).
  assert.equal(applyTo(runningState(), { event: 'update', part: 'B', trace: { start: 'refused' } }).startChain, undefined);
  // An event of another matter says nothing.
  assert.equal(applyTo(r1, { event: 'update', wake: true }, R1_AT).startChain, undefined);
});

// A delivered run whose last part's session is gone, on each phase that starts a session of its own, with part A's still alive.
function closingStates() {
  const base = deliveredState();
  partOf(base, 'A').session = { archived: false, archiveTries: 0, id: 'local_a', name: 'baton-demo-a' };
  return {
    review: applyEvent({ ...base, status: 'running' }, { event: 'update', set: { status: 'closing', 'closing.phase': 'review' } }, { now: LATER }),
    'local-ci': applyEvent(base, { event: 'update', set: { status: 'closing', 'closing.phase': 'local-ci', 'delivery.localCi': { at: '$now', unavailable: ['root'], replica: 'sent', heads: { root: SHA('c') } } } }, { now: LATER }),
    steps: closeOn(base, ['qaMatrix']),
    close: applyEvent(base, { event: 'update', set: { status: 'closing', 'closing.phase': 'close' } }, { now: LATER }),
  };
}

test('the chain of a -final, -ci, -steps or -close session gives it to the part already done, with the run closing (D-104)', () => {
  const refused = { event: 'update', trace: { origin: 'session', start: 'refused' } };
  // What the chain orders: the live session becomes part B's, the message counted, the run back to closing and not "running".
  const sent = { event: 'session', part: 'B', session: { id: 'local_a', name: 'baton-demo-a' }, actual: { model: 'opus', effort: 'low' }, set: { status: 'closing', waiting: null }, push: { 'closing.sessions': 'local_a' }, sent: 1, trace: { origin: 'session', start: 'message' } };
  for (const [phase, s] of Object.entries(closingStates())) {
    const said = applyTo(by061(s), refused, LATER2).startChain;
    const [head, live, asks] = said.steps;
    assert.match(head, new RegExp(`the work of "closing.phase": "${phase}" \\("A session for the close's work" in \\S+/skills/event/start\\.md\\). Part B stays "done"`), phase);
    assert.equal(asks.match(/"kind": "start", "part": "B"/g).length, 2);
    assert.match(live, /part B's approved implementer row.*under part B's id, and a "session" event for part B.*"sent": 1.*"status": "closing", "waiting": null \}, never "running", and "push" \{ "closing\.sessions"/, phase);
    assert.ok(said.sessions.some((x) => x.id === 'local_a'), phase);
    // The wait of (4), and the message that ends it.
    const waits = applyEvent(s, { event: 'update', set: { status: 'waiting', waiting: { kind: 'start', part: 'B', taskId: null, push: '$now' } } }, { now: LATER2 });
    assert.equal(waits.status, 'waiting');
    const file = fileOf(waits);
    const took = applyFile(file, [refused, sent], { now: new Date(LATER2) });
    assert.deepEqual([took.status, took.startChain], ['closing', undefined], phase);
    const after = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual([after.closing.phase, after.closing.sessions, partOf(after, 'B').session.id, partOf(after, 'B').status], [phase, ['local_a'], 'local_a', 'done'], phase);
    // The refusal after it leaves the chain.
    assert.ok(applyTo(by061(waits), [sent, refused], LATER2).startChain, phase);
    // A silent wait is refused with the same words.
    assert.throws(() => applyTo(s, { event: 'update', set: { waiting: { kind: 'start', part: 'B', taskId: null } } }, LATER2), (e) => /Part B stays "done"/.test(e.errors.join('\n')), phase);
  }
  // A part's own start keeps the chain of a part, and so does a delivered run's with no phase on.
  assert.match(applyTo(by061(r1State()), { event: 'update', part: 'FIX-2', trace: { start: 'refused' } }, R1_AT).startChain.steps[1], /a "session" event for the part/);
  // With live-session-clear, the emptied session gets the whole prompt of the one refused.
  assert.match(applyTo(by061(delegate(closingStates().review, 'live-session-clear')), refused, LATER2).startChain.steps[1], /clear_session on it.*the whole prompt the refused session would have had.*without emptying\. Then the message/);
});

// The phase first: no `sent`, and the session the last part lost gives way, as a replacement's does (D-104).
const phaseFirst = (set, name) => ({ event: 'update', set: { status: 'closing', ...set }, parts: { B: { session: { name, id: null } } } });
const closeStart = (id, name, trace = { start: 'start_session' }) => ({
  event: 'session', part: 'B', session: { id, name }, actual: { model: 'claude-opus-5-6', effort: 'low' }, coordinator: COORD, sent: 1,
  set: { status: 'closing', waiting: null }, push: { 'closing.sessions': id }, trace,
});

test('a session for the close\'s work becomes the done part\'s, which stays as it ended (D-104)', () => {
  const kept = (p) => [p.status, p.startedAt, p.doneAt, p.endSha, p.implementer, p.reviewer, p.stalled ?? null];
  for (const [phase, s] of Object.entries(closingStates())) {
    partOf(s, 'B').implementer.actual = { model: 'claude-opus-5-6', effort: 'high', at: NOW };
    const name = `baton-demo-${phase}`;
    const first = applyEvent(s, phaseFirst({}, name), { now: LATER });
    assert.deepEqual([partOf(first, 'B').session.id, partOf(first, 'B').replacedSessions, first.messagesSinceUser], [null, ['local_b'], s.messagesSinceUser], phase);
    const on = applyEvent(first, closeStart('local_x', name), { now: LATER2 });
    const b = partOf(on, 'B');
    assert.deepEqual(kept(b), kept(partOf(s, 'B')), `${phase}: the part keeps its times, its commits and the model it ran on`);
    assert.deepEqual([b.session.id, b.session.name, b.session.actual.effort, b.replacedSessions], ['local_x', name, 'low', ['local_b']], phase);
    assert.deepEqual([on.status, on.closing.phase, on.closing.sessions, on.messagesSinceUser, on.lastSentAt, on.current], ['closing', phase, ['local_x'], s.messagesSinceUser + 1, LATER2, 'B'], phase);
  }
  // The part's `actual` a start lost is read from its own session, never from the close's.
  const lost = closingStates().review;
  delete partOf(lost, 'B').implementer.actual;
  const read = (st, id) => partOf(applyEvent(st, { event: 'session', part: 'B', session: { id, name: 'n' }, actual: { model: 'opus', effort: 'max' } }, { now: LATER2 }), 'B');
  assert.equal(read(lost, 'local_b').implementer.actual.effort, 'max');
  const taken = applyEvent(applyEvent(lost, phaseFirst({}, 'n'), { now: LATER }), closeStart('local_x', 'n'), { now: LATER2 });
  for (const p of [partOf(taken, 'B'), read(taken, 'local_x')]) assert.equal(p.implementer.actual, undefined);
  assert.equal(read(taken, 'local_x').session.actual.effort, 'max');
});

test('a phase stays on while its work goes on, whatever the status, and is null in every route where none can be (D-107)', () => {
  const at = { now: LATER2 };
  const phaseOf = (s) => s.closing?.phase ?? null;
  const wait = (waiting, more = {}) => ({ event: 'update', set: { status: 'waiting', waiting: { push: '$now', part: 'B', ...waiting }, ...more } });
  for (const [phase, s] of Object.entries(closingStates())) {
    // Kept: its session's waits, the local CI's comment, a pause of the run, a status left "running" by mistake.
    for (const w of [{ kind: 'blocked' }, { kind: 'question' }, { kind: 'quota' }, { kind: 'start', taskId: 't' }, { kind: 'publish', localCi: true }]) {
      const waits = applyEvent(s, wait(w), at);
      assert.equal(phaseOf(waits), phase, `${phase}, ${w.kind}`);
      for (const status of ['closing', 'running', 'paused']) assert.equal(phaseOf(applyEvent(waits, { event: 'update', set: { status, waiting: null } }, at)), phase, `${phase}, ${w.kind}, then ${status}`);
    }
    // Ended by the script: the run over, or a wait no phase asks, its answer included.
    for (const status of ['stopped', 'done-not-delivered', ...(phase === 'steps' ? [] : ['delivered'])]) assert.equal(phaseOf(applyEvent(s, { event: 'update', set: { status } }, at)), null, `${phase}, ${status}`);
    assert.equal(phaseOf(applyEvent(s, wait({ kind: 'blocked', findings: 'none' }), at)), phase, `${phase}, the register inside another wait`);
    for (const w of [{ kind: 'pause' }, { kind: 'prep' }, { kind: 'machine' }, { kind: 'publish' }, { kind: 'blocked', findings: 'start' }, { kind: 'blocked', findings: 'delivery' }]) {
      const kind = w.findings ?? w.kind;
      // The machine check holds a part that has not started, and never a session for a phase's work: its wait on the part done is refused.
      if (kind === 'machine') assert.throws(() => applyEvent(s, wait(w), at), /part B is done, and the machine check runs before a part starts, never before a session for the work of the delivery or the close/, phase);
      else assert.equal(phaseOf(applyEvent(s, wait(w), at)), null, `${phase}, ${kind}`);
      // A state of 0.6 that crosses with it: the answer's own event ends it, and one that starts a phase keeps what it writes.
      const crossed = { ...structuredClone(s), status: 'waiting', waiting: { ...w, part: 'B' } };
      assert.equal(phaseOf(applyEvent(crossed, { event: 'update', set: { status: 'running', waiting: null } }, at)), null, `${phase}, ${kind} answered`);
      assert.equal(phaseOf(applyEvent(crossed, { event: 'update', set: { status: 'closing', waiting: null, 'closing.phase': 'deliver' } }, at)), 'deliver');
      // «closing» written over it, with no phase: refused, with both ways out; and the way out passes.
      if (!w.findings) {
        assert.throws(() => applyTo(crossed, { event: 'update', person: 'x', set: { status: 'closing', waiting: null } }, LATER2), (e) => /needs one of review, .*the phase that is on.*"status": "running" with "closing\.phase": null/.test(e.errors.join('\n')), `${phase}, ${kind}`);
        assert.equal(applyTo(crossed, { event: 'update', person: 'x', set: { status: 'running', waiting: null, 'closing.phase': null } }, LATER2).status, 'running', `${phase}, ${kind}`);
      }
    }
  }
  // A partial delivery that failed left its phase, and the next part starts.
  const partial = applyEvent(doneA(), { event: 'update', set: { status: 'closing', 'closing.phase': 'deliver' } }, { now: NOW });
  assert.equal(phaseOf(applyEvent({ ...partial, status: 'running' }, { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW })), null);
  // A state of 0.6 with a phase left under a part at work: its first event ends it.
  const old = runningState();
  old.closing = { phase: 'review', steps: [], sessions: [] };
  assert.equal(phaseOf(applyEvent(old, { event: 'update', wake: true }, { now: NOW })), null);
  // The step's result opens its FIX with the run still waiting on the session, or "running"; and the FIX ends the phase.
  for (const status of ['waiting', 'running']) {
    const s = { ...closingStates().steps, status, waiting: status === 'waiting' ? { kind: 'blocked', part: 'B' } : null };
    const r = applyEvent(s, { event: 'reopen', kind: 'fix', step: 'qaMatrix', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, at);
    assert.deepEqual([r.status, r.waiting, phaseOf(r), r.reopens[0].from], ['reopened', null, null, 'closing'], status);
    assert.deepEqual(validateState(r, { now: new Date(LATER2) }), []);
  }
  // A redelivery under way takes no other FIX while it waits, as while it is "closing".
  let again = r1State();
  again = applyEvent(applyEvent(again, { event: 'session', part: 'FIX-2', session: { id: 'local_f2', name: 'n' } }, at), { event: 'done', part: 'FIX-2', inventory: INVENTORY, endSha: { root: SHA('e') }, rounds: 1, reviewerUsage: 'r1 ?' }, at);
  again = applyEvent(again, { event: 'update', set: { status: 'waiting', 'closing.phase': 'review', waiting: { kind: 'question', part: 'FIX-2', finalReview: true } } }, at);
  assert.throws(() => applyEvent(again, { event: 'reopen', kind: 'fix', words: 'x', addParts: [fixPart(3)] }, at), /not while it delivers/);
});

// The five phases with their session at work, from the statuses a session's result may find: `closing`, and `waiting` on its own window.
const phasesAtWork = () => Object.entries({ ...closingStates(), deliver: applyEvent({ ...deliveredState(), status: 'running' }, { event: 'update', set: { status: 'closing', 'closing.phase': 'deliver' } }, { now: LATER }) })
  .flatMap(([phase, s]) => [[phase, 'closing', s], [phase, 'waiting', applyEvent(s, { event: 'update', set: { status: 'waiting', waiting: { kind: 'blocked', part: 'B', question: 'q', push: '$now' } } }, { now: LATER })]]);
const limitOf = (from, parts, waiting = null) => ({ status: 'paused', waiting: null, paused: { at: '$now', from, parts, next: null, held: [], waiting, reason: 'usage-limit', resumeAt: '2026-12-04T10:30:00Z' } });
const AFTER_LIMIT = '2026-12-04T11:00:00Z';
const readBack = () => JSON.parse(fs.readFileSync(path.join(folders.at(-1), 'state.json'), 'utf8'));

test('the usage limit in a phase pauses the phase and not the part, and «continúa» brings the phase back (the Critic of part 5, F-1, D-107)', () => {
  for (const [phase, from, s] of phasesAtWork()) {
    const what = `${phase}, ${from}`;
    // As "The account's usage limit" writes it with a phase on.
    applyTo(s, { event: 'update', wake: true, set: limitOf('closing', []), parts: { B: { resultAt: '$now' } } }, LATER2);
    const paused = readBack();
    assert.deepEqual([paused.status, paused.closing.phase, partOf(paused, 'B').status], ['paused', phase, 'done'], what);
    // «continúa», and the scheduled wake, which is no word of the person.
    for (const by of [{ person: 'continúa' }, { wake: true, trace: { origin: 'scheduled' } }]) {
      applyTo(paused, { event: 'update', ...by, sent: 1, set: { status: 'closing', paused: null } }, AFTER_LIMIT);
      const back = readBack();
      assert.deepEqual([back.status, back.closing.phase, back.waiting, partOf(back, 'B').status], ['closing', phase, null, 'done'], what);
      applyTo(back, { event: 'update', wake: true }, AFTER_LIMIT);
      assert.equal(readBack().closing.phase, phase, `${what}: a quiet wake keeps it`);
    }
    // The part itself is never paused or put back to work, nor named in the pause: refused, with what to write.
    const refused = (ev) => assert.throws(() => applyTo(s, { event: 'update', ...ev }, LATER2), /done.*Leave the part's status alone.*"paused\.parts": \[\] and keeps "closing\.phase".*the phase's own message goes again/, what);
    refused({ set: limitOf('closing', ['B']), parts: { B: { status: 'paused' } } });
    refused({ set: limitOf('closing', ['B']) });
    refused({ parts: { B: { status: 'working' } } });
  }
  // A partial delivery whose limit falls while a session opened ahead for B asks: its question waits in the pause, and stands again beside the phase.
  const asks = { kind: 'blocked', part: 'B', question: 'q', push: LATER };
  const partial = applyEvent(applyEvent(doneA(), { event: 'update', set: { status: 'closing', 'closing.phase': 'deliver' } }, { now: LATER }), { event: 'update', set: { status: 'waiting', waiting: asks } }, { now: LATER });
  applyTo(partial, { event: 'update', wake: true, set: limitOf('closing', [], partial.waiting) }, LATER2);
  assert.deepEqual([readBack().status, readBack().waiting, readBack().paused.waiting.part, readBack().closing.phase], ['paused', null, 'B', 'deliver']);
  applyTo(readBack(), { event: 'update', person: 'continúa', sent: 1, set: { status: 'waiting', waiting: { ...partial.waiting, push: '$now' }, paused: null } }, AFTER_LIMIT);
  assert.deepEqual([readBack().status, readBack().waiting.part, readBack().current, readBack().closing.phase], ['waiting', 'B', 'A', 'deliver']);
  // A part that has not ended is paused and goes on as ever.
  applyTo(runningState(), { event: 'update', set: limitOf('running', ['A']), parts: { A: { status: 'paused' } } }, LATER2);
  assert.equal(partOf(readBack(), 'A').status, 'paused');
  applyTo(readBack(), { event: 'update', person: 'continúa', set: { status: 'running', paused: null }, parts: { A: { status: 'working' } } }, AFTER_LIMIT);
  assert.equal(partOf(readBack(), 'A').status, 'working');
});

// This test and the next two pass on 0.6.1's state.mjs too: they guard that the script takes the writes start.md orders.
test('what `limit.mjs` decides is written as `start.md` says: a send with no pause, and a pause ended at the app\'s continue (review of part 5, rounds 10 and 11, D-107)', () => {
  const working = applyEvent(runningState(), { event: 'update', wake: true, sent: 1, part: 'A' }, { now: '2026-12-10T20:18:00Z' });
  // The coordinator's turn of 2026-12-11, 03:21:43: part 8's result decided, and its session sent on. The same for a phase's.
  for (const [what, s, id] of [["a part's result", working, 'A'], ["a phase's result", closingStates().steps, 'B']]) {
    const now = '2026-12-11T03:21:43Z';
    applyTo(s, { event: 'update', wake: true, sent: 1, part: id, parts: { [id]: { resultAt: '2026-12-11T03:17:43Z' } } }, now);
    const on = readBack();
    assert.deepEqual([on.status, on.paused ?? null, on.closing?.phase ?? null, partOf(on, id).status, partOf(on, id).stalled ?? null], [s.status, null, s.closing?.phase ?? null, partOf(s, id).status, null], what);
    assert.deepEqual([on.lastSentAt, on.messagesSinceUser, on.wakesSinceUser], [now, s.messagesSinceUser + 1, s.wakesSinceUser + 1], `${what}: sent, and no word of the person`);
  }
  // `resume`: a pause of the limit's own ends in the app's turn, which is no word of the person.
  applyTo(working, { event: 'update', wake: true, set: limitOf('running', ['A']), parts: { A: { status: 'paused' } } }, '2026-12-10T21:20:35Z');
  const paused = readBack();
  applyTo(paused, { event: 'update', wake: true, sent: 1, set: { status: 'running', paused: null }, parts: { A: { status: 'working' } } }, '2026-12-10T22:22:15Z');
  assert.deepEqual([readBack().status, partOf(readBack(), 'A').status, readBack().wakesSinceUser], ['running', 'working', paused.wakesSinceUser + 1]);
  // `pause` in the person's own: the reset goes in and the pause stays theirs. «para» over the limit's makes it theirs.
  const theirs = { ...paused, paused: { ...paused.paused, reason: 'person', resumeAt: null } };
  applyTo(theirs, { event: 'update', wake: true, set: { 'paused.resumeAt': '2026-12-10T22:20:00.000Z' } }, '2026-12-10T21:21:00Z');
  assert.deepEqual([readBack().status, readBack().paused.reason, readBack().paused.resumeAt], ['paused', 'person', '2026-12-10T22:20:00.000Z']);
  applyTo(paused, { event: 'update', person: 'para', set: { 'paused.reason': 'person' } }, '2026-12-10T21:21:00Z');
  assert.deepEqual([readBack().status, readBack().paused.reason], ['paused', 'person']);
});

test('a question outlives the usage limit: the cut turn of a session that waits writes nothing, and a phase\'s pause keeps it, to the person\'s answer (the Critic of part 5, round 4, F-1)', () => {
  // A part's: `none` by `waiting` is the quiet row, and the answer goes to the session as if no limit had come.
  const wait = { kind: 'question', part: 'A', question: 'X or Y?', push: '$now' };
  applyTo(runningState(), { event: 'update', wake: true, set: { status: 'waiting', waiting: wait }, parts: { A: { resultAt: LATER } } }, LATER);
  applyTo(readBack(), { event: 'update', wake: true }, LATER2);
  assert.deepEqual([readBack().status, readBack().waiting.question, partOf(readBack(), 'A').noBlock ?? null], ['waiting', 'X or Y?', null]);
  applyTo(readBack(), { event: 'update', person: 'X', sent: 1, set: { status: 'running', waiting: null } }, LATER2);
  assert.deepEqual([readBack().status, readBack().waiting, partOf(readBack(), 'A').status], ['running', null, 'working']);
  // A phase's: a new result the limit stopped, with the question of `current` still asked. The pause keeps it whole and «continúa» asks it again.
  const phase = closingStates().steps;
  const asked = { kind: 'question', part: phase.current, question: 'one more round?', push: '$now' };
  applyTo({ ...phase, status: 'closing' }, { event: 'update', wake: true, set: { status: 'waiting', waiting: asked } }, LATER);
  const kept = readBack().waiting;
  applyTo(readBack(), { event: 'update', wake: true, set: limitOf('closing', [], kept), parts: { [phase.current]: { resultAt: LATER } } }, LATER2);
  assert.deepEqual([readBack().status, readBack().paused.waiting.question, readBack().closing.phase, partOf(readBack(), phase.current).status], ['paused', 'one more round?', 'steps', 'done']);
  applyTo(readBack(), { event: 'update', person: 'continúa', set: { status: 'waiting', waiting: { ...kept, push: '$now' }, paused: null } }, '2026-12-04T11:00:00Z');
  assert.deepEqual([readBack().status, readBack().waiting.question, readBack().closing.phase], ['waiting', 'one more round?', 'steps']);
  applyTo(readBack(), { event: 'update', person: 'sí', sent: 1, set: { status: 'closing', waiting: null } }, '2026-12-04T11:01:00Z');
  assert.deepEqual([readBack().status, readBack().waiting, readBack().closing.phase], ['closing', null, 'steps']);
});

test('a pause that learns its reset later takes the wake then (review round 12 of part 5, F-6)', () => {
  const s = delegate(pausedForLimit(null), 'usage-limit-wake');
  applyTo(s, { event: 'update', wake: true, set: { 'paused.resumeAt': '2026-12-04T10:30:00Z' } }, LATER2);
  assert.equal(readBack().paused.reason, 'usage-limit');
  applyTo(readBack(), { event: 'update', set: { scheduledWake: { id: 'cron-1', resumeAt: '2026-12-04T10:30:00Z', wakeAt: '2026-12-04T10:35:00Z', scheduledAt: '$now', status: 'scheduled', endedAt: null, why: null } } }, LATER2);
  assert.equal(readBack().scheduledWake.status, 'scheduled');
  // The two times are the same reset, whichever of them has milliseconds (the replay in the lab, D-112).
  const mixed = { ...readBack(), paused: { ...readBack().paused, resumeAt: '2026-12-04T10:30:00.000Z' } };
  assert.deepEqual(validateState(mixed).filter((e) => e.includes('scheduledWake')), []);
  mixed.paused.resumeAt = '2026-12-04T10:30:01Z';
  assert.ok(validateState(mixed).some((e) => e.startsWith('scheduledWake.resumeAt')));
});

test('a part ended that 0.6 left "paused" or "working" in a phase is done again at the first event, and the output says so (the Critic of part 5, F-1, D-107)', () => {
  for (const [phase, from, now] of phasesAtWork()) {
    const s = { ...structuredClone(now), pluginVersion: '0.6.1' };
    const what = `${phase}, ${from}`;
    // The pause and the way back as 0.6.1 writes them, the first of them already in the state.
    const paused = { ...structuredClone(s), status: 'paused', waiting: null, paused: { ...limitOf(from, ['B'], s.waiting).paused, at: LATER } };
    partOf(paused, 'B').status = 'paused';
    const held = applyTo(paused, { event: 'update', wake: true }, LATER2);
    assert.match(held.repaired.join(), /part B stays "done": it ended at /, what);
    assert.deepEqual([readBack().status, readBack().paused.parts, readBack().closing.phase], ['paused', [], phase], what);
    const out = applyTo(paused, { event: 'update', person: 'continúa', sent: 1, set: { status: from === 'closing' ? 'closing' : 'running', paused: null }, parts: { B: { status: 'working' } } }, AFTER_LIMIT);
    assert.match(out.repaired.join(), /part B stays "done"/, what);
    assert.deepEqual([readBack().status, readBack().closing.phase, partOf(readBack(), 'B').status], [from === 'closing' ? 'closing' : 'running', phase, 'done'], what);
    // Continued already under 0.6.1: the part "working" under a phase; a quiet wake, or the `upgrade`, is its first event.
    const gone = { ...structuredClone(s), status: 'closing', waiting: null };
    partOf(gone, 'B').status = 'working';
    // It is mended before the event is read: a second `done` of it is refused, as of any part done.
    assert.throws(() => applyTo(gone, { event: 'done', part: 'B', inventory: INVENTORY, endSha: { root: SHA('f') }, rounds: 1, reviewerUsage: USAGE(1) }, AFTER_LIMIT), /part B is "done": only a part at work is done/, what);
    for (const first of [{ event: 'update', wake: true }, { event: 'upgrade', by: 'version', applied: [], pending: [] }]) {
      assert.ok(applyTo(gone, first, AFTER_LIMIT).repaired, what);
      assert.deepEqual([readBack().status, readBack().closing.phase, partOf(readBack(), 'B').status], ['closing', phase, 'done'], `${what}, ${first.event}`);
    }
  }
});

test('"closing" over a part at work is refused with the part\'s name, and a phase left under a FIX is null from its done (the Critic of part 5, F-1 and F-5, D-107)', () => {
  assert.throws(() => applyTo(runningState(), { event: 'update', set: { status: 'closing' } }), (e) => /the current part is not "done": A is "working", so its own work goes on/.test(e.errors.join('\n')));
  // 0.6.1 in the middle of a close step's FIX, with "steps" kept: its first event here is the FIX's done.
  const fix = applyEvent(closingStates().steps, { event: 'reopen', kind: 'fix', step: 'qaMatrix', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, { now: LATER });
  const left = applyEvent(fix, { event: 'session', part: 'FIX-1', session: { id: 'local_f1', name: 'baton-demo-f1' } }, { now: LATER });
  left.closing.phase = 'steps';
  left.pluginVersion = '0.6.1';
  applyTo(left, { event: 'done', part: 'FIX-1', inventory: INVENTORY, endSha: { root: SHA('d') }, rounds: 1, reviewerUsage: 'r1 ?' }, LATER2);
  assert.deepEqual([readBack().status, readBack().closing.phase, partOf(readBack(), 'FIX-1').status], ['reopened', null, 'done']);
});

test('an update tells the chat to load /baton:event again, and the plugin\'s folder is a path (the Critic of part 5, F-5, D-107)', () => {
  const old = { ...runningState(), pluginVersion: '0.6.1' };
  const said = applyTo(old, { event: 'upgrade', by: 'version', applied: [], pending: [] }).eventSkill;
  assert.match(said, /^baton was updated: .*does not count as loaded.*load \/baton:event with the Skill tool/);
  assert.ok(fs.existsSync(path.join(said.split(' PLUGIN is ')[1], 'skills/event/SKILL.md')), said);
  assert.equal(applyTo(old, { event: 'update', wake: true }).eventSkill, undefined);
});

test('every file of the skills that the script names in a message has the plugin\'s folder (D-107)', () => {
  const code = fs.readFileSync(path.join(here, '..', 'state.mjs'), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && !l.includes(".replaceAll('skills/'"));
  assert.deepEqual(code.filter((l) => /(?<!PLUGIN\}?\/)skills\/(event|run|status)\//.test(l)), []);
});

test('a close step\'s FIX whose start and card are refused is taken by the -steps session, the only one alive; a -final or -close one takes no part (D-104)', () => {
  const failed = (name) => {
    const s = closingStates().steps;
    partOf(s, 'A').session.archived = true;
    const on = applyEvent(applyEvent(s, phaseFirst({}, name), { now: LATER }), closeStart('local_x', name), { now: LATER });
    return applyEvent(on, { event: 'reopen', kind: 'fix', step: 'qaMatrix', startSha: { root: SHA('c') }, addParts: [fixPart(1)] }, { now: LATER2 });
  };
  const refused = { event: 'update', part: 'FIX-1', trace: { origin: 'session', start: 'refused' } };
  const offered = (name) => applyTo(by061(failed(name)), refused, LATER2).startChain.sessions.map((x) => x.id);
  assert.deepEqual(['steps', 'ci', 'final', 'close'].map((k) => offered(`baton-demo-${k}`)), [['local_x'], ['local_x'], [], []]);
  // A run of 0.6.0 that crosses in the middle of its close holds no id of a -final in `closing.sessions`.
  const crossed = failed('baton-demo-final');
  crossed.closing.sessions = [];
  assert.deepEqual(applyTo(by061(crossed), refused, LATER2).startChain.sessions, []);
  const file = fileOf(failed('baton-demo-steps'));
  const took = applyFile(file, [refused, { event: 'session', part: 'FIX-1', session: { id: 'local_x', name: 'baton-demo-steps' }, actual: { model: 'opus', effort: 'high' }, sent: 1, trace: { origin: 'session', start: 'message' } }], { now: new Date(LATER2) });
  assert.deepEqual([took.status, took.startChain], ['reopened', undefined]);
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  const [b, fix] = [partOf(after, 'B'), partOf(after, 'FIX-1')];
  assert.deepEqual([after.current, fix.status, fix.session.id, fix.startedAt, fix.implementer.actual.effort], ['FIX-1', 'working', 'local_x', LATER2, 'high']);
  assert.deepEqual([b.status, b.session.id, after.closing.phase, stepsOf(after), after.closing.steps[0].fix], ['done', 'local_x', null, ['qaMatrix:working'], ['FIX-1']]);
});

test('/baton:event names the four sessions for the close\'s work in every list of them, but the one of those that take no part (D-104)', () => {
  // The lists are in the skill's files, by event since 0.7 (D-107).
  const folder = path.join(here, '..', '..', 'skills', 'event');
  const text = ['SKILL.md', 'start.md', 'answer.md', 'reopen.md', 'resume.md'].map((f) => fs.readFileSync(path.join(folder, f), 'utf8')).join('\n');
  const lists = text.match(/`(?:baton-<run12>)?-(?:final|ci|steps|close)`(?:(?:, or |, | or )`(?:baton-<run12>)?-(?:final|ci|steps|close)`)+/g) ?? [];
  // Step 3 of the chain: a `-ci` or `-steps` session may take a part, as in 0.6.0, or a close step's FIX would wait for the person.
  const noPart = '`baton-<run12>-close` or `-final`';
  assert.equal(lists.filter((l) => l === noPart).length, 1);
  assert.ok(text.includes(`never one in a part's \`replacedSessions\`, nor ${noPart}`));
  assert.ok(lists.length >= 6, `${lists.length} lists`);
  for (const list of lists.filter((l) => l !== noPart)) assert.deepEqual(list.match(/final|ci|steps|close/g).sort(), ['ci', 'close', 'final', 'steps'], list);
});

test('archiveDue: the session that took the close\'s work is due once, at the close, as the last part\'s (D-104)', () => {
  const s = closingStates().close;
  s.archiveSessions = true;
  const due = (st) => (applyTo(st, { event: 'update', rows: 1, part: 'B' }, LATER2).archiveDue?.sessions ?? []).map((x) => `${x.part} ${x.id}`);
  assert.deepEqual(due(s), ['A local_a']);
  // B's session is gone: A's is the last the run has, and may have to take the work (D-114).
  const gone = applyEvent(s, phaseFirst({}, 'baton-demo-close'), { now: LATER });
  assert.deepEqual(due(gone), []);
  const shared = applyEvent(gone, closeStart('local_a', 'baton-demo-a', { start: 'message' }), { now: LATER });
  assert.deepEqual(due(shared), [], 'part A\'s session holds the close\'s work: it waits for the close');
  const own = applyEvent(gone, closeStart('local_x', 'baton-demo-close'), { now: LATER });
  assert.deepEqual(due(own), ['A local_a']);
  const end = (st) => applyEvent(st, { event: 'update', set: { status: 'delivered', 'closing.phase': null, closedAt: '$now' } }, { now: LATER2 });
  assert.deepEqual([due(end(shared)), due(end(own))], [['B local_a'], ['A local_a', 'B local_x']]);
});

test('what the script says of a call on a session names its "session", the label of get_session (13, D-104)', () => {
  const label = /"session": the "label" that session's get_session gave in this turn/;
  const live = applyTo(by061(delegate(r1State(), 'live-session-clear')), { event: 'update', part: 'FIX-2', trace: { start: 'refused' } }, R1_AT).startChain.steps[1];
  assert.match(live, /set_session_effort.*set_session_model only when.*each with "session": the "label".*clear_session on it, alone in its message, with the same "session"/);
  const s = closingStates().review;
  s.archiveSessions = true;
  assert.match(applyTo(s, { event: 'update', rows: 1, part: 'B' }, LATER2).archiveDue.why, label);
});

test('the chain empties the live session first when live-session-clear is delegated by name (1a, D-103)', () => {
  const live = (s) => applyTo(by061(s), { event: 'update', part: 'FIX-2', trace: { start: 'refused' } }, R1_AT).startChain.steps[1];
  assert.match(live(delegate(r1State(), 'live-session-clear')), /Then get_session again.*"live-session-clear" is delegated.*clear_session on it, alone in its message.*complete start.*refused.*without emptying.*Then the message that starts the part/);
  // Off by default, and words that delegate every row do not turn it on.
  assert.ok(!live(r1State()).includes('clear_session'));
  assert.ok(!live(delegate(r1State(), '*', 'every delegable row')).includes('clear_session'));
  // The refusal's message, r1's own case, carries it too.
  assert.throws(() => applyTo(delegate(r1State(), 'live-session-clear'), R1_WRITE, R1_AT), (e) => e.errors.join('\n').includes('clear_session on it'));
});

test('the chain\'s sessions: the last part done first, once each, none archived or replaced (1a, D-103)', () => {
  const s = r1State();
  const refused = { event: 'update', part: 'FIX-2', trace: { start: 'refused' } };
  const of = (st) => applyTo(by061(st), refused, R1_AT).startChain.sessions.map((x) => [x.part, x.id]);
  assert.deepEqual(of(s), [['FIX-1', 'local_f1']]);
  partOf(s, 'A').session.archived = false;
  partOf(s, 'B').session.archived = false;
  partOf(s, 'A').doneAt = '2026-12-03T10:30:00Z';
  assert.deepEqual(of(s), [['FIX-1', 'local_f1'], ['B', 'local_b'], ['A', 'local_a']]);
  // One session with two parts comes once, by its last part; an id some part lost is not offered.
  partOf(s, 'A').session.id = 'local_f1';
  assert.deepEqual(of(s), [['FIX-1', 'local_f1'], ['B', 'local_b']]);
  partOf(s, 'A').session.id = 'local_a';
  partOf(s, 'A').replacedSessions = ['local_b'];
  assert.deepEqual(of(s), [['FIX-1', 'local_f1'], ['A', 'local_a']]);
});

test('a wait for a start that leaves the run going is refused, with the chain in its message (1b, D-103)', () => {
  const r1 = r1State();
  const file = fileOf(r1);
  const before = fs.readFileSync(file, 'utf8');
  assert.throws(() => applyFile(file, R1_WRITE, { now: new Date(R1_AT) }), (e) => {
    assert.match(e.message, /"waiting" of kind "start" leaves the run "reopened": write "status": "waiting" in the same "set" \("Escalating" in \/baton:event\)/);
    const said = e.errors.join('\n');
    assert.match(said, /When the app will not start it[\s\S]*live session[\s\S]*the card[\s\S]*with the card refused too, wait for the person/);
    assert.match(said, /baton-demo-f1 \(part FIX-1, local_f1\)/);
    return true;
  });
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'nothing was written');
  assert.ok(!fs.existsSync(path.join(path.dirname(file), 'events.jsonl')));
  // In a state of 0.6.0 too, and with the kind written by its path.
  assert.throws(() => applyTo({ ...r1, pluginVersion: '0.6.0', upgrades: [] }, R1_WRITE, R1_AT), /leaves the run "reopened"/);
  assert.throws(() => applyTo(r1, { event: 'update', set: { 'waiting.kind': 'start' } }, R1_AT), /leaves the run "reopened"/);
  // The status may come in another event of the list, or be there already.
  applyTo(r1, [R1_WRITE, { event: 'update', set: { status: 'waiting' } }], R1_AT);
  // What counts is how the list leaves the run: a wait that a later event undoes by its status alone is refused, and one it clears is not.
  const wait = { event: 'update', set: { status: 'waiting', waiting: { kind: 'start', part: 'FIX-2', taskId: null } } };
  assert.throws(() => applyTo(r1, [wait, { event: 'update', set: { status: 'running' } }], R1_AT), /leaves the run "reopened"/);
  applyTo(r1, [wait, { event: 'update', set: { status: 'running', waiting: null } }], R1_AT);
  // A waiting already answered that stayed in the state does not block what comes after it.
  applyTo({ ...r1, waiting: { kind: 'start', part: 'FIX-2', taskId: 'task_1' } }, { event: 'update', wake: true }, R1_AT);
});

test('a wait for a start is refused in a run still paused: the usage limit\'s scheduled wake (1b, D-103)', () => {
  const LIMIT = '2026-12-04T09:20:00Z';
  let s = delegate(r1State(), 'usage-limit-wake');
  s = applyEvent(s, { event: 'update', set: { status: 'paused', paused: { at: '$now', from: 'reopened', parts: ['FIX-2'], next: null, held: [], waiting: null, reason: 'usage-limit', resumeAt: '2026-12-04T10:00:00Z' } }, parts: { 'FIX-2': { status: 'paused' } } }, { now: LIMIT });
  s = applyEvent(s, { event: 'update', set: { scheduledWake: { id: 'cron_1', resumeAt: '2026-12-04T10:00:00Z', wakeAt: '2026-12-04T10:05:00Z', scheduledAt: '$now', status: 'scheduled', endedAt: null, why: null } } }, { now: LIMIT });
  // The wake's first write leaves the run paused; then the app refuses the part's start in that automatic turn.
  const file = fileOf(s);
  const at = { now: new Date('2026-12-04T10:05:10Z') };
  assert.equal(applyFile(file, { event: 'update', wake: true, set: { 'scheduledWake.status': 'fired', 'scheduledWake.endedAt': '$now' }, trace: { origin: 'scheduled' } }, at).status, 'paused');
  const silent = { event: 'update', part: 'FIX-2', set: { waiting: { kind: 'start', part: 'FIX-2', taskId: null } }, trace: { origin: 'scheduled', start: 'refused' } };
  assert.throws(() => applyFile(file, silent, at), /leaves the run "paused": write "status": "waiting"/);
  assert.equal(applyFile(file, { ...silent, set: { ...silent.set, status: 'waiting', paused: null }, parts: { 'FIX-2': { status: 'working' } } }, at).status, 'waiting');
});

test('the writes the skills order around a wait pass as they are written there (1, D-103)', () => {
  const r1 = r1State();
  const waitingOn = (waiting, at = R1_AT) => applyEvent(r1, { event: 'update', set: { status: 'waiting', waiting } }, { now: at });
  // «The card», and the same card proposed again with the run waiting already.
  const card = { event: 'update', set: { status: 'waiting', waiting: { kind: 'start', part: 'FIX-2', taskId: 'task_1' } }, parts: { 'FIX-2': { session: { name: 'baton-demo-f2', id: null } } } };
  assert.equal(applyTo(r1, card, R1_AT).startChain, undefined);
  assert.equal(applyTo(waitingOn({ kind: 'start', part: 'FIX-2', taskId: 'task_1' }), { event: 'update', set: { waiting: { kind: 'start', part: 'FIX-2', taskId: 'task_2' } } }, R1_AT).status, 'waiting');
  // «No live session»: the wait for the person, which still prints the chain.
  const alone = applyTo(r1, { event: 'update', set: { status: 'waiting', waiting: { kind: 'start', part: 'FIX-2', taskId: null } } }, R1_AT);
  assert.equal(alone.status, 'waiting');
  assert.ok(alone.startChain);
  // «The account's usage limit», with a start still waiting: it copies `waiting` and leaves it.
  const held = waitingOn({ kind: 'start', part: 'FIX-2', taskId: null });
  const paused = { event: 'update', set: { status: 'paused', paused: { at: '$now', from: 'waiting', parts: ['FIX-2'], next: null, held: [], waiting: held.waiting, reason: 'usage-limit', resumeAt: null } }, parts: { 'FIX-2': { status: 'paused' } } };
  assert.equal(applyTo(held, paused, R1_AT).status, 'paused');
  // «Resuming» asks it again.
  const back = applyEvent(held, paused, { now: R1_AT });
  assert.equal(applyTo(back, { event: 'update', person: 'continúa', set: { status: 'waiting', waiting: held.waiting, paused: null }, parts: { 'FIX-2': { status: 'working' } } }, R1_AT).status, 'waiting');
  // A start message the app refused: taken back and escalated in one update, as the quota's or as blocked; no chain.
  const shared = applyEvent(r1, { event: 'session', part: 'FIX-2', session: { id: 'local_f1', name: 'baton-demo-f1' }, sent: 1, trace: { start: 'message' } }, { now: R1_AT });
  for (const kind of ['quota', 'blocked']) {
    const out = applyTo(shared, { event: 'update', part: 'FIX-2', sent: -1, set: { current: 'FIX-1', status: 'waiting', waiting: { kind, part: 'FIX-2', held: 'the start of FIX-2' } }, trace: { start: 'refused' } }, R1_AT);
    assert.equal(out.status, 'waiting');
    assert.equal(out.startChain, undefined, kind);
  }
  // A delivered run whose `pull --ff-only` failed stays delivered, and the local CI's comment asks with no status.
  assert.equal(applyTo(deliveredState(), { event: 'update', set: { waiting: { kind: 'blocked', question: 'Not possible to fast-forward' } } }, R1_AT).status, 'delivered');
  assert.equal(applyTo(deliveredState(), { event: 'update', set: { waiting: { kind: 'publish', localCi: true } } }, R1_AT).status, 'delivered');
});

test('atLeast compares versions number by number, and no version is older than any (D-103)', () => {
  for (const v of ['0.6.1', '0.6.2', '0.6.10', '0.7.0', '0.10.0', '1.0.0']) assert.equal(atLeast(v, '0.6.1'), true, v);
  for (const v of ['0.6.0', '0.5.9', '0.0.10', null, undefined, '', 'dev']) assert.equal(atLeast(v, '0.6.1'), false, String(v));
});

test('a session this chat started carries this chat\'s effort, in a state of 0.6.1 (2c, D-103)', () => {
  const launched = launchedState();
  const start = (how, extra = {}) => ({ event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, sent: 1, trace: { start: how }, ...extra });
  for (const how of ['start_session', 'create_session']) {
    assert.throws(() => applyTo(launched, start(how)), new RegExp(`"start": "${how}" needs "coordinator": \\{ "sessionId", "model", "effort" \\}.*"startEffort": the effort the start asked for.*"Started" in "The next part's session" of \\S+/skills/event/start\\.md`));
    assert.equal(applyTo(launched, start(how, { coordinator: COORD })).startBelow, undefined);
    // Without its effort the ceiling was not read; one that could not be read is said, and passes.
    for (const effort of [undefined, null, '', ' ']) assert.throws(() => applyTo(launched, start(how, { coordinator: { ...COORD, effort } })), /needs "coordinator".*write "effort": "unknown"/, String(effort));
    assert.equal(applyTo(launched, start(how, { startEffort: 'low', coordinator: { ...COORD, effort: 'unknown' } })).startBelow, undefined);
    // A state of 0.6.0, or of no version, is asked for nothing.
    for (const pluginVersion of ['0.6.0', null]) applyTo({ ...launched, pluginVersion }, start(how));
  }
  // A card's session, a message to a live one and a transcript stored later are not starts this chat raised.
  for (const how of ['card', 'message']) applyTo(launched, start(how));
  applyTo(launched, { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' } });
  // A replacement's `session` with no id yet, written before its start, is asked for nothing either.
  applyTo(launched, start('start_session', { session: { id: null, name: 'baton-demo-a' }, sent: undefined }));
  // An update of baton with the run alive asks for it from its `upgrade` on, in the same list too.
  const old = { ...launched, pluginVersion: '0.6.0' };
  assert.throws(() => applyTo(old, [{ event: 'upgrade', by: 'version' }, start('start_session')]), /event 2 of 2: .*needs "coordinator"/);
  // The sessions opened ahead at the launch carry the same coordinator, each in its event.
  const ahead = { ...launched, openAhead: 1 };
  const b = { event: 'session', part: 'B', session: { id: 'local_b', name: 'baton-demo-b' }, ahead: true, sent: 1, trace: { start: 'start_session' } };
  assert.throws(() => applyTo(ahead, [start('start_session', { coordinator: COORD }), b]), /needs "coordinator"/);
  applyTo(ahead, [start('start_session', { coordinator: COORD }), { ...b, coordinator: COORD }]);
});

test('startBelow: a start asked for less than its row and than this chat is said (2c, D-103)', () => {
  // A's row is sonnet medium, B's opus high; as r1's P4: the chat went up to xhigh and the start still asked for less.
  const s = { ...launchedState(), openAhead: 1 };
  const at = (row, startEffort, effort) => {
    const st = structuredClone(s);
    partOf(st, 'A').implementer.effort = row;
    return applyTo(st, { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, sent: 1, startEffort, coordinator: { ...COORD, effort }, trace: { start: 'start_session' } }).startBelow;
  };
  const said = at('xhigh', 'high', 'xhigh');
  assert.deepEqual(said.starts, [{ part: 'A', startEffort: 'high', row: 'xhigh', coordinator: 'xhigh', raiseTo: 'xhigh' }]);
  assert.match(said.why, /Raise it now to its "raiseTo", in any turn.*set_session_effort with "session": the "label".*"Started" in "The next part's session" of \S+\/skills\/event\/start\.md/);
  // The raise is ordered whether the row is at this chat's effort, below it or above it, up to what asks no one (D-109).
  assert.deepEqual([at('medium', 'low', 'high'), at('high', 'medium', 'high'), at('max', 'medium', 'high')].map((x) => [x.starts[0].startEffort, x.starts[0].raiseTo]), [['low', 'medium'], ['medium', 'high'], ['medium', 'high']]);
  // At its row, or at the chat's when the row is above it: nothing to say.
  assert.equal(at('medium', 'medium', 'xhigh'), undefined);
  assert.equal(at('xhigh', 'high', 'high'), undefined);
  // Left out, or an effort this script does not know: nothing.
  assert.equal(at('xhigh', undefined, 'xhigh'), undefined);
  assert.equal(at('xhigh', 'ultra', 'xhigh'), undefined);
  // One line per start of the list.
  const both = applyTo(s, [
    { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, sent: 1, startEffort: 'low', coordinator: COORD, trace: { start: 'start_session' } },
    { event: 'session', part: 'B', session: { id: 'local_b', name: 'baton-demo-b' }, ahead: true, sent: 1, startEffort: 'medium', coordinator: COORD, trace: { start: 'start_session' } },
  ]).startBelow;
  assert.deepEqual(both.starts.map((x) => x.part), ['A', 'B']);
});

test('chatNeeds: what this chat lacks to start every implementer at its row (2, D-113)', () => {
  // A on sonnet medium, B on opus high; the chat on opus high.
  const table = (rows = {}, coordinator = COORD) => {
    const { status: _s, ...state } = proposedState();
    for (const [id, row] of Object.entries(rows)) Object.assign(partOf(state, id), row);
    return { event: 'propose', state: { ...state, coordinator } };
  };
  const needs = (rows, coordinator) => applyFile(path.join(tmpDir(), 'state.json'), table(rows, coordinator), { now: new Date(NOW) }).chatNeeds;
  const row = (model, effort) => ({ implementer: { model, effort, skills: [] } });
  // Above in effort, in model, in both by two parts, and the chat at the rows or above.
  assert.deepEqual(needs({ B: row('opus', 'xhigh') }), { model: null, effort: 'xhigh', parts: ['B'] });
  assert.deepEqual(needs({ B: row('claude-fable-5-2', 'high') }), { model: 'claude-fable-5-2', effort: null, parts: ['B'] });
  assert.deepEqual(needs({ A: row('sonnet', 'max'), B: row('fable', 'high') }), { model: 'fable', effort: 'max', parts: ['A', 'B'] });
  assert.equal(needs({}), undefined);
  assert.equal(needs({}, { ...COORD, model: 'claude-fable-5-2', effort: 'max' }), undefined);
  // The highest of several; another version of the family is no difference; an effort nobody knows compares with nothing.
  assert.equal(needs({ A: row('opus', 'xhigh'), B: row('opus', 'max') }).effort, 'max');
  assert.equal(needs({ B: row('claude-opus-5-6', 'high') }), undefined);
  assert.equal(needs({ B: row('opus', 'xhigh') }, { ...COORD, effort: 'unknown' }), undefined);
  // A reviewer, a Critic and the pause worker are subagents: no ceiling.
  assert.equal(needs({ B: { ...row('opus', 'high'), reviewer: { model: 'fable', effort: 'max' }, critic: { model: 'claude-fable-5-2', effort: 'max' } } }), undefined);

  // A `revise` that lowers the row ends it; the yes prints it, and so does this chat read again, until it reaches the rows.
  const at = (sec) => ({ now: new Date(`2026-12-03T12:00:0${sec}Z`) });
  const file = path.join(tmpDir(), 'state.json');
  applyFile(file, table({ B: row('opus', 'xhigh') }), at(0));
  assert.equal(applyFile(file, { event: 'revise', parts: { B: { 'implementer.effort': 'high' } } }, at(1)).chatNeeds, undefined);
  assert.deepEqual(applyFile(file, { event: 'revise', parts: { B: { 'implementer.effort': 'xhigh' } } }, at(2)).chatNeeds.parts, ['B']);
  assert.deepEqual(applyFile(file, { event: 'approve', words: 'sí, lanza' }, at(3)).chatNeeds.parts, ['B']);
  assert.equal(applyFile(file, { event: 'update', coordinator: { ...COORD, effort: 'xhigh' } }, at(4)).chatNeeds, undefined);
  const launched = applyFile(file, { event: 'launch', part: 'A', startSha: { root: SHA('a') }, coordinator: COORD, set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') } }, at(5));
  assert.equal(launched.chatNeeds, undefined);
});

test('accepted: the parts the launch lets go below their row start there, and nothing raises them (2, D-113)', () => {
  const COORD_AT = (effort) => ({ ...COORD, effort });
  const approved = () => {
    let s = proposedState();
    partOf(s, 'A').implementer.effort = 'xhigh';
    partOf(s, 'B').implementer.effort = 'xhigh';
    return applyEvent(s, { event: 'approve', words: 'sí' }, { now: NOW });
  };
  const launch = (effort) => applyEvent(approved(), { event: 'launch', part: 'A', startSha: { root: SHA('a') }, coordinator: COORD_AT(effort), set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') } }, { now: NOW });
  // The raise went in: every part at its row, and nothing written. Denied: both let go at the chat's.
  assert.equal(partOf(launch('xhigh'), 'A').implementer.accepted, undefined);
  assert.equal(partOf(launch('unknown'), 'A').implementer.accepted, undefined);
  const s = launch('high');
  assert.deepEqual(s.parts.map((p) => p.implementer.accepted), ['high', 'high']);
  assert.deepEqual(effortsOf(partOf(s, 'B')), { row: 'xhigh', start: 'high' });
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);

  // startBelow compares with it: asked at it, with this chat raised since, is no lapse; asked below it is, up to it.
  const start = (startEffort, effort) => ({ event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, actual: { model: 'claude-sonnet-5-6', effort: startEffort }, sent: 1, startEffort, coordinator: COORD_AT(effort), trace: { start: 'start_session' } });
  assert.equal(applyTo(s, start('high', 'xhigh')).startBelow, undefined);
  assert.deepEqual(applyTo(s, start('medium', 'xhigh')).startBelow.starts, [{ part: 'A', startEffort: 'medium', row: 'xhigh', coordinator: 'xhigh', raiseTo: 'high' }]);
  assert.match(applyTo(s, start('medium', 'xhigh')).startBelow.why, /A row still above that stays there: its raise is made only when the person asks for it/);
  // chatBelow too: this chat at what they let go is no drop below it; under it, it is.
  const was = structuredClone(s);
  was.coordinator.effort = 'xhigh';
  assert.equal(applyTo(was, start('high', 'high')).chatBelow, undefined);
  assert.deepEqual(applyTo(was, start('medium', 'medium')).chatBelow.rows, [{ part: 'A', row: 'high' }, { part: 'B', row: 'high' }]);
  // startChain: a live session is set to it, whoever is in the turn.
  const refused = (more = {}) => ({ event: 'update', part: 'A', trace: { start: 'refused' }, ...more, set: { status: 'waiting', waiting: { kind: 'start', part: 'A', taskId: null } } });
  const live = (state, more) => applyTo(state, refused(more)).startChain.steps.find((x) => x.startsWith('(2)'));
  for (const more of [{}, { person: 'sigue' }]) assert.match(live(s, more), /approved implementer row \(its effort high, as the person let it go\) where it differs/);
  assert.match(live(launch('xhigh')), /approved implementer row where it differs/);

  // The raise is offered against the row, once.
  const file = fileOf(applyEvent(s, start('high', 'high'), { now: NOW }));
  const mine = (sec, more = {}) => applyFile(file, { event: 'update', person: 'sigue', trace: { origin: 'person', turn: `2026-12-03T12:00:0${sec}Z` }, ...more }, { now: new Date(`2026-12-03T12:00:0${sec}Z`) }).raiseDue;
  assert.deepEqual([mine(0).runs, mine(1)], ['high', undefined]);
  const impl = () => partOf(JSON.parse(fs.readFileSync(file, 'utf8')), 'A').implementer;
  // Denied, it stays; raised by their word, another session of the part starts there; a row that goes up forgets it.
  mine(2, { parts: { A: { 'implementer.raised': { effort: 'high', at: '$now', refused: true } } } });
  assert.equal(effortsOf({ implementer: impl() }).start, 'high');
  mine(3, { parts: { A: { 'implementer.raised': { effort: 'xhigh', at: '$now' } } } });
  assert.equal(effortsOf({ implementer: impl() }).start, 'xhigh');
  mine(4, { parts: { B: { 'implementer.effort': 'max' } } });
  assert.equal(partOf(JSON.parse(fs.readFileSync(file, 'utf8')), 'B').implementer.accepted, undefined);
  assert.throws(() => mine(5, { parts: { B: { 'implementer.accepted': 3 } } }), (e) => /implementer\.accepted: the effort, below its row, that the person let the part start at.*"The ceiling" in \S+\/prompts\/models\.md/.test(e.errors.join('\n')));
});

test('yesIncludes: what the yes delegates, and what it writes (5, D-113)', () => {
  const FIVE = ['next-part', 'plan-pause', 'machine-environment', 'subagent-implementer', 'usage-limit-wake'];
  // B has a pause before it that asks nothing, and one inside that asks a step.
  const base = (over = {}) => {
    const { status: _s, proposal: _p, ...state } = proposedState();
    Object.assign(partOf(state, 'B'), { pauseBefore: true, pauseStep: null, pauses: [{ before: 'B.2', text: 'look', step: 'look at the page' }] });
    return { ...state, ...over };
  };
  const at = (sec) => ({ now: new Date(`2026-12-03T12:00:0${sec}Z`) });
  const propose = (over, more = {}) => {
    const file = path.join(tmpDir(), 'state.json');
    return { file, out: applyFile(file, { event: 'propose', state: base(over), ...more }, at(0)) };
  };
  const rows = (x) => (x.yesIncludes ?? []).map((d) => d.row);
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const delegated = (row, more = {}) => ({ row, scope: 'x', at: NOW, words: 'sí', ...more });
  const five = propose();
  assert.deepEqual(rows(five.out), FIVE);
  assert.deepEqual(five.out.yesIncludes[1], { row: 'plan-pause', scope: 'the pauses that ask no step of the person: before B', pauses: ['B'] });
  assert.deepEqual(read(five.file).proposal.yesIncludes, five.out.yesIncludes);
  // Without what the profile delegates, allows, never delegates or always asks.
  for (const row of FIVE) {
    const left = FIVE.filter((r) => r !== row);
    for (const authority of [{ delegated: [delegated(row, { from: 'profile' })] }, { allow: [row] }, { neverDelegate: [row] }, { alwaysAsk: [row] }, { declined: [{ row, at: NOW, words: 'no' }] }]) assert.deepEqual(rows(propose({ authority }).out), left, `${row}: ${JSON.stringify(authority)}`);
  }
  // Every row handed over covers the three that need no name.
  assert.deepEqual(rows(propose({ authority: { delegated: [delegated('*')] } }).out), ['subagent-implementer', 'usage-limit-wake']);
  // Nothing to delegate where the plan never meets it: no such pause, a prep pause, one session for the plan, one part.
  const without = (change) => { const s = base(); change(s); return rows(propose(s).out); };
  assert.ok(!without((s) => { partOf(s, 'B').pauseStep = 'choose'; }).includes('plan-pause'));
  // A step left out says nothing in a run of 0.8, so its pause is asked, one inside a part too; a run of 0.7 reads it as none.
  assert.ok(!without((s) => { delete partOf(s, 'B').pauseStep; }).includes('plan-pause'));
  assert.ok(!without((s) => { Object.assign(partOf(s, 'B'), { pauseBefore: false, pauses: [{ before: 'B.2', text: 'look' }] }); }).includes('plan-pause'));
  assert.ok(without((s) => { Object.assign(partOf(s, 'B'), { pauseBefore: false, pauses: [{ before: 'B.2', text: 'look', step: null }] }); }).includes('plan-pause'));
  const from07 = { ...proposedState(), pluginVersion: '0.7.0' };
  partOf(from07, 'B').pauseBefore = true;
  assert.ok(yesIncludesOf(from07, from07.parts).some((d) => d.row === 'plan-pause'));
  assert.ok(!without((s) => { partOf(s, 'B').prep = { steps: [{ text: 'sign in', expires: false, doneAt: null }] }; }).includes('plan-pause'));
  assert.ok(!without((s) => { s.sessions = 'per-plan'; }).includes('next-part'));
  assert.ok(!without((s) => { s.parts.pop(); }).includes('next-part'));

  // The yes writes them, each with its scope and the words; one of neverDelegate is not among them, so it passes.
  const yes = (file, sec = 5) => { applyFile(file, { event: 'approve', words: 'sí, lanza' }, at(sec)); return read(file); };
  let s = yes(five.file);
  assert.deepEqual(s.authority.delegated, five.out.yesIncludes.map((d) => ({ ...d, at: '2026-12-03T12:00:05Z', words: 'sí, lanza' })));
  assert.equal(rowDelegated(s, 'next-part'), true);
  assert.deepEqual(yes(propose({ authority: { neverDelegate: ['machine-environment'] } }).file).authority.delegated.map((d) => d.row), FIVE.filter((r) => r !== 'machine-environment'));
  // A yes to a dry run's table: proposed and approved at once, with the same.
  const both = propose({}, { words: 'sí' });
  assert.equal(both.out.yesIncludes, undefined);
  assert.deepEqual(read(both.file).authority.delegated.map((d) => [d.row, d.words]), FIVE.map((r) => [r, 'sí']));

  // What the person takes out stays out, of this table, of the next ones and of the yes; one pause goes alone.
  const { file } = propose();
  const gone = { row: 'subagent-implementer', at: '$now', words: 'sin subagente' };
  assert.deepEqual(rows(applyFile(file, { event: 'revise', push: { 'authority.declined': gone } }, at(1))), FIVE.filter((r) => r !== 'subagent-implementer'));
  assert.ok(!rows(applyFile(file, { event: 'revise', parts: { B: { 'implementer.effort': 'medium' } } }, at(2))).includes('subagent-implementer'));
  assert.ok(!rows(applyFile(file, { event: 'propose', state: base() }, at(3))).includes('subagent-implementer'));
  assert.ok(!rows(applyFile(file, { event: 'update', push: { 'authority.declined': { row: 'plan-pause', pause: 'B', at: '$now', words: 'pregúntame antes de B' } } }, at(4))).includes('plan-pause'));
  assert.deepEqual(yes(file).authority.delegated.map((d) => d.row), ['next-part', 'machine-environment', 'usage-limit-wake']);
  for (const bad of [{ row: 'next-part' }, { row: 'next-part', at: '$now', words: 'x', pause: 'B' }]) assert.throws(() => applyFile(propose().file, { event: 'revise', push: { 'authority.declined': bad } }, at(1)), (e) => /authority\.declined\[0\]: must be \{ "row", "at": "\$now", "words" \}.*"A row taken out of the yes" in \S+\/skills\/run\/SKILL\.md/.test(e.errors.join('\n')));
  // What they take out leaves the delegations written before too, the profile's own included, in this table and the next.
  const standing = (row, more) => delegated(row, { at: '2026-10-20T08:00:00Z', from: 'profile', ...more });
  for (const row of FIVE) {
    const authority = { delegated: [standing(row)] };
    const kept = propose({ authority });
    const out = applyFile(kept.file, { event: 'revise', push: { 'authority.declined': { row, at: '$now', words: 'no' } } }, at(1));
    assert.ok(!rows(out).includes(row) && !read(kept.file).authority.delegated.length, row);
    assert.ok(!rows(applyFile(kept.file, { event: 'propose', state: base({ authority: structuredClone(authority) }) }, at(2))).includes(row));
    assert.ok(!yes(kept.file).authority.delegated.some((d) => d.row === row), row);
  }
  // One taken back by the older way stays out as well.
  const back = propose({ authority: { delegated: [standing('plan-pause')] } }).file;
  assert.ok(!rows(applyFile(back, { event: 'revise', set: { 'authority.delegated': [] }, push: { 'authority.revokedStanding': { row: 'plan-pause', scope: 'x', at: '$now', words: 'ya no' } } }, at(1))).includes('plan-pause'));
  // One pause alone: the yes takes the others, and after the yes its entry keeps them. A later word of theirs stands.
  const two = (over) => { const st = base(over); partOf(st, 'A').pauses = [{ before: 'A.2', text: 'mark', step: null }]; return st; };
  const one = path.join(tmpDir(), 'state.json');
  applyFile(one, { event: 'propose', state: two({ authority: { delegated: [standing('plan-pause')] } }) }, at(0));
  const declineB = { event: 'update', push: { 'authority.declined': { row: 'plan-pause', pause: 'B', at: '$now', words: 'pregúntame antes de B' } } };
  applyFile(one, declineB, at(1));
  assert.deepEqual(read(one).proposal.yesIncludes.find((d) => d.row === 'plan-pause').pauses, ['A.2']);
  const after = path.join(tmpDir(), 'state.json');
  applyFile(after, { event: 'propose', state: two(), words: 'sí' }, at(0));
  applyFile(after, declineB, at(1));
  assert.deepEqual(read(after).authority.delegated.filter((d) => d.row === 'plan-pause').map((d) => [d.pauses, d.scope]), [[['A.2'], 'the pauses that ask no step of the person: before A.2']]);
  applyFile(after, { event: 'update', push: { 'authority.delegated': { row: 'plan-pause', scope: 'all', at: '$now', words: 'sigue en todas' } } }, at(2));
  assert.equal(read(after).authority.delegated.filter((d) => d.row === 'plan-pause').length, 2);
  // Only the script writes the list.
  assert.throws(() => applyFile(propose().file, { event: 'revise', set: { 'proposal.yesIncludes': [] } }, at(1)), /yesIncludes/);

  // A table of 0.7 said nothing of it: its yes writes nothing.
  s = { ...proposedState(), pluginVersion: '0.7.0' };
  delete s.proposal.yesIncludes;
  const old = fileOf(s);
  applyFile(old, { event: 'update', coordinator: COORD }, at(1));
  assert.equal(yes(old).authority?.delegated, undefined);
});

test('an addendum\'s table prints chatNeeds and yesIncludes for its parts, and its yes writes them (D-113)', () => {
  const at = (sec) => ({ now: new Date(`2026-12-03T23:00:0${sec}Z`) });
  const part = (id, more = {}) => ({ id, title: id, repos: ['root'], implementer: { model: 'opus', effort: 'xhigh' }, reviewer: { model: 'opus', effort: 'high' }, critic: null, ...more });
  const event = { event: 'addendum', sheet: 'docs/plans/x-addendum.md', hash: SHA('d'), addParts: [part('X'), part('Y', { pauseBefore: true, pauseStep: null })], coordinator: COORD };
  const file = fileOf(deliveredState());
  const out = applyFile(file, event, at(0));
  assert.deepEqual(out.chatNeeds, { model: null, effort: 'xhigh', parts: ['X', 'Y'] });
  assert.deepEqual(out.yesIncludes.map((d) => d.row), ['next-part', 'plan-pause', 'machine-environment', 'subagent-implementer', 'usage-limit-wake']);
  assert.ok(!applyFile(file, { event: 'update', push: { 'authority.declined': { row: 'machine-environment', at: '$now', words: 'no' } } }, at(1)).yesIncludes?.some((d) => d.row === 'machine-environment'));
  applyFile(file, { event: 'addendum', words: 'sí' }, at(2));
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(read().authority.delegated.map((d) => [d.row, d.words]), [['next-part', 'sí'], ['plan-pause', 'sí'], ['subagent-implementer', 'sí'], ['usage-limit-wake', 'sí']]);
  // Its launch lets its parts go at this chat's effort, and touches no part of the plan.
  applyFile(file, { event: 'reopen', kind: 'addendum', words: 'sí', startSha: { root: SHA('b') }, coordinator: COORD }, at(3));
  assert.deepEqual(read().parts.map((p) => [p.id, p.implementer.accepted ?? null]).slice(-2), [['X', 'high'], ['Y', 'high']]);
  assert.ok(read().parts.slice(0, -2).every((p) => p.implementer.accepted === undefined));

  // After a plan whose yes named its pauses, the addendum's are its own; what stands is not asked again.
  const s = deliveredState();
  s.authority = { delegated: [{ row: 'plan-pause', scope: 'the pauses that ask no step of the person: before B', pauses: ['B'], at: NOW, words: 'sí' }, { row: 'next-part', scope: 'x', at: NOW, words: 'sí' }] };
  const inc = applyTo(s, event, '2026-12-03T23:00:00Z').yesIncludes;
  assert.deepEqual(inc.map((d) => d.row), ['plan-pause', 'machine-environment', 'subagent-implementer', 'usage-limit-wake']);
  assert.deepEqual(inc[0].pauses, ['Y']);
});

test('preview answers what apply would, and writes nothing (D-113)', () => {
  const file = path.join(tmpDir(), 'state.json');
  const { status: _s, ...state } = proposedState();
  partOf(state, 'B').implementer.effort = 'xhigh';
  const event = { event: 'propose', state };
  const out = applyFile(file, event, { now: new Date(NOW), write: false });
  assert.equal(fs.existsSync(file), false);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), []);
  assert.deepEqual(out, applyFile(file, event, { now: new Date(NOW) }));
  assert.ok(out.chatNeeds && out.yesIncludes);
  const before = fs.readFileSync(file, 'utf8');
  const cli = spawnSync(process.execPath, [script, 'preview', file, JSON.stringify({ event: 'revise', parts: { B: { 'implementer.effort': 'high' } } })], { encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(JSON.parse(cli.stdout).chatNeeds, undefined);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('archiveDue: the sessions due and not archived, by session, after every apply (5, D-103)', () => {
  // Four parts, each done in its own session but the last, at work; `held` gives another holder of a session.
  const base = (extra = {}) => {
    const s = { ...runningState(), archiveSessions: true, ...extra };
    const row = (id, n, status) => ({ ...structuredClone(s.parts[0]), id, status, startSha: { root: SHA('a') }, endSha: status === 'done' ? { root: SHA('b') } : null, rounds: 1, reviewerUsage: [{ round: 'r1', usd: null, tokens: null, cli: false }], verified: status === 'done' ? { at: NOW, clean: true, reviewerModel: null, deviations: [] } : null, startedAt: `2026-12-03T1${n}:03:00Z`, doneAt: status === 'done' ? `2026-12-03T1${n}:50:00Z` : null, session: { archived: false, archiveTries: 0, id: `local_${id}`, name: `baton-demo-${id}` } });
    s.parts = [row('A', 0, 'done'), row('B', 1, 'done'), row('C', 2, 'done'), row('D', 3, 'working')];
    s.current = 'D';
    return s;
  };
  const AT = '2026-12-03T14:00:00Z';
  const due = (s) => (applyTo(s, { event: 'update', wake: true }, AT).archiveDue?.sessions ?? []).map((x) => x.part);
  const change = (f, extra) => { const s = base(extra); f(s); return due(s); };
  const out = applyTo(base(), { event: 'update', wake: true }, AT).archiveDue;
  assert.deepEqual(out.sessions[0], { part: 'A', id: 'local_A', name: 'baton-demo-A' });
  assert.match(out.why, /archive_session.*unless the person's words keep it.*"session\.archived": true.*"Archiving sessions" in \S+\/skills\/event\/archive\.md/);
  assert.deepEqual(due(base()), ['A', 'B', 'C'], 'D is at work, and the last');
  assert.deepEqual(change((s) => { partOf(s, 'A').session.archived = true; }), ['B', 'C']);
  // The last part done, before the close: its session still serves the final review and the delivery.
  const ended = (s) => { Object.assign(partOf(s, 'D'), { status: 'done', endSha: { root: SHA('b') }, doneAt: '2026-12-03T13:50:00Z', verified: { at: NOW, clean: true, reviewerModel: null, deviations: [] } }); };
  assert.deepEqual(change(ended), ['A', 'B', 'C']);
  // Every part left has its session, opened ahead and not started: due at the `done` (1e, D-114).
  assert.deepEqual(change((s) => { partOf(s, 'D').startedAt = null; }), ['A', 'B', 'C']);
  // One left with none: the last one finished may have to take it, and stays, whichever it is.
  const none = (s) => { Object.assign(partOf(s, 'D'), { startedAt: null, session: null }); };
  assert.deepEqual(change(none), ['A', 'B']);
  assert.deepEqual(change((s) => { none(s); partOf(s, 'A').doneAt = '2026-12-03T13:00:00Z'; }), ['B'], 'C too, the last that has a session: it may end up with the close');
  // Done by a subagent of this chat, now or before: it needs no session, and the last part that has one stays.
  assert.deepEqual(change((s) => { none(s); partOf(s, 'D').startedAt = '2026-12-03T13:03:00Z'; partOf(s, 'D').subagent = { id: 'a1', step: 'part', at: NOW }; }), ['A', 'B']);
  assert.deepEqual(change((s) => { ended(s); partOf(s, 'D').session = null; s.current = 'D'; }), ['A', 'B']);
  assert.deepEqual(change((s) => { partOf(s, 'B').session = null; }), ['A', 'C']);
  // The next part's pause publishes: the session of the part just done does it.
  assert.deepEqual(change((s) => { Object.assign(partOf(s, 'D'), { status: 'pending', startedAt: null, pauseBefore: true, pauseStep: null, pauseDeliver: ['root'] }); s.current = 'C'; }), ['A', 'B']);
  // A phase on, whatever the status: its session is at work, though a later part started (D-107).
  for (const status of ['closing', 'waiting', 'running']) {
    const on = (s, phase) => { Object.assign(partOf(s, 'D'), { status: 'pending', startedAt: null }); Object.assign(s, { current: 'C', status, waiting: status === 'waiting' ? { kind: 'blocked', part: 'C', question: 'q', since: NOW, push: NOW } : null, closing: { phase, steps: [], sessions: [] } }); };
    assert.deepEqual(change((s) => on(s, 'deliver')), ['A', 'B'], status);
    if (status !== 'closing') assert.deepEqual(change((s) => on(s, null)), ['A', 'B', 'C'], `${status}, no phase`);
  }
  // A session opened ahead whose part has not started, and one a later part holds.
  assert.deepEqual(change((s) => { Object.assign(partOf(s, 'D'), { status: 'pending', startedAt: null }); partOf(s, 'D').session.openedBy = 'local_coord1'; partOf(s, 'D').session.openedAt = NOW; Object.assign(partOf(s, 'C'), { status: 'working', doneAt: null, endSha: null, verified: null }); s.current = 'C'; }), ['A', 'B']);
  assert.deepEqual(change((s) => { partOf(s, 'D').session.id = 'local_B'; }), ['A', 'C'], 'B\'s session works on D');
  assert.deepEqual(change((s) => { partOf(s, 'C').session.id = 'local_A'; }), ['B', 'C'], 'due once, with the last part that held it');
  // The partial delivery of the current part, by its session, until its result is in.
  assert.deepEqual(change((s) => { s.current = 'C'; s.status = 'closing'; s.closing = { ...(s.closing || {}), phase: 'deliver' }; }), ['A', 'B']);
  // Refused three times, or in use: their own rules say when they are tried.
  assert.deepEqual(change((s) => { partOf(s, 'A').session.archiveTries = 3; partOf(s, 'B').session.archiveInUse = true; }), ['C']);
  assert.deepEqual(change((s) => { partOf(s, 'A').session.archiveTries = 2; }), ['A', 'B', 'C']);
  // No archiving in this run; a per-plan run before its close; a run of 0.2.
  assert.deepEqual(change(() => {}, { archiveSessions: false }), []);
  const perPlan = { sessions: 'per-plan', openAhead: 0 };
  assert.deepEqual(change((s) => { for (const p of s.parts) p.session.id = 'local_plan'; }, perPlan), []);
  assert.deepEqual(change(() => {}, perPlan), [], 'a plan\'s session replaced half way too');
  assert.equal(summary({ ...base(), version: 1 }).archiveDue, undefined);
  assert.equal(summary({ status: 'running', worker: { sessionId: 'local_w' }, archiveSessions: true }).archiveDue, undefined);
  // A run stopped and closed: the part left unfinished is not said, since the state cannot tell its session is idle.
  assert.deepEqual(applyTo({ ...base(), status: 'stopped' }, { event: 'update', set: { closedAt: '$now' } }, AT).archiveDue.sessions.map((x) => x.part), ['A', 'B', 'C']);
  assert.equal(applyTo({ ...base({ archiveSessions: false }), status: 'stopped' }, { event: 'update', set: { closedAt: '$now' } }, AT).archiveDue, undefined);
  // The person's yes to archive at the close, in the same `set`.
  assert.deepEqual(applyTo({ ...base({ archiveSessions: false }), status: 'stopped' }, { event: 'update', set: { archiveSessions: true, closedAt: '$now' } }, AT).archiveDue.sessions.map((x) => x.part), ['A', 'B', 'C']);
  // The close: the last one too, and the plan's one session.
  const closed = (extra, f = () => {}) => { const s = base(extra); ended(s); f(s); return applyTo({ ...s, status: 'delivered', current: null, delivery: { mode: 'branch' } }, { event: 'update', set: { closedAt: '$now' } }, AT).archiveDue?.sessions.map((x) => x.part); };
  assert.deepEqual(closed(), ['A', 'B', 'C', 'D']);
  assert.deepEqual(closed(perPlan, (s) => { for (const p of s.parts) p.session.id = 'local_plan'; }), ['D']);
  assert.equal(closed({}, (s) => { for (const p of s.parts) p.session.archived = true; }), undefined);
});

test('archiveDue: the 0.6 run\'s one session, and r1\'s last part with two FIX behind, wait for the close (5, D-103)', () => {
  // The 0.6 run: one session with every part, each sent to it by message.
  let one = { ...runningState(), archiveSessions: true };
  one = applyEvent(one, END_A, { now: NOW });
  one = applyEvent(one, { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW });
  const taken = applyTo(one, { event: 'session', part: 'B', session: { id: 'local_a', name: 'baton-demo-a' }, sent: 1, trace: { start: 'message' } });
  assert.equal(taken.archiveDue, undefined);
  // r1: B is the approved plan's last part; FIX-1 and FIX-2 come after it, and start.
  const r1 = { ...r1State(), archiveSessions: true };
  partOf(r1, 'B').session.archived = false;
  const start2 = { event: 'session', part: 'FIX-2', session: { id: 'local_f2', name: 'baton-demo-f2' }, sent: 1, coordinator: COORD, trace: { start: 'start_session' } };
  assert.deepEqual(applyTo(r1, start2, R1_AT).archiveDue.sessions.map((x) => x.part), ['FIX-1']);
  let end = applyEvent(r1, start2, { now: R1_AT });
  end = applyEvent(end, { event: 'done', part: 'FIX-2', inventory: INVENTORY, endSha: { root: SHA('e') }, rounds: 1, reviewerUsage: 'r1 ?' }, { now: LATER2 });
  end = applyEvent(end, { event: 'update', set: { status: 'delivered' }, parts: { 'FIX-1': { 'session.archived': true } } }, { now: LATER2 });
  assert.equal(summary(end).archiveDue, undefined);
  assert.deepEqual(applyTo(end, { event: 'update', set: { closedAt: '$now' } }, LATER2).archiveDue.sessions.map((x) => x.part), ['B', 'FIX-2']);
});

test('pushDue: a waiting with no push said, whatever the run\'s status (15a, D-103)', () => {
  const s = runningState();
  const ask = (waiting) => applyTo(s, { event: 'update', set: { status: 'waiting', waiting } });
  assert.match(ask({ kind: 'question', part: 'A' }).pushDue, /kind "question".*asks the person, send the push notification and write "set": \{ "waiting\.push": "\$now" \}, or "no tool".*"Escalating" in \/baton:event/);
  assert.equal(ask({ kind: 'question', part: 'A', push: '$now' }).pushDue, undefined);
  assert.equal(ask({ kind: 'question', part: 'A', push: 'no tool' }).pushDue, undefined);
  assert.ok(ask({ kind: 'question', part: 'A', push: null }).pushDue);
  // Every later apply says it until it is written, and a run that asks nothing says nothing.
  const file = fileOf(applyEvent(s, { event: 'update', set: { status: 'waiting', waiting: { kind: 'question', part: 'A' } } }, { now: NOW }));
  const at = { now: new Date(NOW) };
  assert.ok(applyFile(file, { event: 'update', rows: 1, part: 'A' }, at).pushDue);
  assert.equal(applyFile(file, { event: 'update', set: { 'waiting.push': '$now' } }, at).pushDue, undefined);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).waiting.push, NOW);
  assert.equal(applyFile(file, { event: 'update', person: 'sí', set: { status: 'running', waiting: null } }, at).pushDue, undefined);
  // The two escalations that leave the run delivered.
  for (const waiting of [{ kind: 'blocked', question: 'diverged' }, { kind: 'publish', localCi: true }]) {
    assert.ok(applyTo(deliveredState(), { event: 'update', set: { waiting } }).pushDue, waiting.kind);
    assert.equal(applyTo(deliveredState(), { event: 'update', set: { waiting: { ...waiting, push: '$now' } } }).pushDue, undefined);
  }
});

test('pushDue: the next step of a prep pause needs its own push (15a, D-103)', () => {
  const t = readTemplate();
  t.parts[2].prep.steps[0].doneAt = null;
  Object.assign(t, { status: 'waiting', waiting: { kind: 'prep', part: 'P3', step: 1, push: '2026-12-03T11:00:00Z' } });
  const done1 = { event: 'update', person: 'hecho', prepStep: { part: 'P3', step: 1, words: 'hecho' } };
  assert.ok(applyTo(t, { ...done1, set: { 'waiting.step': 2 } }).pushDue);
  assert.equal(applyTo(t, { ...done1, set: { 'waiting.step': 2, 'waiting.push': '$now' } }).pushDue, undefined);
  assert.equal(applyTo(t, { ...done1, set: { waiting: { kind: 'prep', part: 'P3', step: 2, push: '$now' } } }).pushDue, undefined);
  // The same question keeps its push through the wait's other writes.
  assert.equal(applyTo(t, { event: 'update', set: { 'waiting.note': 'asked again' } }).pushDue, undefined);
});

test('a done carries what batches.mjs inventory answered, in a state of 0.6.1 (11, D-103)', () => {
  const s = runningState();
  const { inventory, ...bare } = END_A;
  const done = (fields, st = s) => applyEvent(st, { ...bare, ...fields }, { now: NOW });
  assert.throws(() => done({}), /part A: "done" needs "inventory"\. "inventory" is what `batches\.mjs inventory` answered: \{ "exit": 0 \| 1 \| 2, "applies": true \| false \}.*"The inventory" \(check 3b\).*skills\/event\/done\.md/);
  for (const bad of ['0', {}, { exit: '0' }, { exit: 3 }, { applies: true }]) assert.throws(() => done({ inventory: bad }), StateError, JSON.stringify(bad));
  // Exit 0, and a part the inventory does not apply to.
  assert.deepEqual(partOf(done({ inventory: { exit: 0, applies: true } }), 'A').inventory, { exit: 0, applies: true });
  for (const ok of [{ exit: 0 }, { exit: 0, applies: false }, { applies: false }]) assert.equal(partOf(done({ inventory: ok }), 'A').status, 'done');
  // Exit 1 holds the part, unless the person accepted it as it is.
  assert.throws(() => done({ inventory: { exit: 1, applies: true } }), /exit 1 does not hold.*"accepted", their words/);
  assert.throws(() => done({ inventory: { exit: 1, applies: true, accepted: ' ' } }), /"accepted"/);
  assert.equal(partOf(done({ inventory: { exit: 1, applies: true, accepted: 'sí, acéptala así' } }), 'A').inventory.accepted, 'sí, acéptala así');
  // Exit 2 needs the count made by hand.
  assert.throws(() => done({ inventory: { exit: 2, applies: true } }), /count the rows by hand and give "counted"/);
  assert.equal(partOf(done({ inventory: { exit: 2, applies: true, counted: 7 } }), 'A').inventory.counted, 7);
  // A state of 0.6.0, or of no version, is asked for nothing; from its `upgrade` on, it is.
  for (const pluginVersion of ['0.6.0', null]) assert.equal(partOf(done({}, { ...s, pluginVersion }), 'A').status, 'done');
  const old = { ...s, pluginVersion: '0.6.0' };
  assert.equal(applyTo(old, bare).part.status, 'done');
  assert.throws(() => applyTo(old, [{ event: 'upgrade', by: 'version' }, bare]), /event 2 of 2: part A: "done" needs "inventory"/);
  // Written only by the done.
  assert.throws(() => applyEvent(s, { event: 'update', parts: { A: { inventory: { exit: 0 } } } }, { now: NOW }), /may not set/);
});

test('a done may carry what batches.mjs check answered, held to the same but the count (11, D-103)', () => {
  const s = runningState();
  const done = (batches) => partOf(applyEvent(s, { ...END_A, batches, auditRounds: 1 }, { now: NOW }), 'A');
  for (const none of [undefined, null]) assert.equal(done(none).batches, undefined);
  for (const ok of [{ exit: 0, applies: true }, { applies: false }, { exit: 2, applies: true }, { exit: 1, applies: true, accepted: 'sí' }]) assert.deepEqual(done(ok).batches, ok);
  assert.throws(() => done({ exit: 1, applies: true }), /"batches" is what `batches\.mjs check` answered.*"The audit batches" \(check 3c\)/);
  assert.throws(() => done('ok'), StateError);
});

test('a part has no "logged" any more: the findings register says what is logged (14b, D-103)', () => {
  const s = r1State();
  for (const p of s.parts) assert.ok(!('logged' in p), p.id);
  for (const t of ['state.json', 'state-reopened.example.json']) assert.ok(!fs.readFileSync(path.join(here, '..', '..', 'templates', t), 'utf8').includes('"logged"'), t);
  // A run that has it keeps it.
  const old = readTemplate();
  old.parts[1].logged = 3;
  assert.equal(applyEvent(old, { event: 'update', part: 'P2', rows: 1 }, { now: NOW }).parts[1].logged, 3);
});

test('pushDue: a machine stop that a delegation decides sends no push, and its second check escalated does (15a, D-103)', () => {
  const s = delegate(doneA(), 'machine-environment', 'the machine check');
  const stop = (extra) => ({ event: 'update', rows: 1, part: 'B', set: { status: 'waiting', waiting: { kind: 'machine', part: 'B', file: 'machine-B.md', ...extra } } });
  // Without `push` the reminder gives both ways out; it does not say the person is asked.
  const said = applyTo(s, stop({})).pushDue;
  assert.match(said, /kind "machine".*a delegation decides this stop in this turn.*send none and write "set": \{ "waiting\.push": "delegated" \}/);
  assert.ok(!said.includes('the run asks the person'));
  // Decided under delegation: silent in the stop's write and in its row's.
  const file = fileOf(s);
  const at = { now: new Date(NOW) };
  assert.equal(applyFile(file, stop({ push: 'delegated' }), at).pushDue, undefined);
  assert.equal(applyFile(file, { event: 'update', part: 'B', rows: 1, supervisorDecisions: 1, trace: { decision: 'decided under delegation (machine-environment)' } }, at).pushDue, undefined);
  // The second check still below is the person's: the earlier `delegated` does not answer for it.
  const held = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(applyTo(held, { event: 'update', set: { 'waiting.file': 'machine-B-2.md' } }).pushDue);
  assert.ok(applyTo(held, stop({ file: 'machine-B-2.md' })).pushDue);
  const asked = applyFile(file, stop({ file: 'machine-B-2.md', push: '$now' }), at);
  assert.equal(asked.pushDue, undefined);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).waiting.push, NOW);
});

test('a silent wait of 0.6.0 does not end as pushed with the run still going (1b, 15a, D-103)', () => {
  const r1 = r1State();
  const push = { event: 'update', set: { 'waiting.push': '$now' } };
  // r1's wait as 0.6.0 left it: the run going, the wait for the start in it, no push.
  const crossed = { ...r1, waiting: { kind: 'start', question: 'on your next message', since: R1_AT } };
  assert.ok(applyTo(crossed, { event: 'update', wake: true }, R1_AT).pushDue);
  assert.throws(() => applyTo(crossed, push, R1_AT), (e) => /leaves the run "reopened": write "status": "waiting"/.test(e.message) && /When the app will not start it/.test(e.errors.join('\n')));
  // With the status it lacked, it is a wait like any other, with the chain.
  const said = applyTo(crossed, { event: 'update', set: { status: 'waiting', 'waiting.push': '$now' } }, R1_AT);
  assert.deepEqual([said.status, said.pushDue, Boolean(said.startChain)], ['waiting', undefined, true]);
  // The part started, or the person's answer, clears it.
  applyTo(crossed, { event: 'session', part: 'FIX-2', session: { id: 'local_f1', name: 'baton-demo-f1' }, sent: 1, trace: { start: 'message' }, set: { waiting: null } }, R1_AT);
  applyTo(crossed, { event: 'update', person: 'sigue', set: { status: 'running', waiting: null } }, R1_AT);
  // A pause holds the wait, by the person (moved to `paused.waiting`) or by the usage limit (left where it is), and resumes it.
  const pause = (waiting, extra) => ({ event: 'update', set: { status: 'paused', paused: { at: '$now', from: 'reopened', parts: ['FIX-2'], next: null, held: [], waiting: crossed.waiting, reason: 'person' }, ...waiting }, parts: { 'FIX-2': { status: 'paused' } }, ...extra });
  applyTo(crossed, pause({ waiting: null }, { person: 'para' }), R1_AT);
  const held = applyEvent(crossed, pause({}), { now: R1_AT });
  const out = applyTo(held, push, R1_AT);
  assert.deepEqual([out.status, out.startChain, out.pushDue], ['paused', undefined, undefined]);
  applyTo(held, { event: 'update', person: 'continúa', set: { status: 'waiting', waiting: { ...crossed.waiting, push: '$now' }, paused: null }, parts: { 'FIX-2': { status: 'working' } } }, R1_AT);
  applyTo(held, { event: 'update', person: 'continúa', set: { status: 'running', waiting: null, paused: null }, parts: { 'FIX-2': { status: 'working' } } }, R1_AT);
  // Another wait's paths are left alone, and do not hide the chain of a refused start in the same list.
  const asks = applyEvent(r1, { event: 'update', set: { status: 'waiting', waiting: { kind: 'question', part: 'FIX-2' } } }, { now: R1_AT });
  assert.equal(applyTo(asks, push, R1_AT).startChain, undefined);
  assert.ok(applyTo(asks, [{ event: 'update', part: 'FIX-2', trace: { start: 'refused' } }, push], R1_AT).startChain);
});

test('waiting.push is a string, written with "set" and never with the event\'s "push" (15a, D-103)', () => {
  const ask = (extra) => ({ event: 'update', set: { status: 'waiting', waiting: { kind: 'question', part: 'A', ...extra } } });
  const asked = applyEvent(runningState(), ask({}), { now: NOW });
  const said = /"waiting\.push" is a string, written with "set": \{ "waiting\.push": "\$now" \}/;
  for (const s of [asked, applyEvent(asked, { event: 'update', set: { 'waiting.push': '$now' } }, { now: NOW })]) assert.throws(() => applyTo(s, { event: 'update', push: { 'waiting.push': '$now' } }), said);
  for (const push of [true, ['x'], { at: '$now' }, 1]) assert.throws(() => applyTo(runningState(), ask({ push })), said, JSON.stringify(push));
  assert.throws(() => applyTo(asked, { event: 'update', set: { 'waiting.push': true } }), said);
  // One stored before does not stop the events after it, and the reminder gives the write that mends it.
  const stored = structuredClone(asked);
  stored.waiting.push = [NOW];
  assert.ok(applyTo(stored, { event: 'update', wake: true }).pushDue.includes('"set": { "waiting.push": "$now" }'));
  assert.equal(applyTo(stored, { event: 'update', set: { 'waiting.push': '$now' } }).pushDue, undefined);
});

test('a card whose dismiss_task failed is asked again with its taskId, and prints no chain (1a, D-103)', () => {
  const card = { kind: 'start', part: 'FIX-2', taskId: 'task_1', push: '$now' };
  const waits = applyEvent(r1State(), { event: 'update', set: { status: 'waiting', waiting: card } }, { now: R1_AT });
  const file = fileOf(waits);
  const out = applyFile(file, { event: 'update', person: 'sigue', set: { 'waiting.question': 'Did you click the card?', 'waiting.push': '$now' } }, { now: new Date(LATER2) });
  assert.deepEqual([out.status, out.startChain, out.pushDue], ['waiting', undefined, undefined]);
  const w = JSON.parse(fs.readFileSync(file, 'utf8')).waiting;
  assert.deepEqual([w.taskId, w.push, w.question], ['task_1', LATER2, 'Did you click the card?']);
});

test('the card of a -final, -ci, -steps or -close session: the run waits, and its first event sets closing back (1b, D-103; D-104)', () => {
  const at = { now: new Date(LATER2) };
  for (const [phase, s] of Object.entries(closingStates())) {
    const waiting = { kind: 'start', part: 'B', taskId: 'task_1', push: '$now' };
    assert.throws(() => applyTo(s, { event: 'update', set: { waiting } }, LATER2), /leaves the run "closing": write "status": "waiting"/, phase);
    const file = fileOf(s);
    const asked = applyFile(file, { event: 'update', set: { status: 'waiting', waiting }, parts: { B: { session: { name: `baton-demo-${phase}`, id: null } } } }, at);
    assert.deepEqual([asked.status, asked.startChain, asked.pushDue], ['waiting', undefined, undefined], phase);
    const back = applyFile(file, { ...closeStart('local_card', `baton-demo-${phase}`, { origin: 'session', start: 'card' }), sent: undefined }, at);
    assert.deepEqual([back.status, back.startChain], ['closing', undefined], phase);
    const after = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual([after.closing.phase, after.closing.sessions, after.messagesSinceUser], [phase, ['local_card'], s.messagesSinceUser]);
    assert.deepEqual([partOf(after, 'B').session.id, partOf(after, 'B').status, partOf(after, 'B').startedAt], ['local_card', 'done', partOf(s, 'B').startedAt]);
  }
});

test('a row may carry its reserve, checked as a row; the Fable question waits on a part not started, and its pause holds the next (D-108)', () => {
  const s = runningState();
  const b = partOf(s, 'B');
  b.critic = { model: 'claude-fable-5-2', effort: 'high', skills: [], reason: 'x', reserve: { model: 'opus', effort: 'high' } };
  assert.deepEqual(validateState(s), []);
  for (const [reserve, said] of [[{ model: 'opus' }, 'critic.reserve.effort'], ['opus high', 'critic.reserve:'], [{ model: 'opus', effort: 'high', reserve: { model: 'haiku', effort: 'low' } }, 'critic.reserve.reserve'], [true, 'critic.reserve:']]) {
    const bad = structuredClone(s);
    partOf(bad, 'B').critic.reserve = reserve;
    assert.ok(validateState(bad).some((e) => e.includes(said)), said);
  }
  // `false`, the person's refusal of a substitute, only in a row on Fable, by its alias or its id.
  for (const [model, ok] of [['claude-fable-5-2', true], ['fable', true], ['opus', false]]) {
    const no = structuredClone(s);
    partOf(no, 'B').critic = { ...partOf(no, 'B').critic, model, reserve: false };
    assert.equal(validateState(no).some((e) => e.startsWith('parts.B.critic.reserve')), !ok, model);
  }
  const asked = applyEvent(doneA(s), { event: 'update', set: { status: 'waiting', waiting: { kind: 'question', part: 'B' } } }, { now: NOW });
  assert.equal(asked.waiting.kind, 'question');
  assert.equal(partOf(asked, 'B').status, 'pending');
  const paused = applyEvent(asked, { event: 'update', person: 'Wait for the reset', set: { status: 'paused', waiting: null, paused: { ...readTemplate().pausedExample, next: 'B' } } }, { now: NOW });
  assert.deepEqual(validateState(paused), []);
  // start.md, "A Fable row and its meter": the pause goes back to a run at work, with the answered question gone.
  const said = fs.readFileSync(path.join(here, '..', '..', 'skills', 'event', 'start.md'), 'utf8').match(/^\| A start \|.*$/m)[0];
  for (const words of ['`from: "running"`', '`parts: []`', '`next` the part', '`pauseAnswered: true`']) assert.ok(said.includes(words), words);
  assert.deepEqual([paused.paused.from, paused.paused.waiting, paused.paused.parts, paused.paused.pauseAnswered], ['running', null, [], true]);
  const on = applyEvent(applyEvent(paused, { event: 'update', person: 'continúa', set: { status: paused.paused.from, waiting: paused.paused.waiting, paused: null } }, { now: NOW }), { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW });
  assert.deepEqual([on.status, on.waiting, partOf(on, 'B').status], ['running', null, 'working']);
});

// ---- the starts, the effort and the wakes of 0.7.0 (D-109)

const REFUSED = { event: 'update', part: 'FIX-2', trace: { origin: 'session', start: 'refused' } };

test('a refused start is written with the step that came after it, in the same list, from 0.7.0 (1e, D-109)', () => {
  const r1 = r1State();
  const took = { event: 'session', part: 'FIX-2', session: { id: 'local_f1', name: 'baton-demo-f1' }, actual: { model: 'opus', effort: 'medium' }, sent: 1, trace: { origin: 'session', start: 'message' } };
  const waits = (waiting) => ({ event: 'update', set: { status: 'waiting', waiting: { part: 'FIX-2', push: '$now', ...waiting } } });
  const file = fileOf(r1);
  const before = fs.readFileSync(file, 'utf8');
  // With nothing behind it: refused, with the chain and its sessions, and understood without the skill in front.
  assert.throws(() => applyFile(file, REFUSED, { now: new Date(R1_AT) }), (e) => {
    assert.match(e.message, /"trace": \{ "start": "refused" \} leaves part FIX-2 with no session, in a run "reopened".*"When the app will not start it" in \S+\/skills\/event\/start\.md.*in the same event or a later one of the same list: the "session" event that starts the part.*"set": \{ "status": "waiting", "waiting"/);
    assert.match(e.errors.join('\n'), /\(2\) a live session[\s\S]*\(4\) no session at the row[\s\S]*baton-demo-f1 \(part FIX-1, local_f1\)/);
    return true;
  });
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'nothing was written');
  // r0's list: the refusal taken back, then the live session that takes the part. In the other order nothing carries it.
  const r0 = { ...REFUSED, sent: -1 };
  assert.equal(applyTo(r1, [r0, took], R1_AT).status, 'reopened');
  assert.throws(() => applyTo(r1, [took, REFUSED], R1_AT), /leaves part FIX-2 with no session/);
  assert.throws(() => applyTo(r1, [REFUSED, { ...took, part: 'FIX-1', session: { id: 'local_f1', name: 'baton-demo-f1' } }], R1_AT), /leaves part FIX-2/);
  // The card's STATE, the question, and a message the app refused held as the quota's or as blocked: in the same event or in a later one.
  for (const w of [{ kind: 'start', taskId: 'task_1' }, { kind: 'start', taskId: null }, { kind: 'quota', held: 'the start of FIX-2' }, { kind: 'blocked' }]) {
    assert.equal(applyTo(r1, { ...REFUSED, sent: -1, set: waits(w).set }, R1_AT).status, 'waiting', w.kind);
    assert.equal(applyTo(r1, [r0, waits(w)], R1_AT).status, 'waiting', w.kind);
  }
  // The same in the close's work, which is the done part's.
  const s = closingStates().review;
  assert.throws(() => applyTo(s, { event: 'update', trace: { start: 'refused' } }, LATER2), (e) => /leaves part B with no session, in a run "closing"/.test(e.message) && /Part B stays "done"/.test(e.errors.join('\n')));
  // A session opened ahead that was refused holds no part.
  assert.equal(applyTo(runningState(), { event: 'update', part: 'B', trace: { start: 'refused' } }).status, 'running');
  // A run of 0.6 goes on as before, until its update to 0.7.0; one of no version too.
  for (const v of ['0.6.0', '0.6.1', null, undefined]) assert.ok(applyTo({ ...r1, pluginVersion: v }, REFUSED, R1_AT).startChain, String(v));
  const up = { ...r1, pluginVersion: '0.6.1' };
  assert.throws(() => applyTo(up, [{ event: 'upgrade', by: 'version', applied: [], pending: [] }, REFUSED], R1_AT), /leaves part FIX-2/);
});

// What a start the app refused, or that this chat cannot ask for, prints: the numbers of its steps.
const chainOf = (s, ev, at = R1_AT) => applyTo(s, ev, at).startChain?.steps.slice(1).map((x) => x.slice(0, 3));

test('startChain: a live session at the row, then the subagent the yes names; without that yes, what 0.7 did, the card included (4, D-114)', () => {
  const mine = { event: 'update', part: 'FIX-2', person: 'sigue', trace: { origin: 'person', turn: R1_AT, start: 'refused' } };
  const withRow = delegate(r1State(), 'subagent-implementer');
  // The same chain in an automated turn and in the person's, whatever `next-part` says; a delegation of every row is not this yes.
  for (const ev of [REFUSED, mine]) {
    for (const s of [withRow, delegate(withRow, 'next-part')]) assert.deepEqual(chainOf(by061(s), ev), ['(2)', '(3)']);
    for (const s of [r1State(), delegate(r1State(), 'next-part'), delegate(r1State(), '*')]) assert.deepEqual(chainOf(by061(s), ev), ['(2)', '(4)']);
  }
  const [, live, inChat] = applyTo(by061(withRow), REFUSED, R1_AT).startChain.steps;
  assert.match(live, /set_session_title to "baton · <plan title> · FIX-2" when the session's label says "\(title set by an agent\)"/);
  assert.match(inChat, /in the background.*"The call" in \S+\/skills\/event\/subagent\.md.*"subagent": \{\}, "trace": \{ "start": "subagent" \}.*"run_in_background": true.*"subagent": \{ "id".*a push notification.*No card, no question, and no start below the row/);
  assert.doesNotMatch(applyTo(by061(withRow), REFUSED, R1_AT).startChain.steps.join('\n'), /own_initiative|"taskId"/);
  // A card or a question written all the same leaves the chain said: with that yes neither ends it. Without it, the card taken does.
  for (const taskId of ['task_1', null]) {
    const wait = { event: 'update', set: { status: 'waiting', waiting: { kind: 'start', part: 'FIX-2', taskId, push: '$now' } } };
    assert.deepEqual(chainOf(withRow, [{ ...REFUSED, sent: -1 }, wait]), ['(2)', '(3)'], String(taskId));
    assert.deepEqual(chainOf(r1State(), [{ ...REFUSED, sent: -1 }, wait]), taskId ? undefined : ['(2)', '(4)'], String(taskId));
  }
  // The step that takes it, in the same list: a live session, or the subagent. Alone, a refusal leaves a part with no session.
  assert.throws(() => applyTo(withRow, REFUSED, R1_AT), (e) => /leaves part FIX-2 with no session/.test(e.message) && /\(2\)[\s\S]*\n\(3\)/.test(e.errors.join('\n')) && !/taskId/.test(e.errors.join('\n')));
  const goes = { event: 'update', part: 'FIX-2', subagent: {}, trace: { origin: 'session', start: 'subagent' } };
  const o = applyTo(withRow, [REFUSED, goes], R1_AT);
  assert.deepEqual([o.status, o.startChain], ['reopened', undefined]);
  // The app refused the subagent's own call too: what is left is what a run without that yes does, and no question offers it again.
  const givenUp = { event: 'update', part: 'FIX-2', subagent: null, set: { status: 'waiting', waiting: { kind: 'start', part: 'FIX-2', taskId: null, push: '$now' } } };
  const [, , rest] = applyTo(applyEvent(applyEvent(withRow, REFUSED, { now: R1_AT }), goes, { now: R1_AT }), givenUp, R1_AT).startChain.steps;
  assert.match(rest, /^\(4\) no session at the row, and the app refused the subagent's call too, .*the question without its button «Run it in this chat as a subagent»/);
  assert.doesNotMatch(applyTo(r1State(), [{ ...REFUSED, sent: -1 }, { event: 'update', set: givenUp.set }], R1_AT).startChain.steps[2], /without its button/);
  // The close's work goes down the same chain, with the run closing.
  const closing = delegate(closingStates().review, 'subagent-implementer');
  const steps = applyTo(by061(closing), { event: 'update', trace: { origin: 'session', start: 'refused' } }, LATER2).startChain.steps;
  assert.match(steps[2], /^\(3\) .*the work is done in a subagent.*"part": "B", "subagent": \{\}.*"status": "closing", "waiting": null/);
  const close = delegate(closingStates().steps, 'subagent-implementer');
  assert.match(applyTo(by061(close), { event: 'update', trace: { origin: 'session', start: 'refused' } }, LATER2).startChain.steps[2], /the work is done in a subagent.*"subagent": \{\}/);
  // No part to name: words, never "null".
  assert.throws(() => applyTo({ ...deliveredState(), current: null }, { event: 'update', set: { waiting: { kind: 'start', taskId: null } } }, LATER2), (e) => /Part <part> has not started/.test(e.errors.join('\n')) && !/\bnull has/.test(e.errors.join('\n')));
});

test('startChain with this chat below the part: printed by its `next`, with no start tried (1f, D-114)', () => {
  const chat = (effort) => ({ ...COORD, effort });
  const base = (row = 'high', more = {}) => { const s = { ...runningState(), ...more }; partOf(s, 'B').implementer.effort = row; return s; };
  const next = (effort, trace = { origin: 'session', start: 'start_session' }) => [END_A, { event: 'next', part: 'B', startSha: { root: SHA('b') }, coordinator: chat(effort), trace }];
  const yes = delegate(base(), 'subagent-implementer');
  for (const ev of [next('medium'), next('medium', { origin: 'person', turn: NOW, start: 'start_session' }).map((e) => ({ ...e, trace: { origin: 'person', turn: NOW, ...e.trace }, ...(e.event === 'done' ? { person: 'sigue' } : {}) }))]) {
    const said = applyTo(yes, ev).startChain;
    assert.match(said.steps[0], /\(1\) is not tried: this chat is at medium, below the high the part starts at/);
    assert.deepEqual(said.steps.slice(1).map((x) => x.slice(0, 3)), ['(2)', '(3)']);
    assert.deepEqual(said.sessions.map((x) => x.id), ['local_a']);
  }
  // Without the yes: 0.7's way, whose first try is a start at this chat's effort.
  const asks = applyTo(base(), next('medium')).startChain.steps[2];
  assert.match(asks, /^\(4\).*\(a\) start_session at this chat's effort, medium.*\(b\) the live session, though below the row.*\(c\) the card.*\(d\) with the card refused too, wait for the person/);
  // This chat at the row or above, an effort nobody knows, or what the person let the part go with: the start is tried.
  for (const effort of ['high', 'xhigh', 'unknown']) assert.equal(applyTo(yes, next(effort)).startChain, undefined, effort);
  const let_ = structuredClone(yes);
  partOf(let_, 'B').implementer.accepted = 'medium';
  assert.equal(applyTo(let_, next('medium')).startChain, undefined);
  // What was started already, by message or in the subagent, prints none.
  const live = [...next('medium', { origin: 'session' }), { event: 'session', part: 'B', session: { id: 'local_a', name: 'baton-demo-a' }, coordinator: chat('medium'), sent: 1, trace: { start: 'message' } }];
  assert.equal(applyTo(yes, live).startChain, undefined);
  assert.equal(applyTo(yes, [...next('medium', { origin: 'session' }), { event: 'update', part: 'B', subagent: {}, trace: { start: 'subagent' } }]).startChain, undefined);
  // The close's work too, once its phase and the session it lost are written.
  const closing = delegate(closingStates().review, 'subagent-implementer');
  partOf(closing, 'B').implementer.effort = 'high';
  assert.match(applyTo(closing, { ...phaseFirst({}, 'baton-demo-final'), coordinator: chat('medium') }, LATER2).startChain.steps[0], /"closing\.phase": "review".*\(1\) is not tried: this chat is at medium/);
  // A part that 0.7 ran in the foreground of this chat has its start and no session: nothing is said of it.
  const old = applyEvent(applyEvent(base(), END_A, { now: NOW }), { event: 'next', part: 'B', startSha: { root: SHA('b') }, trace: { start: 'subagent' } }, { now: NOW });
  assert.equal(applyTo(old, { event: 'update', part: 'B', rows: 1, coordinator: chat('medium') }).startChain, undefined);
});

test('subagent: the part whole in one call, its id kept, no session beside it, and gone at the done (1f, D-114)', () => {
  const r = (() => {
    const s = applyEvent(runningState(), END_A, { now: NOW });
    const file = fileOf(applyEvent(s, { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW }));
    return { on: (ev, at = LATER) => applyFile(file, { event: 'update', part: 'B', trace: { origin: 'notification' }, ...ev }, { now: new Date(at) }), b: () => partOf(JSON.parse(fs.readFileSync(file, 'utf8')), 'B'), file };
  })();
  assert.throws(() => r.on({ subagent: { id: 'a1' } }), /goes before the Agent call, and its "id" after it/);
  r.on({ subagent: {}, trace: { origin: 'session', start: 'subagent' } });
  assert.deepEqual(r.b().subagent, { id: null, step: 'part', at: LATER });
  assert.equal(r.b().startedAt, LATER, 'its start is the moment the work goes out');
  r.on({ subagent: { id: 'a1' } });
  r.on({ subagent: { id: 'a1' } });
  assert.deepEqual([r.b().subagent.id, r.b().subagentIds], ['a1', ['a1']]);
  // Never two at once: another id, the work again, or a session.
  assert.throws(() => r.on({ subagent: { id: 'a2' } }), /already has the subagent a1 on "part", and never two at once/);
  assert.throws(() => r.on({ subagent: {} }), /a message to that id resumes it.*Only when the app says that it does not exist.*"gone"/);
  assert.throws(() => r.on({ event: 'session', session: { id: 'local_b', name: 'baton-demo-b' } }), /part B is at work in a subagent of this chat.*no session takes it.*"After a cut" in \S+\/skills\/event\/subagent\.md/);
  assert.throws(() => r.on({ event: 'session', session: { id: null, name: 'baton-demo-b' } }), /and none starts for it/);
  // The app does not know the id: another takes the work, and both are kept for the cost.
  r.on({ subagent: { gone: 'No agent a1 found' } });
  assert.equal(r.b().subagent.id, null);
  // Its result does not close the part before the state has its id: the cost of its work would be lost.
  const over = { event: 'done', part: 'B', inventory: INVENTORY, endSha: { root: SHA('c') }, rounds: 2, reviewerUsage: USAGE(2), wake: true };
  const list = (first) => applyTo(JSON.parse(fs.readFileSync(r.file, 'utf8')), [...first, over], LATER);
  assert.throws(() => list([]), /part B: its work was a subagent's of this chat whose id the state lacks.*"subagent": \{ "id": "<the id of its notice>" \}.*`cli-review\.mjs calls` gives it.*"subagent": null/);
  for (const subagent of [{ id: 'a2' }, null]) assert.equal(list([{ event: 'update', part: 'B', subagent }]).part.status, 'done', JSON.stringify(subagent));
  r.on({ subagent: { id: 'a2' } });
  // The person's word is attended meanwhile, and leaves it as it is.
  r.on({ person: '¿cómo va?', trace: { origin: 'person', turn: LATER } });
  assert.equal(r.b().subagent.id, 'a2');
  // A pause keeps it, to go on with the same one.
  r.on({ set: { status: 'paused', paused: { at: '$now', from: 'running', parts: ['B'], next: null, held: [], waiting: null, reason: 'person' } }, parts: { B: { status: 'paused' } } });
  assert.equal(r.b().subagent.id, 'a2');
  // No other field writes it, and a shape nobody can read is refused.
  assert.throws(() => r.on({ parts: { B: { subagent: null } } }), /may not set "subagent"/);
  assert.throws(() => r.on({ parts: { B: { subagentIds: [] } } }), /may not set "subagentIds"/);
  for (const bad of ['a1', { id: 7 }, { gone: 7 }]) assert.throws(() => r.on({ subagent: bad }), StateError, JSON.stringify(bad));
  // What it does is the script's to say, right or wrong.
  for (const step of ['part', 'review']) assert.throws(() => r.on({ subagent: { step, gone: 'x' } }), /"subagent" is \{\} before the Agent call, \{ "id" \} after it.*its "step" is the script's to write/, step);
  r.on({ event: 'done', inventory: INVENTORY, endSha: { root: SHA('c') }, rounds: 2, reviewerUsage: USAGE(2), set: { status: 'running', paused: null } });
  assert.deepEqual([r.b().subagent, r.b().subagentIds.length], [undefined, 2]);
  assert.deepEqual(validateFile(r.file), []);
  // Done, only a phase gives it work; and one that has not started, or holds a session, takes none.
  assert.throws(() => r.on({ subagent: {} }), /part B is "done"/);
  assert.throws(() => applyTo(runningState(), { event: 'update', part: 'B', subagent: {} }), /part B is "pending"/);
  assert.throws(() => applyTo(runningState(), { event: 'update', part: 'A', subagent: {} }), /part A has its session \(local_a\).*cleared first/);
  assert.throws(() => applyTo(r1State(), { event: 'update', part: 'FIX-2', subagent: null, set: { subagent: 1 }, parts: { 'FIX-2': { subagent: { id: 'x' } } } }, R1_AT), StateError);
});

test('subagent of a phase: one for what each message asks, in the part already done, and out when that work is over (1f, D-114)', () => {
  const file = fileOf(closingStates().review);
  const on = (ev) => applyFile(file, Array.isArray(ev) ? ev : { event: 'update', part: 'B', ...ev }, { now: new Date(LATER2) });
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const b = () => partOf(read(), 'B');
  const was = b().startedAt;
  on({ subagent: {} });
  // Nor does its result move the phase on.
  assert.throws(() => on({ set: { 'closing.phase': 'deliver' } }), /whose id the state lacks/);
  on({ subagent: { id: 'x1' } });
  assert.deepEqual([b().subagent.step, b().subagentIds, b().startedAt], ['review', ['x1'], was]);
  const session = { event: 'session', part: 'B', session: { id: 'local_x', name: 'baton-demo-final' } };
  assert.throws(() => on(session), /in a subagent of this chat/);
  // The phase sent back, or asked again after an answer, is the same one's: a message to its id.
  on({ set: { 'closing.phase': 'review' }, sent: 1, wake: true });
  assert.equal(b().subagent.id, 'x1');
  // The phase that follows takes its own, and one whose phase is over holds nobody back: a session may take what comes.
  on({ set: { 'closing.phase': 'deliver' }, subagent: {} });
  assert.deepEqual([b().subagent.step, b().subagent.id], ['deliver', null]);
  on({ subagent: { id: 'x2' } });
  // The close's steps, each with its name and its own.
  on([{ event: 'update', set: { 'closing.phase': 'steps' }, closeStep: { steps: ['clientTests', 'qaMatrix'] } }, { event: 'update', closeStep: { step: 'clientTests', status: 'working' } }]);
  assert.equal(b().subagent, undefined);
  on({ subagent: {} });
  assert.equal(b().subagent.step, 'steps clientTests');
  on({ subagent: { id: 'x3' } });
  on([{ event: 'update', closeStep: { step: 'clientTests', status: 'done' } }, { event: 'update', part: 'B', closeStep: { step: 'qaMatrix', status: 'working' }, subagent: {} }]);
  assert.deepEqual([b().subagent, b().subagentIds], [{ id: null, step: 'steps qaMatrix', at: LATER2 }, ['x1', 'x2', 'x3']]);
  on({ subagent: { id: 'x4' } });
  on({ closeStep: { step: 'qaMatrix', status: 'done' }, set: { status: 'running', 'closing.phase': null } });
  assert.equal(b().subagent, undefined);
  assert.deepEqual(validateFile(file), []);
  assert.throws(() => on({ subagent: {} }), /part B is "done"/);
});

test('«Stop it and start again» sends the work down the whole chain, the subagent in it: only the wait for a start says that the app refused its call (D-109, D-114)', () => {
  // The app closed the chat for memory and brought it back below the row, the usual reason for a subagent.
  const LOW = { ...COORD, effort: 'medium' };
  const out = (state, part, set) => applyTo(state, { event: 'update', part, person: 'Stop it and start again', coordinator: LOW, subagent: null, set }, LATER2).startChain?.steps;
  const at = (state, part) => applyEvent(applyEvent(state, { event: 'update', part, subagent: {} }, { now: LATER2 }), { event: 'update', part, subagent: { id: 'a1' } }, { now: LATER2 });
  const never = delegate(applyEvent(applyEvent(runningState(), END_A, { now: NOW }), { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW }), 'subagent-implementer');
  const had = applyEvent(structuredClone(never), { event: 'update', parts: { B: { session: { name: 'baton-demo-b', id: null } } } }, { now: NOW });
  const phase = delegate(closingStates().review, 'subagent-implementer');
  delete partOf(phase, 'B').session;
  for (const [what, state, status] of [['a part with no session before', never, 'running'], ['a part that lost one', had, 'running'], ['a phase', phase, 'closing']]) {
    const s = at(state, 'B');
    const again = out(s, 'B', { status, waiting: null });
    assert.equal(again?.length, 3, what);
    assert.match(again[0], /\(1\) is not tried: this chat is at medium/, what);
    assert.match(again[2], /^\(3\) no session at the row: .*"subagent": \{\}, /, what);
    // The app refused its call twice: the question, and no call in the chain.
    const refused = out(s, 'B', { status: 'waiting', waiting: { kind: 'start', part: 'B', taskId: null, push: '$now' } });
    assert.match(refused[2], /^\(4\) no session at the row, and the app refused the subagent's call too/, what);
    // Or the card, which the app took: nothing is left of the chain.
    assert.equal(out(s, 'B', { status: 'waiting', waiting: { kind: 'start', part: 'B', taskId: 'task_1', push: '$now' } }), undefined, what);
  }
});

test('a subagent that ends with no result is asked by its id, and its silence has a question of its own (D-109, D-114)', () => {
  const s = applyEvent(applyEvent(runningState(), END_A, { now: NOW }), { event: 'next', part: 'B', startSha: { root: SHA('b') } }, { now: NOW });
  const file = fileOf(s);
  const at = (minutes) => new Date(Date.parse(NOW) + minutes * 60000);
  const on = (minutes, ev) => applyFile(file, { event: 'update', part: 'B', trace: { origin: 'notification' }, ...ev }, { now: at(minutes) });
  const silent = (minutes) => on(minutes, { wake: true, noBlock: true }).noBlock;
  on(1, { subagent: {} });
  on(1, { subagent: { id: 'a1' } });
  const first = silent(10);
  assert.equal(first.escalate, false);
  assert.match(first.next, /SendMessage to the subagent that does it \(a1\): "baton · part B: end your turn with the baton-result block and save it as `<the result file's name>`\. Nothing of yours goes on once your turn ends: wait inside it for what still runs\."/);
  on(10, { sent: 1, rows: 1 });
  // The line of a session whose own work runs on would leave this one silent for good: it says nothing here.
  assert.throws(() => on(11, { wake: true, monitor: true }), /which writes no such line.*is "noBlock": true/);
  const over = silent(16);
  assert.equal(over.escalate, true);
  // No session and no link, and the button that takes the subagent out first.
  assert.match(over.next, /with its last words and the buttons «Stop it and start again» \/ «I'll look at it».*The subagent of this chat that does part B has ended \d turns in a row without a result\. Stop it and start again, or will you look at it\?/);
  assert.doesNotMatch(over.next, /new session|session's link/);
  on(16, { set: { status: 'waiting', waiting: { kind: 'blocked', part: 'B', noResult: true, question: 'Part B ended 2 turns in a row without a result.', push: '$now' } } });
  // The app no longer knows it: the one that takes the work owes nothing of that silence.
  on(20, { person: 'sigue', trace: { origin: 'person', turn: nowIso(at(20)) }, subagent: { gone: 'No agent a1' }, set: { status: 'running', waiting: null } });
  on(20, { subagent: { id: 'a2' } });
  assert.deepEqual([silent(40).n, silent(40.1).escalate], [1, false]);
});

// Walked in full, every event as the texts write it: each start refused, from the launch to the close (1, D-114).
test('a run whose every start is refused reaches its close, each piece of work in a subagent, with nothing asked of the person (1, D-114)', () => {
  const file = fileOf(delegate(launchedState(), 'subagent-implementer'));
  const NOTE = { origin: 'notification' };
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const step = (...events) => applyFile(file, events.map((ev) => ({ event: 'update', trace: NOTE, ...ev })), { now: new Date(LATER) });
  const refused = { trace: { ...NOTE, start: 'refused' } };
  let n = 0;
  // The refusal and the call in one STATE, then the id of the call; what is out, its work named by the script, and that the run waits for nobody.
  const goes = (part, work, ...before) => {
    step(...before, refused, { part, subagent: {}, trace: { ...NOTE, start: 'subagent' } });
    step({ part, subagent: { id: `s${++n}` } });
    const s = read();
    assert.deepEqual([partOf(s, part).subagent.step, partOf(s, part).subagent.id, s.waiting ?? null], [work, `s${n}`, null], work);
  };
  const done = (part, c) => ({ event: 'done', part, inventory: INVENTORY, endSha: { root: SHA(c) }, rounds: 1, reviewerUsage: USAGE(1), wake: true });
  const phase = (name, set = {}) => ({ wake: true, set: { status: 'closing', 'closing.phase': name, ...set } });
  goes('A', 'part');
  goes('B', 'part', done('A', 'b'), { event: 'next', part: 'B', startSha: { root: SHA('b') }, coordinator: COORD });
  goes('B', 'review', done('B', 'c'), phase('review'));
  goes('B', 'deliver', { wake: true, set: { status: 'running', 'closing.phase': null } }, phase('deliver', { 'delivery.sentAt': '$now' }));
  goes('B', 'local-ci', phase('local-ci', { 'delivery.localCi': { at: '$now', unavailable: ['root'], replica: 'sent', heads: { root: SHA('c') } } }));
  step({ wake: true, set: { status: 'delivered', 'closing.phase': null, 'delivery.mode': 'pr', 'delivery.localCi.replica': 'green', 'delivery.repos': { root: { outcome: 'pr', url: 'https://example.test/pr/7' } } } });
  assert.equal(partOf(read(), 'B').subagent, undefined);
  goes('B', 'steps clientTests', { ...phase('steps'), closeStep: { steps: ['clientTests', 'qaMatrix'], step: 'clientTests', status: 'working' } });
  goes('B', 'steps qaMatrix', { wake: true, closeStep: { step: 'clientTests', status: 'done' } }, { closeStep: { step: 'qaMatrix', status: 'working' } });
  step({ wake: true, closeStep: { step: 'qaMatrix', status: 'done' }, set: { status: 'delivered', 'closing.phase': null } });
  goes('B', 'close', phase('close'));
  step({ wake: true, set: { status: 'delivered', 'closing.phase': null, closedAt: '$now' } });
  const s = read();
  assert.deepEqual([s.status, s.closedAt, s.parts.map((p) => p.subagent)], ['delivered', LATER, [undefined, undefined]]);
  assert.deepEqual(s.parts.map((p) => p.subagentIds), [['s1'], ['s2', 's3', 's4', 's5', 's6', 's7', 's8']]);
  assert.deepEqual(validateFile(file), []);
});

test('what the machine check freed is not opened again by the turn that freed it, nor by a later one (59, D-114)', () => {
  const base = proposedState();
  const of = (id) => ({ ...structuredClone(base.parts[1]), id });
  let s = applyEvent(null, { event: 'propose', state: { ...structuredClone(base), parts: ['A', 'B', 'C', 'D', 'E'].map(of), status: undefined } }, { now: NOW });
  const on = (ev) => { s = applyEvent(s, ev, { now: NOW }); };
  const ahead = (id) => on({ event: 'session', part: id, session: { id: `local_${id}`, name: `baton-demo-${id.toLowerCase()}` }, ahead: true, sent: 1, coordinator: COORD });
  on({ event: 'approve', words: 'sí, lanza' });
  on({ event: 'launch', part: 'A', startSha: { root: SHA('a') }, set: { workerRunDir: 'C:/w', 'repos.root.baseSha': SHA('a') } });
  on({ event: 'session', part: 'A', session: { id: 'local_A', name: 'baton-demo-a' }, coordinator: COORD });
  for (const id of ['B', 'C', 'D', 'E']) ahead(id);
  on(END_A);
  on({ event: 'update', set: { status: 'waiting', waiting: { kind: 'machine', part: 'B', file: 'machine-B.md', push: '$now' } } });
  // «Free the run's sessions and check again»: E and D go, the plan's last first, and B starts with C still open.
  const free = (id, left) => ({ event: 'update', parts: { [id]: { session: { name: `baton-demo-${id.toLowerCase()}`, id: null } } }, set: { openAhead: left } });
  const turn = (state) => applyTo(state, [
    { event: 'update', person: "Free the run's sessions and check again", coordinator: COORD, set: { status: 'running', waiting: null } },
    { event: 'next', part: 'B', startSha: { root: SHA('b') }, coordinator: COORD, sent: 1, trace: { start: 'message' } },
  ], NOW).openDue;
  const kept = structuredClone(s);
  on(free('E', 2));
  on(free('D', 1));
  assert.deepEqual([s.openAhead, s.parts.filter((p) => p.session?.openedBy).map((p) => p.id)], [1, ['B', 'C']]);
  assert.equal(turn(s), undefined);
  // With `openAhead` as it was, that same turn opened them again.
  for (const id of ['E', 'D']) kept.parts.find((p) => p.id === id).session = { name: 'x', id: null };
  assert.deepEqual(turn(kept)?.parts.map((p) => p.part), ['D', 'E']);
});

test('a session opened ahead that the machine check frees leaves its part to start as one with none (59, D-114)', () => {
  let s = applyEvent(runningState(), { event: 'session', part: 'B', session: { id: 'local_b', name: 'baton-demo-b' }, ahead: true, sent: 1, coordinator: COORD }, { now: NOW });
  assert.equal(partOf(s, 'B').session.openedBy, COORD.sessionId);
  s = applyEvent(s, { event: 'update', parts: { B: { session: { name: 'baton-demo-b', id: null } } } }, { now: NOW });
  const b = partOf(s, 'B');
  assert.deepEqual([b.status, b.session.id, b.session.openedBy, b.replacedSessions], ['pending', null, undefined, ['local_b']]);
  s = applyEvent(applyEvent(s, END_A, { now: NOW }), { event: 'next', part: 'B', startSha: { root: SHA('b') }, coordinator: COORD }, { now: NOW });
  s = applyEvent(s, { event: 'session', part: 'B', session: { id: 'local_b2', name: 'baton-demo-b' }, sent: 1, coordinator: COORD }, { now: NOW });
  assert.equal(partOf(s, 'B').session.id, 'local_b2');
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
});

test('wakeDue: a wait for the limit\'s reset with its row and no wake is said, until one is scheduled or a word of theirs took it out (critic of 0.8, F-7)', () => {
  const s = runningState();
  s.authority = { allow: [], delegated: [{ row: 'usage-limit-wake', scope: 'this run', at: NOW, words: 'sí' }] };
  const reset = '2999-01-01T03:00:00Z';
  const wait = (resumeAt = reset, reason = 'usage-limit') => ({ status: 'paused', paused: { at: '$now', from: 'running', parts: [], next: 'B', held: [], waiting: null, reason, resumeAt } });
  const due = (set, state = s) => applyTo(state, { event: 'update', set, trace: { origin: 'session' } }, NOW).wakeDue;
  assert.match(due(wait()), /waits for the reset at 2999-01-01T03:00:00Z and no wake is scheduled for it: CronCreate/);
  const over = (more) => WAKE({ endedAt: NOW, ...more });
  assert.ok(due({ ...wait(), scheduledWake: over({ status: 'fired' }) }));
  assert.ok(due({ ...wait(), scheduledWake: over({ status: 'cancelled', why: "the pause's own takes its place" }) }));
  // With its wake, early or not; with none known; past; without the row; paused by them; at work.
  for (const early of [undefined, true]) assert.equal(due({ ...wait(), scheduledWake: WAKE(early ? { early } : {}) }), undefined);
  assert.deepEqual([due(wait(null)), due(wait('2026-12-01T00:00:00Z')), due(wait(), runningState()), due(wait(reset, 'person')), due({ 'spend': null })], [undefined, undefined, undefined, undefined, undefined]);
  // «no lo retomes solo», later in the same pause.
  const paused = applyEvent(s, { event: 'update', set: { ...wait(), scheduledWake: WAKE() } }, { now: NOW });
  assert.equal(applyTo(paused, { event: 'update', set: { scheduledWake: over({ status: 'cancelled', endedAt: LATER, why: 'no lo retomes solo' }) } }, LATER).wakeDue, undefined);
  // One of another reset, taken out where the pause learns a new one, settles nothing; nor does that of their «para», once the pause is the limit's again (final review 4, F-2).
  const gone = { scheduledWake: over({ status: 'cancelled', endedAt: LATER, why: 'its turn was cut' }) };
  assert.ok(applyTo(paused, { event: 'update', set: { ...gone, 'paused.resumeAt': '2999-01-08T03:00:00Z' } }, LATER).wakeDue);
  const stopped = { scheduledWake: over({ status: 'cancelled', endedAt: LATER, why: 'pause' }) };
  assert.equal(applyTo(paused, { event: 'update', set: { ...stopped, 'paused.resumeAt': '2999-01-08T03:00:00Z' } }, LATER).wakeDue, undefined);
  const para = applyEvent(paused, { event: 'update', set: { ...gone, 'paused.reason': 'person' } }, { now: LATER });
  assert.ok(applyTo(para, { event: 'update', set: { 'paused.reason': 'usage-limit', 'paused.at': '$now' } }, LATER2).wakeDue);
  // «No lo retomes solo», with the row in the profile's `allow`: silent though the reset moves, until a later word gives it back (final review 5, F-3).
  const moved = { event: 'update', set: { ...gone, 'paused.resumeAt': '2999-01-08T03:00:00Z' } };
  const allowed = { ...paused, authority: { allow: ['usage-limit-wake'], delegated: [] } };
  const no = { ...allowed, authority: { ...allowed.authority, declined: [{ row: 'usage-limit-wake', at: NOW, words: 'no lo retomes solo' }] } };
  const back = { ...no, authority: { ...no.authority, delegated: [{ row: 'usage-limit-wake', scope: 's', at: LATER, words: 'retómalo solo' }] } };
  assert.deepEqual([allowed, no, back].map((x) => Boolean(applyTo(x, moved, LATER).wakeDue)), [true, false, true]);
});

test('openDue: in a turn of the person, the parts with no session this chat may open, and never in another (1d, D-114)', () => {
  const chat = (effort, model = 'opus') => ({ ...COORD, model, effort });
  // Six parts, A at work; all their rows at high, but as `rows` says.
  const base = (more = {}, rows = {}) => {
    const s = { ...runningState(), openAhead: 4, ...more };
    const pending = (id) => ({ ...structuredClone(partOf(s, 'B')), id, implementer: { ...partOf(s, 'B').implementer, effort: rows[id] ?? 'high' } });
    s.parts = [partOf(s, 'A'), ...['B', 'C', 'D', 'E', 'F'].map(pending)];
    return s;
  };
  const mine = (effort = 'high', more = {}) => ({ event: 'update', person: 'sigue', coordinator: chat(effort), trace: { origin: 'person', turn: NOW }, ...more });
  const due = (s, ev = mine()) => applyTo(s, ev).openDue;
  const ids = (s, ev) => due(s, ev)?.parts.map((x) => x.part);
  assert.deepEqual(due(base()).parts, ['B', 'C', 'D', 'E'].map((part) => ({ part, effort: 'high' })), 'the plan\'s order, up to openAhead');
  assert.match(due(base()).why, /memory\.mjs.*"ahead": true.*"The sessions opened ahead" in \S+\/skills\/event\/start\.md.*a start the app refuses.*ends the openings of this turn/);
  assert.deepEqual(ids(base({ openAhead: 7 })), ['B', 'C', 'D', 'E', 'F']);
  assert.deepEqual(ids(base({ openAhead: 1 })), ['B']);
  // One opened already counts; so does each of this turn, until none is left to open.
  const some = base();
  partOf(some, 'B').session = { id: 'local_b', name: 'n', archived: false, archiveTries: 0, openedBy: 'local_coord1', openedAt: NOW };
  assert.deepEqual(ids(some), ['C', 'D', 'E']);
  const open = (id) => ({ event: 'session', part: id, session: { id: `local_${id}`, name: `baton-demo-${id}` }, ahead: true, sent: 1, coordinator: chat('high'), startEffort: 'high', trace: { origin: 'person', turn: NOW, start: 'start_session' } });
  const file = fileOf(base());
  const at = { now: new Date(NOW) };
  applyFile(file, mine(), at);
  assert.deepEqual(['B', 'C', 'D', 'E'].map((id) => (applyFile(file, open(id), at).openDue?.parts ?? []).map((x) => x.part).join('')), ['CDE', 'DE', 'E', '']);
  // The turn of the yes: once the first part's session is written, and not before.
  const first = { ...base(), status: 'running' };
  Object.assign(partOf(first, 'A'), { session: null, startedAt: null });
  assert.equal(due(first), undefined);
  const said = applyEvent(first, { event: 'update', person: 'sí, lanza', trace: { origin: 'person', turn: NOW } }, { now: NOW });
  assert.deepEqual(ids(said, { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, sent: 1, coordinator: chat('high'), startEffort: 'high', trace: { origin: 'person', turn: NOW, start: 'start_session' } }), ['B', 'C', 'D', 'E']);
  // This chat below the rows: only those it reaches, and none when it reaches none. What they let a part go with is its effort.
  assert.equal(due(base(), mine('medium')), undefined);
  assert.deepEqual(ids(base({}, { C: 'medium', E: 'low' }), mine('medium')), ['C', 'E']);
  const let_ = base();
  partOf(let_, 'D').implementer.accepted = 'medium';
  assert.deepEqual(due(let_, mine('medium')).parts, [{ part: 'D', effort: 'medium' }]);
  assert.equal(due(base(), mine('high', { coordinator: chat('high', 'haiku') })), undefined, 'a dearer family is above it too');
  // Not read in this turn: it says so, and names none.
  const unread = due(base(), { event: 'update', person: 'sigue', trace: { origin: 'person', turn: NOW } });
  assert.deepEqual(unread.parts, []);
  assert.match(unread.why, /has not read this chat's effort.*get_session for "self".*"coordinator"/);
  const later = { event: 'update', trace: { origin: 'person', turn: NOW } };
  assert.equal(due(applyEvent(base(), { ...later, person: 'sigue' }, { now: NOW }), later), undefined, 'once a turn');
  // Never: an automated turn, openAhead 0, one session for the plan, a pause, a close, a wait, or once the app refused one.
  for (const origin of ['session', 'notification', 'scheduled']) assert.equal(due(base(), { event: 'update', wake: true, coordinator: chat('high'), trace: { origin } }), undefined, origin);
  assert.equal(due(base({ openAhead: 0 })), undefined);
  assert.equal(due(base({ openAhead: 0, sessions: 'per-plan' })), undefined);
  assert.equal(due(base({ status: 'paused', paused: { at: NOW, from: 'running', parts: ['A'], next: null, held: [], waiting: null, reason: 'person' } })), undefined);
  assert.equal(due(base({ status: 'waiting', waiting: { kind: 'question', part: 'A', question: 'q', push: NOW, since: NOW } })), undefined);
  assert.equal(due(base(), { event: 'update', part: 'B', coordinator: chat('high'), trace: { origin: 'person', turn: NOW, start: 'refused' }, person: 'sigue' }), undefined);
  const closing = deliveredState();
  closing.parts.push({ ...structuredClone(partOf(runningState(), 'B')), id: 'C' });
  Object.assign(closing, { openAhead: 4 });
  assert.equal(applyTo(applyEvent(closing, { event: 'update', set: { status: 'closing', 'closing.phase': 'close' } }, { now: LATER }), mine(), LATER2).openDue, undefined);
  // A launch that waits for the week (D-115): that turn is the person's, so its sessions are opened in it, the first part's
  // too, which has not started. Any other pause for the limit, and the same one in the wake's turn, opens none.
  const RESET = '2099-01-04T06:00:00Z';
  const wait = { at: NOW, from: 'running', parts: [], next: 'A', held: [], waiting: null, reason: 'usage-limit', resumeAt: RESET };
  const held = base({ status: 'paused', paused: wait, spend: { basis: { runs: 5, usdPerWeight: 60, rest: 0.09, pace: 8 }, counters: { all: { percent: 99, resetsAt: RESET }, fable: null }, versions: [], accept: null, warnedAt: { all: RESET } } });
  Object.assign(partOf(held, 'A'), { session: null, startedAt: null });
  assert.deepEqual(ids(held), ['A', 'B', 'C', 'D']);
  assert.equal(due(held, { event: 'update', wake: true, coordinator: chat('high'), trace: { origin: 'scheduled' } }), undefined);
  assert.equal(due({ ...held, spend: { ...held.spend, warnedAt: {} } }), undefined);
  assert.equal(due({ ...held, paused: { ...wait, next: null, parts: ['A'] } }), undefined);
  // The app refuses its session: it holds nothing, and no chain starts the part before the reset (final review 3, F-1).
  const no = (part) => ({ event: 'update', person: 'sí, lanza', part, coordinator: chat('high'), trace: { origin: 'person', turn: NOW, start: 'refused' } });
  for (const id of ['A', 'B']) assert.equal(applyTo(held, no(id)).startChain, undefined, id);
  // At the wake it is the start that was refused, and the chain goes on.
  const taken = applyTo(held, [{ event: 'update', wake: true, trace: { origin: 'scheduled' }, set: { status: 'running', paused: null } }, { event: 'update', part: 'A', trace: { origin: 'scheduled', start: 'refused' } }, { event: 'update', part: 'A', trace: { origin: 'scheduled' }, set: { status: 'waiting', waiting: { kind: 'start', part: 'A', question: 'q', push: NOW, since: NOW } } }], LATER);
  assert.ok(taken.startChain?.steps.length);
  const mineA = open('A');
  const waits = applyEvent(applyEvent(held, mine(), { now: NOW }), mineA, { now: NOW });
  assert.deepEqual([partOf(waits, 'A').status, partOf(waits, 'A').startedAt, partOf(waits, 'A').session.openedBy], ['working', null, 'local_coord1']);
  assert.deepEqual(ids(waits), ['B', 'C', 'D']);
  const goes = applyEvent(applyEvent(waits, { event: 'update', set: { status: 'running', paused: null } }, { now: LATER }), { event: 'next', part: 'A', startSha: { root: SHA('a') }, sent: 1, trace: { origin: 'scheduled', start: 'message' } }, { now: LATER });
  assert.equal(partOf(goes, 'A').startedAt, LATER, 'its start is the message');
  assert.throws(() => applyEvent(goes, { ...mineA, session: { id: 'local_a2', name: 'x' } }, { now: LATER }), /only for a part "pending", or for the first of a launch that waits for the week; part A is "working"/);
  // A reopened run opens its FIX parts too.
  const reopened = { ...r1State(), openAhead: 4 };
  const two = partOf(reopened, 'FIX-2');
  Object.assign(partOf(reopened, 'FIX-1'), { status: 'working', endSha: null, doneAt: null, verified: null });
  Object.assign(two, { status: 'pending', startSha: null });
  reopened.current = 'FIX-1';
  assert.deepEqual(applyTo(reopened, { ...mine(), trace: { origin: 'person', turn: R1_AT } }, R1_AT).openDue?.parts.map((x) => x.part), ['FIX-2']);
});

test('newer: an update installed beside this version is said once, by number, and never in a checkout (19, D-114)', () => {
  const cache = path.join(tmpDir(), 'baton');
  const install = (v, whole = true) => {
    fs.mkdirSync(path.join(cache, v, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(cache, v, '.claude-plugin'), { recursive: true });
    fs.writeFileSync(path.join(cache, v, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'baton', version: v }));
    if (whole) fs.copyFileSync(script, path.join(cache, v, 'scripts', 'state.mjs'));
  };
  install('0.9.0');
  const file = fileOf({ ...runningState(), pluginVersion: '0.9.0' });
  const run = (v = '0.9.0', cmd = 'apply') => {
    const r = spawnSync(process.execPath, [path.join(cache, v, 'scripts', 'state.mjs'), cmd, file, JSON.stringify({ event: 'update', wake: true })], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout).newer;
  };
  assert.equal(run(), undefined, 'alone');
  // Older ones, one with no script, and folders that are no version.
  for (const v of ['0.8.0', '0.10.0-rc.1', 'marketplace']) install(v);
  install('0.12.0', false);
  assert.equal(run(), undefined);
  install('0.10.0');
  const said = run('0.9.0', 'preview');
  assert.deepEqual([said.version, path.normalize(said.path)], ['0.10.0', path.join(fs.realpathSync(cache), '0.10.0')]);
  assert.match(said.next, /Load \/baton:event again now with the Skill tool.*restart the app to use 0\.10\.0.*the run goes on as it is/);
  assert.equal(run().version, '0.10.0');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).newerSeen, '0.10.0');
  assert.equal(run(), undefined, 'once for each version');
  install('0.11.0');
  assert.deepEqual([run().version, run()], ['0.11.0', undefined]);
  // The new one, once loaded, has nothing newer beside it; and this checkout says nothing.
  assert.equal(newerVersion(path.join(cache, '0.11.0')), null);
  assert.equal(newerVersion(), null);
  assert.equal(applyTo(runningState(), { event: 'update', wake: true }).newer, undefined);
});

test('chatBelow: the coordinator\'s effort dropped below a row that has not started (2d, D-109)', () => {
  // A at work, B pending on opus high; the chat was at high.
  const start = (effort, over = {}) => ({ event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, sent: 1, startEffort: 'medium', coordinator: { ...COORD, effort }, trace: { start: 'start_session' }, ...over });
  const said = applyTo(launchedState(), start('medium')).chatBelow;
  assert.deepEqual([said.from, said.to, said.rows], ['high', 'medium', [{ part: 'B', row: 'high' }]]);
  assert.match(applyTo(launchedState(), start('medium', { person: 'sí', trace: { origin: 'person', turn: NOW, start: 'start_session' } })).chatBelow.why, /ask the person to put this chat back.*set_session_effort on "self" only when they ask/);
  // No drop, a drop that stays at the rows, a rise, or an effort nobody knows: nothing.
  const at = (from, to, row = 'high') => {
    const s = launchedState();
    s.coordinator.effort = from;
    partOf(s, 'B').implementer.effort = row;
    return applyTo(s, start(to)).chatBelow;
  };
  for (const [from, to, row] of [['high', 'high', 'xhigh'], ['xhigh', 'high', 'high'], ['medium', 'high', 'xhigh'], ['unknown', 'medium'], ['high', 'unknown']]) assert.equal(at(from, to, row), undefined, `${from} to ${to}`);
  assert.deepEqual(at('xhigh', 'high', 'max').rows, [{ part: 'B', row: 'max' }]);
  // The part that starts counts too; one done, or one opened ahead, whose effort was set at the launch, does not.
  const own = launchedState();
  partOf(own, 'A').implementer.effort = 'high';
  partOf(own, 'B').session = { id: 'local_b', name: 'n', openedBy: 'local_coord1', openedAt: NOW };
  assert.deepEqual(applyTo(own, start('medium')).chatBelow.rows, [{ part: 'A', row: 'high' }]);
  // Said once: the next start compares with the reading this one left.
  const file = fileOf(launchedState());
  assert.ok(applyFile(file, start('medium'), { now: new Date(NOW) }).chatBelow);
  assert.equal(applyFile(file, start('medium'), { now: new Date(NOW) }).chatBelow, undefined);
});

test('chatBelow: seen in an automated turn, it is kept for the person\'s next turn (D-109)', () => {
  const start = (effort) => ({ event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, sent: 1, startEffort: 'medium', coordinator: { ...COORD, effort }, trace: { origin: 'session', start: 'start_session' } });
  const mine = (sec) => ({ event: 'update', person: 'sigue', trace: { origin: 'person', turn: `2026-12-03T12:00:0${sec}Z` } });
  const on = (file, ev, sec) => applyFile(file, ev, { now: new Date(`2026-12-03T12:00:0${sec}Z`) }).chatBelow;
  let file = fileOf(launchedState());
  assert.match(on(file, start('medium'), 0).why, /decisions\.md row says it.*person's next turn/);
  assert.equal(on(file, { event: 'update', trace: { origin: 'session' } }, 1), undefined);
  const said = on(file, mine(2), 2);
  assert.match(said.why, /ask the person to put this chat back/);
  assert.deepEqual([said.from, said.to, said.rows], ['high', 'medium', [{ part: 'B', row: 'high' }]]);
  assert.equal(on(file, mine(3), 3), undefined);
  // Put back at its effort before they were told: nothing is below, and it is dropped.
  file = fileOf(launchedState());
  on(file, start('medium'), 0);
  on(file, { ...start('high'), session: { id: 'local_a2', name: 'baton-demo-a' } }, 1);
  assert.equal(on(file, mine(2), 2), undefined);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).chatBelowDue, undefined);
  assert.throws(() => applyTo(launchedState(), { event: 'update', set: { chatBelowDue: null } }), /chatBelowDue/);
});

test('raiseDue: in a turn of the person, the raise of the part at work is offered once and never ordered (2b, D-109)', () => {
  const s = launchedState();
  partOf(s, 'A').implementer.effort = 'xhigh';
  const started = applyEvent(s, { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, actual: { model: 'claude-sonnet-5-6', effort: 'high' } }, { now: NOW });
  const on = (file) => (sec, more = {}) => applyFile(file, { event: 'update', person: 'sigue sin parar, me voy a dormir', trace: { origin: 'person', turn: `2026-12-03T12:00:0${sec}Z` }, ...more }, { now: new Date(`2026-12-03T12:00:0${sec}Z`) }).raiseDue;
  const file = fileOf(started);
  for (const origin of ['session', 'notification', 'scheduled']) assert.equal(applyFile(file, { event: 'update', trace: { origin } }, { now: new Date(NOW) }).raiseDue, undefined, origin);
  const mine = on(file);
  const due = mine(0);
  assert.deepEqual([due.part, due.id, due.runs, due.row], ['A', 'local_a', 'high', 'xhigh']);
  assert.match(due.why, /offered, never made by itself.*«<part> works at <runs>, its row is <row>; say «raise <part>» and I ask the app, which waits for your click».*"The pending raise" in \S+\/skills\/event\/answer\.md/);
  assert.doesNotMatch(due.why, /set_session_effort/);
  // The state remembers the offer: no later turn prints it.
  assert.equal(partOf(JSON.parse(fs.readFileSync(file, 'utf8')), 'A').implementer.raiseOffered, '2026-12-03T12:00:00Z');
  assert.equal(mine(1), undefined);
  // Raised, or denied, in this same turn: nothing to offer.
  const raise = (effort, more = {}) => ({ parts: { A: { 'implementer.raised': { effort, at: '$now', ...more } } } });
  assert.ok(on(fileOf(started))(1, raise('high')));
  assert.equal(on(fileOf(started))(1, raise('high', { refused: true })), undefined);
  assert.equal(on(fileOf(started))(1, raise('xhigh')), undefined);
  assert.throws(() => mine(4, { parts: { A: { 'implementer.raised': 'xhigh' } } }), (e) => /implementer\.raised: \{ "effort", "at": "\$now" \}/.test(e.errors.join('\n')));
  assert.throws(() => mine(4, { parts: { A: { 'implementer.raiseOffered': true } } }), (e) => /implementer\.raiseOffered: when the raise/.test(e.errors.join('\n')));
});

test('raiseDue: an offer lasts as long as its session and its row, and their word as they leave is not spent (D-109)', () => {
  const s = launchedState();
  partOf(s, 'A').implementer.effort = 'high';
  const actual = { model: 'claude-sonnet-5-6', effort: 'medium' };
  const started = applyEvent(s, { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo-a' }, actual }, { now: NOW });
  const at = (sec) => `2026-12-03T12:00:${String(sec).padStart(2, '0')}Z`;
  const send = (file, sec, turn, more = {}) => applyFile(file, { event: 'update', person: 'sigue', trace: { origin: 'person', turn: at(turn) }, ...more }, { now: new Date(at(sec)) }).raiseDue;
  const impl = (file) => partOf(JSON.parse(fs.readFileSync(file, 'utf8')), 'A').implementer;
  const offered = () => { const file = fileOf(started); assert.equal(send(file, 1, 0).row, 'high'); assert.equal(send(file, 3, 2), undefined); return file; };
  // A replacement session, in an automated turn: nothing was offered for it, and the next turn of the person does.
  let file = offered();
  applyFile(file, { event: 'session', part: 'A', session: { id: 'local_a2', name: 'baton-demo-a' }, actual, trace: { origin: 'session' } }, { now: new Date(at(4)) });
  assert.equal(impl(file).raiseOffered, undefined);
  assert.equal(send(file, 6, 5).id, 'local_a2');
  // The row goes up: another raise. Down, or its model alone, is not.
  file = offered();
  assert.equal(send(file, 5, 4, { parts: { A: { 'implementer.model': 'opus' } } }), undefined);
  assert.equal(send(file, 7, 6, { parts: { A: { 'implementer.effort': 'xhigh' } } }).row, 'xhigh');
  assert.equal(send(file, 9, 8, { parts: { A: { 'implementer.effort': 'high' } } }), undefined);
  // A raise denied for the old row does not answer the new one; one denied with the new row does.
  const denied = { 'implementer.raised': { effort: 'medium', at: '$now', refused: true } };
  file = offered();
  assert.equal(send(file, 5, 4, { parts: { A: denied } }), undefined);
  assert.equal(send(file, 7, 6, { parts: { A: { 'implementer.effort': 'xhigh' } } }).runs, 'medium');
  assert.equal(send(fileOf(started), 1, 0, { parts: { A: { 'implementer.effort': 'xhigh', ...denied } } }), undefined);
  // «sube A, me voy a dormir»: silent for the rest of that turn, offered once more in their next one.
  file = offered();
  assert.equal(send(file, 5, 4, { parts: { A: { 'implementer.raiseAsked': '$now' } } }), undefined);
  assert.equal(send(file, 6, 4), undefined);
  assert.equal(applyFile(file, { event: 'update', trace: { origin: 'session' } }, { now: new Date(at(7)) }).raiseDue, undefined);
  assert.equal(send(file, 9, 8).runs, 'medium');
  assert.equal(impl(file).raiseAsked, undefined);
  assert.equal(send(file, 11, 10), undefined);
  assert.throws(() => send(file, 13, 12, { parts: { A: { 'implementer.raiseAsked': 'sí' } } }), (e) => /implementer\.raiseAsked: "\$now"/.test(e.errors.join('\n')));
});

test('a part started by message says what it runs on and what this chat runs at (D-109)', () => {
  // per-plan: B goes to the plan's session with its `next`, which has no `session` event after it.
  const s = { ...launchedState(), sessions: 'per-plan' };
  for (const p of s.parts) p.session = { id: 'local_a', name: 'baton-demo', archived: false, archiveTries: 0 };
  s.openAhead = 0;
  const a = applyEvent(applyEvent(s, { event: 'session', part: 'A', session: { id: 'local_a', name: 'baton-demo' } }, { now: NOW }), { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: 'r1 ?' }, { now: LATER });
  const next = (more = {}) => ({ event: 'next', part: 'B', startSha: { root: SHA('b') }, sent: 1, coordinator: { ...COORD, effort: 'medium' }, trace: { origin: 'session', start: 'message' }, ...more });
  const file = fileOf(a);
  // B's row is high and the chat dropped to medium: said, though B is no longer pending.
  assert.deepEqual(applyFile(file, next({ actual: { model: 'claude-opus-5-6', effort: 'medium' } }), { now: new Date(LATER) }).chatBelow.rows, [{ part: 'B', row: 'high' }]);
  assert.equal(partOf(JSON.parse(fs.readFileSync(file, 'utf8')), 'B').implementer.actual.effort, 'medium');
  assert.equal(applyFile(file, { event: 'update', person: 'x', trace: { origin: 'person', turn: LATER } }, { now: new Date(LATER) }).raiseDue.runs, 'medium');
  assert.throws(() => applyTo(a, next({ actual: 'medium' }), LATER), /"actual" needs/);
});

// The 27 turn ends with no block of `r0-kit-ia`'s P2, 2026-12-15 (its coordinator's transcript).
const R0_ENDS = ['16:24:13', '16:24:50', '16:25:17', '16:25:49', '16:26:05', '16:26:15', '17:08:34', '17:09:10', '17:09:46', '17:11:07', '17:11:21', '17:12:23', '17:13:33', '17:14:56', '17:16:06', '17:16:37', '17:17:35', '17:17:47', '17:18:08', '17:18:37', '17:19:09', '17:19:44', '17:20:20', '17:20:56', '17:21:38', '17:22:24', '17:42:55'].map((t) => `2026-12-15T${t}Z`);

test('noBlock: a turn end with no result is asked each time, and escalated at the fourth in a row or 5 minutes after the first message (D-109)', () => {
  const end = { event: 'update', part: 'A', wake: true, noBlock: true, trace: { origin: 'session' } };
  const line = { event: 'update', part: 'A', wake: true, monitor: true, trace: { origin: 'session' } };
  const sent = { event: 'update', part: 'A', sent: 1, rows: 1, trace: { origin: 'session' } };
  const open = () => {
    const file = fileOf({ ...runningState(), updatedAt: '2026-12-15T16:00:00Z' });
    return { on: (ev, at) => applyFile(file, ev, { now: new Date(at) }), a: () => partOf(JSON.parse(fs.readFileSync(file, 'utf8')), 'A') };
  };
  const plus = (sec) => new Date(Date.parse(R0_ENDS[0]) + sec * 1000).toISOString().replace('.000', '');
  const escalated = { event: 'update', part: 'A', rows: 1, set: { status: 'waiting', waiting: { kind: 'blocked', part: 'A', noResult: true, question: 'q', push: '$now' } }, trace: { origin: 'session' } };
  // What each of r0's turn ends asks for, by whether the session says the line at each: all 27, the escalation obeyed.
  // `running`: what get_session shows at a turn end under a minute after the last message.
  const night = (says, running = true) => {
    const r = open();
    const out = [];
    for (const [i, at] of R0_ENDS.entries()) {
      const o = r.on(says(i) ? line : end, at);
      const w = says(i) ? o.monitorWait : o.noBlock;
      if (w.silent) out.push('silent');
      else if (w.recent && running) out.push('running');
      else if (w.escalate) { out.push('escalate'); r.on(escalated, at); }
      else { out.push(says(i) ? 'foreground' : 'ask'); r.on(sent, at); }
    }
    return out;
  };
  const quiet = (n) => Array(n).fill('silent');
  assert.deepEqual(night(() => false), ['ask', 'running', 'ask', 'escalate', ...quiet(23)]);
  assert.deepEqual(night(() => false, false), ['ask', 'ask', 'ask', 'escalate', ...quiet(23)]);
  // The line from the second on: the one push is at 17:08:34, 42 minutes into the second silence.
  assert.deepEqual(night((i) => i > 0), ['ask', 'silent', 'silent', 'foreground', 'silent', 'silent', 'escalate', ...quiet(20)]);
  assert.deepEqual(night(() => true), ['silent', 'silent', 'foreground', 'silent', 'silent', 'silent', 'escalate', ...quiet(20)]);
  // Three in 26 seconds do not escalate; the message teaches the line.
  let r = open();
  const asks = [0, 10, 26].map((s) => { const o = r.on(end, plus(s)).noBlock; r.on(sent, plus(s)); return [o.n, o.escalate]; });
  assert.deepEqual(asks, [[1, false], [2, false], [3, false]]);
  r = open();
  assert.match(r.on(end, plus(0)).noBlock.next, /end your turn with the baton-result block.*baton-result: waiting-monitor · part A.*"sent": 1/);
  assert.equal(r.on(sent, plus(1)).noBlock, undefined);
  // It names the reviewer still out, before the line; under a minute after it, only an idle session is asked again.
  r = open();
  assert.match(r.on(end, plus(0)).noBlock.next, /a reviewer or a Critic of yours.*`status: reviewing`.*If other work of yours still runs/);
  r.on(sent, plus(1));
  let soon = r.on(end, plus(60)).noBlock;
  assert.deepEqual([soon.recent, soon.silent, soon.escalate], [true, false, false]);
  assert.match(soon.next, /under a minute ago.*"isRunning": true, send nothing.*Idle, it stopped after that message: in this turn, SendMessage/);
  // Skipped, no other event asks for it; the count runs, and a minute after the message the next one is asked.
  assert.equal(r.on({ event: 'update' }, plus(200)).noBlock, undefined);
  soon = r.on(end, plus(61)).noBlock;
  assert.deepEqual([soon.n, soon.recent], [3, undefined]);
  // Idle, it was asked: the next one under a minute after that message is skipped in its turn.
  r = open();
  for (const s of [0, 30]) { r.on(end, plus(s)); r.on(sent, plus(s)); }
  assert.equal(r.a().noBlock.asked, 2);
  assert.equal(r.on(end, plus(70)).noBlock.recent, true);
  r = open();
  r.on(end, plus(0)); r.on(sent, plus(1));
  // Five minutes after the first message, the second one escalates.
  const late = r.on(end, plus(302)).noBlock;
  assert.deepEqual([late.n, late.escalate], [2, true]);
  assert.match(late.next, /send no other\. Escalate.*"kind": "blocked", "part": "A", "noResult": true/);
  // The person's answer starts it again, and so does any other turn end of the session.
  r.on({ event: 'update', person: 'sigue', part: 'A', sent: 1, trace: { origin: 'person', turn: plus(400) } }, plus(400));
  assert.equal(r.on(end, plus(500)).noBlock.n, 1);
  r.on(sent, plus(500));
  r.on({ event: 'update', wake: true, trace: { origin: 'session' } }, plus(600));
  // That wake may be another session's: the row starts again, and the five minutes still count from the first message.
  assert.deepEqual([r.a().noBlock.n, r.a().noBlock.askedAt], [0, plus(500)]);
  assert.equal(r.on({ event: 'update' }, plus(610)).noBlock, undefined);
  const back = [900, 990].map((s) => { const o = r.on(end, plus(s)).noBlock; if (!o.escalate) r.on(sent, plus(s)); return [o.n, o.escalate]; });
  assert.deepEqual(back, [[1, false], [2, true]]);
  // The message does not end a count of `monitorWait` that runs.
  r = open();
  r.on(line, plus(0)); r.on(end, plus(20)); r.on(sent, plus(20));
  assert.equal(r.a().monitorWait.n, 1);
  assert.equal(r.on(line, plus(40)).monitorWait.n, 2);
  assert.equal(r.a().noBlock, undefined);
  // A result ends it; only a part at work, or a phase, is asked.
  r.on(end, plus(50));
  r.on({ event: 'update', part: 'A', parts: { A: { resultAt: plus(60) } } }, plus(60));
  assert.equal(r.a().noBlock, undefined);
  assert.throws(() => applyTo(doneA(), end), /part A is "done"/);
  const phase = applyEvent({ ...doneA(), current: 'A', status: 'closing', closing: { phase: 'review' } }, end, { now: plus(0) });
  assert.equal(partOf(phase, 'A').noBlock.n, 1);
  assert.throws(() => applyTo(runningState(), { ...end, noBlock: 1 }), /"noBlock" is true/);
});

test('the wait a session\'s silence raises ends with that part\'s next result, and no other wait does (D-109)', () => {
  const t0 = Date.parse(LATER);
  const at = (min) => new Date(t0 + min * 60000);
  const end = { event: 'update', part: 'A', wake: true, noBlock: true, trace: { origin: 'session' } };
  const sent = { event: 'update', part: 'A', sent: 1, rows: 1, trace: { origin: 'session' } };
  const wait = (more = {}) => ({ event: 'update', part: 'A', rows: 1, set: { status: 'waiting', waiting: { kind: 'blocked', part: 'A', question: 'q', push: '$now', ...more } }, trace: { origin: 'session' } });
  const run = (from = runningState()) => {
    const file = fileOf(from);
    return { on: (ev, min) => applyFile(file, ev, { now: at(min) }), all: () => JSON.parse(fs.readFileSync(file, 'utf8')) };
  };
  const silent = (more) => { const r = run(); r.on(end, 0); r.on(sent, 0); assert.equal(r.on(end, 6).noBlock.escalate, true); r.on(wait(more), 6); return r; };
  const toB = [{ event: 'next', part: 'B', startSha: { root: SHA('b') }, trace: { origin: 'session' } },
    { event: 'session', part: 'B', session: { id: 'local_b', name: 'baton-demo-b' }, sent: 1, actual: { model: 'claude-opus-5-6', effort: 'high' }, startEffort: 'high', coordinator: COORD, trace: { origin: 'session', start: 'start_session' } }];
  // The escalation, its part's done, the next part and its session: nobody answered, and the run goes on.
  let r = silent({ noResult: true });
  let o = r.on({ ...END_A, wake: true }, 10);
  assert.deepEqual([o.status, o.waitEnded.part, o.waitEnded.status], ['running', 'A', 'running']);
  assert.match(o.waitEnded.why, /goes on as its own case says, the next part included/);
  o = r.on(toB, 11);
  assert.deepEqual([o.status, o.current, r.all().waiting, o.waitEnded], ['running', 'B', null, undefined]);
  // The same in one list, and with the mark forgotten: the part's own count writes it.
  r = silent();
  assert.equal(r.all().waiting.noResult, true);
  o = r.on([{ ...END_A, wake: true }, ...toB], 10);
  assert.deepEqual([o.status, r.all().waiting, o.waitEnded.part], ['running', null, 'A']);
  // A result of another status: answered here, the run goes on; the person's, its own wait takes the place.
  const result = (more = {}) => ({ event: 'update', part: 'A', wake: true, parts: { A: { resultAt: at(9).toISOString() } }, trace: { origin: 'session' }, ...more });
  r = silent({ noResult: true });
  assert.equal(r.on(result({ sent: 1, rows: 1 }), 10).status, 'running');
  r = silent({ noResult: true });
  o = r.on(result({ set: { status: 'waiting', waiting: { kind: 'question', part: 'A', question: 'which?', push: '$now' } } }), 10);
  assert.deepEqual([o.status, r.all().waiting.kind, r.all().waiting.noResult, o.waitEnded], ['waiting', 'question', undefined, undefined]);
  assert.equal(r.on(result(), 12).status, 'waiting');
  // The watchdog's: marked from `stalled`, which the result clears too.
  r = run();
  r.on({ event: 'update', part: 'A', sent: 1, rows: 1, parts: { A: { stalled: { at: '$now', nudged: 1 } } } }, 0);
  r.on(wait({ question: 'Part A\'s session stopped again without a result after one «continue»' }), 20);
  assert.equal(r.all().waiting.noResult, true);
  o = r.on([{ ...END_A, wake: true }, ...toB], 30);
  assert.deepEqual([o.status, r.all().waiting, partOf(r.all(), 'A').stalled], ['running', null, null]);
  // Any other `blocked` of a part with `stalled` is the person's, and no result ends it.
  r = run();
  r.on({ event: 'update', part: 'A', sent: 1, rows: 1, parts: { A: { stalled: { at: '$now', nudged: 1 } } } }, 0);
  r.on(wait({ question: 'the app refused my answer to A: try again?' }), 20);
  assert.equal(r.all().waiting.noResult, undefined);
  assert.equal(r.on({ ...END_A, wake: true }, 30).status, 'waiting');
  // A phase's result written with no `resultAt`: the event that moves the phase on ends the wait.
  const inPhase = (closing) => run({ ...doneA(), current: 'A', status: 'waiting', closing, waiting: { kind: 'blocked', part: 'A', noResult: true, push: LATER } });
  r = inPhase({ phase: 'review' });
  assert.equal(r.on({ event: 'update', wake: true }, 9).status, 'waiting');
  o = r.on({ event: 'update', wake: true, set: { status: 'running', 'closing.phase': null } }, 10);
  assert.deepEqual([o.status, r.all().waiting, o.waitEnded.part], ['running', null, 'A']);
  r = inPhase({ phase: 'review' });
  assert.deepEqual([r.on({ event: 'update', wake: true, sent: 1, set: { 'closing.phase': 'deliver' } }, 10).status, r.all().waiting], ['closing', null]);
  const steps = (names) => names.map((step, i) => ({ step, status: i ? 'pending' : 'working', at: LATER, why: null, fix: [] }));
  r = inPhase({ phase: 'steps', steps: steps(['clientTests', 'qaMatrix']), sessions: [] });
  o = r.on([{ event: 'update', wake: true, closeStep: { step: 'clientTests', status: 'done' } }, { event: 'update', sent: 1, closeStep: { step: 'qaMatrix', status: 'working' } }], 10);
  assert.deepEqual([o.status, r.all().waiting, o.waitEnded.part], ['closing', null, 'A']);
  // In a phase of the delivery the run goes back to `closing`; in a reopened run, to `reopened`.
  r = run({ ...doneA(), current: 'A', status: 'waiting', closing: { phase: 'review' }, waiting: { kind: 'blocked', part: 'A', noResult: true, push: LATER } });
  assert.equal(r.on(result(), 10).status, 'closing');
  const reopened = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'templates', 'state-reopened.example.json'), 'utf8'));
  const fix = reopened.current;
  r = run({ ...reopened, status: 'waiting', waiting: { kind: 'blocked', part: fix, noResult: true, push: LATER } });
  assert.equal(r.on({ event: 'update', part: fix, parts: { [fix]: { resultAt: LATER } } }, 10).status, 'reopened');
  // Any other wait stays, whatever its part's result.
  for (const w of [{ kind: 'question', part: 'A' }, { kind: 'pause', part: 'A' }, { kind: 'publish', part: 'A' }, { kind: 'quota', part: 'A' }, { kind: 'blocked', part: 'A' }, { kind: 'blocked', part: 'A', findings: 'start' }]) {
    r = run({ ...runningState(), status: 'waiting', waiting: { ...w, push: LATER } });
    o = r.on({ ...END_A, wake: true }, 10);
    assert.deepEqual([o.status, r.all().waiting.kind, o.waitEnded], ['waiting', w.kind, undefined], JSON.stringify(w));
  }
  // Another part's result does not end it.
  r = run({ ...runningState(), status: 'waiting', waiting: { kind: 'blocked', part: 'B', noResult: true, push: LATER } });
  assert.equal(r.on({ ...END_A, wake: true }, 10).status, 'waiting');
  assert.throws(() => r.on({ event: 'update', set: { waiting: { kind: 'question', part: 'A', noResult: true, push: '$now' } } }, 11), (e) => /waiting\.noResult/.test(e.errors.join('\n')));
  // While it stands, nothing more is sent, not even for the line; a word of theirs that does not answer changes nothing.
  r = silent({ noResult: true });
  assert.deepEqual([r.on(end, 7).noBlock].map((x) => [x.silent, x.escalate]), [[true, false]]);
  assert.match(r.on(end, 8).noBlock.next, /send nothing and push nothing/);
  for (const min of [9, 10, 11, 50]) assert.equal(r.on({ event: 'update', part: 'A', wake: true, monitor: true }, min).monitorWait.silent, true);
  const theirs = (min, more = {}) => ({ event: 'update', person: 'x', trace: { origin: 'person', turn: at(min).toISOString() }, ...more });
  assert.equal(r.on(theirs(51), 51).status, 'waiting');
  assert.equal(r.on(end, 52).noBlock.silent, true);
  // «I'll look at it» ends it, with nothing sent, and the count starts again.
  r.on(theirs(53, { set: { status: 'running', waiting: null } }), 53);
  assert.deepEqual([partOf(r.all(), 'A').noBlock, partOf(r.all(), 'A').monitorWait], [undefined, undefined]);
  o = r.on(end, 60);
  assert.deepEqual([o.noBlock.n, o.noBlock.silent, o.noBlock.escalate], [1, false, false]);
});

test('a silence wait kept by a pause ends with the result too, and one never replaces another wait (D-109)', () => {
  const at = (min) => new Date(Date.parse(LATER) + min * 60000);
  const iso = (min) => at(min).toISOString();
  const run = (from) => {
    const file = fileOf(from);
    return { on: (ev, min) => applyFile(file, ev, { now: at(min) }), all: () => JSON.parse(fs.readFileSync(file, 'utf8')) };
  };
  const W = { kind: 'blocked', part: 'A', noResult: true, question: 'q', push: LATER, since: LATER };
  const waiting = (more = {}) => { const s = { ...runningState(), status: 'waiting', waiting: { ...W } }; Object.assign(partOf(s, 'A'), more); return s; };
  const paused = (more = {}) => ({ status: 'paused', paused: { at: '$now', from: 'waiting', waiting: W, parts: ['A'], next: null, held: [], reason: 'person', ...more }, waiting: null });
  const end = { event: 'update', part: 'A', wake: true, noBlock: true, trace: { origin: 'session' } };
  // F-1: «para», A's done, «continúa»: nothing of A's is asked again.
  let r = run(waiting());
  r.on({ event: 'update', person: 'para', part: 'A', sent: 1, set: paused(), parts: { A: { status: 'paused' } }, trace: { origin: 'person', turn: iso(1) } }, 1);
  assert.equal(r.all().paused.waiting.noResult, true);
  let o = r.on({ ...END_A, wake: true, set: { 'paused.parts': [], 'paused.next': 'B' } }, 3);
  assert.deepEqual([o.status, r.all().paused.waiting, r.all().paused.from, o.waitEnded.part], ['paused', null, 'running', 'A']);
  assert.match(o.waitEnded.why, /does not ask it again/);
  assert.equal('answered' in r.all().paused, false);
  // Answered in the pause (`held`, D-111): the question goes, and the person's words stay for «continúa».
  r = run(waiting());
  r.on({ event: 'update', person: 'para', part: 'A', set: paused(), parts: { A: { status: 'paused' } }, trace: { origin: 'person', turn: iso(1) } }, 1);
  r.on({ event: 'update', person: 'usa el puerto 5433', set: { 'paused.waiting.held': 'usa el puerto 5433' }, trace: { origin: 'person', turn: iso(2) } }, 2);
  o = r.on({ event: 'update', part: 'A', wake: true, set: { 'paused.held': [{ part: 'A', status: 'question' }] }, parts: { A: { resultAt: iso(2) } } }, 3);
  assert.deepEqual([r.all().paused.waiting, r.all().paused.answered], [null, { part: 'A', words: 'usa el puerto 5433' }]);
  assert.match(o.waitEnded.why, /«usa el puerto 5433».*"paused\.answered"/);
  r = run(waiting());
  r.on({ event: 'update', person: 'para', part: 'A', sent: 1, set: paused(), parts: { A: { status: 'paused' } }, trace: { origin: 'person', turn: iso(1) } }, 1);
  o = r.on({ ...END_A, wake: true, set: { 'paused.parts': [], 'paused.next': 'B' } }, 3);
  // Restored by hand on the part that is over, it is refused.
  assert.throws(() => r.on({ event: 'update', person: 'sigue', set: { status: 'waiting', waiting: W, paused: null }, trace: { origin: 'person', turn: iso(5) } }, 5), /part A's result is decided, so its session is not silent/);
  // In the event that writes the pause, with the result `paused` of the limit.
  r = run(waiting());
  o = r.on({ event: 'update', part: 'A', wake: true, set: paused({ reason: 'usage-limit', resumeAt: iso(120) }), parts: { A: { status: 'paused', resultAt: iso(1) } } }, 2);
  assert.deepEqual([r.all().paused.waiting, r.all().paused.from], [null, 'running']);
  // Another wait kept by a pause stays.
  r = run(waiting());
  r.on({ event: 'update', person: 'para', part: 'A', set: paused({ waiting: { kind: 'question', part: 'A', question: 'which?' } }), parts: { A: { status: 'paused' } }, trace: { origin: 'person', turn: iso(1) } }, 1);
  o = r.on({ event: 'update', part: 'A', wake: true, parts: { A: { resultAt: iso(2) } } }, 3);
  assert.deepEqual([r.all().paused.waiting.kind, r.all().paused.from, o.waitEnded], ['question', 'waiting', undefined]);
  // F-2: a pause inside the part waits on the person, and its session goes silent past both limits.
  const asked = () => run({ ...runningState(), status: 'waiting', waiting: { kind: 'pause', part: 'A', inside: 'p1', question: 'theirs', push: LATER } });
  r = asked();
  assert.equal(r.on(end, 1).noBlock.silent, false);
  r.on({ event: 'update', part: 'A', sent: 1, rows: 1, trace: { origin: 'session' } }, 1);
  o = r.on(end, 7);
  assert.deepEqual([o.noBlock.silent, o.noBlock.escalate], [true, false]);
  assert.match(o.noBlock.next, /something else \("waiting" of kind "pause"\).*never replaced/);
  assert.equal(r.on({ ...END_A, wake: true }, 9).status, 'waiting');
  r = asked();
  const line = { event: 'update', part: 'A', wake: true, monitor: true, trace: { origin: 'session' } };
  for (const min of [0, 1, 2]) r.on(line, min);
  r.on({ event: 'update', part: 'A', sent: 1, rows: 1, trace: { origin: 'session' } }, 2);
  r.on(line, 3);
  o = r.on(line, 40).monitorWait;
  assert.deepEqual([o.silent, o.escalate], [true, false]);
  assert.match(o.next, /never replaced/);
  // Once it is answered, the silence is escalated.
  r.on({ event: 'update', person: 'x', set: { status: 'running', waiting: null }, trace: { origin: 'person', turn: iso(41) } }, 41);
  assert.equal(r.on(line, 42).monitorWait.escalate, true);
  // F-3: written again with another question, the wait asks something else; with the same one, it is the same.
  const again = (question) => ({ event: 'update', person: 'x', part: 'A', set: { waiting: { kind: 'blocked', part: 'A', question, push: '$now' } }, trace: { origin: 'person', turn: iso(1) } });
  r = run(waiting({ noBlock: { n: 4, asked: 3, askedAt: LATER } }));
  r.on(again('the login is lost'), 1);
  assert.equal(r.all().waiting.noResult, undefined);
  assert.equal(r.on({ ...END_A, wake: true }, 2).status, 'waiting');
  r = run(waiting());
  r.on(again('q'), 1);
  assert.equal(r.all().waiting.noResult, true);
  // A `stalled` of this event stays; an old one goes.
  const goOn = (more = {}) => ({ event: 'update', person: 'sigue', part: 'A', sent: 1, set: { status: 'running', waiting: null }, trace: { origin: 'person', turn: iso(1) }, ...more });
  const stalled = { stalled: { at: NOW, nudged: 1 } };
  r = run(waiting(stalled));
  r.on(goOn({ parts: { A: { stalled: { at: '$now', nudged: 1 } } } }), 1);
  assert.equal(Date.parse(partOf(r.all(), 'A').stalled.at), at(1).getTime());
  r = run(waiting(stalled));
  r.on(goOn(), 1);
  assert.equal(partOf(r.all(), 'A').stalled, null);
  // `findings: "none"` goes beside the mark, written or forgotten; the register's own does not.
  for (const mark of [{ noResult: true }, {}]) {
    r = run({ ...runningState(), parts: waiting(stalled).parts });
    r.on({ event: 'update', part: 'A', set: { status: 'waiting', waiting: { kind: 'blocked', part: 'A', findings: 'none', question: 'La sesión de A se paró otra vez sin resultado', push: '$now', ...mark } } }, 1);
    assert.equal(r.all().waiting.noResult, true);
    assert.deepEqual([r.on({ ...END_A, wake: true }, 2).status, r.all().waiting], ['running', null]);
  }
  assert.throws(() => run(waiting()).on({ event: 'update', set: { 'waiting.findings': 'start' } }, 1), (e) => /waiting\.noResult/.test(e.errors.join('\n')));
});

test('the message to a silent session goes out however many went before, and waits only behind another question (D-109, D-114)', () => {
  const at = (min) => new Date(Date.parse(LATER) + min * 60000);
  const open = (more = {}) => {
    const file = fileOf({ ...runningState(), ...more });
    return (ev, min) => applyFile(file, { event: 'update', part: 'A', trace: { origin: 'session' }, ...ev }, { now: at(min) });
  };
  let on = open({ messagesSinceUser: 12, wakesSinceUser: 30 });
  on({ wake: true, monitor: true }, 0);
  on({ wake: true, monitor: true }, 1);
  let o = on({ wake: true, monitor: true }, 2);
  assert.match(o.monitorWait.next, /SendMessage.*go on, in the foreground/);
  on = open({ messagesSinceUser: 12 });
  o = on({ wake: true, noBlock: true }, 0).noBlock;
  assert.match(o.next, /SendMessage.*end your turn with the baton-result block/);
  // The app refused a message, which the run holds for the person's word: that question is never replaced.
  on({ set: { status: 'waiting', waiting: { kind: 'quota', part: 'A', held: 'm', question: 'The app takes no more messages', push: '$now' } }, sent: 1 }, 0);
  o = on({ wake: true, noBlock: true }, 9).noBlock;
  assert.equal(o.silent, true);
  assert.match(o.next, /something else \("waiting" of kind "quota"\)/);
});

test('noBlock of a session opened ahead is asked, and never escalated: nothing waits on it (D-109)', () => {
  const at = (min) => new Date(Date.parse(LATER) + min * 60000);
  const from = { ...runningState(), openAhead: 1 };
  Object.assign(partOf(from, 'B'), { session: { id: 'local_b', name: 'baton-demo-b', openedBy: 'local_c', openedAt: NOW, archived: false, archiveTries: 0 } });
  const file = fileOf(from);
  const on = (ev, min) => applyFile(file, ev, { now: at(min) });
  const b = () => partOf(JSON.parse(fs.readFileSync(file, 'utf8')), 'B');
  const end = { event: 'update', part: 'B', wake: true, noBlock: true, trace: { origin: 'session' } };
  const sent = { event: 'update', part: 'B', sent: 1, rows: 1, trace: { origin: 'session' } };
  let o = on(end, 0);
  assert.deepEqual([o.current, o.noBlock.part, o.noBlock.n], ['A', 'B', 1]);
  assert.match(o.noBlock.next, /"baton · part B: .*waiting-start/);
  assert.equal(on(sent, 0).noBlock, undefined);
  assert.equal(b().noBlock.asked, 1);
  o = on(end, 6);
  assert.deepEqual([o.noBlock.silent, o.noBlock.escalate], [true, false]);
  assert.match(o.noBlock.next, /send nothing and escalate nothing/);
  // Quiet, it is said at its own turn end only; the current part's is said as ever.
  assert.equal(on({ event: 'update' }, 7).noBlock, undefined);
  assert.equal(on({ ...end, part: 'A' }, 7).noBlock.part, 'A');
  // Its start message is not one that asks: the count starts again.
  on([{ ...END_A, wake: true }, { event: 'next', part: 'B', startSha: { root: SHA('b') }, sent: 1, coordinator: COORD, trace: { origin: 'session', start: 'message' } }], 8);
  assert.equal(b().noBlock, undefined);
  assert.equal(on(end, 60).noBlock.escalate, false);
  // Only one opened ahead, and only for this.
  assert.throws(() => applyTo(runningState(), end), /part B is "pending"/);
  assert.throws(() => applyTo(from, { event: 'update', part: 'B', wake: true, monitor: true }), /part B is "pending"/);
});

test('monitorWait: a turn end with the session\'s own Monitor is silent up to three in a row or 30 minutes, then one message (8b, D-109)', () => {
  const end = { event: 'update', part: 'A', wake: true, monitor: true, trace: { origin: 'session' } };
  const at = (min) => `2026-12-03T12:${String(min).padStart(2, '0')}:00Z`;
  const open = () => {
    const file = fileOf(runningState());
    return { raw: (ev, min) => applyFile(file, ev, { now: new Date(at(min)) }), on: (ev, min) => applyFile(file, ev, { now: new Date(at(min)) }).monitorWait, state: () => partOf(JSON.parse(fs.readFileSync(file, 'utf8')), 'A') };
  };
  // Three in a row: the third is no longer silent.
  const three = open();
  assert.deepEqual([0, 5, 6].map((min) => three.on(end, min)).map((x) => [x.n, x.silent]), [[1, true], [2, true], [3, false]]);
  assert.match(three.on({ event: 'update' }, 6).next, /SendMessage to the part's session: "baton · part A: go on, in the foreground.*"sent": 1/);
  // The message starts the count again, and no other silence follows it until a result.
  let w = three.on({ event: 'update', part: 'A', sent: 1, rows: 1 }, 7);
  assert.deepEqual([w.n, w.since, w.askedAt], [0, null, at(7)]);
  // The line still says that it is at work: silent by time alone, 30 minutes from its first one after the message.
  assert.match(w.next, /nothing to do until the next turn end/);
  assert.deepEqual([8, 9, 10, 11, 37].map((min) => three.on(end, min)).map((x) => [x.n, x.silent]), [[1, true], [2, true], [3, true], [4, true], [5, true]]);
  w = three.on(end, 38);
  assert.deepEqual([w.silent, w.escalate], [false, true]);
  assert.match(w.next, /send no other\. Escalate.*"noResult": true/);
  // A turn end with neither is asked in between, and is not offered the line again; the two never answer at once.
  const mixed = open();
  for (const min of [0, 1, 2]) mixed.on(end, min);
  mixed.on({ event: 'update', part: 'A', sent: 1, rows: 1 }, 2);
  mixed.on(end, 3);
  const none = mixed.raw({ event: 'update', part: 'A', wake: true, noBlock: true }, 4);
  assert.match(none.noBlock.next, /baton-result block.*waited for inside the turn/);
  assert.equal(none.monitorWait, undefined);
  mixed.on({ event: 'update', part: 'A', sent: 1, rows: 1 }, 4);
  assert.deepEqual([mixed.state().monitorWait.n, mixed.state().monitorWait.since], [1, at(3)]);
  // A result decided ends it.
  assert.equal(three.on({ event: 'update', part: 'A', parts: { A: { resultAt: at(8) } } }, 9), undefined);
  assert.equal(three.state().monitorWait, undefined);
  assert.equal(three.on(end, 10).n, 1);
  // Thirty minutes from the first, whichever comes first.
  const slow = open();
  assert.equal(slow.on(end, 0).silent, true);
  assert.equal(slow.on(end, 29).silent, true);
  const late = open();
  late.on(end, 0);
  assert.deepEqual([late.on(end, 30)].map((x) => [x.n, x.silent]), [[2, false]]);
  // A message sent before the limit (an answer, «continue») starts it again, with its silence.
  const early = open();
  early.on(end, 0);
  assert.equal(early.on({ event: 'update', sent: 1 }, 1), undefined);
  assert.deepEqual([early.on(end, 40)].map((x) => [x.n, x.silent]), [[1, true]]);
  // A done and a replacement end it too.
  const file = fileOf(applyEvent(runningState(), end, { now: at(0) }));
  assert.equal(applyFile(file, END_A, { now: new Date(at(1)) }).monitorWait, undefined);
  assert.equal(partOf(applyEvent(applyEvent(runningState(), end, { now: at(0) }), { event: 'session', part: 'A', session: { id: 'local_a2', name: 'n' } }, { now: at(1) }), 'A').monitorWait, undefined);
  // Only a turn end of a part at work counts, and the count is the script's.
  assert.throws(() => applyTo(runningState(), { event: 'update', part: 'A', monitor: true }), /"monitor": true goes with "wake": true and "part"/);
  assert.throws(() => applyTo(doneA(), end), /part A is "done".*"Turn ends that need no reads" in \/baton:event/);
  assert.throws(() => applyTo(runningState(), { event: 'update', parts: { A: { monitorWait: { n: 0 } } } }), /monitorWait/);
});

test('outside a phase, a "session" event does not give a done part another session, from 0.7.0 (D-109)', () => {
  const s = doneA();
  const other = { event: 'session', part: 'A', session: { id: 'local_b', name: 'baton-demo-b' } };
  assert.throws(() => applyTo(s, other), /part A is done and keeps its session \(local_a\).*only while "closing\.phase" is set.*For the start of the next part, write its "next"/);
  // Its own session again, one never written, and a run of 0.6 go on.
  assert.equal(applyTo(s, { ...other, session: { id: 'local_a', name: 'baton-demo-a', transcript: 't' } }).status, 'running');
  const lost = structuredClone(s);
  partOf(lost, 'A').session = { name: 'baton-demo-a', id: null };
  assert.equal(applyTo(lost, other).status, 'running');
  assert.equal(applyTo(by061(s), other).status, 'running');
  // The phase in the same event is the close's work.
  const last = closingStates().review;
  last.closing.phase = null;
  assert.equal(applyTo(last, { event: 'session', part: 'B', session: { id: 'local_x', name: 'baton-demo-final' }, set: { status: 'closing', 'closing.phase': 'review' } }, LATER2).status, 'closing');
});

test('a silence asked in a paused run does not end the pause, whose part\'s result starts nothing (the join, D-111)', () => {
  const at = (min) => new Date(Date.parse(LATER) + min * 60000);
  const iso = (min) => at(min).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const run = (more = {}) => {
    const file = fileOf({ ...runningState(), ...more });
    const r = { on: (ev, min) => applyFile(file, ev, { now: at(min) }), all: () => JSON.parse(fs.readFileSync(file, 'utf8')) };
    return r;
  };
  const paused = (reason = 'person', more = {}) => ({ event: 'update', part: 'A', set: { status: 'paused', waiting: null, paused: { at: '$now', from: 'running', waiting: null, parts: ['A'], next: null, held: [], reason, ...more } }, parts: { A: { status: 'paused' } }, trace: { origin: 'session' } });
  const end = { event: 'update', part: 'A', wake: true, noBlock: true, trace: { origin: 'session' } };
  const line = { event: 'update', part: 'A', wake: true, monitor: true, trace: { origin: 'session' } };
  const sent = { event: 'update', part: 'A', sent: 1, rows: 1, trace: { origin: 'session' } };
  // The `set` that `next` prints, as the coordinator copies it.
  const ordered = (next) => { const from = next.indexOf('{', next.indexOf('"set": ')); let n = 0; for (let i = from; ; i += 1) { if (next[i] === '{') n += 1; if (next[i] === '}') n -= 1; if (n === 0) return JSON.parse(next.slice(from, i + 1)); } };
  const wait = { kind: 'blocked', part: 'A', noResult: true, question: 'q', push: '$now' };
  const doneInPause = { ...END_A, wake: true, set: { 'paused.parts': [], 'paused.next': 'B' } };
  for (const [what, setUp] of [
    ['noBlock', (r) => { r.on(paused(), 1); r.on(end, 2); r.on(sent, 2); return r.on(end, 8).noBlock; }],
    ['monitorWait', (r) => { r.on(paused(), 1); for (const m of [2, 3, 4]) r.on(line, m); r.on(sent, 4); r.on(line, 5); return r.on(line, 40).monitorWait; }],
  ]) {
    const r = run();
    const o = setUp(r);
    assert.equal(o.escalate, true, what);
    assert.match(o.next, /the run stays paused/);
    const set = ordered(o.next);
    assert.deepEqual(Object.keys(set), ['paused.waiting'], what);
    r.on({ event: 'update', part: 'A', rows: 1, set, trace: { origin: 'session' } }, 41);
    assert.deepEqual([r.all().status, r.all().waiting, r.all().paused.waiting.noResult], ['paused', null, true], what);
    assert.match(r.on(end, 42).noBlock.next, /already waits on the person for this session's silence/, what);
    const d = r.on(doneInPause, 43);
    assert.deepEqual([d.status, r.all().paused.waiting, partOf(r.all(), 'B').status, d.waitEnded.part], ['paused', null, 'pending', 'A'], what);
    assert.match(d.waitEnded.why, /nothing starts until then/);
    assert.doesNotMatch(d.waitEnded.why, /the next part included/);
  }
  // A message the app refused waits in the pause too, and a turn end past the limit is quiet.
  let r = run();
  r.on(paused(), 1);
  r.on(end, 2);
  r.on({ event: 'update', part: 'A', sent: 1, trace: { origin: 'session' } }, 2);
  r.on({ event: 'update', part: 'A', rows: 1, set: { 'paused.waiting': { kind: 'quota', part: 'A', held: 'm', question: 'q', push: '$now' } }, trace: { origin: 'session' } }, 2);
  assert.match(r.on(end, 9).noBlock.next, /"paused\.waiting" of kind "quota".*never replaced/);
  assert.equal(r.on(doneInPause, 10).status, 'paused');
  // With the limit's wake scheduled, which only a paused run may hold.
  r = run({ authority: { allow: [], alwaysAsk: [], neverDelegate: [], delegated: [{ row: 'usage-limit-wake', scope: 'all', at: LATER, words: 'x' }] } });
  r.on(paused('usage-limit', { resumeAt: iso(60) }), 1);
  r.on({ event: 'update', set: { scheduledWake: { id: 'c1', resumeAt: iso(60), wakeAt: iso(65), scheduledAt: '$now', status: 'scheduled', endedAt: null, why: null } }, trace: { origin: 'session' } }, 2);
  r.on({ event: 'update', part: 'A', set: { 'paused.waiting': wait }, trace: { origin: 'session' } }, 3);
  assert.deepEqual([r.all().status, r.all().scheduledWake.status], ['paused', 'scheduled']);
  // Another question the pause keeps is never replaced.
  r = run();
  r.on(paused('person', { waiting: { kind: 'question', part: 'A', question: 'which?' } }), 1);
  r.on(end, 2); r.on(sent, 2);
  assert.match(r.on(end, 8).noBlock.next, /"paused\.waiting" of kind "question".*never replaced/);
  // Any question written over the pause is refused with what to write; «continúa» clears the pause and may ask it.
  r = run();
  r.on(paused(), 1);
  for (const w of [wait, { kind: 'quota', part: 'A', held: 'x', push: '$now' }]) assert.throws(() => r.on({ event: 'update', part: 'A', set: { status: 'waiting', waiting: w }, trace: { origin: 'session' } }, 2), /a question does not end the pause: write it in "set": \{ "paused\.waiting"/);
  // With no `status` too, whole or by a path: nobody would see it, and it would outlive «continúa». The wait a pause of 0.6 left in place takes its own writes.
  for (const set of [{ waiting: wait }, { waiting: { kind: 'question', part: 'A', question: 'which?', push: '$now' } }, { 'waiting.question': 'which?' }]) assert.throws(() => r.on({ event: 'update', part: 'A', set, trace: { origin: 'session' } }, 2), /a question does not end the pause: write it in "set": \{ "paused\.waiting"/);
  const left = { ...r.all(), waiting: { kind: 'question', part: 'A', question: 'which?' } };
  assert.equal(applyEvent(left, { event: 'update', set: { 'waiting.push': '$now' } }, { now: iso(2) }).waiting.push, iso(2));
  // The silence of a part whose result is decided is refused where it was written.
  assert.throws(() => r.on({ ...doneInPause, set: { ...doneInPause.set, 'paused.waiting': wait } }, 2), /^Error: paused\.waiting\.noResult: .*write "paused\.waiting": null/);
  // «I'll look at it» in the pause: the question goes, the counts too, and the run stays paused. Forgotten, the mark is written.
  r.on(end, 2); r.on(sent, 2); r.on(end, 8);
  r.on({ event: 'update', part: 'A', set: { 'paused.waiting': { ...wait, noResult: undefined } }, trace: { origin: 'session' } }, 8);
  assert.equal(r.all().paused.waiting.noResult, true);
  r.on({ event: 'update', person: 'lo miro yo', set: { 'paused.waiting': null }, trace: { origin: 'person', turn: iso(9) } }, 9);
  assert.deepEqual([r.all().status, r.all().paused.waiting, partOf(r.all(), 'A').noBlock], ['paused', null, undefined]);
  // Asked again, and restored by «continúa».
  r.on({ event: 'update', part: 'A', set: { 'paused.waiting': wait }, trace: { origin: 'session' } }, 10);
  r.on({ event: 'update', person: 'continúa', set: { status: 'waiting', waiting: { ...wait }, paused: null }, parts: { A: { status: 'working' } }, trace: { origin: 'person', turn: iso(11) } }, 11);
  assert.deepEqual([r.all().status, r.all().waiting.noResult], ['waiting', true]);
  // A result put in `paused.held` ends the silence, with no `resultAt` either; one of another part does not.
  for (const [part, left] of [['B', true], ['A', null]]) {
    r = run();
    r.on(paused(), 1);
    r.on({ event: 'update', part: 'A', set: { 'paused.waiting': wait }, trace: { origin: 'session' } }, 2);
    r.on({ event: 'update', part: 'A', wake: true, push: { 'paused.held': { part, status: 'question' } }, trace: { origin: 'session' } }, 3);
    assert.equal(r.all().paused.waiting?.noResult ?? null, left, part);
  }
});

test('the words answered to a silence in a pause outlive any write over its question, and a question kept with no push is told (the join, D-111)', () => {
  const wait = { kind: 'blocked', part: 'A', noResult: true, question: 'q', push: NOW, since: NOW };
  const s = (more = {}) => { const t = { ...runningState(), status: 'paused', waiting: null, paused: { at: NOW, from: 'running', waiting: { ...wait, held: 'usa el puerto 5433', ...more }, parts: ['A'], next: null, held: [], reason: 'person' } }; partOf(t, 'A').status = 'paused'; return t; };
  const result = (set) => applyEvent(s(), { event: 'update', part: 'A', wake: true, set, parts: { A: { resultAt: LATER } } }, { now: LATER });
  const words = { part: 'A', words: 'usa el puerto 5433' };
  // The question that result raises takes the place of the silence's, and is not dropped with it.
  const ask = { kind: 'question', part: 'A', question: 'which?', push: LATER };
  for (const [set, kept] of [[{ 'paused.waiting': ask }, ask], [{ 'paused.waiting': null }, null], [{ 'paused.held': [{ part: 'A', status: 'question' }] }, null]]) {
    const { paused } = result(set);
    assert.deepEqual([paused.waiting, paused.answered], [kept, words], JSON.stringify(set));
  }
  // Their last word, when it comes with the result.
  assert.equal(result({ 'paused.waiting.held': 'mejor el 5434' }).paused.answered.words, 'mejor el 5434');
  // Not decided by this event: nothing is answered yet.
  assert.equal(applyEvent(s(), { event: 'update', set: { 'paused.waiting': ask } }, { now: LATER }).paused.answered, undefined);
  const told = applyTo(s({ push: undefined }), { event: 'update', part: 'A', rows: 1 }).pushDue;
  assert.match(told, /^"paused\.waiting" \(kind "blocked"\).*"set": \{ "paused\.waiting\.push": "\$now" \}/);
  assert.equal(told.includes('"waiting.push"'), false);
  assert.equal(applyTo(s({ push: undefined }), { event: 'update', set: { 'paused.waiting.push': '$now' } }).pushDue, undefined);
  assert.throws(() => applyTo(s(), { event: 'update', push: { 'paused.waiting.push': '$now' } }), /is a string/);
});

test('a start refused in the turn that takes a run out of its pause says to end the pause with it (the join, D-111)', () => {
  const s = { ...runningState(), status: 'paused', paused: { at: NOW, from: 'running', waiting: null, parts: ['A'], next: null, held: [], reason: 'person' } };
  Object.assign(partOf(s, 'A'), { status: 'paused', session: null, startedAt: null });
  const refused = { event: 'update', part: 'A', trace: { origin: 'session', start: 'refused' } };
  assert.match(applyTo(s, refused).startChain.steps[0], /^The run is still "paused": the "set" of the step that is taken also carries "paused": null/);
  assert.throws(() => applyTo(s, { event: 'update', set: { waiting: { kind: 'start', part: 'A', taskId: null, push: '$now' } } }), /write "status": "waiting" and "paused": null in the same "set"/);
});

test('the question of a silence that 0.6 wrote ends with the part\'s result, before the upgrade or after it, and no other wait does (the join, D-111)', () => {
  const at = (min) => new Date(Date.parse(LATER) + min * 60000);
  const old = (question, part = {}, wait = {}) => {
    const s = by061(runningState());
    Object.assign(partOf(s, 'A'), { stalled: { at: NOW, nudged: 1 }, ...part });
    const file = fileOf({ ...s, status: 'waiting', waiting: { kind: 'blocked', part: 'A', question, push: LATER, since: LATER, ...wait } });
    return { on: (ev, min) => applyFile(file, ev, { now: at(min) }), all: () => JSON.parse(fs.readFileSync(file, 'utf8')) };
  };
  const ASKED = "Part A's session stopped again without a result after one «continue»";
  for (const first of [[], [{ event: 'upgrade', by: 'version' }]]) {
    const r = old(ASKED);
    first.forEach((ev) => r.on(ev, 1));
    const o = r.on([{ ...END_A, wake: true }, { event: 'next', part: 'B', startSha: { root: SHA('b') } }], 2);
    assert.deepEqual([o.status, r.all().waiting, o.waitEnded.part], ['running', null, 'A']);
  }
  for (const r of [old('The login is lost'), old(ASKED, { stalled: null }), old(ASKED, { resultAt: LATER }), old(ASKED, {}, { findings: 'start' }), old(ASKED, { status: 'pending' })]) {
    r.on({ event: 'upgrade', by: 'version' }, 1);
    assert.equal(r.all().waiting.noResult, undefined);
    if (partOf(r.all(), 'A').status === 'pending') continue;
    assert.equal(r.on({ ...END_A, wake: true }, 2).status, 'waiting');
  }
});

test('an upgrade may bring the `next-part` row of words an earlier version kept as `plan-pause` alone (D-109)', () => {
  const row = { row: 'next-part', scope: 'every phase', at: '$now', words: 'sin parar, no me preguntes cada fase' };
  applyTo({ ...runningState(), pluginVersion: '0.6.1' }, { event: 'upgrade', by: 'version', applied: [], pending: [], push: { 'authority.delegated': row } });
  assert.deepEqual(readBack().authority.delegated.at(-1).words, row.words);
  assert.ok(rowDelegated(readBack(), 'next-part'));
});

/** The same run as if 0.7 had proposed it and baton had been updated since. */
const from07 = (s) => ({ ...s, pluginVersion: loadedPluginVersion(), upgrades: [{ at: NOW, from: '0.7.0', to: loadedPluginVersion(), by: 'version', applied: [], pending: [] }] });

test('proposedSince goes by the version that proposed the run, not by the one it was updated to (D-116)', () => {
  assert.equal(proposedSince({ pluginVersion: '0.8.0', upgrades: [] }, '0.8.0'), true);
  assert.equal(proposedSince({ pluginVersion: '0.8.1' }, '0.8.0'), true);
  assert.equal(proposedSince({ pluginVersion: '0.9.0', upgrades: [{ from: '0.8.0' }, { from: '0.8.1' }] }, '0.8.0'), true);
  for (const old of [{ pluginVersion: '0.8.0', upgrades: [{ from: '0.7.0' }] }, { pluginVersion: '0.8.0', upgrades: [{ from: null }] }, { pluginVersion: '0.7.0', upgrades: [] }, { pluginVersion: null }, {}]) assert.equal(proposedSince(old, '0.8.0'), false, JSON.stringify(old));
});

test('the inbox: the last entry written is kept, and a done that did not attend it is refused (7, D-116)', () => {
  const s = applyEvent(runningState(), { event: 'update', part: 'A', inboxSent: 1, rows: 1 }, { now: NOW });
  assert.equal(partOf(s, 'A').inboxSent, 1);
  // It is no message of the app: it counts nowhere, and ends no wait.
  assert.equal(s.messagesSinceUser, runningState().messagesSinceUser);
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
  const two = applyEvent(s, { event: 'update', part: 'A', inboxSent: 2 }, { now: NOW });
  assert.throws(() => applyEvent(two, { event: 'update', part: 'A', inboxSent: 2 }, { now: NOW }), /goes to entry 2 already, so the new one is 3/);
  for (const bad of [0, -1, '2', 1.5, null]) assert.throws(() => applyEvent(s, { event: 'update', part: 'A', inboxSent: bad }, { now: NOW }), /"inboxSent" is the number/, String(bad));
  assert.throws(() => applyEvent(s, { event: 'update', part: 'A', inbox: 'all' }, { now: NOW }), /"inbox:" line/);
  assert.throws(() => applyEvent(s, { event: 'update', inboxSent: 2 }, { now: NOW }), StateError);
  for (const k of ['inboxSent', 'inbox']) assert.throws(() => applyEvent(s, { event: 'update', parts: { A: { [k]: 1 } } }, { now: NOW }), /may not set/);
  // Less than the last, or a result with no line: not done, and it says what to send.
  for (const inbox of [undefined, 0, 1]) assert.throws(() => applyEvent(two, { ...END_A, inbox }, { now: NOW }), /not done: inbox-A\.md goes to entry 2 .*"The inbox first" in .*SKILL\.md.*"inboxMessaged": 2 and "sent": 1/, String(inbox));
  // Equal: done. What an earlier result of the part attended counts, and a number past the last does not reach the next entry.
  const done = applyEvent(two, { ...END_A, inbox: 2 }, { now: NOW });
  assert.deepEqual([partOf(done, 'A').status, partOf(done, 'A').inbox], ['done', 2]);
  const said = applyEvent(two, { event: 'update', part: 'A', inbox: 5 }, { now: NOW });
  assert.equal(partOf(said, 'A').inbox, 2);
  assert.equal(partOf(applyEvent(said, END_A, { now: NOW }), 'A').status, 'done');
  assert.throws(() => applyEvent(applyEvent(said, { event: 'update', part: 'A', inboxSent: 3 }, { now: NOW }), END_A, { now: NOW }), /goes to entry 3 and its result has attended to 2/);
  // Another session for the part has read nothing.
  const other = applyEvent(said, { event: 'session', part: 'A', session: { id: 'local_a2', name: 'baton-demo-a' }, coordinator: COORD }, { now: NOW });
  assert.throws(() => applyEvent(other, END_A, { now: NOW }), /has attended none/);
  // A part with no inbox says nothing of it.
  assert.equal(partOf(applyEvent(runningState(), END_A, { now: NOW }), 'A').inbox, undefined);
});

test('an entry of the inbox goes as a message once, however many turns end without attending it (D-116)', () => {
  const ev = (fields) => ({ event: 'update', part: 'A', ...fields });
  const put = (state, fields) => applyEvent(state, ev(fields), { now: NOW });
  const toSend = (state) => summary(state).inboxUnread?.[0].toSend;
  let s = put(runningState(), { inboxSent: 2 });
  const count = s.messagesSinceUser;
  assert.deepEqual(toSend(s), { from: 1, to: 2 });
  s = put(s, { inbox: 0, inboxMessaged: 2, sent: 1 });
  assert.deepEqual(validateState(s, { now: new Date(NOW) }), []);
  // Nine turns that say nothing of it: nothing is left to send, and a second time is refused whole.
  for (let i = 0; i < 9; i++) {
    s = applyEvent(s, { event: 'update', wake: true }, { now: NOW });
    assert.equal(toSend(s), null);
    assert.throws(() => put(s, { inboxMessaged: 2, sent: 1 }), /up to 2 are attended or went as a message already.*send nothing/);
  }
  assert.equal(s.messagesSinceUser, count + 1);
  assert.match(summary(s).inboxUnread[0].next, /nothing is sent again, and what is missing is its "inbox:" line/);
  // The done alone is held, and says that nothing goes again.
  assert.throws(() => applyEvent(s, END_A, { now: NOW }), /not done.*went to it as a message already.*ask it once for its "inbox:" line/);
  assert.equal(partOf(applyEvent(s, { ...END_A, inbox: 2 }, { now: NOW }), 'A').status, 'done');
  // A new entry goes, and only it; one attended is never sent.
  s = put(s, { inboxSent: 3 });
  assert.deepEqual(toSend(s), { from: 3, to: 3 });
  assert.throws(() => put(s, { inbox: 3, inboxMessaged: 3, sent: 1 }), /up to 3 are attended/);
  // A message the app refused takes its mark back.
  const refused = put(put(s, { inboxMessaged: 3, sent: 1 }), { inboxMessaged: 2, sent: -1 });
  assert.deepEqual(toSend(refused), { from: 3, to: 3 });
  assert.equal(put(refused, { inboxMessaged: 3, sent: 1 }).parts[0].inboxMessaged, 3);
  // Its shape, its message, and another session of the part.
  for (const bad of [4, -1, '3', null]) assert.throws(() => put(s, { inboxMessaged: bad, sent: 1 }), /"inboxMessaged" is the last entry/, String(bad));
  assert.throws(() => put(s, { inboxMessaged: 3 }), /goes with the message/);
  assert.throws(() => applyEvent(s, { event: 'update', parts: { A: { inboxMessaged: 1 } } }, { now: NOW }), /may not set/);
  const other = applyEvent(s, { event: 'session', part: 'A', session: { id: 'local_a2', name: 'baton-demo-a' }, coordinator: COORD }, { now: NOW });
  assert.equal(partOf(other, 'A').inboxMessaged, undefined);
});

test('a replacement, its id cleared first and given later, starts with nothing said of the session before it, and a close session does not (D-116)', () => {
  const clear = (state, set) => applyEvent(state, { event: 'update', ...(set ? { set } : {}), parts: { A: { session: { name: 'baton-demo-a', id: null } } } }, { now: NOW });
  const give = (state, id) => applyEvent(state, { event: 'session', part: 'A', sent: 1, session: { id, name: 'baton-demo-a' }, coordinator: COORD }, { now: NOW });
  const base = applyEvent(give(clear(runningState()), 'local_a1'), { event: 'update', part: 'A', inboxSent: 2 }, { now: NOW });
  // The old session attended both entries, or got them as a message: neither is the new one's.
  for (const fields of [{ inbox: 2 }, { inboxMessaged: 2, sent: 1 }]) {
    const old = applyEvent(base, { event: 'update', part: 'A', ...fields }, { now: NOW });
    const noted = structuredClone(old);
    Object.assign(partOf(noted, 'A'), { monitorWait: { n: 2, since: NOW, askedAt: null }, noBlock: { n: 1, asked: 0, askedAt: null } });
    partOf(noted, 'A').implementer.raised = { effort: 'high', at: NOW };
    const cleared = clear(noted);
    for (const k of ['inbox', 'inboxMessaged', 'monitorWait', 'noBlock']) assert.equal(partOf(cleared, 'A')[k], undefined, k);
    assert.equal(partOf(cleared, 'A').implementer.raised, undefined);
    const fresh = give(cleared, 'local_a2');
    assert.deepEqual([partOf(fresh, 'A').inboxSent, summary(fresh).inboxUnread[0].toSend], [2, { from: 1, to: 2 }]);
    assert.throws(() => applyEvent(fresh, { ...END_A, inbox: 0 }, { now: NOW }), /has attended none.*as a normal message/);
    assert.equal(partOf(applyEvent(fresh, { ...END_A, inbox: 2 }, { now: NOW }), 'A').status, 'done');
    // The id written again, or another field of the session, loses nothing.
    const same = applyEvent(old, { event: 'update', parts: { A: { 'session.archived': false } } }, { now: NOW });
    assert.deepEqual([partOf(same, 'A').inbox, partOf(same, 'A').inboxMessaged], [partOf(old, 'A').inbox, partOf(old, 'A').inboxMessaged]);
  }
  // A session for the close's work takes the id of a part already done, and is sent nothing of the part's.
  const done = applyEvent(base, { ...END_A, inbox: 2 }, { now: NOW });
  const phase = clear(done, { status: 'closing', 'closing.phase': 'review' });
  assert.equal(partOf(phase, 'A').inbox, 2);
  const final = give(phase, 'local_final');
  assert.deepEqual([partOf(final, 'A').session.id, partOf(final, 'A').inbox, summary(final).inboxUnread], ['local_final', 2, undefined]);
  assert.equal(partOf(give(final, 'local_final2'), 'A').inbox, 2);
  // An entry of the phase that went to a session replaced before it attended it goes to the next one, by either write.
  const wrote = applyEvent(applyEvent(final, { event: 'update', part: 'A', inboxSent: 3 }, { now: NOW }), { event: 'update', part: 'A', inboxMessaged: 3, sent: 1 }, { now: NOW });
  partOf(wrote, 'A').implementer.raised = { effort: 'high', at: NOW };
  assert.equal(summary(wrote).inboxUnread[0].toSend, null);
  for (const next of [give(wrote, 'local_final2'), give(clear(wrote), 'local_final2')]) {
    assert.deepEqual([partOf(next, 'A').inbox, summary(next).inboxUnread[0].toSend], [2, { from: 3, to: 3 }]);
    assert.deepEqual(partOf(next, 'A').implementer.raised, { effort: 'high', at: NOW });
  }
});

test('a subagent has no inbox: what the session before it left unread goes in its prompt, and its done waits for no line (D-114, D-116)', () => {
  const put = (state, fields) => applyEvent(state, { event: 'update', part: 'A', ...fields }, { now: NOW });
  const unread = (state) => summary(state).inboxUnread?.[0];
  // A session attended one of its two entries, and is gone.
  const gone = put(put(runningState(), { inboxSent: 2, inbox: 1 }), { parts: { A: { session: { name: 'baton-demo-a', id: null } } } });
  const called = put(gone, { subagent: {} });
  assert.deepEqual([unread(called).inPrompt, unread(called).toSend], [{ from: 1, to: 2 }, undefined]);
  assert.match(unread(called).next, /they go whole in the prompt of its call, and count as read once STATE has that call's id/);
  assert.throws(() => applyEvent(called, END_A, { now: NOW }), /not done: inbox-A\.md goes to entry 2.*A subagent has no inbox: they went in its prompt, and its "id" marks them read/);
  const work = put(called, { subagent: { id: 'a1' } });
  assert.deepEqual([partOf(work, 'A').inbox, unread(work)], [2, undefined]);
  assert.deepEqual(validateState(work, { now: new Date(NOW) }), []);
  assert.equal(partOf(applyEvent(work, END_A, { now: NOW }), 'A').status, 'done');
  // What there is for it goes to its id: an entry nobody would read is refused.
  assert.throws(() => put(work, { inboxSent: 3 }), /reads a message between two calls and has no inbox: SendMessage to its id \(a1\), with "sent": 1/);
  // The first write of a replacement, by either form, is refused while the subagent has the part, and goes with it out.
  const name = 'baton-demo-a';
  for (const ev of [{ event: 'session', part: 'A', session: { name, id: null } }, { event: 'update', parts: { A: { session: { name, id: null } } } }, { event: 'update', parts: { A: { 'session.id': 'local_n' } } }]) {
    assert.throws(() => applyEvent(work, { ...ev, person: 'otra vez', coordinator: COORD }, { now: NOW }), /part A is at work in a subagent of this chat.*TaskStop.*"subagent": null/, JSON.stringify(ev));
  }
  const free = applyEvent(work, { event: 'update', part: 'A', person: 'otra vez', subagent: null, parts: { A: { session: { name, id: null } } } }, { now: NOW });
  assert.equal(partOf(applyEvent(free, { event: 'session', part: 'A', sent: 1, session: { name, id: 'local_n' }, coordinator: COORD }, { now: NOW }), 'A').session.id, 'local_n');
  // The mark of an archive is no replacement.
  assert.equal(put(work, { parts: { A: { 'session.archived': true } } }).parts[0].session.archived, true);
  // Another in its place, a subagent or a session, was told nothing.
  assert.deepEqual(unread(put(work, { subagent: { gone: 'No agent a1' } })).inPrompt, { from: 1, to: 2 });
  assert.deepEqual(unread(put(work, { subagent: null })).toSend, { from: 1, to: 2 });
});

test('a subagent lost in a phase leaves unsaid what its prompt took, and only that: what the part attended before its done is not sent again (D-114, D-116)', () => {
  const put = (state, fields) => applyEvent(state, { event: 'update', part: 'A', ...fields }, { now: NOW });
  const unread = (state) => summary(state).inboxUnread?.[0];
  // The part attended one entry; the second came in its final review, whose session is gone before reading it.
  const done = applyEvent(put(runningState(), { inboxSent: 1 }), { ...END_A, inbox: 1 }, { now: NOW });
  const phase = put(put(done, { set: { status: 'closing', 'closing.phase': 'review' }, inboxSent: 2 }), { parts: { A: { session: { name: 'baton-demo-final', id: null } } } });
  const called = put(phase, { subagent: {} });
  assert.deepEqual(unread(called).inPrompt, { from: 2, to: 2 });
  const work = put(put(called, { subagent: { id: 'f1' } }), { subagent: { id: 'f1' } });
  assert.deepEqual([partOf(work, 'A').inbox, partOf(work, 'A').subagent.read, unread(work)], [2, 1, undefined]);
  assert.deepEqual(validateState(work, { now: new Date(NOW) }), []);
  // Lost, twice: the one that takes the work gets the second entry each time, and never the first.
  const again = put(work, { subagent: { gone: 'No agent f1' } });
  assert.deepEqual(unread(again).inPrompt, { from: 2, to: 2 });
  assert.deepEqual(unread(put(put(again, { subagent: { id: 'f2' } }), { subagent: { gone: 'No agent f2' } })).inPrompt, { from: 2, to: 2 });
  // Given up: a session of the phase gets it as a message.
  assert.deepEqual(unread(put(work, { subagent: null })).toSend, { from: 2, to: 2 });
  // Its work decided, nothing is left to say; and one that took nothing in its prompt gives nothing back.
  const next = put(work, { set: { 'closing.phase': 'deliver' }, subagent: {} });
  assert.deepEqual([partOf(next, 'A').inbox, unread(next)], [2, undefined]);
  const gone = put(put(next, { subagent: { id: 'd1' } }), { subagent: { gone: 'No agent d1' } });
  assert.deepEqual([partOf(gone, 'A').inbox, unread(gone)], [2, undefined]);
});

test('a message with entries of the inbox that the app refuses is held with its mark taken back, and any word sends it (3, D-114, D-116)', () => {
  const put = (state, fields) => applyEvent(state, { event: 'update', part: 'A', ...fields }, { now: NOW });
  const sent = put(put(runningState(), { inboxSent: 2 }), { inbox: 0, inboxMessaged: 2, sent: 1 });
  const held = put(sent, { sent: -1, inboxMessaged: 0, set: { status: 'waiting', waiting: { kind: 'quota', part: 'A', held: 'baton · part A: inbox 1–2, not attended: …', push: NOW } } });
  assert.deepEqual(validateState(held, { now: new Date(NOW) }), []);
  assert.deepEqual([partOf(held, 'A').inboxMessaged, summary(held).inboxUnread[0].toSend], [0, { from: 1, to: 2 }]);
  const again = put(held, { person: 'sigue', sent: 1, inboxMessaged: 2, set: { status: 'running', waiting: null } });
  assert.deepEqual([again.status, again.messagesSinceUser, summary(again).inboxUnread[0].toSend], ['running', 1, null]);
});

test('the output says which entries of an inbox nobody has read, while the part is at work or in a phase (7, D-116)', () => {
  const s = applyEvent(runningState(), { event: 'update', part: 'A', inboxSent: 3, inbox: 1 }, { now: NOW });
  const [unread] = summary(s).inboxUnread;
  assert.deepEqual([unread.part, unread.read, unread.sent], ['A', 1, 3]);
  assert.match(unread.next, /entries 2 to 3 of inbox-A\.md are not read.*list_events is no proof/);
  assert.equal(summary(applyEvent(s, { event: 'update', part: 'A', inbox: 3 }, { now: NOW })).inboxUnread, undefined);
  const done = applyEvent(applyEvent(s, { ...END_A, inbox: 3 }, { now: NOW }), { event: 'update', part: 'A', inboxSent: 4 }, { now: NOW });
  assert.equal(summary(done).inboxUnread, undefined);
  const phase = applyEvent(done, { event: 'update', set: { status: 'closing', 'closing.phase': 'review' } }, { now: NOW });
  assert.equal(summary(phase).inboxUnread[0].sent, 4);
});

test('the rounds of an audit by batches go up to auditRoundLimit, again after a replan and one by one when granted (8, D-116)', () => {
  assert.equal(proposedState().auditRoundLimit, 3);
  const s = runningState();
  const done = (auditRounds, fields = {}, state = s) => partOf(applyEvent(Object.keys(fields).length ? applyEvent(state, { event: 'update', parts: { A: fields } }, { now: NOW }) : state, { ...END_A, auditRounds }, { now: NOW }), 'A');
  assert.equal(done(2).auditRounds, 2);
  assert.equal(done(3).auditRounds, 3);
  assert.throws(() => done(4), /4 rounds of its audit by batches, past auditRoundLimit \(3\): audit rounds exhausted, not done.*"extraAuditRounds": <how many in all>.*"blocked on exhausted audit rounds" in .*stops\.md/);
  // The plan's own limit.
  const one = applyEvent(s, { event: 'update', set: { auditRoundLimit: 1 } }, { now: NOW });
  assert.equal(done(1, {}, one).auditRounds, 1);
  assert.throws(() => done(2, {}, one), /past auditRoundLimit \(1\)/);
  // A replan gives it again, and a round granted adds one.
  assert.equal(done(6, { replanned: true }).auditRounds, 6);
  assert.throws(() => done(7, { replanned: true }), /\(3 × 2, replanned = 6\)/);
  assert.equal(done(4, { extraAuditRounds: 1 }).auditRounds, 4);
  assert.throws(() => done(5, { extraAuditRounds: 1 }), /\(3 \+ 1 granted = 4\)/);
  // The Critic's rounds granted are not the audit's.
  assert.throws(() => done(4, { extraCriticRounds: 1 }), /audit rounds exhausted/);
  // An audit that says no rounds, a count that is none, and the fields' guards.
  assert.throws(() => applyEvent(s, { ...END_A, batches: { exit: 0, applies: true } }, { now: NOW }), /needs "auditRounds"/);
  assert.throws(() => done('3'), /"auditRounds" is the rounds/);
  assert.throws(() => applyEvent(s, { event: 'update', parts: { A: { auditRounds: 1 } } }, { now: NOW }), /may not set/);
  const invalid = (change) => { const x = structuredClone(applyEvent(s, { ...END_A, auditRounds: 3 }, { now: NOW })); change(x, x.parts[0]); return validateState(x, { now: new Date(NOW) }); };
  assert.deepEqual(invalid(() => {}), []);
  assert.deepEqual(invalid((x) => { delete x.auditRoundLimit; }), []);
  assert.match(invalid((x) => { x.auditRoundLimit = 0; }).join(), /^auditRoundLimit: /);
  assert.match(invalid((x, p) => { p.auditRounds = 4; }).join(), /^parts\.A\.auditRounds: .*audit rounds exhausted/);
  assert.match(invalid((x, p) => { p.extraAuditRounds = 'one'; }).join(), /^parts\.A\.extraAuditRounds: must be a count/);
});

test('the output says an audit\'s limit in force: its done, a replan and a round granted (8, D-116)', () => {
  const file = path.join(tmpDir(), 'state.json');
  const limit = (state, ev) => {
    fs.writeFileSync(file, JSON.stringify(state));
    return applyFile(file, ev, { now: new Date(NOW) }).auditLimit;
  };
  const s = runningState();
  assert.deepEqual(limit(s, { ...END_A, auditRounds: 2 }), [{ part: 'A', rounds: 2, limit: 3, how: '2 of 3' }]);
  assert.deepEqual(limit(s, { event: 'update', parts: { A: { extraAuditRounds: 1 } } }), [{ part: 'A', rounds: null, limit: 4, how: '4: 3 + 1 granted' }]);
  assert.deepEqual(limit(s, { event: 'update', part: 'A', auditRounds: 3, parts: { A: { replanned: true } } }), [{ part: 'A', rounds: 3, limit: 6, how: '3 of 6: 3 × 2, replanned' }]);
  assert.equal(limit(s, END_A), undefined);
});

test('a run proposed with 0.7 and updated in the middle of a part goes on by its old rules: an inbox and five rounds do not hold its done (D-116)', () => {
  const old = from07(runningState());
  delete old.auditRoundLimit;
  for (const s of [old, { ...old, auditRoundLimit: 3 }]) {
    const sent = applyEvent(s, { event: 'update', part: 'A', inboxSent: 1 }, { now: NOW });
    const done = applyEvent(sent, { ...END_A, auditRounds: 5, batches: { exit: 0, applies: true } }, { now: NOW });
    assert.deepEqual([partOf(done, 'A').status, partOf(done, 'A').auditRounds, partOf(done, 'A').inboxSent], ['done', 5, 1]);
    assert.deepEqual(validateState(done, { now: new Date(NOW) }), []);
    assert.equal(partOf(applyEvent(sent, { ...END_A, batches: { exit: 0, applies: true } }, { now: NOW }), 'A').status, 'done');
  }
});

test('a row holds its skills by repo and path, in the shape batches.mjs takes (13, D-116)', () => {
  const errors = (repoSkills) => validateState(applyEvent(runningState(), { event: 'update', parts: { A: { 'reviewer.repoSkills': repoSkills } } }, { now: NOW }), { now: new Date(NOW) });
  for (const ok of [null, [], [{ repo: 'root', skills: ['a'] }, { repo: 'root', skills: ['b'], paths: ['Templates/**'] }]]) assert.deepEqual(errors(ok), []);
  for (const bad of ['a', [{ skills: ['a'] }], [{ repo: 'root', skills: 'a' }], [{ repo: 'root', skills: ['a'], paths: 'x' }]]) assert.match(errors(bad).join(), /^parts\.A\.reviewer\.repoSkills: \[\{ "repo"/, JSON.stringify(bad));
});

test('reviewerUsage takes a round of the audit by batches that ran by claude -p, and only that (14, D-115)', () => {
  const at = { rounds: 2, criticRounds: 1, auditRounds: 3 };
  assert.deepEqual(parseReviewerUsage('r1 1 USD; r2 ?; c1 ?; a2 14.10 USD (claude -p); a3 ? (claude -p)', at).slice(3), [
    { round: 'a2', usd: 14.1, tokens: null, cli: true }, { round: 'a3', usd: null, tokens: null, cli: true }]);
  // None is ever missing, but one past the part's rounds does not exist.
  assert.equal(parseReviewerUsage('r1 1 USD; r2 ?; c1 ?', at).length, 3);
  assert.throws(() => parseReviewerUsage('r1 1 USD; r2 ?; c1 ?; a4 2 USD (claude -p)', at), /no such round a4/);
  for (const own of ['a2 14.10 USD', 'a2 41200 tokens', 'a2 ?']) assert.throws(() => parseReviewerUsage(`r1 1 USD; r2 ?; c1 ?; ${own}`, at), /only when it ran by claude -p/);
  const s = applyEvent(runningState(), { event: 'done', part: 'A', inventory: INVENTORY, endSha: { root: SHA('b') }, rounds: 1, reviewerUsage: `${USAGE(1)}; a1 2 USD (claude -p)`, auditRounds: 1 }, { now: NOW });
  assert.equal(s.parts[0].reviewerUsage.at(-1).round, 'a1');
});

test("the wake for the week's reset is scheduled from the launch on, with the run at work, and one at a time (22, D-115)", () => {
  const wakes = (s) => validateState(s).filter((e) => e.startsWith('scheduledWake'));
  const week = WAKE({ early: true, scheduledAt: NOW });
  const at = (s) => applyEvent(s, { event: 'update', set: { scheduledWake: week } }, { now: NOW });
  const run = at(delegate(runningState(), 'usage-limit-wake'));
  assert.deepEqual(wakes(run), []);
  // Without the row in the yes there is none, and without `early` it is the pause's.
  assert.ok(wakes(at(runningState())).some((e) => e.includes('"usage-limit-wake" delegated')));
  assert.ok(wakes({ ...run, scheduledWake: { ...week, early: undefined } }).some((e) => e.includes('or with "early": true')));
  assert.ok(wakes({ ...run, scheduledWake: { ...week, early: 'yes' } }).some((e) => e.startsWith('scheduledWake.early')));
  // The person's words leave it, but one that pauses the run has to cancel it.
  const pause = { status: 'paused', paused: { at: '$now', from: 'running', parts: ['A'], next: null, held: [], waiting: null } };
  const asked = applyEvent(run, { event: 'update', person: '¿cómo va?' }, { now: NOW });
  assert.deepEqual([asked.scheduledWake.status, wakes(asked)], ['scheduled', []]);
  assert.ok(wakes(applyEvent(run, { event: 'update', person: 'para', set: pause }, { now: NOW })).some((e) => /the run is "paused" and its early wake.*CronDelete cron_1/.test(e)));
  const stopped = applyEvent(run, { event: 'update', person: 'para', set: { ...pause, 'scheduledWake.status': 'cancelled', 'scheduledWake.endedAt': '$now', 'scheduledWake.why': 'para' } }, { now: NOW });
  assert.deepEqual(wakes(stopped), []);
  // A nearer limit puts its own in its place, and taken up, the week's comes back.
  const near = applyEvent(run, { event: 'update', set: { ...pause, paused: { ...pause.paused, reason: 'usage-limit', resumeAt: '2999-01-01T01:00:00Z' }, scheduledWake: WAKE({ id: 'cron_2', resumeAt: '2999-01-01T01:00:00Z', wakeAt: '2999-01-01T01:05:00Z', scheduledAt: NOW }) } }, { now: NOW });
  assert.deepEqual(wakes(near), []);
  const back = applyEvent(near, { event: 'update', set: { status: 'running', paused: null, scheduledWake: { ...week, id: 'cron_3' } } }, { now: NOW });
  assert.deepEqual([back.scheduledWake.id, wakes(back)], ['cron_3', []]);
  // The delivery cancels it.
  assert.ok(wakes({ ...run, status: 'delivered' }).some((e) => /the run is "delivered".*CronDelete/.test(e)));
});

test('the state keeps the spend the table said, a part its size, and a wrong field is named (22, D-115)', () => {
  const spend = {
    at: NOW, plan: 'Ultra', basis: { runs: 5, usdPerWeight: 4.2, rest: 0.09, pace: 11.5 }, estimate: null,
    counters: { all: { percent: 40, resetsAt: '2999-01-01T03:00:00Z' }, fable: null },
    versions: [{ name: 'cheaper 1', parts: { B: { implementer: { model: 'opus', effort: 'medium' } } } }],
    accept: null, warnedAt: {},
  };
  const s = runningState();
  s.parts[0].size = 'M';
  s.spend = spend;
  assert.deepEqual(validateState(s), []);
  // What a part's change writes: the reset it warned of is ahead.
  const later = applyEvent(s, { event: 'update', set: { 'spend.accept': { word: 'limit', resetsAt: '2999-01-01T03:00:00Z' }, 'spend.warnedAt.all': '2999-01-01T03:00:00Z' } }, { now: NOW });
  assert.deepEqual(validateState(later), []);
  assert.equal(later.spend.warnedAt.all, '2999-01-01T03:00:00Z');
  const wrong = (change, re) => { const e = validateState({ ...s, spend: { ...spend, ...change } }); assert.ok(e.length === 1 && re.test(e[0]), JSON.stringify(e)); };
  for (const accept of ['credits', { word: 'yes', resetsAt: null }, { word: 'limit' }]) wrong({ accept }, /^spend\.accept: null, .*"limit" \| "credits", "resetsAt"/);
  wrong({ accept: undefined }, /^spend\.accept/);
  wrong({ versions: [{ name: 'cheaper 1', parts: { Z: {} } }] }, /"Z" is not a part/);
  wrong({ warnedAt: { all: 'today' } }, /^spend\.warnedAt/);
  // Whether the credits were on, a reading that failed, and a word up to a part, which has to be one of the run (final review, F-4, F-10).
  assert.deepEqual(validateState({ ...s, spend: { ...spend, counters: { ...spend.counters, credits: null }, warnedAt: { unread: NOW }, accept: { word: 'credits', resetsAt: '2999-01-01T03:00:00Z', until: 'B' } } }), []);
  for (const until of ['ZZ', 'b', null]) wrong({ accept: { word: 'credits', resetsAt: '2999-01-01T03:00:00Z', until } }, /^spend\.accept\.until: the part their word holds up to, one of A, B/);
  wrong({ counters: { ...spend.counters, credits: 'on' } }, /^spend\.counters\.credits/);
  wrong({ basis: { runs: 5 } }, /^spend\.basis/);
  wrong({ counters: { all: { percent: 40, resetsAt: 'Monday' } } }, /^spend\.counters/);
  assert.ok(validateState({ ...s, spend: 'none' }).some((e) => e.startsWith('spend: null, or')));
  assert.ok(validateState({ ...s, parts: s.parts.map((p) => ({ ...p, size: 'XL' })) }).some((e) => e.startsWith('parts.A.size: S, M, L')));
});
