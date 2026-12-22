// What baton publishes names no folder of the machine (0.7.0, D-111). Every home folder here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { cleanText, rootsOf } from '../clean.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'clean.mjs');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'baton-clean-'));
const HOME = 'C:\\Users\\Jo Doe';
const clean = (text, o = {}) => cleanText(text, { roots: [`${HOME}\\src\\shop`], home: [HOME], ...o }).text;

test('a path of the machine in every form a tool prints it: from the checkout, or with ~', () => {
  const cases = {
    'C:\\Users\\Jo Doe\\src\\shop\\api\\a.js:12': 'api/a.js:12',
    '`git -C C:/Users/Jo Doe/src/shop switch main`': '`git -C . switch main`',
    '/c/users/jo doe/src/shop/api': 'api',
    '"c:\\\\USERS\\\\jo doe\\\\src\\\\shop\\\\x.md"': '"x.md"',
    'it is in C:\\Users\\Jo Doe\\src\\shop.': 'it is in ./.',
    'C:/Users/Jo Doe/src/shop-old/x': '~/src/shop-old/x',
    '[a](C:/Users/Jo%20Doe/x.md)': '[a](~/x.md)',
    '-v /mnt/c/Users/Jo Doe/x:/y': '-v ~/x:/y',
    '-I/c/Users/Jo Doe/x': '-I~/x',
    '-IC:/Users/Jo Doe/inc': '-I~/inc',
    '-LC:\\Users\\ana\\lib': '-L~/lib',
    '-IC:/Users/Jo Doe/src/shop/inc': '-Iinc',
    // Docker Desktop's.
    '/run/desktop/mnt/host/c/Users/Jo Doe/x': '~/x',
    '/host_mnt/c/Users/ana/x': '~/x',
    '-v /host_mnt/c/Users/Jo Doe/src/shop:/app': '-v .:/app',
    '-v/c/Users/Jo Doe/src/shop:/app': '-v.:/app',
    // As a share of the machine, or of WSL, whose account is another one.
    '\\\\localhost\\C$\\Users\\Jo Doe\\src\\shop\\a.js': 'a.js',
    '//DESK-1/c$/Users/Jo Doe/x': '~/x',
    '\\\\wsl.localhost\\Ubuntu\\home\\jo\\x': '~/x',
    '"\\\\\\\\wsl$\\\\Debian\\\\home\\\\jo\\\\x"': '"~/x"',
    '\\\\wsl.localhost\\Ubuntu\\mnt\\c\\Users\\Jo Doe\\x': '~/x',
    'vscode://file/C:/Users/Jo Doe/x': 'vscode://file/~/x',
    'C%3A%5CUsers%5CJo%20Doe%5Cx': '~/x',
    '~/.claude/projects/C--Users-Jo-Doe-src-shop/x.jsonl': '~/.claude/projects/~-src-shop/x.jsonl',
    // The short name Windows gives it, and another account.
    'C:\\Users\\JODOE~1\\AppData\\Local\\Temp': '~/AppData/Local/Temp',
    'D:/Users/ana/x': '~/x',
    'C:\\Documents and Settings\\ana\\x': '~/x',
    // A table's cell keeps its escaped bar.
    '| C:\\Users\\Jo Doe\\x \\| y |': '| ~/x \\| y |',
    '| C:\\Users\\Jo Doe\\| y |': '| ~\\| y |',
  };
  for (const [from, to] of Object.entries(cases)) {
    assert.equal(clean(from), to, from);
    assert.equal(clean(to), to, `twice: ${from}`);
  }
  const kept = ['C:/Users/Public/x', 'C:/Users/<name>/x', 'C:\\Users\\%USERNAME%\\x', 'C:/Program Files/nodejs', 'GET /users/42', 'https://example.test/c/users/y', 'C:/Documents and Settings/All Users/x', 'docs/users/jo.md', 'Jo Doe', 'a \\| b'];
  for (const t of kept) assert.equal(clean(t), t);
  // On Linux or macOS: the whole name, and never the end of a link's address or of another path.
  const jo = { roots: ['/home/jo/shop'], home: ['/home/jo'] };
  for (const [from, to] of Object.entries({ '/home/jo/shop/a': 'a', '(/home/jo/x)': '(~/x)', '/home/jo': '~', '/home/john/x': '/home/john/x', '/srv/home/jo/x': '/srv/home/jo/x', 'https://example.test/home/jo/x': 'https://example.test/home/jo/x', 'https://example.test/?p=/home/jo/y': 'https://example.test/?p=/home/jo/y', 'gcc -I/home/jo/inc -L/home/jo/shop/lib': 'gcc -I~/inc -Llib', '-v/home/jo/shop:/app': '-v.:/app', 'a-b/home/jo/x': 'a-b/home/jo/x' })) assert.equal(clean(from, jo), to, from);
  // A name's accents, as one character or as two; and a longer name is another one.
  const jose = { roots: [], home: ['/home/jos\u00e9'] };
  for (const [from, to] of Object.entries({ '/home/jos\u00e9/x': '~/x', '/home/jose\u0301/x': '~/x', '/home/jos%C3%A9/x': '~/x', '/home/jose/x': '/home/jose/x' })) assert.equal(clean(from, jose), to, from);
  assert.equal(clean('/home/jose\u0301/x', { roots: [], home: ['/home/jose'] }), '/home/jose\u0301/x');
  // A checkout one level from its root: its drive says that it is a path; with none it reads like a route, and stays.
  const near = { roots: ['C:/shop'], home: [] };
  for (const [from, to] of Object.entries({ 'C:/shop/a': 'a', '/c/shop/a': 'a', '-I/c/shop/inc': '-Iinc', 'src/c/shop/a': 'src/c/shop/a', 'import a/c/SHOP/b.ts': 'import a/c/SHOP/b.ts' })) assert.equal(clean(from, near), to, from);
  for (const t of ['GET /workspace/3', '/workspace/a', '/root/x', 'run -root']) assert.equal(clean(t, { roots: ['/workspace'], home: ['/root'] }), t);
  // A checkout outside the home folder, and a worktree inside a checkout.
  assert.equal(clean('D:\\work\\shop\\a and D:/work/shopping', { roots: ['D:/work/shop'] }), 'a and D:/work/shopping');
  const roots = rootsOf({ worktree: 'D:/shop/.claude/worktrees/baton-x', repos: { root: { path: 'D:/shop/.claude/worktrees/baton-x' } } });
  assert.equal(clean('D:/shop/.claude/worktrees/baton-x/src/a.js and D:/shop/.baton/runs/x', { roots }), 'src/a.js and .baton/runs/x');
});

test('the command cleans a new pull request\'s body and title, a body of the second pass and a local CI\'s comment, in place', () => {
  const dir = tmpDir();
  const run = (...args) => {
    const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, HOME } });
    return { code: r.status, err: r.stderr, out: r.status === 0 ? JSON.parse(r.stdout) : null };
  };
  const put = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
  const state = put('state.json', JSON.stringify({ title: 'Move C:/Users/Jo Doe/src/shop/api', checkout: `${HOME}\\src\\shop`, repos: {} }));
  const files = {
    'pr-body-api.md': ['- A: `abc1234` Read C:\\Users\\Jo Doe\\src\\shop\\api\\a.js\r\n', '- A: `abc1234` Read api/a.js\r\n'],
    'pr-body-root.md': ['<!-- baton:header 1a2b3c4d -->\nlog: /c/Users/Jo Doe/out.log\n', '<!-- baton:header 1a2b3c4d -->\nlog: ~/out.log\n'],
    'local-ci-api.md': ['| api | build | `cd "C:/Users/Jo Doe/src/shop/api" && npm test` | 1 |\n', '| api | build | `cd "api" && npm test` | 1 |\n'],
    'none.md': ['nothing here: ñ\n', 'nothing here: ñ\n'],
  };
  const paths = Object.entries(files).map(([n, [text]]) => put(n, text));
  const { code, err, out } = run(state, ...paths);
  assert.equal(code, 0, err);
  assert.deepEqual(out, { cleaned: { 'pr-body-api.md': 1, 'pr-body-root.md': 1, 'local-ci-api.md': 1, 'none.md': 0 }, title: 'Move api' });
  for (const [n, [, text]] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(dir, n), 'utf8'), text, n);
  // A session that delivers gives the folder it works in.
  const body = put('body.md', `see ${dir}${path.sep}src${path.sep}a.js`);
  assert.equal(run(dir, body).code, 0);
  assert.equal(fs.readFileSync(body, 'utf8'), 'see src/a.js');
  // A wrong call writes nothing.
  const raw = put('raw.md', 'C:/Users/Jo Doe/x');
  for (const args of [[state], [path.join(dir, 'no.json'), raw], [state, raw, path.join(dir, 'no.md')]]) assert.equal(run(...args).code, 2);
  assert.equal(fs.readFileSync(raw, 'utf8'), 'C:/Users/Jo Doe/x');
});

// This one passes with no change of 0.7: it guards the two messages, deliver.md's and git's own, against a path to come.
test('the messages baton gives git name no folder: the snapshot\'s, and a merge\'s, which is git\'s own', () => {
  const deliver = fs.readFileSync(path.join(path.dirname(script), '..', 'skills', 'event', 'deliver.md'), 'utf8');
  const snapshot = /git -C <root> commit -m "([^"]+)"/.exec(deliver)[1];
  assert.match(deliver, /git -C <path> merge --no-ff --no-edit <branch>/);
  const home = path.join(tmpDir(), 'jo');
  const repo = path.join(home, 'shop');
  fs.mkdirSync(repo, { recursive: true });
  const git = (...args) => {
    const r = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  git('init', '-q', '-b', 'main');
  git('commit', '--allow-empty', '-q', '-m', 'base');
  git('switch', '-q', '-c', 'baton/demo');
  git('commit', '--allow-empty', '-q', '-m', snapshot.replace('<run>', 'demo'));
  git('switch', '-q', 'main');
  git('merge', '--no-ff', '--no-edit', 'baton/demo');
  const log = git('log', '--format=%B');
  assert.match(log, /Merge branch 'baton\/demo'/);
  assert.match(log, /baton · demo: submodules/);
  assert.equal(cleanText(log, { roots: [repo], home: [home] }).count, 0);
});
