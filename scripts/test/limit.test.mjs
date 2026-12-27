import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { main } from '../limit.mjs';
import { WAITING_KINDS } from '../state.mjs';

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
    const { file, transcript, result, decide, ...out } = lab({ a1: session(limit(T(5)), ...trailing.slice(0, n)) }).part();
    assert.equal(file, 'a1', `${n} lines`);
    assert.ok(path.isAbsolute(transcript));
    assert.deepEqual(out, { found: true, limit: true, at: T(5), resetsAt: '2026-12-22T03:00:00.000Z', words: WORDS, error: null }, `${n} lines`);
  }
});

test('a session that quotes the words, or went on after the limit, is not on it, and nothing of what it said is printed', () => {
  const none = { found: true, limit: false, resetsAt: null, words: null, error: null };
  const of = (...rows) => { const { file, transcript, at, result, decide, ...out } = lab({ a1: session(...rows, ...trailing) }).part(); return [at, out, decide.do]; };
  assert.deepEqual(of(said(T(5), `${WORDS} {"isApiErrorMessage":true,"error":"rate_limit"}`)), [T(5), none, 'none']);
  assert.deepEqual(of(limit(T(5)), asked(T(6)), said(T(7))), [T(7), none, 'none']);
  assert.deepEqual(of(limit(T(5)), asked(T(6))), [T(6), none, 'none']);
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
  assert.deepEqual(of(by(T(2), 'This session is being continued from a previous conversation', { isCompactSummary: true })), cut, "a compaction's summary");
  assert.deepEqual(of(notice(T(6), { queueTranscriptOnly: true }), noResponse(T(7))), cut, 'two kinds');
});

test('what does open a turn after the limit is the last message', () => {
  const of = (...rows) => { const o = lab({ a1: session(limit(T(5)), ...rows, ...trailing) }).part(); return [o.limit, o.at]; };
  assert.deepEqual(of(notice(T(6))), [false, T(6)], 'a notice that opened a turn');
  assert.deepEqual(of(notice(T(6)), limit(T(7))), [true, T(7)], 'and was cut again');
  assert.deepEqual(of(by(T(6), 'Go on.'), by(T(6), '[Earlier usage-limit notes no longer apply.]', { isMeta: true })), [false, T(6)], "a word, and the app's note beside it");
  assert.deepEqual(of(by(T(6), 'Another session: go on.', { isMeta: true, origin: { kind: 'peer' } })), [false, T(6)], "another session's message");
  assert.deepEqual(of(by(T(6), 'I hit my usage limit while you were working, but it has reset now.', { appContinue: true })), [false, T(6)], "the app's own continue");
  for (const text of ['baton · scheduled wake for demo-run: resume it after the usage limit', '[Cross-session idle notice] "B" is idle']) assert.deepEqual(of(by(T(6), text, { isMeta: true, promptSource: 'system' })), [false, T(6)], text);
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

test('a limit whose reset is past is still told, with its time; a record with none takes the one its words name, or null', () => {
  const past = lab({ a1: session(limit(T(5), { quotaLimits: { resetsAt: Date.UTC(2020, 0, 1) / 1000 } })) }).part();
  assert.deepEqual([past.limit, past.resetsAt], [true, '2020-01-01T00:00:00.000Z']);
  const worded = (words, at = '2026-12-10T21:20:42.000Z') => { const o = lab({ a1: session(limit(at, { quotaLimits: undefined, message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: words }] } })) }).part(); return [o.limit, o.resetsAt, o.words]; };
  for (const [words, reset] of [
    ["You've hit your 5-hour limit · resets 11:20pm (Europe/Madrid)", '2026-12-10T22:20:00.000Z'],
    ["You've hit your session limit · resets 3am (UTC)", '2026-12-11T03:00:00.000Z'],
    ["You've hit your weekly limit · resets Dec 21, 10pm (Europe/Madrid)", '2026-12-21T21:00:00.000Z'],
    ["You've hit your weekly limit · resets Jan 2, 9am (America/New_York)", '2027-01-02T14:00:00.000Z'],
    ['API Error: Request rejected (429) · spend limit reached · resets Dec 31', '2026-12-31T00:00:00.000Z'],
    ["You're out of usage credits. Switch to another model to continue.", null],
  ]) assert.deepEqual(worded(words), [true, reset, words], words);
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

// `decide` (review of part 5, round 11, D-107): what the reset is × who asks × who opened the turn, one cell at a time.
const NOW = '2026-12-22T04:00:00Z';
const AHEAD = '2026-12-22T05:00:00.000Z';
const PAST = '2026-12-22T03:00:00.000Z';
const cutBy = (at, reset) => (reset === 'none' ? said(at) : limit(at, reset === 'unknown'
  ? { quotaLimits: undefined, message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: "You're out of usage credits." }] } }
  : { quotaLimits: { status: 'rejected', resetsAt: Date.parse(reset) / 1000 } }));
const block = (status, reason, resumeAt) => ['```baton-result', `status: ${status}`, 'part: A', ...(reason ? [`reason: ${reason}`] : []), ...(resumeAt === undefined ? [] : [`resumeAt: ${resumeAt}`]), '```', ''].join('\n');

/** A run in a folder: `files` maps a name of the run folder to [its text, its time]; `rows` follow the start of A's session; `lost`, no transcript. */
function played({ rows = [said(T(6))], files = {}, phase = null, part = {}, more = {}, args = [], now = NOW, lost = false }) {
  const l = lab(lost ? {} : { a1: [{ ...start('A'), timestamp: '2026-12-01T00:00:00.000Z' }, ...title('baton · Demo · A'), ...rows, ...trailing] }, [{ id: 'A', status: phase ? 'done' : 'working', session: { id: 'local_a', name: 'baton-demo-run-A' }, ...part }]);
  const dir = path.join(l.root, 'run');
  fs.mkdirSync(dir);
  for (const [name, [text, at]] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), text);
    fs.utimesSync(path.join(dir, name), new Date(at), new Date(at));
  }
  const state = { ...JSON.parse(fs.readFileSync(l.state, 'utf8')), status: phase ? 'closing' : 'running', workerRunDir: dir, closing: { phase, steps: phase === 'steps' ? [{ step: 'qaMatrix', status: 'working' }] : [], sessions: [] }, ...more };
  fs.writeFileSync(l.state, JSON.stringify(state));
  const out = called([l.state, '--part', 'A', '--projects', l.projects, '--now', now, ...args]);
  return { ...out.decide, out, dir, result: out.result && path.basename(out.result) };
}
/** The script's own `main`, in this process: the tables below are some 200 calls. */
function called(args) {
  const write = process.stdout.write;
  let text = '';
  process.stdout.write = (s) => { text += s; return true; };
  try { assert.equal(main(args), 0); } finally { process.stdout.write = write; }
  return JSON.parse(text);
}
const openers = { automated: [], 'app-continue': ['--app-continue'], person: ['--person'] };
const CONTINUE = (dir) => `baton · continue part A from your brief \`${dir}/brief.md\` (or its replan brief); check \`git log\` for what is done.`;

test('decide, cell by cell: a result or a cut turn, of a part or a phase, by its reset and by who opened the turn', () => {
  // [the reset, automated, the app's continue, the person's word], as `do` and `by`.
  const RESULT = {
    ahead: ['pause result', 'pause result', 'pause result'],
    past: ['send result', 'send result', 'send result'],
    unknown: ['pause null', 'send app-continue', 'send person'],
    none: ['pause null', 'send app-continue', 'send person'],
  };
  const CUT = {
    ahead: ['pause transcript', 'pause transcript', 'pause transcript'],
    past: ['send transcript', 'send transcript', 'send transcript'],
    unknown: ['stop null', 'send app-continue', 'send person'],
    none: ['none null', 'none null', 'none null'],
  };
  let cells = 0;
  for (const [who, table] of [["a part's result", RESULT], ["a part's cut turn", CUT], ["a phase's result", RESULT], ["a phase's cut turn", CUT]]) {
    const phase = who.includes('phase') ? 'review' : null;
    for (const [reset, row] of Object.entries(table)) {
      const at = { ahead: AHEAD, past: PAST }[reset] ?? reset;
      const files = table === RESULT ? { [`result-A${phase ? '-final' : ''}.md`]: [block('paused', 'usage limit', reset === 'none' ? undefined : at), T(7)], 'pause-A.md': ['# Paused', T(7)] } : {};
      for (const [i, [opener, args]] of Object.entries(openers).entries()) {
        const what = `${who}, ${reset}, ${opener}`;
        const d = played({ rows: [table === CUT ? cutBy(T(6), at) : said(T(6))], files, phase, args });
        assert.equal(`${d.do} ${d.by}`, row[i], what);
        assert.equal(d.resumeAt, d.do === 'pause' && reset === 'ahead' ? AHEAD : null, what);
        assert.deepEqual([d.phase, d.paused], [phase, null], what);
        const sends = d.do === 'send';
        assert.equal(d.pauseFile && path.basename(d.pauseFile), sends && table === RESULT ? 'pause-A.md' : null, what);
        assert.equal(d.message, !sends || phase ? null : table === RESULT ? 'baton · continúa A desde `pause-A.md`' : CONTINUE(d.dir), what);
        cells += 1;
      }
    }
  }
  assert.equal(cells, 48);
});

test('decide at a run already paused: nothing is sent inside a pause, and only the limit\'s own ends at the app\'s continue', () => {
  const own = { status: 'paused', paused: { at: T(8), from: 'running', parts: ['A'], reason: 'usage-limit', resumeAt: PAST } };
  const theirs = { status: 'paused', paused: { at: T(8), from: 'running', parts: ['A'], reason: 'person' } };
  const wake = (status) => ({ ...own, scheduledWake: { id: 'c', status, resumeAt: PAST } });
  const LATER = '2026-12-22T06:00:00.000Z';
  const PAUSES = {
    "the person's": [theirs, 'person'], 'an old one, with no reason': [{ ...theirs, paused: { ...theirs.paused, reason: undefined } }, 'person'],
    "the limit's": [own, 'usage-limit'], "the limit's, reset not known": [{ ...own, paused: { ...own.paused, resumeAt: null } }, 'usage-limit'],
    "the limit's, its wake scheduled": [wake('scheduled'), 'usage-limit'], "the limit's, its wake cancelled": [wake('cancelled'), 'usage-limit'],
  };
  for (const [pause, [more, whose]] of Object.entries(PAUSES)) {
    const free = pause === "the limit's" || pause === "the limit's, reset not known";
    const table = {
      ahead: whose === 'usage-limit' && pause.endsWith('scheduled') ? ['hold', 'hold', 'resume'] : ['pause', 'pause', 'pause'],
      past: ['hold', free ? 'resume' : 'hold', 'resume'],
      unknown: { result: ['hold', free ? 'resume' : 'hold', 'resume'], cut: ['stop', free ? 'resume' : 'hold', 'resume'] },
      none: whose === 'person' ? ['none', 'none', 'resume'] : ['hold', free ? 'resume' : 'hold', 'resume'],
    };
    for (const kind of ['result', 'cut']) for (const reset of ['ahead', 'past', 'unknown', 'none']) {
      if (kind === 'result' && reset === 'none') continue;
      const at = { ahead: AHEAD, past: PAST }[reset] ?? reset;
      const row = table[reset][kind] ?? table[reset];
      for (const [i, [opener, args]] of Object.entries(openers).entries()) {
        const d = played({ rows: [kind === 'cut' ? cutBy(T(6), at) : said(T(6))], files: kind === 'result' ? { 'result-A.md': [block('paused', 'usage limit', at), T(7)] } : {}, part: { status: 'paused' }, more, args });
        assert.deepEqual([d.do, d.paused, d.message, d.resumeAt], [row[i], whose, null, d.do === 'pause' ? AHEAD : null], `${pause}, ${kind}, ${reset}, ${opener}`);
      }
    }
  }
  // The pause holds a reset ahead already: nothing new to write, and neither the app's continue nor «continúa» passes it.
  const later = { ...own, paused: { ...own.paused, resumeAt: LATER } };
  for (const args of Object.values(openers)) {
    const d = played({ more: later, part: { status: 'paused' }, args });
    assert.deepEqual([d.do, d.by, d.resumeAt], ['hold', 'pause', LATER], args[0]);
  }
  const same = { ...own, paused: { ...own.paused, resumeAt: AHEAD } };
  for (const args of Object.values(openers)) assert.deepEqual([played({ rows: [cutBy(T(6), AHEAD)], more: same, args })].map((d) => [d.do, d.by, d.resumeAt])[0], ['hold', 'pause', AHEAD], args[0]);
  // The same reset as a chat writes it, with no milliseconds, is no new one, nor is its wake another's (the replay in the lab, D-112).
  const short = (iso) => iso.replace('.000Z', 'Z');
  for (const args of Object.values(openers)) for (const [reset, kind] of [[AHEAD, 'cut'], [AHEAD, 'result']]) {
    const d = played({ rows: [kind === 'cut' ? cutBy(T(6), reset) : said(T(6))], files: kind === 'result' ? { 'result-A.md': [block('paused', 'usage limit', reset), T(7)] } : {}, more: { ...own, paused: { ...own.paused, resumeAt: short(reset) } }, args });
    assert.deepEqual([d.do, d.by], ['hold', 'pause'], `${kind} ${args[0]}`);
  }
  for (const status of ['scheduled', 'cancelled']) for (const [a, b] of [[PAST, short(PAST)], [short(PAST), PAST]]) {
    assert.equal(played({ more: { ...own, paused: { ...own.paused, resumeAt: a }, scheduledWake: { id: 'c', status, resumeAt: b, scheduledAt: T(1) } }, args: ['--app-continue'] }).do, 'hold', `${status} ${a}`);
  }
  // One still scheduled after its time had its own turn cut by a limit: the app's continue takes the run up, and no other turn does (critic of 0.8, F-5).
  const cutWake = (wakeAt) => ({ ...own, paused: { ...own.paused, resumeAt: PAST }, scheduledWake: { id: 'c', status: 'scheduled', resumeAt: PAST, wakeAt, scheduledAt: T(1) } });
  const gone = Object.values(openers).map((args) => played({ more: cutWake(PAST), args }).do);
  assert.deepEqual(gone, ['hold', 'resume', 'resume']);
  assert.equal(played({ more: cutWake(AHEAD), args: ['--app-continue'] }).do, 'hold');
  // With another reset ahead, that continue learns it; an automated turn, which may be the wake's own, does not.
  assert.deepEqual(['app-continue', 'automated'].map((o) => played({ rows: [cutBy(T(6), AHEAD)], part: { status: 'paused' }, more: cutWake(PAST), args: openers[o] }).do), ['pause', 'hold']);
  // Their word against the wake holds for the whole pause, whatever reset it learns later; one of an earlier pause does not.
  const learnt = (scheduledAt) => ({ ...own, scheduledWake: { id: 'c', status: 'cancelled', resumeAt: T(9), scheduledAt } });
  assert.deepEqual([T(9), T(8), T(7)].map((at) => played({ more: learnt(at), args: ['--app-continue'] }).do), ['hold', 'hold', 'resume']);
  // A `done` that arrives in the limit's pause is the event's to handle, never a `hold` that would take its time and lose it.
  const done = { 'result-A.md': [block('done'), T(7)] };
  for (const more of [own, later, wake('scheduled'), wake('cancelled')]) assert.equal(played({ files: done, more }).do, 'none');
  assert.deepEqual([later, wake('scheduled'), own].map((more) => played({ files: done, more, args: ['--app-continue'] }).do), ['none', 'none', 'resume']);
});

// The Critic of part 5, round 4, F-1: a cut turn of a session that waits on the person holds no work of the run.
const WAITS = { question: true, pause: true, blocked: true, publish: true, quota: true, resource: true, machine: true, prep: true, start: false, noResult: false };
test('decide while the run waits on the person: the question stands, cut or not, but for a start and a silence', () => {
  assert.deepEqual(Object.keys(WAITS).filter((k) => k !== 'noResult').sort(), [...WAITING_KINDS].sort());
  for (const [kind, waits] of Object.entries(WAITS)) for (const phase of [null, 'review']) for (const reset of ['ahead', 'past', 'unknown']) for (const [i, [opener, args]] of Object.entries(openers).entries()) {
    const wait = kind === 'noResult' ? { kind: 'blocked', part: 'A', noResult: true } : { kind, part: 'A' };
    const at = { ahead: AHEAD, past: PAST }[reset] ?? reset;
    const go = (waiting, more = {}) => { const d = played({ rows: [notice(T(5)), cutBy(T(6), at)], phase, args, more: { status: 'waiting', waiting, ...more } }); return `${d.do} ${d.by}`; };
    const what = `${kind}, ${phase}, ${reset}, ${opener}`;
    const free = { ahead: 'pause transcript', past: 'send transcript', unknown: ['stop null', 'send app-continue', 'send person'][i] }[reset];
    assert.equal(go(wait), waits ? 'none waiting' : free, what);
    // One that names no part is this one's too; another part's is not.
    if (waits) assert.deepEqual([go({ kind }), go({ kind, part: 'B' })], ['none waiting', free], what);
    // Kept by a pause: the person's prints the same; the limit's own ends as ever, and never sends.
    const kept = (reason) => go(null, { status: 'paused', paused: { at: T(4), from: 'waiting', parts: [], waiting: wait, reason, resumeAt: null } });
    if (waits) assert.deepEqual([kept('person'), kept('usage-limit')], [opener === 'person' ? 'resume person' : 'none waiting', i ? `resume ${opener}` : 'hold waiting'], what);
  }
  // A new result is of work done since the question, and is decided as ever.
  const d = played({ files: { 'result-A.md': [block('paused', 'usage limit', AHEAD), T(7)] }, more: { status: 'waiting', waiting: { kind: 'question', part: 'A' } } });
  assert.deepEqual([d.do, d.by], ['pause', 'result']);
  assert.deepEqual([played({ more: { status: 'waiting', waiting: { kind: 'question', part: 'A' } } })].map((o) => [o.do, o.by])[0], ['none', null]);
});

test("the findings register's own wait hides no cut of a part that went on; one inside a result's does (review round 13 of part 5, F-1)", () => {
  const wait = { kind: 'blocked', part: 'A', findings: 'none' };
  const of = (part, waiting = wait, more = {}) => { const d = played({ rows: [cutBy(T(6), AHEAD)], part, more: { status: 'waiting', waiting, lastSentAt: T(4), ...more } }); return `${d.do} ${d.by}`; };
  assert.deepEqual([of({}), of({ resultAt: T(3) }), of({ resultAt: T(5) })], ['pause transcript', 'pause transcript', 'none waiting']);
  // Inside another kind, or holding a start or the delivery, or with no `findings`, it waits as ever.
  for (const other of [{ ...wait, kind: 'question' }, { ...wait, findings: 'start' }, { ...wait, findings: 'delivery' }, { kind: 'blocked', part: 'A' }]) assert.equal(of({}, other), 'none waiting', JSON.stringify(other));
  assert.equal(of({}, null, { status: 'paused', paused: { at: T(5), reason: 'person', waiting: wait } }), 'pause transcript');
  // An answer the app refused is still in `held`: the part goes on with it, never before it (round 14, F-4).
  assert.equal(of({}, { ...wait, held: 'baton · answer from the person for part A: X' }), 'none waiting');
  // The person's pause sends its own message after a result's wait began: that wait is still the result's.
  assert.deepEqual([of({ resultAt: T(2) }, { ...wait, since: T(3) }), of({ resultAt: T(2) }, { ...wait, since: T(5) }), of({}, { ...wait, since: T(3) })], ['none waiting', 'pause transcript', 'pause transcript']);
});

test("over a wait, `say` tells when an answer takes effect, and of the person's own turn in the session's window (review round 13 of part 5, F-2 and F-3)", () => {
  const say = (rows, args = []) => { const d = played({ rows, args, more: { status: 'waiting', waiting: { kind: 'question', part: 'A' } } }); assert.deepEqual([d.do, d.by], ['none', 'waiting']); return d.say; };
  const typed = (at) => by(at, 'X, go on', { origin: { kind: 'human' } });
  const LATE = `an answer sent before ${AHEAD}, the limit's reset, takes effect after it`;
  const OWN = 'part A went on with their words in its own window, and the usage limit cut it: their answer in this chat sends it on';
  assert.equal(say([notice(T(5)), cutBy(T(6), AHEAD)]), LATE);
  assert.equal(say([notice(T(5)), cutBy(T(6), PAST)]), null);
  assert.equal(say([typed(T(4)), said(T(5)), cutBy(T(6), PAST)]), OWN);
  assert.equal(say([typed(T(4)), said(T(5)), cutBy(T(6), AHEAD)]), `${OWN}; ${LATE}`);
  // No work before the cut, words the app does not mark as a person's, or its own continue after another cut: not told.
  for (const rows of [[typed(T(5))], [asked(T(4)), said(T(5))], [notice(T(4)), said(T(5))], [cutBy(T(3), PAST), typed(T(4)), said(T(5))]]) assert.equal(say([...rows, cutBy(T(6), PAST)]), null);
  assert.equal(played({ rows: [cutBy(T(6), AHEAD)] }).say, null);
  // In a run paused an answer is kept, not sent (round 14, F-5).
  const paused = played({ rows: [typed(T(4)), said(T(5)), cutBy(T(6), PAST)], more: { status: 'paused', paused: { at: T(5), reason: 'person', waiting: { kind: 'question', part: 'A' } } } });
  assert.deepEqual([paused.do, paused.by, paused.say], ['none', 'waiting', null]);
});

test("another thing's limit is no usage limit of the account (review round 13 of part 5, F-5)", () => {
  const of = (reason) => played({ files: { 'result-A.md': [block('blocked', reason, AHEAD), T(7)] } }).do;
  for (const reason of ['hit the usage limit of the GitHub API', 'usage limit of Vercel reached', 'usage limit reached of the npm registry', 'session limit reached on the staging database (max 5)', 'usage-limit tests fail in state.test.mjs', 'usage limit tests fail', 'usage limit of the CI runner minutes', 'usage limit of deployments reached', 'límite de uso de la base de datos', 'el límite semanal de despliegues de Vercel agotado', 'límite de uso de memoria superado']) assert.equal(of(reason), 'none', reason);
  for (const reason of ['usage limit of the account', 'the usage limit of this account was reached', 'usage limit of Fable', 'usage limit of 5 hours reached', 'hit the usage limit on the second round', 'usage limit reached before review round 1 ended', 'usage limit, session cut before r2', 'usage limit reached; the tests of the API are not run', 'paused on the usage limit (resets 3am)', 'agotado el límite de uso de la cuenta', 'se agotó el límite semanal',
    'usage limit reached on the final review', "usage limit reached on the auditor's call", 'usage limit reached on the audit batch b2', 'usage limit of all models', 'usage limit of the weekly window', 'usage limit reached on the Max plan', 'usage limit of the current session', 'límite semanal de todos los modelos alcanzado',
    'usage limit reached on the API review', 'usage limit of the Claude API reached', 'usage limit reached on the migration of the database', 'usage limit pause']) assert.equal(of(reason), 'pause', reason);
  // The app's own record settles it, whatever the words; one from before the last message does not.
  const cut = (lastSentAt) => played({ rows: [cutBy(T(8), AHEAD)], files: { 'result-A.md': [block('blocked', 'hit the usage limit of the GitHub API'), T(7)] }, more: { lastSentAt } });
  assert.deepEqual([cut(T(5)).do, cut(T(30)).do], ['pause', 'none']);
});

test('the transcript read is of the session the part has now, never of one replaced (the Critic of part 5, round 4, F-4)', () => {
  const at = (m, part, name, ...rows) => [{ ...start(part), timestamp: T(m) }, ...title(name), ...rows];
  const of = (files, parts, more = {}, id = 'B') => { const o = lab(files, parts, more).part(id); return [o.file ?? null, o.decide.do]; };
  const s = (id, transcript) => ({ id, name: 'x', ...(transcript ? { transcript } : {}) });
  const cut = limit(T(9), { quotaLimits: { status: 'rejected', resetsAt: Date.parse('2099-01-01T00:00:00Z') / 1000 } });
  // A part's session replaced: the old one cut, the new one at work, or the other way round.
  const B = [{ id: 'B', status: 'working', session: s('local_2'), replacedSessions: ['local_1'] }];
  const b = (m, ...rows) => at(m, 'B', 'baton · Demo · B', ...rows);
  assert.deepEqual(of({ o1: b(1, cut), n1: b(5, said(T(6))) }, B), ['n1', 'none']);
  assert.deepEqual(of({ o1: b(1, said(T(10))), n1: b(5, cut) }, B), ['n1', 'pause']);
  // The new one has none yet, or the start was refused: the old one's is not read in its place.
  assert.deepEqual(of({ o1: b(1, cut) }, B), [null, 'none']);
  assert.deepEqual(of({ o1: b(1, cut) }, [{ ...B[0], session: null }]), [null, 'none']);
  assert.match(lab({ o1: b(1, cut) }, B).part('B').reason, /one that may be of a replaced session is not read/);
  // Its Claude Code id tells it, and one that began after it (the same session in a new file) still counts.
  const o1 = '11111111-1111-4111-8111-111111111111', n1 = '22222222-2222-4222-8222-222222222222';
  assert.deepEqual(of({ [o1]: b(1, said(T(10))), [n1]: b(5, cut) }, [{ ...B[0], session: s('local_2', n1) }]), [n1, 'pause']);
  assert.deepEqual(of({ [o1]: b(1, said(T(3))), [n1]: b(5, cut) }, [{ ...B[0], replacedSessions: [], session: s('local_2', o1) }]), [n1, 'pause']);
  // A `per-plan` run whose session was replaced after A, with A holding either id.
  const p = (m, ...rows) => at(m, 'A', 'baton · Demo', ...rows);
  for (const a of ['local_1', 'local_2']) {
    const parts = [{ id: 'A', status: 'done', session: s(a) }, B[0]];
    assert.deepEqual(of({ o1: p(1, said(T(10))), n1: p(5, cut) }, parts, { sessions: 'per-plan' }), ['n1', 'pause'], a);
    assert.deepEqual(of({ o1: p(1, cut) }, parts, { sessions: 'per-plan' }), [null, 'none'], a);
  }
  // The live session of A took B, whose own had been refused: A's title is the one.
  const took = [{ id: 'A', status: 'done', session: s('local_a') }, { id: 'B', status: 'working', session: s('local_a'), replacedSessions: ['local_b'] }];
  assert.deepEqual(of({ a1: at(1, 'A', 'baton · Demo · A', cut), b1: at(5, 'B', 'baton · Demo · B', said(T(10))) }, took), ['a1', 'pause']);
  // A live session of A took B and was then replaced: it is still A's, and B's own is the only one of its title.
  const back = [{ id: 'A', status: 'done', session: s('local_a') }, { id: 'B', status: 'working', session: s('local_b'), replacedSessions: ['local_a'] }];
  const a1 = at(1, 'A', 'baton · Demo · A', said(T(10)));
  assert.deepEqual(of({ a1, b1: at(5, 'B', 'baton · Demo · B', cut) }, back), ['b1', 'pause']);
  assert.deepEqual(of({ a1 }, back), [null, 'none']);
  assert.deepEqual(of({ a1, o1: b(3, said(T(10))), b1: b(5, cut) }, [back[0], { ...back[1], replacedSessions: ['local_a', 'local_o'] }]), ['b1', 'pause']);
  assert.deepEqual(of({ a1, o1: b(3, cut) }, [back[0], { ...back[1], replacedSessions: ['local_a', 'local_o'] }]), [null, 'none']);
  // `session.transcript` is read from the other part that shares the session, too.
  const shared = [{ id: 'A', status: 'done', session: s('local_a', n1) }, { id: 'B', status: 'working', session: s('local_a') }];
  assert.deepEqual(of({ [n1]: [...title('Renamed by hand'), cut] }, shared), [n1, 'pause']);
  // A part whose own session is in a list of replaced ones has none to read.
  assert.deepEqual(of({ a1: at(1, 'A', 'baton · Demo · A', cut) }, [{ id: 'A', status: 'working', session: s('local_1') }, B[0]], {}, 'A'), [null, 'none']);
});

test('2026-12-10, part 1 of plan-0-5-es: `paused` with its reset unknown, a word cut after it, and the app going on with both chats', () => {
  const night = (rows, now, args = []) => {
    const l = played({ rows, files: { 'result-A.md': [block('paused', 'usage limit', 'unknown'), '2026-12-10T21:20:22Z'], 'pause-A.md': ['# Part 1 paused', '2026-12-10T21:20:18Z'] }, args, now, more: { lastSentAt: '2026-12-10T21:12:08Z' } });
    return [l.do, l.by, l.resumeAt, l.message];
  };
  const ended = said('2026-12-10T21:20:32.450Z');
  const cut = [ended, asked('2026-12-10T21:20:41.516Z', 'Go on.'), by('2026-12-10T21:20:41.652Z', '[Earlier usage-limit notes no longer apply.]', { isMeta: true }), limit('2026-12-10T21:20:42.063Z', { quotaLimits: { status: 'rejected', resetsAt: Date.parse('2026-12-10T22:20:00Z') / 1000 } })];
  const on = [...cut, by('2026-12-10T22:21:32.735Z', 'I hit my usage limit while you were working, but it has reset now.', { appContinue: true }), said('2026-12-10T22:21:40.438Z')];
  const message = 'baton · continúa A desde `pause-A.md`';
  // Had the coordinator been alive: nothing names the reset, then the cut record does.
  assert.deepEqual(night([ended], '2026-12-10T21:20:35Z'), ['pause', null, null, null]);
  assert.deepEqual(night(cut, '2026-12-10T21:21:00Z'), ['pause', 'transcript', '2026-12-10T22:20:00.000Z', null]);
  assert.deepEqual(night(cut, '2026-12-10T22:21:00Z'), ['send', 'transcript', null, message]);
  // As it happened: the app went on with the part at 22:21:32 and with the coordinator at 22:22:09.
  assert.deepEqual(night(on, '2026-12-10T22:22:09Z', ['--app-continue']), ['send', 'app-continue', null, message]);
  assert.deepEqual(night(on, '2026-12-10T22:22:09Z', ['--person']), ['send', 'person', null, message]);
  // Any other event that finds it: the session has answered since, so no pause falls over a part at work.
  assert.deepEqual(night(on, '2026-12-10T22:22:09Z'), ['send', 'went-on', null, message]);
});

test('2026-12-11, part 8 of plan-0-5-es: `blocked` by the limit, with no resumeAt and no pause file, its session not cut', () => {
  const reason = 'usage limit reached before review round 1 ended';
  const night = (args, now = '2026-12-11T03:21:32Z', why = reason) => played({ rows: [asked('2026-12-11T01:00:00Z'), said('2026-12-11T03:17:48.704Z')], files: { 'result-A.md': [block('blocked', why), '2026-12-11T03:17:43Z'], 'pause-A.md': ['an earlier pause', '2026-12-10T21:00:00Z'] }, part: { resultAt: '2026-12-10T23:00:00Z' }, args, now });
  const d = night(['--app-continue']);
  assert.deepEqual([d.out.limit, d.do, d.by, d.message, d.pauseFile, d.result], [false, 'send', 'app-continue', CONTINUE(d.dir), null, 'result-A.md']);
  assert.deepEqual([night([], '2026-12-11T03:17:49Z').do, night(['--person']).do], ['pause', 'send']);
  // Other ways a session words it.
  for (const why of ['usage limit reached before any change', 'se alcanzó el límite de uso de la sesión; el resto queda por hacer', "the account's usage limit", 'account usage limit reached', 'hit the usage limit', 'Fable usage limit', "Fable's limit reached", 'weekly limit reached', 'usage-limit', '5-hour limit · resets 3am', 'alcanzado el límite de uso']) assert.equal(night(['--app-continue'], undefined, why).do, 'send', why);
  // A block of another kind is the event's, whatever it says of the limit.
  for (const why of ['review rounds exhausted', 'an install that fails, not the usage limit', 'the session limit of the database is 5', 'rate limit of the registry', '']) assert.equal(night(['--app-continue'], undefined, why).do, 'none', why);
});

test('which result and which record count', () => {
  const paused = (at, resumeAt = 'unknown', status = 'paused') => ({ 'result-A.md': [block(status, 'usage limit', resumeAt), at] });
  const of = (o) => { const d = played(o); return [d.do, d.by, d.result]; };
  assert.deepEqual(of({ files: paused(T(7), PAST, 'failed') }), ['send', 'result', 'result-A.md']);
  // Decided already, by its second; still open; or named by --result, which counts as new.
  assert.deepEqual(of({ files: paused('2026-12-22T01:07:00.700Z', PAST), part: { resultAt: T(7) } }), ['none', null, null]);
  assert.deepEqual(of({ files: paused(T(8), PAST), part: { resultAt: T(7) } }), ['send', 'result', 'result-A.md']);
  const elsewhere = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'baton-limit-')), 'result-A.md');
  fs.writeFileSync(elsewhere, block('paused', 'usage limit', AHEAD));
  assert.deepEqual(of({ part: { resultAt: '2099-01-01T00:00:00Z' }, args: ['--result', elsewhere] }), ['pause', 'result', 'result-A.md']);
  // `reviewing` and `waiting-start` are no result: the cut turn decides. A new one of another kind is the event's.
  for (const status of ['reviewing', 'waiting-start']) assert.deepEqual(of({ rows: [cutBy(T(6), AHEAD)], files: { 'result-A.md': [block(status), T(4)] } }), ['pause', 'transcript', null], status);
  for (const status of ['done', 'question']) assert.deepEqual(of({ rows: [cutBy(T(6), AHEAD)], files: { 'result-A.md': [block(status), T(4)] } }), ['none', null, 'result-A.md'], status);
  // Both with a reset: the one written last. A record of before the last message is over, but for a start's first minutes.
  assert.deepEqual(of({ rows: [cutBy(T(8), AHEAD)], files: paused(T(7), PAST) }), ['pause', 'transcript', 'result-A.md']);
  assert.deepEqual(of({ rows: [cutBy(T(6), PAST)], files: paused(T(7), AHEAD) }), ['pause', 'result', 'result-A.md']);
  assert.deepEqual(of({ rows: [cutBy(T(5), AHEAD)], more: { lastSentAt: T(11) } }), ['none', null, null]);
  assert.deepEqual(of({ rows: [cutBy(T(5), AHEAD)], more: { lastSentAt: T(9) } }), ['pause', 'transcript', null]);
  // Another turn after the result shows the limit is over when the session answered it, not when the app cut it or refused it.
  const after = (record) => of({ rows: [asked(T(8)), record], files: paused(T(7)) });
  assert.deepEqual(after(said(T(9))), ['send', 'went-on', 'result-A.md']);
  assert.deepEqual(after(cutBy(T(9), 'unknown')), ['pause', null, 'result-A.md']);
  assert.deepEqual(after(limit(T(9), { error: 'server_error', quotaLimits: undefined, message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: 'API Error: 529 Overloaded' }] } })), ['pause', null, 'result-A.md']);
  // One nobody answered yet shows nothing; and a reset that is this very second is past.
  assert.deepEqual(after(asked(T(9))), ['pause', null, 'result-A.md']);
  assert.deepEqual(of({ rows: [cutBy(T(6), PAST)], now: PAST }), ['send', 'transcript', null]);
  // A cut turn left no pause file: one of that name is of an earlier stop.
  assert.equal(played({ rows: [cutBy(T(6), PAST)], files: { 'pause-A.md': ['# Paused', T(4)] } }).pauseFile, null);
  // Only the step at work has a result to read.
  assert.deepEqual(of({ phase: 'steps', files: { 'result-A-replica.md': [block('paused', 'usage limit', PAST), T(7)] }, more: { closing: { phase: 'steps', steps: [{ step: 'replica', status: 'done' }, { step: 'qaMatrix', status: 'working' }] } } }), ['none', null, null]);
  // Each phase's file, the part's own not being its; and the person's step of the close has none.
  for (const [phase, name] of [['review', 'final'], ['deliver', 'deliver'], ['local-ci', 'ci'], ['steps', 'qaMatrix'], ['close', 'close'], ['close', 'after-merge']]) {
    const file = `result-A-${name}.md`;
    assert.deepEqual(of({ phase, files: { ...paused(T(9), AHEAD), [file]: [block('paused', 'usage limit', PAST), T(7)] } }), ['send', 'result', file], phase);
  }
  assert.deepEqual(of({ phase: 'steps', files: paused(T(9), AHEAD), more: { closing: { phase: 'steps', steps: [{ step: 'userReview', status: 'working' }] } } }), ['none', null, null]);
  // resumeAt with an offset, without a zone (UTC), and one that is no time.
  for (const [resumeAt, what] of [['2026-12-22T06:00:00+01:00', AHEAD], ['2026-12-22 05:00 UTC', AHEAD], ['2026-12-22T05:00', AHEAD], ['3am', null]]) assert.deepEqual([played({ files: paused(T(7), resumeAt) }).do, played({ files: paused(T(7), resumeAt) }).resumeAt], ['pause', what], resumeAt);
});

test('with no transcript, the result still decides, and --said is the reset the event or the person gives', () => {
  const none = (files, args) => { const d = played({ lost: true, files, args }); return [d.out.found, d.do, d.by]; };
  assert.deepEqual(none({ 'result-A.md': [block('paused', 'usage limit', PAST), T(7)] }, []), [false, 'send', 'result']);
  assert.deepEqual(none({}, []), [false, 'none', null]);
  assert.deepEqual(none({}, ['--said', AHEAD]), [false, 'pause', 'said']);
  assert.deepEqual(none({}, ['--said', PAST]), [false, 'send', 'said']);
  assert.deepEqual(none({}, ['--said', 'unknown']), [false, 'stop', null]);
  // A transcript found is newer than what was said.
  assert.equal(played({ args: ['--said', AHEAD] }).do, 'none');
  const l = lab({ a1: session(limit(T(5))) });
  for (const args of [['--now', 'soon'], ['--said', '3am'], ['--app-continue', '--person'], ['--result']]) assert.equal(l.run([l.state, '--part', 'A', ...args]).status, 2, args.join(' '));
});
