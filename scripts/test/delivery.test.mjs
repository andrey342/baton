import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { globToRegExp, kindOf, parseNumstat, isTestDomain, addressesIn, addedLines, growth, previousOf, sizeAlertOf } from '../delivery.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'delivery.mjs');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baton-delivery-'));
const run = (...args) => {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim() ? JSON.parse(r.stdout.trim().split(/\r?\n/).pop()) : null, err: r.stderr };
};

/** A repo with a base commit; `commit(files)` writes the files and commits them. */
function labRepo() {
  const dir = tmpDir();
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=baton test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'README.md'), '# lab\n');
  g('add', '.');
  g('commit', '-q', '-m', 'base');
  const base = g('rev-parse', 'HEAD').trim();
  const commit = (files, msg = 'work') => {
    for (const [p, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
      if (text === null) fs.rmSync(path.join(dir, p)); else fs.writeFileSync(path.join(dir, p), text);
    }
    g('add', '-A');
    g('commit', '-q', '-m', msg);
    return g('rev-parse', 'HEAD').trim();
  };
  return { dir, base, commit };
}

test('globs and kinds: detectors first, then tests, docs, else code', () => {
  assert.equal(globToRegExp('**/*.test.*').test('src/a.test.ts'), true);
  assert.equal(globToRegExp('**/*.test.*').test('a.test.ts'), true);
  assert.equal(globToRegExp('docs/**').test('docs/x/y.md'), true);
  assert.equal(globToRegExp('src/*.js').test('src/x/y.js'), false);
  assert.equal(kindOf('src/api.ts'), 'code');
  assert.equal(kindOf('tests/api.test.ts'), 'tests');
  assert.equal(kindOf('tools/detectors/no-console.mjs'), 'detectors');
  assert.equal(kindOf('rules/console.baseline.json'), 'detectors');
  assert.equal(kindOf('README.md'), 'docs');
  assert.equal(kindOf('src/App.Tests/Foo.cs'), 'tests');
  assert.equal(kindOf('lib/x.cs', { tests: ['lib/**'] }), 'tests');
});

test('parseNumstat reads binary files and renames', () => {
  const out = '3\t1\tsrc/a.js\0-\t-\timg.png\0' + '2\t0\t\0old.js\0new.js\0';
  assert.deepEqual(parseNumstat(out), [
    { path: 'src/a.js', added: 3, deleted: 1, binary: false },
    { path: 'img.png', added: 0, deleted: 0, binary: true },
    { path: 'new.js', added: 2, deleted: 0, binary: false },
  ]);
});

test('growth: more than ×1.5 or more than +200 files is an alert', () => {
  const rule = sizeAlertOf(null);
  assert.equal(growth(40, 10, rule).alert, true);
  assert.equal(growth(15, 10, rule).alert, false);
  assert.equal(growth(16, 10, rule).alert, true);
  assert.equal(growth(1300, 1100, rule).alert, false);
  assert.equal(growth(1301, 1100, rule).alert, true);
  assert.equal(growth(40, null, rule).alert, false);
  assert.equal(sizeAlertOf({ sizeAlert: null }), null);
  assert.equal(growth(400, 10, null).alert, false);
  assert.equal(sizeAlertOf({ sizeAlert: { ratio: 3 } }).files, 200);
});

test('previousOf takes the latest delivery of each repo across states', () => {
  const a = { delivery: { size: [{ at: '2026-11-01T10:00:00Z', repos: { root: { files: 5 }, backend: { files: 9 } } }] } };
  const b = { delivery: { size: [{ at: '2026-11-03T10:00:00Z', repos: { root: { files: 7 } } }] } };
  assert.deepEqual(previousOf([b, a]), { root: { at: '2026-11-03T10:00:00Z', files: 7 }, backend: { at: '2026-11-01T10:00:00Z', files: 9 } });
  assert.deepEqual(previousOf([{}, null]), {});
});

test('test domains and addresses', () => {
  assert.equal(isTestDomain('example.com'), true);
  assert.equal(isTestDomain('mail.example.com'), true);
  assert.equal(isTestDomain('qa.test'), true);
  assert.equal(isTestDomain('notexample.com'), false);
  assert.equal(isTestDomain('acme.io'), false);
  assert.deepEqual(addressesIn('mail jane.doe@acme-corp.io and dev@example.com', undefined), ['jane.doe@acme-corp.io']);
  assert.deepEqual(addressesIn('![logo](img/logo@2x.png)'), []);
  assert.deepEqual(addressesIn('ana@acme.io', ['acme.io']), []);
});

test('addedLines gives each added line its file, line and commit', () => {
  const patch = 'commit ' + 'a'.repeat(40) + '\n\ndiff --git a/x.md b/x.md\n--- a/x.md\n+++ b/x.md\n@@ -1,0 +2,2 @@\n+one\n+two\n';
  assert.deepEqual(addedLines(patch), [
    { commit: 'a'.repeat(40), file: 'x.md', line: 2, text: 'one' },
    { commit: 'a'.repeat(40), file: 'x.md', line: 3, text: 'two' },
  ]);
});

test('delivery.mjs size: a redelivery with four times the files alerts, and the entry splits the kinds', () => {
  const { dir, base, commit } = labRepo();
  commit({ 'src/a.js': 'a\n', 'tests/a.test.js': 't\n', 'docs/a.md': 'd\n', 'x.baseline.json': '{}\n' });
  const folder = tmpDir();
  const state = path.join(folder, 'state.json');
  // No earlier delivery and no scope: nothing to compare with.
  const first = run('size', '--repo', `root=${dir}@${base}`, '--state', state);
  assert.equal(first.code, 0, first.err);
  assert.equal(first.out.repos.root.files, 4);
  assert.deepEqual(Object.fromEntries(Object.entries(first.out.repos.root.kinds).map(([k, v]) => [k, v.files])), { code: 1, tests: 1, detectors: 1, docs: 1 });
  assert.equal(first.out.against.root, null);
  assert.equal(first.out.entry.at, '$now');
  fs.writeFileSync(state, JSON.stringify({ delivery: { size: [{ at: '2026-11-01T10:00:00Z', kind: 'partial', repos: { root: first.out.repos.root } }] } }));
  const more = {};
  for (let i = 0; i < 12; i += 1) more[`src/m${i}.js`] = `m${i}\n`;
  commit(more);
  const again = run('size', '--repo', `root=${dir}@${base}`, '--state', state);
  assert.equal(again.code, 1, JSON.stringify(again.out));
  assert.equal(again.out.alert, true);
  assert.equal(again.out.repos.root.files, 16);
  assert.equal(again.out.against.root.against, 'previous');
  assert.equal(again.out.against.root.ratio, 4);
  assert.ok(again.out.reasons[0].startsWith('root: 16 files'), again.out.reasons[0]);
  // The plan's scope stands in for a first delivery.
  fs.writeFileSync(state, JSON.stringify({ scope: { root: 20 } }));
  assert.equal(run('size', '--repo', `root=${dir}@${base}`, '--state', state).code, 0);
  fs.writeFileSync(state, JSON.stringify({ scope: { root: 4 } }));
  assert.equal(run('size', '--repo', `root=${dir}@${base}`, '--state', state).code, 1);
  // A profile with sizeAlert null never alerts.
  const profile = path.join(folder, 'baton.json');
  fs.writeFileSync(profile, JSON.stringify({ sizeAlert: null }));
  assert.equal(run('size', '--repo', `root=${dir}@${base}`, '--state', state, '--profile', profile).code, 0);
  assert.equal(run('size', '--repo', `root=${dir}`).code, 2);
});

test('delivery.mjs emails: an address in the diff stops, one only in the history asks for a squash', () => {
  const { dir, base, commit } = labRepo();
  commit({ 'src/a.js': 'const admin = "dev@example.com";\n' });
  const clean = run('emails', '--repo', `root=${dir}@${base}`);
  assert.equal(clean.code, 0, clean.err);
  assert.deepEqual(clean.out.hits, []);
  assert.equal(clean.out.squash, false);
  const leak = commit({ 'src/b.js': '// ask jane.doe@acme-corp.io\nexport const b = 1;\n' }, 'leak');
  const stopped = run('emails', '--repo', `root=${dir}@${base}`);
  assert.equal(stopped.code, 1);
  assert.deepEqual(stopped.out.hits, [{ repo: 'root', file: 'src/b.js', line: 1, address: 'jane.doe@acme-corp.io' }]);
  // The profile's test domains take it as test data.
  const profile = path.join(tmpDir(), 'baton.json');
  fs.writeFileSync(profile, JSON.stringify({ testDomains: ['example.com', 'acme-corp.io'] }));
  assert.equal(run('emails', '--repo', `root=${dir}@${base}`, '--profile', profile).code, 0);
  // A later commit removes it: the diff is clean, the history is not.
  commit({ 'src/b.js': 'export const b = 1;\n' }, 'fix');
  const fixed = run('emails', '--repo', `root=${dir}@${base}`);
  assert.equal(fixed.code, 0);
  assert.deepEqual(fixed.out.hits, []);
  assert.equal(fixed.out.squash, true);
  assert.deepEqual(fixed.out.history, [{ repo: 'root', commit: leak, file: 'src/b.js', address: 'jane.doe@acme-corp.io' }]);
});
