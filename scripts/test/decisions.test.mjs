import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { addRows, addFile, rowTime, HEADER, RowsError } from '../decisions.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'decisions.mjs');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baton-rows-'));
const ROW = { part: 'B', stop: 'question', decision: 'answered from the plan', why: 'The plan settles it in «Ya decidido».' };

// A table as runs of 0.4 left it, with a row to the minute.
const TABLE = `${HEADER}| 2026-12-03T13:28Z | — | proposal | table approved (revision 1) | the person's yes |
| 2026-12-03T14:00:00Z | A | done | part A done | review r1 OK |
`;

test('a row takes the clock and goes after the last one; a missing file gets the header first (L6, D-86)', () => {
  const out = addRows(TABLE, ROW, { now: '2026-12-03T15:00:00Z' });
  const lines = out.trim().split('\n');
  assert.equal(lines.at(-1), '| 2026-12-03T15:00:00Z | B | question | answered from the plan | The plan settles it in «Ya decidido». |');
  assert.equal(lines.length, 5);
  const fresh = addRows(null, [{ ...ROW, part: null }, ROW], { now: '2026-12-03T15:00:00Z' });
  assert.ok(fresh.startsWith(HEADER));
  assert.deepEqual(fresh.trim().split('\n').slice(2).map((l) => l.split(' | ')[1]), ['—', 'B']);
  // A `|` in a cell does not split it, and a new line is a space.
  const piped = addRows(TABLE, { ...ROW, why: 'a | b\nc' }, { now: '2026-12-03T15:00:00Z' });
  assert.match(piped, /\| a \\\| b c \|$/m);
});

test('a row whose clock is earlier than the latest row is refused, and nothing is written (L6, D-86)', () => {
  assert.throws(() => addRows(TABLE, ROW, { now: '2026-12-03T13:59:00Z' }), /earlier than the table's latest row \(2026-12-03T14:00:00Z\)/);
  const dir = tmpDir();
  const file = path.join(dir, 'decisions.md');
  fs.writeFileSync(file, TABLE);
  assert.throws(() => addFile(file, ROW, { now: new Date('2026-12-03T13:00:00Z') }), RowsError);
  assert.equal(fs.readFileSync(file, 'utf8'), TABLE);
  assert.deepEqual(fs.readdirSync(dir), ['decisions.md']);
  // The same second as the latest row is not earlier.
  assert.doesNotThrow(() => addRows(TABLE, ROW, { now: '2026-12-03T14:00:00Z' }));
});

test('--at: a time read from a source, placed in its order with its source named, never in the future (L6, D-86)', () => {
  const at = '2026-12-03T13:45:00Z';
  const out = addRows(TABLE, { ...ROW, source: 'get_session createdAt of local_card' }, { now: '2026-12-03T15:00:00Z', at });
  const lines = out.trim().split('\n');
  assert.equal(lines[3], '| 2026-12-03T13:45:00Z (at: get_session createdAt of local_card) | B | question | answered from the plan | The plan settles it in «Ya decidido». |');
  assert.deepEqual(lines.slice(2).map(rowTime), [Date.parse('2026-12-03T13:28:00Z'), Date.parse(at), Date.parse('2026-12-03T14:00:00Z')]);
  // Later than every row: at the end.
  assert.match(addRows(TABLE, { ...ROW, source: 'result-B.md' }, { now: '2026-12-03T15:00:00Z', at: '2026-12-03T14:30:00Z' }).trim().split('\n').at(-1), /^\| 2026-12-03T14:30:00Z \(at: result-B\.md\)/);
  // In the future, without a source, or not a time: refused.
  assert.throws(() => addRows(TABLE, { ...ROW, source: 'x' }, { now: '2026-12-03T15:00:00Z', at: '2026-12-03T15:00:01Z' }), /in the future/);
  assert.throws(() => addRows(TABLE, ROW, { now: '2026-12-03T15:00:00Z', at }), /names its "source"/);
  assert.throws(() => addRows(TABLE, { ...ROW, source: 'x' }, { now: '2026-12-03T15:00:00Z', at: 'yesterday' }), /UTC time/);
  // A source without --at is refused: the row would take the clock.
  assert.throws(() => addRows(TABLE, { ...ROW, source: 'x' }, { now: '2026-12-03T15:00:00Z' }), /goes with --at/);
});

test('a row needs its cells, and nothing else', () => {
  for (const bad of [{ ...ROW, stop: '' }, { ...ROW, decision: undefined }, { ...ROW, when: '2026-12-03T10:00:00Z' }, 'text', []]) {
    assert.throws(() => addRows(TABLE, bad, { now: '2026-12-03T15:00:00Z' }), RowsError);
  }
  assert.throws(() => addRows('# notes\n', ROW, { now: '2026-12-03T15:00:00Z' }), /no table/);
});

test('the command line: add from stdin and from an argument, with --at; a refused row exits 1', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'decisions.md');
  const one = spawnSync(process.execPath, [script, 'add', file, '-'], { input: JSON.stringify(ROW), encoding: 'utf8' });
  assert.equal(one.status, 0, one.stderr);
  assert.equal(JSON.parse(one.stdout).rows, 1);
  const two = spawnSync(process.execPath, [script, 'add', file, '--at', '2020-01-01T00:00:00Z', JSON.stringify([{ ...ROW, source: 'the file time of result-B.md' }])], { encoding: 'utf8' });
  assert.equal(two.status, 0, two.stderr);
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[2], /^\| 2020-01-01T00:00:00Z \(at: the file time of result-B\.md\) \|/);
  const before = fs.readFileSync(file, 'utf8');
  const bad = spawnSync(process.execPath, [script, 'add', file, '--at', '2099-01-01T00:00:00Z', JSON.stringify({ ...ROW, source: 'x' })], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /in the future .*; nothing was written/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.equal(spawnSync(process.execPath, [script, 'nothing'], { encoding: 'utf8' }).status, 2);
});
