#!/usr/bin/env node
// A review or Critic round on a row's exact model: by the Agent tool, checked (D-110), or by `claude -p`
// (proposals 24, 32, 38 and 41, D-91).
//
//   node cli-review.mjs subagent <agent id | its .jsonl> --model <id> [--effort <effort>] [--out <round>.md] [--projects <dir>]
//   node cli-review.mjs check <round>.json --model <id> [--effort <effort>] [--out <round>.md] [--projects <dir>]
//   node cli-review.mjs agent <baton's root>/agents/reviewer.md --out <run folder>/reviewer-agent.json
//
// `subagent` reads the transcript of a round run by the Agent tool, found by the agent's id in the tool's result
// (<projects>/<folder>/<session>/subagents/agent-<id>.jsonl), and exits 0 only when the round can be taken: its answer
// opens with a verdict line, its `Model:` line is the row's id, every answer the transcript holds is of that model
// (Claude Code may go on with another when a filter of the model stops a request), and each request had the row's
// effort. Then it writes the answer to --out as `check` does: from the transcript, since the tool's result gives it
// indented, or not at all. A round that a usage limit stopped exits 1 with the limit's words in `limit`.
// `check` reads the JSON that `claude -p --output-format json` wrote at its end, and the run's own transcript
// (<projects>/<folder>/<session_id>.jsonl; by default the projects folder of $CLAUDE_CONFIG_DIR, else of
// ~/.claude), and exits 0 only when the round can
// be taken: the JSON is not empty and parses, the run ended as a success, its answer opens with a verdict line,
// its `Model:` line is the row's id, `modelUsage` names that id and no other model, and the effort the transcript
// recorded (`output_config.effort`) is the row's, when the transcript holds one. Then it writes the answer,
// verbatim, to --out (never over a file that exists): the round's review file. It prints what it found as
// JSON (verdict, model line, models, USD, effort, time, the tool calls denied) and, on exit 1, the problems,
// writing nothing.
// `agent` writes the reviewer's definition for `--agents` from agents/reviewer.md: its description, its body as
// the prompt and its tools, and no `model` or `effort`, so the command's --model and --effort are the only ones.
// Node 18 or later, no dependencies.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { messageCost } from './usage.mjs';

export class UsageError extends Error {}

export const AGENT_NAME = 'baton-reviewer';
const VERDICT_RE = /^(?:Verdict|Veredicto):\s*(OK|NO|BLOCKED|PASS|FAIL)\s*$/i;
const MODEL_RE = /^Model:\s*(\S+)\s*$/i;

/** The first line of the answer that is not blank, and the `Model:` line after it. */
function answerHead(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const v = lines.length ? VERDICT_RE.exec(lines[0]) : null;
  const m = lines.length > 1 ? MODEL_RE.exec(lines[1]) : null;
  return { verdict: v ? v[1].toUpperCase() : null, modelLine: m ? m[1] : null };
}

const rowsOf = (text) => String(text).split('\n').flatMap((l) => {
  if (!l.trim()) return [];
  try { return [JSON.parse(l)]; } catch { return []; /* a torn line */ }
});

const mtime = (file) => fs.statSync(file).mtimeMs;

/** The transcript of the subagent `ref`: a .jsonl as given, or an agent's id looked for in every session's folder (the latest, when a fork copied it); null when there is none. */
export function subagentFile(ref, projects) {
  if (/\.jsonl$/.test(ref)) return fs.existsSync(ref) ? ref : null;
  if (!projects || !fs.existsSync(projects)) return null;
  const name = `agent-${ref.replace(/^agent-/, '')}.jsonl`;
  const dirs = (at) => fs.readdirSync(at, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(at, d.name));
  const found = dirs(projects).flatMap(dirs).map((session) => path.join(session, 'subagents', name)).filter((f) => fs.existsSync(f));
  return found.sort((a, b) => mtime(b) - mtime(a))[0] ?? null;
}

/** Checks the transcript of a round run by the Agent tool against the row (D-110): the fields of `checkRun`, with `answers` per model and `limit`. */
export function checkSubagent(transcript, { model, effort = null } = {}) {
  if (!model) throw new UsageError('subagent needs --model <the row\'s model id>');
  const problems = [];
  const answers = new Map(); // a message's id → its model: one answer is a line per block
  const efforts = new Set();
  const calls = new Map(); // a tool call's id → its tool and command, for the denied ones
  const out = { ok: false, problems, verdict: null, modelLine: null, models: [], answers: {}, usd: null, effort: null, limit: null, denials: [], text: null };
  let handback = null;
  let last = { id: null, text: '' };
  let usd = 0;
  for (const d of rowsOf(transcript)) {
    if (d.type === 'api-request' && typeof d.params?.output_config?.effort === 'string') efforts.add(d.params.output_config.effort);
    const blocks = Array.isArray(d.message?.content) ? d.message.content : [];
    if (d.type === 'user' && d.toolDenialKind) for (const b of blocks) if (calls.has(b.tool_use_id)) out.denials.push(calls.get(b.tool_use_id));
    if (d.type !== 'assistant') continue;
    const said = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (d.message.model === '<synthetic>') {
      // What the app writes in the model's place: an error, a limit reached among them.
      out.limit = d.error === 'rate_limit' ? said || 'a usage limit was reached' : out.limit;
      continue;
    }
    out.limit = null;
    if (!answers.has(d.message.id)) {
      answers.set(d.message.id, d.message.model);
      usd += messageCost(d.message.usage, d.message.model);
    }
    if (said) last = { id: d.message.id, text: last.id === d.message.id ? last.text + said : said };
    for (const b of blocks) {
      if (b.type !== 'tool_use') continue;
      calls.set(b.id, `${b.name}${b.input?.command ? `: ${b.input.command}` : ''}`);
      if (b.name === 'SubagentHandback' && typeof b.input?.message === 'string') handback = b.input.message;
    }
  }
  for (const m of answers.values()) out.answers[m] = (out.answers[m] || 0) + 1;
  out.models = Object.keys(out.answers);
  out.usd = answers.size ? Math.round(usd * 1e4) / 1e4 : null;
  out.effort = efforts.size ? [...efforts].join(', ') : null;
  out.text = handback ?? last.text;
  Object.assign(out, answerHead(out.text));
  if (out.limit) problems.push(`a usage limit stopped the round: «${out.limit}». It is not run again: at Fable's own limit the line's reserve takes the round ("Fable's limit" in implementer.md); the account's pauses the part`);
  if (!out.verdict) problems.push('the answer has no verdict: its first line is not «Verdict: OK|NO|BLOCKED|PASS|FAIL»');
  if (out.modelLine !== model) problems.push(`the answer's Model: line is ${out.modelLine ?? 'missing'}, not the row's ${model}`);
  if (!answers.size) problems.push('the transcript holds no answer of any model');
  else if (out.models.some((m) => m !== model)) problems.push(`${out.models.filter((m) => m !== model).map((m) => `${out.answers[m]} of the round's ${answers.size} answers are of ${m}`).join(', ')}, not of the row's ${model}`);
  if (effort && efforts.size && [...efforts].some((e) => e !== effort)) problems.push(`the round's effort was ${out.effort}, not the row's ${effort}`);
  out.ok = problems.length === 0;
  return out;
}

/** The efforts a run's transcript recorded, from its session id; null when the transcript is not found. */
export function transcriptEfforts(sessionId, projects) {
  if (!sessionId || !projects || !fs.existsSync(projects)) return null;
  for (const dir of fs.readdirSync(projects, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const file = path.join(projects, dir.name, `${sessionId}.jsonl`);
    if (!fs.existsSync(file)) continue;
    // Each request the run made is an `api-request` line, its `params` as sent: the effort in `output_config`.
    const efforts = new Set();
    for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!l.includes('"api-request"')) continue;
      try {
        const d = JSON.parse(l);
        const e = d.type === 'api-request' ? d.params?.output_config?.effort : undefined;
        if (typeof e === 'string') efforts.add(e);
      } catch { /* a torn line */ }
    }
    return { file, efforts: [...efforts] };
  }
  return null;
}

/** Checks one run's JSON against the row: `{ ok, problems, ... }`; the answer's text is in `text`. */
export function checkRun(jsonText, { model, effort = null, projects = null } = {}) {
  const problems = [];
  const out = { ok: false, problems, verdict: null, modelLine: null, models: [], usd: null, effort: null, durationMs: null, sessionId: null, denials: [], text: null };
  if (!model) throw new UsageError('check needs --model <the row\'s model id>');
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    problems.push('the JSON is empty: the process ended without writing it, or was killed at the limit');
    return out;
  }
  let j;
  try { j = JSON.parse(jsonText); } catch (e) {
    problems.push(`the JSON does not parse: ${e.message}`);
    return out;
  }
  out.usd = Number.isFinite(j.total_cost_usd) ? j.total_cost_usd : null;
  out.durationMs = Number.isFinite(j.duration_ms) ? j.duration_ms : null;
  out.sessionId = typeof j.session_id === 'string' ? j.session_id : null;
  out.models = j.modelUsage && typeof j.modelUsage === 'object' ? Object.keys(j.modelUsage) : [];
  out.denials = Array.isArray(j.permission_denials)
    ? j.permission_denials.map((d) => `${d.tool_name}${d.tool_input?.command ? `: ${d.tool_input.command}` : ''}`)
    : [];
  if (j.is_error === true || (j.subtype && j.subtype !== 'success')) problems.push(`the run ended as ${j.subtype || 'an error'}${j.api_error_status ? ` (${j.api_error_status})` : ''}`);
  const text = typeof j.result === 'string' ? j.result : '';
  out.text = text;
  const head = answerHead(text);
  out.verdict = head.verdict;
  out.modelLine = head.modelLine;
  if (!head.verdict) problems.push('the answer has no verdict: its first line is not «Verdict: OK|NO|BLOCKED|PASS|FAIL»');
  if (head.modelLine !== model) problems.push(`the answer's Model: line is ${head.modelLine ?? 'missing'}, not the row's ${model}`);
  if (!out.models.includes(model)) problems.push(`modelUsage names ${out.models.join(', ') || 'no model'}, not the row's ${model}`);
  else if (out.models.length > 1) problems.push(`modelUsage names other models too: ${out.models.filter((m) => m !== model).join(', ')}`);
  const t = transcriptEfforts(out.sessionId, projects);
  if (t) {
    out.effort = t.efforts.length ? t.efforts.join(', ') : null;
    if (effort && t.efforts.length && (t.efforts.length > 1 || t.efforts[0] !== effort)) problems.push(`the run's effort was ${t.efforts.join(', ')}, not the row's ${effort}`);
  }
  out.ok = problems.length === 0;
  return out;
}

/** The reviewer's definition for `--agents`, from agents/reviewer.md, with no model and no effort. */
export function agentDefinition(markdown) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(String(markdown));
  if (!m) throw new UsageError('agents/reviewer.md has no frontmatter');
  const front = m[1].split(/\r?\n/);
  const field = (name) => {
    const i = front.findIndex((l) => l.startsWith(`${name}:`));
    if (i < 0) return null;
    const value = front[i].slice(name.length + 1).trim();
    if (!/^[>|][-+]?$/.test(value)) return value;
    const block = [];
    for (let k = i + 1; k < front.length && /^\s+\S/.test(front[k]); k++) block.push(front[k].trim());
    return block.join(value.startsWith('>') ? ' ' : '\n');
  };
  const list = (v) => (v ? v.split(',').map((x) => x.trim()).filter(Boolean) : undefined);
  const description = field('description');
  const prompt = m[2].trim();
  if (!description || !prompt) throw new UsageError('agents/reviewer.md needs a description and a body');
  const def = { description, prompt };
  const tools = list(field('tools'));
  const disallowed = list(field('disallowedTools'));
  if (tools) def.tools = tools;
  if (disallowed) def.disallowedTools = disallowed;
  return { [AGENT_NAME]: def };
}

const USAGE = 'usage: node cli-review.mjs subagent <agent id | its .jsonl> --model <id> [--effort <effort>] [--out <round>.md] [--projects <dir>]\n'
  + '       node cli-review.mjs check <round>.json --model <id> [--effort <effort>] [--out <round>.md] [--projects <dir>]\n'
  + '       node cli-review.mjs agent <baton\'s root>/agents/reviewer.md --out <run folder>/reviewer-agent.json';

function options(rest, allowed) {
  const o = {};
  for (let i = 0; i < rest.length; i += 2) {
    const [k, v] = [rest[i], rest[i + 1]];
    if (!allowed.includes(k)) throw new UsageError(`unknown option ${k}\n${USAGE}`);
    if (v === undefined) throw new UsageError(`${k} needs a value\n${USAGE}`);
    o[k.slice(2)] = v;
  }
  return o;
}

export function main(argv) {
  try {
    const [cmd, file, ...rest] = argv;
    if (!cmd || !file) throw new UsageError(USAGE);
    if (cmd === 'check' || cmd === 'subagent') {
      const o = options(rest, ['--model', '--effort', '--out', '--projects']);
      const projects = o.projects ?? path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
      const source = cmd === 'check' ? file : subagentFile(file, projects);
      if (!source) throw new UsageError(`no transcript of the subagent ${file} under ${projects}: give the path of its .jsonl`);
      if (!fs.existsSync(source)) throw new UsageError(`${source} does not exist`);
      if (o.out && fs.existsSync(o.out)) throw new UsageError(`${o.out} exists: a review file is never written over`);
      const row = { model: o.model, effort: o.effort ?? null };
      const text0 = fs.readFileSync(source, 'utf8');
      const r = cmd === 'check' ? checkRun(text0, { ...row, projects }) : { transcript: source, ...checkSubagent(text0, row) };
      const { text, ...shown } = r;
      if (r.ok && o.out) fs.writeFileSync(o.out, text.endsWith('\n') ? text : `${text}\n`, { flag: 'wx' });
      process.stdout.write(`${JSON.stringify({ ...shown, written: r.ok && o.out ? o.out : null }, null, 1)}\n`);
      return r.ok ? 0 : 1;
    }
    if (cmd === 'agent') {
      const o = options(rest, ['--out']);
      if (!o.out) throw new UsageError(`agent needs --out\n${USAGE}`);
      if (!fs.existsSync(file)) throw new UsageError(`${file} does not exist`);
      fs.writeFileSync(o.out, `${JSON.stringify(agentDefinition(fs.readFileSync(file, 'utf8')), null, 1)}\n`);
      process.stdout.write(`${o.out}: the agent ${AGENT_NAME}, with no model and no effort\n`);
      return 0;
    }
    throw new UsageError(USAGE);
  } catch (e) {
    process.stderr.write(`${e instanceof UsageError ? e.message : e.stack || e}\n`);
    return e instanceof UsageError ? 2 : 1;
  }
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
