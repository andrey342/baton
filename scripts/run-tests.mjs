// Loads every test file in scripts/test/, so `node --test scripts/` runs them all
// on any Node from 18 on. Node 18 and 20 search the folder for test files and do not
// load this one; Node 22 and later load the folder as a module, whose `main` is this file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import './own-tmp.mjs'; // first: the temp folder the tests write in, removed at the end

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'test');
for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.test.mjs')).sort()) {
  await import(pathToFileURL(path.join(dir, name)).href);
}
