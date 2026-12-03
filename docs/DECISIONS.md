# baton — decisions

D-01 to D-14 were fixed when the design was chosen; D-15 to D-46 came up while building and testing v0.1, D-47 to D-57 in 0.2, D-58 to D-70 in 0.3 and D-71 onwards in 0.3.1 and 0.4, each with what changed and why. The live tests ran in two throwaway repos, `baton-demo` (no rules) and `baton-lab` (rules, a repo skill, a `deny`, pull requests). The plan, the per-phase evidence and the final report that these entries cite are kept out of this repository; the README sums up the results.

## Fixed when the design was chosen (2026-10-17)

- **D-01 · Name `baton`**, chosen by the person among English alternatives. Commands `/baton:run`, `/baton:plan`, `/baton:setup`, `/baton:status`.
- **D-02 · Design A:** one coordinator (the chat) and one implementer session per plan, reused through messages. Alternatives B (one session per part, all created at launch) and C (everything inside the chat's own session) are described in `DESIGN.es.md`; B may come later as `fresh=true`.
- **D-03 · The reviewer is a subagent of the implementer session**, not of the coordinator: no message per round, and the gates run in the worktree. Freshness comes from the new context; independence from a fixed prompt in the plugin that reads the plan and the diff by itself, to which the session passes only facts (part, start commit, round).
- **D-04 · Each writes in its own tree.** The implementer session writes results and reviews in `<worktree>/.claude/runs/<run>/`; the coordinator writes the state, decisions and report in `<checkout>/.claude/runs/<run>/` and copies the worktree's folder at delivery. This avoids writes outside a session's folder, which in auto mode may ask for a permission.
- **D-05 · The supervisor is the coordinator**, following `prompts/supervisor.md`: it already holds the plan and costs no extra process. Every decision carries its reason in `decisions.md` and one line in the chat.
- **D-06 · Publish without asking when the repo asks for it** (the person's decision), unless `humanBeforePublish`. If the branch already has an open pull request, the push updates it and the report goes as a comment.
- **D-07 · Default models:** implementer `inherit` (the coordinator's model) with effort `high`; reviewer `sonnet` with effort `medium`. The profile's `cheap` and `thorough` modes change them per plan (`baton: mode=…`).
- **D-08 · One press launches the plan:** the person's sentence. No confirmation dialog: the skill says in one line what it detected and what it will do, and starts.
- **D-09 · State lives in files** (`state.json`, briefs, results, reviews, decisions), never only in the chat's memory. Reopening the app and saying "sigue" is enough.
- **D-10 · Message quota:** a counter in `state.json` and a stop with a button. Set by measurement in D-33.
- **D-11 · No code and no hooks in the plugin:** only skills, an agent, prompts and templates. Anything that needs code (counting tokens, say) is an optional script whose absence breaks nothing. *Replaced by D-73 in 0.3.1.*
- **D-12 · Installation:** `claude plugin marketplace add andrey342/baton` and `claude plugin install baton@baton --scope user|project`, run by the chat from one sentence. In tests, project scope in the test repo with `.claude/settings.json` committed, so the worktree's session loads the plugin; after a change, uninstall and install again (or bump the version) to refresh the cached copy.
- **D-13 · Language:** text for the person in the language of their conversation; the plan and the reviews in the plan's language.
- **D-14 · Nothing destructive by default:** no `--force`, no deleting branches or worktrees with changes, no changes to the repo's or the person's settings.

## v0.1 Phase 1 (2026-10-17)

**D-15 · The implementer session reads only files inside its own folder.** At launch the coordinator copies into `<worktree>/.claude/runs/<run>/` (workerRunDir) the plugin's `prompts/implementer.md`, `agents/reviewer.md` and the plan file (`plan.md`), and writes the briefs there. The brief and the reviewer prompt point at those copies, so the brief's `{{pluginRoot}}` and `{{planAbs}}` placeholders are gone (replaced by `{{workerRunDir}}` and `{{planCopy}}`). Why: the plugin lives in a cache folder outside the worktree, and a read there from a session in auto mode may ask for a permission nobody answers (D-04's reasoning, applied to reads); a plan the person has not committed is not in the worktree at all, and the reviewer must read the plan as launched.

**D-16 · The install command runs inside the implementer session, as the first step of part A.** The original design had the coordinator run it in the background. A background job ends in a later turn that is not the person's, where `start_session` is refused (limit 1); running it in the foreground would hold the launch turn for up to ten minutes. The brief gains `{{install}}` ("none" for parts after A), and an install that fails is a `blocked` result with its last lines.

**D-17 · Briefs are written once, in workerRunDir.** The original design had the master brief in the checkout's run folder and a copy in the worktree. One file is one source; the coordinator writes it inside its own cwd (the worktree is under the checkout), and at delivery the whole workerRunDir is copied into runDir, so the briefs end up there too.

**D-18 · The implementer's final message is the `baton-result` block alone; a `wrap_up` recap starts with `baton-result: <status> · part <X>`.** The app wakes the coordinator with the first 400 characters of the session's report (its wrap-up recap, then its final message). With the status in those characters the coordinator can tell a stale `result-<part>.md` from a fresh one without timestamps; the file stays the full record.

**D-19 · Fixed message prefixes to the implementer.** Every message the coordinator sends starts with `baton ·` and one of: `part <X>: read and follow <brief>`, `part <X> replanned: …`, `answer from the plan for part <X>: …`, `answer from the person for part <X>: …` (verbatim), `retry part <X>: …`, `continue part <X> from your brief …`, `part <X>: end your turn with the baton-result block …`, `part <X> is not reviewed OK yet: …`. `implementer.md` lists them, so the implementer knows what each asks without the coordinator explaining.

**D-20 · The implementer never messages the coordinator or starts sessions.** A session started by another session is told by the app it may send one question with SendMessage. baton's channel is the result block only, so the stop, the question and the counters stay in files; a message that arrives anyway is read as a `question` result.

**D-21 · The run id is the plan's file name, kebab-cased and cut to 18 characters.** The app's session `name` takes `[a-z0-9-]`, at most 24 characters, and baton names the session `baton-<run>`. A finished run (`delivered`, `stopped`) of the same plan gets `-2`, `-3`…; a `dry-run` is reused, with its worktree, while its branch has no commits beyond its base (D-28); an open one (`running`, `waiting`, `done-not-delivered`) refuses a second launch.

**D-22 · A dry run creates the branch, worktree, exclusion, state and first brief, but runs no install and starts no session.** It writes `status: dry-run` and the `start_session` call it would make. The next real `/baton:run` of the same plan reuses the worktree and branch; an existing default branch is reused only when it has no commits beyond the base, so a dry run never collides with real work.

**D-23 · The profile is sparse and `isolation` is gone.** `setup` writes only detected keys (criterion 2); every default lives in `skills/setup/detect.md`'s table and `templates/baton.json`, which now shows the defaults (`branchPrefix: baton/`, `delivery: branch`, empty `gates` and `install`) instead of an example repo. baton v0.1 always works in a worktree, so the `isolation` key had nothing to choose.

**D-24 · Detection lives in `skills/setup/detect.md`, shared by `setup` and `run`.** One reading of the rules for both; `run` reads it only when the repo has no profile. A supporting file is not a skill and gets no `${CLAUDE_PLUGIN_ROOT}` substitution, so it names other plugin files by role and the skill that loads it gives their paths.

**D-25 · State fields added:** `run`, `gates`, `install`, `reviewRounds`, `delivery` as an object (mode, why, URL, worktree outcome), per-part `endSha`, `decisions`, `retries`, `replanned`, plus `lastSentAt` and `presses` (one entry per thing the person did, for the report's "What needed you"). Statuses: `dry-run`, `running`, `waiting`, `done-not-delivered`, `delivered`, `stopped`. Why: the supervisor's limits (six decisions, two retries, one replan per part) and the message count must survive a compaction (D-09).

**D-26 · The reviewer may use PowerShell, and its frontmatter description is a YAML block scalar.** On Windows a gate may only run through PowerShell; the agent's `tools` adds it and the prompt says to try the other shell once if one refuses. Descriptions with `: ` inside broke YAML parsing, and `claude plugin validate` does not parse skill frontmatter (it checks agents only), so every description is a `>-` block and the Phase 1 evidence parses them separately.

**D-27 · `/baton:status` reports without acting.** Only `continue` and `stop` (or "sigue", "para") change anything; `continue` follows the run skill's step 8, so resumption has one description. foreman's D-109 taught that a status answer must not open or message sessions on its own.

## v0.1 Phase 1 review fixes (2026-10-17, review round 1)

**D-28 · The same plan goes back to its same branch (review H-1).** Running a plan again after a delivery used to give run `-2` and branch `<prefix><run>-2`, so a second pull request, against the person's decision that an open pull request is updated (D-06). Now the run folder still gets `-2` (folders never collide), but the branch is the latest earlier run's when that branch still exists and is not done with: not merged into the base (`git branch --list <b> --merged <base>` empty) or with an open pull request (`gh pr list --head <b> --state open`). Only a merged or vanished branch gives a new `<prefix><run>`. `iteration` counts the runs on that branch and is said in the launch line with the pull request. When the branch is still checked out in an earlier baton worktree (a dry run, a stopped run), that worktree is used as it is, since git refuses a second checkout of one branch. A dry run is reused only while its branch has no commits beyond its base; once someone has worked on it, it counts as an earlier run. `baton: branch=` stays for the exceptional case of another branch.

**D-29 · A verdict is the first non-empty line, `Verdict:` or `Veredicto:` (review O-1).** The coordinator and the implementer read the first non-empty line of a review, past a code fence, and accept the Spanish label, so a reviewer's stray blank line does not cost a message of the quota. The reviewer is still asked for `Verdict:` in English on the very first line, whatever the review's language.

**D-30 · App tools are loaded with ToolSearch, and auto mode is checked with get_session (review O-2, O-3).** `start_session`, `get_session`, `stop_session`, `bind_pr`, `wrap_up` and PushNotification often arrive deferred; `run` and `status` say to load one with `ToolSearch select:` before concluding it is missing. The preflight reads `permissionMode` from `get_session` for this session, and falls back to the context only without that tool.

**D-31 · `setup` warns that `settings.local.json` does not reach the worktree (review O-4).** A plan's worktree holds only committed files, so `permissions.deny` or `enabledPlugins` set only in `settings.local.json` do not apply in the implementer session. `setup` says so in one line when it finds them; the README will too (Phase 4).

**D-32 · A coordinator inside an app worktree nests baton's worktree in it — kept for v0.1 (review O-5).** From `<repo>/.claude/worktrees/<x>`, `--show-toplevel` is that worktree, so baton's lands at `<x>/.claude/worktrees/baton-<run>` and its run folder under `<x>/.claude/runs/`. It works. Moving both next to the main checkout (from `--git-common-dir`) would put the coordinator's writes outside its own folder, which in auto mode may ask for a permission, and would split the run from the chat that owns it; that trade is left for 0.2, after Phase 2 shows how the app's own worktree clean-up treats baton's (review O-6).

## v0.1 Phase 2 (2026-10-17, live round 1 in baton-demo)

**D-33 · Limit 2, measured: 10 messages to other sessions per message the person writes in the sending session (adjusts D-10).** Measured by the coordinator on 2026-10-17: the 11th `SendMessage` returns "Not delivered: this session has already messaged Claude Desktop sessions 10 times since your user last typed here… Paused until your user's next message in this session". Only the person writing in that same session resets it; `<side-sessions-event>` wake-ups from other sessions do not. baton's counter stops before the message that would make it 10: at most 9 go out between two words from the person, and one stays in reserve, so the coordinator is never refused mid-plan. A plan spends one message per part plus one per answer or retry; demo used 4 in all, with a peak of 2 between presses. The README will say that a long plan with no pauses or escalations asks for a word after nine messages (Phase 4).

**D-34 · Small fixes from the live round (Phase 2 P3).** `state.delivery.worktree` now always says what happened to the worktree (`removed`, `removed; its empty folder stays while the implementer session holds it`, or `kept: <why>`); in demo-fix it stayed `null` while the report said "removed". For an iteration on an existing branch, `baseSha` is `git merge-base <base> <branch>`, not the base's current head: demo-fix took `main`'s new commit (the plan itself) as its base. The report lists `baseSha..<branch>`, the commits a pull request would show, and marks those older than the first part's `startSha` as earlier iterations.

**D-35 · Known limitation: empty worktree folders stay while their implementer session lives.** On Windows `git worktree remove` unregisters the worktree but cannot delete a folder that a live process uses as its cwd (foreman D-139). baton leaves the session alive (archiving it is the person's call), so `.claude/worktrees/baton-<run>/` stays as an empty, git-excluded folder until that session ends; the state and the report say so. Removing it later is safe (`Remove-Item` or `rmdir` on an empty folder). The README will list it (Phase 4).

**D-36 · `/baton:run` with no argument and no active run offers the repo's plan (Phase 2 review O-3).** The live round showed the model already doing it; now it is written: one plan in `docs/plans/` (or the rules' folder, `TEMPLATE.md` left out) is offered with a button and launched on the person's yes, which is still their turn, so the session may be started; several are listed; none points to `/baton:plan`.

## v0.1 Phase 3 (2026-10-17, live round 2 in baton-lab)

**D-37 · Answers are written to `settled.md` in the implementer's run folder (Phase 3 P2).** In baton-lab the reviewer of part A could not confirm the person's choice ("numbers only"): answers travelled only in the message to the implementer, and the reviewer reads the plan and the run folder. Now the coordinator appends every answer, from the plan or from the person, to `workerRunDir/settled.md` (time, part, source, question, answer verbatim) before sending it; the brief, the implementer prompt and the reviewer prompt name it, and "Already decided" plus `settled.md` are what counts as decided. The report lists it. The test session had improvised the same thing as a "Settled during part A" section in brief-B.

**D-38 · A new pull request's body is the final report (Phase 3 P3).** PR #1's body was the report as it stood at `gh pr create`, before the coordinator added the URL and the worktree's fate. Delivery now removes the worktree before writing the report, and after `gh pr create` puts the URL in and runs `gh pr edit <n> --body-file report.md`. An existing pull request gets the report, URL included, as a comment. A failed publish leaves `done-not-delivered` with the branch intact; the worktree is no longer kept for a retry, since the retry needs only the branch.

**D-39 · The profile never holds a role's default model or effort (Phase 3 P3).** The first run in baton-lab wrote `roles.implementer.model: inherit`, `effort: high` and the reviewer's defaults next to the detected skills. `run` and `detect.md` now write only `skills` under a role; models and efforts stay in `templates/baton.json` unless the person sets them.

**D-40 · Facts from the live round in baton-lab.** The app had already bound the new pull request to the coordinating session when `bind_pr` ran ("already bound"); baton treats that as success. A plan run again from the same file after editing it to one new part went back to `feat/lab` by itself (D-28: not merged, PR #1 open), with `iteration: 2`, the merge-base as `baseSha` (D-34), and a comment on PR #1 instead of a second pull request. `mode=cheap` reached both roles (implementer `sonnet`/`medium` through `start_session`, reviewer `sonnet`/`low` through the Agent tool). The repo's `deny` was not exercised: the implementer never ran `rm`. Seven reviews over both live rounds were OK in round 1 with honest criteria and repo rules, so the NO path (apply a review, round 2) is still untested live.

**D-41 · The person's language when the chat holds only a command (Phase 3 P3).** In baton-lab the test session received only `/baton:run docs/plans/lab.md` and answered the person in English: "the language of the conversation" had nothing to go on. `run`, `status` and `setup` now say: with nothing from the person but the command, use the language of their earlier messages or of their own CLAUDE.md as the context shows it; failing that, the plan's language (the repo rules' for `setup`). The plan, briefs and reviews keep the plan's language (D-13).

## v0.1 final round (2026-10-17/18)

**D-42 · The review loop's NO path, proven by a probe rather than live.** Ten live reviews over three rounds (demo, demo-fix, lab, lab-2, lab-edge) were all OK in round 1, honestly: the implementers met every criterion, including the repo rules carried in `notes`, even with `haiku`/`low`. To test the NO path without forcing a live session, a probe ran the implementer prompt with `claude -p --plugin-dir <baton> --permission-mode auto --model sonnet` in a throwaway repo whose branch already held a commit missing one criterion (a `RangeError` and its test), with a run folder and brief built exactly as `/baton:run` builds them. The `baton:reviewer` subagent returned NO with one P1 finding, unprompted; the implementer fixed it with a test, re-ran the gate, ran round 2 (OK) and ended with `reviews: r1 NO (1 finding); r2 OK` (18 turns, 100 s, 0.31 USD). The coordinator's side of a NO (`findings.jsonl`, repeated-finding rules) stays untested live; the README and the final report say so. Also confirmed in this round: `settled.md` read by the reviewer (D-37), the new pull request's body equal to the final report (D-38), a per-repo `modes.cheap` reaching both roles, and the repo's `deny` applying in auto mode (probe).

## v0.1 Phase 4 (2026-10-18)

**D-43 · No `scripts/usage.mjs` in v0.1.** The plan made it optional (D-11). The final report's token counts came from a one-off reading of the session transcripts (assistant messages' `usage`, de-duplicated by message and request id) and from the results' `reviewer_usage`; the report keeps "see the session's usage" for the implementer. A shipped script would be baton's first code, and the transcript format is the app's, not a contract; it stays for 0.2 if the report should carry the implementer's tokens by itself.

**D-44 · The README states what baton cannot do.** Its Limitations list the launch the person types (limit 1), the 10-message quota (D-33), empty worktree folders (D-35), `settings.local.json` (D-31), permission dialogs seen only in the sidebar, the NO path proven by probe only (D-42), and the folder-marketplace cache. The install sentence names `andrey342/baton`, which works once the repo is pushed; that push is the person's call.

**D-45 · Cost in USD per row, plan and role, and the model advice (Phase 4 review H-1, H-2).** The final report prices every session from its transcript (usage per message, the maximum of each field across the message's lines, cache writes split into 5-minute and 1-hour) with the official table of the `claude-api` skill shipped with Claude Code 2.1.295 (cached 2026-10-06; cache writes 1.25×/2× input). The test coordinators are split by hour into the plans' windows from `state.json`; what falls outside (start-up, follow-ups, the hand-over) is its own row. Five plans: 12.81 USD, 73 % coordinator, 24 % implementer, 3 % reviewer; the reviewer costs 0.04–0.06 USD per round against foreman's 0.4–1.1 USD. The README and the report advise launching from a Sonnet chat and fixing `roles.implementer.model` in the profile, noting that the app never starts a session on a model pricier than the chat's own.

**D-46 · What is designed but not tested live is listed (Phase 4 review H-3).** README and report name it: resuming after closing the app, replan, retries, the stop at nine messages, `humanBeforePublish`, `merge` delivery, and the coordinator's side of a NO review.


## v0.2 (2026-10-18)

**D-47 · Where the coordinator's cost goes, measured per turn.** The v0.1 coordinators (Opus 5.5) spent 0.77 USD per launch on average (5 launches of 10 to 19 API calls) and 0.39 USD per event (13 events of 3 to 13 calls, 8.3 on average). Every call reads the whole chat again, 95K to 217K tokens of which about 75K are the app's own system prompt, so a turn costs its number of calls times the chat's size; the skill's own length weighs little. A typical event spent two or three `update_plan`, one or two `date`, three to six separate `Edit`s of `state.json`, a read of the brief template and the write of the next brief, each in a call of its own. Measured from the session transcripts, turn by turn (a turn opens at each message, command or side-sessions event).

**D-48 · `/baton:event`, a short skill for every turn end, separate from `/baton:run`.** An event is three calls: one message of reads (`state.json`, the result, `git log` since the part's start, one Grep for every round's verdict and its findings' headings, the time), one message of writes (`state.json` whole, the message to the implementer, the rows of `decisions.md`, `settled.md` or `findings.jsonl` it needs) and one line to the person. `update_plan` and `wrap_up`, when the app asks for them, ride in those batches. `run` keeps only the launch, resuming moves to `event`, and `/baton:status continue` points there. `supervisor.md` is read once, the first time a stop is not `done`.

**D-49 · One brief per plan (replaces D-17's brief per part).** The launch writes `brief.md` with every part, its text and its criteria. Each message to the implementer names the part and its start commit (`baton · part B from <sha>: read and follow brief.md`), and the implementer passes that commit to the reviewer. An event no longer reads the template nor writes a brief; a replan still writes `brief-<part>-replan.md`.

**D-50 · The launch in batches.** Seven messages instead of one call per check: tools and first reads; templates, the earlier run and branch checks; the worktree; the writes (exclusion, `settled.md`, `brief.md`, `state.json`, `decisions.md`); the copies; `start_session`; the worker's id. Deferred app tools are loaded with one ToolSearch in the first batch.

**D-51 · Delivery and report in `skills/event/deliver.md`, read with the last part only.** Gather in one message (copy the run folder, the commits, the results, the reviews' Grep, the findings, the merge or pull-request checks), remove the worktree, write the report and the state in one message, publish, close. A merge is `git merge --no-ff --no-edit`: without `--no-edit` a merge commit may open an editor in a session without a terminal. After a publish question, the person's answer goes into the report's "What needed you".

**D-52 · A replan after exhausted review rounds is the supervisor's, and rounds are numbered across it.** A part blocked because its rounds ran out is replanned once with the profile's number of rounds again, numbered on (r2 after r1), so no review file is overwritten and the `NO` stays for `findings.jsonl`. The supervisor prompt says this is not "more review rounds than the profile", which is the person's.

**D-53 · Fixes from the CLI probes.** Each `NO` round is logged to `findings.jsonl` once, tracked by the part's `logged` round, whether the part ends `done` or `blocked` (the probe logged it at the replan). A message the app refuses (its quota, or a session it cannot reach) makes the coordinator write the state again without it and escalate, since the state is written in the same batch as the message. Any word from the person, a "sigue" included, resets `messagesSinceUser` before anything else (the probe's resume left it at 2 instead of 1).

**D-54 · CLI probes before the live round.** In a copy of the throwaway lab repo, with `claude -p --permission-mode auto --model sonnet` and the plugin at project scope, one conversation ran: the dry-run launch of a two-part plan (6 calls), a simulated `done` event (4 calls, the skill's load included), a `blocked` part after a `NO` review with one round allowed (3 calls: `supervisor.md` read, replan brief, decision row), the last part `done` with `humanBeforePublish` and `merge` (4 calls: worktree removed, report, publish question), the person's "Publish" (4 calls: `git merge --no-ff --no-edit`, delivered), a second plan's dry-run launch (5 calls), an install failure with nine messages sent (3 calls: retry decided, message held, quota question), the person's "Continue" (3 calls: the held retry sent, count at 1) and "sigue" with a result whose event never came (4 calls: the result's time against `lastSentAt`, next part). Simulated events cannot send messages, so the probes check the skills' reading, deciding and writing; what only the app shows (wake-ups, buttons, the quota's real refusal, closing the app mid-part) is for the live round.

## v0.2 live round (2026-10-18 to 10-21, baton-v02-lab)

**D-55 · The reviewer runs with `run_in_background: false`.** With Haiku/low the implementer called the Agent tool without it; the app ran the reviewer in the background, the turn ended before the verdict, and every part woke the coordinator twice. Opus and Sonnet had waited on their own in v0.1. `implementer.md` and the brief now say it.

**D-56 · The app wakes a chat at most 10 times in a row without a word from the person.** Seen twice in t2: after ten wake-ups the eleventh turn end was never delivered, and the run stopped in silence with the part done and its result written. The coordinator counts wake-ups in `wakesSinceUser` like messages (D-33) and asks for a word on the tenth; "sigue" picks up a result written after `lastSentAt` (D-48's resuming), which is how both stops were recovered.

**D-57 · Live results.** Seen working in the app: a retry after a transient install failure, the coordinator's side of a NO (findings logged, replan, round 2 OK), a rule proposed from a finding repeated across two plans, `humanBeforePublish` with `merge` delivery, and resuming after a lost wake-up. Not seen live: resuming with the implementer cut mid-part by closing the app, and the stop at nine messages (the person's words reset the count first; the CLI probe covers it). Coordinator cost with Opus 5.5: 0.20 USD and 3.1 calls per part event against 0.39 and 8.3 in v0.1.

## v0.3 (2026-10-26)

The design is the plan `docs/PLAN-0.3.es.md` (D1 to D14). Points 1 to 4 of its §2, what the app was not yet known to do, were measured in part 1 from the app's own records of MSG's manual Phase 3 and of the earlier baton and foreman rounds (the transcripts under `~/.claude/projects` and the desktop app's session files, read only) and with CLI probes as in D-54.

**D-58 · Schemas v2: profile, state and result block, with v1 still read (part 1).** `templates/baton.json` v2 holds every key of the plan's §4 with its default: `workspace` `worktree`, `sessions` `per-part`, `branch` (`name` null = `<branchPrefix><run>`, `createdBy` `baton`), `repos` empty (one implicit repo `.`), `untrackedPolicy` `stop` (checked only with `workspace: checkout`), the seven `hooks` as null, `deliveryOrder` empty (the order of `repos`), `merge` `never`, `humanBeforePublish` `false` (it also takes `true` and `"ask-once"`, which only the person sets; D-06 stays the default), `authority` (`neverDelegate` `ui-design`, `install-software`; `credentials` is never delegated whether named or not), `resources`, `reviewer.neverRun`, `plan.partHeading` and `plan.decided`, `closing`, `localCi`, and `models.start`, the proposal's starting point: the 0.2 defaults (implementer `inherit`/`high`, reviewer `sonnet`/`medium`) move there, `roles` keeps only `skills` (D-39), and `modes` stays as a starting point. `templates/state.json` v2 is the plan's example made whole: `coordinator`, `proposal`, `repoRunId`, `repos` by name, parts with `implementer`, `reviewer` and `critic` rows, `weight`, `uses`, `pauses`, their own `session`, `startSha`/`endSha` per repo and `verified`, plus `authority`, `locks`, `excluded` and `closing`. The archive flag D10 calls `state.sessions[]` lives in each part's and closing session's `session` object, since the top-level `sessions` holds the profile's mode. Run statuses add `proposed`, `paused` and `closing`, part statuses `paused`, and `waiting.kind` `start` and `resource`; `/baton:event` lists them under "State versions" with a v2→v1 table that `event` and `status` read by, and a run is written back in its own version, never upgraded in flight. Until `/baton:run` starts a session per part it keeps writing v1 state; `setup` writes `version: 2`, and a v1 profile reads the same with the template's defaults (its `roles.<role>.model` standing for `models.start`). The result block v2 in `prompts/implementer.md` adds `paused`, `evidence`, `deviations`, `pause`, `pr`, the Critic in `reviews` and a repo before each commit, and keeps `summary` short because the coordinator is woken with 400 characters (D-18, D-49); reading `coord-result` is the coordinator's, in part 3. Probe: `/baton:status` with `claude -p --model sonnet` in a throwaway repo holding this very run's 0.2 `state.json` (`version: 1`, nine parts) reported it in full without errors and left it unchanged (4 turns, 0.21 USD).

**D-59 · Whether `start_session` counts in the 10-message quota: not measured.** In the Phase 3 coordinator's transcript, counted per word of the person: at most 7 SendMessage in one window (no start) and, with starts, 3 starts plus 1 message; never near 10, and no quota refusal in the whole run. The app's own record of the session lists, in `peerReceipts`, 20 receipts that are all SendMessage calls and none of the transcript's 27 starts, which suggests a start is not a message to another session but does not prove the quota ignores it. baton counts each start as one message in `messagesSinceUser` until the live round (part 9) shows otherwise: being wrong costs at most an earlier «Continue».

**D-60 · Whether a card keeps `model` and `effort`: partly measured.** The tool takes `model` and `effort` with `own_initiative`, and a proposal started by id starts "exactly as proposed" (the schema in the app of 2026-10-26). Two cards were started by the person's click in MSG (`task_75dac5e4`, `task_4179be7e`): both had `model` Opus and no effort, from an Opus/high chat, and both sessions ran Opus/high, so keeping and inheriting cannot be told apart; P3's card (Opus/medium) was dismissed unstarted. Seen too: both card-started sessions woke the chat that proposed them ("The session … you started … finished a turn"), so the card fallback of D3 keeps the coordinator's events, although `wake_when_done` cannot be set on a card. D3 stands: the card's text names its model and effort, and the coordinator checks them with `get_session` at the first event; the live round starts a card whose model is below the chat's.

**D-61 · An `opus` subagent from a Sonnet session runs on Opus, and can name its model.** In the app's records, every Agent call asking `opus` from a `claude-sonnet-5-5` session (22, of which 15 `baton:reviewer` reviews with effort medium or high in MSG's Phase 3) has its subagent transcript on `claude-opus-5-5`; Haiku and Opus sessions asking `sonnet` (28) ran on `claude-sonnet-5-5`. A CLI probe (`claude -p --model sonnet`, one Agent call with `model: opus`, `run_in_background: false`) gave the same, with the subagent answering `Model: claude-opus-5-5` from its own system prompt (2 turns, 0.26 USD). So, unlike `start_session`, whose `model` cannot go above the chat's, the Agent tool runs reviewers and Critics above the session's model: the ceiling of D2 applies to implementers only, and D4's `Model:` line, copied by the reviewer from its system prompt, is reliable. Effort is not in the transcripts: not measured.

**D-62 · What else stops a start in an automated turn: partly measured.** The app marks what opened each turn (`turnOrigin`: `human`, `sdk`, `peer`). In the records, ten starts in turns opened by a side-sessions event succeeded (P1, P2, P3, CA, P4, P5 and four closing sessions of MSG's Phase 3), the longest after 7 events in a row without a word from the person; the two refusals were a turn opened by a `task-notification` (MSG P3) and one opened by another session's message (foreman, `peer`). No start was attempted after a compaction inside a chain nor at the tenth wake-up, so neither is measured. The app's own instructions say a start is refused "on a turn that another session's message or an automated event started", except a side-sessions event "right after the user's own turn here (or another such turn)", and that after many events in a row, or after a coordinator turn that was stopped or failed, notes wait for the next turn. baton keeps D-56's stop on the tenth wake-up, treats a stopped or failed turn of its own as breaking the chain, and on any refusal falls back to the card (D3); the live round records whether a compaction breaks it.

**D-63 · The model proposal: a table the person approves before anything is created (part 2; replaces D-07 and D-08).** `/baton:run <plan>` now ends its first turn with a table of the implementer, reviewer and Critic of each part (model, effort, skills), a weight and a reason that cites the plan section it rests on, from the rubric in `prompts/models.md`; the profile's `models.start`, `modes` and the plan's `mode=` and new `models=` are only where it starts. The state is written as version 2 with `status: proposed` and nothing else is created; the person's yes writes `proposal.approvedAt` and their words, and a «table approved» row opens `decisions.md`; a change rewrites the rows and adds one to `proposal.revisions`. `start_session` is called only after `approvedAt`, in the turn of the yes, which is the person's (D1); nothing skips the step, except that a 0.2 run (version 1) counts as approved by its own launch, so restarting its lost session uses `worker.model` and `effort` and asks for no table (review r3 of part 2; a probe on a v1 run with an archived worker said exactly that, 0.17 USD). The ceiling is checked against this chat's model for implementer rows only (D-61), and a row above it is marked and cannot be approved. The weight multiplies size (S 1, M 2, L 4) by the model's price factor from the official table cached 2026-10-06 (Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, Haiku 5.5 $0.10/$0.50 per MTok: Opus 2, Sonnet 1, Haiku 0.05) and by an effort factor that is baton's own estimate of tokens (low 0.5 to max 3), not a price. `--dry-run` now writes nothing at all (no state, no exclusion, no worktree), unlike 0.2 (D-54): it shows the table and what the launch would do. The launch writes version 2 state (superseding D-58's "keeps writing v1"), with each part's approved rows, the reviewer row of each part in the brief, and the first session started on the first part's row; with `sessions: "per-plan"` that session is every part's. During the run, `event` weighs each part done against its row: lowering pending rows is a line, raising them is the person's (Spending). Probes (`claude -p --model sonnet` on a three-part plan: docs, a prescribed filter, token login with an open design): the dry run showed one row per part with its reason and section, marked part 3 (Opus) as not launchable from this Sonnet chat, and created no branch, worktree or file (0.16 USD); the real proposal wrote `proposed` with revision 1 (0.24 USD); «baja P3 a Sonnet» gave a new table with revision 2 and no session (0.30 USD); the yes wrote `approvedAt`, the words and the decisions row, then stopped before any branch for lack of `start_session` (0.34 USD), which showed that an approved, unlaunched run must go straight to the launch when picked up again.

**D-64 · A new session for each part, and a coordinator that checks the work instead of believing the report (part 3; replaces D-02's one session per plan).** The launch starts the first part's session and `/baton:event` starts each next one. Each session gets `initiation: "user_asked"` (the person's approval asked for "each part in its session"), the part's approved `implementer` row as model and effort, `name` `baton-<run12>-<part>` (24 characters at most, D-21) and `title` `baton · <plan> · <part>`. Its prompt names the start commit of each repo (`from root <sha>`) and the parts done before it. Messages go only to the current part's session, and each start counts as one message (D-59). The changes, by file:
- **When the app refuses a start in an automated turn**, the same session is proposed as a card. The card keeps the model and effort but has no `cwd`, since a card cannot carry a folder (the app's words in the foreman records of 2026-10-16), and no `wake_when_done`, which the tool rejects on a card. The worktree is named in its prompt instead. The run waits with `waiting.kind: "start"` and the card's `taskId`, and a push asks for the click. The session the click starts wakes this chat (D-60) and is recognised by its name. When the person writes while the card waits, the coordinator starts a session only when the app confirms it withdrew a card nobody clicked, or, with the card gone, when the person answers that they did not click it (review r1 and r2 below).
- **Effort has a ceiling too**: `start_session` takes an effort "at or below yours". A row above this chat's effort starts at the chat's and is raised with `set_session_effort`. This run shows that works: `get_session` gives the coordinator `high` and its implementer `xhigh`.
- **`implementer.md`**:
  - a session that is not the first reads the earlier `result-*.md` and `git log`;
  - no turn ends with work still running (the wake-ups are few);
  - `baton · entrega` is the only message that authorizes a push or a pull request;
  - the tree is left clean in every repo;
  - reviews are saved verbatim;
  - the Critic loop: a FAIL is closed by a fix, one more review round and a Critic round that reads PASS;
  - how to wait for a reviewer when the Agent tool has no `run_in_background`, as in this run, where every review came back as a hand-back message.
- **`agents/reviewer.md`**: `Model: <id>` as the second line, copied from the reviewer's own system prompt (D-61); `### Criteria` and `### Gates` always present; a Critic mode answering `Verdict: PASS|FAIL`.
- **The brief**: each part's Implementer, Reviewer and Critic lines carry their skills, which closes part 2's note on `{{reviewerSkills}}`, plus a Critic prompt.
- **`event`, on a `done`**, before taking it:
  - each repo's `git status --porcelain` is empty;
  - each repo has commits;
  - the last review is OK and every review has its `### Criteria` and `### Gates`;
  - the Critic's last round is PASS, with a later round after any FAIL;
  - submodule gitlinks match;
  - every `deviations:` entry has its evidence.
  
  Each check that fails becomes one message to the part's session, and the part stays `working`. A `Model:` line that differs from the approved row is written down, and does not block. Rounds that run out make the coordinator check the open findings in the code before it replans.
- **`coord-result`** is read as `baton-result`.
- **`run` and `event` run nothing in the background**, so `run_in_background` appears in neither.
- **`deliver.md`** checks a pull request's `headRefOid` and the commits its body cites.

Messages to the implementer stay in English, like the fixed prefixes of D-19. The plan's «deja el árbol limpio» is "leave the tree clean". Probes, with `claude -p --model sonnet` and a stub MCP server named `ccd_session` that logs `start_session` and answers with the app's own texts (`probes-3.md`, 1.05 USD in all):
- a `done` with an untracked file kept the part `working` and produced the clean-tree message;
- a valid `done` set the next part `working` with its own session (`baton-notas-2`, Sonnet medium, as approved) and a prompt "from root <sha>";
- a `coord-result` was read like `baton-result`, and its refused start became a card (no `cwd`, the folder in the prompt) with `waiting.kind: "start"`;
- a session the state did not know, named `baton-notas-3`, was recognised by its name, and its `done` with a Critic FAIL and no `critic-3-r2.md` was refused;
- a `done` whose review r2 lacked `### Criteria` was refused.

Review r1 of part 3 (Opus xhigh) found five gaps, now closed and probed again with the stub (0.92 USD):
- **The clean-tree message** offered "say why a file stays", which the check never accepts. Now a stray file is committed or taken out, and one that must stay is a `question`. The same files twice in a row escalate instead of looping; the probe escalated with a question, not a second message.
- **A card already clicked** could get a second session when the person wrote before that session's first event. Now the coordinator looks for the session with `list_sessions`, then tries `dismiss_task`, and starts one only when the app confirms it withdrew a card nobody started. In the probe, `dismiss_task` said "already started" and nothing started.
- **The effort ceiling could not be checked.** `run` now loads `set_session_effort`, `dismiss_task` and `list_sessions`, keeps this chat's `effort` in `coordinator`, and an event reads it with `get_session` before a start. The probe started at `high` and raised the session to `xhigh`.
- **The card's prompt** now opens with the approved model and effort.
- **The Critic loop has limits**: the review rounds it adds count toward the part's, the Critic gets the brief's number of rounds, and running out is `blocked` like exhausted review rounds.

Review r2 found one more gap, now closed: a card gone without a click (dismissed in the app, or lost when it closed) left the run waiting for a session that would never come. Now `dismiss_task`'s answer decides:
- withdrawn: start;
- "already started": wait;
- any other error: the person, who knows whether they clicked, answers «I clicked it: wait» / «I did not: start it».

On the second answer, the coordinator starts after one more `list_sessions`. A session found later is raised to the row's effort. `event` reads `decisions.md` with a `done`, so the repeated-files rule survives a compaction. Probes, with the stub's `gone` mode (0.43 USD): «sigue» asked those two buttons and started nothing; «I did not: start it» made exactly one start, on the row's model and effort.

Review r3 found that the launch started the first session "as `/baton:event` says" without ever loading that skill. Now batch 4 reads it, and batch 7 spells out the start's fixed parameters again. The "keep waiting" branches say `status` and `waiting` stay as they are, and "Resuming" looks for a card's session by name before it starts one. A full launch with the stub, proposal then yes (0.72 USD), made one start with `wake_when_done: true`, the worktree as `cwd`, `baton-notas-1` on its row, and a prompt naming `implementer.md`, `brief.md` and `from root <sha>`.

Not seen live (as of part 3): a start inside a chain of events in the app, a real card clicked (and what `dismiss_task` answers then, or once the card is gone), whether `list_sessions` lists a session a card started, the effort raised by an event, and the pull request check.

**D-65 · Several repos, and `workspace: "checkout"` (part 4).**

**Repos and branches.** The profile's `repos` (`name`, `path`, `base`, `rules`, `reviewSkills`) make a run of several repos; without them there is one repo, `root` at `.`. Every repo gets a branch of the same name from its own base. `state.repos` holds each repo's `path`, `branch`, `base` and `baseSha`, and each part holds `startSha` and `endSha` per repo. A part names its repos in a `**Repos:**` line, or the proposal's analysis picks them ("(analysis)" in the table), and the table gets a Repos column and a line with each repo's branch and base.

**The brief.** It lists every repo, and gives each part a `**Review from:**` line with one "<repo> `<start commit>` in `<path>`" per repo of the part. The reviewer's and the Critic's prompts are built from that line, so each repo's diff is read from its own start.

**The workspace.**
- In 0.3 several repos need `workspace: "checkout"`: a worktree of the root would carry no branch of its submodules. `worktree` stays as in 0.2, for one repo.
- `checkout` runs in the folder the person uses, where runDir and workerRunDir are one folder. It allows one open run per checkout, since parts of two runs would share branches and files. It needs a clean start in each repo, untracked files following `untrackedPolicy` (`stop` or `ignore`; `exclude-local` comes with the hooks).
- The branches are made with `git -C <repo> switch -c <branch> <base>`, or `git switch <branch>` when the plan already has them, never with force. They stay after the delivery, and the report says how to go back to each base once the person has merged.
- A root that holds other repos of the run as submodules is checked with `status --ignore-submodules=all`: its gitlinks move as the submodules work, and each submodule is checked on its own.

**The delivery** follows `deliveryOrder`, or by default the repos' order with a root after its submodules.
- Before the root, and after the submodules' push for `pr`, a snapshot commits the root's gitlinks at the submodules' branch heads. It is the only commit baton itself makes; a `snapshot` hook replaces it in part 5.
- `pr` opens one pull request per repo, and each body ends with "Sibling pull requests: …".
- `merge` switches each repo to its base and merges, stopping at the first repo that does not merge cleanly.
- A pause line with `deliver: <repos>` makes a partial delivery of those repos before the pause's question.
- The order, any partial deliveries and each repo's outcome go into `state.delivery` and the report.

**Probes** (`probes-4.md`, 1.27 USD). The lab is a root on `main` with `backend` and `frontend` as submodules from local bare remotes on `develop`, a checkout profile and delivery `branch`, and the tests used part 3's stub of the app's session tools.
- **The dry run** showed the three branches and bases and "no crea worktree", and created nothing in any repo.
- **A second `/baton:run`**, with another run open in the checkout, stopped before proposing and said why.
- **The real launch** made `baton/lab` in all three repos with no worktree, and wrote a brief with each part's **Review from** line per repo.
- **The last part's `done`** delivered in the order backend → frontend → root, with the snapshot commit before root, and wrote that order in the report.

Seen and fixed in the probes: the launch had written `state.delivery` as a bare string, so the order reached the report but not the state, and `reviewRounds` as 2. The proposal's state write now names both. Not probed: `pr` with several repos (the lab has no `gh`), and a partial delivery at a pause.

Review r1 of part 4 found four gaps, now closed:
- **F-01:** `deliver.md` now says what `<path>` is: each repo's folder in the checkout, the root included, because a worktree run's worktree is gone by the publishing step. A worktree run merges only when the person's checkout is already on the base and clean, as in 0.2, and is never switched.
- **F-02:** the per-part submodule check now applies only to a part that made a snapshot. Gitlinks that move during the run wait for the delivery.
- **F-03:** `merge` with several repos reads the root's status with `--ignore-submodules=all`. A repo that cannot merge, and every repo after it, is delivered as `branch` with the reason. The snapshot compares and records the submodule's HEAD after its own step: its branch's head, or its base's merge commit with `merge`.
- **F-04:** a partial delivery asks one question at its pause (publish and continue, continue without publishing, stop), and a failure keeps the pause waiting instead of `done-not-delivered`.

Probes (0.62 USD):
- a lab part on root and backend was taken as done with no snapshot asked for;
- a `merge` delivery across the lab merged backend into `develop` and made the snapshot at that merge commit before the root merged into `main`;
- a one-repo worktree run, once its worktree was removed, merged into the checkout's `main`.

Review r2 found that a partial `merge` in a checkout run left the repo on its base, so later parts would commit straight onto it. Now a repo merged by a partial delivery goes straight back to the plan's branch, and the next part starts from its head. A worktree run's partial merge never switches anything. Probe (0.27 USD): at a pause naming backend, backend merged into `develop` and was back on `baton/lab3`, and the run waited at the pause with the outcome in its question.

**D-66 · The repo's own process: hooks, who makes the branches, untracked files and the close (part 5).** `skills/run/hooks.md`, read only by runs whose profile needs it, holds the rules.

**The hooks.** The profile can hold seven: `onStart`, `beforePart`, `afterPart`, `snapshot`, `deliver`, `onClose` and `afterMerge`. Each is a `run` command or a `text` step, `by` the coordinator (one command in the foreground, about two minutes at most, its exact command, exit and last lines in `decisions.md`) or by a part's session (written filled into the brief's new "The repo's own steps" section). `implementer.md` makes a part's start and end steps its first and last before the review. The delivery steps run only on `entrega`. `afterPart` cannot be the coordinator's, since the review is inside the session.

**The markers** are `{{run}}`, `{{planSlug}}`, `{{yyyymmdd}}`, `{{repoRunId}}`, `{{branch}}`, `{{repo}}`, `{{repos}}`, `{{report}}` and `{{title}}`. `{{repoRunId}}` follows the profile's new `repoRunId` format (`{{yyyymmdd}}-{{run}}` by default) and is kept in the state. They are filled before a hook is run, sent or written. An unknown marker stops the launch, and the brief is grepped for `{{` before it is written. The state keeps the hooks as the profile writes them, so each event can read them.

**Who makes the branches** (`branch.createdBy`):
- `baton`, as before.
- `hook`: `onStart` makes them, and each repo is then checked with `rev-parse` and `branch --show-current`, its `branchSha` kept.
- `part:<id>`: that part makes them, and they are checked at its `done`.

The profile's `branch.name` takes the markers too.

**Untracked files** in a checkout run follow `untrackedPolicy`:
- `stop`: the launch stops and names them;
- `ignore`;
- `exclude-local`: an anchored line per file in that repo's own `info/exclude`, listed in `state.excluded`, and removed with Edit at the close.

**With a `deliver` hook by session**, the coordinator writes the report, sends the last part's session `baton · entrega: <repos in order>`, waits with `status: closing`, then checks the pull requests the session reports. **The close** comes after the person says it is merged (`/baton:status close`), or right after a `merge` baton made: `onClose`, `afterMerge` (to a session as `entrega` when it pushes), the repos back to their bases, the exclusions removed, `closedAt`.

**Probes** (`probes-5.md`, 1.33 USD), in the lab with a profile whose `onStart` and `onClose` are lab scripts and whose plan file is untracked:
- with `stop`, the launch stopped and named `docs/plans/lab4.md`, with no branch made and no hook run;
- with `exclude-local`, the line `/docs/plans/lab4.md` went into the root's `info/exclude` and `state.excluded`;
- `onStart` ran as `sh ../scripts/new-run.sh 20261027-lab4 baton/lab4`, made `baton/lab4` in the three repos, and left each repo's `branch` and `branchSha` checked with `rev-parse`;
- `grep -c "{{"` gave 0 on the brief and `decisions.md`;
- the close ran `onClose`, removed the exclude line and emptied `state.excluded`.

Seen and fixed: the close left the root on the branch because its plain `status` shows the submodule pointers. It now checks the root with `--ignore-submodules=all`. Not probed: `deliver`, `snapshot`, `afterMerge` and `beforePart` run by a session, which need a live session, and `part:<id>`.

Review r1 of part 5 found that the close was not wired into the run's states. Now:
- **A closable run** is one `delivered` or `stopped` without `closedAt`, and `/baton:status close` picks among those. A `stopped` run's close only takes the repos back to their bases and removes the exclusions: nothing was merged, so no `onClose` or `afterMerge`.
- **A session hook of the close** puts the run in `closing` with `closing.phase: "close"`. Its result comes back as an event, and the session can be the last part's or one named `baton-<run12>-close`. Only then do the switch back and the clean-up run, never under a session still at work. A `deliver` hook's wait is `closing.phase: "deliver"`.
- **A checkout run** that is `delivered` or `stopped` without `closedAt`, while it still has `excluded` lines or a repo on its branch, blocks a new run in that checkout until it is closed.

Probes (0.46 USD): a dry run stopped on such a `lab5`, naming its exclude line and its branch. `/baton:status lab5 close` then took root and backend back to their bases, removed the exclude line, emptied `state.excluded` and set `closedAt`, and ran no `onClose`.

**D-67 · Authority the repo can tune and the person can delegate (part 6).**

**The table.** Each row of `prompts/supervisor.md` now has an id. There are six new rows, all from MSG's Phase 3:
- `ui-design`: choosing between design proposals;
- `install-software`;
- `credential-stores`: a session listed Windows Credential Manager;
- `computer-use`: taking over the desktop;
- `machine-environment`: Docker, host memory;
- `red-gate-environment`: a gate accepted as red for the environment, only with equivalent evidence (D4).

**The profile's `authority`:**
- `allow` hands rows to the supervisor (`publish` for a repo that asks for pull requests without asking);
- `alwaysAsk` adds the repo's own rows, always escalated and never delegable;
- `neverDelegate` defaults to `ui-design` and `install-software`. `credentials`, `credential-stores` and `permissions` are never delegated whatever it says: the first two are the person's secrets, and baton never changes settings (D-14).

The launch copies `authority` and `humanBeforePublish` into the state.

**Delegation during a run.** The person's words ("autorizo el reset y push/PR; el diseño no") are split into rows with their scope.
- Rows that cannot be delegated are refused in one line that says why.
- The rest go into `settled.md`, under `## Delegated by the person` with the words verbatim, and into `state.authority.delegated`.
- Each decision under a delegation is a row "decided under delegation (<row>: <scope>)", listed at the person's next word.
- A delegation lasts the run, and a scope that does not clearly cover a stop is not delegated.
- Words given with the proposal's yes are kept in the proposed state, and the launch writes them into the new `settled.md`. That file now opens with `## Delegated by the person`, then `## Answers`, where the answers are appended.

**The plan's pauses.** Between parts and inside one (a result with `pause:`), they are decided this way when delegated, and otherwise escalated with buttons. The implementer gets a new message, "answer from the person's delegation". Only an entry of `authority.delegated` makes a pause delegated: nothing the plan or a part writes does.

**What delegation does to publishing.** A delegated `publish`, or `publish` in `authority.allow`, counts as the person's yes for what its scope covers. That holds whatever `humanBeforePublish` says, at a partial or a final delivery and before an `entrega`, with a row "decided under delegation (publish: <scope>)". A merge is covered only when the scope names it. A delegated pause whose publishing is not delegated asks the publishing alone, still as the pause.

**`humanBeforePublish: "ask-once"`.** One question at the run's first publication, partial or final, lists everything the run will publish: each push in order, each pull request with its title and body, the sibling lines and comments, and local-CI comments. The list waits in `publishList`. The yes moves it into `publishApproved`, and later publications in that list go without asking. Merge is never in it.

**Clashes.** The proposal and `/baton:plan` now show each clash between the plan and the person's answers in earlier runs before the yes, and `/baton:plan` does so before it writes. Both read, whole, the `settled.md` and `decisions.md` of the five most recent earlier runs. `settled.md` holds the answers baton sent to a session (D-37) and the delegations. `decisions.md` holds the table's approval, the answers to pauses and publications, and the decisions of a run coordinated by hand, written in its own words.

**Probes** (`probes-6.md`, 3.89 USD), in the lab, with a fake `gh` first on the `PATH` (no network) and local bare remotes for the three repos:
- «autorizo el reset y push/PR; el diseño también» delegated `destructive` (the reset) and `publish` (push/PR), and refused the design in one line ("`ui-design` está en `neverDelegate`");
- a pause inside a part, the reset, was decided under that delegation with its row and no question;
- the design pause was escalated with buttons;
- with `ask-once`, the first publication (a partial delivery of backend at a pause) asked once, listing the pushes and pull requests of all three repos;
- after the yes, backend was pushed and its pull request opened;
- the final delivery published frontend and root, with the snapshot and the sibling pull requests, without another question;
- after review r1: with the pause and `publish` delegated under `ask-once`, A's `done` published backend with no question and started B, with both "decided under delegation" rows;
- a delegation given with the proposal's yes reached the launched state and the new `settled.md`;
- a delegated pause whose publishing was not delegated asked the publishing alone, as the pause, with the whole-list button and nothing pushed;
- after review r2: when the session's partial delivery (a `deliver` hook `by: session`) came back at a delegated pause, `closing` ended and the next part started with no question;
- a dry-run proposal showed its clash with an earlier run coordinated by hand, quoted from that run's prose `settled.md` and `decisions.md`.

Seen and fixed:
- the list waiting for the yes has its own field;
- a partial pull request's body is a short note, with the report added later as a comment;
- the delegated pause's publishing question has its kind and buttons spelled out;
- the earlier runs' files are found with a Glob and read whole, since a Grep glob with a slash matched nothing and hand-run files have no fixed format.

Not seen live: a real `gh`, a delegation taken back, a profile's `allow` and `alwaysAsk`, a `merge` under a delegated `publish`, and a real session running an `entrega`.

**D-68 · A tolerant plan format and `/baton:plan --adapt` (part 7).**

**What `/baton:run` reads** (step 1.5):
- **`partHeading`**, in the profile's `plan.partHeading` or the plan's `partHeading=`: a regular expression with a named group `id`, matched against a heading's text at any level. Ids are alphanumeric (`P1`, `CA`, `P4fix`), and numbered headings work («7.1 P1 — …»). A heading it does not match is never a part.
- **The title never counts as a part**: the only level-1 heading is the title, even when it matches.
- **Inline acceptance**: "**Aceptación P1:** …" or "Acceptance: …" on one line is one criterion, which the reviewer breaks down.
- **`decided`**, in the plan's `decided=§5,§13,§3.4` or the profile's `plan.decided`: those numbered sections count as decided, next to the "Already decided" section. The brief points to their lines in the plan copy rather than copying them.
- **Pauses inside a part** ("Parada antes de P2.8", "antes del reset de P2.8") go into `parts[].pauses[]` with their text. The brief tells the part to stop there with `status: question`, `pause: <id>` and `needs: human`, and the coordinator treats them as the `plan-pause` row (D-67).

**`--adapt <plan>`.** MSG's plans are versioned documents, so `--adapt` never changes them. It analyses the plan with the rules above, plus what the plan's own text says:
- a step the plan's order names, such as «Cierre de la Parte A», becomes a part with an id, and `idFrom` says why;
- repos come from a partition table or from paths;
- a list of the plan's stops gives the pauses inside parts;
- "pausa obligatoria" gives a pause between parts, and the delivery just before it becomes that pause's `pauseDeliver`.

It then shows what it understood and asks the doubts (at most four, only those that change parts, repos or pauses). With no one to answer, it takes the reading that stops more and records it. The map goes to `.claude/runs/_maps/<plan>.json` (`templates/map.json`), out of git, with the plan's `git hash-object`, and the plan's hash is checked again after writing. It may propose a `baton:` line as text, never written into the plan.

**The map in `/baton:run`.** A map with the same hash replaces the rules, and its doubts are shown above the table. A different hash is said, with both hashes and the way out (`--adapt` again), and the plan is read by the rules. The launch checks the hash once more (`planMap` in the state), so a plan changed between the proposal and the yes stops it.

**Probes** (`probes-7.md`, 1.23 USD). They ran on a lab copy of `C:/MSG/docs/plans/plan-fase-3-servidor-mcp-remoto.md`, read but never written there; its hash was `0763221…` before and after.
- `--adapt` found P0, P1, P2, P3, CA, P4 and P5, the pauses before P2.8 and P4.0 inside their parts, and the pause A→B before P4 with backend's partial delivery. The plan's hash was the same before and after.
- A dry run with the map showed the model table of the seven parts.
- After one line of the copy changed, the dry run named both hashes and did not use the map.

Not seen live: the doubts asked with AskUserQuestion (the probes had no one to answer), a launch from a map, and the hash check at the launch.

**D-69 · Pause, continue and the limits (part 8).**

**Pause is not stop.** «para», «pausa» or `/baton:status pause` pauses the run so it can go on; «stop» or «cancela el plan» ends it, as before. An unsure «para» is a pause, which loses nothing.
- **The pause:** `stop_session` for each part session running a turn, then the message "baton · pausa: guarda tu estado en `pause-<X>.md` (qué está hecho, qué está a medias, qué toca después), no uses computer use y termina con status: paused".
- **The state:** `status: paused`, the parts `paused`, `paused {at, from, waiting, parts}`, and a `decisions.md` row. The person's word reset the quota, so the messages fit.
- **The implementer** commits what is finished, writes `pause-<X>.md` and ends with `status: paused`.
- **While paused,** a result is checked but nothing starts and nothing is sent. A verified `done` leaves `paused.parts`, and `paused.next` holds its next part (or `"deliver"` after the last one); anything else waits in `paused.held`. On «continúa», `paused.next` goes through the same steps as any `done`: the plan's own pause with its partial delivery, the next part's start, or the delivery. A card still waiting stays: «continúa» follows the card flow (`list_sessions`, `dismiss_task`, a start only once the card is withdrawn), never a new start on a guess.
- **«para» elsewhere:** in `proposed` it is `/baton:run`'s stop; in `closing` the delivery or close under way finishes first.
- **«continúa»:** a live session gets "baton · continúa <X> desde `pause-<X>.md`". A session that is gone is started again for the same part, with the same brief and start commits, the pause file and a coordinator `beforePart`. Then the run goes back to its earlier status, asking a waiting question again.

**The limits.** Both counts are read after the event's own additions:
- **at 8,** messages or wakes, a push ("baton will need a word from you soon") and the run goes on;
- **at 9,** the next message or start is held with «Continuar».

This keeps a margin below the app's 10, where 0.2 held at the 10th.

**Another chat.** `/baton:status continue` from a chat that is not `coordinator.sessionId` says so: the part at work will not wake this chat, and «sigue» reads its result. `coordinator` changes to this chat when it starts a session for the run, since only those sessions wake it.

**Archiving** happens only with the person's yes: in the proposal («archiva las sesiones verificadas»), later, or at the close. It sets `archiveSessions`, and only a `per-part` run archives before the close. A part's session is archived once nothing more goes to it:
- once the next part's session has started;
- after its own partial delivery, when its session makes one;
- for the last part, at the close, after its hooks. A refusal (Phase 3's «live work» for hours) keeps `archived: false` and counts in `archiveTries`, retried at the coordinator's next turn. After the third refusal, one line with the session's link.

**Probes** (`probes-8.md`, 2.90 USD), with a session stub that adds `stop_session`, `archive_session`, sessions known in advance and another chat's identity:
- «para» stopped B's turn, sent the pausa message and left the run `paused` with its row;
- «continúa» sent "baton · continúa B desde `pause-B.md`" to the live session;
- with `wakesSinceUser` reaching 8 the push went out and the message was sent; reaching 9, it was held with «Continuar»;
- a chat that was not the coordinator said so, handled the waiting `done`, started the next part, and became the coordinator;
- after review r1: a `done` that arrived while paused left `paused.parts`, and «continúa» started the next part without a message to the done part;
- «para» with a card waiting left the card, and «continúa» listed, withdrew and then started once;
- with archiving on, the last part's `done` sent its `entrega` and archived nothing;
- after review r2: the last part closed while paused, and «continúa» delivered it; a next part with the plan's own pause got that pause's question on «continúa», not a start.

Not seen live: `stop_session` on a real turn (and whether the app delivers a message right after it), a session gone at «continúa», archiving at all, and its refusals.

**D-70 · The 0.3 round, the documentation and the release (part 9).**

**Where the round ran.** In the multi-repo lab under the run folder (`probes/round9`), never in `C:\MSG`, as the person settled («no quiero pausas»). This session may not start sessions, so the app was replaced in two ways (`probes-9.md`):
- **The coordinator** was one `claude -p` conversation, resumed for every turn, with a stub for the session tools and a stand-in `gh`.
- **Each part's session** was a real `claude -p` session, started with the model, effort and prompt of the stub's `start_session` call and resumed with each message the coordinator wrote.

What only the app can show stays "not seen live".

**The plan:** four parts in three repos.
- A on Haiku, B and C on Sonnet, D on Haiku, after the person lowered A and D in the proposal.
- A delegated pause inside B, given with the yes.
- A question only the person could answer, in C (UI text).
- «para» while D was at work, then «continúa».
- A pull request per repo, in `deliveryOrder`.

**Results:**
- **Presses:** 6: the command, a change with the delegation, the yes, C's answer, «para» and «continúa».
- **Wakes per part:** A 1, B 2, C 2, D 2.
- **Starts:** 4, none refused and no card.
- **Messages to sessions:** 3.
- **Cost by role** at the official list prices (`costBasis: list`), the table D-45 used, from each conversation's `modelUsage` (`probes-9.md`). The total is 3.51 USD:
  - **Coordinator:** 2.88 USD over 13 turns, 82 %.
  - **Implementers:** 0.48 USD, 14 %.
  - **Reviewers:** 0.16 USD, 4.5 %, about 0.03 to 0.05 USD per round.
  
  For A and D (Haiku implementers, Sonnet reviewers), `modelUsage` splits the two exactly. For B and C, implementer and reviewer share the model, so each reviewer is estimated at 0.04 USD from its 15,100 to 15,700 tokens, at the rate of A's and D's reviewers. D-45's split was 73 / 24 / 3 %. The coordinator here is a CLI conversation without the app's system prompt, so the shares compare, but not to the cent.
- **What happened along the way:**
  - A change and a yes in one message only revised the table, so the yes took one more press.
  - The pausa reached D after its `done`. The coordinator closed D during the pause, kept `paused.next: "deliver"`, recorded D's late `paused`, and delivered on «continúa».

**The documentation:**
- **README:** the 0.3 flow (proposal, a session per part, checking, pause and continue, the close), the plan format with `--adapt`, the authority table with delegation, the v2 profile with `workspace`, `repos` and `hooks`, the round's results, and what was not seen live.
- **`docs/DESIGN.es.md`:**
  - design B is now the default, replacing D-02, D-07 and D-08;
  - the whole shape of `state.paused` (`at`, `from`, `waiting`, `parts`, `next`, `held`);
  - why state files are written with Write and Edit only: in Windows, two part-8 probes left cp1252 bytes in them through the shell, and a UTF-8 `json.load` then failed.
- **`/baton:status` pause** writes `next: null` and `held: []` from the start.

**The release.** `version` is `0.3.0` in `.claude-plugin/plugin.json` and `marketplace.json`, and the README says 0.3. The coordinator merges into `main` and pushes; this session does not.

**Still open**, since the stubbed app could not show them, and their earlier rules stand:
- **D-59:** whether `start_session` counts in the 10-message quota. baton keeps counting each start as a message. "Starts: 4, none refused" above is not an answer to it.
- **D-60:** whether a card keeps the `model` and `effort` it was proposed with. The card's prompt keeps saying them, and the first event checks them with `get_session`.
- **D-62:** whether a compaction, or the tenth wake-up, breaks the chain of automated turns so that the next start is refused.

Not seen live, in the app:
- a start inside a chain of events, a refused start and its card, and an effort raised by an event (D-64);
- the 8 and 9 limits;
- `stop_session` on a running turn, a session gone at «continúa», and archiving and its refusals (D-69);
- a real `gh`, and a session's `entrega` through a `deliver` hook;
- a delegation taken back, a profile's `allow` and `alwaysAsk`, and a `merge` under a delegated `publish` (D-67);
- `--adapt`'s questions answered by a person, a launch from a map, and the hash check at that launch (D-68).

## v0.3.1 (2026-12-03)

The design is the plan `docs/PLAN-0.4.es.md`, parts 1 to 6. This run of it is coordinated by baton 0.3.0, the installed plugin, with its run folder at `<worktree>/.baton/runs/plan-0-4-es`.

**D-71 · The app probes: what was measured, and how the rest is read (part 2).** Part 1 wrote the kit `docs/probes/0.4-app.md`, six probes a person runs in a desktop chat. At the pause before part 2 the person chose to go on without running it («bro, no me preuntes, sigue y continua sin preguntar macho», in the run's `settled.md`). The plan allows that («Una sonda que no se pueda hacer se deja como `no medida`, con el motivo»). So part 2 wrote `docs/probes/0.4-app-results.md` from the kit's template, with only what the run itself saw live and what earlier runs recorded in `docs/analysis/fase4a.es.md`. One line per probe:
- **S1 (71), falla:** a `start_session` session cannot be counted on to write under `.claude/`. Part 1's session (`use_worktree: false`, in the plan's worktree under `.claude/worktrees/`) wrote `result-1.md`, `review-1-r1.md` and `review-1-r2.md` with Write in `<worktree>/.baton/runs/plan-0-4-es/` with no refusal (2026-12-03T13:39:35Z to 13:41:32Z). `.claude/runs` was not tried in this run: its refusal, «PreToolUse:Write hook error … only shares the folder», is from the `post4c-idem` run, in the shared checkout, where `.agents/runs` was written. Not measured: `.baton/runs` in a checkout, `.agents/runs` in a worktree.
- **S2 (48), no medida in an automatic turn:** in the person's turn (the launch), `start_session` with `cwd` = the worktree written with `/` was refused: «is reached through a symbolic link (or another spelling) of "C:\Users\javi-\…\baton-plan-0-4-es"; pass that folder as cwd instead, so the user approves the real place.» The same path with `\` was accepted. From the `seg` run: in an automatic turn, `cwd` equal to the chat's folder was refused with «This call names another place», and the same start without `cwd` worked.
- **S3 (18), no medida:** the kit was not run. Earlier evidence: three parts approved at `high` ran at `medium` per their transcripts' `output_config.effort`.
- **S4 (40), no medida:** the kit was not run.
- **S5 (7 and 72), no medida:** the kit was not run.
- **S6 (41), no medida:** the kit was not run.

How the plan reads them, the conservative way, as the coordinator settled for parts 2, 5 and 11:
- without S3, the table's effort warning of proposal 18 stays;
- without S4, proposal 40 goes to 0.5 and part 11 builds only the fallback chain of proposal 6;
- without S5, baton schedules no backup wake (proposals 7 and 72);
- without S6, part 5 relies on options 2 and 3 of proposal 41.

**D-72 · A run folder a part's session can write, `cwd` only when it names another folder, the first turn's effort, cards found by title, and a dry run's table approved (part 2).**
- **`runsDir` (71).** A new profile key, `.baton/runs` by default, chosen from S1 (D-71): `.claude/runs` fails, and `.baton/runs` is the first of the plan's two alternatives that a session wrote. The run's folders come from it: `runDir` is `<checkout>/<runsDir>/<run>/` and `workerRunDir` `<worktree>/<runsDir>/<run>/`. So do `findings.jsonl` and `_maps/` (`<checkout>/<runsDir>/`), and the line in `info/exclude`, `/<runsDir>/`. Runs of 0.3.0 and earlier stay in `.claude/runs/`. Every Glob of runs, maps and findings reads there too when `runsDir` differs, and an open run there keeps the folders its `state.json` names; a new run never goes there.
  - **The write check.** The first step of the first part writes `workerRunDir/.write-check` (`templates/brief.md`, "Before the first part"). A refused write ends that turn at once with `status: blocked` and `reason: run folder not writable`, the app's words and where the app put the file.
  - **The coordinator's answer.** `/baton:event` treats that reason as the person's, with no retry or replan: the folder would not change. The escalation names the way out, another `runsDir` (`.agents/runs`) and a new launch.
  - **Files not where expected.** When a file `/baton:event` expects is missing from workerRunDir, it looks in the app's notes folder for this chat, and copies what it finds with Read and Write. A `decisions.md` row `obs` and the line say where the file came from. `prompts/implementer.md` tells a session whose Write is refused in the run folder to say so in its result, never to work around it through the shell.
  - Not measured: `.baton/runs` in a checkout run. The write check finds that out on the first part.
- **`cwd` (48, with 13).** `start_session` omits `cwd` when it is this chat's own folder: the two are compared with no case, both kinds of slash read as `/`, no trailing slash, and Git Bash's `/c/` read as `C:/`. Otherwise it passes the native path, with `\` on Windows. That comes from S2: the `/` spelling of the worktree was refused in the person's own turn.
  - **«names another place».** That refusal is retried once without `cwd`, before the card. Without `cwd` the session starts in this chat's folder, so its prompt ends with the card's sentence that names its folder.
  - **«pass that folder as cwd instead».** That refusal is retried once with the folder the app names.
  - A refusal because the turn is automated goes to the card, as before. Rules in "The next part's session" of `/baton:event`, which step 4 of `/baton:run` follows.
- **The first turn's effort (18, the warning only).** `start_session` takes an effort at or below this chat's. `set_session_effort` was seen counting only from the session's next turn (three parts approved at `high` ran at `medium`), and S3 was not measured. So the model table marks each implementer row whose effort is above this chat's: «the first turn will run at <this chat's effort>». The raise right after the start stays. `prompts/models.md` ("The ceiling") no longer says the table needs no mark. Part 11 (40) may still make the row's effort count from the first turn.
- **A card found by title too (22).** The app names a card's session from its `title`, not its `name`. So "a card still waiting" in `/baton:event`, the resumes and `/baton:status` look for a part's session in `list_sessions` by its `name` or its `title`.
- **A dry run's table approved (25).** A dry run writes nothing, so the person's yes to its table found no `proposed` state. Step 3 of `/baton:run` now treats that yes as an approval. It writes batch 3's state, already approved, and goes on to the launch in the same turn, after the preflight's checks run again. A change or a stop to that table works as for a proposal: the change writes a proposal, and the stop writes nothing.

**D-73 · The state is written by a script; D-11 gives way (part 3).** D-11 kept code out of the plugin. In real use, a state written by hand with Write and Edit failed:
- the last part of `fase4a-p7b` was left without `endSha`, `rounds` or `verified` after 42 loose Edits;
- `decisions.md` got round times that were made up, two of them in the future;
- `fase4a-limites` closed with `closedAt` twice;
- the counters and `presses` were not kept, and an approved model was overwritten (F8).

The person decided to let baton carry code («Sí, las cinco», 2026-12-03), within limits:
- **What the code is.** Small Node scripts in `scripts/`, only for the state, the logs and arithmetic. No watchers, no hooks and nothing in the background. Node 18 or later, with no dependency beyond Node's own modules. The tests live in `scripts/test/` and run with `node --test scripts/`, a gate of the repo from this part on. On Node 22 and later, a folder given to `--test` is loaded as a module, so `scripts/package.json` names `run-tests.mjs` as its `main`, which loads every test file.
- **The preflight.** `/baton:run` checks `node --version`. Without Node 18, the proposal is shown, nothing is written, and the launch does not go on.
- **`scripts/state.mjs apply <state.json> <event>`.** The event comes as JSON on standard input, as a file, or inline, and can be a list of events applied in order. The script applies it, validates the whole result, and writes the file whole (a temporary file, then a rename). When the result is not valid, nothing is written, and the errors name each field.
  - The events are `propose`, `revise`, `approve`, `launch`, `next`, `session`, `done` and `update`.
  - Any event can also carry `person`, `wake`, `sent`, `coordinator`, the two counters, `retry`, and `set`, `parts` and `push` for the other fields.
  - What the events themselves write is refused in `set` and `parts`: the counts, `presses`, `lastSentAt`, `updatedAt`, `approvedAt`, `coordinators`, and a part's counters, times and `verified`.
  - The time comes from the machine's clock in UTC. `"$now"` stands for it inside a value, so the coordinator never writes a time of its own.
  - It prints the status, the counts and `quota` (`warn` at 8, `hold` at 9).
  - A key read twice is written back once (the last value, as `JSON.parse` reads it), and the output says so.
- **`validate <state.json>`** checks the following:
  - JSON with no duplicate key;
  - the fields every v2 state needs;
  - by `status`: an approved table and `workerRunDir` once launched, a `current` part at work in a `running` run, `waiting.kind`, `paused`, `closing.phase`, and `delivery.mode`;
  - by part status: `startSha` and `startedAt` at work; `endSha`, `verified`, `rounds` and `doneAt` once done;
  - every commit in full (40 characters);
  - no time in the future (`resumeAt` excepted).

  A state started before 0.3.1 has no `coordinators`, and is not asked for the fields 0.3.1 added. No event adds the list to it: a new coordinator only replaces `coordinator` there, so a run of 0.3.0 goes on to its end (review r1, F-01). Such a state was written by hand, so its old defects are kept rather than refused: a `done` part without `verified`, with `rounds` 0 or without `doneAt`, a short commit (7 to 40 hex characters) and a critic row without model or effort. Otherwise no event could write it again, since `verified` is protected and a `done` part is not done twice (Critic r1, F-01). A version 1 state gets only the generic checks, keeps its own statuses (`closed-merged`) and the `update` event, and its `dry-run` may be proposed again when step 1.6 reuses it (Critic r1, F-02).
- **Run as a command through a link too.** The script compares the real paths of `process.argv[1]` and of itself, so a `PLUGIN` reached through a symbolic link or a junction still runs it. Before review r1 (F-02) it then did nothing and exited 0, which the skills read as «written».
- **`runid <plan>`.** The run id goes up to 40 characters (18 before, which gave different plans one id). `run12` names the sessions within the app's 24 characters (D-21), and `--suffix` keeps `-2`, `-3`… within the 40.
- **Only the script writes the state.** `skills/run`, `skills/event` (with `deliver.md`) and `skills/status`, `hooks.md` and `supervisor.md` change `state.json` only through it, never with Write or Edit. One call goes in each message of writes, so an event costs no extra call. A session start costs one more (below).
- **The approval first (47).** On the yes, STATE `approve` is the first write, alone in its message, before `decisions.md`, the brief or anything else. `launch` refuses a state without `approvedAt`. A `proposed` run whose `decisions.md` has the «table approved» row is approved on resuming, without asking again: that was a launch of 0.3.0 that stopped between its writes. A dry run's yes writes the proposal already approved, as its first write.
- **Two counters per part (54).** `supervisorDecisions` counts the stops the coordinator decided itself, under delegation too, and holds the limit of six. `rows` counts every `decisions.md` row of the part: escalations, observations and answers. 0.3.0's `decisions` is read as `rows`.
- **Approved and actual (8).** Each part's `implementer` keeps its approved row and adds `actual` (`model`, `effort`, `at`). The coordinator reads it with `get_session` right after the start, so a start is five calls instead of four. A card's session, or a start whose read was lost, gets it at its first event. Every message of the person leaves a `presses` entry.
- **What a hand-over needs (74, in part).** Each part has `startedAt` and `doneAt`, and its `session` has its `transcript`. `coordinators[]` lists each chat that led the run and since when. The trace, `events.jsonl`, comes in part 14.
- **The branches.** `branchCreatedBy` is chosen per plan: the plan's `baton: branchCreatedBy=`, else the profile's `branch.createdBy`. It is written into the state at the proposal, so it no longer carries over from an earlier run, which had to be fixed by hand nine times in the MSG runs. The profile accepts `part:first`. `done` writes each repo's `branchSha` from its `endSha`.
- **Not seen live.** No coordinator has run these skills yet: this plan is run by baton 0.3.0. The PowerShell 7 pipe kept «Sí», and Windows PowerShell 5.1's turned it into `?S??` (a probe in this part), so 5.1 passes the event as a file.

**D-74 · Every result kept, every finding logged by a script, observations out of the decisions table, and reviews saved by copy (part 4).**
- **One result file per turn (49).** In an MSG run the `done` of S3 was lost: a later turn of the same session wrote `result-<part>.md` again over it (`docs/analysis/fase4a.es.md`, proposal 49). Now a part's own turns, up to its `done`, write `result-<part>.md`, and each later turn of that session writes a file of its own: `result-<part>-deliver.md` for an `entrega`, `result-<part>-close.md` for a `close:` message and `result-<part>-after-merge.md` for an `after merge:` one. None of them touches the `done`'s file. `/baton:event` reads the file of the turn by the run's status (`closing.phase`), and `deliver.md` reads the `done`s and earlier deliveries for the report.
  - To tell the two close steps apart, `onClose` now goes to the session as `baton · close: <text>` and `afterMerge` as `baton · after merge: <text>` (before, both went as `after merge:`). With both as session hooks, `close:` goes first and `after merge:` after its `done` (`hooks.md`, "The close").
- **`scripts/findings.mjs` (53).** The report's «Repeated findings» said «None yet» while `docs` repeated in six plans, and the Critic's findings were never logged, because the coordinator counted and copied by hand.
  - **`log <run folder> <part> <findings.jsonl> --plan <run>`** reads every `review-<part>-r<n>.md` and `critic-<part>-r<n>.md` and appends one line per `### F-` heading, in one format for both: `plan`, `part`, `kind` (`review` or `critic`), `round`, `verdict`, `id`, `priority`, `category`, `file`, `title` and `at`.
  - **`at`** is the time of the round's file, so it says when the round ran, not when it was logged.
  - **What it skips.** A heading inside a fenced block is not a finding. A review wrapped whole in a fence is read inside it. A line the file already holds is not written again (lines of 0.3 included, matched by plan, part, round, file and title). So the coordinator runs it at every `done`, `blocked` or `failed` with rounds, and the part's `logged` counter is no longer needed.
  - **Every verdict.** Rounds of any verdict are logged, so a P3 note of an `OK` round is in the register too. `verdict` tells them apart.
  - **`repeated <findings.jsonl>… [--min 2]`** counts each category once per plan over every file it is given. It takes the 0.3.0 register too, and a missing file counts as empty. It prints the categories found in two or more plans, with how many plans and findings, and their ids. The report proposes one rule for each and no longer counts by hand.
  - Six tests in `scripts/test/findings.test.mjs`. Over a `NO` review and a `FAIL` Critic, `log` writes one line per heading, with the same keys in the same order and each round's `at`. A second `log` writes nothing. `repeated` returns a category found in two plans and leaves out one found in a single plan.
- **Observations out of the decisions table (28).** A report of the MSG runs carried about 45 `obs:` rows in its decisions table (proposal 28). The table now keeps decisions, answers and escalations. A section «Observations» sums the `obs:` rows up by kind, with a count, the parts and one example each. Both end with a link to the whole `decisions.md`.
- **Reviews saved by copy (67).** Reviews of 51–62 KB were written out again with Write in an MSG run (proposal 67), which cost as many output tokens and could shorten them. When the Agent tool leaves the answer in a file of its own that holds only the review (its first line the `Verdict:`), the implementer copies it with `cp` or `Copy-Item` and checks both SHA-256 hashes. It writes the review only when there is no such file. That copy is the one shell write rule 5 of `prompts/implementer.md` allows. A transcript of JSON lines is not the review, so it is never copied as one.
- **Not seen live.** No coordinator has run these skills yet. The Agent tool's own output file holding the review alone has not been seen either: with `run_in_background: false` the answer comes back inline, so Write stays the usual way.

**D-75 · Quiet wakes, reconciling with the app's list, a watchdog for stopped parts, and no backup wake (part 5).**
- **A part already `done` (66).** In `fase4a-p7b` a part's session got notifications after its `done` (its reviewer's, two `Monitor`s). Each opened a turn, and the first woke the coordinator, whose full reads cost 0.78 USD for nothing (`docs/analysis/fase4a.es.md`, proposals 21 and 66).
  - **The implementer.** Rule 10 of `prompts/implementer.md`: after a turn's final block, such a notification opens no work. The session runs nothing, changes no file, and ends that turn with its last block again, unchanged. A `baton ·` message is never such a notification.
  - **The coordinator.** "Turn ends that need no reads" in `/baton:event`. When this conversation shows the part verified `done`, nothing was sent to its session since, and the event quotes no result or the same `done`, the coordinator reads nothing, not even the time. The quiet writes are STATE alone (`wake: true`), then an `obs` row whose time is the `updatedAt` STATE prints (review r1, F-03), then one line.
  - **From the files** (review r1, F-01 and F-02). After a compaction the conversation no longer shows the `done`, so step 2's "Nothing new" catches the same cases with the same quiet writes. One case is the session of a part the state has `done`, with nothing sent to it since, the next part's message included. In a v1 or `per-plan` run, or whenever a part goes to a session an earlier part used, one session holds several parts, and its name may be the first part's (review r4, F-01; review r5, F-01 and F-02).
    - **The session's part** is read from the state, never from the name. The current part's session belongs to the current part while that part is `working` or `paused` and its start has gone out. Otherwise it belongs to the last part `done` that names it.
    - **What follows from it.** Step 1 reads `result-<the session's part>.md`, and the quiet cases apply only to a session whose part is `done`.
    - **A held start.** While the current part's start is held for the quota, its session still belongs to the part before, and the watchdog does not check the current part, as for a card.
    - **A pause before the next part.** In a `per-part` run, `current` is still the part just done, so that part's notifications stay quiet.
  - **A repeated block** (review r6, F-02), the second case of "Nothing new", of any status: the event quotes the file's status and part, and the file is already handled (below), so an earlier event decided it. A repeated `blocked` spends no retry, and a repeated `question` is not answered twice. In return, rule 10 says that a turn answering a `baton ·` message always saves its block again, even unchanged, so real work is never read as repeated.
  - **Already handled, per part** (review r2, F-01). Every event that decides a part's result adds the result file's time to the part, `resultAt`, read in its first reads with `find <dir> -iname <file> -exec date -u -r {} …`. That command prints the time in UTC, and nothing, with exit 0, when the file is missing, so it never breaks a batch of reads. A result is new only when its time is later than `resultAt`. A part without `resultAt` has had no result decided, so any result of it is new (review r3, F-01). Its start's `lastSentAt` is written after `start_session`, and in this run part 5's session wrote its first file 11 s before it. Only a state of 0.3.0 compares with `lastSentAt`. A result copied from the notes folder has the copy's time, so its event writes `resultAt: "$now"` (review r3, F-03).
    - **Why not `state.json`.** r1's fix used the time of `state.json`. Every STATE moves that time, a word of the person or a quiet wake too, so a result written just before one of those was read as handled, and its `done` was never checked.
    - **Why not the run's status.** Reading «handled» from `waiting` or `paused` was tried and dropped. A `paused` result arrives while its part is in `paused.parts`. A session can also write a new result after the person approves something in its own window while the run waits on it.
  - **Not counted in baton's quota.** The plan says the row does not count in baton's quota. Here that means the part's counts: no `part`, `rows` or `supervisorDecisions`, since the wake is not an event of the part. `wakesSinceUser` still adds 1. The app counts that wake like any other and drops the eleventh in a row (D-33), and proposal 41 says so of these wakes («La app cuenta igual esos despertares»). So a baton count that left it out would let the run stop in silence.
- **The reviewer has no turn of its own (41, options 2 and 3).** Option 1 waits for `claude -p` and goes to 0.5 (the plan's §1).
  - **Option 3.** Rule 9 of `prompts/implementer.md` forbids ending a turn with a reviewer or Critic that has not given its verdict, and forbids a `Monitor` on it.
  - **Option 2.** When the turn ends anyway, its block says `status: reviewing`. The coordinator handles it like the 66 case, with no reads, and it is not an event of the part. S6 (does a subagent with `run_in_background: false` run in the foreground inside a started session?) was not measured (D-71), so both options stay.
- **Reconciling with `list_sessions` (21).** Every event that reads also calls `list_sessions {linked: true}`. The `fase4a-p7b` coordinator spent 72 minutes and then 7 h 18 min in one turn, blind to parts that had ended, and the app drops the eleventh wake in a row (D-33).
  - **What is looked at.** Each session of the run other than the event's own that is not running. The coordinator handles it in the same turn, after the event's own result.
  - **How it is handled.** For the current part, a new result (one later than its `resultAt`) is decided as if its event had arrived; none is the watchdog's case. The delivery's or close's session gets the same test on that phase's file. A part already `done` whose session was active since the state's `updatedAt` gets the quiet `obs` row, the only thing such a session can cost. A session the state does not hold yet is the card's case, but only when the part its name or title names has no `session.id`: a card, or a start whose id was never written. A session named for a part that already holds another id is one this chat replaced, for example the old session after the watchdog's «Start a new session», which is stopped and never deleted and keeps the same name. It is ignored: never stored, never sent anything, so the part's messages and its watchdog stay on the new session (review r6, F-01).
- **The watchdog (35).** A part `working` whose session is not running and has no result written after the last message sent to it is «stopped without a result».
  - **The check.** `get_session` gives `isRunning: false`. The session took the message and stopped, or a message sent more than 10 minutes ago never opened a turn. The part has no new result, and no result later than `lastSentAt`. A part with no `resultAt` has every result new, even one older than `lastSentAt` (review r4, F-02). `get_session`, the result file and its time are all in the first message of reads (review r2, F-02).
  - **A result since the last send** is not a stop. A new one is decided as an event. One already handled (a `question` escalated, a message held for the quota) means the part waits on the person or the coordinator (review r1, F-04).
  - **When it runs.** At every event that is not that session's own turn end, at every word of the person (with "Resuming"), and in `/baton:status`. The report's only write is this.
  - **First time.** The part gets one «continue» message and a `stalled: { at, nudged: 1 }` mark.
  - **Still stopped.** No second message: an escalation with the session's link and «Start a new session for <X>» / «I'll look at it».
  - **Other cases.** A session waiting on an approval in its own window (`state: needs_input`) is escalated at once, since no message answers it. A session that is gone is started again in the person's turn, and escalated in an automated one. A result clears `stalled`.
  - **A `reviewing` result.** It counts as no result once its session has been idle 60 minutes after it.
  - A part with no `session.id` (a card) is left to "a card still waiting".
- **No backup wake (7 and 72).** The plan allowed one long backup wake, cancelled when the part's note arrives, never a series, but only if S5 showed that a scheduled wake can be cancelled. S5 was not measured (`docs/probes/0.4-app-results.md`, row S5, «no medida»; D-71). The «Ya decidido» of the plan and the coordinator's settled answer read that the conservative way, so baton schedules no backup wake: no `ScheduleWakeup`, `CronCreate` or `/loop` from the coordinator (rules of `/baton:event`). The proposal offers none, so there is no yes to ask for. A part that stops between events is found by the watchdog at the next event, word of the person or `/baton:status`. A wake becomes possible again once S5 is measured.
- **Not seen live.** No coordinator has run these skills yet: this plan is run by baton 0.3.0. The fields `isRunning`, `state` and `lastActivityAt` were read from this run's own `list_sessions` (2026-12-03); the app's own notifications after a `done` were not reproduced.

**D-76 · The reserved Critic round, the app's tools off the critical path, the close's pull and gitlink, a shell rule that can be kept, and the version 0.3.1 (part 6).**
- **The reserved round (43).** In `fase4b`, P9a and P11 ended `blocked` with their review `OK`: the Critic failed after the last review round, and there was no round left to fix it in. P11 then ran 7 reviews and 3 Critic rounds over a limit of 3 (`docs/analysis/fase4a.es.md`, proposal 43).
  - **The rule.** A Critic `FAIL` that comes after the part's last review round gives one more review round and one more Critic round, beyond the brief's number, with no replan. The implementer takes it by itself (step 5 of "The review loop" in `prompts/implementer.md`) and marks it `(reserved)` in its `reviews:` line. A late `FAIL` takes it even when it was the Critic's last round. One per set of rounds: the brief's, then each replan's.
  - **The coordinator.** Its `done` check takes one round beyond the brief's as the reserved one, not a fault. A `blocked` result whose last review is `OK` and last Critic round `FAIL`, where the session did not take the reserved round, gets it by message ("blocked after a late Critic FAIL" in `/baton:event`): no retry is spent, it is no supervisor decision, and `prompts/supervisor.md` says it is not "more review rounds than the profile". The part's `reservedRound` records it; a replan sets it back to null.
  - **Two counts.** A part's review rounds stay in `rounds` and its Critic rounds go to `criticRounds`. The plan's analysis names the first `reviewRounds`, but that is already the profile's and the state's limit, so the per-part count keeps its 0.3 name. `scripts/state.mjs` starts every part at 0, refuses a `done` without `criticRounds` for a part with a Critic row in a state of 0.3.1, and `validate` refuses such a part `done` with none. A state of 0.3.0 is not asked for it.
- **The app's tools are not the critical path (64).** Three MSG runs saw `bind_pr` denied by auto mode («Unsanctioned Communication»), and `post4c-idem` saw `archive_session` repeated with the `session` field its error asked for.
  - **`bind_pr`** refused, or any error of it, is never retried and never stops the delivery (`deliver.md` step 4): the line gives the pull request's link, and an `obs: bind_pr` row quotes the refusal.
  - **`archive_session`** that fails on its own arguments is repeated once, at once, with exactly what the error asks. It is not a refusal and does not move `archiveTries`. Failing again, it is said (an `obs: archive_session` row and the session's link) and counts as a refusal from then on (`/baton:event` "Archiving sessions", and the close in `/baton:status`).
  - **One command per call with an effect, and no `cd` in front of it:** `gh` for a repo other than the checkout's root takes `-R <owner/name>` from `git -C <path> remote get-url origin`, never `cd <path> && gh …`.
- **The close brings the bases up to date (33 and 73).**
  - **The pull.** After the person merged, the local base is behind the remote (`fase4a-fix`). In «The close» of `skills/run/hooks.md`, each repo that is back on its base runs `git -C <path> pull --ff-only`, alone in its call; in a worktree run, the checkout's repo when it is on its base and clean. `--ff-only` makes no merge commit and rewrites nothing; a pull that fails changes nothing and is said. A `stopped` run merged nothing and pulls nothing.
  - **The gitlink.** With a pull request merged by a merge commit, the root's gitlink stays one commit behind its submodule's base with the same tree. `post4c-idem`'s close asked about it with `needs: human`. Now the close reads the gitlink and the base's head; when the gitlink is an ancestor (`merge-base --is-ancestor`) and `git diff --stat` between the two is empty, it is good as it is, without a question, and the line says so. Anything else is a `decisions.md` row and a line: baton never commits on a base, so moving it is the person's. A `close:` or `after merge:` message to a session carries the same rule, so the session does not ask either.
- **A shell rule that can be kept (65).** 0.3's rule (one command per call, never chained) was broken in 8 of 8 parts of `fase4c` with 0 denials, and in all three parts of `post4c-idem`; in PowerShell `;` is ordinary syntax. What the classifier left without a verdict was a `cd` in front of `gh` and `git switch … | tail`, and what breaks files is a shell write.
  - **Now**, in rule 5 of `prompts/implementer.md` and in the rules of `/baton:run`, `/baton:event`, `deliver.md` and `/baton:status`: no file is written through the shell (`>`, `>>`, `| tee`, `sed -i`, `Set-Content`, `Add-Content`, `Out-File`); commands that only read may be chained with `&&`, `||` or `;`; a command with an effect runs alone in its call, with no `cd` in front of it and no pipe after it.
  - **The exceptions stay:** the review copied with `cp` or `Copy-Item` (D-74), and STATE, whose heredoc feeds the script and writes no file itself.
- **The shell of a hook.** `hooks.<name>.shell`, `"pwsh"` or `"bash"` (`bash` when absent, as in 0.3.0). In `post4c-idem`, `task-pr.ps1` launched from Bash lost `—` and 🟡 in the pull request's text. A coordinator hook runs with its shell's tool; a session hook goes into the brief with "(from `pwsh`)" or "(from `bash`)", and the brief tells the session what that means. `templates/baton.json` shows the shape in `hooks.$comment`, a key `hooks.md` says is a note, never a hook.
- **A register given twice is read once** (review-4-r1, F-01; `settled.md`). With `runsDir` `.claude/runs`, `deliver.md` passes the same `findings.jsonl` twice to `findings.mjs repeated`, which doubled every count of findings. `repeated()` now reads each file once by its real path (links and junctions resolved, case ignored on Windows), with a test.
- **The version.** `0.3.1` in `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`, without a tag, as for 0.3.0, and a README section «0.3.1» with what changes and what is not yet seen live.
- **Not seen live.** No coordinator has run 0.3.1's skills: this plan is run by baton 0.3.0. Not seen: a late Critic FAIL under the new rule, a `bind_pr` refusal handled this way, an `archive_session` repeated with its error's field, the close's pull and gitlink check, and a hook run from `pwsh`. The tests cover `criticRounds` and the register read once.

## v0.4 (2026-12-03)

**D-77 · The review applies the repo's rules and shows it: an inventory the coordinator counts, the whole glob of a rule, a personal-data pass, declared commands, audits in batches that add up, and the Critic's policy (part 7).** In `fase4a` the correction run cost 77 % of the plan, and its cause was reviews that did not apply the repo's own checklist, read only the delta of the last round, and passed files no one had read (`docs/analysis/fase4a.es.md`, proposals 1, 27, 29, 30, 44, 46, 50, 63 and 70).
- **The reviewer's skills (1).** A part's reviewer row and its Critic row always hold the `reviewSkills` of each repo of the part, after `roles.reviewer.skills`; the proposal's table shows them in "Reviewer (skills)", and a change may add skills but not drop a repo's (that is the profile's). `agents/reviewer.md` loads them every round, and, when the prompt names none, the ones the folder's `.claude/baton.json` lists for the part's repos.
- **The inventory (1).** Every review, and every Critic round, opens with `### Inventory`: `N_scope = N_reviewed`, a `Skills:` line, and one row per file of `git diff --name-only <start>...HEAD` of each repo, `| # | Repo | File | Line | Fact |`, where the fact quotes in backticks the text of that line at HEAD (`—` and `deleted`, `binary`, `empty` or `submodule <sha>` when there is no line; the script refuses `empty` on a file that is not, and a file empty at HEAD whose row says otherwise, Critic r1 of part 7, F-01). The reviewer reads every file of the part at HEAD in every round, not only what changed since the previous review.
- **The coordinator counts it (1).** With a `done`, `/baton:event` runs `node scripts/batches.mjs inventory <run folder> <part> --repo <name>=<path>@<startSha> --skills <the reviewer row's skills>` on the last review round. The script counts the rows itself and never trusts the header, compares them with the part's diff (missing, extra and duplicate files), looks for each skill in the `Skills:` line, and reads two rows chosen at random at HEAD: the quoted text must be on the cited line, two lines either side allowed. A `|` inside a code span or escaped as `\|` does not split a cell, and the table is read inside a fence too, so a line with `||` or a markdown table is quoted as it is (review r1 of part 7, F-01); a quote is also taken as written, for a line that holds `\|` itself (r2, F-01). `split` stores each repo's path absolute, so the coordinator's `check` reads the same repo from its own folder (F-04). Exit 1 sends the round back to the session with the script's reasons, as a round with no verdict (`implementer.md` step 4); the same message for the same round twice escalates. Exit 2 (a repo or file it cannot read) falls back to counting by hand, with a row. A run whose copy of `reviewer.md` asks for no inventory, launched before 0.4, is not checked.
  - **Why a script.** Counting by a model is what failed before: in `mcp-seguridad` the audit's batches held 30 of the diff's 31 files, caught only by a review (proposal 50), and in `fase4a-fix` the coordinator checked 137 = 137 by hand (proposal 27). D-73's scripts are for arithmetic, and this is arithmetic. The two random rows are read by the script too, so the check costs no second message of reads.
- **The rule's whole glob (44).** For each rule of the repo with a detector (a lint rule, a script, a test, a hook, a CI step), the reviewer checks the rule over its whole glob at HEAD, `tests` included, not only what the detector scans or the part's diff. A breach in the part's files, or one the part caused, is a finding; one that was there before is listed as pre-existing in `### What I checked`, so the part is not blocked by debt it did not make.
- **The personal-data pass (44).** In every file of the part at HEAD: e-mails outside the profile's `testDomains` (new key, default `example.com`, `example.org`, `example.net` and the names under `.example`, `.test`, `.invalid` and `.localhost`, RFC 2606 and 6761), real people's names outside an authorship line kept on purpose, and tokens or secrets. Each hit is a `security` finding, P1 for a working secret. Part 8 adds the same search to the delivery, and reads the same key; it goes into the template now because the reviewer needs it first. The brief passes the domains in the reviewer's and the Critic's prompt (`{{testDomains}}`).
- **Declared commands (63).** The reviewer may run reads, read-only git and the gates; anything that writes, installs, fetches or reaches the network is outside. Its new `### Commands` section declares each such command and each network access, or `none`. A forbidden command is a finding of the part, whatever the verdict. What a reviewer needs and may not compute (a blast radius, a code index, a tool behind `npx` or `pnpm dlx`) the implementer computes first and adds at the end of the prompt under "Computed for you:", with its command; that is the one addition to the brief's prompt.
- **Documentation findings (46 and 30).** Before the next round, a documentation finding is searched and corrected in all the shared documentation and the run's reports, not only at the line cited. A P3 of category `docs` alone makes no NO: the review is `OK`, and the implementer fixes it within the next review round when one follows anyway (after a Critic FAIL), and says so in its `reviews:` line; when none follows it stays open, in the result and the report's Notes. The plan's "or at delivery" half comes with part 8: the final review of the pull request before publishing (proposals 2, 19 and 26) fixes its 🟡 once, within its round, and reads the open Notes of the parts' results as such; until then the person reads them in the report. No commit comes after the part's last review round: the coordinating chat checks that round's inventory against the diff and its lines at HEAD, and a documentation commit made "at once" after it (review r1 of part 7, F-02) would add a file or move a quoted line and send that round back, the round 30 meant to save.
- **The Critic's policy (70, the plan's «Ya decidido»).** A Critic `FAIL` needs at least one P1 or P2. A round with at least one `### F-` finding, all of them P3, is a `PASS` with notes, whatever its first line says (a `FAIL` with no finding is a round not saved as written, Critic r1 of part 7, F-02): the coordinator takes it as `PASS` with an `obs` row, asks for no later Critic round, and gives no reserved round for it. The implementer fixes the notes, runs one more review round that checks them, without the Critic, and they go to the report's new "Notes" section; with no round left, they stay open, listed in the result and the report's Notes. A criterion that does not hold, or a broken contract, is never P3 (`agents/reviewer.md`); a P3 of category `criterion` counts as P2, so such a round is a real FAIL.
- **Audits in batches (50 and 27).** `node scripts/batches.mjs split --repo <name>=<path>@<base> --out <run folder>/batches-<part>.json` deals `git diff --name-only <base>...HEAD` of each repo into batches of 25 files (`--size`), in path order, and refuses to write them unless they add up to the diff. `check <file>` compares the batches with the diff from the base the file names to HEAD now, and fails when a batch lost a file, holds one twice or one outside the diff: the sum of the batches is not the number of files. The implementer's step 8 makes every audit split this way, and `/baton:event` runs `check` on the part's batches file with a `done` (none: nothing to check). A file the part added after the split is in no batch, so `check` fails until it is audited.
- **The Critic by default (29).** `prompts/models.md` puts an Opus high Critic on a backend part with a public contract (an API, a schema, a migration, an event or file format others read), with the plan section in its reason; the person takes it out with «sin Critic en B».
- **The brief names baton's scripts** (`{{scripts}}`, the plugin's `scripts/` as an absolute path), so a session can run the inventory check and the batches without knowing where the plugin lives.
- **Probes** (`probes-7.md` in the run folder), with `claude -p --model sonnet`, this plugin and the app's session tools stubbed, over two lab repos. A part that ends `done` with a review without `### Inventory` stayed `working`: the script printed «no `### Inventory` section» and the session was sent the round back (0.30 USD). A part whose Critic reads `FAIL` with a single P3 was taken as `PASS` with an `obs` row, its note kept for the report, and the next part started (0.37 USD).
- **Not seen live.** No coordinator has run these skills: this plan is run by baton 0.3.0, and its reviewer is the installed 0.3.0 agent. The tests cover the batches, the inventory's counts, the skills line, a fact not on its line and a run of before 0.4.
