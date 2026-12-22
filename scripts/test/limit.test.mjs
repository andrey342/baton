import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'limit.mjs');
const RESET = Date.UTC(2026, 11, 22, 3, 0, 0) / 1000;
const WORDS = "You've hit your session limit · resets 3am (UTC)";

// The records as the app writes them (keys and values seen in real transcripts; the text here is made up).
const said = (at, text = 'Working on it.') => ({ type: 'assistant', timestamp: at, message: { role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'text', text }] } });
const asked = (at, text = 'Go on.') => ({ type: 'user', timestamp: at, message: { role: 'user', content: text } });
const limit = (at, more = {}) => ({ type: 'assistant', timestamp: at, isApiErrorMessage: true, error: 'rate_limit', apiErrorStatus: 429, quotaLimits: { status: 'rejected', resetsAt: RESET }, message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: WORDS }] }, ...more });
const trailing = [{ type: 'data-flow-records' }, { type: 'last-prompt', lastPrompt: 'the user said "assistant"' }, { type: 'data-flow-records' }, { type: 'api-request-route' }, { type: 'cost-state' }];
const title = (t) => [{ type: 'custom-title', customTitle: t }, { type: 'agent-name', agentName: t }];
const start = (part, run = 'demo-run') => asked('2026-12-22T00:00:00.000Z', `baton · part ${part}: read and follow C:/repo/.baton/runs/${run}/brief.md`);
const T = (m) => `2026-12-22T01:${String(m).padStart(2, '0')}:00.000Z`;

function lab(files, parts = [{ id: 'A', status: 'working', session: { id: 'local_a', name: 'baton-demo-run-A' } }], more = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'baton-limit-'));
  const projects = path.join(root, 'projects');
  fs.mkdirSync(path.join(projects, 'C--repo'), { recursive: true });
  for (const [id, rows] of Object.entries(files)) fs.writeFileSync(path.join(projects, 'C--repo', `${id}.jsonl`), typeof rows === 'string' ? rows : `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
  const state = path.join(root, 'state.json');
  fs.writeFileSync(state, JSON.stringify({ version: 2, run: 'demo-run', title: 'Demo', runDir: 'C:/repo/.baton/runs/demo-run', startedAt: '2026-12-01T00:00:00Z', sessions: 'per-part', current: parts.at(-1).id, parts, ...more }));
  const run = (args, env = {}) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  const json = (args) => {
    const r = run([...args, '--projects', projects]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim().split('\n').length, 1);
    const out = JSON.parse(r.stdout);
    return { ...out, file: out.transcript && path.basename(out.transcript, '.jsonl') };
  };
  return { root, projects, state, run, json, part: (id = 'A') => json([state, '--part', id]) };
}
const session = (...rows) => [start('A'), ...title('baton · Demo · A'), said(T(1)), ...rows];

test("the app's record is found with 0, 2 and 5 lines of its own after it", () => {
  for (const n of [0, 2, 5]) {
    const { file, transcript, ...out } = lab({ a1: session(limit(T(5)), ...trailing.slice(0, n)) }).part();
    assert.equal(file, 'a1', `${n} lines`);
    assert.ok(path.isAbsolute(transcript));
    assert.deepEqual(out, { found: true, limit: true, at: T(5), resetsAt: '2026-12-22T03:00:00.000Z', words: WORDS, error: null }, `${n} lines`);
  }
});

test('a session that quotes the words, or went on after the limit, is not on it, and nothing of what it said is printed', () => {
  const none = { found: true, limit: false, resetsAt: null, words: null, error: null };
  const of = (...rows) => { const { file, transcript, at, ...out } = lab({ a1: session(...rows, ...trailing) }).part(); return [at, out]; };
  assert.deepEqual(of(said(T(5), `${WORDS} {"isApiErrorMessage":true,"error":"rate_limit"}`)), [T(5), none]);
  assert.deepEqual(of(limit(T(5)), asked(T(6)), said(T(7))), [T(7), none]);
  assert.deepEqual(of(limit(T(5)), asked(T(6))), [T(6), none]);
});

// What the app writes after the limit's record without opening a turn, in the shapes of real transcripts.
const by = (at, text, more = {}) => ({ ...asked(at, text), ...more });
const notice = (at, more = {}) => by(at, '<task-notification>\n<status>failed</status>\n</task-notification>', { origin: { kind: 'task-notification' }, promptSource: 'system', ...more });
const noResponse = (at) => ({ type: 'assistant', timestamp: at, isApiErrorMessage: false, message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: 'No response requested.' }] } });
const command = (at, name) => by(at, `<command-name>${name}</command-name>\n<command-args></command-args>`);

test('what the app writes after the limit without opening a turn is passed over, and `at` stays the limit\'s', () => {
  const of = (...rows) => { const o = lab({ a1: session(limit(T(5)), ...rows, ...trailing) }).part(); return [o.limit, o.at]; };
  const cut = [true, T(5)];
  assert.deepEqual(of(notice(T(6), { queueTranscriptOnly: true }), notice(T(7), { queueTranscriptOnly: true })), cut, "a background task's notice");
  assert.deepEqual(of(by(T(6), 'Continue from where you left off.', { isMeta: true }), noResponse(T(6))), cut, 'the app reopened');
  assert.deepEqual(of(noResponse(T(6))), cut, 'no response requested');
  assert.deepEqual(of(by(T(6), '<local-command-caveat>…</local-command-caveat>', { isMeta: true }), command(T(6), '/model'), by(T(6), '<local-command-stdout>Set model</local-command-stdout>')), cut, 'a /model');
  assert.deepEqual(of(notice(T(6), { queueTranscriptOnly: true }), noResponse(T(7))), cut, 'two kinds');
});

test('what does open a turn after the limit is the last message', () => {
  const of = (...rows) => { const o = lab({ a1: session(limit(T(5)), ...rows, ...trailing) }).part(); return [o.limit, o.at]; };
  assert.deepEqual(of(notice(T(6))), [false, T(6)], 'a notice that opened a turn');
  assert.deepEqual(of(notice(T(6)), limit(T(7))), [true, T(7)], 'and was cut again');
  assert.deepEqual(of(by(T(6), 'Go on.'), by(T(6), '[Earlier usage-limit notes no longer apply.]', { isMeta: true })), [false, T(6)], "a word, and the app's note beside it");
  assert.deepEqual(of(by(T(6), 'Another session: go on.', { isMeta: true, origin: { kind: 'peer' } })), [false, T(6)], "another session's message");
  assert.deepEqual(of(by(T(6), 'I hit my usage limit while you were working, but it has reset now.', { appContinue: true })), [false, T(6)], "the app's own continue");
  assert.deepEqual(of(command(T(6), '/baton:status')), [false, T(6)], 'a skill');
});

test("the app's other refusals, `rate_limit` too, are not the usage limit, and their words are told apart; the limit is, with `quotaLimits` or without", () => {
  const record = (text, more) => limit(T(5), { quotaLimits: undefined, message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text }] }, ...more });
  const of = (text, more) => { const { limit: is, words, error } = lab({ a1: session(record(text, more), ...trailing) }).part(); return [is, words, error]; };
  for (const [text, more] of [
    ['API Error: Server is temporarily limiting requests (not your usage limit)', { apiErrorIsTransient: true }],
    ['API Error: Request rejected (429) · this may be a temporary capacity issue', {}],
    ['Opus is experiencing high load. Try another model.', { quotaLimits: { status: 'allowed' } }],
    ['API Error: Usage credits required for 1M context', {}],
    ['Invalid API key', { error: 'authentication_failed' }],
  ]) assert.deepEqual(of(text, more), [false, null, text], text);
  assert.deepEqual(of("You've hit your session limit · resets 3am (UTC)", {})[0], true);
  for (const which of ['session', '5-hour', 'weekly', 'Fable']) {
    const words = `You've hit your ${which} limit · resets Dec 21, 10pm (UTC)`;
    assert.deepEqual(of(words, { quotaLimits: { status: 'rejected', resetsAt: RESET } }), [true, words, null], which);
    assert.deepEqual(of(words, {}), [true, words, null], `${which}, no quotaLimits`);
  }
  for (const words of ["You're out of usage credits. Switch to another model to continue.", 'API Error: Request rejected (429) · spend limit reached · resets Dec 31', 'Your org is out of usage · contact your admin']) assert.deepEqual(of(words, {}), [true, words, null], words);
  // The app's status is enough when it words the limit otherwise.
  assert.equal(of('Limit reached', { quotaLimits: { status: 'rejected', resetsAt: RESET } })[0], true);
  assert.equal(of("You've hit your session limit", { quotaLimits: { status: 'rejected' }, apiErrorIsTransient: true })[0], false);
});

test('a limit whose reset is past is still told, with its time; a record with no reset gives null', () => {
  const past = lab({ a1: session(limit(T(5), { quotaLimits: { resetsAt: Date.UTC(2020, 0, 1) / 1000 } })) }).part();
  assert.deepEqual([past.limit, past.resetsAt], [true, '2020-01-01T00:00:00.000Z']);
  const none = lab({ a1: session(limit(T(5), { quotaLimits: undefined })) }).part();
  assert.deepEqual([none.limit, none.resetsAt, none.words], [true, null, WORDS]);
});

test('a session renamed, or titled after its first lines, is found by any title it has had', () => {
  const long = Array.from({ length: 300 }, (_, i) => said(T(1), `line ${i}`));
  assert.equal(lab({ a1: session(...long, ...title('Something else'), limit(T(5))) }).part().file, 'a1');
  assert.equal(lab({ a1: [start('A'), ...title('Something else'), ...long, ...title('baton · Demo · A'), limit(T(5))] }).part().file, 'a1');
});

test('of two transcripts with one title, the one with the latest message counts, whatever the order of the files', () => {
  const [old, now] = [session(limit(T(5)), ...trailing), session(said(T(9)))];
  for (const files of [{ a1: old, a2: now }, { a1: now, a2: old }]) assert.deepEqual([lab(files).part().limit, lab(files).part().at], [false, T(9)]);
});

test("a session id wins; one the app's folder does not have (the app's own `local_…`) falls back to the part", () => {
  const l = lab({ a1: session(limit(T(5))), b1: [said(T(8))] });
  assert.equal(l.json(['--session', 'b1']).file, 'b1');
  assert.equal(l.json([l.state, '--part', 'A', '--session', 'b1']).file, 'b1');
  assert.equal(l.json([l.state, '--part', 'A', '--session', 'local_a']).file, 'a1');
  assert.equal(l.json(['--session', '../C--repo/b1']).found, false);
});

test("a part in another part's session, and the close's session, are found; another run's session with the same title is not", () => {
  const shared = [{ id: 'A', status: 'done', session: { id: 'local_a', name: 'x' } }, { id: 'B', status: 'working', session: { id: 'local_a', name: 'x' } }];
  assert.equal(lab({ a1: session(limit(T(5))) }, shared).part('B').file, 'a1');
  const done = [{ id: 'A', status: 'done', session: { id: 'local_z', name: 'baton-demo-run-final' } }];
  assert.equal(lab({ a1: session(), z1: [start('A'), ...title('baton · Demo · final'), limit(T(8))] }, done).part().file, 'z1');
  const other = lab({ o1: [start('A', 'other-run'), ...title('baton · Demo · A'), asked(T(3), 'see demo-run'), limit(T(5))] }).part();
  assert.equal(other.found, false);
});

test("the part's `session.transcript`, a Claude Code session id, finds a transcript whose titles name no part (D-111)", () => {
  const id = '0f0e0d0c-0b0a-4908-8706-050403020100';
  const files = { [id]: [...title('Renamed by hand'), limit(T(5))] };
  const parts = (transcript) => [{ id: 'A', status: 'working', session: { id: 'local_a', name: 'baton-demo-run-A', transcript } }];
  assert.equal(lab(files, parts(null)).part().found, false);
  const out = lab(files, parts(id)).part();
  assert.deepEqual([out.file, out.limit, out.at], [id, true, T(5)]);
});

test('none found, or none readable, is an answer with its reason, exit 0; wrong arguments are exit 2', () => {
  const l = lab({ n1: [...title('Another chat'), limit(T(5))] });
  assert.deepEqual([l.part().found, l.part().limit], [false, undefined]);
  assert.match(l.part().reason, /^no transcript of part A under /);
  assert.match(l.json([l.state, '--part', 'Q']).reason, /no part Q/);
  assert.equal(l.json([path.join(l.root, 'missing.json'), '--part', 'A']).found, false);
  assert.equal(JSON.parse(l.run([l.state, '--part', 'A', '--projects', path.join(l.root, 'nowhere')]).stdout).found, false);
  for (const args of [[], [l.state], ['--part', 'A'], ['--session'], ['--tail', '3']]) assert.equal(l.run(args).status, 2, args.join(' '));
  // A torn last line, as in a transcript being written, is passed over; one with no message has no limit.
  const torn = `${session(limit(T(5))).map((r) => JSON.stringify(r)).join('\n')}\n{"type":"assistant","mess`;
  assert.equal(lab({ a1: torn }).part().limit, true);
  assert.deepEqual([lab({ a1: title('baton-demo-run-A').concat({ type: 'x', run: 'demo-run' }) }).part()].map((o) => [o.found, o.limit, o.at])[0], [true, false, null]);
});

test("without --projects, the app's own folder is read: CLAUDE_CONFIG_DIR's, when it is set", () => {
  const l = lab({ a1: session(limit(T(5))) });
  assert.equal(JSON.parse(l.run([l.state, '--part', 'A'], { CLAUDE_CONFIG_DIR: l.root }).stdout).limit, true);
});
