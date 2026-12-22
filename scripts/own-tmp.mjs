// The tests' own temp folder: one per process, removed when it ends (D-111). The suite left some 97,000 folders in the
// system's, one or more for each test that makes a repo or a run.
//
// Importing it is all: `os.tmpdir()`, and the temp folder of every program a test starts, are that folder from then on.
// Nothing else of the environment changes. run-tests.mjs imports it before the test files, and each test file that makes
// folders imports it too, so one run alone cleans after itself (a module is loaded once: the whole suite has one folder).
//
// It is removed on `exit`: after a red test, a file that does not load, Ctrl+C or a SIGTERM too. On Windows a file still
// open keeps its folder: tried again for about a second, then said on stderr, and the exit code stays the tests'. A
// process killed with no signal it can hear (Windows's own end of a process, `kill -9`) leaves that one folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'baton-tests-'));
for (const name of ['TEMP', 'TMP', 'TMPDIR']) process.env[name] = folder;

process.on('exit', () => {
  try {
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  } catch (e) {
    process.stderr.write(`the tests' temp folder is still there, with something open in it (${e.code ?? e.message}): ${folder}\n`);
  }
});

// The test runner hears these once it has a test, says which was cut and exits by itself; before that, a signal ends the
// process with no `exit`.
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.once(signal, () => { if (process.listenerCount(signal) === 0) process.exit(code); });
}
