#!/usr/bin/env node
// Whether the account's usage limit stopped a session, and what the run does about it (D-107).
//
//   node limit.mjs [<state.json> --part <id>] [--session <Claude Code session id>] [--app-continue | --person]
//                  [--result <path>] [--said <UTC time | unknown>] [--projects <dir>] [--now <UTC time>]
//
// Prints one JSON line, exit 0 (wrong arguments: exit 2):
//   { "found": true, "transcript", "limit", "at", "resetsAt", "words", "error", "result", "decide" }
//   { "found": false, "reason", "result", "decide" }     no transcript of that session, or none that can be read
//   { "found": false, "reason" }                         the state cannot be read: nothing is decided
//
// The transcript. `limit` is true only when the session's last message is the app's own record of the usage limit,
// never for a session that quotes its words, nor for one that went on after it. The app writes `error: "rate_limit"`
// for other refusals too (a server busy for a moment, a 429 of capacity, a model under high load, 1M context without
// credits): those, as any other error of the app, give `limit: false` and their words in `error`, null otherwise.
// `at` is the time of that last message. `resetsAt` is the reset, in UTC, past or ahead, from the record or from its
// words; null when neither has one. `words` is the app's message («You've hit your … limit · resets …»), null when
// `limit` is false.
//
// The result. `result` is the file of a **new** result of the turn (later than the part's `resultAt`, D-86; not a
// `reviewing` or a `waiting-start`), null with none: the part's in the state's `workerRunDir`, or the phase's own while
// one is on. --result names one elsewhere, and counts as new. It stopped on the limit when it is `paused`, `blocked`
// or `failed` with the usage limit as its `reason`. Any other new result is the event's to decide: `none`.
//
// `decide`: { "do", "by", "resumeAt", "message", "phase", "pauseFile", "paused", "say" }, what the caller does.
//   `pause`   the reset is ahead (`resumeAt`), or a result does not know it and nothing else does (`resumeAt` null)
//   `send`    the reset is past: `message`, to the part's session, or that of `phase`; `pauseFile` when there is one
//   `stop`    a cut turn with no reset known (credits, a spend limit), which waiting does not cure: a stop like any other
//   `none`    no limit stopped it; or it cut a turn that was not the run's work (`by: "waiting"`)
// A run that waits on the person for that part (`waiting`, or `paused.waiting`; one that names no part counts too) has
// its session idle by design. A turn there with no new result, opened by a background notice or by a word in its own
// window, holds no work to go on with: cut or not, nothing is paused or sent, and the question stands. That is so for
// every `kind` but two: `start`, whose session was not there yet (one that is there took the card), and a wait on the
// session's own silence (`noResult`), which the limit explains. Nor does the findings register's own (`blocked`, with
// `findings: "none"` and nothing `held`) hold a part that went on: one with no result since the last message
// (`resultAt`, `lastSentAt`).
// `say` is what the line adds there, null with nothing to add and in a run `paused`, where an answer is kept and not sent: that an answer sent before the reset takes effect after
// it, and that the cut turn was the person's own, in the session's window, with work in it. The second is seen only when
// the app marked their words as a person's (`origin`), as it often does not, and never right after another limit's cut,
// where the app's own continue carries that mark too.
// The reset is the result's `resumeAt` when that is a time, then the cut turn's record; the record goes first when it
// was written after the result. With neither, it counts as past when the app's own continue opened this turn
// (--app-continue), when the person's word to go on did (--person), or when the session answered another turn after
// that result. `by` says which: `result`, `transcript`, `said`, `app-continue`, `person`, `went-on`, or null.
// A record more than 5 minutes earlier than the state's `lastSentAt` is from before the last message: no limit now.
// `lastSentAt` is the run's, not the part's, and is the time of its STATE: a STATE that goes out late, or for another session's
// message, makes a limit still standing read as old, `limit: true` beside `do: "none"`, and the watchdog's message follows.
// An answer sent within those 5 minutes, which the limit let open no turn, gets after the reset a «continue» on top: harmless.
// --said is the reset that the event or the person gives; it counts only with no transcript found.
//
// A run already `paused`: `paused` says whose the pause is (`person` or `usage-limit`; null in any other run), and
//   `pause`   a reset ahead that the pause does not hold yet
//   `hold`    nothing is sent and the pause stays as it is: `send` would work inside it
//   `resume`  the pause ends in this turn: at the person's word, once no known reset is ahead; and, for a pause of the
//             limit's own, at the app's continue, which shows the reset is over. Never the person's pause, nor one whose
//             wake is scheduled (it comes by itself) or was cancelled by their word in this pause, whatever its reset
//             (they were told it would not go on).
// There the pause's own `resumeAt` (`by: "pause"`) counts when nothing newer names a reset.
//
// Which transcript: `<id>.jsonl` under --projects (by default the app's own folder, $CLAUDE_CONFIG_DIR/projects or
// ~/.claude/projects) when --session gives the id, which is not the app's `local_…` one. Without it, or with no file
// of that name, the sessions of the part, found as usage.mjs finds them, by title and run (D-84), under every title
// they have had, and the part's `session.transcript` (its Claude Code session id, D-111, or a path). A session that
// holds several parts is found by any of them. Of several, the one with the latest message, but never a session the
// part no longer has: with `session.transcript`, none that began before it; without it, when sessions of that title
// were replaced (`replacedSessions`, or another id in a `per-plan` run), the last to begin, and only when there are
// more transcripts than replaced sessions. Else `found: false`: the state's id is the app's, and no transcript holds it.
// The app writes lines of its own after the limit's record, some of them `user` or `assistant` records that open no
// turn (a background task's notice, a `/model`, «No response requested.», a compaction's summary): the search passes over them all.
// Node 18 or later, no dependencies.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { candidates, ofRun, runSession, runsFolder, titledFor, transcriptFile, transcriptHead } from './usage.mjs';

export class LimitError extends Error {}

/**
 * Whether a record is one the app wrote without opening a turn. An `isMeta` one that does open it (a scheduled prompt,
 * another session's idle notice) carries an `origin` or a `promptSource`. `after` is the record that follows it, among those
 * passed over: a slash command is the app's own only when its output comes next, since a skill's opens a turn.
 */
function noTurn(d, after) {
  if (d.type === 'assistant') return d.message?.model === '<synthetic>' && d.isApiErrorMessage !== true;
  const text = typeof d.message?.content === 'string' ? d.message.content : '';
  return d.queueTranscriptOnly === true || d.isCompactSummary === true || (d.isMeta === true && !d.origin && !d.promptSource) || /^\s*<local-command-std(out|err)>/.test(text)
    || (/^\s*<command-name>/.test(text) && /^\s*<local-command-std(out|err)>/.test(after?.message?.content ?? ''));
}

/**
 * The last `assistant` or `user` record of a transcript that is of a turn, whatever the app wrote after it, and the
 * last one that opened a turn: { last, opener, theirs }, the first two null when it has none. `theirs`: a person opened
 * that turn, the session worked in it, and it did not follow a limit's cut.
 */
export function lastTurn(file) {
  const text = fs.readFileSync(file, 'utf8');
  const out = { last: null, opener: null, theirs: false };
  let after = null;
  let worked = false;
  for (let end = text.length; end > 0;) {
    const from = text.lastIndexOf('\n', end - 1);
    const line = text.slice(from + 1, end);
    end = from;
    if (!line.includes('"assistant"') && !line.includes('"user"')) continue;
    try {
      const d = JSON.parse(line);
      if (d?.type !== 'assistant' && d?.type !== 'user') continue;
      if (noTurn(d, after)) { after = d; continue; }
      if (out.opener) return { ...out, theirs: !readLimit(d).limit };
      out.last ??= d;
      worked ||= d.type === 'assistant' && d.message?.model !== '<synthetic>';
      const content = d.message?.content;
      if (d.type === 'user' && !(Array.isArray(content) && content.some((c) => c?.type === 'tool_result'))) {
        out.opener = d;
        if (!worked || d.origin?.kind !== 'human') return out;
      }
    } catch { /* a torn line */ }
  }
  return out;
}

// How the app begins the message of a limit, and a gateway's spend limit, which it puts after its own «API Error».
const LIMIT_WORDS = /^You['’]ve (hit|reached) your |^You['’]re out of usage credits|^Your org is out of usage|(^|· )spend limit reached/;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A clock's time in a time zone (this machine's when it is null or unknown to Node), as a Date. */
function zoned(year, month, day, hour, minute, zone) {
  const wall = Date.UTC(year, month, day, hour, minute);
  let format;
  try { format = zone && new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }); } catch { /* a zone Node does not know */ }
  if (!format) return new Date(year, month, day, hour, minute);
  let at = wall;
  for (let i = 0; i < 2; i += 1) {
    const p = Object.fromEntries(format.formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]));
    at += wall - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  return new Date(at);
}

/** The reset the app's words name («resets 3am (Europe/Madrid)», «resets Dec 21, 10pm»), the first after `at`; null when they name none. */
export function resetInWords(words, at) {
  const m = /\bresets (?:([A-Z][a-z]{2})[a-z]* (\d{1,2})(?:, )?)?(?:(\d{1,2})(?::(\d{2}))? ?([ap]m))?(?: ?\(([^)]+)\))?/.exec(words ?? '');
  const from = new Date(at);
  const month = m?.[1] ? MONTHS.indexOf(m[1].toLowerCase()) : null;
  if (!m || (!m[1] && !m[3]) || month === -1 || Number.isNaN(from.getTime())) return null;
  const hour = m[3] ? (Number(m[3]) % 12) + (m[5] === 'pm' ? 12 : 0) : 0;
  // A day with no hour is the gateway's, in UTC.
  const zone = m[3] ? m[6] ?? null : 'UTC';
  for (let i = -1; i <= 2; i += 1) {
    const reset = m[1] ? zoned(from.getUTCFullYear() + i, month, Number(m[2]), hour, Number(m[4] ?? 0), zone)
      : zoned(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + i, hour, Number(m[4] ?? 0), zone);
    if (reset > from) return reset.toISOString();
  }
  return null;
}

/** What a transcript's last message says of the limit: { limit, at, resetsAt, words, error }. */
export function readLimit(record) {
  const at = typeof record?.timestamp === 'string' ? record.timestamp : null;
  const none = { limit: false, at, resetsAt: null, words: null, error: null };
  if (record?.type !== 'assistant' || record.isApiErrorMessage !== true || record.message?.model !== '<synthetic>') return none;
  const content = record.message.content;
  const text = Array.isArray(content) ? content.map((c) => c?.text).filter((t) => typeof t === 'string').join('\n') : content;
  const words = typeof text === 'string' && text ? text : null;
  // Claude Code 2.1.229 and before wrote the limit with no `quotaLimits`, and credits or a spend limit may come with none.
  const limit = record.error === 'rate_limit' && record.apiErrorIsTransient !== true
    && (record.quotaLimits?.status === 'rejected' || LIMIT_WORDS.test(words ?? ''));
  if (!limit) return { ...none, error: words ?? String(record.error ?? 'unknown') };
  const reset = new Date(Number.isFinite(record.quotaLimits?.resetsAt) ? record.quotaLimits.resetsAt * 1000 : NaN);
  return { ...none, limit, resetsAt: Number.isNaN(reset.getTime()) ? resetInWords(words, at) : reset.toISOString(), words };
}

// Times are compared through this, never as text: a chat may write one with no milliseconds.
const time = (s) => { const t = Date.parse(s ?? ''); return Number.isNaN(t) ? null : t; };

/** A time written by a session or given by --said, in UTC unless it says another zone; null for `unknown` or anything else. */
function utcTime(s) {
  const m = /^\W*(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?) ?(Z|UTC|[+-]\d{2}:?\d{2})?/.exec(s ?? '');
  const t = m && time(`${m[1]}T${m[2]}${!m[3] || m[3] === 'UTC' ? 'Z' : m[3]}`);
  return t ? new Date(t).toISOString() : null;
}

// A `reason` that is the limit, as `implementer.md` words it or as a session did («usage limit reached before …»), and never one that only mentions it.
const LIMIT_REASON = /^\W*(?:(?:(?:paused|stopped|blocked|cut|interrupted) (?:by|for|on|at)|hit|reached) )?(?:(?:the|my|your|account(?:['’]s)?|app['’]s|session|5-hour|weekly|fable(?:['’]s)?) )*(?:usage[- ]limit\b|(?:session|5-hour|weekly|fable(?:['’]s)?) limit(?=\W*(?:$|reached|hit|resets|·|,|;)))|^\W*(?:(?:se (?:ha )?)?(?:alcanz|agot)\S+ )?(?:el )?l[ií]mite (?:de uso|semanal)\b|^\W*you['’]ve (?:hit|reached) your [^·]*limit\b/i;

// The few things whose own limit those words may name («usage limit of the GitHub API», «session limit reached on the staging database»,
// «usage-limit tests fail»). Any other wording is the account's: a run that waits for nothing costs more than a call too many.
const THINGS = '(?:APIs?|GitHub|GitLab|npm|Vercel|Netlify|Cloudflare|AWS|Azure|Docker|OpenAI|Supabase|Stripe|CI|runners?|registry|databases?|DB|Postgres|Redis|servers?|memory|RAM|disk|storage|bandwidth|CPU|deploy(?:ment)?s?|requests?|connections?|registro|bases? de datos|servidor(?:es)?|memoria|disco|almacenamiento|despliegues?|peticiones|conexiones)';
const WORK = '(?![\\p{L}\\p{N}_]|[ -](?:review|audit|critic|round|part|call|batch|step|phase|pass|work)|[\'’]s (?:review|audit|part|call))';
const OTHER_LIMIT = new RegExp(`^(?:(?!limit|l[ií]mite).)*(?:limit(?:[- ]tests?(?!\\p{L})|(?: (?:was|is|has been))?(?: (?:reached|hit|exceeded))? (?:of (?:(?:the|this|our|my|your) )?|on the )(?:(?!claude|anthropic)[^\\s,;:.·()]+ )?${THINGS}${WORK})|l[ií]mite (?:de uso|semanal)(?: \\S+ado)? (?:del |(?:de|en) (?:(?:la|el|los|las) )?)(?:(?!claude|anthropic)[^\\s,;:.·()]+ )?${THINGS}${WORK})`, 'iu');

const PHASE_FILES = { review: ['final'], deliver: ['deliver'], 'local-ci': ['ci'], close: ['after-merge', 'close'] };

/** The phase whose work the part's session does, null when none is on (`closing.phase` set and `current` done, D-107). */
function phaseOf(state, part) {
  return state?.closing?.phase && state.current === part?.id && part.status === 'done' ? state.closing.phase : null;
}

/** The turn's new result: { file, at, limit, reset }, null when there is none. `cut`: the app's own record of the limit ends the transcript, and settles what the words mean. */
function newResult(state, part, phase, named, cut) {
  const step = phase === 'steps' ? (state.closing.steps ?? []).filter((s) => s.status === 'working').map((s) => s.step) : [];
  const names = phase ? [...(PHASE_FILES[phase] ?? []), ...step].map((n) => `result-${part.id}-${n}.md`) : part ? [`result-${part.id}.md`] : [];
  const file = named ?? names.map((n) => path.join(state.workerRunDir ?? '', n)).find((f) => state.workerRunDir && fs.existsSync(f));
  if (!file || !fs.existsSync(file)) return null;
  const at = fs.statSync(file).mtimeMs;
  // `resultAt` holds whole seconds, as the skills read the file's time.
  const decided = time(part?.resultAt);
  if (!named && decided !== null && Math.floor(at / 1000) <= Math.floor(decided / 1000)) return null;
  const text = fs.readFileSync(file, 'utf8');
  const field = (key) => new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(text)?.[1].trim() ?? '';
  if (['reviewing', 'waiting-start'].includes(field('status'))) return null;
  const limit = ['paused', 'blocked', 'failed'].includes(field('status')) && LIMIT_REASON.test(field('reason')) && (cut || !OTHER_LIMIT.test(field('reason')));
  return { file, at, limit, reset: limit ? utcTime(field('resumeAt')) : null };
}

/** `pause-<part>.md` when it is of this stop: not one from before the last result decided. */
function pauseFileOf(state, part) {
  const file = state?.workerRunDir && part ? path.join(state.workerRunDir, `pause-${part.id}.md`) : null;
  return file && fs.existsSync(file) && fs.statSync(file).mtimeMs > (time(part.resultAt) ?? 0) ? file : null;
}

/** Whether the run waits on the person for this part, so that its session has no work of the run in hand. */
function waitsOnPerson(state, part) {
  const wait = state?.status === 'paused' ? state.paused?.waiting : state?.waiting;
  if (!part || !wait || wait.kind === 'start' || wait.noResult === true || (wait.part && wait.part !== part.id)) return false;
  if (wait.kind !== 'blocked' || wait.findings !== 'none' || wait.held) return true;
  // The register's own wait, not one inside a result's: that result is later than the last message. One sent since the
  // wait began (the person's pause) tells nothing of it, but for a part with no result yet.
  const result = time(part.resultAt), sent = time(state.lastSentAt);
  return !(sent !== null && (result === null || (result < sent && !(sent > (time(wait.since) ?? Infinity)))));
}

const STALE = 5 * 60 * 1000;

/** Whether the transcript ends in the app's record of the limit, and not in one from before the last message. */
function cutNow(state, read) {
  const at = time(read.at), sentAt = time(state?.lastSentAt);
  return read.limit === true && !(at !== null && sentAt !== null && at < sentAt - STALE);
}

/** What a run that nobody paused does: the result and the cut turn against the time and who opened this turn. */
function decideRunning({ state, part, phase, result, read, wentOnAt, opener, said, now }) {
  const out = { do: 'none', by: null, resumeAt: null, message: null, phase, pauseFile: null, paused: null, say: null };
  const at = time(read.at);
  let cut = null;
  if (cutNow(state, read)) cut = { by: 'transcript', at: at ?? now, reset: read.resetsAt };
  if (!read.found && said) cut = { by: 'said', at: now, reset: utcTime(said) };
  if (result ? !result.limit : !cut) return out;
  if (!result && waitsOnPerson(state, part)) {
    if (state.status === 'paused') return { ...out, by: 'waiting' };
    const until = time(cut.reset) > now ? cut.reset : null;
    const say = [read.theirs && `part ${part.id} went on with their words in its own window, and the usage limit cut it: their answer in this chat sends it on`,
      until && `an answer sent before ${until}, the limit's reset, takes effect after it`].filter(Boolean).join('; ');
    return { ...out, by: 'waiting', say: say || null };
  }
  const known = [result && { by: 'result', reset: result.reset }, cut].filter((x) => x?.reset);
  // The newer first when the session was cut again after its result.
  const reset = result && cut && cut.at > result.at ? known.at(-1) : known[0];
  if (reset && time(reset.reset) > now) return { ...out, do: 'pause', by: reset.by, resumeAt: reset.reset };
  const past = reset?.by ?? opener ?? (result && wentOnAt > result.at ? 'went-on' : null);
  if (!past) return { ...out, do: result ? 'pause' : 'stop' };
  const pauseFile = result ? pauseFileOf(state, part) : null;
  const message = !part || phase ? null : pauseFile ? `baton · continúa ${part.id} desde \`pause-${part.id}.md\``
    : `baton · continue part ${part.id} from your brief \`${state.workerRunDir}/brief.md\` (or its replan brief); check \`git log\` for what is done.`;
  return { ...out, do: 'send', by: past, message, pauseFile };
}

/** A wake still `scheduled` after its time: a limit cut its own turn, which wrote nothing, and it does not come again. Only the app's continue may say so: a turn of any other origin may be that one. */
const wakeGone = (wake, opener, now) => opener === 'app-continue' && wake.status === 'scheduled' && (time(wake.wakeAt) ?? Infinity) <= now;

/** What the run does, a paused one included. */
export function decide(input) {
  const { state, opener, now } = input;
  const out = decideRunning(input);
  if (state?.status !== 'paused') return out;
  const pause = state.paused ?? {};
  const own = pause.reason === 'usage-limit';
  const answer = (what, by, resumeAt = null) => ({ ...out, do: what, by, resumeAt, message: null, pauseFile: null, paused: own ? 'usage-limit' : 'person' });
  if (out.do === 'stop' || (out.do === 'none' && !own && !(opener === 'person'))) return answer(out.do, out.by);
  // The wake of this pause: the pause may have learnt another reset after it was cancelled.
  const woken = state.scheduledWake;
  const wake = woken && (time(woken.resumeAt) === time(pause.resumeAt) || time(woken.scheduledAt) >= (time(pause.at) ?? Infinity)) && !wakeGone(woken, opener, now) ? woken.status : null;
  if (out.do === 'pause' && out.resumeAt && time(out.resumeAt) !== time(pause.resumeAt) && wake !== 'scheduled') return answer('pause', out.by, out.resumeAt);
  // A new result of another kind is the event's, held or handled as in any pause.
  const stay = input.result && !input.result.limit ? 'none' : 'hold';
  if (time(pause.resumeAt) > now) return answer(stay, stay === 'hold' ? 'pause' : null, stay === 'hold' ? pause.resumeAt : null);
  if (opener === 'person' || (opener === 'app-continue' && own && !['scheduled', 'cancelled'].includes(wake))) return answer('resume', opener);
  return answer(stay, out.by);
}

/** The transcripts a Claude Code session id names, one per project folder that holds it. */
function byId(projects, id) {
  if (!id || !/^[\w-]+$/.test(id) || !fs.existsSync(projects)) return [];
  return fs.readdirSync(projects).map((dir) => path.join(projects, dir, `${id}.jsonl`)).filter((f) => fs.existsSync(f));
}

/** When a transcript began: the first time in it. */
const beganAt = (file) => time(/"timestamp":"([^"]+)"/.exec(fs.readFileSync(file, 'utf8'))?.[1]) ?? 0;

/** The transcripts of the session a part has now, by title and run; a file that cannot be read goes to `unread`. */
function byPart(state, id, projects, unread) {
  const parts = Array.isArray(state.parts) ? state.parts : [];
  const part = parts.find((p) => p?.id === id);
  if (!part) throw new LimitError(`the state has no part ${id}`);
  const id0 = part.session?.id ?? null;
  const replaced = (p) => (Array.isArray(p?.replacedSessions) ? p.replacedSessions : []);
  if (id0 && parts.some((p) => replaced(p).includes(id0))) return [];
  // One session may hold several parts (`per-plan`, or a live one that took this part), under the title of the first.
  // The title of a later one whose own session was replaced is that session's.
  const same = parts.filter((p) => p === part || (id0 && p?.session?.id === id0));
  const held = same.filter((p, n) => n === 0 || !replaced(p).length);
  const perPlan = state.sessions === 'per-plan';
  // A plan's one session is titled for the plan, whichever part it began with.
  if (perPlan && !held.includes(parts[0])) held.push(parts[0]);
  const others = new Set(perPlan ? parts.flatMap((p) => [p?.session?.id, ...replaced(p)]) : replaced(same[0]));
  // The one replaced may be another part's own still (a live session that had taken this part): no transcript of this one's title is its.
  const elsewhere = (x) => !perPlan && parts.some((p) => p !== part && p?.session?.id === x);
  const before = [...others].filter((x) => x && x !== id0 && !elsewhere(x)).length;
  const own = same.map((p) => transcriptFile(p.session?.transcript, projects)).find(Boolean);
  const found = new Set();
  for (const file of candidates(projects, state.startedAt)) {
    const heads = (everyTitle) => transcriptHead(file, state.run ? String(state.run) : null, runsFolder(state), { everyTitle });
    const holds = (head, some) => some.some((p) => titledFor(state, p, head.titles) || p.id === runSession(state, head, parts));
    try {
      let head = heads(false);
      if (!ofRun(state, head)) continue;
      // Read whole, for a title it took later, only a session of this run whose first ones are of no part.
      if (!holds(head, parts)) head = heads(true);
      if (holds(head, held)) found.add(path.resolve(file));
    } catch { unread.push(file); }
  }
  if (own) return [path.resolve(own), ...[...found].filter((f) => f !== path.resolve(own) && beganAt(f) >= beganAt(own))];
  if (!before) return [...found];
  const last = Math.max(...[...found].map(beganAt));
  return found.size > before ? [...found].filter((f) => beganAt(f) === last) : [];
}

/** The answer for a session: by its id, else by the part it holds. */
export function limitOf({ state = null, part = null, session = null, result = null, opener = null, said = null, projects, now = Date.now() }) {
  const unread = [];
  const latest = (files) => {
    let best = null;
    for (const file of files) {
      let turn;
      try { turn = lastTurn(file); } catch { unread.push(file); continue; }
      const at = time(turn.last?.timestamp) ?? 0;
      if (!best || at > best.time) best = { file, ...turn, time: at };
    }
    return best;
  };
  const hit = latest(byId(projects, session)) ?? (state ? latest(byPart(state, part, projects, unread)) : null);
  const holder = state?.parts?.find((p) => p?.id === part) ?? null;
  const phase = phaseOf(state, holder);
  const read = hit ? { found: true, transcript: hit.file, ...readLimit(hit.last) } : { found: false };
  const fresh = newResult(state, holder, phase, result, cutNow(state, read));
  // The session answered a turn opened after its result: the limit that result names is over.
  const wentOnAt = hit?.opener && hit.last !== hit.opener && !read.limit && !read.error ? time(hit.opener.timestamp) : null;
  const rest = { result: fresh?.file ?? null, decide: decide({ state, part: holder, phase, result: fresh, read: { ...read, theirs: hit?.theirs === true }, wentOnAt, opener, said, now }) };
  if (hit) return { ...read, ...rest };
  const sought = [session && `session ${session}`, state && `part ${part}`].filter(Boolean).join(' or ');
  return { found: false, reason: `no transcript of ${sought} under ${projects}${unread.length ? `; could not read ${unread.join(', ')}` : ''}${state?.parts?.some((p) => p?.replacedSessions?.length) ? '; one that may be of a replaced session is not read' : ''}`, ...rest };
}

const USAGE = 'usage: node limit.mjs [<state.json> --part <id>] [--session <Claude Code session id>] [--app-continue | --person] [--result <path>] [--said <UTC time | unknown>] [--projects <dir>] [--now <UTC time>]';

export function main(argv) {
  const opts = { part: null, session: null, opener: null, result: null, said: null, now: null, projects: path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects') };
  const rest = [...argv];
  const stateFile = rest.length && !rest[0].startsWith('--') ? rest.shift() : null;
  const wrong = (why) => { process.stderr.write(`${why}\n${USAGE}\n`); return 2; };
  while (rest.length) {
    const option = rest.shift();
    if (option === '--app-continue' || option === '--person') {
      if (opts.opener) return wrong('--app-continue and --person: one of them opened the turn');
      opts.opener = option.slice(2);
      continue;
    }
    const key = { '--part': 'part', '--session': 'session', '--projects': 'projects', '--result': 'result', '--said': 'said', '--now': 'now' }[option];
    if (!key) return wrong(`unknown option ${option}`);
    if (!rest.length) return wrong(`${option} needs a value`);
    opts[key] = rest.shift();
  }
  const now = opts.now === null ? Date.now() : time(utcTime(opts.now));
  if (now === null) return wrong('--now needs a UTC time');
  if (opts.said !== null && opts.said !== 'unknown' && !utcTime(opts.said)) return wrong('--said needs a UTC time, or unknown');
  if ((stateFile === null) !== (opts.part === null) || (stateFile === null && opts.session === null)) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  let out;
  try {
    out = limitOf({ ...opts, now, state: stateFile ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : null });
  } catch (e) {
    out = { found: false, reason: e.message };
  }
  process.stdout.write(`${JSON.stringify(out)}\n`);
  return 0;
}

function realPath(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}
const samePath = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
if (process.argv[1] && samePath(realPath(process.argv[1]), realPath(fileURLToPath(import.meta.url)))) {
  if (Number(process.versions.node.split('.')[0]) < 18) {
    process.stderr.write(`baton's scripts need Node 18 or later; this is ${process.versions.node}\n`);
    process.exit(1);
  }
  process.exitCode = main(process.argv.slice(2));
}
