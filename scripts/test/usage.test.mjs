import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { messageCost, subagentKind, usage } from '../usage.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'usage.mjs');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baton-usage-'));
const jsonl = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;
// One assistant message: 1M input tokens and 1M output tokens make the price easy to read.
const msg = (id, model, u = { input_tokens: 1e6, output_tokens: 1e6 }) => ({ type: 'assistant', timestamp: '2026-12-03T12:00:00Z', message: { id, model, usage: u } });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);
// usage() rounds each sum to the cent.
const cents = (a, b) => assert.ok(Math.abs(a - b) <= 0.005 + 1e-9, `${a} ≈ ${b} to the cent`);

test('each model is priced from prompts/model-data.md: Fable 5.2, 5.1 and 5 apart, Haiku 5.5 with its tier above 100K', () => {
  const M = { input_tokens: 1e6, output_tokens: 1e6 };
  close(messageCost(M, 'claude-opus-5-6'), 24);
  close(messageCost(M, 'claude-sonnet-5-6'), 12);
  close(messageCost(M, 'claude-opus-5-5'), 24);
  close(messageCost(M, 'claude-sonnet-5-5'), 12);
  close(messageCost(M, 'claude-fable-5-2'), 48);
  close(messageCost(M, 'claude-fable-5-1'), 60);
  close(messageCost(M, 'claude-fable-5'), 60);
  close(messageCost(M, 'claude-haiku-4-5'), 6);
  // Haiku 5.5: the prompt of this request passes 100K tokens, so it costs 0.50/2.50.
  close(messageCost(M, 'claude-haiku-5-5'), 3);
  close(messageCost({ input_tokens: 50_000, output_tokens: 1e6 }, 'claude-haiku-5-5'), 0.005 + 0.5);
  // A cache write is 1.25 times the input; a cache read, the model's own price.
  close(messageCost({ cache_creation_input_tokens: 1e6, cache_read_input_tokens: 1e6 }, 'claude-opus-5-5'), 5 + 0.2);
  // A one-hour write costs twice the input; the app writes them, and splits them in cache_creation.
  close(messageCost({ cache_creation_input_tokens: 1e6, cache_creation: { ephemeral_1h_input_tokens: 750_000, ephemeral_5m_input_tokens: 250_000 } }, 'claude-opus-5-5'), 0.75 * 8 + 0.25 * 5);
  assert.equal(messageCost(M, '<synthetic>'), 0);
});

test("a cache read is priced at each model's own price on the Pricing page (D-105)", () => {
  const read = (n) => ({ cache_read_input_tokens: n });
  const perMillion = { 'claude-opus-5-6': 0.2, 'claude-sonnet-5-6': 0.1, 'claude-fable-5-2': 0.2, 'claude-mythos-5-2': 0.2, 'claude-fable-5-1': 0.25, 'claude-mythos-5-1': 0.25, 'claude-fable-5': 1, 'claude-mythos-5': 1, 'claude-haiku-4-5': 0.1 };
  for (const [model, usd] of Object.entries(perMillion)) close(messageCost(read(1e6), model), usd);
  // Haiku 5.5: 0.01 up to 100K tokens of prompt, 0.05 above.
  close(messageCost(read(100_000), 'claude-haiku-5-5'), 0.001);
  close(messageCost(read(1e6), 'claude-haiku-5-5'), 0.05);
});

test('a subagent is a reviewer, a Critic, the explorer or work, from its meta', () => {
  assert.equal(subagentKind({ agentType: 'baton:reviewer', description: 'Review part 12 round 2' }), 'reviewer');
  assert.equal(subagentKind({ agentType: 'baton:reviewer', description: 'Critic part 3 round 1' }), 'critic');
  assert.equal(subagentKind({ agentType: 'general-purpose', description: 'Revisión de la parte B' }), 'reviewer');
  assert.equal(subagentKind({ agentType: 'baton:explorer', description: 'Find the callers' }), 'explorer');
  assert.equal(subagentKind({ agentType: 'Explore', description: 'Find the callers' }), 'work');
  assert.equal(subagentKind({}), 'work');
});

function lab() {
  const root = tmpDir();
  const projects = path.join(root, 'projects');
  const proj = path.join(projects, 'C--repo');
  fs.mkdirSync(proj, { recursive: true });
  const title = (t) => [{ type: 'custom-title', customTitle: t }, { type: 'agent-name', agentName: t }];
  const start = (part) => ({ type: 'queue-operation', content: `baton · part ${part} from root ${'a'.repeat(40)}: read and follow C:/repo/.baton/runs/demo-run/brief.md` });
  // Part A: its session, with a reviewer, a Critic, the explorer and a work subagent; one message repeated.
  fs.writeFileSync(path.join(proj, 'a1.jsonl'), jsonl([start('A'), ...title('baton · Demo · A'), msg('m1', 'claude-sonnet-5-5'), msg('m1', 'claude-sonnet-5-5'), msg('m2', 'claude-opus-5-5')]));
  const subs = path.join(proj, 'a1', 'subagents');
  fs.mkdirSync(subs, { recursive: true });
  const sub = (name, meta, rows) => {
    fs.writeFileSync(path.join(subs, `${name}.jsonl`), jsonl(rows));
    fs.writeFileSync(path.join(subs, `${name}.meta.json`), JSON.stringify(meta));
  };
  sub('agent-r', { agentType: 'baton:reviewer', description: 'Review part A round 1' }, [msg('r1', 'claude-opus-5-5')]);
  sub('agent-c', { agentType: 'baton:reviewer', description: 'Critic part A round 1' }, [msg('c1', 'claude-fable-5-2'), msg('m2', 'claude-opus-5-5')]);
  sub('agent-e', { agentType: 'baton:explorer', description: 'Find the callers' }, [msg('e1', 'claude-haiku-5-5', { input_tokens: 10_000, output_tokens: 1e6 })]);
  sub('agent-w', { agentType: 'general-purpose', description: 'Edit the module' }, [msg('w1', 'claude-opus-5-5')]);
  // Part B: a session the coordinator replaced and the one that took its place, same title.
  fs.writeFileSync(path.join(proj, 'b1.jsonl'), jsonl([start('B'), ...title('baton-demo-run-b'), msg('b1', 'claude-opus-5-5')]));
  fs.writeFileSync(path.join(proj, 'b2.jsonl'), jsonl([start('B'), ...title('baton · Demo · B'), msg('b2', 'claude-opus-5-5')]));
  // Another run's part A (same title, another run id), and the coordinator's chat with a subagent.
  fs.writeFileSync(path.join(proj, 'x1.jsonl'), jsonl([{ type: 'queue-operation', content: 'baton · part A from root: read and follow C:/repo/.baton/runs/other/brief.md' }, ...title('baton · Other · A'), msg('x1', 'claude-opus-5-5')]));
  fs.writeFileSync(path.join(proj, 'co.jsonl'), jsonl([...title('Lanza el plan demo'), msg('k1', 'claude-opus-5-5')]));
  fs.mkdirSync(path.join(proj, 'co', 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'co', 'subagents', 'agent-k.jsonl'), jsonl([msg('k2', 'claude-sonnet-5-5')]));
  const state = {
    run: 'demo-run', title: 'Demo', startedAt: '2020-01-01T00:00:00Z',
    coordinator: { sessionId: 'local_c' },
    parts: [
      { id: 'A', status: 'done', session: { id: 'local_a', name: 'baton-demo-run-a' } },
      { id: 'B', status: 'done', session: { id: 'local_b2', name: 'baton-demo-run-b' }, replacedSessions: ['local_b1'] },
      { id: 'C', status: 'working', session: null },
      { id: 'D', status: 'pending', session: null },
    ],
  };
  const stateFile = path.join(root, 'state.json');
  fs.writeFileSync(stateFile, JSON.stringify(state));
  return { projects, state, stateFile };
}

test('usage gives the cost by role and by part, work subagents apart, each message counted once (12, D-84)', () => {
  const { projects, state } = lab();
  const u = usage(state, { projects, coordinatorTitles: ['Lanza el plan demo'] });
  cents(u.roles.implementer.usd, 12 + 24 + 24 + 24); // m1 once, m2, b1, b2
  cents(u.roles.reviewer.usd, 24);
  cents(u.roles.critic.usd, 48); // c1; m2 is counted in its own session already
  cents(u.roles.explorer.usd, 0.001 + 0.5);
  cents(u.roles.work.usd, 24);
  cents(u.roles.coordinator.usd, 24);
  cents(u.roles.coordinatorSubagents.usd, 12);
  assert.equal(u.roles.implementer.messages, 4);
  assert.equal(u.parts.A.transcripts, 1);
  assert.equal(u.parts.B.transcripts, 2, 'the replaced session counts for its part');
  cents(u.parts.A.critic.usd, 48);
  cents(u.parts.A.implementer.usd, 36);
  assert.ok(!u.transcripts.some((t) => t.file.endsWith('x1.jsonl')), "another run's part A is not this run's");
  assert.equal(u.coordinatorFound, true);
  assert.deepEqual(u.partsWithoutTranscript, ['C'], 'a part at work with no transcript found is said; a pending one is not');
  cents(u.total, 12 + 24 * 3 + 24 + 48 + 0.501 + 24 + 24 + 12);
});

test('a part done in a subagent of the coordinating chat has its cost and that of those it started, each once, and the chat keeps the rest (1f, D-114)', () => {
  const { projects, state } = lab();
  const subs = path.join(projects, 'C--repo', 'co', 'subagents');
  const sub = (id, meta, ...m) => {
    fs.writeFileSync(path.join(subs, `agent-${id}.jsonl`), jsonl(m));
    fs.writeFileSync(path.join(subs, `agent-${id}.meta.json`), JSON.stringify(meta));
  };
  sub('w9', { agentType: 'general-purpose', description: 'Part C' }, msg('w9', 'claude-opus-5-5'));
  // Its reviewer, whose file holds a message of its own too; its Critic; and one more layer, an explorer the reviewer started.
  sub('r9', { agentType: 'baton:reviewer', description: 'Review part C round 1', parentAgentId: 'w9', spawnDepth: 2 }, msg('w9', 'claude-opus-5-5'), msg('r9', 'claude-sonnet-5-5'));
  sub('c9', { agentType: 'baton:reviewer', description: 'Critic part C round 1', parentAgentId: 'agent-w9', spawnDepth: 2 }, msg('c9', 'claude-fable-5-2'));
  sub('a9', { agentType: 'baton:explorer', description: 'Find the callers', parentAgentId: 'r9', spawnDepth: 3 }, msg('a9', 'claude-sonnet-5-5'));
  // One that a subagent of no part started is the chat's.
  sub('n9', { agentType: 'baton:reviewer', description: 'Review of the plan', parentAgentId: 'k', spawnDepth: 2 }, msg('n9', 'claude-sonnet-5-5'));
  state.parts[2].subagentIds = ['agent-w9'];
  const u = usage(state, { projects, coordinatorTitles: ['Lanza el plan demo'] });
  cents(u.parts.C.implementer.usd, 24);
  cents(u.parts.C.reviewer.usd, 12);
  cents(u.parts.C.critic.usd, 48);
  cents(u.parts.C.explorer.usd, 12);
  cents(u.roles.coordinatorSubagents.usd, 12 + 12); // agent-k, of no part, and the one it started
  cents(u.roles.implementer.usd, 12 + 24 + 24 + 24 + 24);
  assert.deepEqual(u.partsWithoutTranscript, [], 'part C has no session, and its cost was found');
  // The same transcripts with no ids kept, as 0.7 wrote them: the chat's.
  delete state.parts[2].subagentIds;
  const old = usage(state, { projects, coordinatorTitles: ['Lanza el plan demo'] });
  cents(old.roles.coordinatorSubagents.usd, 12 + 12 + 24 + 12 + 48 + 12);
  cents(old.total, u.total);
  // The final review's own work is an implementer's, whatever its words say, as in a session of the run.
  sub('f9', { agentType: 'general-purpose', description: 'Final review of the pull request' }, msg('f9', 'claude-opus-5-5'));
  state.parts[1].subagentIds = ['f9'];
  const final = usage(state, { projects, coordinatorTitles: ['Lanza el plan demo'] });
  cents(final.parts.B.implementer.usd, 24 + 24 + 24);
  assert.equal(final.parts.B.reviewer.usd, 0);
});

test("the coordinating chat's spend since the run began is apart from what it spent before (22, D-115)", () => {
  const { projects, state } = lab();
  const file = path.join(projects, 'C--repo', 'co.jsonl');
  fs.appendFileSync(file, jsonl([{ ...msg('k0', 'claude-opus-5-5'), timestamp: '2026-12-01T09:00:00Z' }]));
  const u = usage({ ...state, startedAt: '2026-12-02T00:00:00Z' }, { projects, coordinatorTitles: ['Lanza el plan demo'] });
  cents(u.roles.coordinator.usd, 48);
  cents(u.coordinatorSinceStart, 24 + 12); // k1 and its subagent's k2, not k0
});

test('the rounds run by claude -p are added from the parts\' reviewerUsage, the Agent tool\'s are not (D-91)', () => {
  const { projects, state, stateFile } = lab();
  state.parts[0].reviewerUsage = [
    { round: 'r1', usd: 2, tokens: null, cli: true },
    { round: 'r2', usd: null, tokens: 41200, cli: false },
    { round: 'r3', usd: null, tokens: null, cli: true },
    { round: 'c1', usd: 3, tokens: null, cli: true },
    { round: 'a2', usd: 14.1, tokens: null, cli: true },
  ];
  // An Agent round given in USD is already in its subagent's transcript: not added again.
  state.parts[1].reviewerUsage = [{ round: 'r1', usd: 5, tokens: null, cli: false }];
  const before = usage({ ...state, parts: state.parts.map((p) => ({ ...p, reviewerUsage: [] })) }, { projects, coordinatorTitles: ['Lanza el plan demo'] });
  const u = usage(state, { projects, coordinatorTitles: ['Lanza el plan demo'] });
  // A round of the audit by batches is the reviewers' (14, D-115).
  cents(u.roles.reviewer.usd, 24 + 2 + 14.1);
  cents(u.roles.critic.usd, 48 + 3);
  cents(u.parts.A.reviewer.usd, 24 + 2 + 14.1);
  cents(u.parts.A.critic.usd, 48 + 3);
  cents(u.parts.B.reviewer.usd, 0);
  cents(u.total, before.total + 19.1);
  assert.deepEqual(u.claudeP, { usd: 19.1, rounds: ['A r1', 'A c1', 'A a2'], unmeasured: ['A r3'], audits: { usd: 14.1, rounds: ['A a2'] } });
  // A state of 0.7 has none.
  assert.deepEqual(before.claudeP, { usd: 0, rounds: [], unmeasured: [], audits: { usd: 0, rounds: [] } });
  // Fable's share, for its own limit: the Critic's subagent, and a round by claude -p by its row (22, D-115).
  const onFable = usage({ ...state, parts: state.parts.map((p) => ({ ...p, critic: { model: 'claude-fable-5-2', effort: 'high' }, reviewer: { model: 'opus', effort: 'high' } })) }, { projects });
  assert.deepEqual([onFable.parts.A.critic.fable, onFable.parts.A.reviewer.fable, before.parts.A.critic.fable, before.roles.critic.fable], [51, 0, 48, 48]);
  // One part alone: its transcripts and no other's, the coordinator's neither.
  const alone = usage(state, { projects, coordinatorTitles: ['Lanza el plan demo'], only: 'A' });
  assert.deepEqual(alone.parts.A, u.parts.A);
  assert.deepEqual([...new Set(alone.transcripts.map((t) => path.basename(t.file)))], ['a1.jsonl']);
  // The command line reads them from the state file.
  fs.writeFileSync(stateFile, JSON.stringify(state));
  const r = spawnSync(process.execPath, [script, stateFile, '--projects', projects], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).claudeP.usd, 19.1);
});

test('the command line prints the JSON, and says the coordinator was not found without its title', () => {
  const { projects, stateFile } = lab();
  const r = spawnSync(process.execPath, [script, stateFile, '--projects', projects], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const u = JSON.parse(r.stdout);
  assert.equal(u.coordinatorFound, false);
  assert.equal(u.roles.coordinator.usd, 0);
  assert.equal(spawnSync(process.execPath, [script, stateFile, '--bogus', 'x'], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});

test("a session for the close's work counts once, and the part's first session is still found (D-104)", () => {
  const { projects, state } = lab();
  const proj = path.join(projects, 'C--repo');
  const start = { type: 'queue-operation', content: 'Read C:/repo/.baton/runs/demo-run/implementer.md, then baton · final review: root' };
  const put = (file, name, id) => fs.writeFileSync(path.join(proj, `${file}.jsonl`), jsonl([start, { type: 'custom-title', customTitle: name }, msg(id, 'claude-opus-5-5')]));
  put('f1', 'baton · Demo · final', 'f1'); // a card's, named from its title; gone since, and in no field of the state but replacedSessions
  put('s1', 'baton-demo-run-steps', 's1');
  const b = state.parts[1];
  Object.assign(b, { session: { id: 'local_s1', name: 'baton-demo-run-steps', transcript: path.join(proj, 's1.jsonl') }, replacedSessions: ['local_b1', 'local_b2', 'local_f1'] });
  const u = usage({ ...state, current: 'B' }, { projects });
  assert.equal(u.parts.B.transcripts, 4, 'its two sessions, one of them found by name alone, and the two of the close');
  cents(u.parts.B.implementer.usd, 4 * 24);
  // Part A's live session taking the close's work is one transcript, and counts once.
  Object.assign(b, { session: { id: 'local_a', name: 'baton-demo-run-a', transcript: path.join(proj, 'a1.jsonl') } });
  state.parts[0].session.transcript = path.join(proj, 'a1.jsonl');
  const v = usage({ ...state, current: 'B' }, { projects });
  assert.deepEqual([v.parts.A.transcripts, v.parts.B.transcripts], [1, 4]);
});

test("a per-plan run's session is still found once a close session took its place, by name or by title (D-104)", () => {
  const { projects, state } = lab();
  const proj = path.join(projects, 'C--repo');
  const put = (file, title, id) => fs.writeFileSync(path.join(proj, `${file}.jsonl`), jsonl([{ type: 'queue-operation', content: 'Read C:/repo/.baton/runs/demo-run/implementer.md, then do part A' }, { type: 'custom-title', customTitle: title }, msg(id, 'claude-opus-5-5')]));
  const session = { id: 'local_f', name: 'baton-demo-run-final' };
  const plan = { ...state, sessions: 'per-plan', current: 'B', parts: ['A', 'B'].map((id) => ({ id, status: 'done', session, replacedSessions: ['local_p'] })) };
  const cost = (st = plan) => usage(st, { projects });
  const before = cost();
  put('fin', 'baton · Demo · final', 'fin');
  for (const title of ['baton-demo-run', 'baton · Demo', 'baton · Demo, shortened']) {
    put('plan', title, 'plan');
    const u = cost();
    cents(u.roles.implementer.usd - before.roles.implementer.usd, 24 + 24);
    assert.equal(u.transcripts.find((t) => t.file.endsWith('plan.jsonl'))?.part, 'A', title);
    assert.equal(u.transcripts.find((t) => t.file.endsWith('fin.jsonl'))?.part, 'B', title);
  }
  // In a per-part run, a session with no part in its name or title is no part's.
  assert.ok(!cost({ ...plan, sessions: 'per-part' }).transcripts.some((t) => t.file.endsWith('plan.jsonl')));
});

test("another run's close session whose first lines name this run is not charged here (D-104)", () => {
  const { projects, state } = lab();
  const proj = path.join(projects, 'C--repo');
  const found = (title, content, st = state) => {
    fs.writeFileSync(path.join(proj, 'fin.jsonl'), jsonl([{ type: 'queue-operation', content }, { type: 'custom-title', customTitle: title }, msg('fin', 'claude-opus-5-5')]));
    return usage({ ...st, current: 'B' }, { projects }).transcripts.some((t) => t.file.endsWith('fin.jsonl'));
  };
  const own = 'Read C:\\repo\\.baton\\runs\\demo-run\\implementer.md, then baton · final review: root';
  const other = 'Read C:/repo/.baton/runs/other/implementer.md, then baton · final review: root, after C:/repo/.baton/runs/demo-run/brief.md';
  // Its start names this run's folder: by name, by title, and by a title the coordinator shortened.
  for (const t of ['baton-demo-run-final', 'baton · Demo · steps', 'baton · A short title · close']) assert.equal(found(t, own), true, t);
  assert.equal(found('baton-other-final', own), false, "another run's name");
  for (const t of ['baton-other-final', 'baton-demo-run-final', 'baton · Other · final', 'baton · Demo · final']) assert.equal(found(t, other), false, t);
  // A start that names no run folder: the title is this plan's, when the state has it.
  const loose = 'baton · final review: root (demo-run)';
  assert.deepEqual([found('baton · Demo · final', loose), found('baton · Other · final', loose)], [true, false]);
  assert.equal(found('baton · Other · final', loose, { ...state, title: undefined }), true);
});

// A projects folder of its own: each session its first message, its title and one message of 24 USD.
function sessions(rows) {
  const projects = path.join(tmpDir(), 'projects');
  fs.mkdirSync(path.join(projects, 'C--repo'), { recursive: true });
  for (const [id, title, content, after = []] of rows) {
    fs.writeFileSync(path.join(projects, 'C--repo', `${id}.jsonl`), jsonl([{ type: 'user', message: { role: 'user', content } }, { type: 'custom-title', customTitle: title }, msg(id, 'claude-opus-5-5'), ...after]));
  }
  return projects;
}
const kept = (state, projects) => usage(state, { projects }).transcripts.map((t) => `${t.part} ${path.basename(t.file, '.jsonl')}`).sort();
const runOf = (run, parts, runDir = `C:/repo/.baton/runs/${run}`) => ({ run, runDir, title: 'Demo', startedAt: '2020-01-01T00:00:00Z', parts: parts.map(([id, name, more]) => ({ id, status: 'done', session: { id: `local_${name}`, name }, ...more })) });
const prompt = (folder, part, more = '') => `You are baton's implementer for part ${part} of the plan «Demo». Read \`${folder}/implementer.md\`, then do part ${part} from root ${'a'.repeat(40)}: read and follow \`${folder}/brief.md\`. ${more}`;

test("a later run that reads an earlier one's results is not in the earlier one's cost, with the same part ids (D-104)", () => {
  const [one, two] = ['C:/repo/.baton/runs/run-one', 'C:/repo/.baton/runs/run-two'];
  const projects = sessions([
    ['one-p1', 'baton · One · P1', prompt(one, 'P1')],
    ['one-p2', 'baton · One · P2', prompt(one, 'P2')],
    ['two-p1', 'baton · Two · P1', prompt(two, 'P1', `Parts done before yours: none; the earlier run is ${one}/brief.md.`)],
    // Its start names its own folder, and it reads the earlier run's only in its work.
    ['two-p2', 'baton · Two · P2', prompt(two, 'P2'), [{ type: 'user', message: { role: 'user', content: `${one}/implementer.md` } }]],
    // A start that names no run folder counts as before, whatever the session reads later.
    ['loose', 'baton · One · P2', 'baton · part P2 of run-one', [{ type: 'user', message: { role: 'user', content: 'C:/repo/.baton/runs/run-three/brief.md' } }]],
  ]);
  const parts = (p) => [['P1', `${p}-p1`], ['P2', `${p}-p2`]];
  const first = runOf('run-one', parts('baton-run-one'));
  assert.deepEqual(kept(first, projects), ['P1 one-p1', 'P2 loose', 'P2 one-p2']);
  assert.deepEqual(kept(runOf('run-two', parts('baton-run-two')), projects), ['P1 two-p1', 'P2 two-p2']);
  cents(usage(first, { projects }).total, 3 * 24);
  // Two runs whose names, cut to 12 characters, are the same: an exact session name does not make it this run's.
  const [a, b] = ['C:/repo/.baton/runs/plan-0-7-es-a', 'C:/repo/.baton/runs/plan-0-7-es-b'];
  const same = sessions([['a', 'baton-plan-0-7-es-p1', prompt(a, 'P1')], ['b', 'baton-plan-0-7-es-p1', prompt(b, 'P1', `after ${a}`)]]);
  const st = runOf('plan-0-7-es-a', [['P1', 'baton-plan-0-7-es-p1']]);
  assert.deepEqual(kept(st, same), ['P1 a']);
  // A transcript the state names is that part's, whatever its start names.
  st.parts[0].session.transcript = path.join(same, 'C--repo', 'b.jsonl');
  assert.deepEqual(kept(st, same), ['P1 a', 'P1 b']);
});

test("each kind of session of a run is its own: under .claude/runs, a FIX, an addendum's part, opened ahead, a card, one emptied (D-104)", () => {
  for (const dir of ['C:/repo/.claude/runs/demo-run', 'C:\\repo\\.baton\\runs\\demo-run', 'C:/repo/plans/work/demo-run']) {
    const other = dir.replace('demo-run', 'other'); // the folder that holds the runs is the profile's (runDir)
    const projects = sessions([
      ['p1', 'baton · Demo · P1', prompt(dir, 'P1')],
      ['fix', 'baton · Demo · FIX-1', prompt(dir, 'FIX-1', `The plan it follows: ${other}/brief.md`)],
      ['add', 'baton · Demo · A1', prompt(dir, 'A1')],
      ['ahead', 'baton · Demo · P2', `You are baton's implementer for part P2. Read \`${dir}/implementer.md\` and \`${dir}/brief.md\`, do nothing yet: wait for the message that starts your part.`],
      ['card', 'baton · Demo · P3', `Card for part P3, approved to run on claude-opus-5-6 at effort high. ${prompt(dir, 'P3')}`],
      // Emptied, it took P5 in a second transcript, which starts at P5's message and keeps P4's title: it is P5's (D-111).
      ['p4', 'baton · Demo · P4', prompt(dir, 'P4')],
      ['p4-emptied', 'baton · Demo · P4', prompt(dir, 'P5')],
      ['x-fix', 'baton · Other · FIX-1', prompt(other, 'FIX-1', `after ${dir}/brief.md`)],
      ['x-p1', 'baton · Other · P1', prompt(other, 'P1', `after ${dir}/brief.md`)],
    ]);
    const state = runOf('demo-run', [['P1', 's1'], ['P2', 's2'], ['P3', 's3'], ['P4', 's4'], ['P5', 's4'], ['A1', 's6'], ['FIX-1', 's7']], dir.replace(/\\/g, '/'));
    assert.deepEqual(kept(state, projects), ['A1 add', 'FIX-1 fix', 'P1 p1', 'P2 ahead', 'P3 card', 'P4 p4', 'P5 p4-emptied'], dir);
    assert.deepEqual(usage(state, { projects }).partsWithoutTranscript, []);
  }
});

// Another session's message, as the app writes it in the transcript of the one that gets it.
const peer = (body, at) => ({ type: 'user', isMeta: true, timestamp: at, origin: { kind: 'peer', body }, message: { role: 'user', content: `Another Claude session sent a message:\n<cross-session-message from="local_c" from-name="Coordinator">\n${body}\n</cross-session-message>` } });
const by = (id, at) => ({ ...msg(id, 'claude-opus-5-5'), timestamp: at });
const sent = (part, folder = 'C:/repo/.baton/runs/demo-run') => `baton · part ${part} from backend ${'b'.repeat(40)} · root ${'a'.repeat(40)}: read and follow ${folder}/brief.md`;

test('a session that took several parts is charged to each from its start message, its subagents by when they started (D-111)', () => {
  const dir = 'C:/repo/.baton/runs/demo-run';
  const T = (h) => `2026-12-03T${h}:00Z`;
  const quoted = { type: 'user', timestamp: T('10:30'), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: sent('P3') }] } };
  const told = { ...by('p1b', T('10:40')), message: { ...msg('p1b', 'claude-opus-5-5').message, content: [{ type: 'text', text: sent('P3') }] } };
  const projects = sessions([['one', 'baton · Demo · P1', prompt(dir, 'P1'), [
    quoted, told,
    peer('baton · answer from the plan for part P1: the coordinator says «baton · part P3 from root»', T('10:50')), by('p1c', T('10:55')),
    peer(sent('P2'), T('11:00')), by('p2a', T('11:05')),
    { type: 'user', isCompactSummary: true, timestamp: T('11:10'), message: { role: 'user', content: sent('P1') } }, by('p2b', T('11:15')),
    peer(sent('P9'), T('11:20')), by('p2c', T('11:25')), // no part of this run
    { type: 'attachment', timestamp: T('12:00'), attachment: { type: 'queued_command', prompt: sent('P3') } }, by('p3a', T('12:05')),
    peer(sent('P2'), T('12:10')), by('p3b', T('12:15')), // a start said again opens nothing
    peer(sent('P1', 'C:/repo/.baton/runs/other'), T('13:00')), by('x', T('13:05')), // from here, another run's
  ]]]);
  const subs = path.join(projects, 'C--repo', 'one', 'subagents');
  fs.mkdirSync(subs, { recursive: true });
  for (const [id, at] of [['s1', T('10:45')], ['s2', T('11:30')], ['s3', T('12:30')], ['s4', T('13:30')]]) {
    fs.writeFileSync(path.join(subs, `agent-${id}.jsonl`), jsonl([by(id, at)]));
    fs.writeFileSync(path.join(subs, `agent-${id}.meta.json`), JSON.stringify({ agentType: 'baton:reviewer' }));
  }
  const state = runOf('demo-run', [['P1', 's'], ['P2', 's'], ['P3', 's']], dir);
  const u = usage(state, { projects });
  assert.deepEqual(Object.fromEntries(Object.entries(u.parts).map(([id, p]) => [id, [p.implementer.messages, p.reviewer.messages, p.transcripts]])), { P1: [3, 1, 1], P2: [3, 1, 1], P3: [2, 1, 1] });
  assert.deepEqual(u.partsWithoutTranscript, []);
  cents(u.total, 11 * 24); // neither x nor s4
  // One part alone, of a session another one opened: the same figures as in the whole (22, D-115).
  assert.deepEqual(usage(state, { projects, only: 'P2' }).parts.P2, u.parts.P2);
  // A per-plan run's one session, the same way.
  const plan = sessions([['plan', 'baton · Demo', prompt(dir, 'P1'), [peer(sent('P2'), T('13:00')), by('q2', T('13:05'))]]]);
  assert.deepEqual(kept({ ...state, sessions: 'per-plan' }, plan), ['P1 plan', 'P2 plan']);
});

test("a part's session.transcript is the Claude Code id the app's event names, found in any project's folder (D-111)", () => {
  const id = '0f0e0d0c-1111-4222-8333-444455556666';
  const projects = sessions([[id, 'A title the person wrote', 'hello']]);
  const state = runOf('demo-run', [['P1', 's1', {}], ['P2', 's2', {}]]);
  assert.deepEqual(kept(state, projects), []);
  state.parts[1].session.transcript = id;
  assert.deepEqual(kept(state, projects), [`P2 ${id}`]);
  state.parts[1].session.transcript = '0f0e0d0c-1111-4222-8333-000000000000';
  assert.deepEqual(kept(state, projects), []);
  // A file given by hand for a part is whole that part's, whatever it starts.
  const hand = sessions([['h', 'x', sent('P1')]]);
  assert.deepEqual(usage(state, { extra: [{ role: 'implementer', part: 'P2', file: path.join(hand, 'C--repo', 'h.jsonl') }] }).transcripts.map((t) => t.part), ['P2']);
});
