// The event skill's files (D-107): each fits in what a compaction gives back and in one Read, and each mention
// of one of their sections names the file that holds it today.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUBAGENT_STEPS, WAITING_KINDS, YES_ROWS } from '../state.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const EVENT = 'skills/event';
const eventFiles = fs.readdirSync(path.join(root, EVENT)).filter((f) => f.endsWith('.md')).sort();
const LIMIT = 60000;

// Title -> file. `headings` are every `##` heading; `bold`, titles in bold that open a paragraph; `points`, those of
// a point of a list that another file cites. A title moved, renamed or added is changed here too. An array holds the
// title as its file writes it, then the shorter names it is cited by.
const MAP = {
  'SKILL.md': {
    headings: ['State versions', 'Turn ends that need no reads', '1. Read, in one message', '2. Decide', '3. Write, in one message'],
    bold: ['Loading this skill', 'Every event is three calls', 'The state is written only by STATE', 'What an automated turn never asks for',
      ['The app\'s calls on a session carry session from the first one', 'The app\'s calls on a session'],
      'The result block', 'A shared session', 'A result already handled', ['Reconciling with the app\'s list', 'Reconciling'],
      'The watchdog', 'Nothing new', 'The row\'s model', 'Logging findings', 'Every decision and escalation', 'The inbox', 'The inbox first', 'The message quota',
      'Escalating', 'Settled answers', 'A lesson is written as a class'],
    points: ['An update of baton'],
  },
  'done.md': { headings: [], bold: ['Then the next part'], points: [] },
  'start.md': {
    headings: ['The next part\'s session'],
    bold: ['The sessions opened ahead', 'A session opened ahead', 'The cwd', 'The folder\'s sentences', 'A replacement', 'When the app will not start it',
      'A session for the close\'s work', 'The machine check before a part', 'A prep pause'],
    points: ['Started', 'Failed on its own arguments', 'Ahead of time'],
  },
  'limit.md': {
    headings: ['The week\'s wake', 'What is left, before a part\'s start', 'Their words on the spend'],
    bold: ['The account\'s usage limit'],
    points: ['Whose limit it is', 'With a phase on', 'What stays unseen until this chat\'s next turn', 'What cancels it', 'The wake\'s turn', 'With the row delegated'],
  },
  'stops.md': {
    headings: ['A part stopped without a result', 'A question, a block or a failure'],
    bold: ['A file missing from workerRunDir'],
    points: ['The pause worker\'s call', 'needs: coordinator'],
  },
  'archive.md': { headings: [], bold: ['Archiving sessions', 'Terminal tabs'], points: [] },
  'answer.md': {
    headings: ['Where the rule of each answer is', 'The person\'s answer'],
    bold: ['Words that delegate', 'The pending raise'],
    points: ['a card still waiting', 'no card taken', 'the findings register', 'any other wait'],
  },
  'subagent.md': { headings: ['The call', 'Its notice and its messages', 'After a cut'], bold: [], points: [] },
  'reopen.md': { headings: [['Reopening a delivered run (5)', 'Reopening a delivered run']], bold: ['Which run, and when not', 'A FIX for a red CI', 'After it'], points: [] },
  'resume.md': {
    headings: ['Resuming', 'Resuming a paused run'],
    bold: ['The usage limit\'s scheduled wake'],
    points: ['Which chat', 'What it left open', 'baton updated with the run alive'],
  },
  'resources.md': { headings: ['Resources'], bold: ['Where the sessions compete, and where they do not', 'A part takes and releases', 'The worker'], points: [] },
  'deliver.md': {
    headings: ['A phase\'s result', ['0. The final review of the pull request (2, 19 and 26)', 'The final review of the pull request'],
      '1. Gather, in one message', '1b. Size and e-mails, before anything is published', '2. The worktree', '3. Report and state, in one message',
      '4. Publish, repo by repo in the order', '4b. The CI after publishing (D13 of 0.3, D-93)', '5. Close, in one message'],
    bold: ['With a deliver hook', 'The snapshot', 'A redelivery after a reopening', 'A partial delivery and its pause'],
    points: ['By the session'],
  },
  'delivery-report.md': { headings: ['The report'], bold: ['report.mjs writes four sections'], points: [] },
  'close.md': {
    headings: ['When it runs', 'The state, the session and the messages', 'The steps', 'A step\'s result', 'After a FIX the close opened', 'Merged before the close ended', 'The end'],
    bold: [],
    points: ['One STATE for a step and the next', 'Words held for the step'],
  },
};

// The same title in another text of baton's, which is the one the mention means: [the file of the mention, title, the other text].
const OTHER_TEXTS = [
  ['skills/run/SKILL.md', 'Words that delegate', 'its own step 3'],
  ['prompts/supervisor.md', 'Words that delegate', 'step 3 of /baton:run'],
];
// The list for a run on 0.6.0 names the sections of 0.6.0's skill, which was one file.
const LIST_060 = /\*\*A 0\.6\.0 run that cannot restart\*\*[\s\S]*?(?=\n\n(?!\d+\. ))/;

const plain = (s) => s.replaceAll('`', '').replaceAll("\\'", "'").replaceAll('\\"', '"');
const bare = (s) => plain(s).replace(/\s*[.:,]+$/, '').toLowerCase();
const list = (t) => (Array.isArray(t) ? t : [t]);
const entries = Object.entries(MAP).flatMap(([file, kinds]) => Object.entries(kinds).flatMap(([kind, titles]) => titles.map((t) => ({ file, kind, title: list(t)[0], names: list(t) }))));

/** The titles a text opens, by kind: its `##` headings, its paragraphs that open in bold, and the points of its lists. */
function opened(text) {
  const lines = plain(text).split('\n');
  const all = (re) => lines.map((l) => re.exec(l)?.[1]).filter(Boolean).map(bare);
  return { headings: all(/^#{2,} (.+)$/), bold: all(/^\s*\*\*(.+?)\*\*/), points: lines.filter((l) => /^\s*(?:-|\d+[a-z]?\.) /.test(l)).map((l) => l.replace(/^\s*(?:-|\d+[a-z]?\.) /, '')) };
}
const opensPoint = (point, title) => point.replace(/^\*\*/, '').startsWith(title) || point.includes(`**${title}**`);

/** What is wrong with the map, given each file's text. */
export function mapErrors(texts) {
  const errors = [];
  const found = Object.fromEntries(Object.entries(texts).map(([f, t]) => [f, opened(t)]));
  for (const { file, kind, title } of entries) {
    const count = (f) => (kind === 'points' ? found[f].points.filter((p) => opensPoint(p, title)).length : found[f][kind].filter((t) => t === bare(title)).length);
    const here = found[file] ? count(file) : 0;
    if (kind === 'points' ? here < 1 : here !== 1) errors.push(`"${title}" opens ${here} of the ${kind} of ${file}: once, or change MAP`);
    for (const f of Object.keys(found)) if (f !== file && count(f)) errors.push(`"${title}" is ${file}'s in MAP and opens one of the ${kind} of ${f} too`);
  }
  for (const [f, { headings }] of Object.entries(found)) {
    for (const h of headings) if (!entries.some((e) => e.kind === 'headings' && e.file === f && bare(e.title) === h)) errors.push(`${f}: the heading "${h}" is not in MAP`);
  }
  return errors;
}

// How a mention names its file: `"<title>"[, step 3] in `start.md``, `"<title>" in step 2 of `/baton:event``,
// `"<title>" in "<another>" of `start.md``, `"<title>" and "<another>" in `start.md``, or the file first: `(`start.md`, "<title>")`.
const FILE = String.raw`((?:[\w$.{}-]+\/)*[\w-]+\.md|\/baton:\w+)`;
const QUOTED = String.raw`["«][^"«»]{1,70}["»]`;
const AFTER = new RegExp(String.raw`^(?:,? \(?steps? \w+\)?|,? \("[^"]{1,40}"\)|,? (?:and |or |or in |in |of )?${QUOTED})*,? (?:both )?(?:in|of)(?: step \d of)?(?: the same)? (?:${FILE}|(that file))`, 'i');
const BEFORE = new RegExp(String.raw`${FILE}(?:,| \()? ?$`);
const target = (name) => {
  if (name === '/baton:event') return 'SKILL.md';
  if (name.startsWith('/baton:')) return name;
  const base = name.split('/').at(-1);
  if (base === 'SKILL.md') return /(^|\/)event\/SKILL\.md$/.test(name) ? 'SKILL.md' : name;
  return base;
};
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Quoted anywhere, as written; in bold only inside the skill, with any first letter (**a shared session**).
const patterns = new Map();
function pattern(name, inSkill) {
  const key = `${inSkill ? 1 : 0}${name}`;
  if (!patterns.has(key)) {
    const t = escape(name);
    const first = escape(name[0]);
    const anyFirst = /[a-z]/i.test(name[0]) ? `[${first.toLowerCase()}${first.toUpperCase()}]${escape(name.slice(1))}` : t;
    patterns.set(key, new RegExp(inSkill ? `["«]${t}[.:,]?["»]|\\*\\*${anyFirst}[.:]?\\*\\*` : `["«]${t}[.:,]?["»]`, 'g'));
  }
  return patterns.get(key);
}

/** Each mention of a title of MAP in a text: its place, the title's file and the file the mention names (null when it names none). */
export function mentions(rel, text) {
  const own = rel.startsWith(`${EVENT}/`) ? rel.slice(EVENT.length + 1) : null;
  const out = [];
  plain(rel === 'README.md' ? text.replace(LIST_060, (l) => l.replace(/[^\n]/g, ' ')) : text).split('\n').forEach((line, n) => {
    const seen = new Set();
    for (const { file, title, names } of entries) {
      for (const name of [...names, ...names.map((x) => x.replace(/^\d+b?\. /, ''))]) {
        for (const m of line.matchAll(pattern(name, own))) {
          if (seen.has(m.index)) continue;
          // A title that opens its own paragraph or point is no mention.
          if (m[0].startsWith('**') && (/^\s*(?:-|\d+[a-z]?\.)?\s*$/.test(line.slice(0, m.index)) || file === own)) continue;
          seen.add(m.index);
          if (OTHER_TEXTS.some(([f, t]) => f === rel && t === title)) continue;
          const after = AFTER.exec(line.slice(m.index + m[0].length));
          const before = line.slice(0, m.index);
          const last = [...before.matchAll(new RegExp(FILE, 'g'))].at(-1)?.[1];
          const named = after ? after[1] ?? last : BEFORE.exec(before)?.[1];
          out.push({ where: `${rel}:${n + 1}`, own, file, title, names: named ? target(named) : null, text: line.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60) });
        }
      }
    }
  });
  return out;
}
/** The titles written with no quotes right after a file of the skill («skills/event/SKILL.md, Archiving sessions») that is not theirs. */
export function unquoted(rel, text) {
  const out = [];
  plain(rel === 'README.md' ? text.replace(LIST_060, '') : text).split('\n').forEach((line, n) => {
    for (const m of line.matchAll(/((?:[\w$.{}-]+\/)*event\/[\w-]+\.md|\/baton:event)[,:;]? \(?/g)) {
      const rest = line.slice(m.index + m[0].length);
      const hit = entries.find((e) => e.names.some((x) => rest.startsWith(plain(x))) && e.file !== target(m[1]));
      if (hit) out.push(`${rel}:${n + 1}: ${hit.title} is in ${hit.file}, not in ${m[1]}`);
    }
  });
  return out;
}
export const wrong = (list_) => list_
  .filter((m) => (m.names === null ? m.own !== m.file : m.names !== m.file))
  .map((m) => `${m.where}: "${m.title}" is in ${m.file === 'SKILL.md' ? '/baton:event' : m.file} and the mention names ${m.names ?? 'no file'}: …${m.text}…`);

const walk = (rel) => (fs.statSync(path.join(root, rel)).isDirectory() ? fs.readdirSync(path.join(root, rel)).flatMap((f) => walk(`${rel}/${f}`)) : [rel]);
const texts = Object.fromEntries(eventFiles.map((f) => [f, read(`${EVENT}/${f}`)]));

test('no file of the event skill passes the 60,000 characters a compaction and one Read give back (0b, D-107)', () => {
  for (const [f, text] of Object.entries(texts)) assert.ok(text.length <= LIMIT, `${f}: ${text.length} characters, ${LIMIT} at most: move a section to the file of the event that needs it`);
});

test('the map of the event skill\'s sections is what its files hold (0b, D-107)', () => {
  assert.deepEqual(Object.keys(MAP).sort(), eventFiles);
  assert.deepEqual(mapErrors(texts), []);
});

test('every mention of a section of the event skill names the file that holds it (0b, D-107)', () => {
  const files = ['skills', 'prompts', 'agents', 'templates', 'scripts', 'README.md'].flatMap(walk).filter((f) => /\.(md|mjs|json)$/.test(f) && !f.startsWith('scripts/test/'));
  const all = files.flatMap((f) => mentions(f, read(f)));
  assert.ok(all.length > 150, `${all.length} mentions`);
  assert.deepEqual(wrong(all), []);
  assert.deepEqual(files.flatMap((f) => unquoted(f, read(f))), []);
});

// "Where the rule of each answer is" in answer.md: what waits, its buttons, the files of its rule.
const answers = texts['answer.md'].split('## Where the rule of each answer is')[1].split('\n## ')[0].split('\n')
  .filter((l) => l.startsWith('| ')).slice(1).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));

test('answer.md names the rule of each kind of waiting the script takes, in files that exist (F-2 of the review of part 5, D-107)', () => {
  for (const kind of WAITING_KINDS) {
    const rows = answers.filter(([what]) => what.includes(`\`${kind}\``));
    assert.ok(rows.length, `"${kind}" has no row in "Where the rule of each answer is": what waits, its buttons and the file of its rule`);
    for (const [what, , rule] of rows) assert.match(rule, /below|\w\.md`|\/baton:\w+`/, what);
  }
  for (const [what, , rule] of answers) {
    for (const [, file] of rule.matchAll(/`((?:PLUGIN\/)?[\w/-]+\.md)`/g)) {
      assert.ok(fs.existsSync(path.join(root, file.startsWith('PLUGIN/') ? file.slice(7) : `${EVENT}/${file}`)), `${what}: ${file}`);
    }
  }
});

// Each row of the table, by words of what waits that only it has, and the first file it names, the one that asks.
const ROWS = [
  ['`question` of a part', 'below'], ['`question` with `finalReview`', 'deliver.md'],
  ['a row of it on Fable', 'start.md'],
  ["what takes a Fable row's place", 'start.md'],
  ['`pause` before a part', 'below'], ['`pause` with `inside`', 'below'],
  ['stopped twice or gone', 'stops.md'], ['the run folder not writable', 'stops.md'], ['a part whose own result is', 'stops.md'], ['a part whose Critic or audit rounds ran out', 'stops.md'],
  ['a start the app refused', 'start.md'], ["a check of a part's `done`", 'done.md'], ['a message the app refused', '/baton:event'],
  ['something lost after a wait', 'resume.md'], ['`blocked` with `findings`', 'below'], ['in the final review', 'deliver.md'],
  ['in a step of the close', 'close.md'], ['by a hook', 'start.md'], ['a branch that diverged', 'reopen.md'],
  ['`publish`', 'below', true], ['`publish` with `size`', 'below'], ['`publish` with `localCi`', 'below'],
  ['`quota`', 'below'], ['`start`', 'below'], ['`machine`', 'start.md'], ['`prep`', 'start.md'], ['`resource`', 'resources.md'], ['`userReview`', 'close.md'],
  ['a red CI after the delivery', 'reopen.md'], ["a `FIX-<n>`'s raise", 'reopen.md'], ['a raise of the pending rows, or a change of one by the person', 'PLUGIN/prompts/models.md'], ['a part at work below its row', 'below'], ['the same for the next ones', 'PLUGIN/prompts/supervisor.md'],
  ['a run `paused`', 'resume.md'], ['they updated baton', 'resume.md'], ['`done-not-delivered`', '/baton:status'],
];

test('each row of answer.md\'s table is there, once, and names first the file that asks (rounds 2 and 3 of the review of part 5, D-107)', () => {
  const first = (rule) => rule.match(/\bbelow\b|(?<=`)(?:(?:PLUGIN\/)?[\w/-]+\.md|\/baton:\w+)(?=`)/)?.[0];
  for (const [words, file, whole] of ROWS) {
    const rows = answers.filter(([what]) => (whole ? what === words : what.includes(words)));
    assert.deepEqual(rows.map(([, , rule]) => first(rule)), [file], words);
  }
  assert.equal(answers.length, ROWS.length, 'a new row goes in ROWS too');
});

test('a wait whose file gives its answer no step has one, "any other wait" (the list of D-107, D-111)', () => {
  const rule = (words) => answers.find(([what]) => what.includes(words))[2];
  for (const words of ['a part whose own result is', "a check of a part's `done`", 'a message the app refused', 'something lost after a wait', 'in the final review', 'by a hook']) assert.match(rule(words), /"any other wait" below/, words);
  assert.match(rule('a run `paused`'), /do not say to go on, below/);
  const said = texts['answer.md'].split('- **any other wait**')[1] ?? '';
  for (const words of ['They ask something, or settle nothing', 'It is mended, or try again', 'How to do it', 'Go on without it, or take it as it is']) assert.ok(said.includes(`**${words}**`), words);
});

test('every body and comment baton writes for gh is cleaned right before it goes, and its brief tells a session so (0.7.0, D-111)', () => {
  const all = ['skills', 'prompts'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).map((f) => `${d}/${String(f).replace(/\\/g, '/')}`)).filter((f) => f.endsWith('.md'));
  let sent = 0;
  for (const f of all) for (const line of read(f).split('\n')) {
    for (const m of line.matchAll(/gh pr (?:create|edit|comment|review)[^`]*--body(?:-file)?[ =]([^`\s]+)/g)) {
      if (m[1] === '<runDir>/report.md') continue; // report.mjs cleans it
      sent += 1;
      const file = m[1].split('/').pop();
      const before = line.slice(0, m.index);
      const at = before.lastIndexOf('clean it');
      assert.ok(at > before.lastIndexOf(`${file}`) && before.includes(file), `${f}: ${m[0]} goes out with no cleaning after it is written`);
    }
  }
  assert.equal(sent, 3);
  const step = texts['deliver.md'].split('## 4. Publish, repo by repo in the order')[1].split('\n## ')[0];
  assert.match(step, /scripts\/clean\.mjs" "<runDir>\/state\.json" <file>/);
  assert.match(step, /--title "<the title printed>"/);
  assert.match(read('templates/brief.md'), /"\{\{scripts\}\}\/clean\.mjs" "\{\{worktree\}\}" <file>/);
});

test('a check not seen on the base, and a reviewed HEAD with nothing after it, ask nothing of anyone (0.7.0, D-111)', () => {
  assert.match(texts['reopen.md'], /«On the base: green \| red \| not seen»[^\n]*\*\*Green, or not seen\*\*[^\n]*judged by its own log[^\n]*no question about the base/);
  assert.match(texts['done.md'], /`reviewedHead:` alone that names each repo's HEAD[^\n]*holds:[^\n]*Otherwise, one without the other:/);
});

test('step 4 sends the report after every pull request is checked, and nowhere before (F-1 of round 2 of part 9, D-111)', () => {
  const step = texts['deliver.md'].split('## 4. Publish, repo by repo in the order')[1].split('\n## ')[0];
  const at = ['gh pr create --base', '- After a pull request is created or updated, check it', '- **The report goes out last**', '- A step that fails stops the delivery there'].map((w) => step.indexOf(w));
  assert.ok(at.every((n, i) => n > (at[i - 1] ?? -1)), `in their order: ${at}`);
  const out = [...step.matchAll(/--body-file <runDir>\/report\.md|`report\.mjs`/g)].map((m) => m.index);
  assert.ok(out.length >= 3 && out.every((n) => n > at[2] && n < at[3]), `the report outside its step: ${out}`);
});

test('the status an answer writes is told by the state, a phase\'s file has its message, and a first part held opens the sessions ahead (rounds 3 and 4 of the review of part 5, D-107)', () => {
  const rule = (words) => answers.find(([what]) => what.startsWith(words))[2];
  for (const kind of ['`quota`', '`start`']) for (const f of ['deliver.md', 'close.md', 'PLUGIN/skills/run/hooks.md']) assert.ok(rule(kind).includes(`\`${f}\``), `${kind}: ${f}`);
  const said = texts['answer.md'].split('**The status is told by the state**')[1]?.split(' Then:\n')[0] ?? '';
  const cases = ['`running` with `closing.phase: null`, when the answer ends a phase', 'or answers a wait that no phase asks (a pause, a `prep` step, the machine check, a yes to publish other than the local CI\'s comment, the findings register\'s `start` or `delivery`)', 'unless its file gives another status', '`closing`, while a phase is on', 'or when the answer starts one', 'the one the run has, when `waiting` was set over another', 'else `running`'].map((c) => said.indexOf(c));
  assert.ok(cases.every((at, n) => at > (cases[n - 1] ?? -1)), `the cases, in their order: ${cases}`);
  assert.doesNotMatch(texts['answer.md'], /`set` with `status: running` and `waiting: null`; the one line/);
  for (const kind of ['`machine`', '`prep`']) assert.match(rule(kind), /batches 8 and 9 of `PLUGIN\/skills\/run\/SKILL\.md` too, with "The sessions opened ahead" in `start\.md`/, kind);
});

test('whose turn an end is goes by `closing.phase`, never by the status `closing` (round 4 of the review of part 5, D-107)', () => {
  const skill = texts['SKILL.md'];
  const files = skill.split('**while a phase is on** (`closing.phase` not null and `current` `done`), whatever the run\'s status')[1]?.split('\n')[0] ?? '';
  for (const [phase, file] of [['review', 'final'], ['deliver', 'deliver'], ['local-ci', 'ci'], ['steps', '<step>'], ['close', 'close']]) assert.match(files, new RegExp(`\`${phase}\`[^;]*\`result-<current>-(?:after-merge\\.md\` when it exists, else \`result-<current>-)?${file}\\.md\``), phase);
  for (const f of ['SKILL.md', 'resume.md', 'deliver.md']) assert.doesNotMatch(texts[f], /(?:while|when) the run is `closing`|the run is not `closing`|own file while `closing`/i, f);
  assert.match(texts['deliver.md'].split('## A phase\'s result')[1], /^\s+While a phase is on [^\n]*whatever the run's status[^\n]*the session of `current`, of one started for the phase or of its `subagent`[^\n]*one opened ahead that ends `blocked` during a partial delivery is no failed step/);
  // A run paused holds it, a `done` too, before the cases of a part's result (round 5).
  assert.match(skill, /\*\*any result while the run is `paused`\*\*[^\n]*\n  - \*\*a phase's\*\* \(step 1\), a `done` too, first: nothing is checked or sent\. `paused\.held` keeps it/);
  assert.match(texts['deliver.md'], /goes by `closing\.phase` \(D-107\)[^\n]*Two cases go first: only a run `paused` holds the result[^\n]*"The account's usage limit" in `limit\.md`/);
});

test("whether a session stopped on the usage limit is `limit.mjs`'s to say, never a `tail` of a path nobody has (the Critic of part 5, round 2, D-107)", () => {
  for (const [f, text] of Object.entries(texts)) assert.doesNotMatch(text, /\btail -n|last lines of its transcript/, f);
  const rule = texts['limit.md'].split("**The account's usage limit** (36")[1].split('- **The pause\'s writes:**')[0];
  assert.match(rule, /`node "PLUGIN\/scripts\/limit\.mjs" "<runDir>\/state\.json" --part <X>`[^\n]*`\{ found, transcript, limit, at, resetsAt, words, error, result, decide \}`/);
  for (const flag of ['--app-continue', '--person', '--session <id>', '--result <path>', '--said <']) assert.ok(rule.includes(`\`${flag}`), flag);
  // The script decides (round 11), and the text says what each answer is, all six and no other.
  const answers = rule.split('- **Do what `decide.do` prints:**\n')[1]?.split(/\n- /)[0] ?? '';
  assert.deepEqual([...answers.matchAll(/\*\*`(\w+)`\*\*/g)].map((m) => m[1]), ['pause', 'send', 'hold', 'resume', 'stop', 'none']);
  const source = read('scripts/limit.mjs');
  assert.deepEqual([...new Set([...source.matchAll(/do: (?:\w+ \? )?'(\w+)'(?: : '(\w+)')?|answer\('(\w+)'|const stay = [^\n]* \? '(\w+)' : '(\w+)'/g)].flatMap((m) => m.slice(1)).filter(Boolean))].sort(), ['hold', 'none', 'pause', 'resume', 'send', 'stop']);
  assert.match(answers, /\*\*`pause`\*\*: the pause's writes below, with `decide\.resumeAt`[^\n]*At a run already `paused`, only those two[^\n]*`paused\.reason` stays/);
  assert.match(answers, /\*\*`send`\*\*[^\n]*`decide\.message` goes in this turn, or with `decide\.phase` that phase's own message[^\n]*`sent: 1`, the result's `resultAt`, no `stalled` and no push\. Just before, one more `get_session` of it, alone: running[^\n]*nothing is sent[^\n]*idle, one message of writes, the STATE first/);
  // The message never goes before the STATE that counts it (the replay in the lab, D-112); every start prompt asks for the whole of implementer.md.
  assert.match(texts['SKILL.md'], /## 3\. Write, in one message\n\nThe STATE goes first in it, never in a later message than a SendMessage it counts[^\n]*Only the start message of a session opened ahead/);
  for (const f of ['event/start.md', 'run/SKILL.md']) {
    const reads = read(`skills/${f}`).match(/Read `<workerRunDir>\/implementer\.md`[^,(]*,?[^,(]*/g);
    assert.ok(reads?.length && reads.every((r) => r.includes('whole, to its last line')), `${f}: ${reads}`);
  }
  assert.match(answers, /\*\*`stop`\*\* \(a limit with no reset known[^\n]*`stalled` and its escalation included\. The app's `words`, or its `error`[^\n]*quoted in the line and in that escalation/);
  assert.match(rule, /\*\*When it is called:\*\* a result `paused`, `blocked` or `failed` whose `reason` is the usage limit[^\n]*the watchdog's stopped part[^\n]*the phase's own session that ended with no new result[^\n]*before «end your turn with the baton-result block»/);
  assert.match(texts['SKILL.md'], /\*\*paused\*\* at a run that is not `paused`, or \*\*blocked\*\* or \*\*failed\*\*, with the usage limit as its `reason`: "The account's usage limit" in `limit\.md`/);
  assert.match(texts['resume.md'], /One that stopped on the usage limit goes by `limit\.mjs --person`/);
  assert.match(texts['resume.md'], /But `limit\.mjs --person` goes first[^\n]*its `pause` or its `send` takes the place of that message\. At `none` this is the watchdog's check/);
  assert.match(texts['resume.md'], /The app's own continue runs them the same way when `limit\.mjs --app-continue` prints `resume`/);
  assert.match(texts['stops.md'], /\*\*On the usage limit\*\*: `limit\.mjs`'s `decide`[^\n]*goes first, and what it prints is done\. The next points are for its `stop` and `none`/);
  assert.match(texts['stops.md'], /\*\*Still stopped\*\*[^\n]*when `limit\.mjs` gave an `error`, or a `stop`, the app's words, quoted/);
  assert.match(read('skills/status/SKILL.md'), /`limit\.mjs` first, and what it decides; then, the first time[^\n]*\n/);
  assert.match(read('skills/status/SKILL.md'), /«para» at a run paused for the limit is written, `set` `paused\.reason: "person"`/);
  for (const f of ['SKILL.md', 'answer.md']) assert.match(texts[f], /`get_session` for its session, its result file, the result's time and `limit\.mjs`/, f);
  // A report of `/baton:status` asks it too, before it says that a part stopped with no reason (0.7.0, part 10).
  assert.match(read('skills/status/SKILL.md'), /«stopped without a result», or «stopped by the usage limit»[^\n]*`node "\$\{CLAUDE_PLUGIN_ROOT\}\/scripts\/limit\.mjs" "<runDir>\/state\.json" --part <X>`/);
  // Whose limit it is comes after the call and before what it prints is done (the join, D-108).
  assert.match(rule, /prints `\{ found[\s\S]*\*\*Whose limit it is\*\*, before a `pause`, a `stop` or a `hold` is done[\s\S]*the call's `words` name Fable's limit[^\n]*A `stop` or a `hold` with no such name is the account's[\s\S]*`decide\.resumeAt` is 5 hours away or less[\s\S]*\*\*Do what `decide\.do` prints:\*\*/);
  assert.match(rule, /\*\*`hold`\*\*[^\n]*nothing goes into `paused\.held` but Fable's limit, above/);
  // Step 1 makes the call for a part, and "Reconciling" sends a phase's session to its rule (F-2).
  assert.match(texts['SKILL.md'], /when the current part is `working` in a session and the event is not a turn end of it[^\n]*`node "PLUGIN\/scripts\/limit\.mjs" "<runDir>\/state\.json" --part <current>`/);
  assert.match(texts['SKILL.md'], /\*\*while a phase is on, its session:\*\*[^\n]*none new: "With a phase on" in `limit\.md`/);
  // The phase's message after a `paused` result names what that session left written, a new session's prompt too (F-3).
  const again = texts['resume.md'].split('**During the delivery or the close**')[1].split('\n## ')[0];
  assert.match(again, /After a result that came back `paused`, or with `decide\.pauseFile`, that ending adds «Read `pause-<current>\.md` in the run folder first, if it exists\.»/);
  assert.match(again, /a new session, by the phase, as that section says, its prompt with that same ending, the `pause-<current>\.md` included/);
});

test('what a limit of the whole account stops is said where the row `usage-limit-wake` is written, offered and explained (the Critic of part 5, round 3, D-107)', () => {
  const unseen = texts['limit.md'].split('**What stays unseen until this chat\'s next turn**')[1]?.split('\n')[0] ?? '';
  assert.match(unseen, /do not count on it to wake it[^\n]*a limit of the whole account \(session, 5-hour, weekly\) stops this chat too: nothing is written, pushed or scheduled/);
  assert.match(unseen, /the app's, not a word of the person[^\n]*`wake: true` and no `person`/);
  assert.match(texts['answer.md'], /The message the app writes by itself after a usage limit's reset[^\n]*is not theirs: "The account's usage limit" in `limit\.md`, with `limit\.mjs --app-continue`\. It ends no `waiting`, answers no question/);
  const run = read('skills/run/SKILL.md');
  // The yes says it with both of its conditions (D-113).
  assert.match(run, /`usage-limit-wake`, «si se acaba tu semana, o la parte siguiente no cabe en lo que queda, esperar al reinicio y seguir por mi cuenta, con la app abierta»/);
  // «Solo» was read as «only» (six readers).
  assert.match(run, /«by myself» is «por mi cuenta», never «solo»/);
  assert.match(read('README.md'), /\*\*When it does not help\*\* \(D-107\): a limit of your whole account/);
});

test('the five rows of the yes are said in one line of the block, and offered nowhere else (5, D-113)', () => {
  const run = read('skills/run/SKILL.md');
  const line = run.split('**What the yes includes:**')[1].split('\n')[0];
  const at = Object.keys(YES_ROWS).map((row) => line.indexOf(`\`${row}\`, `));
  assert.ok(at.every((n) => n !== -1) && at.every((n, k) => k === 0 || n > at[k - 1]), String(at));
  const said = [...line.matchAll(/«([^»]*(?:«[^»]*»[^»]*)*)»/g)].map((m) => m[1]);
  assert.ok(said.length >= 6 && said.slice(1).every((x) => !/[`_]|\w-\w+-/.test(x)), said.join(' · '));
  assert.match(run, /«Te parará, previsto: nada\.»/);
  assert.match(run, /\*\*Unplanned\*\*, always: «Imprevisto: te escribo, y esa parte espera tu respuesta, si pregunta algo que solo tú decides, si se le acaban las rondas de revisión, si algo falla dos veces o si la app no deja pasar un mensaje\.»/);
  // A pause that asks nothing is gone past, and a go-ahead before each part is always offered (six readers).
  assert.match(line, /`plan-pause`, [^;]*«pasar de largo la pausa antes de D, que no te pide nada»/);
  assert.match(run, /«pregúntame antes de cada parte», «sin subagente»\.» The first always/);
  // A row that neither the yes nor a delegation covers is said among the planned stops, each with its words.
  const planned = run.split('**Planned:**')[1].split('\n')[0];
  for (const row of ['subagent-implementer', 'usage-limit-wake']) assert.match(planned, new RegExp(`\`${row}\`(?: \\([^)]*\\))?, «[^»]+`), row);
  // A session the app does not open leaves a card with `subagent-implementer` out, and never by `next-part` (D-114).
  assert.match(planned, /`subagent-implementer`, «[^»]*tarjeta[^»]*»; `next-part`, nothing more than its go-aheads/);
  // «Pregúntame antes de cada parte» is a pause before each, in the table and after the yes.
  for (const f of ['skills/run/SKILL.md', 'prompts/supervisor.md']) assert.match(read(f), /`pauseBefore: true` with `pauseStep: "your go-ahead"` in each later part with no step of theirs before it, whether or not it has a pause/, f);
  // A later «sigue sin parar» takes them out, one pause alone gets one too, and an added part says whether its pause has a step.
  assert.match(read('prompts/supervisor.md'), /\(«pregúntame antes de D»: in D alone\)\. A later word that the run goes on by itself \(«sigue sin parar»\) also puts back, in the same STATE, `pauseStep: null` in each part whose step is `your go-ahead`/);
  assert.match(run, /one STATE `addendum` with[^\n]*`addParts` \([^)]*`pauseBefore`, `pauseStep`, `pauseDeliver`/);
  // The proposal's row ids beside the sentences of `alwaysAsk` outlive the launch, and a table of 0.7 asks for no click.
  assert.match(run, /`authority\.alwaysAsk` stays as the proposal wrote it, with its row ids/);
  assert.match(run, /\*\*A table of 0\.7\*\* is one with no `yesIncludes` of its own \(`proposal\.yesIncludes`, or `addendum\.yesIncludes` in an addendum\)[^\n]*nothing is called and it goes on as "Still below"/);
  const files = ['skills', 'prompts'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).map((f) => path.join(d, String(f)))).filter((f) => f.endsWith('.md')).concat('README.md');
  for (const f of files) assert.doesNotMatch(read(f), /[Oo]ffered (?:at the launch|for delegation|, off unless)|Offered, off unless|delegations? (?:the launch )?offer(?:s|ed)|proposal offers|launch offers|buttons before the launch"|Turn on the new rows|Delegate while you are away/, f);
});

test('no turn raises above this chat on its own but the yes to a table that says so (2, D-113)', () => {
  const rule = texts['SKILL.md'].split('**What an automated turn never asks for**')[1].split('\n')[0];
  assert.match(rule, /nor any turn on its own[^\n]*They are made only on their word: this chat's own, once, with the yes to a table[^\n]*«sube B»/);
  assert.match(rule, /\*\*Words that say they are leaving\*\* \(«me voy», «a dormir», «no estaré»\) ask for no click[^\n]*«Sin parar» does not say it, nor does `next-part`/);
  const run = read('skills/run/SKILL.md');
  assert.match(run, /\*\*A yes that says they are leaving\*\* \(«me voy», «a dormir», «no estaré»\): no call[^\n]*«sin parar» does not[^\n]*are opened all the same/);
  assert.doesNotMatch(run, /`openAhead` 0 (?:when|in the)|it is 0 again/);
  for (const [f, text] of Object.entries({ ...texts, 'run/SKILL.md': run, 'models.md': read('prompts/models.md') })) assert.doesNotMatch(text, /in a turn of the person,? (?:to|up to) the row|up to this chat's in an automated turn|in an automated turn,? (?:no further than|never above this chat's)|above this chat's too|raises? (?:them|it) to the row's effort|the effort goes to the row/i, f);
});

test('a usage limit in a phase pauses the phase, not the part, and its own message goes again (the Critic of part 5, F-1, D-107)', () => {
  const limit = texts['limit.md'].split('**With a phase on**')[1].split('- **Without the row')[0];
  for (const said of ['`"parts": []` and `"from": "closing"`', 'leaves `closing.phase` as it is', 'it stays `done`', 'the phase\'s own message goes again']) assert.ok(limit.includes(said), said);
  // A question of another part stands through the pause; and a turn the limit cut leaves no block, so `limit.mjs` reads the transcript first (round 7 and the Critic's second).
  // The question of `current` too (the Critic's round 4, F-1).
  assert.match(limit, /the run's `waiting` goes whole in `paused\.waiting`, whichever part it names: that question still stands\. Null only for one of `current` with `noResult`, or of kind `start`/);
  assert.match(texts['limit.md'], /\*\*Not a `none` with `by: "waiting"`\*\*[^\n]*the quiet row alone, nothing sent or counted, the question stands, and the line adds `decide\.say`/);
  assert.match(texts['stops.md'], /with `by: "waiting"`, nothing: its question stands/);
  // A pause goes on: a new result and a session at work are looked at first, and its own question is asked, never passed (review round 12, F-5).
  const goesOn = texts['resume.md'].split('## Resuming a paused run')[1];
  assert.match(goesOn, /its result file with the result's time[^\n]*`get_session` of its session/);
  assert.match(goesOn, /What came or went on in the pause, first\*\*[^\n]*\*\*new\*\* result[^\n]*not in `paused\.held` is handled as one there[^\n]*\*\*running\*\*[^\n]*nothing is sent to it/);
  assert.match(goesOn, /`paused\.waiting` is its own question\*\*[^\n]*nothing is sent/);
  assert.match(limit, /at `stop`, which no one else would tell, escalates as "Still stopped" in `stops\.md`, with the app's words/);
  assert.match(texts['resume.md'], /A `paused\.waiting` of another part[^\n]*asked again beside that message/);
  assert.match(texts['deliver.md'].split('## A phase\'s result')[1].split('\n## ')[0], /ends with no new result\*\*[^\n]*Before the message that asks for the block, `limit\.mjs` decides: "The account's usage limit" in `limit\.md`/);
  assert.match(limit, /"Reconciling"[^\n]*makes the same call and does what it prints, but at `none` does nothing more/);
  // The limit is looked at before D-109's count of the turn ends with no result, for a part and for a phase: only a `stop` or a `none` is counted (the join, D-111).
  assert.match(texts['SKILL.md'], /the file is stale\. \*\*First, `limit\.mjs`\*\* \("The account's usage limit" in `limit\.md`, a phase's turn too\): with a `decide` other than `stop` or `none`, or `by: "waiting"`, the turn goes by that section, and nothing below counts it\. Otherwise STATE `update` with `part`, `"noBlock": true`/);
  assert.match(texts['limit.md'], /\*\*Only these two are counted in `noBlock`\*\*[^\n]*in a run `paused` in `paused\.waiting`: with a reset known, the limit is why that session was silent/);
  assert.match(texts['resume.md'], /\*\*alive and idle\*\*, when `limit\.mjs --person` prints `pause`[^\n]*is paused for the limit, and nothing is sent/);
  const [again, paused] = [texts['resume.md'].split('**During the delivery or the close**')[1], texts['resume.md'].split('## Resuming a paused run')[1]];
  for (const [phase, message] of [['review', 'final review'], ['deliver', 'entrega'], ['local-ci', 'local ci'], ['steps', 'close step'], ['close', 'close']]) assert.match(again, new RegExp(`- \`${phase}\`: \`baton · ${message}: `), phase);
  assert.match(paused, /\*\*With a phase on\*\*[^\n]*\*\*the phase's own message goes again to its session\*\*, never «continue part <X>»/);
  assert.match(paused, /with a phase on, `closing` in place of `paused\.from`/);
  assert.match(texts['start.md'], /- \*\*No machine check\*\* \(D-107\)/);
  // What this chat sends for a phase is in the quiet path's list, since a part's `done` reads the same.
  for (const message of ['final review', 'entrega', 'local ci', 'close step', 'close:', 'after merge:']) assert.ok(texts['SKILL.md'].split('has sent that session nothing since')[1].split('\n')[0].includes(`\`${message}\``), message);
});

test('a question asked in a pause, the words kept for a phase, and the words held for a close step each say what holds (the join, D-111)', () => {
  assert.match(texts['SKILL.md'], /\*\*In a run `paused`\*\*, whatever this skill writes as `waiting` goes in `paused\.waiting`, with no `status`/);
  assert.match(texts['stops.md'], /In a run `paused` it is `paused\.waiting` with no `status`[^\n]*starts nothing/);
  assert.match(texts['stops.md'], /«I'll look at it»: [^\n]*In a run `paused`: `set` `paused\.waiting: null` alone/);
  const resume = texts['resume.md'].split('## Resuming a paused run')[1];
  assert.match(resume, /The first that applies: `paused\.answered`, before the result it came with/);
  const words = resume.split('**Their words on a phase**')[1].split('Then, after that loop')[0];
  for (const phase of ['review', 'local-ci', 'steps', 'deliver', 'close']) assert.match(words, new RegExp(`\\*\\*[^\\n]*\`${phase}\`[^\\n]*:\\*\\*`), phase);
  // The person's own arrow is no mark of a line already handled.
  assert.match(texts['close.md'], /a line without `→ FIX-` or `→ a new plan`/);
  for (const [f, text] of Object.entries(texts)) assert.doesNotMatch(text, /without a `→`/, f);
});

test('a file read once is read again after a compaction: one phrase says it (the Critic of part 5, F-2, D-107)', () => {
  for (const [f, text] of Object.entries(texts)) assert.doesNotMatch(text, /(?:not yet|already) in this conversation(?!, as the last STATE printed)/, f);
  assert.match(texts['SKILL.md'], /`supervisor\.md`, `models\.md`[^\n]*«whole in this conversation» means this/);
});

test('each place that ends a phase gives the run\'s status beside it (round 5 of the review of part 5, D-107)', () => {
  const places = Object.entries({ ...texts, 'hooks.md': read('skills/run/hooks.md') })
    .flatMap(([f, text]) => [...text.matchAll(/`closing\.phase: null`/g)].map((m) => [f, text.slice(Math.max(0, m.index - 220), m.index + 120)]));
  assert.ok(places.length >= 12, `${places.length} places`);
  for (const [f, near] of places) assert.match(near, /`status: (?:running|waiting|delivered|done-not-delivered)`|`running` with `closing|the status (?:back to what it was|of its case)/, `${f}: ${near}`);
  const open = texts['deliver.md'].split('the second records them')[1].split('\n')[0];
  assert.match(open, /^[^;]*`status: running`, `waiting: null` and `closing\.phase: null`[^;]*; the third writes the same `set`/);
});

test('each button a question of the event skill offers is in answer.md\'s table (F-2 of the review of part 5, D-107)', () => {
  const same = (b) => b.replaceAll('`', '').replace(/<[^>]*>/g, '<>').replace(/\.$/, '');
  const known = new Set(answers.flatMap(([, buttons]) => [...buttons.matchAll(/«([^»]+)»/g)].map((m) => same(m[1]))));
  const missing = [];
  let seen = 0;
  for (const [f, text] of Object.entries(texts)) {
    // From the word «button» to the end of its sentence, and any two offered with a slash.
    const offered = [...text.matchAll(/\bbuttons?\b[^\n]*?(?:\. |\.\n|\n|; )/g)].map((m) => m[0]).concat([...text.matchAll(/«[^»]+»(?: \([^)]*\))? \/ «[^»]+»/g)].map((m) => m[0]));
    for (const [, b] of offered.join('\n').matchAll(/«([^»]+)»/g)) { seen++; if (!known.has(same(b))) missing.push(`${f}: «${b}»`); }
  }
  assert.ok(seen > 40, `${seen} buttons`);
  assert.deepEqual([...new Set(missing)], []);
});

test("what the usage limit's texts say and no other test held (review round 13 of part 5, F-3 and F-6)", () => {
  const start = texts['limit.md'], answer = texts['answer.md'], skill = texts['SKILL.md'];
  assert.match(start, /At this or a `pause`, their words that ask to go on now \(«ya»\), that say they lifted the limit, or «sigue» once more after this answer, go on: `resume`, or `send`'s message\./);
  assert.match(start, /One of the limit's own \(`decide\.paused`\) gets its wake now, as the rows below say, unless a word of theirs cancelled one in this pause\./);
  assert.match(start, /a call that fails, or prints no `decide`, is a `none` too/);
  assert.match(answer, /at a run already `paused` for the usage limit too, which makes the pause theirs \(`paused\.reason: "person"`\)/);
  assert.match(answer, /With `by: "waiting"` their answer goes out all the same, and the line adds `decide\.say`; an answer that goes to no session[^\n]*`limit\.mjs` is called again after its STATE/);
  assert.match(skill, /\| any with the usage limit as `reason` \| `limit\.md`, with those of its status \|/);
  // The route of the words the limit cut, whole: the row for the app's continue, the file it opens, its sentence, and the section that one names.
  const row = /^\|[^|]*the app's own «I hit my usage limit…» \|([^|]*)\|$/m.exec(skill)?.[1] ?? '';
  assert.match(row, /for the last two, `limit\.md` in its place \(it says when `answer\.md` too\)/);
  const [, file, section] = /no `person` \(\*\*but with words of theirs just before it that no STATE handled\*\*, those are their answer: Read `([^`]+)`, "([^"]+)"\)/.exec(start) ?? [];
  const named = (texts[file] ?? '').split(/^## /m).find((s) => s.startsWith(`${section}\n`)) ?? '';
  assert.match(named, /\*\*Words of theirs that the limit cut before this chat handled them\*\*[^\n]*are still their answer: the app's continue handles them as theirs, `person` and all/);
  assert.match(texts['resume.md'], /\n\n   \*\*With `waiting` set\*\*, whatever the status: ask that question again/);
  assert.match(texts['resume.md'], /\*\*Restarted already\*\*, the cause is the old text still in this chat: load `\/baton:event` again and use the scripts of the folder it names/);
  // A pause keeps the register's own wait, and the part or the phase goes on beside it (round 14, F-4).
  assert.match(texts['resume.md'], /`paused\.waiting` is its own question\*\* \([^\n]*a `noResult`, the findings register's own, whose question is of the register alone/);
  assert.match(texts['resume.md'], /passed over here, and the findings register's own, asked beside the phase's message\)/);
  assert.match(skill, /`--person` at «sigue», `--app-continue` at the app's own message/);
});

test('a part with no session goes down one chain, whose third step asks nobody, and the card is only for a run without that yes (1, D-114)', () => {
  const chain = texts['start.md'].split('**When the app will not start it** (')[1].split('**A session for the close\'s work**')[0];
  const at = ['1. **`start_session`**, only with this chat at the row\'s effort or above, as `get_session` of `self` gives it in this turn',
    '2. **A live session of the run at the row takes the part**', '3. **A subagent of this chat does the part**, in the background, with `subagent-implementer`',
    '4. **Without that yes**', '- **`start_session` at this chat\'s effort**', '- **the live session below the row**', '- **the card.**', '- **the question.**'].map((w) => chain.indexOf(w));
  assert.ok(at.every((n, k) => n > (at[k - 1] ?? -1)), `in their order: ${at}`);
  assert.match(chain, /With `subagent-implementer` in the yes it ends in step 3, and nobody is asked for a click/);
  assert.match(chain, /3\. \*\*A subagent[^\n]*No card, no question, no start below the row/);
  // `next-part` has no say in it: a card for the lack of that row is 0.7's.
  assert.doesNotMatch(chain, /next-part/);
  for (const f of ['skills/event/start.md', 'skills/event/answer.md', 'skills/event/deliver.md', 'prompts/supervisor.md']) assert.doesNotMatch(read(f), /before the card, (?:which|with `next-part`)|without `next-part`, takes no card/, f);
});

test('a session is opened ahead one at a time, with the memory read once before, in the launch and in any later turn of theirs (1, D-114)', () => {
  const rule = texts['start.md'].split('**The sessions opened ahead** (')[1].split('**A session opened ahead** waits')[0];
  assert.match(rule, /any later turn of theirs whose STATE prints `openDue`: after what they asked for and its writes, for the parts it names, never in a report\. \*\*One at a time\*\*/);
  const at = ['1. **The memory**, once in the turn, before the first: `node "PLUGIN/scripts/memory.mjs"`', '2. **The start**: `start_session`', '3. **Its state**', '**A start the app refuses ends the openings of the turn**'].map((w) => rule.indexOf(w));
  assert.ok(at.every((n, k) => n > (at[k - 1] ?? -1)), `in their order: ${at}`);
  assert.match(rule, /As many are opened as its `fits` says, `openAhead` at most; `null`[^\n]*limits nothing/);
  assert.match(rule, /`start_session` as any part's above[^\n]*wait for my message[^\n]*`status: waiting-start`/);
  const run = read('skills/run/SKILL.md');
  assert.match(run, /\*\*The launch opens the smallest of three\*\*: that, the parts after the first, and the `fits` of `node PLUGIN\/scripts\/memory\.mjs`/);
  assert.match(run, /\*\*Then the sessions opened ahead\*\*, one by one, each with its state, as "The sessions opened ahead" in `skills\/event\/start\.md` says: the parts this STATE names in `openDue`/);
});

test('no count of baton\'s stops a run: the one wait of kind `quota` is a message the app refused (3, D-114)', () => {
  const rule = texts['SKILL.md'].split('**The message quota** (')[1].split('\n## ')[0];
  assert.match(rule, /baton holds nothing by its own count[^\n]*no number of them warns or stops/);
  assert.match(rule, /- \*\*the start of a part\*\*[^\n]*down the chain of "When the app will not start it" in `start\.md`, in this turn, and nobody is asked/);
  assert.match(rule, /- \*\*any other\*\*: it is held[^\n]*"kind": "quota"[^\n]*"push": "\$now"[^\n]*Any word of theirs sends it/);
  // Only what a state of an earlier version holds is named, once.
  const files = ['skills', 'prompts', 'templates'].flatMap(walk);
  const said = files.flatMap((f) => [...read(f).matchAll(/warnedAt8|wakePushedAt|`?quota`? (?:at|is) `hold`|quota: "hold"|at 9 messages|hold at 9|`warn\+push`/g)].map((m) => `${f}: ${m[0]}`));
  assert.deepEqual(said, ['warnedAt8', 'wakePushedAt', 'at 9 messages'].map((w) => `${EVENT}/SKILL.md: ${w}`));
});

test('the pause worker\'s answer goes on with the run whether it comes in the turn or as a notice (D-89, D-114)', () => {
  const call = texts['stops.md'].split('- **The pause worker\'s call**')[1].split('\n  - **Any other delegated row**')[0];
  const at = ['`run_in_background: false` where the tool takes it', '**It is written before it is made**', '`"pauseWorker.call": { "id": null, "at": "$now", "part":', '**While it is set, its `part` waits for it, and every turn of this chat but «para», «stop» and the quiet ones settles it first**', 'cli-review.mjs" worker "<runDir>/state.json"`', '**Exit 0, answered:**', 'never asked for again', 'by message when it was opened ahead, else down the chain', '**Exit 3, at work:**', '**Exit 1, no answer:**', '**Until it is decided the script refuses**', 'with the part that waits for it in `"pauseWorker.call.part"`', '**«Para»** leaves it and its loan as they are, and sends that part nothing', '**«Stop»**: `TaskStop`'].map((w) => call.indexOf(w));
  assert.ok(at.every((n, k) => n > (at[k - 1] ?? -1)), `in their order: ${at}`);
  // The rule is there alone, and every turn that finds the call is sent to it: an event, a resume, «continúa», the report.
  assert.match(texts['SKILL.md'], /\| \\\* `pauseWorker\.call` set, in any turn \| "The pause worker's call" in `stops\.md` goes first/);
  assert.match(texts['SKILL.md'], /its run is the one that holds its id \(a part's `subagentIds`, `pauseWorker\.call`\)/);
  const [sigue, paused] = texts['resume.md'].split('## Resuming a paused run');
  for (const said of [sigue, paused]) assert.match(said, /\*\*With `pauseWorker\.call` set\*\*, "The pause worker's call" in `stops\.md` goes first/);
  assert.match(sigue, /\*\*With `current` `done` and no phase on\*\*, steps 2 and 3 send it nothing/);
  const status = read('skills/status/SKILL.md');
  assert.match(status, /For a `pauseWorker\.call`, `cli-review\.mjs worker "<runDir>\/state\.json"`[^\n]*said and not acted on/);
  assert.match(status, /the part that waits for a `pauseWorker\.call` gets none/);
  assert.match(read('agents/worker.md'), /First line, with nothing before it, since the chat may tell your answer by it: `Worker: done`/);
  // The check after a long wait holds only what uses what it checks, in both texts that call it.
  assert.match(sigue, /\*\*Only a step that uses the server, tab or login in question waits for the check\*\*/);
  assert.match(texts['answer.md'], /before the step that uses what it checks; the rest of their answer does not wait for it/);
  const files = ['skills', 'prompts', 'agents'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).map((f) => `${d}/${String(f).replace(/\\/g, '/')}`)).filter((f) => f.endsWith('.md'));
  for (const f of files) for (const line of read(f).split('\n')) assert.doesNotMatch(line, /(?:baton:worker|pause worker)[^.;]{0,120}in the foreground/, f);
});

test('a subagent of this chat is a session without a window: one call per piece of work, and each way it ends has its rule (1, D-114)', () => {
  const text = texts['subagent.md'];
  assert.match(text, /\*\*It is a session without a window\*\*[^\n]*this chat decides them the same way\. Its reviewers, Critics and auditors are subagents of its own/);
  assert.match(text, /\*\*One Agent call in the background does one piece of work, and the turn ends\*\*: a part whole, or what one message of a phase asks for/);
  // What it does is the script's to write, and each value is named where the field is.
  const field = read('skills/run/SKILL.md').split('- `subagent`, with `part`: ')[1].split('\n')[0];
  const call = text.split('## The call')[1].split('\n## ')[0];
  for (const step of SUBAGENT_STEPS) assert.match(field, new RegExp(`\`${step}[\` ]`), step);
  assert.doesNotMatch(text, /"step"/);
  assert.match(call, /`"subagent": \{\}`, whose `step`[^\n]*the script writes/);
  const at = ['1. **Its rules and the STATE first**, in one message with the call', '2. **The Agent call**', '`run_in_background: true`', '3. **After it**, STATE `"subagent": { "id":', 'A call that the app refuses is made once more'].map((w) => call.indexOf(w));
  assert.ok(at.every((n, k) => n > (at[k - 1] ?? -1)), `in their order: ${at}`);
  // Its prompt is a session's, with the file of what changes, which it reads again after a compaction: a summary would lose
  // the rules, and rule 5 of implementer.md, on disk, says the opposite of one. The call puts the file there, so a run
  // launched by an earlier version has it too, and the rules are nowhere else.
  assert.match(call, /Its `prompt` is the one its session would have started with, whole[^\n]*with the folder's sentences[^\n]*What that changes is in `<workerRunDir>\/subagent-rules\.md`, which wins over `implementer\.md` and the brief: read it whole before your first command, and the three again after any compaction/);
  assert.ok(call.indexOf('`cp "PLUGIN/prompts/subagent-rules.md" "<workerRunDir>/subagent-rules.md"`') < call.indexOf('Then STATE'));
  assert.doesNotMatch(text, /goes back to that chat's folder|waiting-monitor/);
  assert.match(read('skills/run/SKILL.md'), /`subagent-rules\.md` \(a copy, at each call of a subagent/);
  const rules = read('prompts/subagent-rules.md');
  assert.match(rules, /After a compaction of your context, read the three again/);
  assert.match(rules, /\*\*You have no inbox\*\* \(rule 13 of `implementer\.md`\)/);
  assert.match(rules, /The end of your turn is the end of this work\.\*\* Wait inside the turn for every command and subagent of yours, as rule 9 says; none outlives it\. Never end with `reviewing`, `waiting-start` or the `waiting-monitor` line/);
  assert.match(rules, /\*\*Without the Agent tool\*\*[^\n]*"By `claude -p`" in `implementer\.md`/);
  assert.match(read('prompts/implementer.md'), /^13\. \*\*Your inbox\*\*/m);
  // Its shell keeps no folder, which rule 5 counts on: the exception, for its own gates and for those of its reviewers.
  assert.match(rules, /Your shell goes back to that chat's folder after every call[^\n]*an exception to rule 5, each gate, install, step or `claude -p`, those of your own folder too, runs in one call with it:\n[^\n]*`cd "<its folder>" && <the command>`\n[^\n]*`Set-Location "<its folder>" -ErrorAction Stop; <the command>`/);
  assert.match(rules, /Your reviewers, Critics and auditors start in that chat's folder too[^\n]*The prompt of each gives every gate with its folder/);
  assert.match(read('prompts/implementer.md'), /do not join the `cd` to the gate, end with `status: question`/);
  // The app tells a subagent to write no report file, and baton reads nothing else.
  assert.match(rules, /The files that `implementer\.md` names are the work itself\*\*[^\n]*which that chat reads from disk, not a report to it: write them/);
  const notice = text.split('## Its notice and its messages')[1].split('\n## ')[0];
  for (const said of ['by `done.md` whole', 'Any other is no subagent of the run, or one whose work is decided: the quiet writes', '**With a word of the person in the same turn**, what they ask goes first', '`noBlock: true`', 'sent during a review of its own waits for it to return']) assert.ok(notice.includes(said), said);
  // The quiet path is decided before `subagent.md` is read, so it says itself that a subagent has none.
  assert.match(texts['SKILL.md'], /- \*\*`status: reviewing`\*\* \(41\)[^\n]*of a session, never of a `subagent`/);
  const cut = text.split('## After a cut')[1];
  assert.match(cut, /"baton · sigue: mira `git log` [^"]*"/);
  assert.match(read('prompts/implementer.md'), /`sigue: mira git log …`: you were interrupted/);
  for (const said of ['**`id` null**', '**The usage limit** cut it', '**«Para»**', '**«Continúa»**', '**«Stop»**: `TaskStop`', '**What looks at sessions does not look at it**']) assert.ok(cut.includes(said), said);
  // The rest of the texts send there what looks for a session: a resume, a pause, the watchdog, the delivery, the close.
  for (const f of ['SKILL.md', 'answer.md', 'start.md', 'resume.md', 'stops.md', 'close.md', 'limit.md']) assert.match(texts[f], /`subagent\.md`/, f);
  // «¿Cómo va?» looks at it, as at a session: the app kills it and tells nobody, and `subagent.at` alone would say it works.
  const status = read('skills/status/SKILL.md'), looked = status.split('- **a `subagent`** (D-114)')[1].split('\n\n')[0];
  for (const said of ['cli-review.mjs" subagent <its id> --model <its row\'s id>', '`calls "<runDir>/state.json" --part <X>`', 'on <`atWork.on`>', '«a result not read yet: "sigue" reads it»', 'and nothing sent since, or the run waiting on the person for it: what `waiting` says, and nothing else', 'the last exception below']) assert.ok(looked.includes(said), said);
  assert.match(status, /The exceptions are four\.[^\n]*The fourth is \*\*a `subagent` that stopped with no result\*\*: what "After a cut"[^\n]*once in the report/);
  // A turn end while a command of its own still runs is not its last (D-114).
  assert.match(text, /first `cli-review\.mjs subagent`, as below\. `background` in it: a command of its own still runs, and its end wakes it: the quiet writes/);
  assert.match(cut, /With a result later than `subagent\.at` handled and nothing sent since, or the run waiting on the person for it: nothing goes to it/);
  // The steps after the first go to the `-steps` session, and to no subagent.
  assert.match(texts['close.md'], /goes before the start and without `sent`\. It is the session of `current` from then on[^\n]* each step is a subagent's call/);
  // The pause worker's notice is no part's, and it is no stranger's either: it goes to its own route.
  assert.match(notice, /The pause worker's is told first \(`pauseWorker\.call`: its id, or a text that opens with `Worker:`\), and goes by "The pause worker's call" in `stops\.md`\. Any other is no subagent/);
  // What a session does not need, a subagent needs only for a real case: the file stays short.
  assert.ok(text.length < 7500, `${text.length} characters`);
});

test('with the yes that names the subagent no refusal of a start stops the run, and a question never offers a call just refused (1, 4, D-114)', () => {
  const start = texts['start.md'];
  assert.match(start, /- \*\*Refused\*\*, those retries done: the chain below, after its step 1\. With `subagent-implementer` in the yes, whatever the app's words[^\n]*Without it, only when this turn may not start sessions[^\n]*escalate, `kind` `blocked`/);
  // A turn that a notice opened may start none: one try, and nothing of it waits for the person as an odd refusal would.
  assert.match(start, /1\. \*\*`start_session`\*\*[^\n]*\*\*In a turn that a subagent's notice opened, the pause worker's too, it is one try, with none of those retries\*\*[^\n]*goes on to step 2/);
  assert.match(start, /Without it, only when this turn may not start sessions \(one that a subagent's notice opened, whatever the words\)/);
  // A session opened ahead that came back below its row does not take the part under that yes.
  assert.match(start, /One left \*\*below\*\* the row is replaced the same way with `subagent-implementer` in the yes[^\n]*without it, it takes the part, and the line says what it runs on/);
  assert.match(start, /With the subagent's own call refused, the question goes without that button/);
  assert.match(texts['subagent.md'], /Refused again, step 4 of the chain, whose question then has no «Run it in this chat as a subagent»; `"subagent": null` goes first/);
  // The machine check counts the sessions opened ahead as the run's to free, after the rest.
  assert.match(start, /Below, the sessions opened ahead, one at a time[^\n]*`set` `\{ "openAhead": <the sessions opened ahead that are left, but for <part>'s> \}`/);
  assert.match(start, /A session opened ahead whose part has not started is too \(D-114\), but never <part>'s own, and after all the others/);
  for (const [f, said] of [['skills/event/archive.md', /the machine check alone may free one/], ['prompts/supervisor.md', /- \*\*Yes:\*\*[^\n]*the ones opened ahead whose part has not started/], ['skills/run/SKILL.md', /closing idle sessions of the run if memory runs short,[\s\S]*`machine-environment`, «cerrar sesiones del run que no trabajan si falta memoria»/]]) assert.match(read(f), said, f);
});

test('a later baton beside this one is loaded, and said once when the app has not restarted (19, D-114)', () => {
  assert.match(texts['SKILL.md'], /- \*\*An update of baton\*\* \(19, D-114\): STATE prints `newer` once[^\n]*Load \/baton:event again then, with the Skill tool[^\n]*Still the old one:[^\n]*this once, «restart the app to use <version>», and the run goes on as it is/);
});

test('the inbox: written while a session works, read at three moments, and what it lacks goes to it when its turn ends, whatever the result (D-116)', () => {
  const skill = texts['SKILL.md'], rules = read('prompts/implementer.md');
  assert.match(skill, /\*\*`isRunning: true`\*\*: nothing is sent\. The message is entry `<n>` of `workerRunDir\/inbox-<X>\.md`[^\n]*with `part` and `inboxSent: <n>` and no `sent`/);
  assert.match(skill, /When it is lower than `inboxSent`, or the turn ended with no such line, or with no result, the entries after it are this event's message/);
  assert.match(skill, /With `inboxUnread` and its `toSend` for the part whose turn ended, one more message of reads, Grep `\^inbox:` in its result file and `get_session` for it/);
  assert.match(skill, /\*\*Each entry goes as a message once\*\*[^\n]*`inboxMessaged`/);
  assert.match(skill, /The turn end does not mean that the session is at rest: `isRunning: true`/);
  assert.match(rules, /\*\*before each commit \(its own call, then the one that commits\), before each review, Critic or audit round \(the final review's too\), after each wait of rule 9, and last before you save the block that ends the turn\*\*/);
  assert.match(skill, /In every run, one proposed with 0\.7 too, it is not read until a result after it[^\n]*«queued, not read yet»/);
  assert.match(rules, /^inbox: <n> /m);
  assert.match(texts['done.md'], /A `done` whose `inbox` is lower than the part's `inboxSent` is not one/);
  assert.match(read('skills/status/SKILL.md'), /messages in its inbox, not read yet/);
});

test('the limit of an audit goes from the plan and the profile to the state, the brief and the session, and past it the part is blocked by one reason (D-116)', () => {
  const run = read('skills/run/SKILL.md'), rules = read('prompts/implementer.md'), stops = texts['stops.md'];
  assert.match(read('templates/plan.md'), /^ {2}auditRounds=\d/m);
  assert.equal(JSON.parse(read('templates/baton.json')).auditRoundLimit, 3);
  assert.equal(JSON.parse(read('templates/state.json')).auditRoundLimit, 3);
  assert.match(read('templates/brief.md'), /\{\{auditRoundLimit\}\} rounds of an audit/);
  assert.match(run, /`\{\{auditRoundLimit\}\}` \(the state's/);
  assert.match(rules, /`reason: audit rounds exhausted`/);
  // Each command of the rules that takes the limit says which number it is.
  assert.deepEqual([...rules.matchAll(/--limit (<[^>]*>)/g)].map((m) => m[1]), Array(2).fill("<the part's audit rounds>"));
  assert.match(stops, /\*\*blocked on exhausted audit rounds\*\*[^\n]*`reason: audit rounds exhausted`/);
  assert.match(stops, /\*\*one audit round more, without a replan\*\*[^\n]*`extraAuditRounds`/);
});

test('a run proposed before 0.8 keeps the names of its skills, in an added part too: one rule, that the launch, the reopening and the addendum use (D-116)', () => {
  const run = read('skills/run/SKILL.md');
  const rule = run.split('\n').find((l) => l.startsWith("**The reviewer's skills**"));
  assert.match(rule, /or the names of `skills`, comma-separated, for a row without it\. \*\*In a run proposed before 0\.8\*\* \(`upgrades\[0\]\.from`, else `pluginVersion`\) no row gets `repoSkills`, nor does one added later, by a `FIX-<n>` or an addendum/);
  assert.match(run, /skills <its skills, as "The reviewer's skills" says, or none>`/);
  assert.match(run, /\(the state's, else 3;/);
  assert.match(texts['reopen.md'], /\("The reviewer's skills" in `\/baton:run`, which says how a run proposed before 0\.8 writes them/);
});

test('a criterion «no X» asks for its sweep where it is written, weighed, done and reviewed (D-116)', () => {
  for (const f of ['skills/plan/SKILL.md', 'templates/plan.md', 'prompts/models.md', 'prompts/implementer.md', 'agents/reviewer.md']) assert.match(read(f), /sweep/, f);
  // Only over a set that can be listed: a criterion over inputs or time has no sweep that could hold it.
  for (const f of ['prompts/implementer.md', 'agents/reviewer.md']) {
    const rule = read(f).split('\n').find((l) => l.includes('**A criterion that says that something happens nowhere'));
    assert.match(rule, /in a set (you can list|that can be listed)/, f);
    assert.doesNotMatch(rule, /«never»/, f);
  }
});

test('a later round loads the skills of what changed, and still reads the whole diff (D-116)', () => {
  const reviewer = read('agents/reviewer.md');
  assert.match(reviewer, /A later round loads those that match a file changed since the last review of the part that names the skill/);
  assert.match(reviewer, /`Head: <repo> <commit>`, one line per repo/);
  assert.match(reviewer, /Fewer skills never means fewer files/);
  assert.match(reviewer, /\*\*In doubt, load the skill\*\*: more is never a fault/);
  assert.match(texts['SKILL.md'], /--skills '<the reviewer row's repoSkills, as JSON in one line>'/);
  assert.match(reviewer, /for a repo with no `Head:` line in the previous review, all of that repo's matching ones/);
  assert.match(read('skills/run/SKILL.md'), /in `repoSkills`: `\[\{ "repo", "skills", "paths" \}\]`/);
});

test('the options line shows each of the three limits of rounds that the plan or the profile changes (D-90, D-116)', () => {
  assert.match(read('skills/run/SKILL.md'), /The options line holds[^\n]*the review, Critic and audit rounds, each when it is not 3 or the plan sets it, with where it comes from/);
});

test('where the inbox meets the subagent, the refused message, the pause and the stop, each reader finds its case (D-114, D-116)', () => {
  const skill = texts['SKILL.md'], sub = texts['subagent.md'];
  assert.match(skill, /right before any message to a session \(a phase's too\), `get_session` for it \(a `subagent` has no inbox: "Its notice and its messages" in `subagent\.md`\)/);
  assert.match(sub, /what `inbox-<X>\.md` holds after the part's `inbox`/);
  assert.match(sub, /\*\*Its messages are a session's\*\*, word for word[^\n]*by SendMessage to `subagent\.id`, with `sent: 1`, no `get_session` and no inbox/);
  assert.match(skill, /with `inboxMessaged` as it was before, 0 for none, when it took entries/);
  assert.match(texts['answer.md'], /- the quota: send the held message[^\n]*`get_session` first, and a session at work by now gets it in its inbox[^\n]*with `inboxMessaged`/);
  assert.match(skill, /go in the message that has the session go on, with `inboxMessaged`: «continúa»'s, `limit\.mjs`'s, the «continue» of a stopped part, or a refused one/);
  assert.match(texts['resume.md'], /"baton · continúa <X> desde `pause-<X>\.md`"[^\n]*At its end, the entries of its inbox that it lacks/);
  assert.match(read('prompts/implementer.md'), /- `pausa: [^\n]*Start nothing new, an entry of your inbox included/);
  assert.match(read('skills/status/SKILL.md'), /Messages of a part's inbox that it had not attended[^\n]*say each/);
});

test('a subagent whose id was not written, or that the app says it cannot reach, is never launched again on what the chat remembers (D-114)', () => {
  const text = texts['subagent.md'];
  assert.match(text, /or, while that is null, any id that no part holds, whether this conversation still shows the call or not/);
  assert.match(text, /- \*\*`id` null\*\*[^\n]*`node "PLUGIN\/scripts\/cli-review\.mjs" calls "<runDir>\/state\.json" --part <X>`[^\n]*with none, the call never went out, and is made now\. Exit 2 launches nothing/);
  assert.match(texts['SKILL.md'], /or, for an id that none holds, the one with a part's `subagent`, or that call, whose `id` is null/);
  const error = text.split('\n').find((l) => l.startsWith('**An error of SendMessage**'));
  const at = ['once more, in this turn', 'After a second one, or one that says so', '`node "PLUGIN/scripts/cli-review.mjs" subagent <id>', 'exit 3, for one whose notice did not open this turn, is still at work', 'nothing is launched', 'Anything else: `TaskStop`', '`"subagent": { "gone": "<the app\'s words>" }`'].map((w) => error.indexOf(w));
  assert.ok(at.every((n, k) => n > (at[k - 1] ?? -1)), `in their order: ${at}`);
});

test('a subagent that a limit cut goes on at once when the reset is past, and pauses only for one ahead (D-107, D-114)', () => {
  const rule = texts['subagent.md'].split('\n').find((l) => l.startsWith('- **The usage limit** cut it'));
  assert.match(rule, /as `limit\.md` says for a session, with the reset its words give: ahead, the pause; past already[^\n]*nothing is paused and the go-on message goes in this turn, but in a run already `paused`/);
  assert.match(texts['limit.md'], /- \*\*`send`\*\*: the reset is past/);
});

test('the spend goes in the table by its script, and at each part\'s change nobody is asked (22, D-115)', () => {
  const run = read('skills/run/SKILL.md');
  assert.match(run, /`node PLUGIN\/scripts\/spend\.mjs estimate <runsDir>`/);
  assert.match(run, /the lines of `spend\.mjs`'s `block`/);
  assert.doesNotMatch(run, /quota line|weight line|^Weight: |^Quota: /m);
  assert.match(read('prompts/models.md'), /Never one that takes out a review or a Critic/);
  assert.match(texts['done.md'], /the last before the start, \*\*whether the part fits\*\*[^\n]*"What is left, before a part's start" in `limit\.md`[^\n]*after the pause below/);
  const left = texts['limit.md'].split("## What is left, before a part's start")[1].split('\n## ')[0];
  assert.match(left, /not for a part started again \(a replacement, a retry\), nor for a `FIX` that waits behind a part at work\. \*\*An ended part that the state does not hold as `working` with its `startedAt` is written first\*\*, in a STATE of its own, then `check`/);
  assert.match(texts['reopen.md'], /\nA FIX added while another part works starts nothing: it goes after it, and `check` waits for that turn\. Else, "What is left/);
  assert.match(left, /`node "PLUGIN\/scripts\/spend\.mjs" check "<runDir>\/state\.json"`/);
  // Each answer of the script has its way, and no other is named.
  assert.deepEqual([...left.matchAll(/^- \*\*`(\w+: \S+)`\*\*/gm)].map((m) => m[1]), ['do: "nothing"', 'do: "wait"', 'reserve: true']);
  assert.match(left, /it lowers no row by itself, and asks nobody/);
  assert.match(run, /The spend is next \("What is left, before a part's start" in `skills\/event\/limit\.md`\): a launch that waits there opens its sessions ahead, the first part's too, and ends \([^)]*(?:`[^`]*`[^)]*)\); in one that does not, a row of the part on Fable, with its meter at 100 %/);
  // The reserve is for a start, never for a wait (final review 3, F-4).
  assert.match(texts['done.md'], /in `limit\.md`; and, when it does not wait, a row on Fable with its meter at 100 % is settled/);
  assert.match(left, /`reserve: true`\*\*, only when the part starts/);
  assert.match(left, /\*\*In a turn of the person, the launch's too\*\*, that STATE carries `coordinator` and prints `openDue`: after the wake, those sessions are opened, `next`'s first/);
  assert.match(texts['limit.md'], /\*\*`paused` for the limit\*\*:[^\n]*`paused\.next`, by message to its session opened ahead, the first part of a launch too;/);
  assert.match(texts['start.md'], /at one that waits for the week, the first part's too, once its wake is set/);
  // A push of the wait goes once the pause before the part is answered, the pause worker's answer too (review r2, F-9).
  assert.match(left, /\*\*A pause before the part comes first\*\*[^\n]*`pauseWorker\.call`[^\n]*nothing is checked or pushed/);
  assert.match(left, /A `FIX`, the final review, the delivery and the close never wait: with credits on, the push says that they may be charged/);
  // What may be charged is said before it is (final review of part 3).
  assert.match(left, /the launch's first, a `FIX` and an addendum's too, after the last part's `done`, and before the close's first step/);
  assert.match(left, /credits not read are not credits off/);
  assert.match(left, /With no `spend` in the state\*\* \(a run proposed before 0\.8\), once: at its launch, or in the turn that writes its `upgrade`/);
  const text = (...at) => fs.readFileSync(path.join(root, ...at), 'utf8');
  for (const file of ['reopen.md', 'close.md', 'resume.md']) assert.match(text('skills', 'event', file), /"What is left, before a part's start" in `limit\.md`/, file);
  assert.match(text('skills', 'event', 'limit.md'), /in `brief\.md` gets «· credits chosen until <reset>»/);
  assert.match(text('prompts', 'implementer.md'), /\*\*Fable's limit\*\* is its meter at 100 % in that reading, unless the line says «credits chosen» until a reset still ahead/);
  assert.match(text('prompts', 'models.md'), /A meter moves a row only at 100 %/);
  assert.doesNotMatch(text('prompts', 'models.md'), /[Ss]hort meter|meter short|its meter \(/);
  assert.doesNotMatch(text('skills', 'run', 'SKILL.md'), /Cheaper 1 · C at medium/);
  assert.equal(JSON.parse(text('templates', 'state.json')).pluginVersion, '0.8.0');
  // A change at the table keeps the word already given (review r2, F-11), and no wake in the yes is said to the script.
  assert.match(run, /its `spend` in `set` with the `accept` they gave/);
  assert.match(run, /`wake`, `false` without `CronCreate` or with `usage-limit-wake` taken out by their words or the profile/);
  // What the chats that wrote the block could not tell: the versions' skills, the lines, and the event of a new reading.
  assert.match(run, /whole rows, `skills` too/);
  assert.match(run, /a paragraph or a bullet of its own/);
  assert.match(run, /A counter read again with no change of theirs is an `update` with `set\.spend`, never a `revise`/);
  assert.match(read('prompts/models.md'), /On a plan without Fable, or where its own limit does not reach, the row stays/);
  assert.doesNotMatch(read('prompts/models.md'), /`CronCreate`/);
  const words = texts['limit.md'].split('## Their words on the spend')[1];
  const row = (said) => words.split('\n').find((l) => l.startsWith(`| ${said}`)) ?? '';
  assert.match(words, /\*\*both words hold until that reset\*\*/);
  // Up to a part, and no cap in money, which baton cannot hold (six readers).
  assert.match(row('«paga con créditos»'), /`"until": "B"` to `accept`: `check` ends it at B's `done`\. With a cap in money it is not written: the line says that baton cannot hold one/);
  // With no reset known it is a wait too, or «sigue» would go round (review r3, F-3).
  assert.match(words, /^\*\*The wait\*\* is a run that `check` paused:[^\n]*or null with `"unknown"` there\.$/m);
  assert.match(left, /with `reserve: false`, asked; with credits on, «Pay with credits» is one more answer, in place of «Wait for the reset» on a plan without Fable/);
  assert.ok(left.indexOf('first of all:') < left.indexOf('**A pause before the part'), 'what a launch does first is said first');
  assert.match(row('«sigue», «continúa»'), /word `"limit"`[^\n]*With credits on, or not read, it does not choose them[^\n]*«sigue, y paga con créditos»[^\n]*«mis créditos están apagados»[^\n]*after a «para» of theirs the pause is the limit's again \(`paused\.reason: "usage-limit"`, `paused\.at: "\$now"`\), with its wake \(`early`\)/);
  assert.match(row('«paga con créditos», at any time'), /word `"credits"`[^\n]*never a yes to something else/);
  assert.match(row('a cheaper version'), /holds its rows, whole/);
  // The rule for a word before the reset has the same exception where a pause is taken up (review r1, F-2).
  assert.match(texts['resume.md'], /In a wait of the spend their first «sigue» or «continúa» is enough, but with credits on, or not read \("Their words on the spend" in `limit\.md`/);
  assert.match(read('prompts/implementer.md'), /\*\*Before each review, Critic or audit round\*\*, `mcp__ccd_session_mgmt__get_usage`[^\n]*once in the part/);
});

test('the week\'s wake: set at the launch, put back at a part\'s change, cancelled by the delivery and by some words, never by a «¿cómo va?» (22, D-115, D-99)', () => {
  const limit = texts['limit.md'];
  assert.match(read('skills/run/SKILL.md'), /with `usage-limit-wake` delegated, "The week's wake" in `skills\/event\/limit\.md`/);
  // A wait's is the week's, so taking the run up swaps none; one whose turn was cut is taken out (critic of 0.8, F-5, F-8).
  assert.match(limit, /its row and its wake, as in any pause above, but with `"early": true`; the push/);
  assert.match(limit, /a wake still `scheduled` there is one whose turn the limit cut, and goes `cancelled`/);
  assert.match(read('skills/run/SKILL.md'), /and ends \(a `per-plan` run, none: at the wake each part goes down "When the app will not start it"/);
  const wake = limit.split("## The week's wake")[1].split('\n## ')[0];
  for (const said of ['`"early": true`', 'in the launch\'s last STATE', '`CronList` goes with the reads of each part\'s change and, with a wake `scheduled`, of any turn of the person, a report too', 'the STATE that writes `delivered` or `stopped` cancels it']) assert.ok(wake.includes(said), said);
  assert.equal(texts['deliver.md'].match(/wake cancelled, `limit\.md`|that wake as in step 5/g).length, 2);
  const cancels = limit.split('\n').find((l) => l.startsWith('- **What cancels it**'));
  assert.match(cancels, /only their words that stop or pause the run, that take it up before the wake[^\n]*or that say it must not go on alone[^\n]*Any other \(«¿cómo va\?», an answer, a change\) leaves it/);
  for (const [f, text] of [['answer.md', texts['answer.md']], ['status', read('skills/status/SKILL.md')]]) assert.doesNotMatch(text, /their word cancels it before anything|any word of the person before it cancels it|this word of theirs cancelled it/, f);
  // A report promises it, so it looks whether it is still there (review r2, F-3); and the words of 0.7 are gone from answer.md and the README (F-4).
  assert.match(read('skills/status/SKILL.md'), /a report leaves the wake in place[\s\S]*\*\*a wake that is gone\*\*: with one `scheduled`, `CronList` goes with the reads/);
  assert.match(texts['answer.md'], /with `CronList` in this turn's reads \("The week's wake" in `limit\.md`\); one that does cancels it, but the week's stays when they take the run up/);
  for (const text of [texts['answer.md'], read('README.md')]) assert.doesNotMatch(text, /«sigue igual»|«espera al reinicio»|taking the run up yourself, or «no lo retomes solo»/);
  assert.match(read('README.md'), /taking the run up yourself cancels a pause's, and the week's stays/);
  // The push says the words that cancel it, and promises it of no other.
  assert.match(limit, /«baton resumes it at <wakeAt, their time>; say «no lo retomes solo» to cancel that\.»/);
  for (const text of [...Object.values(texts), read('skills/status/SKILL.md'), read('README.md')]) assert.doesNotMatch(text, /a word of yours before then/i);
  // Its turn takes up what the limit cut, a subagent's part too, and leaves what is at work.
  const turn = limit.split('- **The wake\'s turn**')[1].split('\n## ')[0];
  assert.match(turn, /a part or a phase with `subagent` and no new result[^\n]*gets the go-on message unless it is at work\. A session at work, its reviews included, and a question that waits for the person are left as they are/);
});

test('a silent subagent has its own button, whose way takes it out before anything starts (D-109, D-114)', () => {
  const way = texts['stops.md'].split('\n').find((l) => l.includes('- «Stop it and start again»'));
  const at = ['`TaskStop` with its id', 'one STATE takes it out before anything starts', '`"subagent": null`', 'down the chain again from its first step'].map((w) => way.indexOf(w));
  assert.ok(at.every((n, k) => n > (at[k - 1] ?? -1)), `in their order: ${at}`);
  assert.match(texts['answer.md'], /`blocked` with `noResult`[^\n]*«Start a new session for <X>» \(of a `subagent`, «Stop it and start again»\)/);
  assert.match(texts['start.md'], /never one with a `subagent`, which is taken out first/);
});

