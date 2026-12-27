#!/usr/bin/env node
// The sections of a run's report that its files already hold, rebuilt by a script (0.7.0, D-111).
//
//   node report.mjs <runDir>/state.json [--projects <dir>] [--coordinator-title <title> ...]
//        [--transcript <role>[:<part>]=<file.jsonl> ...] [--plan-usage "<text>"] [--pr <repo>=<url> ...]
//        [--delivering <repo>[=<head>] ...]
//
// It rebuilds four sections of <runDir>/report.md, and nothing else: the header, "Observations", "Cost" and
// "What needed you", from state.json, events.jsonl, decisions.md and the transcripts (usage.mjs). The rest of the
// report is the coordinator's, and stays byte for byte but for one thing: the report is published, so in the whole of it
// each path of this machine is written relative to the checkout, or with `~` (clean.mjs). Its sections go between two comments, which Markdown does
// not show: `<!-- baton:cost -->` … `<!-- /baton:cost -->` (`header`, `observations`, `cost`, `needed`). With them,
// only the text between is replaced; the opening one carries a mark of that text (`<!-- baton:cost 1a2b3c4d -->`), so
// the next run knows whether a hand changed it. A report without them (written by hand, or by 0.6) gets them: the
// header's own lines and the three sections' text are replaced. Whenever a text that is not the script's goes, the
// report as it was is kept beside it (`report-before-<time>.md`). A pair that holds a heading or another comment of
// baton is refused: its closing comment is not where it was, and a whole section would go with it.
//
// What only the app gives comes as an argument: the chats' titles (get_session) and the plan's usage (get_usage).
// --pr gives a pull request opened a moment ago, which the state does not hold yet. --delivering names the repos that a
// delivery is about to publish, with the head it publishes: the report is a pull request's body, read once the run is
// delivered, and the state says so only after. What a run's files do not say is left out or said as "not measured",
// never as 0.
//
// It looks at the commits the text cites too, in the run's repos: `commits` in what it prints names those on no branch
// of the run, those no repo has, and a head to publish that the text does not cite.
//
// The report is published, as a pull request's body: a message of the person that `presses` does not hold goes in it
// by its time alone, and its first words only in what the script prints, for the coordinator.
// At a delivery it writes the run's line in <runsDir>/spend.jsonl too, for the estimates to come (spend.mjs, D-115).
// In the foreground; Node 18 or later, no dependencies.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkoutOf, cleanText, rootsOf } from './clean.mjs';
import { nowIso } from './decisions.mjs';
import { lineOf, nextRunAt, writeLine } from './spend.mjs';
import { UsageError, usage } from './usage.mjs';

/** The report's sections, in the template's order; the script's own, by the name of their comments. */
export const ORDER = ['Parts', 'Added after the delivery', 'Settled while the plan ran', 'Decisions by the supervisor', 'Observations', 'Reviews', 'Notes', 'Final review', 'Size', 'Local CI', 'Close', 'Repeated findings', 'Proposed profile changes', 'Cost', 'What needed you'];
export const OWN = { observations: 'Observations', cost: 'Cost', needed: 'What needed you' };
const HEADER_LABELS = ['Plan', 'Branch', 'Repos', 'Delivery', 'Delivered again', 'Merge', 'Delivery order', 'Back to the base', 'Started / finished'];

const list = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined) : []);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const oneLine = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const short = (sha) => String(sha ?? '').slice(0, 8);
/** A time as the report writes it, to the minute. */
const at = (t) => (typeof t === 'string' && !Number.isNaN(Date.parse(t)) ? `${new Date(t).toISOString().slice(0, 16).replace('T', ' ')}Z` : 'time not recorded');
const cut = (t, max) => {
  const text = oneLine(t);
  if (text.length <= max) return text;
  const s = text.slice(0, max);
  return `${s.slice(0, Math.max(s.lastIndexOf(' '), max - 30))}…`;
};

// ---------------------------------------------------------------- the report's text

/** The lines of a text with their offsets, and whether each is inside a fenced block. */
function linesOf(text) {
  const out = [];
  let fence = null;
  let start = 0;
  while (start < text.length) {
    let end = text.indexOf('\n', start);
    end = end < 0 ? text.length : end + 1;
    const raw = text.slice(start, end).replace(/\r?\n$/, '').replace(/^\uFEFF/, '');
    const f = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(raw);
    let fenced = fence !== null;
    if (f && fence === null) { fence = f[1]; fenced = true; } else if (f && fence !== null && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null;
    out.push({ raw, start, end, fenced });
    start = end;
  }
  return out;
}

/** The mark of a section's text, whatever its line ends. */
const markOf = (text) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex').slice(0, 8);
const OPEN_RE = (key) => new RegExp(`^<!-- baton:${key}(?: ([0-9a-f]{8}))? -->$`);
const closing = (key) => `<!-- /baton:${key} -->`;

/** A section's comments: the lines of both, and the mark the opening one carries; null without them; a pair that is not in its place is refused. */
function between(lines, key) {
  const o = lines.filter((l) => !l.fenced && OPEN_RE(key).test(l.raw.trim()));
  const c = lines.filter((l) => !l.fenced && l.raw.trim() === closing(key));
  if (!o.length && !c.length) return null;
  const pair = `report.md: <!-- baton:${key} --> and ${closing(key)}`;
  if (o.length !== 1 || c.length !== 1 || c[0].start < o[0].end) throw new UsageError(`${pair} go once each, on lines of their own, in that order: mend them, or take both out; nothing written`);
  const other = lines.find((l) => !l.fenced && l.start >= o[0].end && l.start < c[0].start && (/^ {0,3}#{1,2} /.test(l.raw) || /^<!-- \/?baton:\w+(?: [0-9a-f]{8})? -->$/.test(l.raw.trim())));
  if (other) throw new UsageError(`${pair} hold «${cut(other.raw, 60)}», which is not of that section: put the closing one back at its end; nothing written`);
  return { open: o[0], close: c[0], mark: OPEN_RE(key).exec(o[0].raw.trim())[1] ?? null };
}

/** Whether the text between a section's comments is a hand's: not what its mark says, nor, with no mark, the template's words. */
const byHand = (text, mark) => (mark === null ? text.trim() !== '' && !/^<Written by [^\n]*>$/.test(text.trim()) : markOf(text) !== mark);

/**
 * The report with the script's sections put in place: `blocks` is `{ header, observations, cost, needed }`, each its
 * lines. Gives the new text and the sections where a text that was not the script's went (`replaced`).
 */
export function rebuild(text, blocks) {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const body = (b) => `${b.join(eol)}${eol}`;
  const replaced = [];
  let out = text;
  for (const [key, block] of Object.entries(blocks)) {
    const lines = linesOf(out);
    const inside = between(lines, key);
    const wrapped = body([`<!-- baton:${key} ${markOf(body(block))} -->`, ...block, closing(key)]);
    if (inside) {
      if (byHand(out.slice(inside.open.end, inside.close.start), inside.mark)) replaced.push(key);
      out = out.slice(0, inside.open.start) + wrapped + out.slice(inside.close.end);
      continue;
    }
    const heads = lines.filter((l) => !l.fenced && /^## /.test(l.raw)).map((l) => ({ ...l, title: l.raw.slice(3).trim() }));
    if (key === 'header') {
      const title = lines.find((l) => !l.fenced && /^# /.test(l.raw));
      const first = heads[0]?.start ?? out.length;
      if (!title || title.start > first) throw new UsageError('report.md has no title: its first line is "# <plan title> — baton report" (templates/report.md); nothing written');
      let own = false;
      let kept = '';
      for (const l of lines.filter((x) => x.start >= title.end && x.start < first)) {
        const label = /^- \*\*([^*]+?):?\*\*/.exec(l.raw)?.[1];
        // A bullet of the script's, and what is indented under it.
        own = !l.fenced && label !== undefined ? HEADER_LABELS.includes(label.trim()) : own && /^\s+\S/.test(l.raw);
        if (own) { if (!replaced.includes(key)) replaced.push(key); } else kept += out.slice(l.start, l.end);
      }
      const gap = kept.trim() ? kept.replace(/^(?:[ \t]*\r?\n)+/, '') : '';
      const top = out.slice(0, title.end) + (/\n$/.test(out.slice(0, title.end)) ? '' : eol);
      out = `${top}${eol}${wrapped}${eol}${gap}${out.slice(first)}`;
      continue;
    }
    const mine = heads.filter((h) => h.title === OWN[key]);
    if (mine.length > 1) throw new UsageError(`report.md has "## ${OWN[key]}" ${mine.length} times: leave one; nothing written`);
    if (mine.length) {
      const next = heads.find((h) => h.start > mine[0].start)?.start ?? out.length;
      if (out.slice(mine[0].end, next).trim()) replaced.push(key);
      out = `${out.slice(0, mine[0].end).replace(/\r?\n?$/, eol)}${eol}${wrapped}${next < out.length ? eol : ''}${out.slice(next)}`;
      continue;
    }
    const after = ORDER.slice(ORDER.indexOf(OWN[key]) + 1);
    const next = heads.find((h) => after.includes(h.title))?.start ?? out.length;
    const before = out.slice(0, next).replace(/\s*$/, '');
    out = `${before}${eol}${eol}## ${OWN[key]}${eol}${eol}${wrapped}${next < out.length ? eol : ''}${out.slice(next)}`;
  }
  return { text: out, replaced };
}

// The names a report in Spanish gives the script's sections and header lines: with those of the script beside them, a
// reader finds two figures for one thing.
const OLD_HEADINGS = /^(coste|costes|coste del run|observaciones|(lo que|en que|que) (te|hizo) .*|lo que necesito de ti|pulsaciones)$/;
const OLD_LABELS = /^(rama|ramas|repositorios|entrega|entregado de nuevo|orden de (la )?entrega|fusion|vuelta a la base|inicio|inicio \/ fin|empezado \/ terminado|coste|pulsaciones)$/;
const plainName = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** The headings and header lines of a report that say, under another name, what the script's sections say. */
export function oldNames(text) {
  const lines = linesOf(text).filter((l) => !l.fenced);
  const first = lines.findIndex((l) => /^## /.test(l.raw));
  return [
    ...lines.slice(0, first < 0 ? lines.length : first).map((l) => /^- \*\*([^*]+?):?\*\*/.exec(l.raw)?.[1]).filter((t) => t && OLD_LABELS.test(plainName(t))).map((t) => `- **${t}:**`),
    ...lines.filter((l) => /^## /.test(l.raw) && OLD_HEADINGS.test(plainName(l.raw.slice(3)))).map((l) => l.raw.trim()),
  ];
}

// ---------------------------------------------------------------- the header

/** When the run was first delivered: the first event that left it so. */
function firstDelivery(events) {
  return events.find((e) => e?.status === 'delivered')?.at ?? null;
}

const kindOf = (r) => (r.kind === 'addendum' ? 'an addendum' : 'a fix');

/** The state as the delivery under way leaves it: the repos it publishes, at their heads, and the reopenings it closes. */
export function asDelivered(state, delivering, now) {
  const d = isObj(state.delivery) ? state.delivery : {};
  const repos = { ...(isObj(d.repos) ? d.repos : {}) };
  for (const [n, head] of Object.entries(delivering)) repos[n] = { url: isObj(repos[n]) ? repos[n].url : undefined, outcome: 'pr', head };
  return { ...state, status: 'delivered', delivery: { ...d, repos }, reopens: list(state.reopens).map((r) => (r.deliveredAt ? r : { ...r, deliveredAt: now })) };
}

/** The header; `deliveredAt`, the time of a delivery the trace does not hold yet; `idle`, the repos where the run left no commit. */
export function headerBlock(state, events, { prs = {}, deliveredAt = null, idle = [] } = {}) {
  const d = isObj(state.delivery) ? state.delivery : {};
  const repos = Object.entries(isObj(state.repos) ? state.repos : {});
  const order = [...list(d.order).filter((n) => state.repos?.[n]), ...repos.map(([n]) => n).filter((n) => !list(d.order).includes(n))];
  const out = [];
  const version = state.pluginVersion ? `baton ${state.pluginVersion}` : 'baton: version not recorded';
  const ups = list(state.upgrades).map((u) => `${u.from ?? 'an earlier version'} → ${u.to} on ${at(u.at)}`);
  out.push(`- **Plan:** \`${state.plan ?? state.run}\` · iteration ${state.iteration ?? 1} · mode ${state.mode ?? 'normal'} · ${version}${ups.length ? ` (updated with the run alive: ${ups.join(', ')})` : ''}`);
  const place = state.worktree ? `worktree \`${state.worktree.replace(/\\/g, '/').replace(/^.*\/(?=\.claude\/worktrees\/)/, '')}\` (${d.worktree ?? 'in use'})` : 'checkout (no worktree)';
  const branches = [...new Set(repos.map(([, r]) => r?.branch).filter(Boolean))];
  const from = (r) => `from \`${r?.base ?? '?'}\` (${short(r?.baseSha) || 'base not recorded'})`;
  out.push(`- **Branch:** ${branches.map((b) => `\`${b}\``).join(', ') || 'not recorded'}${repos.length === 1 ? ` ${from(repos[0][1])}` : ''} · ${place}`);
  if (repos.length > 1) out.push(`- **Repos:** ${order.map((n) => `\`${n}\` ${from(state.repos[n])}`).join(' · ')}`);

  const done = isObj(d.repos) ? d.repos : {};
  const one = (n) => {
    const r = isObj(done[n]) ? done[n] : typeof done[n] === 'string' ? { outcome: done[n] } : null;
    const url = prs[n] ?? r?.url ?? (repos.length === 1 ? d.url : null);
    const extra = [r?.head ? `head \`${short(r.head)}\`` : null, r?.merged ? `merged as \`${short(r.merged)}\`` : null].filter(Boolean).join(', ');
    // Nothing went out of it, nor will: said so in the first report and in the next, whatever the state calls it.
    if (!url && idle.includes(n) && ['pr', 'merge'].includes(d.mode)) return 'nothing to publish: no commit of the run';
    if (!r && !url) return state.status === 'delivered' && ['branch', 'none'].includes(d.mode) ? (d.mode === 'branch' ? 'branch left as is' : 'nothing published') : 'not delivered yet';
    // `pr`, `pr created`, `pull request created`: the link says the rest, before the state is written and after.
    const outcome = r?.outcome && !(url || d.mode === 'pr' ? /^(pr|pull request)\b[a-z ]*$/i : /^$/).test(r.outcome) ? oneLine(r.outcome) : 'pull request';
    return `${outcome}${url ? ` ${url}` : ''}${extra ? ` (${extra})` : ''}`;
  };
  out.push(repos.length > 1 ? `- **Delivery:** ${d.mode ?? 'mode not recorded'}` : `- **Delivery:** ${d.mode ?? 'mode not recorded'} · ${one(order[0])}`);
  if (repos.length > 1) for (const n of order) out.push(`  - ${n}: ${one(n)}`);
  // Each redelivery closes every reopening it carries, so they share its time.
  const again = new Map();
  for (const r of list(state.reopens)) {
    const key = r.deliveredAt ?? '';
    again.set(key, [...(again.get(key) ?? []), `${list(r.parts).join(', ')} (${kindOf(r)})`]);
  }
  if (again.size) out.push(`- **Delivered again:** ${[...again].map(([t, w]) => (t ? `${at(t)}: ${w.join(', ')}` : `not yet: ${w.join(', ')}`)).join(' · ')}`);
  if (d.emails?.squash === true) {
    const h = list(d.emails.history).map((x) => `\`${short(x.commit)}\` added \`${x.address}\` in \`${x.file}\`, removed later`);
    out.push(`- **Merge** with squash: ${h.join('; ')}; a merge that keeps the commits keeps it in the base's history`);
  }
  const snapshot = repos.map(([n]) => [n, done[n]?.snapshot]).filter(([, s]) => s);
  const partial = list(d.partial).map((p) => `partial on ${at(p.at)}: ${list(p.repos).join(', ')}${p.outcome ? ` (${oneLine(p.outcome)})` : ''}`);
  if (repos.length > 1 || partial.length) out.push(`- **Delivery order:** ${[order.join(' → '), ...snapshot.map(([n, s]) => `snapshot \`${short(s)}\` before ${n}`), ...partial].join(' · ')}`);
  if (!state.worktree && ['pr', 'branch', 'none'].includes(d.mode) && !state.closedAt && repos.length) {
    out.push(`- **Back to the base** (once you have merged, from the checkout): ${repos.map(([n, r]) => `\`git ${n === 'root' ? '' : `-C ${r.path} `}switch ${r.base}\``).join(' · ')}`);
  }
  const last = [...again.keys()].filter(Boolean).sort().at(-1) ?? firstDelivery(events) ?? deliveredAt;
  const ended = list(state.parts).map((p) => p.doneAt).filter(Boolean).sort().at(-1);
  const finish = state.status === 'delivered' ? (last ? `delivered ${at(last)}` : 'delivered, its time not recorded')
    : `not finished: ${state.status}${ended ? `, the last part done ${at(ended)}` : ''}`;
  out.push(`- **Started / finished:** ${at(state.startedAt)} → ${finish}${state.closedAt ? ` · closed ${at(state.closedAt)}` : ''}`);
  return out;
}

// ---------------------------------------------------------------- the observations

/** The rows of decisions.md, each cell as text. */
export function tableRows(text) {
  return String(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => /^\s*\|/.test(l)).map((l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim()))
    .filter((c) => c.length >= 4 && !/^:?-+:?$/.test(c[0]) && c[0] !== 'When')
    .map(([when, part, stop, decision, why = '']) => ({ when, part, stop, decision, why }));
}

// The kinds the skills write that open with no tool's name; what fits none is an observation of its own words.
const KINDS = [
  [/^quiet wake\b/i, 'quiet wake'],
  [/^turn end \d+ in a row with no result\b/i, 'turn end with no result'],
  [/^\d+ turn ends with its own work running\b/i, 'turn ends with its own work running'],
  [/^(?:part )?\S+ started\b/i, 'part started'],
  [/^deviation accepted\b/i, 'deviation accepted'],
  [/^usage\b/i, 'usage'],
  [/^(a message )?queued\b/i, 'queued'],
  [/^critic r\d+ FAIL with only P3/i, 'critic FAIL with only P3 notes'],
  [/ taken from /, 'file taken from the notes folder'],
  [/^session opened ahead\b/i, 'session opened ahead'],
  [/^worktree folder\b/i, 'worktree folder'],
  [/^leftovers\b/i, 'leftovers'],
  [/^clos(?:e|ing)\b/i, 'close'],
  [/findings\b.*\bnot logged/i, 'findings not logged'],
];

/** The kind of an observation: the app's tool its text opens with, one of the skills' kinds, or null. */
export function obsKind(text) {
  // A tool that opens the text, or one it says was refused («FIX-2's start_session refused»).
  const tool = (/^`?([a-z]+(?:_[a-z]+)+)\b/.exec(text) ?? /^[^;:.]*?\b([a-z]+(?:_[a-z]+)+)`? refused\b/.exec(text))?.[1];
  return tool ?? KINDS.find(([re]) => re.test(text))?.[1] ?? null;
}

/** The label of an observation is written in its Stop («obs: usage») or opens its Decision; the first is then its kind. */
export function observationsBlock(decisions, file) {
  const kinds = new Map();
  for (const r of tableRows(decisions)) {
    const stop = /^obs(?::\s*(.*))?$/i.exec(r.stop);
    if (!stop && !/^obs:/i.test(r.decision)) continue;
    const text = r.decision.replace(/^obs:\s*/i, '');
    const kind = stop?.[1] ? obsKind(stop[1]) ?? stop[1] : obsKind(text);
    const k = kinds.get(kind) ?? { n: 0, parts: [], example: null };
    k.n += 1;
    if (r.part && r.part !== '—' && !k.parts.includes(r.part)) k.parts.push(r.part);
    // The label says itself: the example is what comes after it, or why.
    const rest = kind && text.toLowerCase().startsWith(kind.toLowerCase()) ? text.slice(kind.length).replace(/^[\s:,.;—-]+/, '').replace(/^(?:of )?part \S+ +/, '') : text;
    k.example ??= cut(rest || r.why, 140);
    kinds.set(kind, k);
  }
  if (!kinds.size) return ['None.'];
  const rows = [...kinds].sort((a, b) => (a[0] === null) - (b[0] === null) || b[1].n - a[1].n);
  return [
    ...rows.map(([kind, k]) => `- ${kind === null ? 'Other notes' : `\`obs: ${kind}\``} × ${k.n}${k.parts.length ? ` (part${k.parts.length > 1 ? 's' : ''} ${k.parts.join(', ')})` : ''}: ${kind === null && k.n > 1 ? 'for one, ' : ''}${k.example}`),
    '',
    `The rows themselves: \`${file}\``,
  ];
}

// ---------------------------------------------------------------- the cost

const ROLE_NAMES = {
  coordinator: 'Coordinator (this chat)',
  coordinatorSubagents: "Coordinator's subagents",
  implementer: 'Implementer sessions',
  work: "Implementers' work subagents",
  explorer: 'Explorer (`baton:explorer`)',
  reviewer: 'Reviewers',
  critic: 'Critics',
};
const PART_ROLES = [['implementer', 'implementer'], ['work', 'work'], ['explorer', 'explorer'], ['reviewer', 'reviewer'], ['critic', 'Critic']];

/** A model's name as a person reads it: `claude-opus-5-6` is Opus 5.6. */
export function modelName(id) {
  const m = /^(?:.*\.)?claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{6,})?(?:\[.*\])?$/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}` : id;
}

const usd = (n) => n.toFixed(2);
const percent = (n, total) => {
  const p = total > 0 ? (100 * n) / total : null;
  if (p === null) return '—';
  return p > 0 && p < 0.1 ? '<0.1 %' : `${p > 0 && p < 1 ? p.toFixed(1) : Math.round(p)} %`;
};

export function costBlock(state, u, { planUsage = null, trace = null, traceFile = 'events.jsonl', now }) {
  const measured = u.transcripts.length > 0;
  const out = ['| Role | USD | % | Messages | Models |', '|---|---|---|---|---|'];
  for (const [role, name] of Object.entries(ROLE_NAMES)) {
    const b = u.roles[role];
    const unknown = role.startsWith('coordinator') ? !u.coordinatorFound : !measured && b.usd === 0;
    if (unknown) { out.push(`| ${name} | not measured | — | — | — |`); continue; }
    const models = Object.entries(b.models).filter(([m]) => !m.startsWith('<')).sort((x, y) => y[1] - x[1]).map(([m]) => modelName(m));
    // A round run by `claude -p` brings its USD and no messages (D-91).
    const cli = u.claudeP.rounds.some((r) => role === (/ c\d+$/.test(r) ? 'critic' : 'reviewer'));
    out.push(`| ${name} | ${usd(b.usd)} | ${percent(b.usd, u.total)} | ${cli && !b.messages ? '—' : b.messages} | ${[...new Set(models), ...(cli ? ['`claude -p`'] : [])].join(', ') || '—'} |`);
  }
  const missing = [...(u.coordinatorFound ? [] : ['the coordinator']), ...u.partsWithoutTranscript.map((p) => `part ${p}`), ...u.claudeP.unmeasured.map((r) => `round ${r}`)];
  out.push(`| **Total** | **${measured || u.total > 0 ? usd(u.total) : 'not measured'}** | | | |`, '');
  out.push(`USD at the official price per token, the equivalent API price and not what a subscription paid, measured ${at(now)}${missing.length ? `; without what was not measured: ${missing.join(', ')}` : ''}.`, '');
  const parts = list(state.parts);
  const costs = parts.filter((p) => u.parts[p.id]).map((p) => {
    const roles = PART_ROLES.map(([k, n]) => [n, u.parts[p.id][k].usd]).filter(([, v]) => v > 0);
    return { id: p.id, status: p.status, sum: roles.reduce((s, [, v]) => s + v, 0), roles };
  }).sort((a, b) => b.sum - a.sum);
  const part = (c) => `${c.id}${c.status === 'done' ? '' : ` (${c.status})`} ${usd(c.sum)}${c.roles.length ? ` (${c.roles.map(([n, v]) => `${n} ${usd(v)}`).join(', ')})` : ''}`;
  out.push(`- **Per part:** ${costs.map(part).join(' · ') || 'not measured'}${u.partsWithoutTranscript.length ? `; not measured: ${u.partsWithoutTranscript.join(', ')}` : ''}`);
  const round = (e) => `${e.round} ${Number.isFinite(e.usd) ? `${usd(e.usd)} USD` : Number.isFinite(e.tokens) ? `${e.tokens} tokens` : '?'}${e.cli ? ' (claude -p)' : ''}`;
  const own = parts.filter((p) => list(p.reviewerUsage).length).map((p) => `${p.id}: ${list(p.reviewerUsage).map(round).join(', ')}`);
  out.push(`- **Each part's own count** (\`reviewer_usage\`; an entry in tokens is that subagent's context at its last turn, not its spend): ${own.join(' · ') || 'none recorded'}`);
  if (u.claudeP.rounds.length) out.push(`- **Rounds run by \`claude -p\`**, in the reviewers' and the Critics' rows: ${usd(u.claudeP.usd)} USD (${u.claudeP.rounds.join(', ')})`);
  if (u.claudeP.audits.rounds.length) out.push(`- **Audits by batches run by \`claude -p\`**, part of the line above: ${usd(u.claudeP.audits.usd)} USD (${u.claudeP.audits.rounds.join(', ')})`);
  out.push(`- **Your plan's usage** (\`get_usage\`, at the delivery): ${planUsage ? oneLine(planUsage) : 'not read'}`);
  out.push(`- **Trace:** ${trace === null ? 'no events.jsonl' : `\`${traceFile}\`, ${trace} lines: one per event, with what opened it, the part, the decision, the counters and the start or card`}`);
  return out;
}

// ---------------------------------------------------------------- what needed the person

const NOTES = /<system-reminder>[\s\S]*?<\/system-reminder>/g;
const textOf = (c) => (typeof c === 'string' ? c : list(c).filter((x) => x.type === 'text').map((x) => x.text).join('\n'));

// What the app writes by itself after a usage limit's reset, in the person's voice: its records said `origin: human` before
// it marked them `appContinue` (D-107).
const APP_CONTINUE = /^(I hit my usage limit while you were working|Alcancé mi límite de uso mientras trabajabas)/;

/** The person's messages in a coordinator's transcript, `[{ at, text }]`: typed, typed while a turn ran, or a question's answer. */
export function personMessages(rows) {
  const out = [];
  const seen = new Set();
  const add = (d, text) => {
    if (d.uuid && seen.has(d.uuid)) return;
    seen.add(d.uuid);
    out.push({ at: d.timestamp, text });
  };
  for (const d of rows) {
    if (!isObj(d) || d.isSidechain === true || d.isCompactSummary === true || typeof d.timestamp !== 'string') continue;
    if (d.type === 'attachment') {
      const a = d.attachment ?? {};
      if (a.type === 'queued_command' && a.commandMode === 'prompt' && (a.origin ?? d.origin)?.kind === 'human') add(d, oneLine(textOf(a.prompt)));
      continue;
    }
    if (d.type !== 'user') continue;
    if (isObj(d.toolUseResult) && isObj(d.toolUseResult.answers)) { add(d, oneLine(Object.values(d.toolUseResult.answers).join(' · '))); continue; }
    if (d.origin?.kind !== 'human' || d.appContinue === true) continue;
    const text = textOf(d.message?.content).replace(NOTES, '').trim();
    // The app's own commands (/model, /compact) ask nothing of the run; a skill's (`/baton:status`) does.
    const command = /<command-name>\/?([^<]*)<\/command-name>/.exec(text)?.[1];
    if (APP_CONTINUE.test(text) || /^\[Request interrupted/.test(text) || /^<local-command-/.test(text) || (command !== undefined && !command.includes(':'))) continue;
    add(d, oneLine(text));
  }
  return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/**
 * The `presses` against the person's messages: each entry takes the last message not taken yet at or before the time
 * its turn printed (its own time, with no turn). Gives the messages with no entry, from the first one matched to the
 * close, and the entries with no message.
 */
export function comparePresses(presses, messages, closedAt = null) {
  const free = messages.map((m) => ({ ...m, ms: Date.parse(m.at), taken: false }));
  const alone = [];
  let first = null;
  let last = null;
  for (const p of presses) {
    const t = Date.parse(p.turn ?? p.at);
    const m = free.findLast((x) => !x.taken && x.ms <= t + 1000);
    // An hour is far more than a turn takes to read the clock: an older message is another one's.
    if (!m || t - m.ms > 3600_000) { alone.push(p); continue; }
    m.taken = true;
    first = Math.min(first ?? m.ms, m.ms);
    last = Math.max(last ?? m.ms, m.ms);
  }
  const end = closedAt ? Math.max(Date.parse(closedAt), last ?? 0) : Infinity;
  return { without: first === null ? [] : free.filter((m) => !m.taken && m.ms > first && m.ms <= end).map(({ at: t, text }) => ({ at: t, text })), alone };
}

export function neededBlock(state, compared) {
  const presses = list(state.presses).filter(isObj);
  const out = presses.length ? [`${presses.length} message${presses.length > 1 ? 's' : ''} of yours, the launch included:`, '', ...presses.map((p) => `- ${at(p.turn ?? p.at)} · ${cut(p.what, 240)}`)] : ['None recorded.'];
  if (compared === null) return [...out, '', "Not compared with the chat: the coordinator's transcript was not found."];
  if (compared.without.length) out.push('', `The chat holds ${compared.without.length} more that the state did not note: ${compared.without.map((m) => at(m.at)).join(', ')}.`);
  if (compared.alone.length) out.push('', `Noted, and with no message found in the chat: ${compared.alone.map((p) => at(p.turn ?? p.at)).join(', ')}.`);
  if (!compared.without.length && !compared.alone.length && presses.length) out.push('', 'The same count as in the chat.');
  return out;
}

// ---------------------------------------------------------------- the commits

const git = (dir, args, input) => {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
};

/** Each repo of the run that git can read here: its folder, its branch and the branch's head. */
export function branchesOf(state) {
  const out = {};
  for (const [n, r] of Object.entries(isObj(state.repos) ? state.repos : {})) {
    // A worktree run's root is in the checkout once the worktree is gone.
    for (const dir of [r?.path, n === 'root' ? checkoutOf(state) : null]) {
      const head = dir && r?.branch ? git(dir, ['rev-parse', '-q', '--verify', `refs/heads/${r.branch}^{commit}`])?.trim() : null;
      if (head) { out[n] = { dir, branch: r.branch, head }; break; }
    }
  }
  return out;
}

/** The commits a report cites, outside the script's own sections: `<sha>`, or `<repo> <sha>`. */
export function citedCommits(text) {
  const own = text.replace(/<!-- baton:(\w+)(?: \w+)? -->[\s\S]*?<!-- \/baton:\1 -->/g, '');
  return [...new Set([...own.matchAll(/`(?:[^`\s]+ )?([0-9a-f]{7,40})`/g)].map((m) => m[1]))];
}

/** The cited commits that are on no branch of the run, those that no repo has, and the heads to publish left uncited; null when all is well. */
export function checkCommits(text, branches, delivering = null, idle = []) {
  const cited = citedCommits(text);
  const found = new Map();
  for (const b of Object.values(branches)) {
    const lines = cited.length ? (git(b.dir, ['cat-file', '--batch-check=%(objectname) %(objecttype)'], cited.map((c) => `${c}^{commit}\n`).join('')) ?? '').split(/\r?\n/) : [];
    const here = cited.map((c, i) => [c, /^([0-9a-f]{40,64}) commit$/.exec(lines[i] ?? '')?.[1]]).filter(([, full]) => full);
    const off = here.length ? (git(b.dir, ['rev-list', ...new Set(here.map(([, full]) => full)), `^refs/heads/${b.branch}`]) ?? '').split(/\r?\n/) : [];
    for (const [c, full] of here) found.set(c, { on: found.get(c)?.on || !off.includes(full), fulls: [...(found.get(c)?.fulls ?? []), full] });
  }
  const seen = [...found.values()].flatMap((f) => f.fulls);
  const all = Object.keys(branches).length > 0;
  const out = {
    notOnBranch: [...found].filter(([, f]) => !f.on).map(([c]) => c),
    // A word or a number can look like one: what no repo has is said only when it is surely meant as a commit.
    unknown: all ? cited.filter((c) => !found.has(c) && /\d/.test(c) && /[a-f]/.test(c)) : [],
    headNotCited: Object.keys(delivering ?? {}).filter((n) => branches[n] && !idle.includes(n) && !seen.includes(branches[n].head)).map((n) => `${n} ${short(branches[n].head)}`),
    notChecked: Object.keys(delivering ?? {}).filter((n) => !branches[n]),
  };
  const some = Object.entries(out).filter(([, v]) => v.length);
  return some.length ? Object.fromEntries(some) : null;
}

// ---------------------------------------------------------------- the whole

const readText = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
const jsonLines = (text) => String(text ?? '').split('\n').filter((l) => l.trim()).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });

/** Rebuild <runDir>/report.md; prints what was rebuilt, what is not measured and what the coordinator has to look at. */
export function report(stateFile, { projects = null, coordinatorTitles = [], extra = [], planUsage = null, prs = {}, delivering = null, now = nowIso() } = {}) {
  const dir = path.dirname(path.resolve(stateFile));
  const state = JSON.parse(readText(stateFile).replace(/^\uFEFF/, ''));
  const file = path.join(dir, 'report.md');
  const before = readText(file);
  if (before === null) throw new UsageError(`${file} does not exist: write it from templates/report.md first ("The report" in delivery-report.md); this script rebuilds its own sections of it`);
  for (const [option, given] of [['--pr', prs], ['--delivering', delivering ?? {}]]) for (const n of Object.keys(given)) if (!state.repos?.[n]) throw new UsageError(`${option} ${n}: the run has no repo "${n}" (${Object.keys(state.repos ?? {}).join(', ')})`);
  const events = readText(path.join(dir, 'events.jsonl'));
  const named = (name) => `${(typeof state.runDir === 'string' ? state.runDir : dir).replace(/\\/g, '/')}/${name}`;
  const clean = (t) => cleanText(t, { roots: rootsOf(state) });
  const branches = branchesOf(state);
  const idle = Object.keys(branches).filter((n) => branches[n].head === state.repos[n].baseSha);
  const u = usage(state, { projects, coordinatorTitles, extra, until: nextRunAt(state, path.dirname(dir)) });
  const chats = u.transcripts.filter((t) => t.role === 'coordinator').map((t) => t.file);
  const messages = personMessages(chats.flatMap((f) => jsonLines(readText(f))));
  const compared = chats.length ? comparePresses(list(state.presses).filter(isObj), messages, state.closedAt ?? null) : null;
  const own = {
    header: headerBlock(delivering ? asDelivered(state, delivering, now) : state, jsonLines(events), { prs, deliveredAt: delivering ? now : null, idle }),
    observations: observationsBlock(readText(path.join(dir, 'decisions.md')), named('decisions.md')),
    cost: costBlock(state, u, { planUsage, trace: events === null ? null : events.split('\n').filter((l) => l.trim()).length, traceFile: named('events.jsonl'), now }),
    needed: neededBlock(state, compared),
  };
  // Cleaned before their marks are taken, then the whole: what a hand wrote is published with them.
  const { text: whole, replaced } = rebuild(before, Object.fromEntries(Object.entries(own).map(([k, block]) => [k, block.map((l) => clean(l).text)])));
  const { text, count: pathsCleaned } = clean(whole);
  const commits = checkCommits(text, branches, delivering, idle);
  let kept = null;
  if (replaced.length) {
    kept = path.join(dir, `report-before-${now.replace(/[-:]/g, '')}.md`);
    fs.copyFileSync(file, kept, fs.constants.COPYFILE_EXCL);
  }
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
  // The run's line of <runsDir>/spend.jsonl, from which the next proposals estimate (22, D-115): one a run, the last delivery's.
  const spend = delivering || state.status === 'delivered' || state.closedAt ? lineOf(state, u, { events: jsonLines(events) }) : null;
  if (spend) writeLine(path.dirname(dir), spend);
  return {
    report: file,
    rebuilt: ['header', ...Object.values(OWN)],
    ...(kept ? { before: kept, next: `The text of ${replaced.map((k) => OWN[k] ?? 'the header').join(', ')} was replaced and was not this script's: what a hand wrote there is in "before"; put it back after the section's closing comment` } : {}),
    ...(oldNames(text).length ? { oldNames: oldNames(text), oldNamesNext: 'These say, by another name, what this script\'s sections say, and their figures are not rebuilt: take them out, or say in the line that they are old' } : {}),
    ...(pathsCleaned ? { pathsCleaned } : {}),
    ...(commits ? { commits: { ...commits, next: 'Cited and not on the branch, in no repo, or a head to publish that the report does not cite: mend the report and run this again before it is published; one that is rightly another\'s is said so beside it' } } : {}),
    total: u.total,
    ...(spend ? { spend } : {}),
    notMeasured: { coordinator: !u.coordinatorFound, parts: u.partsWithoutTranscript, rounds: u.claudeP.unmeasured },
    presses: list(state.presses).length,
    messagesWithoutPress: (compared?.without ?? []).map((m) => ({ at: m.at, text: cut(m.text, 80) })),
    pressesWithoutMessage: (compared?.alone ?? []).map((p) => p.at),
  };
}

const USAGE = 'usage: node report.mjs <runDir>/state.json [--projects <dir>] [--coordinator-title <title> ...] [--transcript <coordinator|implementer>[:<part>]=<file.jsonl> ...] [--plan-usage "<text>"] [--pr <repo>=<url> ...] [--delivering <repo>[=<head>] ...]';

export function main(argv) {
  try {
    const [stateFile, ...rest] = argv;
    if (!stateFile || stateFile.startsWith('--')) throw new UsageError(USAGE);
    const opts = { projects: path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects'), coordinatorTitles: [], extra: [], prs: {} };
    for (let i = 0; i < rest.length; i += 2) {
      const [k, v] = [rest[i], rest[i + 1]];
      if (v === undefined) throw new UsageError(`${k} needs a value\n${USAGE}`);
      if (k === '--projects') opts.projects = v;
      else if (k === '--coordinator-title') opts.coordinatorTitles.push(v);
      else if (k === '--plan-usage') opts.planUsage = v;
      else if (k === '--pr') {
        const m = /^([^=]+)=(https?:\/\/\S+)$/.exec(v);
        if (!m) throw new UsageError(`--pr wants <repo>=<url>; got ${v}`);
        opts.prs[m[1]] = m[2];
      } else if (k === '--delivering') {
        const m = /^([^=]+)(?:=([0-9a-f]{7,40}))?$/.exec(v);
        if (!m) throw new UsageError(`--delivering wants <repo>, or <repo>=<the commit it publishes>; got ${v}`);
        opts.delivering = { ...opts.delivering, [m[1]]: m[2] ?? null };
      } else if (k === '--transcript') {
        const m = /^(coordinator|implementer)(?::([^=]+))?=(.+)$/.exec(v);
        if (!m || !fs.existsSync(m[3])) throw new UsageError(`--transcript wants <coordinator|implementer>[:<part>]=<an existing file>; got ${v}`);
        opts.extra.push({ role: m[1], part: m[2] ?? null, file: m[3] });
      } else throw new UsageError(`unknown option ${k}\n${USAGE}`);
    }
    if (!fs.existsSync(stateFile)) throw new UsageError(`${stateFile} does not exist`);
    process.stdout.write(`${JSON.stringify(report(stateFile, opts), null, 1)}\n`);
    return 0;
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
