import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { splitBatches, checkBatches, parseInventory, checkInventory, parseRepo, cells, firstCodeSpan, unquoteGitPath, parseOnly, checkRow, parseAnnotations } from '../batches.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'batches.mjs');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baton-batches-'));
const run = (...args) => {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim() ? JSON.parse(r.stdout.trim().split(/\r?\n/).pop()) : null, err: r.stderr };
};
const f = (p, repo = 'root') => ({ repo, path: p });

/** A repo with a base commit and a second commit that adds, changes and deletes files. */
function labRepo() {
  const dir = tmpDir();
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=baton test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'keep.md'), 'unchanged\n');
  fs.writeFileSync(path.join(dir, 'gone.md'), 'to delete\n');
  fs.writeFileSync(path.join(dir, 'a.md'), 'one\ntwo\n');
  g('add', '.');
  g('commit', '-q', '-m', 'base');
  const base = g('rev-parse', 'HEAD').trim();
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'a.md'), 'one\ntwo\nthree: the new line\n');
  fs.writeFileSync(path.join(dir, 'src', 'b.mjs'), 'export const b = 1;\n// second\nexport function c() { return 2; }\n');
  fs.writeFileSync(path.join(dir, 'src', 'c.mjs'), 'export const c = 3;\n');
  fs.rmSync(path.join(dir, 'gone.md'));
  g('add', '-A');
  g('commit', '-q', '-m', 'the part');
  return { dir, base };
}

test('splitBatches deals the files in order and the batches add up to them', () => {
  const files = ['a', 'b', 'c', 'd', 'e'].map((p) => f(p));
  const batches = splitBatches(files, { size: 2 });
  assert.deepEqual(batches.map((b) => b.count), [2, 2, 1]);
  assert.equal(checkBatches(files, batches).ok, true);
  assert.throws(() => splitBatches(files, { size: 0 }));
});

test('checkBatches fails when a batch loses a file, holds one twice or one outside the diff', () => {
  const diff = ['a', 'b', 'c'].map((p) => f(p));
  const lost = checkBatches(diff, [{ files: [f('a')] }, { files: [f('c')] }]);
  assert.equal(lost.ok, false);
  assert.equal(lost.sum, 2);
  assert.equal(lost.total, 3);
  assert.deepEqual(lost.missing, ['root:b']);
  const twice = checkBatches(diff, [{ files: [f('a'), f('b')] }, { files: [f('b'), f('c')] }]);
  assert.equal(twice.ok, false);
  assert.deepEqual(twice.duplicate, ['root:b']);
  assert.equal(twice.sum, 4);
  const outside = checkBatches(diff, [{ files: [f('a'), f('b'), f('c'), f('z')] }]);
  assert.deepEqual(outside.extra, ['root:z']);
  // Another repo's file of the same path is another file.
  assert.equal(checkBatches([f('a'), f('a', 'backend')], [{ files: [f('a'), f('a', 'backend')] }]).ok, true);
});

test('parseRepo takes the commit after the last @ and keeps a Windows path', () => {
  assert.deepEqual(parseRepo('root=C:/x/y@abc'), { name: 'root', path: 'C:/x/y', ref: 'abc' });
  assert.deepEqual(parseRepo('root=C:/x/y', { needRef: false }), { name: 'root', path: 'C:/x/y', ref: null });
  assert.throws(() => parseRepo('root=C:/x/y'));
  assert.throws(() => parseRepo('C:/x/y@abc'));
});

test('batches.mjs check fails when a batch of the written file loses a file', () => {
  const { dir, base } = labRepo();
  const out = path.join(tmpDir(), 'batches-7.json');
  const made = run('split', '--repo', `root=${dir}@${base}`, '--size', '2', '--out', out);
  assert.equal(made.code, 0, made.err);
  assert.equal(made.out.total, 4); // a.md, gone.md, src/b.mjs, src/c.mjs
  assert.deepEqual(made.out.sizes, [2, 2]);
  assert.equal(run('check', out).code, 0);
  const doc = JSON.parse(fs.readFileSync(out, 'utf8'));
  doc.batches[1].files.pop();
  fs.writeFileSync(out, JSON.stringify(doc));
  const lost = run('check', out);
  assert.equal(lost.code, 1);
  assert.equal(lost.out.sum, 3);
  assert.equal(lost.out.total, 4);
  assert.equal(lost.out.missing.length, 1);
  // No batches file: nothing to check.
  const none = run('check', path.join(tmpDir(), 'batches-x.json'));
  assert.equal(none.code, 0);
  assert.equal(none.out.applies, false);
});

const INVENTORY_OK = (n = 4, extraRow = '') => `Verdict: OK
Model: claude-opus-5-5

### Inventory
N_scope = ${n} · N_reviewed = ${n}
Skills: repo-review, other

| # | Repo | File | Line | Fact |
|---|---|---|---|---|
| 1 | root | \`a.md\` | 3 | adds \`three: the new line\` |
| 2 | root | gone.md | — | deleted |
| 3 | root | src/b.mjs | 3 | \`export function c() { return 2; }\` |
| 4 | root | src/c.mjs | 1 | \`export const c = 3;\` |
${extraRow}
### Criteria
- holds

### Gates
- 0
`;

test('parseInventory reads the counts, the skills line and the rows', () => {
  const inv = parseInventory(INVENTORY_OK());
  assert.equal(inv.found, true);
  assert.equal(inv.scope, 4);
  assert.equal(inv.reviewed, 4);
  assert.equal(inv.skills, 'repo-review, other');
  assert.equal(inv.rows.length, 4);
  assert.deepEqual(inv.rows[0], { n: 1, repo: 'root', path: 'a.md', line: 3, fact: 'adds `three: the new line`', quote: 'three: the new line' });
  assert.equal(inv.rows[1].line, null);
  assert.equal(parseInventory('Verdict: OK\nModel: x\n\n### Criteria\n').found, false);
  // A heading quoted inside a fence is not the section.
  assert.equal(parseInventory('Verdict: OK\n```\n### Inventory\n```\n### Criteria\n').found, false);
});

test('checkInventory counts the rows itself, not the header', () => {
  const diff = ['a.md', 'gone.md', 'src/b.mjs', 'src/c.mjs'].map((p) => f(p));
  const readAtHead = () => null;
  // The header says 4 = 4, but a row is missing.
  const short = INVENTORY_OK().replace(/\| 4 \| root \| src\/c\.mjs.*\n/, '');
  const r = checkInventory(parseInventory(short), diff, { readAtHead, sample: 0 });
  assert.equal(r.ok, false);
  assert.equal(r.rows, 3);
  assert.deepEqual(r.missing, ['root:src/c.mjs']);
  assert.ok(r.reasons.some((x) => x.includes('N_reviewed is 4')));
  const none = checkInventory(parseInventory('Verdict: OK\n\n### Criteria\n'), diff, { readAtHead });
  assert.equal(none.ok, false);
  assert.deepEqual(none.reasons, ['no `### Inventory` section']);
  const skills = checkInventory(parseInventory(INVENTORY_OK()), diff, { readAtHead, sample: 0, skills: ['repo-review', 'msg-back-review'] });
  assert.deepEqual(skills.skills.missing, ['msg-back-review']);
});

test('batches.mjs inventory takes a whole inventory and refuses one without it or with a fact that is not there', () => {
  const { dir, base } = labRepo();
  const runFolder = tmpDir();
  fs.writeFileSync(path.join(runFolder, 'reviewer.md'), 'Open with ### Inventory\n');
  fs.writeFileSync(path.join(runFolder, 'review-7-r1.md'), 'Verdict: NO\nModel: x\n\n### Criteria\n');
  fs.writeFileSync(path.join(runFolder, 'review-7-r2.md'), INVENTORY_OK());
  const repo = `root=${dir}@${base}`;
  // The last round, every row checked.
  const good = run('inventory', runFolder, '7', '--repo', repo, '--sample', '4', '--skills', 'repo-review');
  assert.equal(good.code, 0, JSON.stringify(good.out));
  assert.equal(good.out.file, 'review-7-r2.md');
  assert.equal(good.out.checked.length, 4);
  // The first round has no inventory.
  const r1 = run('inventory', runFolder, '7', '--repo', repo, '--file', 'review-7-r1.md');
  assert.equal(r1.code, 1);
  assert.deepEqual(r1.out.reasons, ['no `### Inventory` section']);
  // A fact that is not on its line.
  fs.writeFileSync(path.join(runFolder, 'review-7-r3.md'), INVENTORY_OK().replace('`export const c = 3;`', '`export const c = 4;`'));
  const wrong = run('inventory', runFolder, '7', '--repo', repo, '--sample', '4');
  assert.equal(wrong.code, 1);
  assert.ok(wrong.out.reasons.some((x) => x.startsWith('row 4:')), JSON.stringify(wrong.out));
  // Two rows at random, the same two for the same seed.
  const a = run('inventory', runFolder, '7', '--repo', repo, '--file', 'review-7-r2.md', '--seed', '5');
  const b = run('inventory', runFolder, '7', '--repo', repo, '--file', 'review-7-r2.md', '--seed', '5');
  assert.equal(a.out.checked.length, 2);
  assert.deepEqual(a.out.checked, b.out.checked);
  // A run launched before 0.4: its reviewer asks for no inventory.
  fs.writeFileSync(path.join(runFolder, 'reviewer.md'), 'no such section\n');
  const old = run('inventory', runFolder, '7', '--repo', repo);
  assert.equal(old.code, 0);
  assert.equal(old.out.applies, false);
  // No review at all: it cannot check.
  assert.equal(run('inventory', tmpDir(), '7', '--repo', repo).code, 2);
});

test('cells keeps a | inside a code span or escaped as \\|, and firstCodeSpan reads double backticks', () => {
  assert.deepEqual(cells('| 1 | root | a.mjs | 2 | `x || y` |'), ['1', 'root', 'a.mjs', '2', '`x || y`']);
  assert.deepEqual(cells('| 1 | root | a.mjs | 2 | x \\|\\| y |'), ['1', 'root', 'a.mjs', '2', 'x || y']);
  assert.deepEqual(cells('| 1 | root | a.mjs | 2 | `a\\|b` |'), ['1', 'root', 'a.mjs', '2', '`a|b`']);
  assert.equal(firstCodeSpan('quotes `` say `hi` `` here'), 'say `hi`');
  assert.equal(firstCodeSpan('no quote'), null);
});

test('batches.mjs inventory takes facts whose lines hold |, and a table copied inside a fence', () => {
  const dir = tmpDir();
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=baton test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'keep.md'), 'unchanged\n');
  g('add', '.');
  g('commit', '-q', '-m', 'base');
  const base = g('rev-parse', 'HEAD').trim();
  fs.writeFileSync(path.join(dir, 'or.mjs'), 'export const a = 1;\nconst words = String(e.stderr || e.message);\n');
  fs.writeFileSync(path.join(dir, 're.mjs'), 'const RE = /^(a|b)$/;\n');
  fs.writeFileSync(path.join(dir, 'table.md'), '# T\n\n| x | y |\n|---|---|\n| one | two |\n');
  fs.writeFileSync(path.join(dir, 'esc.md'), '# E\n\n| --mode | a \\| b |\n');
  g('add', '-A');
  g('commit', '-q', '-m', 'the part');
  const runFolder = tmpDir();
  fs.writeFileSync(path.join(runFolder, 'reviewer.md'), 'Open with ### Inventory\n');
  const rows = [
    '| 1 | root | or.mjs | 2 | `const words = String(e.stderr || e.message);` |',
    '| 2 | root | re.mjs | 1 | the regex `/^(a|b)$/` |',
    '| 3 | root | table.md | 5 | x \\| y: `\\| one \\| two \\|` |',
    // A line that holds `\|` itself, quoted as the file has it.
    '| 4 | root | esc.md | 3 | `| --mode | a \\| b |` |',
  ];
  const review = (fence) => `Verdict: OK\nModel: x\n\n### Inventory\n${fence ? '```text\n' : ''}N_scope = 4 · N_reviewed = 4\nSkills: repo-review\n\n| # | Repo | File | Line | Fact |\n|---|---|---|---|---|\n${rows.join('\n')}\n${fence ? '```\n' : ''}\n### Criteria\n- holds\n`;
  fs.writeFileSync(path.join(runFolder, 'review-7-r1.md'), review(false));
  fs.writeFileSync(path.join(runFolder, 'review-7-r2.md'), review(true));
  const repo = `root=${dir}@${base}`;
  for (const file of ['review-7-r1.md', 'review-7-r2.md']) {
    const r = run('inventory', runFolder, '7', '--repo', repo, '--file', file, '--sample', '4');
    assert.equal(r.code, 0, `${file}: ${JSON.stringify(r.out)}`);
    assert.equal(r.out.checked.length, 4);
  }
});

test('batches.mjs inventory takes an empty file with — and empty, and refuses empty on a file that is not', () => {
  const dir = tmpDir();
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=baton test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'keep.md'), 'unchanged\n');
  g('add', '.');
  g('commit', '-q', '-m', 'base');
  const base = g('rev-parse', 'HEAD').trim();
  fs.writeFileSync(path.join(dir, 'empty.py'), '');
  fs.writeFileSync(path.join(dir, 'full.py'), 'x = 1\n');
  g('add', '-A');
  g('commit', '-q', '-m', 'the part');
  const runFolder = tmpDir();
  fs.writeFileSync(path.join(runFolder, 'reviewer.md'), 'Open with ### Inventory\n');
  const review = (fullRow) => `Verdict: OK\nModel: x\n\n### Inventory\nN_scope = 2 · N_reviewed = 2\nSkills: none\n\n| # | Repo | File | Line | Fact |\n|---|---|---|---|---|\n| 1 | root | empty.py | — | empty |\n${fullRow}\n\n### Criteria\n- holds\n`;
  fs.writeFileSync(path.join(runFolder, 'review-7-r1.md'), review('| 2 | root | full.py | 1 | `x = 1` |'));
  fs.writeFileSync(path.join(runFolder, 'review-7-r2.md'), review('| 2 | root | full.py | — | empty |'));
  const repo = `root=${dir}@${base}`;
  const good = run('inventory', runFolder, '7', '--repo', repo, '--file', 'review-7-r1.md', '--sample', '2');
  assert.equal(good.code, 0, JSON.stringify(good.out));
  const bad = run('inventory', runFolder, '7', '--repo', repo, '--file', 'review-7-r2.md', '--sample', '2');
  assert.equal(bad.code, 1);
  assert.ok(bad.out.reasons.some((x) => x.startsWith('row 2:') && x.includes('not empty')), JSON.stringify(bad.out));
});

test('batches.mjs split keeps the repo path absolute, so check works from another folder', () => {
  const { dir, base } = labRepo();
  const out = path.join(tmpDir(), 'batches-7.json');
  const made = spawnSync(process.execPath, [script, 'split', '--repo', `root=.@${base}`, '--out', out], { encoding: 'utf8', cwd: dir });
  assert.equal(made.status, 0, made.stderr);
  const doc = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.ok(path.isAbsolute(doc.repos.root.path), doc.repos.root.path);
  const checked = spawnSync(process.execPath, [script, 'check', out], { encoding: 'utf8', cwd: tmpDir() });
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
});

test('check --at-split holds the batches to the diff at the head they were dealt at, so a fix that adds a file after the split passes (critic-8-r2 F-01)', () => {
  const { dir, base } = labRepo();
  const out = path.join(tmpDir(), 'batches-final-root-r1.json');
  assert.equal(run('split', '--repo', `root=${dir}@${base}`, '--out', out).code, 0);
  // The round's fix adds a test file the split never saw.
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'tests', 'x.test.js'), 'test\n');
  execFileSync('git', ['-C', dir, '-c', 'user.name=baton test', '-c', 'user.email=test@example.com', 'add', '-A'], { encoding: 'utf8' });
  execFileSync('git', ['-C', dir, '-c', 'user.name=baton test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'fix'], { encoding: 'utf8' });
  const now = run('check', out);
  assert.equal(now.code, 1);
  assert.ok(now.out.reasons.some((r) => r.includes('tests/x.test.js')), JSON.stringify(now.out));
  const atSplit = run('check', out, '--at-split');
  assert.equal(atSplit.code, 0, JSON.stringify(atSplit.out));
  assert.equal(atSplit.out.atSplit, true);
  assert.equal(atSplit.out.total, 4);
  // A batch that lost a file of the split still fails it; a file without its head cannot apply.
  const doc = JSON.parse(fs.readFileSync(out, 'utf8'));
  doc.batches[0].files.pop();
  fs.writeFileSync(out, JSON.stringify(doc));
  assert.equal(run('check', out, '--at-split').code, 1);
  delete doc.repos.root.head;
  fs.writeFileSync(out, JSON.stringify(doc));
  assert.equal(run('check', out, '--at-split').code, 2);
});

test('a — row is read with its backticks off, and binary is checked against the file (review-7-r4 F-01)', () => {
  const at = { 'e.py': '', 'full.py': 'x = 1\n', 'img.png': 'PNG\0\0data', 'text.txt': 'plain text\n' };
  const readAtHead = (repo, p) => (p in at ? at[p] : null);
  const row = (p, fact) => ({ n: 1, repo: 'root', path: p, line: null, fact, quote: null });
  assert.equal(checkRow(row('e.py', '`empty`'), readAtHead).ok, true);
  assert.equal(checkRow(row('full.py', '`empty`'), readAtHead).ok, false);
  assert.equal(checkRow(row('img.png', 'binary'), readAtHead).ok, true);
  assert.equal(checkRow(row('img.png', '`binary`'), readAtHead).ok, true);
  const text = checkRow(row('text.txt', '`binary`'), readAtHead);
  assert.equal(text.ok, false);
  assert.match(text.why, /text at HEAD/);
});

test('a path git printed quoted with octal escapes is read back (critic-7-r2 F-01)', () => {
  assert.equal(unquoteGitPath('"docs/caf\\303\\251.md"'), 'docs/café.md');
  assert.equal(unquoteGitPath('"a\\"b\\\\c\\tz"'), 'a"b\\c\tz');
  assert.equal(unquoteGitPath('docs/café.md'), 'docs/café.md');
  assert.equal(unquoteGitPath('"not \\q git"'), '"not \\q git"');
  const inv = parseInventory('Verdict: OK\nModel: x\n\n### Inventory\nN_scope = 1 · N_reviewed = 1\nSkills: none\n\n| # | Repo | File | Line | Fact |\n|---|---|---|---|---|\n| 1 | root | "docs/caf\\303\\251.md" | 1 | `# Café` |\n');
  assert.equal(inv.rows[0].path, 'docs/café.md');
  const ok = checkInventory(inv, [f('docs/café.md')], { readAtHead: () => '# Café\n', sample: 1 });
  assert.equal(ok.ok, true, JSON.stringify(ok));
});

test('parseOnly reads one path per line, with the repo when there are several', () => {
  assert.deepEqual(parseOnly('src/a.mjs\n\n# note\nb.md\r\n', ['root']), ['root:b.md', 'root:src/a.mjs']);
  assert.deepEqual(parseOnly('backend:src/a.cs\nroot:docs/x.md\n', ['root', 'backend']), ['backend:src/a.cs', 'root:docs/x.md']);
  assert.throws(() => parseOnly('src/a.cs\n', ['root', 'backend']));
  // The final review's call: one repo per split, with its own bare list (review r1 of part 8, F-02).
  assert.deepEqual(parseOnly('docs/x.md\nroot:src/y.mjs\n', ['root']), ['root:docs/x.md', 'root:src/y.mjs']);
  assert.deepEqual(parseOnly('src/a.cs\n', ['backend']), ['backend:src/a.cs']);
});

test('split --only deals only the listed files, check holds the batches to that list, and inventory --batch takes a batch as the scope', () => {
  const { dir, base } = labRepo();
  const folder = tmpDir();
  const list = path.join(folder, 'only.txt');
  fs.writeFileSync(list, 'src/b.mjs\na.md\n');
  const out = path.join(folder, 'batches-final-root-r2.json');
  const made = run('split', '--repo', `root=${dir}@${base}`, '--only', list, '--out', out);
  assert.equal(made.code, 0, made.err);
  assert.equal(made.out.total, 2);
  const doc = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepEqual(doc.only, ['root:a.md', 'root:src/b.mjs']);
  const checked = run('check', out);
  assert.equal(checked.code, 0, JSON.stringify(checked.out));
  assert.equal(checked.out.total, 2);
  // A batch that lost a listed file fails, though the diff has more files than the list.
  doc.batches[0].files.pop();
  fs.writeFileSync(out, JSON.stringify(doc));
  assert.equal(run('check', out).code, 1);
  // A listed file the diff does not have fails the split.
  fs.writeFileSync(list, 'keep.md\n');
  const absent = run('split', '--repo', `root=${dir}@${base}`, '--only', list);
  assert.equal(absent.code, 1);
  assert.ok(absent.out.reasons.some((r) => r.includes('root:keep.md')), JSON.stringify(absent.out));
  // inventory --batch: an auditor's inventory of its batch alone holds.
  fs.writeFileSync(list, 'src/b.mjs\na.md\n');
  const whole = path.join(folder, 'batches-final-root-r1.json');
  assert.equal(run('split', '--repo', `root=${dir}@${base}`, '--size', '2', '--out', whole).code, 0);
  const runFolder = tmpDir();
  fs.writeFileSync(path.join(runFolder, 'reviewer.md'), 'Open with ### Inventory\n');
  fs.writeFileSync(path.join(runFolder, 'final-root-r1-b1.md'), 'Verdict: OK\nModel: x\n\n### Inventory\nN_scope = 2 · N_reviewed = 2\nSkills: none\n\n| # | Repo | File | Line | Fact |\n|---|---|---|---|---|\n| 1 | root | a.md | 3 | `three: the new line` |\n| 2 | root | gone.md | — | deleted |\n\n### Criteria\n- holds\n');
  const b1 = run('inventory', runFolder, 'final', '--repo', `root=${dir}@${base}`, '--file', 'final-root-r1-b1.md', '--batch', `${whole}:1`, '--sample', '2');
  assert.equal(b1.code, 0, JSON.stringify(b1.out));
  assert.equal(b1.out.diff, 2);
  const b2 = run('inventory', runFolder, 'final', '--repo', `root=${dir}@${base}`, '--file', 'final-root-r1-b1.md', '--batch', `${whole}:2`);
  assert.equal(b2.code, 1);
  assert.equal(run('inventory', runFolder, 'final', '--repo', `root=${dir}@${base}`, '--file', 'final-root-r1-b1.md', '--batch', `${whole}:9`).code, 2);
});

test('parseAnnotations reads each file of the annotations line, with its repo when there are several (L8, D-98)', () => {
  const one = 'status: done\nannotations: `docs/qa.md` ← out/e2e.trx, out/load.log; README.md <- report.html\nreviewedHead: abc\n';
  assert.deepEqual(parseAnnotations(one, ['root']), ['root:docs/qa.md', 'root:README.md']);
  const two = 'annotations: root:docs/qa.md ← out/e2e.trx; backend:`README.md` ← report.html';
  assert.deepEqual(parseAnnotations(two, ['root', 'backend']), ['root:docs/qa.md', 'backend:README.md']);
  // With several repos a file must name its repo.
  assert.throws(() => parseAnnotations('annotations: docs/qa.md ← x', ['root', 'backend']), /names no repo/);
  assert.deepEqual(parseAnnotations('status: done\n', ['root']), []);
  assert.deepEqual(parseAnnotations('annotations: none', ['root']), []);
  // A path written with `\` (Windows) is read as git writes it, with `/`, with or without its repo.
  assert.deepEqual(parseAnnotations('annotations: docs\\qa.md ← out\\e2e.trx', ['root']), ['root:docs/qa.md']);
  assert.deepEqual(parseAnnotations('annotations: backend:`docs\\qa.md` ← x', ['root', 'backend']), ['backend:docs/qa.md']);
});

/** The lab of labRepo, with the last round's review and a result; returns what the tests need. */
function annotatedLab({ reviewedToo } = {}) {
  const { dir, base } = labRepo();
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=baton test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8' });
  const commit = (files, msg) => {
    for (const [p, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
      fs.writeFileSync(path.join(dir, p), text);
    }
    g('add', '-A');
    g('commit', '-q', '-m', msg);
  };
  // A file the last round had in its diff, and its inventory no row for.
  if (reviewedToo) commit(reviewedToo, 'a file of the part, before the last round');
  const reviewed = g('rev-parse', 'HEAD').trim();
  const runFolder = tmpDir();
  fs.writeFileSync(path.join(runFolder, 'reviewer.md'), 'Open with ### Inventory\n');
  fs.writeFileSync(path.join(runFolder, 'review-9-r2.md'), INVENTORY_OK());
  const result = (annotations) => fs.writeFileSync(path.join(runFolder, 'result-9.md'), `\`\`\`baton-result\nstatus: done\npart: 9\nannotations: ${annotations}\nreviewedHead: ${reviewed}\n\`\`\`\n`);
  const inv = (...extra) => run('inventory', runFolder, '9', '--repo', `root=${dir}@${base}`, '--sample', '4', ...extra);
  return { dir, base, reviewed, runFolder, result, commit, inv };
}

test('inventory --after takes a commit after the last round that only touches the annotated files, an added one included, with the rows read at reviewedHead (L8, D-98)', () => {
  const lab = annotatedLab();
  // The annotation rewrites a.md's line 3, which row 1 quotes, and adds a results file.
  lab.commit({ 'a.md': 'one\ntwo\nthree: 412 passed, 0 failed\n', 'docs/qa-results.md': '412 passed\n' }, 'annotate the repetitions');
  lab.result('a.md ← out/e2e.trx; `docs/qa-results.md` ← out/e2e.trx');
  // Without --after the commit after the round fails: a.md's row read at HEAD, and a file with no row.
  const before = lab.inv();
  assert.equal(before.code, 1);
  assert.ok(before.out.reasons.some((r) => r.startsWith('row 1:')), JSON.stringify(before.out));
  assert.ok(before.out.missing.includes('root:docs/qa-results.md'), JSON.stringify(before.out));
  // With --after it holds: every changed file is annotated, the new one is not missing, row 1 is read where the round read it.
  const good = lab.inv('--after', lab.reviewed);
  assert.equal(good.code, 0, JSON.stringify(good.out));
  assert.deepEqual(good.out.after.changed, ['root:a.md', 'root:docs/qa-results.md']);
  assert.deepEqual(good.out.after.unannotated, []);
  assert.equal(good.out.checked.length, 4);
  assert.ok(good.out.checked.every((c) => c.ok), JSON.stringify(good.out.checked));
  // The same with <repo>=<sha>.
  assert.equal(lab.inv('--after', `root=${lab.reviewed}`).code, 0);
});

test('inventory --after refuses a commit after the last round that edits an inventoried file not annotated, or adds another file (L8, D-98)', () => {
  const edited = annotatedLab();
  edited.commit({ 'a.md': 'one\ntwo\nthree: 412 passed\n', 'src/b.mjs': 'export const b = 2;\n// second\nexport function c() { return 2; }\n' }, 'annotate, and change code');
  edited.result('a.md ← out/e2e.trx');
  const e = edited.inv('--after', edited.reviewed);
  assert.equal(e.code, 1);
  assert.deepEqual(e.out.after.unannotated, ['root:src/b.mjs']);
  assert.ok(e.out.reasons.some((r) => r.includes('not in annotations: root:src/b.mjs')), JSON.stringify(e.out));
  const added = annotatedLab();
  added.commit({ 'docs/qa-results.md': '412 passed\n', 'src/d.mjs': 'export const d = 4;\n' }, 'annotate, and add a file');
  added.result('docs/qa-results.md ← out/e2e.trx');
  const a = added.inv('--after', added.reviewed);
  assert.equal(a.code, 1);
  assert.deepEqual(a.out.after.unannotated, ['root:src/d.mjs']);
  // The unannotated new file is also a file of the part with no row.
  assert.ok(a.out.missing.includes('root:src/d.mjs'), JSON.stringify(a.out));
  // No annotations line at all: every file changed after the round is unannotated.
  added.result('none');
  assert.deepEqual(added.inv('--after', added.reviewed).out.after.unannotated, ['root:docs/qa-results.md', 'root:src/d.mjs']);
});

test('inventory --after still wants a row for a file the last round had in its diff, annotated or not, and refuses an annotated repo with no --after (L8, D-98)', () => {
  // The part wrote docs/qa-results.md before its last round, whose inventory has no row for it; the annotations then fill it.
  const lab = annotatedLab({ reviewedToo: { 'docs/qa-results.md': 'pending\n' } });
  lab.commit({ 'docs/qa-results.md': '412 passed\n' }, 'annotate the repetitions');
  lab.result('docs/qa-results.md ← out/e2e.trx');
  const r = lab.inv('--after', lab.reviewed);
  assert.equal(r.code, 1);
  assert.deepEqual(r.out.after.unannotated, []);
  assert.ok(r.out.missing.includes('root:docs/qa-results.md'), JSON.stringify(r.out));
  // Annotated with no change after the round, it is still missing.
  const still = annotatedLab({ reviewedToo: { 'docs/qa-results.md': 'pending\n' } });
  still.result('docs/qa-results.md ← out/e2e.trx');
  assert.ok(still.inv('--after', still.reviewed).out.missing.includes('root:docs/qa-results.md'));
  // Two repos, the annotations name one that --after does not give.
  const two = annotatedLab();
  two.commit({ 'docs/qa-results.md': '412 passed\n' }, 'annotate the repetitions');
  two.result('root:docs/qa-results.md ← out/e2e.trx; other:docs/qa-results.md ← out/e2e.trx');
  const t = run('inventory', two.runFolder, '9', '--repo', `root=${two.dir}@${two.base}`, '--repo', `other=${two.dir}@${two.base}`, '--sample', '4', '--after', `root=${two.reviewed}`);
  assert.equal(t.code, 1);
  assert.ok(t.out.reasons.some((x) => x === 'annotated in a repo with no --after: other:docs/qa-results.md'), JSON.stringify(t.out));
  // And that repo's annotated file is not taken out of its diff: it is a file with no row.
  assert.ok(t.out.missing.includes('other:docs/qa-results.md'), JSON.stringify(t.out));
  assert.ok(!t.out.missing.includes('root:docs/qa-results.md'), JSON.stringify(t.out));
});

test('inventory --after refuses a commit that is not on the part\'s line, and a bare sha with several repos (L8, D-98)', () => {
  const lab = annotatedLab();
  lab.result('none');
  // A reviewedHead that is not a commit after the part's start, on HEAD's line, is refused.
  const notOnLine = lab.inv('--after', '0000000000000000000000000000000000000000');
  assert.equal(notOnLine.code, 1);
  assert.ok(notOnLine.out.reasons.some((r) => r.includes('is not at or after the part\'s start')), JSON.stringify(notOnLine.out));
  // A sha that does not hold is not read: the rows at random are read at HEAD, where they hold.
  assert.ok(!notOnLine.out.reasons.some((r) => r.startsWith('row ')), JSON.stringify(notOnLine.out));
  // A commit after the start on another line, not HEAD or an ancestor of it, is refused too.
  const g = (...a) => execFileSync('git', ['-C', lab.dir, '-c', 'user.name=baton test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8' }).trim();
  g('switch', '-q', '-c', 'side');
  lab.commit({ 'side.md': 'side\n' }, 'a commit on another line');
  const side = g('rev-parse', 'HEAD');
  g('switch', '-q', '-');
  const offLine = lab.inv('--after', side);
  assert.equal(offLine.code, 1);
  assert.ok(offLine.out.reasons.some((r) => r.includes('is not HEAD or an ancestor of it')), JSON.stringify(offLine.out));
  // --after does not go with --batch, and needs its commit.
  const withBatch = lab.inv('--after', lab.reviewed, '--batch', 'batches.json:1');
  assert.equal(withBatch.code, 2);
  assert.match(withBatch.out.error, /--after and --batch do not go together/);
  const noSha = lab.inv('--after', 'root=');
  assert.equal(noSha.code, 2);
  assert.match(noSha.out.error, /the commit is missing/);
  const two = run('inventory', lab.runFolder, '9', '--repo', `root=${lab.dir}@${lab.base}`, '--repo', `other=${lab.dir}@${lab.base}`, '--after', lab.reviewed);
  assert.equal(two.code, 2);
  assert.match(two.out.error, /with several repos write it <repo>=<sha>/);
  assert.equal(run('inventory', lab.runFolder, '9', '--repo', `root=${lab.dir}@${lab.base}`, '--after', `nope=${lab.reviewed}`).code, 2);
});
