import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AGENT_NAME, agentDefinition, checkRun, checkSubagent } from '../cli-review.mjs';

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
const answer = (id, model, content, usage = { input_tokens: 1000, output_tokens: 100 }) => ({ type: 'assistant', message: { id, model, usage, content } });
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
  const plain = checkSubagent(jsonl([request(), answer('m1', ID, text('Reading.')), request(), answer('m2', ID, text(REVIEW.slice(0, 20))), answer('m2', ID, text(REVIEW.slice(20)))]), { model: ID });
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
  fails([], /holds no answer of any model/);
  assert.equal(checkSubagent('', { model: ID }).usd, null);
  fails([request('medium'), ...oneModel.slice(3)], /effort was medium, high, not the row's high/, { effort: 'high' });
  fails([request(), answer('m1', ID, text('Verdict: OK\nModel: claude-fable-5-1\n'))], /Model: line is claude-fable-5-1/);
  const words = "You've hit your Fable limit · resets Dec 21, 10pm. Switch to another model to continue.";
  const synthetic = { type: 'assistant', error: 'rate_limit', isApiErrorMessage: true, message: { id: 'x', model: '<synthetic>', content: text(words) } };
  const stopped = fails([request(), synthetic], /a usage limit stopped the round: «You've hit your Fable limit/);
  assert.equal(stopped.limit, words);
  assert.deepEqual(stopped.models, []);
  // A limit the round got past is not one that stopped it.
  assert.equal(checkSubagent(jsonl([synthetic, ...oneModel]), { model: ID }).limit, null);
  assert.throws(() => checkSubagent(jsonl(oneModel), {}), /--model/);
});

test('the command line finds the subagent by its id, writes its answer only when taken and never over a file (10c, D-110)', () => {
  const dir = tmpDir();
  const subagents = (session) => { const d = path.join(dir, 'projects', 'C--repo', session, 'subagents'); fs.mkdirSync(d, { recursive: true }); return d; };
  const file = path.join(subagents('sess-1'), 'agent-a1.jsonl');
  fs.writeFileSync(file, jsonl(oneModel));
  fs.writeFileSync(path.join(subagents('sess-2'), 'agent-b2.jsonl'), jsonl([request(), answer('m1', OPUS, text(REVIEW))]));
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
  const none = cli('zz', path.join(dir, 'none.md'));
  assert.equal(none.status, 2);
  assert.match(none.stderr, /no transcript of the subagent zz under .*give the path of its \.jsonl/);
});
