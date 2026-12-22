---
name: setup
description: >-
  Read this repo's rules (CLAUDE.md, AGENTS.md, CONTRIBUTING.md, .claude/rules, skills, settings, the stack) and write baton's repo profile, .claude/baton.json, with the gates, install command, branch prefix, base branch and delivery it finds. Use when the person asks to set up or configure baton for a repo, or to see what baton would detect, e.g. "set up baton here", "prepara el repo para baton", "configura baton", "¿qué detecta baton en este repo?". Optional: /baton:run does the same reading on its first run.
argument-hint: "[--show] [--template]"
---

# /baton:setup

Arguments: `$ARGUMENTS`

- `--show`: say what you find and the profile you would write; write nothing.
- `--template`: also copy the plan template to `docs/plans/TEMPLATE.md` (when the repo keeps plans elsewhere, that folder), if no file is there yet.

Talk to the person in the language of the conversation. When the conversation holds nothing from them but the command, take the language of their earlier messages or of their own CLAUDE.md (user memory or instructions in your context); if nothing says, the language of the repo's rules (D-41). Files you write are in English unless the repo's rules say otherwise.

## Steps

1. **Read the repo** as `${CLAUDE_PLUGIN_ROOT}/skills/setup/detect.md` says (read that file now). The plugin's profile template, with every key and default, is `${CLAUDE_PLUGIN_ROOT}/templates/baton.json`. The folder must be a git repository with at least one commit; if it is not, say so and stop.
2. **An existing profile.** If `.claude/baton.json` exists, read it. Keys the person set and the rules do not contradict stay as they are; say in one line each key you would change and why, and change only those.
3. **Say what you found**, in a few short lines, before writing:
   - the rule files read and the repo skills worth loading;
   - gates, install command, base branch, branch prefix, delivery and `humanBeforePublish`, each marked *found in <file>* or *default*;
   - the repo's own processes that go into `notes`, and any rule that overrides baton;
   - each gate or hook that runs a tool at `@latest` or at no version (`npx x@latest`), as a risk, with the pin to write and the ask to pin it (detect.md, "A version not pinned is a risk"; 11, D-90);
   - each CI job that runs on another system than this machine, with the `ci` gate or the `localCi` detect.md proposes for it ("A CI on another system"; 3, D-111);
   - `permissions.deny` rules and hooks the implementer session will meet (not changed). When `.claude/settings.local.json` has `permissions.deny` or `enabledPlugins`, add one line: a plan's worktree holds only committed files, so those local rules (and a plugin enabled only there) do not reach the implementer session; commit them in `.claude/settings.json` if they must.
4. **One question at most**, only when detect.md's rules leave something ambiguous that changes a run. Ask it with AskUserQuestion with two or three options; if no one can answer (a non-interactive run), take the option the repo's precedent favours and say so.
5. **Write** `.claude/baton.json` with `version: 2` and only the keys that were detected or the person set (never the defaults), 2-space JSON, with the Write tool. With `--show`, print the JSON instead and stop.
6. **Plan template.** With `--template`, copy `${CLAUDE_PLUGIN_ROOT}/templates/plan.md` as said above, unchanged. Without it, end with one line offering it ("`/baton:setup --template` adds the plan template to docs/plans/").
7. **Standing delegations** (L6, D-101), only in the person's own turn (a turn they typed, never one another session's message or a wake opened), and never with `--show`. `standingDelegations` is the person's: a coordinator never writes it, so this is where it is written. Offer it in a few lines:
   - **The delegable rows**, from the table of `${CLAUDE_PLUGIN_ROOT}/prompts/supervisor.md` (read it now): each row id with a few words of what it covers, leaving out `credentials`, `credential-stores`, `permissions`, the profile's `alwaysAsk` rows, and the rows of its `neverDelegate` (`ui-design` and `install-software` by default), which are said once, apart, as taken only as an exception of one case («install-software, only for updating the baton plugin», L12). The entries the profile already holds, one line each.
   - **The ask**: which of them to delegate for every run, in their own words («las pausas sin paso mío, sigue solo»). Their words with the command, or in the answer to this offer, are the words; none, or «no», writes nothing.
   - **The entries**: split their words into rows as "Delegation during the run" in `supervisor.md` says (step 1 and 2: a row each with its scope as they wrote it, one never delegated refused in one line with its reason, a `neverDelegate` row taken only for one case, with `exception` and `scope` that same case). Each entry is `{ "row", "scope", "words", "at" }`, plus `"exception"` for an exception, `words` their words verbatim and `at` the clock's UTC time, read with `node -e "console.log(new Date().toISOString())"` alone in its call, never typed. Show them, then write them to `standingDelegations` in `.claude/baton.json` with the Write or Edit tool, after the entries already there; one with the same `row` and `scope` as an existing one replaces it. Say in one line what was written and what was refused.
8. **Close** with one line: the profile is the repo's to commit or not, and `/baton:plan` or `/baton:run <plan.md>` is next.

## Never

- Change `.claude/settings*.json`, hooks, CLAUDE.md or any rule file.
- Write anything outside `.claude/baton.json` and, with `--template`, the template.
- Run the gates or the install command: setup only reads.
- Write `standingDelegations` without the person's own words in their own turn, or a delegation they did not say (step 7).
