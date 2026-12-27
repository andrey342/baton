import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { AGENT_NAME, agentDefinition, checkRun, checkSubagent, silentMinutes, QUIET_MINUTES } from '../cli-review.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'cli-review.mjs');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baton-cli-review-'));
const ID = 'claude-fable-5-2';
const REVIEW = `Verdict: OK\nModel: ${ID}\n\n### Inventory\nN_scope = 1 · N_reviewed = 1\n`;
// The JSON `claude -p --output-format json` writes at its end, trimmed to what the check reads.
const run = (over = {}) => JSON.stringify({
  type: 'result', subtype: 'success', is_error: false, duration_ms: 61000, session_id: 'sess-1', total_cost_usd: 4.61,
  result: REVIEW, modelUsage: { [ID]: { costUSD: 4.61 } }, permission_denials: [], ...over,
});
// The run's transcript: one `api-request` line per request, its effort in params.output_config.
function projects(efforts, sessionId = 'sess-1') {
  const root = tmpDir();
  const dir = path.join(root, 'C--repo');
  fs.mkdirSync(dir, { recursive: true });
  const rows = efforts.map((e) => ({ type: 'api-request', sessionId, params: { model: ID, output_config: { effort: e } } }));
  fs.writeFileSync(path.join(dir, `${sessionId}.jsonl`), `${[{ type: 'user' }, ...rows].map((r) => JSON.stringify(r)).join('\n')}\n`);
  return root;
}

test('a claude -p round is taken only on the row\'s model and effort, with its verdict (24, 32, 38, D-91)', () => {
  const ok = checkRun(run(), { model: ID, effort: 'high', projects: projects(['high', 'high']) });
  assert.equal(ok.ok, true, ok.problems.join('; '));
  assert.equal(ok.verdict, 'OK');
  assert.equal(ok.modelLine, ID);
  assert.deepEqual(ok.models, [ID]);
  assert.equal(ok.usd, 4.61);
  assert.equal(ok.effort, 'high');
  assert.equal(ok.text, REVIEW);
  // A Critic's verdict, and a review in Spanish.
  assert.equal(checkRun(run({ result: REVIEW.replace('Verdict: OK', 'Verdict: FAIL') }), { model: ID }).verdict, 'FAIL');
  assert.equal(checkRun(run({ result: REVIEW.replace('Verdict: OK', 'Veredicto: NO') }), { model: ID }).ok, true);
  // No transcript found: the effort is not measured, and that alone is no failure.
  const lost = checkRun(run(), { model: ID, effort: 'high', projects: tmpDir() });
  assert.equal(lost.ok, true);
  assert.equal(lost.effort, null);
  // What denied tool calls the run had is said.
  assert.deepEqual(checkRun(run({ permission_denials: [{ tool_name: 'Bash', tool_input: { command: 'npx x' } }] }), { model: ID }).denials, ['Bash: npx x']);
});

test('an empty JSON, an error, no verdict or another model or effort is a failure that writes nothing (38, D-91)', () => {
  const fails = (json, why, opts = {}) => {
    const r = checkRun(json, { model: ID, ...opts });
    assert.equal(r.ok, false, `expected a failure: ${why}`);
    assert.ok(r.problems.some((p) => why.test(p)), `${why} in ${r.problems.join('; ')}`);
  };
  fails('', /the JSON is empty/);
  fails('  \n', /the JSON is empty/);
  fails('{"type":"res', /does not parse/);
  fails(run({ subtype: 'error_max_turns', is_error: true }), /ended as error_max_turns/);
  fails(run({ result: '' }), /no verdict/);
  fails(run({ result: `Some words first\n${REVIEW}` }), /no verdict/);
  fails(run({ result: REVIEW.replace(`Model: ${ID}`, 'Model: claude-fable-5-1') }), /Model: line is claude-fable-5-1, not the row's/);
  fails(run({ modelUsage: { 'claude-fable-5-1': {} } }), /modelUsage names claude-fable-5-1, not the row's/);
  fails(run({ modelUsage: { [ID]: {}, 'claude-haiku-5-5': {} } }), /other models too: claude-haiku-5-5/);
  fails(run(), /effort was medium, not the row's high/, { effort: 'high', projects: projects(['medium']) });
  fails(run(), /effort was high, medium/, { effort: 'high', projects: projects(['high', 'medium']) });
  assert.throws(() => checkRun(run(), {}), /needs --model/);
});

test('the reviewer\'s definition for --agents has its prompt and tools, and no model or effort (D-91)', () => {
  const md = '---\nname: reviewer\ndescription: >-\n  A fresh reviewer,\n  read-only.\ntools: Read, Grep, Bash\ndisallowedTools: Edit, Write\nmodel: sonnet\neffort: medium\n---\n\nYou are the reviewer.\n';
  const def = agentDefinition(md)[AGENT_NAME];
  assert.equal(def.description, 'A fresh reviewer, read-only.');
  assert.equal(def.prompt, 'You are the reviewer.');
  assert.deepEqual(def.tools, ['Read', 'Grep', 'Bash']);
  assert.deepEqual(def.disallowedTools, ['Edit', 'Write']);
  assert.ok(!('model' in def) && !('effort' in def), 'the header\'s model and effort are left out');
  assert.throws(() => agentDefinition('no frontmatter'), /no frontmatter/);
  // baton's own reviewer.
  const own = agentDefinition(fs.readFileSync(path.join(here, '..', '..', 'agents', 'reviewer.md'), 'utf8'))[AGENT_NAME];
  assert.match(own.prompt, /^You are baton's reviewer/);
  assert.ok(!('model' in own) && !('effort' in own));
});

test('the command line writes the review only when the run is taken, never over a file (D-91)', () => {
  const dir = tmpDir();
  const good = path.join(dir, 'review-A-r1.json');
  const bad = path.join(dir, 'review-A-r2.json');
  fs.writeFileSync(good, run());
  fs.writeFileSync(bad, '');
  const out = path.join(dir, 'review-A-r1.md');
  const p = projects(['high']);
  const r = spawnSync(process.execPath, [script, 'check', good, '--model', ID, '--effort', 'high', '--out', out, '--projects', p], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(out, 'utf8'), REVIEW);
  assert.equal(JSON.parse(r.stdout).written, out);
  // A file that exists is never written over.
  const again = spawnSync(process.execPath, [script, 'check', good, '--model', ID, '--out', out, '--projects', p], { encoding: 'utf8' });
  assert.equal(again.status, 2);
  assert.match(again.stderr, /never written over/);
  // A failed run exits 1 and writes nothing.
  const out2 = path.join(dir, 'review-A-r2.md');
  const f = spawnSync(process.execPath, [script, 'check', bad, '--model', ID, '--out', out2, '--projects', p], { encoding: 'utf8' });
  assert.equal(f.status, 1);
  assert.equal(fs.existsSync(out2), false);
  assert.match(JSON.parse(f.stdout).problems[0], /empty/);
  // Without --projects, the transcript is looked for under $CLAUDE_CONFIG_DIR/projects.
  const config = tmpDir();
  fs.renameSync(projects(['medium']), path.join(config, 'projects'));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const viaEnv = spawnSync(process.execPath, [script, 'check', good, '--model', ID, '--effort', 'high'], { encoding: 'utf8', env });
  assert.equal(viaEnv.status, 1);
  assert.equal(JSON.parse(viaEnv.stdout).effort, 'medium');
  // The definition for --agents.
  const def = path.join(dir, 'reviewer-agent.json');
  const a = spawnSync(process.execPath, [script, 'agent', path.join(here, '..', '..', 'agents', 'reviewer.md'), '--out', def], { encoding: 'utf8' });
  assert.equal(a.status, 0, a.stderr);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(def, 'utf8'))), [AGENT_NAME]);
  assert.equal(spawnSync(process.execPath, [script, 'check', good, '--bogus', 'x'], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
});

// The transcript of a round run by the Agent tool, trimmed to what the check reads: one line per block of an answer,
// one `api-request` per request, and the answer in the SubagentHandback call when the subagent has that tool.
const OPUS = 'claude-opus-4-8';
const answer = (id, model, content, usage = { input_tokens: 1000, output_tokens: 100 }, stop_reason = 'tool_use') => ({ type: 'assistant', message: { id, model, usage, content, stop_reason } });
const text = (t) => [{ type: 'text', text: t }];
const request = (effort = 'high', model = ID) => ({ type: 'api-request', params: { model, output_config: { effort } } });
const jsonl = (rows) => `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`;
const oneModel = [
  { type: 'user', message: { role: 'user', content: 'Review part A' } },
  request(), answer('m1', ID, text('I read the part.')), answer('m1', ID, [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } }]),
  request(), answer('m2', ID, [{ type: 'tool_use', id: 't2', name: 'SubagentHandback', input: { message: REVIEW } }]),
];

test('a round by the Agent tool is taken when every answer of its transcript is of the row\'s model (10c, D-110)', () => {
  const ok = checkSubagent(jsonl(oneModel), { model: ID, effort: 'high' });
  assert.equal(ok.ok, true, ok.problems.join('; '));
  assert.equal(ok.verdict, 'OK');
  assert.equal(ok.modelLine, ID);
  assert.deepEqual(ok.answers, { [ID]: 2 }); // an answer is a message, not each of its lines
  assert.equal(ok.effort, 'high');
  assert.equal(ok.usd, 0.024); // 2 × (1000 × 8 + 100 × 40) / 1e6
  assert.equal(ok.text, REVIEW); // the text handed back, not the last words
  // A subagent without that tool answers with its last message, here in two blocks.
  const plain = checkSubagent(jsonl([request(), answer('m1', ID, text('Reading.')), request(), answer('m2', ID, text(REVIEW.slice(0, 20))), answer('m2', ID, text(REVIEW.slice(20)), undefined, 'end_turn')]), { model: ID });
  assert.equal(plain.ok, true, plain.problems.join('; '));
  assert.equal(plain.text, REVIEW);
  // The calls refused are said.
  const denied = checkSubagent(jsonl([...oneModel.slice(0, 4), { type: 'user', toolDenialKind: 'permission-rule', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: 'denied' }] } }, ...oneModel.slice(4)]), { model: ID });
  assert.deepEqual(denied.denials, ['Bash: npm test']);
  assert.equal(denied.ok, true);
});

test('another model among the answers, another effort, an empty transcript or a limit is a round not taken (10c, D-110)', () => {
  const fails = (rows, why, opts = {}) => {
    const r = checkSubagent(jsonl(rows), { model: ID, ...opts });
    assert.equal(r.ok, false, `expected a failure: ${why}`);
    assert.ok(r.problems.some((p) => why.test(p)), `${why} in ${r.problems.join('; ')}`);
    return r;
  };
  // A filter of the model stopped a request and another model went on: the Model: line still says the row's.
  const mixed = fails([...oneModel.slice(0, 4), request('high', OPUS), answer('m9', OPUS, text('Going on.')), ...oneModel.slice(4)], /1 of the round's 3 answers are of claude-opus-4-8, not of the row's claude-fable-5-2/);
  assert.equal(mixed.modelLine, ID);
  assert.equal(mixed.problems.length, 1);
  fails([{ type: 'assistant', error: 'unknown', message: { id: 'x', model: '<synthetic>', content: text('API Error') } }], /holds no answer of any model/);
  assert.equal(checkSubagent('', { model: ID }).atWork.on, 'its first answer'); // empty: launched, and nothing yet
  assert.equal(checkSubagent('', { model: ID }).usd, null);
  fails([request('medium'), ...oneModel.slice(3)], /effort was medium, high, not the row's high/, { effort: 'high' });
  fails([request(), answer('m1', ID, text('Verdict: OK\nModel: claude-fable-5-1\n'), undefined, 'end_turn')], /Model: line is claude-fable-5-1/);
  const words = "You've hit your Fable limit · resets Dec 21, 10pm. Switch to another model to continue.";
  const synthetic = { type: 'assistant', error: 'rate_limit', isApiErrorMessage: true, message: { id: 'x', model: '<synthetic>', content: text(words) } };
  const stopped = fails([request(), synthetic], /a usage limit stopped the round: «You've hit your Fable limit/);
  assert.equal(stopped.limit, words);
  assert.deepEqual(stopped.models, []);
  // A limit the round got past is not one that stopped it.
  assert.equal(checkSubagent(jsonl([synthetic, ...oneModel]), { model: ID }).limit, null);
  assert.throws(() => checkSubagent(jsonl(oneModel), {}), /--model/);
});

test('a subagent that has not ended is at work, no failed round, and is sent a message when its transcript has been quiet for too long (10c, D-110)', () => {
  const at = (rows, silent = 0) => checkSubagent(jsonl(rows), { model: ID, effort: 'high', silent });
  const line = (id, stop, content) => { const a = answer(id, ID, content); a.message.stop_reason = stop; return a; };
  const result = { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] } };
  const gate = line('m1', 'tool_use', [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } }]);
  const working = (rows, on, minutes = QUIET_MINUTES.call) => {
    const r = at(rows, minutes - 1);
    assert.deepEqual(r.atWork, { on, silentMinutes: minutes - 1, quiet: false });
    assert.equal(r.ok, false);
    assert.equal(r.verdict, null);
    assert.match(r.problems.join('; '), /^still at work, on .* wait and check again; this is no failed round$/);
    // Quiet for that long, it asks for one message to the subagent, and judges nothing yet.
    const quiet = at(rows, minutes);
    assert.deepEqual(quiet.atWork, { on, silentMinutes: minutes, quiet: true });
    assert.equal(quiet.ok, false);
    assert.equal(quiet.problems.length, 1);
    assert.match(quiet.problems[0], /^quiet for \d+ min, on .*: send it one message by its id and wait again/);
  };
  // A transcript cut in the middle, wherever the cut falls.
  working([], 'its first answer');
  working(oneModel.slice(0, 2), 'its first answer');
  working([request(), gate], 'Bash: npm test');
  working([request(), gate, result, request()], 'Bash: npm test');
  working([request(), line('m1', null, text('I read the part.'))], 'its next answer');
  // A turn closed to wait for a command in the background, as a reviewer of MSG's did, goes on later.
  const waits = [request(), gate, result, request(), line('m2', 'end_turn', text('The tests are still running. I will wait.'))];
  working(waits, 'a turn it closed with no verdict', QUIET_MINUTES.closed);
  assert.equal(at([...waits, ...oneModel.slice(4)]).ok, true);
  // With that command still running, its id is said, after an earlier hand-back too, until the notice of its end, its stop
  // or its own hand-back.
  const [note, monitor] = [(status) => ({ type: 'user', origin: { kind: 'task-notification' }, message: { content: `<task-notification>\n<task-id>b1x</task-id>\n${status}</task-notification>` } }), 'Monitor started (task b1x, timeout 600000ms).'];
  const leaves = (words) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: words }] } });
  const closes = line('m2', 'end_turn', text('The suite still runs. I will report.')), sent0 = { type: 'user', message: { content: 'Fix the five.' } };
  const forms = ['Command running in background with ID: b1x. Output is', 'some lines\nCommand was moved to the background (ID: b1x) after running for 180s.', 'Command did not complete within its 178s timeout and was moved to the background (ID: b1x).', monitor];
  for (const words of forms) for (const before of [[], [...oneModel, sent0]]) {
    const now = [...before, request(), gate, leaves(words), closes];
    assert.deepEqual(at(now, 1).atWork?.background, ['b1x'], words);
    assert.equal(at([...now, note('<event>12 tests</event>'), line('m3', 'end_turn', text('Not yet.'))], 1).atWork?.background?.[0], 'b1x');
    for (const over of [[note('<status>completed</status>'), line('m3', 'end_turn', text('It ended.'))], [line('m3', 'tool_use', [{ type: 'tool_use', id: 't3', name: 'TaskStop', input: { task_id: 'b1x' } }]), line('m4', 'end_turn', text('Stopped.'))], oneModel.slice(4)]) assert.equal(at([...now, ...over], 1).atWork?.background, undefined);
  }
  // Ended: handed back, whatever comes after; an answer that closes the turn with its verdict; an error; an interruption.
  assert.equal(at([...oneModel, result, line('m3', null, text('Delivered.'))]).ok, true);
  assert.equal(at([request(), line('m1', 'end_turn', text(REVIEW))]).ok, true);
  // A review whose last line was written before its stop_reason: at work, and taken once it is quiet.
  const unclosed = [request(), line('m1', null, text(REVIEW))];
  assert.equal(at(unclosed).atWork.on, 'its next answer');
  assert.equal(at(unclosed, QUIET_MINUTES.call).ok, true);
  const error = { type: 'assistant', error: 'unknown', message: { id: 'x', model: '<synthetic>', content: text('API Error') } };
  for (const end of [error, { type: 'user', message: { content: text('[Request interrupted by user]') } }]) {
    const r = at([request(), gate, end]);
    assert.equal(r.atWork, null);
    assert.match(r.problems[0], /has no verdict/);
    assert.equal(at([request(), gate, end, request(), gate]).atWork.on, 'Bash: npm test'); // it went on after it
  }
  // Sent a message after it ended, it is at work again before its first call; what it hands back then is its answer.
  const sent = { type: 'user', isMeta: true, message: { role: 'user', content: 'The coordinator sent a message: your inventory does not hold.' } };
  const handed = [...oneModel, result];
  assert.equal(at(handed).ok, true);
  for (const more of [[sent], [sent, request()], [sent, request(), line('m4', null, text('I look again.'))]]) assert.equal(at([...handed, ...more]).atWork?.on, 'its next answer');
  assert.equal(at([...handed, sent, request(), gate]).atWork.on, 'Bash: npm test');
  const second = line('m5', 'tool_use', [{ type: 'tool_use', id: 't5', name: 'SubagentHandback', input: { message: REVIEW.replace('Verdict: OK', 'Verdict: NO') } }]);
  assert.equal(at([...handed, sent, request(), second]).verdict, 'NO');
  // One that closes that turn with words, or stays quiet after a notification that was no question, answered already.
  assert.equal(at([...handed, sent, line('m6', 'end_turn', text('Delivered.'))]).ok, true);
  assert.equal(at([...handed, sent], QUIET_MINUTES.call).ok, true);
  // How long it has been quiet: from its last line, or from the file's own time when that is later.
  const now = Date.parse('2026-12-22T10:30:00Z');
  const lines = jsonl([{ type: 'user', timestamp: '2026-12-22T10:00:00Z' }, { type: 'attachment', timestamp: '2026-12-22T09:00:00Z' }]);
  assert.equal(silentMinutes(lines, 0, now), 30);
  assert.equal(silentMinutes(lines, now - 5 * 6e4, now), 5);
});

test('the command line finds the subagent by its id, writes its answer only when taken and never over a file (10c, D-110)', () => {
  const dir = tmpDir();
  const subagents = (session) => { const d = path.join(dir, 'projects', 'C--repo', session, 'subagents'); fs.mkdirSync(d, { recursive: true }); return d; };
  const file = path.join(subagents('sess-1'), 'agent-a1.jsonl');
  fs.writeFileSync(file, jsonl(oneModel));
  fs.writeFileSync(path.join(subagents('sess-2'), 'agent-b2.jsonl'), jsonl([request(), answer('m1', OPUS, text(REVIEW), undefined, 'end_turn')]));
  const cli = (ref, out, env = {}) => spawnSync(process.execPath, [script, 'subagent', ref, '--model', ID, '--effort', 'high', '--out', out, ...(env.CLAUDE_CONFIG_DIR ? [] : ['--projects', path.join(dir, 'projects')])], { encoding: 'utf8', env: { ...process.env, ...env } });
  const out = path.join(dir, 'review-A-r1.md');
  const ok = cli('a1', out);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.equal(JSON.parse(ok.stdout).transcript, file);
  assert.equal(fs.readFileSync(out, 'utf8'), REVIEW);
  assert.equal(cli('a1', out).status, 2); // the round's file is there already
  const mixed = cli('agent-b2', path.join(dir, 'review-A-r2.md'));
  assert.equal(mixed.status, 1);
  assert.equal(fs.existsSync(path.join(dir, 'review-A-r2.md')), false);
  assert.equal(cli(file, path.join(dir, 'by-path.md')).status, 0);
  assert.equal(cli('a1', path.join(dir, 'config.md'), { CLAUDE_CONFIG_DIR: dir }).status, 0);
  // Still at work: an exit code of its own, and nothing written; another when its transcript has been quiet.
  const running = path.join(subagents('sess-3'), 'agent-c3.jsonl');
  fs.writeFileSync(running, jsonl(oneModel.slice(0, 4)));
  const busy = cli('c3', path.join(dir, 'busy.md'));
  assert.equal(busy.status, 3, busy.stdout + busy.stderr);
  assert.equal(JSON.parse(busy.stdout).atWork.on, 'Bash: npm test');
  const before = new Date(Date.now() - (QUIET_MINUTES.call + 1) * 6e4);
  fs.utimesSync(running, before, before);
  assert.equal(cli('c3', path.join(dir, 'busy.md')).status, 4);
  assert.equal(fs.existsSync(path.join(dir, 'busy.md')), false);
  // One that waits for a subagent of its own is at work while that one is (D-114); of another's, it says nothing.
  const nested = (id, parentAgentId) => { fs.writeFileSync(path.join(path.dirname(running), `agent-${id}.jsonl`), '{}\n'); fs.writeFileSync(path.join(path.dirname(running), `agent-${id}.meta.json`), JSON.stringify({ agentType: 'baton:reviewer', parentAgentId, spawnDepth: 2 })); };
  nested('d4', 'zz');
  assert.equal(cli('c3', path.join(dir, 'busy.md')).status, 4);
  nested('d5', 'c3');
  assert.equal(cli('c3', path.join(dir, 'busy.md')).status, 3);
  const none = cli('zz', path.join(dir, 'none.md'));
  assert.equal(none.status, 2);
  assert.match(none.stderr, /no transcript of the subagent zz under .*give the path of its \.jsonl/);
});

test('the pause worker\'s call is settled by one command: its answer, at work, or the call again (D-114)', () => {
  const dir = tmpDir(), projects = path.join(dir, 'projects'), folder = path.join(projects, 'C--repo', 'chat', 'subagents'), file = path.join(dir, 'state.json');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(path.dirname(folder) + '.jsonl'), '{}\n');
  const at = '2026-12-27T10:00:00Z';
  const ask = (call, args = []) => {
    fs.writeFileSync(file, JSON.stringify({ parts: [{ id: 'B' }], pauseWorker: { model: 'sonnet', effort: 'low', call: call && { id: null, at, part: 'B', for: 'the pause before B', ...call } } }));
    const r = spawnSync(process.execPath, [script, 'worker', file, '--session', 'chat', '--projects', projects, ...args], { encoding: 'utf8' });
    return { code: r.status, err: r.stderr, out: r.stdout ? JSON.parse(r.stdout) : null };
  };
  const say = (id, model, stop, content) => ({ type: 'assistant', message: { id, model, usage: { input_tokens: 10, output_tokens: 10 }, stop_reason: stop, content } });
  const runs = say('m1', 'claude-sonnet-5-6', 'tool_use', [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'docker ps' } }]);
  const launch = (id, rows, { agentType = 'baton:worker', minutes = 0 } = {}) => {
    const to = path.join(folder, `agent-${id}.jsonl`), when = new Date(Date.now() - minutes * 6e4);
    fs.writeFileSync(to, jsonl([{ type: 'user', message: { role: 'user', content: 'Work at the pause.' } }, ...rows].map((d) => ({ timestamp: when.toISOString(), ...d }))));
    fs.writeFileSync(path.join(folder, `agent-${id}.meta.json`), JSON.stringify({ agentType, spawnDepth: 1 }));
    fs.utimesSync(to, when, when);
  };
  const back = say('m2', 'claude-sonnet-5-6', 'tool_use', [{ type: 'tool_use', id: 't2', name: 'SubagentHandback', input: { message: 'Worker: done\nModel: claude-sonnet-5-6\ndocker ps: exit 0' } }]);
  assert.match(ask(null).err, /no call of the pause worker is awaited/);
  // Never launched, though a part's subagent was: made now, with the state as it is.
  launch('part', [runs], { agentType: 'general-purpose' });
  assert.deepEqual([ask({}).code, ask({}).out.id], [1, null]);
  assert.match(ask({}).out.next, /the call never went out, and is made now/);
  // At work, its id found; and with the answer given, printed, by a hand-back or by its last words.
  launch('w1', [runs]);
  assert.deepEqual([ask({}).code, ask({}).out.id, ask({}).out.atWork.on], [3, 'w1', 'Bash: docker ps']);
  assert.match(ask({}).out.next, /nothing goes to the part that waits; STATE "set": \{ "pauseWorker\.call\.id": "w1" \}/);
  for (const end of [back, say('m2', 'claude-sonnet-5-6', 'end_turn', [{ type: 'text', text: 'Worker: done\ndocker ps: exit 0' }])]) {
    launch('w1', [runs, end]);
    const r = ask({ id: 'w1' });
    assert.deepEqual([r.code, r.out.answer.split('\n')[0]], [0, 'Worker: done']);
    assert.match(r.out.next, /decided in this turn.*"set": \{ "pauseWorker\.call": null \}/);
  }
  // Whatever its first line: an answer already given is never asked for again.
  for (const words of ['**Worker: done**\ndocker ps: exit 0', 'Worker:done', 'The stack is up; docker ps: exit 0']) {
    for (const end of [say('m2', 'claude-sonnet-5-6', 'end_turn', [{ type: 'text', text: words }]), say('m2', 'claude-sonnet-5-6', 'tool_use', [{ type: 'tool_use', id: 't2', name: 'SubagentHandback', input: { message: words } }])]) {
      launch('w1', [runs, end]);
      assert.deepEqual([ask({ id: 'w1' }).code, ask({ id: 'w1' }).out.answer], [0, words]);
    }
  }
  // Two workers since the call, and no id written: one may be another run's, so the chat says which is this one's.
  launch('w2', [runs, back]);
  assert.deepEqual([ask({}).code, ask({}).out.id, ask({}).out.answer, ask({}).out.calls.map((c) => c.id).sort()], [1, null, null, ['w1', 'w2']]);
  assert.match(ask({}).out.next, /2 workers were launched since .*STATE "set": \{ "pauseWorker\.call\.id": "<the one whose words are this work's>" \}, and this command again/);
  fs.rmSync(path.join(folder, 'agent-w2.jsonl'));
  // A turn closed while a command of its own runs in the background: at work for as long as a call, and its words are no answer.
  const left = [runs, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'Command running in background with ID: b1x. Output is being written to: C:\\o' }] } }, say('m2', 'claude-sonnet-5-6', 'end_turn', [{ type: 'text', text: 'It is still running. I will report when it ends.' }])];
  for (const [minutes, code] of [[0, 3], [19, 3], [21, 1]]) {
    launch('w1', left, { minutes });
    assert.deepEqual([ask({ id: 'w1' }).code, ask({ id: 'w1' }).out.answer, ask({ id: 'w1' }).out.atWork.background], [code, null, ['b1x']], `${minutes} min`);
  }
  // Ended with none, silent for too long, or with no transcript: the call again, in place of that one.
  launch('w1', [runs, { type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } }]);
  const again = /STATE "set": \{ "pauseWorker\.call": \{ "id": null, "at": "\$now", "part": "B", "for": <the same>, "replaces": "w[19]" \} \}, and the call.*run nothing again that already ran/;
  assert.equal(ask({ id: 'w1' }).code, 1);
  assert.match(ask({ id: 'w1' }).out.next, again);
  assert.match(ask({ id: 'w9' }).out.next, again);
  launch('w1', [runs], { minutes: 21 });
  assert.deepEqual([ask({ id: 'w1' }).code, ask({ id: 'w1' }).out.atWork.quiet], [1, true]);
  // The chat's process started after its last line: it died with the one before, the app closed say, and that is known at
  // once. A file left by a process that is gone, or another chat's, says nothing.
  launch('w1', [runs], { minutes: 2 });
  const starts = (sessionId, minutes, pid = process.pid) => { fs.mkdirSync(path.join(dir, 'sessions'), { recursive: true }); fs.writeFileSync(path.join(dir, 'sessions', '1.json'), JSON.stringify({ pid, sessionId, startedAt: Date.now() - minutes * 6e4 })); };
  const gone = spawnSync(process.execPath, ['-e', '']).pid;
  for (const [who, minutes, pid, code] of [['chat', 5, undefined, 3], ['chat', 1, undefined, 1], ['chat', 1, gone, 3], ['other', 1, undefined, 3]]) { starts(who, minutes, pid); assert.equal(ask({ id: 'w1' }).code, code, `${who} ${minutes}`); }
  // In doubt it is alive: a start later than now, the clock put back; and a fork's process, whose folder has a copy of it,
  // written last, while the chat that launched it is still open.
  starts('chat', -5);
  assert.equal(ask({ id: 'w1' }).code, 3);
  const fork = path.join(projects, 'C--repo', 'fork', 'subagents');
  fs.mkdirSync(fork, { recursive: true });
  for (const n of ['agent-w1.jsonl', 'agent-w1.meta.json']) fs.copyFileSync(path.join(folder, n), path.join(fork, n));
  const copied = new Date(Date.now() - 1.5 * 6e4);
  fs.utimesSync(path.join(fork, 'agent-w1.jsonl'), copied, copied);
  const forked = path.join(dir, 'sessions', '2.json');
  fs.writeFileSync(forked, JSON.stringify({ pid: process.pid, sessionId: 'fork', startedAt: Date.now() - 6e4 }));
  for (const [minutes, code] of [[30, 3], [1, 1]]) { starts('chat', minutes); assert.equal(ask({ id: 'w1' }).code, code, `the first chat opened ${minutes} min ago`); }
  fs.rmSync(forked);
  fs.rmSync(path.dirname(fork), { recursive: true });
  // So is a part's subagent, or a review's: one message to it, which resumes it.
  starts('chat', 1);
  const seen = spawnSync(process.execPath, [script, 'subagent', 'w1', '--model', 'claude-sonnet-5-6', '--projects', projects], { encoding: 'utf8' });
  assert.equal(seen.status, 4);
  assert.match(JSON.parse(seen.stdout).problems[0], /its chat's process started again after its last line[^"]*send it one message/);
  // A usage limit's words are kept: that is decided first.
  launch('w1', [runs, { type: 'assistant', error: 'rate_limit', message: { id: 'x', model: '<synthetic>', content: [{ type: 'text', text: 'You hit your limit · resets 9pm' }] } }]);
  assert.deepEqual([ask({ id: 'w1' }).code, ask({ id: 'w1' }).out.limit], [1, 'You hit your limit · resets 9pm']);
  assert.match(ask({ id: 'w1' }).out.next, /a usage limit cut it: "After a cut" in subagent\.md/);
});

test('a subagent whose id the state lacks is looked for among the subagents launched since, before its call is made again (D-114)', () => {
  const dir = tmpDir();
  const at = '2026-12-27T10:00:00Z';
  const state = (subagent, more = {}) => ({ run: 'plan-x', workerRunDir: 'C:/repo/.baton/runs/plan-x', parts: [{ id: 'A', subagentIds: ['old1'], subagent: { id: null, step: 'part', at, ...subagent } }, { id: 'B', subagentIds: ['old2'] }], ...more });
  const file = path.join(dir, 'state.json');
  const launch = (session, id, time, { at: project = 'C--repo', meta = { agentType: 'general-purpose', description: 'part A', spawnDepth: 1 } } = {}) => {
    const folder = path.join(dir, 'projects', project, session, 'subagents');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(`${path.dirname(folder)}.jsonl`, '{}\n');
    fs.writeFileSync(path.join(folder, `agent-${id}.jsonl`), jsonl([{ type: 'user', timestamp: time, message: { role: 'user', content: 'Do part A: read C:/repo/.baton/runs/plan-x/brief.md' } }]));
    if (meta) fs.writeFileSync(path.join(folder, `agent-${id}.meta.json`), JSON.stringify(meta));
  };
  const calls = (s, { args = [], env = { CLAUDE_CODE_SESSION_ID: 'chat' } } = {}) => {
    fs.writeFileSync(file, JSON.stringify(s));
    const r = spawnSync(process.execPath, [script, 'calls', file, '--part', 'A', '--projects', path.join(dir, 'projects'), ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
    return { code: r.status, err: r.stderr, out: r.status === 0 ? JSON.parse(r.stdout) : null };
  };
  const ids = (r) => r.out.calls.map((c) => c.id);
  // Launched before it, held by a part already, the pause worker's, one that a subagent started, or of another chat: none is the part's.
  launch('chat', 'before', '2026-12-27T09:59:59Z');
  launch('chat', 'old1', '2026-12-27T10:01:00Z');
  launch('chat', 'old2', '2026-12-27T10:01:00Z');
  launch('chat', 'worker', '2026-12-27T10:01:00Z', { meta: { agentType: 'baton:worker', spawnDepth: 1 } });
  launch('chat', 'nested', '2026-12-27T10:01:00Z', { meta: { agentType: 'general-purpose', spawnDepth: 2, parentAgentId: 'old1' } });
  launch('chat', 'nested2', '2026-12-27T10:01:00Z', { meta: { agentType: 'baton:reviewer', parentAgentId: 'old1' } });
  launch('other', 'elsewhere', '2026-12-27T10:01:00Z');
  const none = calls(state());
  assert.deepEqual([none.code, ids(none)], [0, []]);
  assert.match(none.out.next, /the call never went out, and is made now/);
  // The one that went out, with no word of its kind needed, is not launched again; the latest goes first.
  launch('chat', 'lost', '2026-12-27T10:00:00Z', { meta: null });
  assert.deepEqual(ids(calls(state())), ['lost']);
  assert.match(calls(state()).out.next, /its call went out: STATE "subagent": \{ "id": "lost" \}.*It is not made again/);
  launch('chat', 'later', '2026-12-27T10:02:00Z', { at: 'C--repo--worktree' });
  assert.deepEqual(ids(calls(state())), ['later', 'lost']);
  assert.deepEqual(ids(calls(state(), { args: ['--session', 'other'], env: { CLAUDE_CODE_SESSION_ID: '' } })), ['elsewhere']);
  // The pause worker's is never a part's.
  assert.match(calls(state(), { args: ['--worker', 'x'] }).err, /unknown option --worker/);
  // With its id there is nothing to look for; what cannot be looked at says so, and says «none» of nothing.
  assert.match(calls(state({ id: 'a1' })).out.next, /the state has its id, a1/);
  const bare = state();
  delete bare.parts[0].subagent;
  assert.match(calls(bare).err, /part A has no subagent in the state/);
  assert.equal(calls(state(), { args: ['--projects', path.join(dir, 'no-such')] }).code, 2);
  assert.match(calls(state(), { args: ['--session', 'nobody'] }).err, /no transcript of this chat, nobody/);
  assert.match(calls(state(), { env: { CLAUDE_CODE_SESSION_ID: '' } }).err, /which chat is this\?/);
  assert.equal(calls(state(), { args: ['--part', 'Z'] }).code, 2);
});
