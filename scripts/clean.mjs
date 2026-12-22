#!/usr/bin/env node
// What baton publishes names no folder of the person's machine (0.7.0, D-111).
//
//   node clean.mjs <runDir>/state.json <file> [<file> ...]
//   node clean.mjs <the checkout or the worktree> <file> [<file> ...]     (a session, which has no state at hand)
//
// Rewrites each file in place, right before it goes to `gh` as a body or a comment, and prints one JSON line:
// `cleaned`, how many paths changed in each file, and `title`, the plan's title cleaned the same way, for a pull
// request's. report.mjs does the same to the whole report each time it rebuilds it.
//
// A path inside the run's checkout, or its worktree, is written relative to it (the folder itself, `.`), and any other
// under a home folder with `~`. It is known in every form a tool prints it: `C:\Users\x`, `C:/Users/x`, `/c/Users/x` (Git Bash),
// `/mnt/c/Users/x` (WSL), `C:\\Users\\x` (escaped), `C%3A%5CUsers%5Cx`, and the `C--Users-x` that Claude Code names a
// project's folder with; upper or lower case. The home folder is this machine's; with a drive, or in WSL's share, anyone's.
// Exit 0: done, with something to clean or nothing; 2: the call is wrong, and nothing is written.
// Node 18 or later, no dependencies.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SEP = '(?:[\\\\/]|%5C|%2F)+';
const COLON = '(?::|%3A)';
// What follows a name when it is that name and not a longer one: `C:/Users/jo` is not `C:/Users/john` nor `C:/Users/jo.b`.
const END = '(?![\\p{L}\\p{M}\\p{N}_-]|\\.[\\p{L}\\p{N}_])';
// The rest of a path, up to a character that ends one in a text; the `\|` of a table's cell is no part of it.
const REST = '((?:(?:[\\\\/]|%5C|%2F)+[^\\\\/\\s"\'`<>|*?:()\\[\\]{},;%]+)*(?:(?!\\\\\\|)(?:[\\\\/]|%5C|%2F))*)';
// Before a path that starts with a slash: a word, a dot or a slash there makes it the middle of another path, except an
// option's one letter ("-I/home/jo/inc").
const START = '(?:(?<![\\p{L}\\p{N}_.~\\\\/-])|(?<=(?<![\\p{L}\\p{N}_.~\\\\/-])-[A-Z]))';
// How Windows reaches a disk of a machine ("\\localhost\C$") and a WSL distribution ("\\wsl.localhost\Ubuntu") as a share.
const SHARE = '(?:[\\\\/]{2,}[\\p{L}\\p{N}_.-]+[\\\\/]+)';
const WSL = `(?:[\\\\/]{2,}wsl(?:\\.localhost|\\$)${SEP}[^\\\\/\\s]+)`;
const SPACE = '(?: |%20|\\\\ )';
// Accounts of the system and names still to fill in, which are nobody's.
const NOBODY = '(?!(?:Public|Default|Shared|All Users)(?![\\p{L}\\p{N}])|%[A-Z_]+%|[$<{])';

/** One name of a path, as text or percent-encoded, with its spaces as a Markdown link or a shell writes them, and its
 *  accents as one character or as two. */
function name(segment) {
  const forms = ['NFC', 'NFD'].map((form) => segment.normalize(form)).flatMap((s) => [escapeRe(s).replace(/ /g, SPACE), escapeRe(encodeURIComponent(s))]);
  return `(?:${[...new Set(forms)].join('|')})`;
}

/** A folder as `{ drive, names }`, from any of the forms a drive has; null for a root, which names nothing. */
function folder(dir) {
  const text = String(dir ?? '').trim();
  const m = /^(?:[\\/]{2}\?[\\/])?([A-Za-z]):[\\/]/.exec(text) ?? /^\/(?:mnt\/|cygdrive\/|host_mnt\/|run\/desktop\/mnt\/host\/)?([A-Za-z])\/(?=Users\/)/i.exec(text);
  const names = (m ? text.slice(m[0].length) : text).split(/[\\/]+/).filter(Boolean);
  if (!names.length || (!m && !/^[\\/]/.test(text))) return null;
  return { drive: m ? m[1] : null, names };
}

/** A drive in each of its forms: `C:\\`, `\\\\host\\C$\\`, `/c/`, `/mnt/c/`, and Docker Desktop's. A drive may touch an option's letter ("-IC:/x"). */
const driveRe = (d) => `(?:(?:(?<![\\p{L}\\p{N}])|(?<=(?<![\\p{L}\\p{N}_.~\\\\/-])-[A-Z]))${d}${COLON}${SEP}|${SHARE}${d}\\$${SEP}|${START}${WSL}?(?:[\\\\/]+(?:mnt|cygdrive|host_mnt|run${SEP}desktop${SEP}mnt${SEP}host))?${SEP}${d}${SEP})`;
const folderRe = ({ drive, names }) => new RegExp(`${drive ? driveRe(drive) : `${START}${SEP}`}${names.map(name).join(SEP)}${END}${REST}`, 'giu');
/** The name Claude Code gives a project's folder: every other character of its path as `-`. */
const slugRe = ({ drive, names }) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(`${drive ? `${drive}--` : '-'}${names.join('-').replace(/[^A-Za-z0-9]/g, '-')}`)}(?![\\p{L}\\p{N}])`, 'giu');
/** Anyone's home folder, where the path itself says that it is one. */
const ANY_HOME = new RegExp(`(?:${driveRe('[A-Z]')}(?:Users|Documents${SPACE}and${SPACE}Settings)|${START}${WSL}${SEP}home)${SEP}${NOBODY}[^\\\\/\\s"'\`<>|*?:()\\[\\]{},;%]+${REST}`, 'giu');

/** The home folders of whoever runs this, as the system and the shell say them. */
export const homes = (env = process.env) => [...new Set([os.homedir(), env.USERPROFILE, env.HOME].filter(Boolean))];

/** The run's checkout, as its state says it. */
export function checkoutOf(state) {
  const root = state?.checkout ?? state?.repos?.root?.path ?? null;
  return typeof root === 'string' ? root.replace(/[\\/]\.claude[\\/]worktrees[\\/].*$/, '') : null;
}

/** The folders a run's paths are written relative to: its worktree, then the checkout that holds it. */
export const rootsOf = (state) => [state?.worktree, state?.repos?.root?.path, checkoutOf(state)].filter((x) => typeof x === 'string' && x);

/** A folder to look for. One name with no drive (`/workspace`, `/root`) is nobody's, and reads like a route: it stays. */
const folders = (dirs) => dirs.map(folder).filter((f) => f && (f.drive || f.names.length > 1));

/** The text with no path of the machine in it, and how many it had. */
export function cleanText(text, { roots = [], home = homes() } = {}) {
  let count = 0;
  const slashes = (rest) => rest.replace(/(?:[\\/]|%5C|%2F)+/gi, '/');
  // With no drive a path may be the end of a link's address, which stays.
  const inLink = (all, at) => /(?:^|[^a-z0-9+.-])(?!file:)[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`()]*$/i.test(all.slice(Math.max(0, at - 2048), at));
  const swap = (out, re, to, drive) => out.replace(re, (whole, rest, at) => {
    if (!drive && inLink(out, at)) return whole;
    count += 1;
    return to(slashes(rest), out[at + whole.length]);
  });
  let out = String(text);
  for (const inside of folders(roots)) out = swap(out, folderRe(inside), (rest, next) => (/^\/./.test(rest) ? rest.slice(1) : `.${rest || (next === '.' ? '/' : '')}`), inside.drive);
  const own = folders(home);
  for (const h of own) out = swap(out, folderRe(h), (rest) => `~${rest}`, h.drive);
  out = swap(out, ANY_HOME, (rest) => `~${rest}`, true);
  for (const h of own) out = out.replace(slugRe(h), () => { count += 1; return '~'; });
  return { text: out, count };
}

const USAGE = 'usage: node clean.mjs <runDir>/state.json|<the checkout> <file> [<file> ...]';

export function main(argv) {
  const fail = (words) => { process.stderr.write(`${words}\n${USAGE}\n`); return 2; };
  const [stateFile, ...files] = argv;
  if (!stateFile || !files.length) return fail('a state, or the checkout, and the files to clean are needed; nothing written');
  let state;
  if (fs.existsSync(stateFile) && fs.statSync(stateFile).isDirectory()) state = { worktree: path.resolve(stateFile), checkout: path.resolve(stateFile) };
  else try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return fail(`${stateFile}: ${e.message}; nothing written`); }
  const missing = files.filter((f) => !fs.existsSync(f));
  if (missing.length) return fail(`${missing.join(', ')}: not there; nothing written`);
  const roots = rootsOf(state);
  const cleaned = {};
  for (const f of files) {
    const { text, count } = cleanText(fs.readFileSync(f, 'utf8'), { roots });
    if (count) fs.writeFileSync(f, text);
    cleaned[path.basename(f)] = count;
  }
  process.stdout.write(`${JSON.stringify({ cleaned, ...(state.title ? { title: cleanText(state.title, { roots }).text } : {}) })}\n`);
  return 0;
}

function realPath(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}
const samePath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
if (process.argv[1] && samePath(realPath(process.argv[1]), realPath(fileURLToPath(import.meta.url)))) process.exitCode = main(process.argv.slice(2));
