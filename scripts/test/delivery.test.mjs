import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../own-tmp.mjs';
import { globToRegExp, kindOf, parseNumstat, isTestDomain, addressesIn, addedLines, growth, previousOf, sizeAlertOf, notRunWhy, classifyChecks, checks, deletedRoots } from '../delivery.mjs';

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

test('previousOf takes the latest delivery of each repo across states, only with an outcome', () => {
  const a = { delivery: { size: [{ at: '2026-11-01T10:00:00Z', outcome: 'published', repos: { root: { files: 5 }, backend: { files: 9 } } }] } };
  const b = { delivery: { size: [{ at: '2026-11-03T10:00:00Z', outcome: 'branch', repos: { root: { files: 7 } } }] } };
  assert.deepEqual(previousOf([b, a]), { root: { at: '2026-11-03T10:00:00Z', files: 7 }, backend: { at: '2026-11-01T10:00:00Z', files: 9 } });
  assert.deepEqual(previousOf([{}, null]), {});
  // An entry pushed before its delivery stopped (no outcome) is not the delivery before.
  b.delivery.size.push({ at: '2026-11-04T10:00:00Z', outcome: null, repos: { root: { files: 30 } } }, { at: '2026-11-05T10:00:00Z', repos: { root: { files: 31 } } });
  assert.deepEqual(previousOf([b, a]).root, { at: '2026-11-03T10:00:00Z', files: 7 });
});

test('test domains and addresses', () => {
  assert.equal(isTestDomain('example.com'), true);
  assert.equal(isTestDomain('mail.example.com'), true);
  assert.equal(isTestDomain('qa.test'), true);
  assert.equal(isTestDomain('notexample.com'), false);
  assert.equal(isTestDomain('acme.invalid', ['example.com']), false);
  assert.equal(isTestDomain('acme.invalid'), true);
  // Addresses on reserved names only (RFC 2606), with a test-domain list that leaves `.invalid` out.
  assert.deepEqual(addressesIn('mail jane.doe@acme.invalid and dev@example.com', ['example.com']), ['jane.doe@acme.invalid']);
  assert.deepEqual(addressesIn('![logo](img/logo@2x.png)'), []);
  // Nothing before the @ is no address: a diff's own line that imports a file (r0-kit-ia, D-105).
  for (const l of ['+@AGENTS.md', '-@docs/x.CLAUDE.md', '._%+-@acme.invalid']) assert.deepEqual(addressesIn(l, []), []);
  assert.deepEqual(addressesIn('+ana@acme.md', []), ['ana@acme.md']);
  // A git remote is not an address: the SCP form and the user of an ssh:// URL (Critic r1 of part 8, F-01).
  assert.deepEqual(addressesIn('git clone git@github.com:org/repo.git'), []);
  assert.deepEqual(addressesIn('\turl = git@gitlab.com:team/lib.git'), []);
  assert.deepEqual(addressesIn('ssh://git@bitbucket.org/team/x.git'), []);
  assert.deepEqual(addressesIn('Contact: jane.doe@acme.invalid: or mailto:ana@acme.invalid', ['example.com']), ['jane.doe@acme.invalid', 'ana@acme.invalid']);
  assert.deepEqual(addressesIn('ana@acme.invalid', ['example.com', 'acme.invalid']), []);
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
  assert.equal(first.out.entry.outcome, null);
  fs.writeFileSync(state, JSON.stringify({ delivery: { size: [{ at: '2026-11-01T10:00:00Z', kind: 'partial', outcome: 'published', repos: { root: first.out.repos.root } }] } }));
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
  // A final delivery stopped before publishing (an e-mail hit) left an entry without an outcome:
  // its retry still compares with the published partial and alerts (review r1 of part 8, F-01).
  const withStopped = JSON.parse(fs.readFileSync(state, 'utf8'));
  withStopped.delivery.size.push({ ...again.out.entry, at: '2026-11-02T10:00:00Z' });
  fs.writeFileSync(state, JSON.stringify(withStopped));
  const retry = run('size', '--repo', `root=${dir}@${base}`, '--state', state);
  assert.equal(retry.code, 1, JSON.stringify(retry.out));
  assert.equal(retry.out.against.root.files, 4);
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
  // `--domains example.com` leaves `.invalid` out of the test domains, so a reserved name stands in for a real one.
  const domains = ['--domains', 'example.com'];
  const clean = run('emails', '--repo', `root=${dir}@${base}`, ...domains);
  assert.equal(clean.code, 0, clean.err);
  assert.deepEqual(clean.out.hits, []);
  assert.equal(clean.out.squash, false);
  const leak = commit({ 'src/b.js': '// ask jane.doe@acme.invalid\nexport const b = 1;\n' }, 'leak');
  const stopped = run('emails', '--repo', `root=${dir}@${base}`, ...domains);
  assert.equal(stopped.code, 1);
  assert.deepEqual(stopped.out.hits, [{ repo: 'root', file: 'src/b.js', line: 1, address: 'jane.doe@acme.invalid' }]);
  // The default test domains, and a profile that lists it, take it as test data.
  assert.equal(run('emails', '--repo', `root=${dir}@${base}`).code, 0);
  const profile = path.join(tmpDir(), 'baton.json');
  fs.writeFileSync(profile, JSON.stringify({ testDomains: ['example.com', 'acme.invalid'] }));
  assert.equal(run('emails', '--repo', `root=${dir}@${base}`, '--profile', profile).code, 0);
  // A later commit removes it: the diff is clean, the history is not.
  commit({ 'src/b.js': 'export const b = 1;\n' }, 'fix');
  const fixed = run('emails', '--repo', `root=${dir}@${base}`, ...domains);
  assert.equal(fixed.code, 0);
  assert.deepEqual(fixed.out.hits, []);
  assert.equal(fixed.out.squash, true);
  assert.deepEqual(fixed.out.history, [{ repo: 'root', commit: leak, file: 'src/b.js', address: 'jane.doe@acme.invalid' }]);
});

// ---------------------------------------------------------------- the CI after publishing (D-93)

const at = (s) => new Date(Date.UTC(2026, 11, 10, 12, 0, s)).toISOString();
const check = (name, bucket, secs, description = '') => ({ name, workflow: 'ci', bucket, state: bucket.toUpperCase(), description, startedAt: secs === null ? '0001-01-01T00:00:00Z' : at(0), completedAt: secs === null ? '0001-01-01T00:00:00Z' : at(secs) });

test('notRunWhy: a check that failed without starting, in seconds, or for billing or a runner did not run', () => {
  assert.equal(notRunWhy(check('build', 'fail', null)), 'failed without starting');
  assert.equal(notRunWhy(check('build', 'fail', 3)), 'failed in 3 s');
  assert.equal(notRunWhy(check('build', 'fail', 5)), 'failed in 5 s');
  assert.equal(notRunWhy(check('build', 'fail', 6)), null);
  assert.equal(notRunWhy(check('build', 'fail', 6), 10), 'failed in 6 s');
  assert.equal(notRunWhy(check('build', 'cancel', 1)), 'failed in 1 s');
  assert.equal(notRunWhy(check('build', 'pass', 1)), null);
  assert.equal(notRunWhy(check('build', 'pending', null)), null);
  assert.match(notRunWhy(check('build', 'fail', 40, 'The job was not started because your spending limit needs to be increased.')), /spending limit/);
  assert.match(notRunWhy(check('build', 'fail', 40, 'You have reached your spending limit for Actions.')), /spending limit/);
  assert.match(notRunWhy(check('build', 'fail', 40, 'Recent account payments have failed.')), /account payments/);
  assert.match(notRunWhy(check('build', 'pending', null, 'Waiting for a runner to pick up this job...')), /Waiting for a runner/);
  assert.equal(notRunWhy(check('lint', 'fail', 40, 'Process completed with exit code 1.')), null);
  // A check that passed or was skipped ran, whatever its text (review r1 of part 8, F-07).
  assert.equal(notRunWhy(check('billing-tests', 'pass', 60, 'billing tests passed')), null);
  assert.equal(notRunWhy(check('deploy', 'skipping', null, 'Skipped: no runners match the label')), null);
  // A commit status of another service (no workflow) that failed at once, or has no times, ran (critic-8-r1 F-02).
  assert.equal(notRunWhy({ ...check('vercel', 'fail', null), workflow: '' }), null);
  assert.equal(notRunWhy({ ...check('codecov/patch', 'fail', 1), workflow: '' }), null);
  assert.match(notRunWhy({ ...check('vercel', 'fail', null, 'Billing: your spending limit was reached'), workflow: '' }), /spending limit/);
  assert.equal(classifyChecks({ status: 1, stdout: JSON.stringify([check('test', 'pass', 70), { ...check('vercel', 'fail', null), workflow: '' }]) }).state, 'fail');
});

test('classifyChecks: unavailable, fail, pending, pass, none and error', () => {
  const answer = (list, status = 1, stderr = '') => ({ status, stdout: list === null ? '' : JSON.stringify(list), stderr });
  const billing = classifyChecks(answer([check('build', 'fail', 2), check('test', 'fail', null)]));
  assert.equal(billing.state, 'unavailable');
  assert.match(billing.reason, /^2 of 2 checks did not run: build \(failed in 2 s\), test \(failed without starting\)$/);
  // One check that ran and one that did not: the CI did not run whole.
  assert.equal(classifyChecks(answer([check('lint', 'pass', 30), check('test', 'fail', 0)])).state, 'unavailable');
  assert.equal(classifyChecks(answer([check('lint', 'pass', 30), check('test', 'fail', 90)])).state, 'fail');
  assert.equal(classifyChecks(answer([check('lint', 'pass', 30), check('test', 'pending', null)], 8)).state, 'pending');
  assert.equal(classifyChecks(answer([check('lint', 'pass', 30), check('docs', 'skipping', null)], 0)).state, 'pass');
  assert.equal(classifyChecks(answer([], 0)).state, 'none');
  assert.equal(classifyChecks(answer(null, 1, "no checks reported on the 'baton/x' branch\n")).state, 'none');
  const gh = classifyChecks(answer(null, 1, 'HTTP 403: The account is locked due to a billing issue.\n'));
  assert.deepEqual([gh.state, gh.reason], ['unavailable', 'gh: HTTP 403: The account is locked due to a billing issue.']);
  assert.deepEqual(classifyChecks(answer(null, 4, 'To get started with GitHub CLI, please run:  gh auth login\n')).state, 'error');
});

test('checks: what ran and failed is red beside one that did not run, and a cancelled sibling of it ran (F-2 of the review of part 9, D-111)', () => {
  const of = (...l) => classifyChecks({ status: 1, stdout: JSON.stringify(l), stderr: '' });
  // `lint` dead in 4 s: the CI is unavailable for the replica, and `test` is red all the same.
  const both = of(check('lint', 'fail', 4), check('test', 'fail', 120));
  assert.deepEqual([both.state, both.failed, both.reason], ['unavailable', ['test'], '1 of 2 checks did not run: lint (failed in 4 s); failed: test']);
  // A matrix's fail-fast: the sibling cancelled at once, or never started.
  const matrix = of(check('test (20)', 'fail', 120), check('test (22)', 'cancel', 2), check('test (24)', 'cancel', null));
  assert.deepEqual([matrix.state, matrix.failed], ['fail', ['test (20)']]);
  assert.ok(matrix.checks.every((c) => !c.notRun && !('why' in c)));
  // Nothing real failed: cancelled before it ran is still "did not run".
  assert.deepEqual([of(check('test', 'cancel', 2)).state, of(check('test', 'cancel', 2)).failed], ['unavailable', []]);
  // One that did not run beside one still running: both are said, and the call goes on asking.
  const dirs = [tmpDir(), tmpDir()];
  const { stub, calls } = ghStub({ 7: [{ status: 8, stdout: JSON.stringify([check('lint', 'fail', 4), check('test', 'pending', null)]) }, { status: 1, stdout: JSON.stringify([check('lint', 'fail', 4), check('test', 'fail', 90)]) }], 9: { status: 8, stdout: JSON.stringify([check('lint', 'fail', 4), check('test', 'pending', null)]) } });
  const r = checks([{ name: 'a', path: dirs[0], ref: '7' }, { name: 'b', path: dirs[1], ref: '9' }], { gh: stub, wait: 10, interval: 10, replica: ['a', 'b'], clock: fakeClock() });
  assert.deepEqual([r.unavailable, r.red, r.pending], [['a', 'b'], ['a'], ['b']]);
  assert.equal(calls().filter((c) => c.args[2] === '7').length, 2);
});

test('checks: with no replica to settle it, a job that failed in seconds is red, said with its doubt; and the look STATE joins (F-5 and F-8 of round 2 of part 9, D-111)', () => {
  const dirs = [tmpDir(), tmpDir(), tmpDir(), tmpDir()];
  const { stub } = ghStub({
    1: { status: 1, stdout: JSON.stringify([check('title', 'fail', 4), check('test', 'pass', 80)]) },
    2: { status: 1, stdout: JSON.stringify([check('build', 'fail', null), check('test', 'cancel', 2)]) },
    3: { status: 4, stderr: 'gh auth login\n' },
    4: { status: 8, stdout: JSON.stringify([check('test', 'pending', null)]) },
  });
  const prs = ['a', 'b', 'c', 'd'].map((name, n) => ({ name, path: dirs[n], ref: String(n + 1) }));
  const r = checks(prs, { gh: stub, wait: 0 });
  assert.deepEqual([r.repos.a.state, r.repos.a.reason], ['fail', 'failed: title (failed in 4 s: red, or it did not run)']);
  // One that never started, or was cancelled with nothing failed, did not run whoever looks.
  assert.deepEqual([r.red, r.unavailable, r.pending], [['a'], ['b'], ['d']]);
  // A repo gh could not answer for says nothing of red or pending.
  assert.deepEqual(r.look, { a: { state: 'fail', red: true, pending: false }, b: { state: 'unavailable', red: false, pending: false }, c: { state: 'error' }, d: { state: 'pending', red: false, pending: true } });
  assert.equal(classifyChecks({ status: 1, stdout: JSON.stringify([check('test', 'cancel', 2)]) }, 5, false).state, 'unavailable');
  // The replica settles it where there is one.
  assert.deepEqual(checks(prs, { gh: stub, wait: 0, replica: ['a'] }).look.a, { state: 'unavailable', red: false, pending: false });
  assert.equal(run('checks', '--pr', `a=${dirs[0]}@1`, '--replica', 'z', '--gh', stub, '--wait', '0').code, 2);
});

/** A clock that only the waits move, and `gh` seconds for each round of calls: no test waits, nor hangs on the machine's speed. */
function fakeClock(gh = 0) {
  const c = { t: 0, slept: [], now: () => { const t = c.t; c.t += gh; return t; }, sleep: (s) => { c.slept.push(s); c.t += s; } };
  return c;
}

/** A gh that answers `pr checks <n>` from answers.json next to it, and logs each call. */
function ghStub(answers) {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'answers.json'), JSON.stringify(answers));
  const stub = path.join(dir, 'gh.mjs');
  fs.writeFileSync(stub, [
    "import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';",
    'const here = path.dirname(fileURLToPath(import.meta.url));',
    "fs.appendFileSync(path.join(here, 'calls.log'), JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2) }) + '\\n');",
    // An answer that is a list gives the n-th call for that pull request its n-th item, the last one after.
    "const n = fs.readFileSync(path.join(here, 'calls.log'), 'utf8').trim().split('\\n').filter((l) => JSON.parse(l).args[2] === process.argv[4]).length;",
    "const all = JSON.parse(fs.readFileSync(path.join(here, 'answers.json'), 'utf8'))[process.argv[4]];",
    'const a = Array.isArray(all) ? all[Math.min(n, all.length) - 1] : all;',
    "process.stdout.write(a.stdout || ''); process.stderr.write(a.stderr || ''); process.exit(a.status);",
  ].join('\n'));
  return { stub, calls: () => fs.readFileSync(path.join(dir, 'calls.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) };
}

test('checks: each pull request from its repo folder, ciUnavailable for the repos whose CI did not run', () => {
  const backend = tmpDir();
  const root = tmpDir();
  const { stub, calls } = ghStub({
    7: { status: 1, stdout: JSON.stringify([check('build', 'fail', 1), check('test', 'fail', 2)]) },
    9: { status: 0, stdout: JSON.stringify([check('build', 'pass', 70)]) },
  });
  const r = run('checks', '--pr', `backend=${backend}@7`, '--pr', `root=${root}@9`, '--replica', 'backend', '--gh', stub, '--wait', '0');
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out.ciUnavailable, true);
  assert.deepEqual(r.out.unavailable, ['backend']);
  assert.equal(r.out.repos.backend.pr, 7);
  assert.equal(r.out.repos.backend.state, 'unavailable');
  assert.equal(r.out.repos.root.state, 'pass');
  const seen = calls();
  assert.deepEqual(seen.map((c) => [fs.realpathSync(c.cwd), c.args.slice(0, 4).join(' ')]), [[fs.realpathSync(backend), 'pr checks 7 --json'], [fs.realpathSync(root), 'pr checks 9 --json']]);
  assert.deepEqual([r.out.red, r.out.pending], [[], []]);
  // What the delivery's line says and proposes: the red ones, and those still running (3, D-111).
  const both = ghStub({ 7: { status: 1, stdout: JSON.stringify([check('build', 'pass', 70), check('test', 'fail', 80)]) }, 9: { status: 8, stdout: JSON.stringify([check('build', 'pending', null)]) } });
  const b = run('checks', '--pr', `backend=${backend}@7`, '--pr', `root=${root}@9`, '--gh', both.stub, '--wait', '0').out;
  assert.deepEqual([b.red, b.pending, b.ciUnavailable, b.repos.backend.reason], [['backend'], ['root'], false, 'failed: test']);
  // Every CI ran: nothing to replicate.
  const fine = ghStub({ 9: { status: 0, stdout: JSON.stringify([check('build', 'pass', 70)]) } });
  const ok = run('checks', '--pr', `root=${root}@9`, '--gh', fine.stub, '--wait', '0');
  assert.deepEqual([ok.code, ok.out.ciUnavailable, ok.out.unavailable], [0, false, []]);
  // BATON_GH names the gh when --gh does not (a lab's coordinator runs the command as written).
  const viaEnv = spawnSync(process.execPath, [script, 'checks', '--pr', `root=${root}@9`, '--wait', '0'], { encoding: 'utf8', env: { ...process.env, BATON_GH: fine.stub } });
  assert.equal(viaEnv.status, 0, viaEnv.stderr);
  assert.equal(JSON.parse(viaEnv.stdout).repos.root.state, 'pass');
  // gh that cannot answer is exit 2; a pull request that is not a number is the usage.
  const broken = ghStub({ 9: { status: 4, stderr: 'gh auth login\n' } });
  assert.equal(run('checks', '--pr', `root=${root}@9`, '--gh', broken.stub, '--wait', '0').code, 2);
  const word = run('checks', '--pr', `root=${root}@main`, '--gh', broken.stub);
  assert.equal(word.code, 2);
  assert.match(word.out.error, /the pull request is a number, not "main"/);
  assert.equal(run('checks', '--pr', `root=${root}@9`, '--wait', 'soon').code, 2);
});

test('checks: one deadline for the whole call, and none or pending asked again within it (critic-8-r1 F-01, F-03)', () => {
  const [a, b, c] = [tmpDir(), tmpDir(), tmpDir()];
  const pending = { status: 8, stdout: JSON.stringify([check('build', 'pending', null)]) };
  const none = { status: 1, stderr: "no checks reported on the 'baton/x' branch\n" };
  // Three repos pending for good: the call ends within `wait`, not three times it.
  const slow = ghStub({ 1: pending, 2: pending, 3: pending });
  const three = [{ name: 'a', path: a, ref: '1' }, { name: 'b', path: b, ref: '2' }, { name: 'c', path: c, ref: '3' }];
  const clock = fakeClock();
  const r = checks(three, { gh: slow.stub, wait: 25, interval: 10, clock });
  assert.deepEqual(clock.slept, [10, 10]);
  assert.deepEqual(['a', 'b', 'c'].map((n) => r.repos[n].state), ['pending', 'pending', 'pending']);
  // Each round asks every repo still open: as many calls for each.
  const per = (s) => ['1', '2', '3'].map((p) => s.calls().filter((x) => x.args[2] === p).length);
  assert.deepEqual(per(slow), [3, 3, 3]);
  // Round by round, not repo by repo: a deadline per repo would ask PR 1 until it ran out (review-8-r3 F-01).
  assert.deepEqual(slow.calls().map((x) => x.args[2]), ['1', '2', '3', '1', '2', '3', '1', '2', '3']);
  // The time gh itself takes is of the same deadline: at 12 s a round, 25 s have room for one more and not for two.
  const heavy = ghStub({ 1: pending, 2: pending, 3: pending });
  checks(three, { gh: heavy.stub, wait: 25, interval: 10, clock: fakeClock(12) });
  assert.deepEqual(per(heavy), [2, 2, 2]);
  // No checks yet, then failed in 1 s: unavailable, once GitHub has queued them. On the real clock, with room for any machine.
  const late = ghStub({ 1: [none, { status: 1, stdout: JSON.stringify([check('build', 'fail', 1)]) }], 2: { status: 0, stdout: JSON.stringify([check('build', 'pass', 70)]) } });
  const l = checks([{ name: 'a', path: a, ref: '1' }, { name: 'b', path: b, ref: '2' }], { gh: late.stub, wait: 600, interval: 0.05, replica: ['a'] });
  assert.equal(l.repos.a.state, 'unavailable');
  assert.deepEqual(l.unavailable, ['a']);
  // A repo settled in the first round is not asked again.
  assert.equal(late.calls().filter((x) => x.args[2] === '2').length, 1);
});

test('leftovers: the folders the branch deleted, and those still on disk with their empty folders', () => {
  assert.deepEqual(deletedRoots(['a', 'a/b', 'a/b/c', 'd', 'e', 'e/f'], ['d', 'e']), ['a', 'e/f']);
  const { dir, base, commit } = labRepo();
  commit({ 'src/app/features/assistant/drawer/x.ts': 'x\n', 'src/app/keep/y.ts': 'y\n', 'old/z.ts': 'z\n' }, 'start');
  const start = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  commit({ 'src/app/features/assistant/drawer/x.ts': null, 'old/z.ts': null }, 'delete');
  // git deleted the files; the disk keeps an empty folder (N13 of fase6) and one with an ignored file.
  fs.mkdirSync(path.join(dir, 'src/app/features/assistant/drawer'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'old/bin'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'old/bin/z.js'), 'built\n');
  const r = run('leftovers', '--repo', `root=${dir}@${start}`, '--head', 'HEAD');
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.out.repos.root.roots, ['old', 'src/app/features']);
  assert.deepEqual(r.out.repos.root.onDisk, [
    { path: 'old', files: 1, empty: [] },
    { path: 'src/app/features', files: 0, empty: ['src/app/features'] },
  ]);
  assert.equal(r.out.any, true);
  // Nothing deleted since the base: no roots.
  assert.deepEqual(run('leftovers', '--repo', `root=${dir}@${base}`, '--head', 'HEAD').out.repos.root, { roots: [], onDisk: [] });
  const noHead = run('leftovers', '--repo', `root=${dir}@${start}`);
  assert.equal(noHead.code, 2);
  assert.match(noHead.out.error, /--head is needed/);
  // Back on a commit that still holds the folders (a close whose pull failed): their files are
  // versioned there, so nothing is a leftover (review r1 of part 8, F-06).
  const del = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  execFileSync('git', ['-C', dir, 'checkout', '-q', '--detach', start]);
  const back = run('leftovers', '--repo', `root=${dir}@${start}`, '--head', del);
  assert.equal(back.code, 0, back.err);
  assert.deepEqual(back.out.repos.root.roots, ['old', 'src/app/features']);
  assert.deepEqual(back.out.repos.root.onDisk, []);
  assert.equal(back.out.any, false);
});
