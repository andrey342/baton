import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { splitBatches, checkBatches, parseInventory, checkInventory, parseRepo, cells, firstCodeSpan, unquoteGitPath, parseOnly, checkRow, parseAnnotations, auditRounds, globRe, parseSkills, skillsAsked } from '../batches.mjs';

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

/** A lab repo whose part goes on: `write` commits one more file and returns the new HEAD. */
function growingLab() {
  const { dir, base } = labRepo();
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=baton test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8' });
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
    g('add', '-A');
    g('commit', '-q', '-m', file);
    return g('rev-parse', 'HEAD').trim();
  };
  const commit = (...cmd) => { g(...cmd); g('commit', '-q', '-m', cmd.join(' ')); };
  return { dir, base, repo: `root=${dir}@${base}`, head: g('rev-parse', 'HEAD').trim(), write, commit };
}
const bare = (file) => path.basename(file);

test('a split with a part is a round of its audit: numbered from the folder, and none past --limit (D-116)', () => {
  const { repo } = growingLab();
  const folder = tmpDir();
  assert.deepEqual(run('check', folder, 'P1').out, { applies: false, part: 'P1' });
  for (const n of [1, 2, 3]) {
    const made = run('split', folder, 'P1', '--repo', repo, '--limit', '3', '--size', '3');
    assert.equal(made.code, 0, made.err);
    assert.deepEqual([bare(made.out.out), made.out.round, made.out.sizes, made.out.audit], [`batches-P1-r${n}.json`, n, [3, 1], [1, 2]]);
  }
  // The round past the limit: nothing is dealt, and it says what to do instead; nor does the same round take more.
  for (const extra of [[], ['--same-round']]) {
    const past = run('split', folder, 'P1', '--repo', repo, '--limit', '3', ...extra);
    assert.equal(past.code, 1);
    assert.deepEqual([past.out.ok, past.out.round, past.out.limit], [false, 3, 3]);
    assert.match(past.out.reasons[0], /has run its 3 rounds.*a review round that reads the fix closes it; with none left, end with status: blocked and reason: audit rounds exhausted.*--at-split --review review-P1-r<n>\.md/);
  }
  assert.deepEqual(fs.readdirSync(folder).sort(), ['batches-P1-r1.json', 'batches-P1-r2.json', 'batches-P1-r3.json']);
  // A round granted, or a replan, raises the number; another part counts its own, and the final review's files are nobody's round.
  assert.equal(run('split', folder, 'P1', '--repo', repo, '--limit', '4').out.round, 4);
  fs.writeFileSync(path.join(folder, 'batches-final-root-r7.json'), '{}');
  assert.equal(run('split', folder, 'P10', '--repo', repo, '--limit', '3').out.round, 1);
  assert.equal(run('check', folder, 'P1').out.round, 4);
  // An option of the other form is said, never dropped.
  for (const bad of [['split', '--repo', repo, '--limit', '3'], ['split', folder, 'P1', '--repo', repo, '--limit', '9', '--out', path.join(folder, 'x.json')], ['split', folder, 'P1', '--repo', repo, '--limit', '0'], ['split', folder, 'P3', '--repo', repo], ['split', folder, 'P1', '--repo', repo, '--same-round'], ['split', folder, 'P2', '--repo', repo, '--limit', '3', '--same-round'], ['check', folder, 'P1', '--review', 'review-P1-r1.md']]) assert.equal(run(...bad).code, 2, bad.join(' '));
  // With no --limit nothing would stop the rounds, so a split of a part does not go without it, and writes nothing.
  assert.match(run('split', folder, 'P3', '--repo', repo).err, /needs --limit <n>: the audit rounds of part P3.*\n.*usage/s);
  assert.equal(fs.existsSync(path.join(folder, 'batches-P3-r1.json')), false);
  // A round that cannot be read still says which one it is: the `done` needs its number.
  fs.writeFileSync(path.join(folder, 'batches-P1-r4.json'), 'not JSON');
  const broken = run('check', folder, 'P1');
  assert.deepEqual([broken.code, broken.out.round], [2, 4]);
  assert.match(broken.out.error, /is not JSON/);
});

test('split and inventory of a part say up to where its inbox goes, and leave their JSON line alone (D-116)', () => {
  const { repo } = growingLab();
  const folder = tmpDir();
  const calls = () => [run('split', folder, 'P1', '--repo', repo, '--limit', '9'), run('inventory', folder, 'P1', '--repo', repo)];
  fs.writeFileSync(path.join(folder, 'review-P1-r1.md'), reviewOf(LAB_ROWS));
  fs.writeFileSync(path.join(folder, 'inbox-P10.md'), '## 7 · 2026-12-27T10:00:00Z\nanother part\n');
  fs.writeFileSync(path.join(folder, 'inbox-P1.md'), '');
  for (const r of calls()) assert.deepEqual([r.code, r.err], [0, '']);
  fs.writeFileSync(path.join(folder, 'inbox-P1.md'), '## 1 · 2026-12-27T10:00:00Z\nbaton · part P1: a word\n## 9 · a heading of the message\n\n## 2 · 2026-12-27T11:00:00Z\nanother\n');
  for (const r of calls()) {
    assert.equal(r.code, 0);
    assert.match(r.err, /^inbox: .*inbox-P1\.md goes up to entry 2;[^\n]*\n$/);
  }
  // `check` says nothing of it.
  const checked = run('check', folder, 'P1');
  assert.deepEqual([checked.code, checked.err], [0, '']);
  // At the limit too, where the round is not dealt.
  const past = run('split', folder, 'P1', '--repo', repo, '--limit', '1');
  assert.deepEqual([past.code, /up to entry 2/.test(past.err)], [1, true]);
});

test('the names of 0.7 count as round 1, beside the new ones (D-116)', () => {
  const { repo } = growingLab();
  const folder = tmpDir();
  assert.equal(run('split', '--repo', repo, '--out', path.join(folder, 'batches-P1.json')).code, 0);
  const old = run('check', folder, 'P1');
  assert.deepEqual([old.code, old.out.round, bare(old.out.file)], [0, 1, 'batches-P1.json']);
  assert.equal(run('split', folder, 'P1', '--repo', repo, '--limit', '1').code, 1);
  assert.equal(run('split', folder, 'P1', '--repo', repo, '--limit', '3').out.round, 2);
  assert.deepEqual(auditRounds(folder, 'P1').map((r) => [r.round, bare(r.file)]), [[1, 'batches-P1.json'], [2, 'batches-P1-r2.json']]);
  assert.equal(bare(run('check', folder, 'P1').out.file), 'batches-P1-r2.json');
  // Both names of round 1: the new one is read.
  fs.copyFileSync(path.join(folder, 'batches-P1-r2.json'), path.join(folder, 'batches-P1-r1.json'));
  assert.deepEqual(auditRounds(folder, 'P1').map((r) => bare(r.file)), ['batches-P1-r1.json', 'batches-P1-r2.json']);
});

test('--same-round deals only the files a fix added, in new batches, and an earlier round is checked --at-split (D-116)', () => {
  const lab = growingLab();
  const folder = tmpDir();
  const split = (...extra) => run('split', folder, 'P1', '--repo', lab.repo, '--limit', '3', '--size', '3', ...extra);
  split();
  lab.write('src/a-new.mjs', 'export const n = 1;\n');
  const lacks = run('check', folder, 'P1');
  assert.equal(lacks.code, 1);
  assert.deepEqual(lacks.out.missing, ['root:src/a-new.mjs']);
  assert.match(lacks.out.next, /--same-round/);
  const same = split('--same-round');
  assert.equal(same.code, 0, same.err);
  assert.deepEqual([same.out.round, same.out.sizes, same.out.audit], [1, [3, 1, 1], [3]]);
  const doc = JSON.parse(fs.readFileSync(same.out.out, 'utf8'));
  assert.deepEqual(doc.batches[2].files, [f('src/a-new.mjs')]);
  assert.deepEqual(doc.batches[1].files, [f('src/c.mjs')]);
  assert.equal(run('check', folder, 'P1').code, 0);
  // Round 2, then another file: round 1 no longer adds up to HEAD, and holds up to its split.
  split();
  lab.write('later.md', 'later\n');
  const r1 = path.join(folder, 'batches-P1-r1.json');
  assert.equal(run('check', r1).code, 1);
  assert.equal(run('check', r1, '--at-split').code, 0);
  // Another base is no same round, nor a list where there was none.
  assert.equal(run('split', folder, 'P1', '--repo', `root=${lab.dir}@${lab.head}`, '--limit', '3', '--same-round').code, 2);
  const list = path.join(folder, 'only.txt');
  fs.writeFileSync(list, 'later.md\n');
  assert.equal(split('--same-round', '--only', list).code, 2);
});

const reviewOf = (rows, { skills = 'none', heads = '' } = {}) => `Verdict: OK\nModel: x\n\n### Inventory\nN_scope = ${rows.length} · N_reviewed = ${rows.length}\nSkills: ${skills}\n${heads}\n| # | Repo | File | Line | Fact |\n|---|---|---|---|---|\n${rows.map((r, n) => `| ${n + 1} | ${r} |`).join('\n')}\n\n### Criteria\n- holds\n`;
const LAB_ROWS = ['root | a.md | 3 | `three: the new line`', 'root | gone.md | — | deleted', 'root | src/b.mjs | 1 | `export const b = 1;`', 'root | src/c.mjs | 1 | `export const c = 3;`'];

test('a file added after the last round allowed holds by its row in the last review, and not without it (D-116)', () => {
  const lab = growingLab();
  const folder = tmpDir();
  run('split', folder, 'P1', '--repo', lab.repo, '--limit', '1');
  lab.write('added.md', 'added by the last fix\n');
  fs.writeFileSync(path.join(folder, 'review-P1-r1.md'), reviewOf(LAB_ROWS));
  fs.writeFileSync(path.join(folder, 'review-P1-r2.md'), reviewOf([...LAB_ROWS, 'root | added.md | 1 | `added by the last fix`']).replace(/\n/g, '\r\n'));
  assert.equal(run('check', folder, 'P1').code, 1);
  const held = run('check', folder, 'P1', '--at-split', '--review', 'review-P1-r2.md', '--limit', '1');
  assert.equal(held.code, 0, JSON.stringify(held.out));
  assert.deepEqual(held.out.added, ['root:added.md']);
  const unread = run('check', folder, 'P1', '--at-split', '--review', 'review-P1-r1.md', '--limit', '1');
  assert.equal(unread.code, 1);
  assert.match(unread.out.reasons.join(), /no row in the inventory of review-P1-r1\.md: root:added\.md/);
  // With rounds left the file is audited, not excused.
  const early = run('check', folder, 'P1', '--at-split', '--review', 'review-P1-r2.md', '--limit', '3');
  assert.equal(early.code, 1);
  assert.match(early.out.reasons[0], /round 1 of 3.*--same-round/);
  assert.equal(run('check', folder, 'P1', '--at-split', '--review', 'none.md').code, 2);
});

test('a file that a fix removes or renames has a way out with rounds left and at the last one (D-116)', () => {
  const lab = growingLab();
  const folder = tmpDir();
  lab.write('src/old.mjs', 'export const old = 1;\n');
  lab.write('src/was.mjs', 'export const was = 2;\n');
  const check = (...extra) => run('check', folder, 'P1', ...extra);
  run('split', folder, 'P1', '--repo', lab.repo, '--limit', '1');
  lab.commit('rm', '-q', 'src/old.mjs');
  const extra = check();
  assert.equal(extra.code, 1);
  assert.deepEqual([extra.out.extra, extra.out.missing], [['root:src/old.mjs'], []]);
  assert.match(extra.out.next, /--same-round.*--at-split --review/);
  // The last one: a removed file asks for no row, and the new name of a renamed one does.
  const save = (...more) => fs.writeFileSync(path.join(folder, 'review-P1-r1.md'), reviewOf([...LAB_ROWS, ...more]));
  save('root | src/was.mjs | 1 | `export const was = 2;`');
  const last = () => check('--at-split', '--review', 'review-P1-r1.md', '--limit', '1');
  assert.equal(last().code, 0);
  lab.commit('mv', 'src/was.mjs', 'src/now.mjs');
  assert.deepEqual([last().code, last().out.added], [1, ['root:src/now.mjs']]);
  save('root | src/now.mjs | 1 | `export const was = 2;`');
  assert.equal(last().code, 0);
  // With rounds left, the same round takes the old names out and deals the new one.
  const same = run('split', folder, 'P1', '--repo', lab.repo, '--limit', '3', '--same-round');
  assert.deepEqual([same.code, same.out.audit], [0, [2]]);
  assert.equal(check().code, 0);
});

test('globRe reads the globs of a profile', () => {
  const hits = (glob, ...paths) => paths.map((p) => globRe(glob).test(p));
  assert.deepEqual(hits('Templates/**', 'Templates/Mail/a.html', 'Templates/a', 'src/Templates/a', 'Templates2/a'), [true, true, false, false]);
  assert.deepEqual(hits('*.razor', 'a.razor', 'src/x/a.razor', 'a.razor.cs'), [true, true, false]);
  assert.deepEqual(hits('src/*.mjs', 'src/a.mjs', 'src/x/a.mjs', 'src/amjs'), [true, false, false]);
  assert.deepEqual(hits('**/test/*.{js,ts}', 'test/a.js', 'a/b/test/a.ts', 'test/a.css'), [true, true, false]);
  for (const folder of ['Templates', 'Templates/', '.\\Templates']) assert.deepEqual(hits(folder, 'Templates/a/b'), [true], folder);
  assert.deepEqual(hits('a(1)[x]+{.md', 'a(1)[x]+{.md', 'a1x.md'), [true, false]);
});

test('--skills reads the row\'s JSON, and the names separated by commas of a run of 0.7', () => {
  assert.deepEqual(parseSkills('a, b,', ['root']), ['a', 'b']);
  const row = [{ repo: 'root', skills: ['a'], paths: ['x/**'] }, { repo: 'root', skills: ['b'] }];
  assert.deepEqual(parseSkills(JSON.stringify(row), ['root']), row);
  assert.throws(() => parseSkills('[{ repo: root }]', ['root']), /not JSON/);
  for (const bad of [{ repo: 'root' }, { repo: 'root', skills: 'a' }, { repo: 'root', skills: ['a'], paths: 'x' }, { repo: 'other', skills: ['a'] }, null]) assert.throws(() => parseSkills(JSON.stringify([bad]), ['root']), /--skills/, JSON.stringify(bad));
});

test('skillsAsked: a skill no earlier round named is still asked for', () => {
  const inv = (skills, sha) => ({ skills, heads: sha ? { root: sha } : {} });
  const asked = (earlier, changed) => skillsAsked([{ repo: 'root', skills: ['a', 'b'] }], [f('x')], earlier, () => changed).asked;
  assert.deepEqual(asked([], []), ['a', 'b']);
  assert.deepEqual(asked([inv('a, b', '1')], []), []);
  assert.deepEqual(asked([inv('a, b', '1')], ['x']), ['a', 'b']);
  assert.deepEqual(asked([inv('a', '1')], []), ['b']); // round 1 left b out: nobody read x with it
  assert.deepEqual(asked([inv('a, b', '1'), inv('none', '2')], []), []);
  assert.deepEqual(asked([inv('a, b', '1'), inv('none', null)], []), ['a', 'b']); // the round before says no Head
  assert.deepEqual(asked([inv('a, b', '1')], null), ['a', 'b']); // its commit is not on the line
});

test('a batch of a part\'s audit is held to its own files and to the skills they match, by the call a subagent\'s part makes (D-114, D-116)', () => {
  const lab = growingLab();
  const folder = tmpDir();
  assert.equal(run('split', folder, 'P1', '--repo', lab.repo, '--limit', '3', '--size', '2').code, 0);
  const skills = JSON.stringify([{ repo: 'root', skills: ['src-review'], paths: ['src/**'] }]);
  const answer = (k, rows) => {
    fs.writeFileSync(path.join(folder, `audit-P1-r1-b${k}.md`), reviewOf(rows));
    return run('inventory', folder, 'P1', '--repo', lab.repo, '--file', `audit-P1-r1-b${k}.md`, '--batch', `${path.join(folder, 'batches-P1-r1.json')}:${k}`, '--skills', skills);
  };
  assert.equal(answer(1, LAB_ROWS.slice(0, 2)).code, 0);
  assert.equal(answer(1, LAB_ROWS.slice(0, 1)).code, 1);
  assert.deepEqual(answer(2, LAB_ROWS.slice(2)).out.skills.missing, ['src-review']);
});

test('batches.mjs inventory asks each round for the skills of what changed since the one before, and always for every file (D-116)', () => {
  const lab = growingLab();
  const folder = tmpDir();
  const skills = JSON.stringify([{ repo: 'root', skills: ['repo-review'] }, { repo: 'root', skills: ['src-review'], paths: ['src/**'] }, { repo: 'root', skills: ['mail-review'], paths: ['Templates/**'] }]);
  const save = (n, text) => fs.writeFileSync(path.join(folder, `review-P1-r${n}.md`), text);
  const inventory = (list = skills, repos = ['--repo', lab.repo]) => run('inventory', folder, 'P1', ...repos, '--skills', list);
  // Round 1: every skill whose paths match the part's diff, and not the one they do not touch.
  save(1, reviewOf(LAB_ROWS, { skills: 'repo-review' }));
  const lacks = inventory();
  assert.equal(lacks.code, 1);
  assert.deepEqual(lacks.out.skills, { wanted: ['repo-review', 'src-review'], missing: ['src-review'], notAsked: ['mail-review'] });
  save(1, reviewOf(LAB_ROWS, { skills: 'repo-review, src-review', heads: `Head: root \`${lab.head}\`\n` }));
  assert.equal(inventory().code, 0);
  // 0.7's list is asked for whole.
  assert.deepEqual(inventory('repo-review,mail-review').out.skills.missing, ['mail-review']);
  // Round 2 after a fix outside src/: that repo's own skill alone.
  const head2 = lab.write('notes.md', 'a note\n');
  const rows2 = [...LAB_ROWS, 'root | notes.md | 1 | `a note`'];
  save(2, reviewOf(rows2, { skills: 'repo-review', heads: `Head: root ${head2}\n` }));
  const second = inventory();
  assert.equal(second.code, 0, JSON.stringify(second.out));
  assert.deepEqual(second.out.skills.notAsked, ['src-review', 'mail-review']);
  // Its inventory still counts the whole diff.
  save(2, reviewOf(rows2.slice(1), { skills: 'repo-review', heads: `Head: root ${head2}\n` }));
  assert.deepEqual(inventory().out.missing, ['root:a.md']);
  assert.equal(inventory().code, 1);
  // Round 3 after a fix inside src/: its skill again; and with no Head: in round 2, all of them.
  save(2, reviewOf(rows2, { skills: 'repo-review', heads: `Head: root ${head2}\n` }));
  save(3, reviewOf(rows2, { skills: 'none' }));
  assert.deepEqual(inventory().out.skills.wanted, []);
  save(2, reviewOf(rows2, { skills: 'repo-review' }));
  assert.deepEqual(inventory().out.skills.missing, ['repo-review', 'src-review']);
  save(2, reviewOf(rows2, { skills: 'repo-review', heads: `Head: root ${head2}\n` }));
  lab.write('src/c.mjs', 'export const c = 3;\n// again\n');
  assert.deepEqual(inventory().out.skills.missing, ['repo-review', 'src-review']);
});

test('a Head line is read in the ways a reviewer writes it, and when it is not, or the round before was not whole, the reason says so (D-116)', () => {
  const heads = (line, n = 1) => { const inv = parseInventory(reviewOf(LAB_ROWS, { heads: `${line}\n` })); return n ? inv.heads : inv.lone; };
  const sha = 'abc1234def';
  for (const line of [`Head: root ${sha}`, `**Head:** root \`${sha}\``, `Head: root: ${sha}`, `Head: root (${sha})`, `Head: root @ ${sha}`, `Head: root@${sha}`, `Head: root=${sha}`, `Head: \`root\`: \`${sha}\``]) assert.deepEqual(heads(line), { root: sha }, line);
  assert.deepEqual(heads(`Head: back: ${sha} · front (1234567)`), { back: sha, front: '1234567' });
  for (const line of [`Head: ${sha}`, `Head: \`${sha}\``]) assert.deepEqual([heads(line), heads(line, 0)], [{}, sha], line);
  const lab = growingLab();
  const folder = tmpDir();
  const skills = JSON.stringify([{ repo: 'root', skills: ['src-review'], paths: ['src/**'] }]);
  const save = (n, text) => fs.writeFileSync(path.join(folder, `review-P1-r${n}.md`), text);
  const inventory = (...repos) => run('inventory', folder, 'P1', '--repo', lab.repo, ...repos, '--skills', skills);
  const head2 = lab.write('notes.md', 'a note\n');
  const rows2 = [...LAB_ROWS, 'root | notes.md | 1 | `a note`'];
  // A lone commit is the repo's in a part of one repo; with two it is nobody's.
  save(1, reviewOf(LAB_ROWS, { skills: 'src-review', heads: `Head: ${lab.head}\n` }));
  save(2, reviewOf(rows2, { heads: `Head: root ${head2}\n` }));
  assert.equal(inventory().code, 0);
  assert.deepEqual(inventory('--repo', `other=${lab.dir}@${head2}`).out.skills.missing, ['src-review']);
  // One it cannot read: every skill is asked for, and the reason names the review that lacks the line.
  save(1, reviewOf(LAB_ROWS, { skills: 'src-review', heads: `Head: folder/root ${lab.head}\n` }));
  assert.equal(inventory().code, 1);
  assert.match(inventory().out.reasons.join('\n'), /every matching skill of root is asked for, since review-P1-r1\.md has no `Head: <repo> <commit>` line that can be read/);
  save(2, reviewOf(rows2, { skills: 'src-review' }));
  assert.equal(inventory().code, 0);
  // A round that left a file out was run again: it is not the last reading of that file with the skill.
  save(1, reviewOf(LAB_ROWS.slice(0, 3), { skills: 'src-review', heads: `Head: root ${lab.head}\n` }));
  save(2, reviewOf(rows2, { heads: `Head: root ${head2}\n` }));
  assert.deepEqual([inventory().code, inventory().out.skills.missing], [1, ['src-review']]);
  assert.match(inventory().out.reasons.join('\n'), /review-P1-r1\.md names skills and does not count: its inventory leaves out a file/);
  // Any other slip has every file, and the rerun that narrows from it is sound.
  const slips = {
    'a count one short': reviewOf(LAB_ROWS).replace('N_scope = 4', 'N_scope = 3'),
    'a reviewed count one short': reviewOf(LAB_ROWS).replace('N_reviewed = 4', 'N_reviewed = 3'),
    'a row too many': reviewOf([...LAB_ROWS, 'root | aa.md | 1 | `three`']),
    'a row of another repo': reviewOf([...LAB_ROWS, 'other | a.md | 1 | `three`']),
    'a file twice': reviewOf([...LAB_ROWS, LAB_ROWS[0]]),
  };
  for (const [slip, text] of Object.entries(slips)) {
    save(1, text.replace('Skills: none\n', `Skills: src-review\nHead: root ${lab.head}\n`));
    assert.equal(run('inventory', folder, 'P1', '--repo', lab.repo, '--file', 'review-P1-r1.md').code, 1, slip);
    assert.equal(inventory().code, 0, slip);
  }
  // With a whole one before it, that one is.
  save(1, reviewOf(LAB_ROWS, { skills: 'src-review', heads: `Head: root ${lab.head}\n` }));
  save(2, reviewOf(rows2.slice(1), { skills: 'src-review', heads: `Head: root ${head2}\n` }));
  save(3, reviewOf(rows2, { heads: `Head: root ${head2}\n` }));
  assert.equal(inventory().code, 0, JSON.stringify(inventory().out));
});

test('batches.mjs inventory with two repos asks each for its own skills, from its own Head (D-116)', () => {
  const [one, two] = [growingLab(), growingLab()];
  const folder = tmpDir();
  const repos = ['--repo', one.repo, '--repo', two.repo.replace('root=', 'web=')];
  const skills = JSON.stringify([{ repo: 'root', skills: ['back-review'] }, { repo: 'web', skills: ['web-review'], paths: ['*.mjs'] }]);
  const rows = [...LAB_ROWS, ...LAB_ROWS.map((r) => r.replace('root', 'web'))];
  const save = (n, list, text) => fs.writeFileSync(path.join(folder, `review-P1-r${n}.md`), reviewOf(list, text));
  const inventory = () => run('inventory', folder, 'P1', ...repos, '--skills', skills);
  save(1, rows, { skills: 'back-review', heads: `Head: root ${one.head}\nHead: web ${two.head}\n` });
  assert.deepEqual(inventory().out.skills.missing, ['web-review']);
  save(1, rows, { skills: 'back-review, web-review', heads: `Head: root ${one.head} · web ${two.head}\n` });
  assert.equal(inventory().code, 0);
  two.write('src/c.mjs', 'export const c = 3;\n// again\n');
  save(2, rows, { skills: 'web-review' });
  const second = inventory();
  assert.equal(second.code, 0, JSON.stringify(second.out));
  assert.deepEqual(second.out.skills.notAsked, ['back-review']);
  // The round before with the line of one repo of two: the other's skills are asked for in full, whatever an older round read.
  const now = two.write('src/d.mjs', 'export const d = 4;\n');
  rows.push('web | src/d.mjs | 1 | `export const d = 4;`');
  save(1, rows, { skills: 'back-review, web-review', heads: `Head: root ${one.head}\nHead: web ${now}\n` });
  save(2, rows, { skills: 'back-review, web-review', heads: `Head: root ${one.head}\n` });
  save(3, rows, { skills: 'none' });
  assert.deepEqual([inventory().code, inventory().out.skills.missing, inventory().out.skills.notAsked], [1, ['web-review'], ['back-review']]);
});
