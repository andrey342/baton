# baton

**Run a written plan part by part from one chat in the Claude desktop app. You approve a model for each part. Each part gets its own nested session, or a background subagent of the chat when the app opens none; a fresh read-only reviewer checks it until OK, and the chat checks the work itself. It answers what the plan settles and asks you the rest, then delivers across one or several repos the way they ask.**

baton is a Claude Code plugin: five skills, three agents (the reviewer; from 0.4 the explorer, a read-only helper on Haiku for the implementers' lookups; and from 0.5 the pause worker, which does the coordinator's work at a pause, D-89), its prompts, some templates and, from 0.3.1, small Node scripts with no dependencies: `scripts/state.mjs`, that writes and checks the run's state and, from 0.4, adds a line per event to the run's trace, `events.jsonl`, `scripts/findings.mjs`, that logs the reviews' findings, and, from 0.4, `scripts/batches.mjs`, that checks a review's inventory and deals an audit into batches that add up to the diff, `scripts/delivery.mjs`, that measures a delivery's size and finds e-mail addresses in it before it is published, `scripts/usage.mjs`, that prices the run's sessions for the report's cost per role, and, from 0.5, `scripts/decisions.mjs`, that writes each row of `decisions.md` with the clock's time (D-86), and `scripts/cli-review.mjs`, that checks a review on an exact model, run by the Agent tool or by `claude -p` (D-91, D-110), and, from 0.7, `scripts/limit.mjs` (D-107) and `scripts/report.mjs` and `scripts/clean.mjs` (D-111) and, from 0.8, `scripts/memory.mjs` (D-114) and `scripts/spend.mjs` (D-115), which "Files" describes. It drives the app's own nested sessions, so there is no watcher and nothing to keep running but the app.

```text
you ──/baton:run docs/plans/x.md──▶ this chat (coordinator)
                                      │ 1. proposal: a model and effort per part and role, with reasons
you ──«Sí, lanza cada parte…»───────▶ │ 2. launch: branches in each repo, one brief, state in files
                                      ├─▶ session "baton-x-a" (part A, its own model)
                                      │     commits → reviewer subagent → OK → result
                                      │◀── wakes on each turn end: checks the trees, commits, reviews
                                      │    answers from the plan, decides what you delegated, or asks you
                                      ├─▶ session "baton-x-b" (part B, a new session)
                                      │     …
                                      └─▶ delivery per repo, in order: branch, pull request or merge + report.md
```

## Requirements

- The **Claude desktop app, Code tab**: baton starts each part's session with the app's nested sessions. `/baton:setup`, `/baton:plan`, `/baton:status` and `/baton:run --dry-run` also work in a terminal.
- A git repository with at least one commit; with several repos, each one a repository of its own (submodules or folders).
- The chat in **auto** permission mode (the sessions inherit it).
- **Node 18 or later** on the `PATH`: the chat writes the run's state through `scripts/state.mjs` (D-73). Without it, `/baton:run` shows its proposal but does not launch.
- For pull requests: an `origin` remote and `gh` signed in, in each repo.
- **Claude Code 2.1.354 or later** on the `PATH` (`claude --version`). With 2.1.341, `claude -p` still ran `opus` and `sonnet` on 5.5 (measured 2026-12-21), so a review whose alias is of another family than its session would run on 5.5 while the table says 5.6 (D-105).

Tested on Windows 10: in the Claude desktop app for 0.2, and with the Claude Code CLI for 0.3 (2.1.296), 0.4 (2.1.334), 0.5 (2.1.341), 0.6 (2.1.341), 0.6.1 and 0.7 (2.1.354). 0.8's round had no CLI: subagents of one chat played its sessions, against the same stubbed app. See "Results of the 0.8 round", "Results of the 0.7 round", "Results of the 0.6.1 round", "Results of the 0.6 round", "Results of the 0.5 round", "Results of the 0.4 round" and "Results of the 0.3 round". 0.5.0 also coordinated the run that built 0.6, in the app ("Limits of the app"), and 0.6.0 has coordinated MSG's runs there (`docs/probes/0.6-app-results.md`, «Seen live since 0.6.0»).

## Install

From a chat, paste:

> Install the baton plugin from the marketplace andrey342/baton.

Claude runs these two commands, at **user** scope (every repo). Add "at project scope" for one repo only: both commands take `--scope project`, and the plugin is declared in the repo's `.claude/settings.json`. Commit that file if the plan's worktree must load the plugin too.

```bash
claude plugin marketplace add andrey342/baton
```

```bash
claude plugin install baton@baton --scope user
```

Then **open a new session**: a plugin loads when a session starts.

**To update** (L11, D-101), the commands used on 2026-12-11 to go from 0.3.0 to 0.5.0, instead of installing again:

```bash
claude plugin marketplace update baton
```

```bash
claude plugin update baton@baton
```

The update asks to restart: it takes effect once the app (or the `claude` CLI) is restarted. Whether a new session is enough without a restart is not measured. "Upgrading" below says what to change in a profile or plan written for an earlier version, and what a run that is alive during the update does.

To uninstall, say "Uninstall the baton plugin" (add "at project scope" where it was installed that way), or run, with the scope you installed it at:

```bash
claude plugin uninstall baton@baton --scope user
```

```bash
claude plugin marketplace remove baton --scope user
```

## Upgrading

**From 0.7.0 to 0.8.0.** A profile, a plan and a run of 0.7.0 go on unchanged: no key has to be added. What is different:
- **One yes, and it includes more** (D-113). The questions about delegations that came before it are gone. Your yes raises the chat to what the table's implementers need, with one click of the app, and includes five rows, named under the table ("Who decides what"). To take one out, say it with your yes or later: «sin subagente», «no lo retomes solo», «pregúntame en las pausas», «pregúntame antes de cada parte». What your profile has in `neverDelegate` or `alwaysAsk` stays out by itself.
- **Your week is estimated before the yes, and a part that does not fit waits for the reset** (D-115, "Cost, and which model where"). There is nothing to set. The first table reads the transcripts of the repo's last 5 finished runs, once, and keeps their figures in `<runsDir>/spend.jsonl`. With fewer than 3 runs it never says that the plan fits.
- **`openAhead`** without the key is 4, as far as memory allows, and a number of yours has no maximum (it was 3). `0` still opens none.
- **`auditRoundLimit`** (D-116) is the only new key of the profile, 3 without it, and `auditRounds=` the same in a plan's `baton:` line. A part whose audit by batches still finds a P1 or P2 in its last round ends blocked, for a replan or one round more: write a higher number if your audits need it.
- **No count of messages stops a run** (D-114), one already alive included. One that 0.7 left stopped at 9 messages goes on with any word of yours.
- **A run alive during the update.** Update, restart the app and say «carga /baton:event otra vez y sigue» ("load /baton:event again and continue"): the text of 0.7 that the chat holds does not look for a later version. The line says that baton went from 0.7.0 to 0.8.0, and the state's `upgrades` has that entry; "From 0.6.1 to 0.7.0" below says what to do when it does not. From 0.8 on, a run sees a later version by itself. What that run does then:
  - **It keeps what you approved.** The yes to a table of 0.7 delegates nothing it did not say, so `subagent-implementer` and `usage-limit-wake` stay off until you name them: «delego subagent-implementer y usage-limit-wake».
  - **It has no estimate**, so no part of it waits for your week.
  - **It keeps its own `openAhead`**, written when it was proposed.
  - **Its sessions keep the launch's prompts.** They read no inbox, so a message to one at work waits for the end of its turn, and no limit holds for their audit rounds.
  - **Finish or stop it before you go back to 0.7**, which writes nothing in a run of a later version.

**From 0.6.1 to 0.7.0.** A profile, a plan and a run of 0.6.1 go on unchanged: no key has to be added. What is different:
- **A run alive during the update.** Update, restart the app and say «carga /baton:event otra vez y sigue» ("load /baton:event again and continue"). The load has to be in your words. The text of 0.6 that the chat holds counts as loaded, and its scripts stay on the disk: after a plain «sigue» the run most likely goes on under 0.6, and nothing says so.
  - **Check that it took.** The coordinator's line says that baton went from 0.6.x to 0.7.0, and the state's `upgrades` has that entry. If the entry is missing after that turn, or the chat's calls still name the `0.6.x` folder, say the same words again. If the load itself names the `0.6.x` folder after a restart, the update did not install: look at `claude plugin list`. «He actualizado baton» alone does not do it: 0.6 answers that you restart the app, also when you just did.
  - **If the old text comes back later.** After another restart and a compaction, the app may bring back the copy of 0.6 (D-112), and its scripts cannot tell. The sign: the coordinator's line says that the run went from 0.7.0 to 0.6.x, or an entry of `upgrades` goes backwards. The same words mend it.
  - **Finish or stop the run before you go back to an older baton.** From 0.7.0 on, an older version writes nothing in a run of a later one, so the run could not go on.
  - **The parts left keep the launch's prompts.** The run's copies of `implementer.md`, `reviewer.md` and the brief are not refreshed. What 0.7 changes for a session reaches them through `settled.md`: ask the coordinator to add the lines of points 11, 17 and 21 of the list below. A new run has them all.
  - **From that write on, the script asks for more:** a refused start goes in with its next step (a live session, a card or a question to you), never alone.
- **`next-part`** (D-109) is new. A run where you had already said «sin parar» or «no me preguntes cada fase» gets the row at the update, from your words, and the coordinator says so. Otherwise say it whenever you want it.
- **`openAhead`.** A profile without the key now opens ahead the parts whose effort is above the chat's, up to 3, and asks you to approve their raises at the launch (from 0.8, no session is raised unless you say «raise <part>»: your yes raises the chat, once, D-113; and without the key it is 4, D-114). An `openAhead: 0` that you wrote, or copied from an older template, keeps the old behaviour: none. Remove it to have the new one.
- **A Fable row of a run already at work** has no reserve. At Fable's limit the coordinator writes one, from what you had said or its own recommendation, and tells you; say «sin reserva» now if you would rather be asked.
- **`reviewSkillsByPath`** (D-111) is the only new key of the profile, and optional. `/baton:setup` proposes it.
- **A run no longer stops at 9 wake-ups** (D-112), one already alive included, from its first event. The app has no cap on them since Claude Code 2.1.341. You get one push at 8, and the run goes on. It still stops at 9 messages (from 0.8, neither, D-114). The row `wake-cap` is not offered any more; where a run or your `standingDelegations` hold it, it changes nothing, and you may take it out. A run that 0.6 left waiting for a word at 9 wakes goes on with its «Continuar».

**From 0.6.0 to 0.7.0.** Everything in "From 0.6.0 to 0.6.1" below holds too, and the update can be made in one step.

**From 0.6.0 to 0.6.1.** A profile and a plan of 0.6.0 run unchanged: there is no key to add or change. **Claude Code 2.1.354 or later** is the minimum ("Requirements", D-105). What is different for a run or a report you already have:
- **A run alive during the update** goes on: update, restart the app, and say «carga /baton:event otra vez y sigue» ("load /baton:event again and continue"). The coordinator then writes the update to the state's `upgrades` ("With a run alive" below). From that write on, the script asks for two more things, and refuses the event without them: this chat's `coordinator`, with its `effort`, at each session it starts, and the `inventory` check's answer at each part's `done` (D-103). The parts already done are not asked for it.
- **One more notification for a question that was waiting.** A wait written by 0.6.0 does not say whether you were notified (`waiting.push`), so the first event after the update notifies you once more of the same question (D-103).
- **The sessions it did not archive** are named to the coordinator (`archiveDue`), which archives them at its next event, or at the close (D-103).
- **A live session stays on the model version it started with** (D-105). An `opus` or `sonnet` row holds on 5.5 and on 5.6: the run neither moves the session nor asks you, and the line says which version runs. The sessions started after the update run on 5.6, and so do their subagents of the same family.
- **The parts left keep the launch's rules for their sessions.** `implementer.md`, `reviewer.md` and the brief were copied into the run's folder at the launch, and the update does not change them. What 0.6.1 changes in a review run by `claude -p`, and in how a session waits, reaches them through `settled.md`: ask the coordinator for point 11 of the list below.
- **The cost of a run measured after a later one had started was too high** (D-104). `usage.mjs` counted the sessions of other runs that named it. Without the coordinator's chat, post-elicitation goes from 952.05 to 126.38 USD, r0-kit-ia from 1096.36 to 669.92 and r1-kit-ia from 755.89 to 693.57. A report is not written again. One written at its delivery, before any later run started, is right (r1-kit-ia's is). For one written or measured later, run 0.6.1's `node scripts/usage.mjs <state.json> --projects <the app's projects folder> --coordinator-title "<the chat's title>"` again.

**A 0.6.0 run that cannot restart** can still work this way. Its coordinator applies the points below by hand, with the 0.6.0 skill in front; each names the section of that skill it changes. Points 1 to 14 are 0.6.1's, and 15 to 21 what 0.7.0 adds that a coordinator can do alone. Send it this list as it is («aplica esto desde ahora, en este run»). Your word is what lets it change its rules. Once it can restart, update and say the words of "From 0.6.1 to 0.7.0" above. Every field below was tried against the scripts of 0.6.0.
1. **Load the skill** (opening of `/baton:event`). Before the first event of a chat, and again after each compaction, load `/baton:event` with the Skill tool. It counts as loaded only when its text came from that tool and does not end in the notice that it was truncated; pieces read with Read do not count. When it is cut, find the section the event asks for with Grep in `skills/event/SKILL.md` and Read it before deciding: "The next part's session" for a `done`, "When the app will not start it" for a refused start, "2. Decide" for a question, "Escalating", "Archiving sessions", "The person's answer", "Resuming".
2. **A refused start goes down the whole chain in the same turn** ("When the app will not start it"): `start_session`, the card, a live session of the run, and only then the question. A card answered «Nothing was proposed…» is a refused card, though the app does not mark it as an error. **One exception:** when your words in this run ask it not to stop (a `next-part` delegation, «sin parar»), and a live session of the run qualifies, that session takes the part and the card is skipped, with a `decisions.md` row that says so. Keep those words in `authority.delegated`, as a row `next-part` with its `scope`, `words` and `at`: the script of 0.6.0 takes it, and a compaction does not lose it. A card that the app does take waits for your click. Archives and pushes of that turn go after the chain.
3. **A wait for a start always says so**: the `set` that writes `waiting` with `kind: "start"` writes `status: "waiting"` too. The script of 0.6.0 also accepts it with the run `running`, and then nobody is told that it is stopped.
4. **Every wait notifies** ("Escalating"): the push notification goes in the same message as the STATE that writes `waiting`, for a question, a pause, a block, a publication, the quota, a start and a machine check alike. Add to that `waiting` `"push": "$now"`, or `"push": "no tool"` in a chat without the push tool, or `"push": "delegated"`, with no push sent, when a delegation decides it in that turn. The script of 0.6.0 keeps the field, and a later update then does not notify twice.
5. **The label from the first call** ("Archiving sessions", "Started", step 3 of the chain, "A replacement"; the pause and the stop of `/baton:status`). `archive_session`, `clear_session`, `set_session_effort`, `set_session_model` and `stop_session` carry `session`: the `label` that `get_session` gives for that session in this same turn, copied whole, never the id or the title. "Archiving sessions" of 0.6.0 says to leave `session` out: do not. A denial that quotes another input is repeated once with exactly that input, alone in its message.
6. **This chat's effort at each start** ("The next part's session"). `get_session` with `self` in the reads of every event that starts a session, never an earlier reading. The start asks for the lower of the row's effort and that one, and the `session` event carries `coordinator` with `sessionId`, `model` and `effort`.
7. **A row above this chat's effort** ("Started"). The app asks the person to approve each raise of a session above this chat's effort, and the run stops until they answer (1 h 12, 6 h 52 and 8 h 09 the longest). So in a turn the person did not open, never ask for one, nor for a `set_session_model` to anything but this chat's own model id or a cheaper family: the part runs at this chat's effort, a `decisions.md` row and the line say so. In the person's next turn, offer the raise once («<part> works at <effort>, its row is <row>; say «raise <part>» and I ask the app, which waits for your click»), and call it only when they ask for it, last in that turn: a message that says «go on, I am off to bed» must not leave the run waiting for a click. Say now which parts left have such a row, before the person goes: they may raise this chat's own effort, which the next reading of point 6 takes.
8. **Archive what is due** ("Archiving sessions"), when the state's `archiveSessions` is true. At each event that is not a quiet wake, go over the parts: a session whose parts are all done, with a later part already started, is archived in that event, and `"parts": { "<part>": { "session.archived": true } }` goes in the next STATE. Not the last part's, nor one refused as in use or three times. At the close, before the line, every one left.
9. **The inventory at every `done`** (checks 3b and 3c): run `batches.mjs inventory` and `batches.mjs check` before writing it. Exit 1 sends the part back. Exit 2 of `inventory`: count the rows by hand. Exit 2 of `check`: a `decisions.md` row with the script's words, and the part goes on. Put the answer in a `decisions.md` row: the script of 0.6.0 takes an `inventory` in the `done` and drops it.
10. **The small records.** With no push tool, write `warnedAt8: "$now"` and `wakePushedAt: <the count>` all the same ("The message quota"), so the same count does not come back, and say in the line that there is no push. Give `findings.mjs log` the `findings.jsonl` beside the run's folder (`<runsDir>/findings.jsonl`), never another path that the plan or its brief names ("Logging findings"): the script of 0.6.0 writes wherever it is told, and has no `--state`. For a part already logged elsewhere, run it again with that path: a line already there is not written twice, and the other file stays as it is. In the `done`, `rounds` counts the `review-<X>-r<n>.md` files alone, those a Critic round opened included, and `criticRounds` the `critic-<X>-r<n>.md` ones.
11. **What the sessions left must know.** Add these lines to the run's `settled.md` with Edit, where each session and its reviewer read them, and to the next message of a session at work:
    - No turn ends with a `Monitor` armed on a gate, a batch of tests or a mutation run: wait for it in the foreground, within the turn.
    - A round by `claude -p` is launched from this session's own folder; when the shell is elsewhere, `cd "<folder>"` and `pwd` go first, each alone in its call.
    - In that round, git in another folder goes with `git -C <path> …`, `-C` first and no variable in front, never after a `cd`.
    - How the reviewer and the Critic run a gate of another folder; the part's session keeps rule 5 of its own `implementer.md`. A gate with no expansion, a variable set in front (`env -u …`, `X=1 …`) included, runs as `cd "<path>" && <the command>`. One that holds an expansion (`$VAR`, `$(…)`) has no `cd` in its line: `cd "<path>"` and `pwd` go first, each alone in its call, then the gate; only when that `pwd` shows that the folder was not kept does it run as `cd "<path>" && <the command>` too. It is not kept in a reviewer started with the Agent tool.
    - Each gate is allowed in the launch by its exact text, in single quotes: `'Bash(<gate>)'`. A gate denied all the same is `could not run`, declared in `deviations:` with what ran instead, and asks for no other round.
12. **The models** ("The next part's session", its `model` and `effort`). From a chat that `get_session` shows on a 5.6 model, start `opus` and `sonnet` rows as `claude-opus-5-6` and `claude-sonnet-5-6`; the text of 0.6.0 still gives the 5.5 ids. A row with an alias holds on both versions: another version is no difference, asks for no `set_session_model`, and is said in the line. Only a row written with a full id is compared exactly.
13. **A session for the delivery's or the close's work** (`deliver.md`, `close.md`, `hooks.md`), when the last part's is gone. First one STATE with `status: "closing"`, `closing.phase` and, for the last part, `session: { "name": "<its name>", "id": null }`, without `sent`. Then the start, with a title of its own, `baton · <plan title> · <final, ci, steps or close>`. Then the `session` event for the last part with `sent: 1`, whose `set` says `status: "closing"`, never `running`, and without `actual`, which 0.6.0 would write over the model the part ran on: that goes in a `decisions.md` row. On a resume during the close, that session gets the phase's message again, never «continue part <X>» ("Resuming", step 3).
14. **The report.** When another run that names this one has started since, `usage.mjs` counts its sessions too: look at `transcripts` in its output, and give only this run's, with `--transcript` and an empty `--projects` folder. An e-mail hit with nothing before its `@` (`+@AGENTS.md`) is no address.
15. **Past 9 wakes** ("The message quota"). The app no longer stops at 10 turn ends in a row, so the hold at 9 wakes stops the run for nothing. When the person says to go on past it, push `{ "row": "wake-cap", "scope": "this run", "words": "<theirs>", "at": "$now" }` to `authority.delegated`: the script then asks for a push at 8 and every 5 after, and never holds for wakes. (0.7.0 needs no word for it, and pushes once.) The 9 messages stay as they are.
16. **A usage limit** ("The account's usage limit"). A turn end with no result block, or a part that stopped, may be the limit: look at the session's last message (`list_events`) before asking for the block or calling it stopped.
    - With a phase of the delivery or the close at work (`closing.phase` set), the pause is the phase's: `paused.from` `closing`, `paused.parts` empty, `closing.phase` as it is, and the part stays `done`. On «sigue», `status: "closing"` with `paused: null`, and the phase's own message again.
    - The app's own «I hit my usage limit while you were working…» is not the person: no `person`, no reset of the counts, and it answers no question.
    - A limit of one model alone, Fable's for instance, does not pause the run. Ask the person now, before it comes, which model and effort take the place of each Fable row, and write them in that row (`parts` `{ "<X>": { "critic.model": …, "critic.effort": … } }`) when it does.
17. **A session that waits on its own `Monitor`** ("Turn ends that need no reads"). Add to `settled.md`, beside point 11's lines: «If a turn has to end while work of this session still runs, its message opens with the line `baton-result: waiting-monitor · part <X>`.» A turn end that opens so is a quiet wake (`wake: true`, nothing read), up to the third in a row or 30 minutes from the first. Then send one message: «go on, in the foreground, and end with the block».
18. **The rounds** (check 3 of a `done`).
    - A Critic row that the person approved with a condition, and whose condition does not hold: set the part's `critic` to `null` in an `update` before its `done`, with a `decisions.md` row that keeps the row and says why. With the row in place, the `done` is refused.
    - One Critic round more than the limit, on the person's word: `set` `criticRoundLimit` to one more. It holds for every part from then on, and the script refuses to go back. Tell the session its new number.
    - A gate that no round could run because of how the round was launched is worth one more review round, once per part: the script takes the fourth. Add it to `settled.md` for the sessions.
19. **The checks of every pull request** (`deliver.md`, after publishing), also without `localCi`: `node "PLUGIN/scripts/delivery.mjs" checks --pr <repo>=<path>@<number>`. With one red, the state is still written `delivered`, since only from there does `reopen` go, but the line does not call it delivered: it says that the pull request is open and red, and offers «Open FIX-<n>» or «Leave it red». One still pending is looked at again at the next event. One `unavailable` because a job failed in 5 seconds or less may be a real failure: read its log.
20. **An answer in the middle of the close** ("The person's answer"). While `closing.phase` is set, what the person answers leaves the run `closing`, never `running`: as `running`, the session's next result is taken for the part's old one, and the delivery stops in silence.
21. **The report of a redelivery** (`deliver.md`, "The report"): write its header, "Cost" and "What needed you" again, with the `FIX`, before the pull request's body is updated. In every report, take out the full paths before it is published: 0.6 writes them, with your user folder, in «Back to the base» and in the links to `decisions.md` and `events.jsonl`. A session that delivers by the profile's own `deliver` step writes its body too, and its brief of 0.6 does not say so. Add to `settled.md`, beside point 11's lines: «What gets published names no folder of this machine: a commit's message, a pull request's title and body, and a comment write a path relative to its repo, and one under a home folder with `~`.» Once updated to 0.7.0, add to that line: «Right before a body or a comment goes to `gh`, alone in its call: `node "<PLUGIN>/scripts/clean.mjs" "<the worktree, or the checkout>" <file>`», with both folders written out.

**From 0.5 to 0.6.** A 0.5 profile runs unchanged under 0.6: nothing below is required. A run of 0.5 that is alive during the update goes on under 0.6 (below). These are the profile changes 0.6 makes possible, the ones the coordinator lists as applied or pending when it writes the update to a live run's state:
- **`hooks.beforePart` as a list** (L5, D-101): the machine check and your own session hook together, `[ { "by": "coordinator", "machine": { … } }, { "by": "session", "run": "…" } ]`. The coordinator entries run before the part starts, the session entries as its first steps. A single object still works.
- **`standingDelegations` written by you** (L6, D-101), with `/baton:setup` or by hand. A coordinator never writes it. A `neverDelegate` row goes in only as an exception of one case (L12): `exception` and `scope` the same text, e.g. `{ "row": "install-software", "exception": "updating the baton plugin", "scope": "updating the baton plugin", "words": "…", "at": "…" }`. `credentials`, `credential-stores` and `permissions` never.
- **The rows that are off unless you name them** (D-99, D-100): `usage-limit-wake` and `live-session-clear`. You can keep either in `standingDelegations`. From 0.8 (D-113) your yes to the table includes the first, and only naming it turns on the second, **a bet until its app probe is measured** ("What 0.6 adds"). 0.6 had a third, `wake-cap`, which every run does since 0.7 (D-112).
- **`models.start`, `modes`, and the models in `roles.finalReview` and `roles.pauseWorker`** (D-97) no longer build the table: each row is recommended for its part's work, and a value you wrote is shown in a «Differs from» line under the table, where «usa lo del plan» or «usa mis preferencias» applies it. Leave them, or remove them to see the recommendation alone. `roles.finalReview: null` still turns the final review off.

**From 0.3 or 0.4 to 0.5.** Every key below is optional, and a profile or plan that leaves them out runs as before; these are the changes that the MSG runs, which used 0.3 and 0.4, did by hand before each run. A run started by an earlier version goes on under 0.5 (its state is read as its own version's), and its runs stay where they were.

**The plugin goes at user level**, as "Install" says, and one update holds for every repo: there is nothing to update per repo, and a repo's profile is not touched by it.

**With a run alive** (L11, D-101): update with the commands of "Install", restart the app, and say «carga /baton:event otra vez y sigue» ("load /baton:event again and continue"). The run goes on under the new version. From whichever version you come:
- **The first load is yours to ask for.** The chat holds the text of the version before, and that text runs its own scripts, which are still on the disk: nothing in it sees the new one. If you only say that you updated baton, one of 0.6 answers that you restart the app, and no more; one of 0.7.0 or later adds that, restarted already, the skill has to be loaded again, and loads it.
- **Once loaded, the new version sees the update by itself.** The state keeps the version of the plugin that proposed the run (`pluginVersion`), and the script says that the one loaded is another. The coordinator writes the update to the state's `upgrades` (the version before and after, when, and which profile changes of this section your profile already has and which are pending) and says it in one line. The pending ones are yours to make: the coordinator never edits the profile.
- **An old copy that a compaction brings back after that** is another case. One of 0.7.0 or later sees that the run is of a later version, writes nothing and has the skill loaded again (D-112). One of 0.6 goes on: say the same words again.
- A run of 0.5, whose state holds no version, records the update the first time it is resumed under 0.6 or later.

**Standing delegations are yours to write** (L6, D-101): `standingDelegations` in the profile is written by you, with `/baton:setup` (which lists the rows you can delegate, asks for your words and writes them with the time) or by hand, never by a coordinator; a delegation you give during a run holds for that run only.

**In the profile, `.claude/baton.json`:**
- **`runsDir`** (from 0.3.1, D-72): runs live in `.baton/runs` by default, outside `.claude/`, where a session the app starts may not write. A 0.3 profile has no key and needs none; set it only to put runs elsewhere, never under `.claude/`. Runs left in `.claude/runs/` are still read.
- **`untrackedPolicy: "exclude-local"`**: with the default `stop`, a checkout run does not start while a repo has untracked files (the plan itself, notes of yours). `exclude-local` excludes each one in that repo's own `info/exclude` until the close, instead of `ignore` or committing them.
- **`standingDelegations`** (D-89): what you delegated in the words of every yes («las pausas sin paso mío, sigue solo») goes here once, `{ "row", "scope", "words", "at" }` (plus `"exception"` for a `neverDelegate` row, from 0.6), written by you (`/baton:setup` offers it, from 0.6), and every run starts with it, shown above the table. `plan-pause` is the row for the plan's pauses that ask no step of yours, which then go on by themselves.
- **The machine check's thresholds and `stack`** (D-82, D-90): in the machine check's entry of `hooks.beforePart` (a list from 0.6, L5, D-101, beside your own session hook: a single object still works), `hostFreeMB` and `vmFreeMB` are yours to set (without them it asks nothing), and `stack` lists the containers that must be up before a part (a name, or a prefix ending in `*`), apart from `runContainers`. A container down holds the part with a question, as low memory does.
- **New keys, each with a default you need not set:** `openAhead` (D-92; 4 without it from 0.8, D-114, and `0` opens none), `criticRoundLimit` (D-88, 3: the review rounds after a Critic round count against it, and 0.3.1's reserved round is gone), a repo's own `gates` (D-93; without them every part runs the root's, as in 0.4), `localCi` (D-93, no `workflows`: off), `closing`, `clients` and `contracts` (D-94, `[]`: no close steps), and `resources` (D-95, `{}`). `templates/baton.json` documents each. `roles.pauseWorker` (D-89) holds the pause worker's model only when you write one: the table recommends its row and compares yours with it (D-97).

**In the plan's `baton:` line**, for what you used to change in the profile before one run and put back after it:
- **`branchCreatedBy=`** (`baton`, `hook`, `part:<id>` or `part:first`): who creates the plan's branch, for this plan; the profile's `branch.createdBy` stays the usual one.
- **`reviewRounds=`, `criticRounds=` and `snapshot=<repos>`** (D-90): a part's review rounds, its Critic rounds, and the repos the `snapshot` hook records.

**What you no longer do by hand:** launch a review or Critic on an exact model through `claude -p` (a row with the model's full id is run and checked in the part's turn: from 0.7 by the Agent tool first, and by `claude -p` when that does not give the model, D-91, D-110), or the close with QA (`closing`, D-94).

## From the app, step by step

1. **Open the repo** in a Code session, in **auto** mode.
2. **Set it up (optional).** `/baton:setup` (or "configura baton") reads `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, `.claude/rules`, the repo's skills and settings and the stack. It says what it found and writes `.claude/baton.json` with only what it detected. `/baton:run` does the same reading on its first run.
3. **Write the plan.** Talk it through, then `/baton:plan` (or "escribe el plan") saves it from the template. It first checks your answers in earlier runs and shows any clash. A plan written in another format stays as it is: `/baton:plan --adapt <plan>` reads it and writes a map baton uses instead (see "The plan").
4. **The proposal.** `/baton:run docs/plans/my-plan.md` (or "ejecuta el plan…") creates nothing yet. It shows a table with one row per part: the model and effort of its implementer, its reviewer and an optional Critic, a weight, and a reason that cites the plan section it rests on. Answer «Quiero cambiar algo» or your own words ("baja C a Haiku", "Critic en B") and it shows the table again. `--dry-run` shows the table and what the launch would do. Above the table (from 0.4, D-83) it reviews the sheet as you will live it: what you must have (logins, GitHub Apps, the variables your gates need, checked as set or not, never printed), the steps you will do and those that would bring down your sessions (a restart, `wsl --shutdown`), criteria a part cannot meet on its own, the plan's assumptions with the evidence it found or did not, and delegated actions that auto mode will deny in the session anyway. Then the plan's open questions, each with its default.
5. **The launch: your yes.** One question, and the run goes on (from 0.8, D-113). The lines under the table say what your yes includes, what will stop you and, when a part asks for more effort or a bigger model than the chat has, that the yes raises the chat: one click of the app, or none if you raise it first in the selector. Take out what you do not want with words («sí, sin subagente», «pregúntame en las pausas», «baja B a high»). The app lets a chat start a session only in a turn you typed, so the yes is always your message. It may carry a delegation too ("…; autorizo el borrado de B.2"), and your answers to the open questions ("…; Q1: Postgres"): a question you leave takes its default, and one with no default needs your answer before the launch. The answers go to the run's `settled.md` with the question and your words; the plan file is never edited, so its hash stays the same.
6. **Follow it in the sidebar.** Each part runs in its own session `baton · <plan title> · <part>`, on the model you approved. Each time one ends a turn, your chat handles it with `/baton:event` (it loads by itself) and says one line. It does not take the session's word: it checks every repo's tree, the commits, the saved reviews and the Critic, then starts the next part. When the app will not let it start a session (a turn that nobody typed), the part goes on in a live session of the run or in a background subagent of the chat (from 0.8, D-114; "Limits of the app").
7. **When something needs you**, the chat asks with buttons and sends a push notification: a question the plan does not settle, a pause the plan wrote, or a blocked part. Answer in the chat; your words reach the session verbatim. A pause marked `(prep)` (from 0.4, D-83) only waits for your hands: it asks its steps one at a time, those that expire (an OAuth link) last, and the part starts by itself after your last «Hecho», with no other yes. «adelanta la pausa de C» asks its steps that do not expire while the parts before it run.
8. **Pause and go on.** "para" (or `/baton:status pause`) pauses: the sessions at work save their state in `pause-<part>.md`. "sigue" or "continúa" picks the run up again, from this chat or from another one, which then becomes the coordinator. "stop" ends the run, keeping its branches.
9. **Delivery** follows the repos, in `deliveryOrder`. You get the branches as they are, a pull request per repo (the report as its body, the sibling pull requests linked), or a local merge. A pause can deliver some repos first (`deliver: backend`). The repo's own scripts can do the publishing (a `deliver` hook). Nothing is ever forced or deleted.
10. **Report and close.** `.baton/runs/<run>/report.md` holds the parts, commits per repo, gates, reviews, every decision with its reason, what you answered and what needed you. From 0.7 its header, cost, observations and what needed you come from a script (`scripts/report.mjs`, D-111), and are right after a redelivery too. Once you merge, "cierra" (`/baton:status close`) runs the repo's close hooks, takes each repo back to its base and removes local exclusions.
11. **Something wrong in the pull request, or more to add** (from 0.4, D-80). Before you merge, «he visto esto en la PR: …» reopens the delivered run: a part `FIX-1` with your words as its brief, on rows baton recommends for that fix (from 0.6, D-97: within what you approved in the run it starts on them, and a raise beyond it is asked once it has started), with its own review rounds, findings and place in the report, on the same branch; the run is `reopened` while it works, then delivered again to the same pull requests, reviewing only what changed. New work rather than a correction is an addendum: `/baton:run --addendum <sheet>` shows a table of the sheet's parts alone, and your yes adds them to the same run, branch and pull requests. Only your own words reopen a run, never a review comment.

**What you read under the table**, as the lab's round of 0.8 printed it: a plan of four parts in two repos, launched from a chat at `medium`, with one earlier run to estimate by.

> **Gasto:** cerca del 1 % (estimado) de tu semana en Ultra (3 de cada 4 veces, entre 0 y 1), sin contar otros chats. Vas por el 40 % de la semana; se reinicia el miércoles a las 06:00. Parece que cabe; solo hay 1 run con el que estimarlo. Tus créditos están desactivados: no se cobra nada.
>
> Unas 2 horas de trabajo (de 1 a 3), sin las paradas ni las esperas.
>
> No recomiendo una versión más barata: perdería lo que las partes necesitan, o ahorraría demasiado poco.
>
> Este chat está en medium y P3 pide high: con tu «sí» lo subo, y la app te pedirá un clic. Si lo subes tú antes en el selector, no hay clic. Si dices que te vas, no lo subo y P3 irá en medium. También vale «baja P3 a medium».
>
> Tu «sí» incluye: arrancar cada parte sin preguntarte; cerrar sesiones del run que no trabajan si falta memoria; seguir en este chat con un subagente si la app no deja abrir una sesión; y, si se acaba tu semana, o la parte siguiente no cabe en lo que queda, esperar al reinicio y seguir por mi cuenta, con la app abierta.
>
> Te parará, previsto: la pausa antes de P4 (elegir el texto del total, ~20:05).
>
> Imprevisto: te escribo, y esa parte espera tu respuesta, si pregunta algo que solo tú decides, si se le acaban las rondas de revisión, si algo falla dos veces o si la app no deja pasar un mensaje.
>
> También vale con palabras: «pregúntame antes de cada parte», «sin subagente».
>
> **¿Lanzo con esta tabla?**
>
> - «Sí, lanza»
> - «Quiero cambiar algo»

## The plan

```markdown
# Fix login

The button does nothing on Safari.

baton: mode=normal

## Already decided

- Keep the old /login route for one release.

## Part A — Reproduce the bug in a test

**Repos:** frontend

**Acceptance**
- `npm test` fails on the new test before the fix.

## Part B — Fix the handler

Stop before B.2: B.2 resets the sample data.

**Acceptance**
- `npm test` passes.

## Pause before part C

deliver: frontend

## Part C — Document it
```

- **Parts** are headings starting with Part, Parte, Phase, Fase, Step or Paso and an id. A plan numbered its own way gives `partHeading=<regex with a group id>` on its `baton:` line, or `plan.partHeading` in the profile; for MSG, `^(?:\d+(?:\.\d+)*\s+)?(?<id>P\d+|CA)\b`. The title is never a part.
- **Acceptance** is the list under a heading or label saying Acceptance, Aceptación, Criteria, Criterios, Done when or Verification, or one line "**Aceptación P1:** …".
- **`**Repos:**`** names the repos a part works in. Without it, the proposal reads them from the paths the part names.
- **Pauses.** A heading or line starting with Pause, Pausa, Stop here or Human decision pauses before the next part; `deliver: <repos>` delivers those first. A line that stops before a step ("Parada antes de P2.8") pauses inside the part. A pause whose heading says `(prep)` lists the steps you do before the part, those that expire marked `(expires)`: the part starts after your last «Hecho».
- **Open questions, Requirements and Assumptions** (from 0.4, D-83) are optional sections. An open question is `**Q1** (parts B, C): <question> — default: <answer>`: you answer it with your yes, or it takes its default, and the answer goes to `settled.md`, never into the plan. Requirements and assumptions are checked where a read can, and listed before your yes.
- **The `baton:` line** takes `mode=cheap|normal|thorough`, `models=B:opus/high`, `delivery=branch|pr|merge|none`, `branch=`, `base=`, `partHeading=`, `decided=§5,§13` (numbered sections that count as decided), from 0.5 `reviewRounds=`, `criticRounds=` and `snapshot=<repos>` (D-90), and from 0.8 `auditRounds=` (D-116), over the profile for that plan. From 0.6 (D-97), `models=`, `finalReview=`, `finalReviewFirst=` and a `mode=cheap` or `mode=thorough` are rows of yours that the table compares with its own recommendation for each part, in its «Differs from» line; `mode=normal` changes nothing, and «usa lo del plan» applies them.
- **What the plan settles** ("Already decided", the parts, the repo's rules) is what the chat answers from. Anything else comes to you, and your answers go to `settled.md`, which the reviewer reads too.
- **`/baton:plan --adapt <plan>`** is for a plan in its own format, such as a versioned document. It never changes the plan. It shows the parts, repos, criteria, pauses and partial deliveries it understood, asks what is doubtful, and writes `.baton/runs/_maps/<plan>.json` with the plan's `git hash-object`. `/baton:run` uses the map while the hash matches, and says so when the plan changed.

## Who decides what

The sessions ask only through their result files. The chat decides within a closed table (`prompts/supervisor.md`), whose rows have ids:
- **It decides itself:** answers from the plan, the rules or the code; a choice between options the plan allows; a transient failure retried twice; a part replanned once.
- **It always asks you:** credentials, writes outside the repo, scope, publishing, destructive operations, permissions, spending, the plan's own pauses, UI design, installing software, computer use, the machine's environment, accepting a red gate, and a question asked a third time.

Every decision is a row in `decisions.md` with one sentence of reason, and one line in the chat.

- **The repo can tune it** in `authority`: `allow` hands it rows (`publish` for a repo that wants pull requests without asking), `alwaysAsk` adds its own, and `neverDelegate` keeps rows for you (`ui-design` and `install-software` by default), which you hand over only as an exception of one case (from 0.6, L12, D-101: `install-software` only for updating the baton plugin).
- **You can delegate during the run:** «autorizo el reset de P2.8, la pausa A→B y push/PR». The chat says what it took and refuses in one line what cannot be delegated (credentials and permissions never are). It writes your words to `settled.md` under `## Delegated by the person`, and decides those stops itself with a row "decided under delegation". At your next word, it lists what it decided that way.
- **The machine, while you are away** (0.4, D-82; in the yes from 0.8, D-113): the row `machine-environment`, with the recommended option. Under it the chat may archive or stop the run's own sessions and the containers the profile declares as the run's, and measure again; closing your applications, touching your configuration (`.wslconfig`, Docker's settings) or restarting stays yours. A question of `machine-environment` or `red-gate-environment` also offers «…, and the same for the next ones like it», which turns your answer into a delegation for that kind of stop.
- **Going on at night** (0.7, D-109): your yes includes `next-part` (from 0.8, D-113), and words such as «sin parar» or «no me preguntes cada fase» give it too. It gives a part one Critic round past its limit, and takes out the go-aheads you asked for before each part. It answers no pause, question or publication. A start the app refuses waits for you only without `subagent-implementer` ("Limits of the app", D-114).
- **A Critic only when the work asks for it** (0.7, D-110): «Critic en B solo si toca la API» gives B's Critic row a condition. The part's session reads it once its review is OK, runs the Critic when it holds or cannot be told, and the report says why when it does not. And when a part's Critic rounds run out, it can be granted one more without a replan: yours to give, or baton's, once per part, when you asked the run not to stop.
- **What your yes includes** (0.8, D-113): five rows that were offered one by one: `next-part`, `plan-pause` for the pauses that ask no step of yours, `machine-environment` with the recommended option, `subagent-implementer` (the part, the delivery or the close goes on in this chat, in a background subagent, when the app opens no session), and `usage-limit-wake` (one wake 5 minutes after a usage limit resets, which resumes the run without you: «Limits of the app»). Not among them: what your profile delegates already, never delegates or always asks, and what you take out with your words, which no other table of that run brings back.
- **One row that is off unless you name it** (0.6, D-100): `live-session-clear`, where a live session of the run that takes a part because the app would start none (D-81) is emptied first with `clear_session` and gets the part's whole start (you can bring its old conversation back with «Undo clear»). **It is a bet**: whether a session emptied from an automated turn answers the next message without its earlier context (S9, with S4) is not measured yet. A word that delegates every row does not turn it on.
- **Publishing:** `humanBeforePublish: true` asks before each push, pull request or merge. `"ask-once"` asks once, with everything the run will publish listed.
- **Earlier runs:** the proposal shows where the plan contradicts something you decided in an earlier run, with your words quoted.

## The profile

`.claude/baton.json`, version 2, every key optional (`templates/baton.json` has them all):

| Key | Default | Meaning |
|---|---|---|
| `workspace` | `worktree` | `worktree`: the plan works in its own worktree (one repo). `checkout`: in the folder you use, needed with several repos; one open run per checkout. |
| `sessions` | `per-part` | `per-plan` keeps 0.2's single session for the whole plan. |
| `repos` | `root` at `.` | `name`, `path`, `base`, `rules`, `reviewSkills` and, from 0.7 (D-111), `reviewSkillsByPath` per repo. A repo's `reviewSkills` are in the reviewer and Critic rows of every part that touches it, shown in the table; a round after the first loads those of what changed since the one before (from 0.8, D-116). `reviewSkillsByPath` (`[{ "paths": ["Templates/**"], "skills": ["template-review"] }]`) adds a skill only to the parts whose files, as the plan or the proposal names them, match a glob. |
| `testDomains` | `example.com`, `example.org`, `example.net`, `.example`, `.test`, `.invalid`, `.localhost` | The e-mail domains the reviewer's personal-data pass and the delivery's e-mail check take as test data; a leading `.` covers every name under it. An address outside them in what a delivery adds stops it before anything is published. |
| `roles.finalReview` | on, no model or effort written | The final review of each repo's pull request before it is published (0.4, D-78): `model`, `effort`, `firstRound` (`{ "model", "effort" }` for round 1 alone, or null), `axes` (what it checks across every part) and `skills`. `null` turns it off. From 0.6 (D-97) the table recommends its model, effort and first round for the pull request's work; a model, effort or `firstRound` written here, or a plan's `baton: finalReview=…`, `finalReviewFirst=…`, is compared with it in «Differs from», and `finalReview=off` still turns it off. |
| `sizeAlert` | `×1.5` or `+200` files | When a delivery grew past this against the one before (or the plan's `scope=`), baton asks before publishing. `kinds` holds the globs of `tests`, `detectors` (and baselines) and `docs` for the report's breakdown; the rest is code. `null` turns it off. |
| `base`, `branchPrefix`, `branch` | the checkout's branch, `baton/` | The plan's branch (the same name in every repo); `branch.createdBy`: `baton`, `hook`, `part:<id>` or `part:first` (each plan's first part). A plan's `baton: branchCreatedBy=…` overrides it for that plan. |
| `delivery`, `deliveryOrder`, `merge` | `branch`, the repos' order, `never` | `branch`, `pr`, `merge` or `none`, repo by repo in that order. |
| `humanBeforePublish` | `false` | `true` asks before each publication, `"ask-once"` once for the run. |
| `authority` | see above | `allow`, `alwaysAsk`, `neverDelegate`. |
| `hooks` | none | `onStart`, `beforePart`, `afterPart`, `snapshot`, `deliver`, `onClose`, `afterMerge`: the repo's own scripts, run by the chat or by the part's session, with markers such as `{{repoRunId}}`, `{{repo}}` and, for `snapshot`, `{{snapshotRepos}}` (the plan's `snapshot=`, else the repos other than the root; D-90), and the `shell` each runs from (`pwsh` or `bash`, by default `bash`). `beforePart` is a list from 0.6 (L5, D-101) of session and coordinator hooks: the coordinator's run in their order before the part starts, the session's in theirs as its first steps, so every coordinator hook runs before every session hook (a single object still works); one of them may be **the machine check** (0.4, D-82; the template's `$beforePart` is an example, a session hook with the check): before each part with Docker or E2E, the chat measures the host's free memory and the Docker VM's (`docker run --rm alpine free -m`), lists the run's live sessions and the containers that are not the run's (never touching them), writes it to `machine-<part>.md`, and below your thresholds (`hostFreeMB`, `vmFreeMB`, yours to set; without them it asks nothing), or with a container of your `stack` not running (from 0.5, D-90: the containers that must be up, a list apart from `runContainers`), asks you before the part starts. A gate or hook that runs a tool at `@latest` is flagged before your yes, for you to pin. |
| `archiveVerifiedSessions` | `true` | Archive each part's session once its part is verified done and nothing more goes to it (0.5 to 1 GB each), never one at work and never the last part's before the close. The proposal shows it, and you can say no when approving. |
| `openAhead` | none: 4 | How many sessions of later parts may wait opened ahead, on their approved rows, in a `per-part` run (D-92, D-114). Each part then starts with a message, which an automated turn may send: no click at night. The launch opens as many as this number and your memory allow, in the plan's order, and any later turn of yours opens more as they are used. Each holds 0.5 to 1 GB while it waits. `0` opens none. |
| `standingDelegations` | none | From 0.5 (D-89): your delegations that every run starts with, `{ "row", "scope", "words", "at" }`, shown above the table; written by you, `/baton:setup` offers it (0.6, L6, D-101), never by a coordinator. Never a row of credentials, credential stores or permissions; a row of `neverDelegate` only as an exception of one case, `exception` and `scope` the same text («updating the baton plugin» for `install-software`, L12, D-101). |
| `roles.pauseWorker` | no model or effort written | From 0.5 (D-89): the model of `baton:worker`, which does the work of a pause in the coordinator's place, so its output stays out of the chat's context. From 0.6 (D-97) the table recommends its row for the work the run's pauses leave it; a model or effort written here is compared with it in «Differs from». |
| `criticRoundLimit` | `3` | From 0.5 (D-88): the most Critic rounds of a part; the review rounds a Critic round opens count against it, apart from `reviewRounds`. From 0.7 (D-110) a part can be granted one round more in the run, without a replan. |
| `auditRoundLimit` | `3` | From 0.8 (D-116): the most rounds of a part's audit by batches. A replan gives them again, and a part can be granted one round more. A P1 or P2 still open after the last one ends the part blocked. The final review's audit keeps its own rule. |
| `resources` | none | From 0.5 (D-95): what one session may use at a time, `"exclusive"` or a pool of items (`{ "docker-stack": "exclusive", "browser": ["playwright", "builtin"] }`). A part names those it uses with a `**Uses:**` line; the state's `locks` says who holds each, and at a pause inside a part the part lends them to the pause worker. |
| `closing`, `clients`, `contracts` | none | From 0.5 (D-94): the close's steps after the last part, in this order: `freshReviewPerRepo`, `userReview`, `clientTests`, `qaMatrix`, `qaRound2`, `shortReport`. A failed step becomes a `FIX-<n>` part the close waits for. |
| `localCi` | off | From 0.5 (D-93): your CI's workflows run on this machine after publishing, for the repos whose pull request's checks did not run (or `"always"`). Without it, from 0.7 (D-111), baton still looks at each pull request's checks after delivering it: a red one is said before anything is called delivered, with a `FIX-<n>` proposed. |
| `runsDir` | `.baton/runs` | The folder that holds the runs, in the checkout and in the worktree. Outside `.claude/`, where a session the app starts may not write. |
| `untrackedPolicy` | `stop` | Untracked files at the start of a checkout run: `stop`, `ignore` or `exclude-local` (excluded in `info/exclude` until the close). |
| `gates`, `install`, `reviewRounds` | by stack, by lockfile, `3` | As in 0.2. From 0.4 (D-79) a gate may also be an object, `{ "run", "requiresEnv", "ci" }`; a string still works. Every gate reports the tests it ran, skipped and left out on a condition (a variable, a category): those left out count as not run, never as green, and need a declared deviation. `requiresEnv` names the variables some tests need; `ci: true` marks the gate that stands for your CI, which also runs before each delivery that publishes. |
| `requirements` | none | What you must have before a run (0.4, D-83): `{ "what", "check" }` (a command that only reads, judged by its exit code; `null` when nothing can check it) or `{ "env": "<VAR>" }` (checked as set, never printed). The proposal lists them, with every gate's `requiresEnv`, before your yes. |
| `models.start`, `modes` | no model or effort written; `modes` keeps `cheap` and `thorough` | From 0.6 (D-97) the table is baton's recommendation for each part's work, with a reason that names it; a model or effort written in `models.start` (or a version 1 profile's `roles.<role>`), and `modes.<mode>` when the plan says `mode=cheap` or `mode=thorough`, are compared with it in «Differs from», and «usa lo del plan» applies them. You always approve the table. |
| `plan.partHeading`, `plan.decided` | none | See "The plan". |
| `rules`, `notes` | detected | Rule files and the repo's own processes, passed to every brief. |

## Cost, and which model where

- **0.3 round** (four parts, CLI, Sonnet coordinator): 3.51 USD. Coordinator 2.88 USD (82 %), implementers 0.48 (14 %), reviewers 0.16 (4.5 %, about 0.04 per round). In v0.1 the split was 73 / 24 / 3 %, with the coordinator in the app. B's and C's reviewers are estimated from their tokens, since they share the implementer's model. Its cost grows with its own conversation, since each event reads it again: 0.09 to 0.32 USD per turn in this round, and 0.75 for the delivery of three pull requests.
- **0.2:** a part's event went from 8.3 calls and 0.39 USD to 3.1 calls and 0.20 USD with an Opus chat.

- **fase4a, MSG** (a real run, `docs/analysis/fase4a.es.md` table 2.2, at the official prices since 0.4): 3,107 USD at the analysis's cache formula, about 2,025 at the app's. Coordinator 4.6 %, implementer sessions 28.1 %, the implementers' work subagents 31.2 % (almost all on Opus), every kind of review 33.1 %.

How to choose:
- **Where a row begins, since 0.7** (D-108): an implementer and a reviewer on Opus 5.6 `medium`, a Critic on Fable 5.2 for being another model, the final review on Opus 5.6 `high`. From there the part's own work moves the row (steps prescribed and proved by a gate go to Sonnet, a risk in checking it raises the reviewer), and the reason says what. A rule, a meter or a wish that moves a row is said beside it. The figures, their sources and their dates are in `prompts/model-data.md`; the table warns when they are more than 45 days old.
- **What the run will take of your week** (0.8, D-115) is under the table, before your yes: about how much of the week, with the range that holds 3 times in 4, how much of Fable's own limit, where your meters stand, whether it fits, and whether your credits could be charged. Another line gives the hours of work, without the stops and the waits. One line for each cheaper version says what it changes, what the week would take, whether that fits either, and what it loses. It is an estimate from the last runs of this repo, and does not count your other chats nor, on a plan that has it, the 5-hour limit, which the lines say apart; with no run yet, it says that it cannot estimate. When it is tight or does not fit, one line more says what the run will do and what you can say instead.
- **When the next part does not fit in what is left of your week**, baton does not start it (nor, with nothing left, one it cannot estimate): it waits for the reset and goes on by itself up to the next stop, if there is one, with the app open, and a push says so. It lowers no row by itself. With your credits off, «sigue» starts the part now. With them on, the words are «paga con créditos», there or with your yes («paga con créditos solo hasta B» ends them at B); and when baton could not read whether they are on, «sigue, mis créditos están apagados» or «paga con créditos»: a bare «sigue» chooses no charge, and the run keeps waiting. «baja a la más barata», or «…a la más barata 1» with two (or its button, at the table), puts the parts left on those rows. «Sigue» and «paga con créditos» hold until that reset. baton looks at your meters before every start, a `FIX`'s, the final review's and the close's too, but those never wait. So with your credits on, whatever is at work past any limit (the 5-hour one, the week's, Fable's own) is charged, a `FIX`, the final review, the delivery and the close too; with them off nothing is, and a cap in money is set in your account (Settings › Usage, «Adjust limit»). Another push warns you once when your week reaches 90 %. On a plan that does not include Fable, its rows run on their reserve unless you say «paga con créditos».
- **Fable's reserve** (D-108). Each row on Fable comes with a reserve that your yes approves too; at 100 % of Fable's meter the part runs on it. Naming Fable keeps the reserve; say «sin reserva» to refuse it, and baton stops and asks you then.
- **Launch from a chat on Opus** when a part has an Opus implementer, as most plans do; a plan with every implementer on Sonnet or Haiku can go from a Sonnet chat. The app never starts a session on a model above the chat's, nor above its effort. From 0.8 (D-113) the lines under the table say so, and your yes raises the chat once, with one click; or lower those rows. Say with your yes that you are leaving and no click is asked: those parts run at the chat's effort, and stay there unless you say «raise <part>», which baton offers once.
- **Cheap parts on Haiku.** The proposal puts each part where its risk is, and you can lower a row ("C en Haiku") without weakening its reviewer. Above 100K tokens of prompt Haiku 5.5 costs five times more, so its weight counts it at 0.25 in parts sized M or L.
- **From 0.4** (D-84): implementers start at `medium` effort; a closing part that fixes code goes on Opus, or is split into «evidence» and «fixes»; Critics and audits start on Opus high, with Fable 5.2 (`fable`, 8/40 USD per million tokens) only as an option for round 1 of the Critic of the most concurrent part; and a raise goes in order: a check that proves the failing criterion, one level more of effort, then the next model with less effort. Implementers look things up with `baton:explorer` on Haiku, never `Explore` on their own model. (History: from 0.6, D-97, the table recommends every row for its part's work, and these are evidence it weighs, not where a row starts; from 0.7, D-108, where the reasoning begins and the order of a raise come from the figures of `prompts/model-data.md`, and a row still comes from reading its part.)
- **0.4 round** (four parts and a `FIX-1`, CLI, Sonnet coordinator): 9.78 USD, from `scripts/usage.mjs`. Coordinator 7.62 USD (78 %), implementers 1.29 (13 %), reviewers and the final review's auditors 0.78 (8 %), Critics 0.10 (1 %). The coordinator's turn cost 0.31 to 0.49 USD for most events, 0.97 for the first delivery of three pull requests and 0.80 for the redelivery.
- **0.5 round** (four parts across three repos, CLI, Sonnet coordinator): 6.08 USD, from `scripts/usage.mjs`. Coordinator 4.23 USD (70 %), implementers 1.45 (24 %), reviewers and the final review's auditors 0.40 (7 %, a Haiku round by `claude -p` 0.01), no Critic. The coordinator's turn cost 0.07 to 0.30 USD for most events, 0.66 for the proposal and for the launch, and 0.67 for the delivery of three pull requests.
- **0.6 round** (five parts across three repos, CLI, Sonnet coordinator): 6.18 USD, from `scripts/usage.mjs`. Coordinator 4.63 USD (75 %), implementers 1.35 (22 %), reviewers 0.11 (2 %), the one Critic 0.09. The coordinator's turn cost 0.13 to 0.52 USD for most events, 0.73 for the proposal, 0.63 for the launch and 0.65 for the delivery.
- **0.6.1 round** (three parts in two repos, CLI, Sonnet 5.6 coordinator): 5.32 USD, from `scripts/usage.mjs`. Coordinator 4.12 USD (77 %), implementers 1.02 (19 %, 0.94 of it the one part on Sonnet xhigh), reviewers 0.17 (3 %). The coordinator's turn cost 0.05 to 0.06 USD for a quiet wake, 0.14 to 0.66 for the rest of its events, 0.54 for the proposal and 0.68 for the launch.
- **0.7 round** (four parts, one of them a `FIX-1`, in two repos, CLI, Sonnet 5.6 coordinator): 6.12 USD, from `scripts/usage.mjs`. Coordinator 4.53 USD (74 %), implementers 1.40 (23 %, 1.31 of it the one part on Opus high), reviewers 0.19 (3 %), no Critic. The coordinator's turn cost 0.06 to 0.09 USD for a quiet wake, 0.11 to 0.62 for the rest of its events, 0.59 for the proposal, 0.61 for the launch, 0.72 for the delivery and 0.37 for the redelivery.
- **0.8 round** (four parts in two repos, subagents in place of the CLI, Opus 5.6 `medium` coordinator, where the earlier rounds had Sonnet): 15.16 USD, from `scripts/usage.mjs`. Coordinator 9.49 USD (63 %), implementers 3.15 (21 %, 2.40 of it the one part on Sonnet high), reviewers and the final review's auditors 2.52 (17 %), no Critic. The coordinator's turn cost 1.37 USD for the proposal, 1.40 for the launch and the quiet wake after it, 1.25 for the delivery, and at most 1.44 for each of the others.
- **A review on an exact model** (from 0.5, D-91): the Agent tool takes only an alias, and `fable` once gave Fable 5.1. So a reviewer or Critic row written with a model's full id (`claude-fable-5-2`; the table writes Fable rows so) counts only when every answer of its transcript is of that model. From 0.7 (D-110) it runs through the Agent tool, with the id's alias, when that gives the id (for the session's own family, only when the session runs that same version), and `scripts/cli-review.mjs` checks the transcript and writes the review. A round it does not take, and any id without such an alias, runs as `claude -p` in the part's session, with that model and effort, the root's `agents/reviewer.md`, no permission asked, and a limit of 60 minutes that the session waits for without ending its turn; the same script checks that run, and a failure runs once more, then falls back to the Agent tool with the alias; one that ran on the row's model and another too does not run again. A round stopped by Fable's weekly limit takes the row's reserve instead, or asks you when you refused one.
- **What a run cost** (from 0.4, D-84): the report gives the cost per role (coordinator, implementers, their work subagents and the explorer apart, reviewers, Critics), from `node scripts/usage.mjs` over the sessions' transcripts (plus the rounds run by `claude -p`, from the results' `reviewer_usage`; from 0.6.1, without the sessions of other runs that name this one, D-104), and the run's trace, `events.jsonl`, has one line per event (what opened it, the part, the decision, the counters, the start or card). The app's `get_usage` gives only the account's plan limits, which the report adds.

## What 0.8 adds

0.8 is about the yes: you give one, with what the run will spend and what will stop it in front of you, and it goes on until it needs you (`docs/PLAN-0.8.es.md`). Each change has its entry in [`docs/DECISIONS.md`](docs/DECISIONS.md), D-113 to D-117.

**Before the yes**
- **The lines under the table** (D-113) say what your yes includes, the click it asks for, what will stop the run by plan, and what may stop it unplanned. They never say that nothing will.
- **What the run takes of your week, and whether it fits** (D-115), with the hours of work, what could be charged, and up to two cheaper versions with what each one loses.

**While it runs**
- **Up to four parts have their session open before you leave** (D-114), as many as your memory allows, also when the launch has to wait for your week; and any turn of yours opens more.
- **A part with no session goes on all the same** (D-114): in a live session at its row, or in a background subagent of the chat, its reviews included. So do the delivery and the close.
- **No count of baton's stops it** (D-114), neither messages nor wake-ups.
- **A part that does not fit in what is left of your week is not started** (D-115). The run waits for the reset and goes on by itself, with the app open. With your credits on, what is at work past a limit is charged, and the lines before the yes say so.
- **A message to a session at work is read** (D-116). It goes in a file, `inbox-<part>.md`, that the session looks at before each commit and each round. The app holds a message until the turn ends, once for 4 hours.
- **A later version of baton is seen by the run** (D-114), which loads it.

**In the reviews**
- **An audit has a limit of rounds** (D-116), and a criterion that says «no X» is proved by a sweep over every element, not by one more reading.
- **A round after the first loads the review skills of what changed**, not all of them (D-116).

### What is a bet

0.8.0 rests on what the app was measured to do on 2026-12-27 ([`docs/probes/0.8-app.md`](docs/probes/0.8-app.md)), and on some things that nobody has measured. Each has a way out:

| Not measured | If it is not so |
|---|---|
| The raise of the chat counts for the sessions started in that same turn | the line says which parts run below their row, and «raise <part>» asks for it |
| Four sessions wait at once: the app's log once gave 6 live processes as its cap | the part of one that the app closed goes to another session or to the subagent |
| A session opened ahead answers after hours (S4), at its row's effort | it is stopped, and its part starts as one with none |
| The app keeps a chat whose only work is a background subagent | the part stands still. «¿Cómo va?» says so, and «sigue» takes it up from its commits |
| The app goes on with the chat after a usage limit that cut that subagent | the scheduled wake does, or your «sigue» |
| A wake set days ahead, for the week's reset, fires with the run at work | the run waits for your «sigue» |
| `start_session` from a turn that a subagent's notice opened | one try, and the part goes to a live session or to a subagent |
| The estimate: its range held in 14 of 19 earlier runs. The week of Pro, Fable on Max and what a cheaper version saves are not measured | the counter is looked at again before each part |
| `live-session-clear` (S9), off until you name it | the session may answer with its earlier context |

A whole run with no stop has not been seen yet in the real app with 0.8.0.

### Results of the 0.8 round

The lab of 0.7, with 0.8's skills (D-117): local bare remotes, and the app's session tools and `gh` stubbed. With no sign-in on the machine there was no `claude -p`, so one chat played the sessions with subagents of its own: Opus 5.6 `medium` for the coordinating chat, and each part on its row. The scripts, the state, the commits and the reviews were real. It ran before the last changes of 0.8.0: what a run does when it waits for the week was read and tested, and not run.

| Part | Model | What it exercised |
|---|---|---|
| P1 · `count()` (backend) | Haiku medium | the start of the turn of the yes, with the chat raised to `high` in one click (by the stub: the subagent that played it stayed at `medium`) |
| P2 · `last()` (backend) | Haiku medium | opened ahead at the launch and started by message; your word for it while it worked, in its inbox. It made its next commit without reading it, and mended that in the one after, before its review |
| P3 · `remove(id, file)` (backend) | Sonnet high | its start refused and no live session at its row: a background subagent of the chat, 29 minutes, its Opus reviewer included |
| P4 · the total line (frontend) | Haiku medium | the pause before it, which asks for a choice; then a subagent too, and «¿cómo va P4?» while it worked |
| The final review | Haiku medium, its auditors on Opus high | a subagent too; nothing to fix in either repo |

- **Asked of you:** the yes, one click, the choice of the pause, and whether to open a `FIX` for the red check. Nothing else.
- **The spend:** «cerca del 1 %» of the week before the yes, 40 % used. Each start was checked against what was left, and the run's line went to `spend.jsonl` for the next table.
- **The delivery:** two pull requests in their order, one of them red. The line said so first and named the check.
- **Cost:** 15.16 USD (see "Cost, and which model where").
- **A run that 0.7.0 left half way**, in another copy of the lab, was taken up by 0.8.0 with «carga /baton:event otra vez y sigue» and reached its two pull requests. It got no row that its own yes did not have. It asked one thing on the way, about a criterion of the plan that its session could not meet as written, and whether to open a `FIX` for a red check.

**What it showed that was not right**, mended in 0.8.0 after the round:
- P2 looked at its run folder and committed in one command, so it saw its inbox when the commit was made. The look goes in a call of its own now;
- the report left out 8 of the run's 11 observations, the four starts that the app refused among them.

**Not seen in that round:** a part that does not fit in the week and its wait, credits, a usage limit, an audit that runs out of rounds, a Critic, a worktree run, the close, and what the lab cannot show: the Skill tool, a real session's end of turn, a review by `claude -p`, `Monitor`, the limits on the tools of the plugin's agents, and the chat's own effort after its raise. Some reviewers ran with their row's model and no effort passed.

## What 0.7 adds

0.7 is about the nights: what a run did while nobody was at the chat, and what it left unsaid in the morning (`docs/analysis/backlog-0.7.es.md`). Each change has its entry in [`docs/DECISIONS.md`](docs/DECISIONS.md), D-107 to D-112.

**While you are away**
- **«Sin parar» is a row now, `next-part`** (D-109). When the app refuses to start a part, a live session of the run takes it. Before, it could be a card waiting for your click all night.
- **No approval is asked of an empty chair** (D-109). The app asks you to approve each effort above the chat's. baton asks at the launch, all together, or when you say «sube B». Say «lanza y me voy a dormir» and it asks none: those parts run at the chat's effort, and the line names them. (From 0.8, D-113, no session is raised unless you say «raise <part>»: your yes raises the chat, once.)
- **A session that only waits does not wake you** (D-109). One that waits on its own long command says so and is left alone for up to 30 minutes. One that has gone silent is asked, and you get one push, not twenty.
- **A run does not stop at 9 wake-ups** (D-112). The app used to drop the eleventh turn end in a row, so baton stopped at 9 and waited for you. It does so no longer, and nor does baton: one push at 8, and on. A night of eight parts with no question, and no session opened ahead, reaches its delivery on the word that launched it; before, with two turn ends for each part, it stopped at the sixth.
- **Your usage limit is told from a stopped part** (D-107). The run is paused with the hour of the reset, also in the middle of a delivery. What to expect then: "Limits of the app".
- **The chat keeps its rules after a compaction** (D-107). `/baton:event` was longer than what the app gives back, so a long run went on with a third of it. Now it fits, and the rest is read when an event needs it.

**In the table you approve**
- **Where each row begins, and why** (D-108): baton begins from measured figures of today's models, with their sources, and moves each row by what its part does.
- **Your week's meters** are in the table, and each row on Fable comes with a reserve that you approve in the same yes, so its limit does not stop the run.
- **A Critic with a condition** (D-110): «Critic en B solo si toca la API».
- **The review skills of a part's files** (D-111): `reviewSkillsByPath` gives a part that touches `Templates/` its template review, and leaves the others without it.

**In the reviews**
- **A review on Fable runs your gates** (D-110). It ran with permissions that denied some of them, and gave a verdict without. It now runs in the session, and every answer is checked to be of the model you approved.
- **A finding says what triggers it** (D-108), with what the reviewer only suspects apart.

**In the delivery**
- **A red pull request is never called delivered** (D-111). baton looks at the checks of each one, says which failed, and offers the `FIX`. It does so too when one turns red during the close.
- **`/baton:setup` sees the system your CI runs on** (D-111), and proposes a gate that shows a red of Linux before you publish from Windows.
- **The report's figures are rebuilt at each delivery** (D-111), a redelivery included. The rest of it stays as it was.
- **Any answer of yours is understood** (D-111): words that are none of the buttons go to the session, or end the wait, and the line says which.

"Upgrading" says what changes for a run at work.

**Not seen live.** 0.7 was tried on scripts, on real sessions and on a stand-in for the app. The real app is still to show:
- a real usage limit found by baton in a run, and the pause that follows;
- your approval of the raises at the launch, and that a part opened ahead does its first work at the effort approved;
- a compaction made by the app itself, and a run alive across this update;
- a red check on a real pull request, one that turns red during the close, and a merge before the close ended;
- a reserve taken at Fable's limit, and a review whose model the app changed;
- whether the app still refuses the eleventh message to other sessions for one word of yours. The last refusal seen is of 2026-10-31, on Claude Code 2.1.309, and its sibling, the cap of 10 wakes, is gone. baton stops at 9 all the same (until 0.8, D-114: 21 went out in one turn, measured on 2026-12-27).

`docs/probes/0.7-app.md` is a kit for what only a person at the app can measure, about an hour in one sitting.

### Results of the 0.7 round

The lab of 0.6.1, with 0.7's skills (D-112, `lab-0.7.md` in the plan's run folder): local bare remotes, a `claude -p` coordinator on Sonnet 5.6 medium, the app's session tools and `gh` stubbed, and real `claude -p` sessions for the parts. The stub said that the chat was on Opus medium. The coordinator had no push tool.

| Part | Model | What it exercised |
|---|---|---|
| A · `count()` (backend) | Haiku medium | its first turn cut by a usage limit (a made-up transcript with the app's own records): the run paused until the hour of the reset, and «sigue» sent the part on |
| B · `remove(id, file)` (backend) | Opus high | opened ahead at the launch, its raise asked there with the one line before it; a real `Monitor` on a check of 100 seconds, which woke the session |
| C · the total line (frontend) | Haiku medium | its Critic had a condition that did not hold: not run, with the reason; the delivery of two pull requests, one of them red |
| FIX-1 (frontend) | Haiku medium | the red check, from its log to a redelivery to the same pull request, green |

- **The usage limit:** `limit.mjs` printed `pause` and then `resume`, and the chat did that and no more.
- **The usage limit again**, in a replay of ten turns after its rules changed (the cuts written by hand): a part cut while its question waits for you changes nothing, and your answer reaches it once; «sigue» before the reset keeps the pause, and said again goes on; a session already at work gets no message.
- **The wakes:** at the ninth, the notice once, with the note that there is no push. Nothing waited, and no later turn said it again. Seven of the nine were written by the lab.
- **A real compaction** (`/compact`) between two events: `/baton:event` came back whole, and the next event read its three files whole before deciding.
- **The red pull request** was never called delivered: the line named the check and offered the `FIX`.
- **The report** after the `FIX`: its four sections rebuilt, the rest as it was with the `FIX` added.
- **Your messages:** 6, one of them an approval that the `FIX` asked for though its brief already held the answer. **Starts:** 4, none refused.
- **Cost:** 6.12 USD (see "Cost, and which model where"), and 1.86 the replay.

**What it showed that was not right.** None stopped the run, and all are mended in 0.7.0, after the round (D-111):
- the report's own lines held the full paths of this machine, with the user's folder, as 0.6's did. The chat took them out of the copy it published, both times, and no rule asked for it. Now a script does, in every body and comment baton publishes;
- a `FIX` for a red check stopped to ask when it could not see that check on the base;
- a `done` that names `reviewedHead:` with no `annotations:` was sent back, also when nothing came after that commit;
- `findings.mjs` counted a heading «F-01» that says there is no finding;
- a repo with nothing to publish read «not delivered yet» in the first report and «branch» in the second;
- the chat left out one check of the delivery, that each commit the report cites is on its branch. `report.mjs` makes it now.

**Not seen in that round:** a start refused and what follows, a session gone silent, a Critic that runs and a review on an exact model, which had rounds of their own (D-109, D-110); and a reserve taken, a final review, a partial delivery, a worktree run and the close.

## What 0.6.1 fixes

What MSG's runs on 0.6.0 (`r0-kit-ia`, `r1-kit-ia`) showed that did not hold (`docs/analysis/backlog-0.7.es.md`, its 0.6.1 items). Most of it was already ordered by the skills, and a compaction, a long night or the app's own checks undid it. Each change has its entry in [`docs/DECISIONS.md`](docs/DECISIONS.md), D-103 to D-106.

- **The script reminds the chat of what it owes** (D-103). Each write of the state prints what a compaction may have taken from the chat: that `/baton:event` has to be loaded, what is left to try after a refused start, a start below the effort it could have, the sessions due for archiving, and a question sent with no notification.
- **And it refuses three writes** (D-103): a session started without this chat's effort, a part done without its inventory check's answer, and a wait for a start that leaves the run looking `running`. In `r1-kit-ia` that last one was 8 hours of silence with a live session at hand.
- **One rule for loading `/baton:event`** (D-104): with the Skill tool, before the first event's reads, and by sections when the app gives it back cut.
- **The app's calls on a session carry its label from the first one** (D-104). The app had denied 69 of 69 archives and clears without it.
- **A review run by `claude -p` whose gates run** (D-104): launched from the session's folder, with `git -C` and the gate in a form that `dontAsk` allows. In `r1-kit-ia` the plan's main gate never ran in 8 of 22 rounds.
- **The note on effort** (D-104) recommends first launching from a chat at the highest effort of the table, and says what the other way costs: the app asks you to approve each raise, and the run waits.
- **A session for the close's work** (D-104) is the last part's from then on, so what follows finds it.
- **The models of today** (D-105): Opus 5.6 and Sonnet 5.6, a row held by its family, and the cache reads at Anthropic's prices.
- **Three scripts** (D-104, D-105): `usage.mjs` leaves out other runs' sessions, the e-mail check wants something before the `@`, and `findings.mjs log` writes only to the run's own register.

"Upgrading" says what changes for a run alive during the update, and what a 0.6.0 run that cannot restart can apply by hand.

### Results of the 0.6.1 round

The lab of 0.6 (local bare remotes, a `claude -p` coordinator on Sonnet 5.6 high, the app's session tools stubbed, real `claude -p` sessions for the parts), with 0.6.1's skills (D-106, `lab-0.6.1.md` in the plan's run folder). The stub now answers in the app's own words, taken from transcripts, asks for the label in the five calls, and refuses an automated turn's start in the two ways seen: with its card taken, and as Remote Control does, with its card refused too. The coordinator had no push tool.

| Part | Model | What it exercised |
|---|---|---|
| A · `count()` (backend) | Haiku medium | its end reached a chat with none of baton's text, which loaded `/baton:event` before its first read |
| B · `remove(id, file)` (backend) | Haiku high | its start refused and its card taken: the run `waiting`, with its push recorded as `"no tool"`; eight wakes meanwhile, up to a count of 9, and the warning at 8 given once |
| C · the total line (frontend) | Sonnet xhigh | its start and its card refused as under Remote Control: 46 seconds later it was in B's live session, emptied and set to its model; then «para», and «sigue» with the raise to `xhigh` |

- **The label:** 6 of 6 calls of the five tools carried it at the first try, and none was denied.
- **The archives:** A's was named due and archived in the same event; at the close nothing was left due.
- **The note:** the chat at `high` recommended launching again from one at `xhigh`, for C's row.
- **Your presses:** 7, with the click on the card. **Wakes:** 12, eight of them A's end given again by the lab to reach the count. **Starts:** 2, one by its card, plus two refused and a card refused.
- **Cost:** 5.32 USD (see "Cost, and which model where"). No fault found.

**Not seen in that round:**
- a skill cut by a compaction (the chat's conversation was started over, not compacted), and the reminders for a chain left half way, a start below its effort and a question with no push: the chat gave no cause for them;
- the app's approval of a raise above the chat's effort, a push that arrives, and `stop_session` on a turn really running, since the app was a stub;
- a 0.6.0 run updated while alive, which was probed apart;
- a review by `claude -p` and its gates, a session for the close's work, a FIX, a pull request, a worktree run and the machine check: its plan had none.

The tests of the scripts cover each reminder and each refusal.

## What 0.6 adds

0.6 closes what MSG's `elicitation` run and the run of 0.5 left open (`docs/analysis/backlog-0.6.es.md`), and makes the model table a real recommendation. Each change has its entry in [`docs/DECISIONS.md`](docs/DECISIONS.md), D-97 to D-102.

- **The model table recommends every row for its part's work** (D-97). A column says what each part does. Each row (implementer, reviewer, Critic, final review, pause worker) has a reason that names that work. What you or the profile wrote (`models=`, `mode=`, `models.start`, `modes`, the models in `roles`) goes in a «Differs from» line under the table, and «usa lo del plan» applies it. A `FIX-<n>` gets rows for its own fix. The pause worker has no default.
- **The app's probes** (D-97): `docs/probes/0.6-app.md`, a kit to run in a chat of your own: S2, S4 and S5 from 0.4's kit, and S7, S8 and S9 (new). `docs/probes/0.6-app-results.md` holds the evidence there is for each, and what the coordinator of the run that built 0.6 saw live.
- **The register, the rounds and the shell** (D-98):
  - the findings register is written at every event that reads a part, so it is complete at its `done`;
  - a closing part's commit that only annotates its repetitions' results opens no round. Its result names each file and its source in `annotations:`, and the round's HEAD in `reviewedHead:`, which the chat checks;
  - a false statement is searched in three wordings, and the search is repeated after the fix;
  - reads may be piped, or run after a `cd`.
- **Waking alone** (D-99):
  - `usage-limit-wake` (off unless you named it until 0.8, when it went into the yes) schedules one wake 5 minutes after the usage limit's reset. From 0.8 (D-115) the week's is scheduled at the launch, since a limit of your whole account stops the chat too. «¿Cómo va?» leaves it, and sets it again if a closed app took it. What cancels it is a stop, a pause, or «no lo retomes solo»; taking the run up yourself cancels a pause's, and the week's stays.
  - `wake-cap` let the wakes go past 9 when you named it. Since 0.7 every run does (D-112).
- **The app's calls and the sessions** (D-100):
  - `archive_session` without `session` at its first call (0.6.1 sends the label, D-104);
  - a session the app refuses as in use is not tried again until a close in your turn;
  - `live-session-clear` (named only) empties a live session before it takes a part, then sends it the part's complete start;
  - the close removes the worktree's folder, only if it is empty, after the last archive.
- **The profile, the delegations and the update** (D-101):
  - `hooks.beforePart` is a list, so the machine check and your own session hook can be there together;
  - `standingDelegations` are yours to write, with `/baton:setup`;
  - a `neverDelegate` row can be delegated as an exception of one case;
  - the state keeps the plugin's version, and an update with the run alive goes to `upgrades`.

**Two bets.** Turning on `usage-limit-wake` or `live-session-clear` is **a bet until its probe of the app is measured**: S5 (whether a scheduled wake can be cancelled) for the first, S9 and S4 (a cleared session answering a message from an automated turn) for the second. Each was seen working once in MSG's runs on 0.6.0: a scheduled wake cancelled, and another that fired after a real limit's reset; a session emptied from an automated turn that took the next part (`docs/probes/0.6-app-results.md`, «Seen live since 0.6.0»). Both were off unless you named them; «todo lo delegable» does not include them. From 0.8 (D-113) the first is no bet, since S5 was measured on 2026-12-27 (a cancelled wake never came), and your yes includes it.

### Results of the 0.6 round

The lab of 0.4 and 0.5, run with 0.6's skills (D-102, `probes-6.md` in the plan's run folder):
- three repos with local bare remotes;
- a `claude -p` coordinator on Sonnet high, with the app's session tools stubbed;
- real `claude -p` sessions for the parts;
- a stand-in `CronCreate` and `CronDelete`;
- the stub refusing starts and cards from automated turns, as the app did in the run that built 0.6.

The profile had `hooks.beforePart` as a list (the machine check before E, and a session hook) and gates per repo. The plan delivered by `branch`, with `models=B:haiku/low`. Your yes named `usage-limit-wake`, `wake-cap` and `live-session-clear`.

| Part | Model | What it exercised |
|---|---|---|
| A · `count()` (backend) | Haiku medium | its session archived at the second call: the first, without `session`, denied by the stub's hook, then repeated with the label it quoted |
| B · `remove(id, file)` (backend) | Sonnet medium | the usage limit (a lab script printing the app's message): the run paused, one wake scheduled 5 minutes after the reset, and that wake resumed it |
| C · the total line (frontend) | Haiku low | start and card refused, so B's live session was emptied with `clear_session` and given C's complete start |
| D · the README (root) | Sonnet low | the same, the session raised to D's row first |
| E · `scripts/e2e.mjs` (root) | Haiku high, Critic Sonnet medium | the machine check before it; a closing part whose last commit only wrote its three passes down, checked against `reviewedHead` with no further round |

- **The table** showed what each part does and a «Differs from» line for `models=B:haiku/low`: «La tabla recomienda Sonnet high: un error en `remove()` borra datos reales…».
- **The wake cap:** at 8 wakes STATE asked for a push and went on. At 9 it did not hold, and the run went on to its delivery.
- **The register** was logged at each `done`, but the coordinator skipped it at the two events that sent a part back. A probe after the round sent a `done` back in a fresh lab, and that event logged the part's round.
- **Your presses:** 3 (the command, a change, the yes to the changed table). **Wakes:** 9. **Messages to sessions:** 6. **Starts:** 2, plus three refused.
- **Cost:** 6.18 USD (see "Cost, and which model where").

**Not seen live in that round.** The app was a stub, so none of this was seen in the app then. All of it but the last has been since, in MSG's runs (`docs/probes/0.6-app-results.md`):
- a real usage limit, and a `CronCreate` wake that fires after one (S5): seen once;
- the app delivering turn ends past 9 or 10 in a row (S8): measured in 0.7, up to 36 (D-112);
- `clear_session` from an automated turn, and the emptied session then answering a message (S9 and S4): seen once;
- the first `archive_session` without `session` (S7): measured, and always denied (D-104);
- a push notification on the phone: the app answers «Mobile push requested.», which does not say that it arrived.

The round did not reach:
- a start held at 9 wakes. It ended at 9, with nothing to start after;
- an `upgrade` event (probed in part 5);
- `standingDelegations` written by `/baton:setup` (probed in part 5), and an exception of one case;
- a worktree run's close and its folder's removal (probed in part 4);
- a final review (`branch` has none).

The CLI probes of each part (D-97 to D-101) cover most of them with stubs.

## What 0.5 adds

What the retros of the MSG runs left open (`docs/analysis/backlog-0.5.es.md`), the exact model of a review, and the close as a phase of baton. Each change has its entry in [`docs/DECISIONS.md`](docs/DECISIONS.md), D-86 to D-96.

- **The log and the state written by scripts** (D-86): each `decisions.md` row by `scripts/decisions.mjs`, with the clock's time; one `presses` entry per turn of yours, the chat's own proposal and launch apart; a part's `startedAt` when its start goes out, not when it was asked for; `reviewer_usage` in one shape the report can add up; and the batch audits, the final review's rounds and the questions escalated to you in the findings register.
- **The app's calls** (D-87, D-100, D-104): every call on a session (`archive_session`, `clear_session`, `set_session_effort`, `set_session_model`, `stop_session`) carries in `session`, from the first one, the label `get_session` gives (from 0.6.1: without it the app denied every archive and every `clear_session`), and is repeated once with the input a denial quotes; each failed archive leaves a row; a session the app refuses as in use (live work, or open on screen) is not tried again until a close in your turn, and otherwise is yours to archive from the sidebar; a start's `background` holds at least 80 characters, and a start refused on its arguments is retried once before the card; a Terminal tab is closed by whoever opened it.
- **The implementer, the reviewer and the rounds** (D-88): something out of scope or a limit is a question, never a note; two more shell forms (an exit code, a wait); gates in series, each with a results folder of its own; `needs: coordinator` for what auto mode denies a session; the review rounds a Critic round opens count apart, up to `criticRoundLimit` (the reserved round is gone); each new assertion broken once before the audit.
- **Pauses, questions and delegations** (D-89): `plan-pause` lets the plan's pauses with no step of yours go on by themselves; `standingDelegations` in the profile; a question in several parts answered in the parts the plan settles, the rest asked; a 🟠 that comes back asked once; what a wait left open checked before saying «ready»; `baton:worker`, which does a pause's work outside the chat's context; the open questions as buttons before the launch.
- **The plan's options, pinned versions and the stack** (D-90): `reviewRounds=`, `criticRounds=` and `snapshot=` in the plan's `baton:` line; a tool at `@latest` in a gate or hook listed before your yes, in a sixth list of the sheet review; the machine check's `stack`, the containers that must be up before a part.
- **A review on an exact model** (D-91): a reviewer or Critic row with a model's full id runs by `claude -p`, waited for in the part's turn and checked by `scripts/cli-review.mjs`.
- **Sessions opened ahead** (D-92): `openAhead`, off by default then (from 0.8, 4, D-114), a bet until the app's probe S4 is measured ("Limits of the app").
- **The delivery** (D-93): each repo runs its own gates; `localCi` replicates your CI on this machine after publishing when the pull request's checks did not run; the pull request bodies carry what only the delivery knows (the sibling links, the snapshot).
- **The close with QA, as a phase** (D-94): `closing` runs, in order, `freshReviewPerRepo`, `userReview`, `clientTests`, `qaMatrix`, `qaRound2` and `shortReport`, in `state.closing.steps`; a failed step becomes a `FIX-<n>` part the close waits for.
- **Exclusive resources** (D-95): the profile's `resources`, a part's `**Uses:**` line, and `state.locks`, written by the script: a part takes them at its start and releases them at its `done`, and lends them to the pause worker at a pause inside it.

### Results of the 0.5 round

The lab of 0.3 and 0.4 (three repos, local bare remotes, a stand-in `gh`, a `claude -p` coordinator on Sonnet high with the app's session tools stubbed, real `claude -p` sessions for the parts), with 0.5's skills (D-96, `probes-11.md` in the plan's run folder). The profile had `openAhead: 1`, a standing `plan-pause`, `resources: { "docker-stack": "exclusive" }`, `closing: ["userReview"]` and gates per repo; the plan delivered by `pr`.

| Part | Model | What it exercised |
|---|---|---|
| A · `count()` (backend) | Haiku medium | holds `docker-stack`; its pause with no step of yours went on by itself, the pause worker running the check on the lent stack; its session archived at the first call |
| B · `remove(id, file)` (backend) | Sonnet medium | its session opened ahead at the launch, started by a message; a question in two parts, one answered from the plan, the other asked |
| C · the total line (frontend) | Haiku medium, reviewer `claude-haiku-5-5` low | its review run by `claude -p` on the exact model |
| D · the README (root) | Sonnet medium | the final review, one batch per repo with that repo's gate; three pull requests; the close's `userReview` |

- **Your presses:** 5 a run in the app needs: the command, the change, the yes, the answer to B, and «nada que cambiar» at `userReview`. The lab's own `gh` fault cost one more.
- **Wakes:** 8. **Starts:** 4. **Messages to sessions:** 4.
- **Cost:** 6.08 USD (see "Cost, and which model where").
- **One fault found and fixed** (D-96): a review run by `claude -p` had a bare `git -C frontend status` denied, since a rule `Bash(git -C * status *)` needs something after `status`, and then ran no gate. The allow list now has a rule for each bare read, and the reviewer runs its gates whatever a read was refused.

**Not seen live.** The app was a stub, so none of this has been seen in the app:
- a session opened ahead waiting for hours and woken by an automated turn's message (probe S4);
- `archive_session`'s answer, `start_session` from an event turn, and how the app counts `send_message` in its quota;
- a real `gh` and `bind_pr`;
- a pause worker's Terminal tab.

The round's plan did not reach these:
- a pool's item, and a holder left behind;
- a close step that fails and its `FIX-<n>`, `clientTests`, `qaMatrix`, `qaRound2`, `shortReport`;
- `localCi`, and a pull request body with sibling links;
- a 🟠 that comes back, `needs: coordinator`, a Critic on an exact model;
- the machine check's `stack`, and `snapshot=`;
- the reviewer's fix above, which the round's plugin did not carry yet.

The CLI probes of each part (D-86 to D-95) cover most of them with stubs.

## 0.3.1

A release of fixes for what broke in real use of 0.3 (the MSG runs analysed in `docs/analysis/fase4a.es.md`). Each change has its entry in [`docs/DECISIONS.md`](docs/DECISIONS.md), D-71 to D-76.

**What changes:**
- **A run folder the sessions can write** (D-72). Runs live in the profile's `runsDir`, `.baton/runs` by default, outside `.claude/`, where a session the app starts may not write. The first part's first step is a write check. A file the app put in its notes folder instead is taken from there, and the chat says so.
- **Starting sessions** (D-72). The chat leaves `cwd` out when it is its own folder, passes the native path otherwise, and retries once without it. The table marks a row whose effort is above the chat's (from 0.6, D-97, in a note under the table), a card's session is found by its title too, and a dry run's table can be approved.
- **The state is written by a script** (D-73): `scripts/state.mjs` applies each event, validates the whole state and writes it, so `state.json` is never edited by hand. Node 18 or later is now required. The approval is written first and alone, and each part keeps two counters, the actual model next to the approved one, and its times.
- **Results and findings** (D-74). Each turn of a session keeps its own result file, so the `done` is never overwritten. `scripts/findings.mjs` logs every review and Critic finding and counts the categories repeated across plans. The report's decisions table leaves out the `obs:` rows, and reviews are saved by copy with the hash checked.
- **Quiet events and a watchdog** (D-75). A turn end after a part's `done`, or with its reviewer still out, costs no reads. Every event reconciles with the app's list of sessions. A part stopped without a result gets one «continue» and is then escalated. No backup wake is scheduled.
- **Review, delivery and close** (D-76):
  - a Critic FAIL after the last review round gets a reserved review round and Critic round, with no replan, and review and Critic rounds are counted apart;
  - a refused `bind_pr` never stops a delivery, and an `archive_session` that fails on its arguments is retried once;
  - the close pulls each base with `--ff-only` and accepts, without asking, a root gitlink a merge commit left one commit behind with the same tree;
  - the shell rule forbids writing files through the shell, and from 0.6: Commands that only read may be chained with `&&`, `||` or `;`, piped into one another (`git log --oneline | head -20`) and run after a `cd <path> &&` (`cd <path> && git grep -n <text>`) (D-98); a command with an effect runs alone in its call, with no `cd` in front of it and no pipe after it. From 0.6.1 a reviewer reads git in another folder with `git -C <path>`, since a round run by `claude -p` is denied a `cd` there joined to `git`, and runs a gate that holds an expansion with no `cd` in its line (D-104, D-110);
  - each hook says the shell it runs from (`shell`: `pwsh` or `bash`).

**Not yet seen live.** 0.3.1 was built by a plan that baton 0.3.0 ran, so no coordinator ran 0.3.1's skills until the 0.4 round, from the CLI with the app's tools stubbed (below). That round saw:
- starts in event turns with `cwd` left out;
- the reconciling with `list_sessions` at the parts' events (the two final-review events skipped it, D-85);
- the watchdog's single «continue».

The 0.5 round saw a quiet wake (a session opened ahead ending its waiting turn) and `archive_session` called once per part. Still not seen:
- the write check refused, and a file taken from the app's notes folder;
- a late Critic FAIL under the new rule;
- `bind_pr` refused with the delivery going on (the 0.5 round's chat had no `bind_pr`, and delivered all the same), and `archive_session` retried;
- the close's pull and gitlink check;
- a hook run from `pwsh`.

The app probes S3 to S6 were not run (D-71), so the effort warning stays and no backup wake is scheduled.

## What 0.4 adds

Quality of what is delivered, and the app's limits seen in real use (`docs/analysis/fase4a.es.md`, 75 proposals). Each change has its entry in [`docs/DECISIONS.md`](docs/DECISIONS.md), D-77 to D-85.

- **Reviews that apply the repo's rules and show it** (D-77):
  - every review and Critic round opens with an inventory, one row per file of the part's diff with a fact quoted at HEAD, which the chat counts with `scripts/batches.mjs` before it takes a part as done;
  - the reviewer loads the repos' review skills, checks a rule over its whole glob, makes a personal-data pass and declares its commands;
  - a Critic FAIL needs a P1 or P2, and with P3s alone it is a PASS with notes.
- **The final review of each pull request, and the delivery's size** (D-78):
  - before anything is published, the last part's session reviews each repo's whole pull request in batches, and a 🟠 blocks;
  - `scripts/delivery.mjs` asks you when the delivery grew past `sizeAlert` or the plan's `scope=`, and stops on an e-mail address outside `testDomains`.
- **Honest gates** (D-79): tests skipped on a variable or a category count as not run, never green; a gate may say what it needs (`requiresEnv`) and which one is your CI (`ci`), which runs before every delivery that publishes; a red the run caused is never a deviation.
- **Corrections after the delivery** (D-80): «he visto esto en la PR: …» reopens the run as a `FIX-<n>` part, and `/baton:run --addendum` adds a sheet's parts, both on the same branch and pull requests.
- **Starts** (D-81): when the app will not start a session, a card, then a live session of the run, then you (from 0.8, D-114, a live session or a subagent of the chat, and a card only without that row). Sessions opened ahead came with 0.5 (`openAhead`).
- **The machine and the usage limit** (D-82): a machine check before Docker and E2E parts, the usage limit as a pause with its reset time, and sessions archived by default.
- **The sheet before the launch** (D-83): what you must have, what you will do, assumptions with their evidence and open questions answered with the yes, before you approve; `(prep)` pauses that ask one step at a time.
- **Models, the explorer and the trace** (D-84): Fable and Haiku's tier in the weights, closing parts and Critics on Opus, implementers at `medium` with `baton:explorer` on Haiku for lookups, `events.jsonl` with a line per event, and the cost per role in the report. (History: from 0.6, D-97, each row is recommended for its part's work.)

### Results of the 0.4 round

The round used the same lab as 0.3: three repos with local bare remotes, a stand-in `gh`, a `claude -p` coordinator with the app's session tools stubbed, and real `claude -p` sessions for the parts (D-85, `probes-15.md` in the plan's run folder). The plan had four parts and delivered by `pr` with `scope=backend:1,frontend:2,root:1`.

| Part | Model | What it exercised |
|---|---|---|
| A · `count()` | Haiku medium | an inventory that held; its session archived once B's started |
| B · `remove(id)` | Sonnet medium | a review without its inventory (taken out by the lab) sent back, then a round that held |
| C · the total line | Haiku medium, Critic Sonnet high | the start refused in an event turn, its card clicked; an inventory with wrong lines sent back; a Critic PASS with one P3 |
| D · the README | Sonnet medium | killed mid-turn, then «continue» once at your next word; the final review of three pull requests; the size alert |
| FIX-1 · «Hay 1 nota» | Haiku medium, Critic Sonnet high | «he visto esto en la PR…»: a review NO, its fix and an OK; a question escalated; the redelivery to the same pull request |

- **Your presses:** 7 a run in the app needs: the command, the change, the yes, «¿cómo va?», «Publish it», the PR remark and one answer. The lab's own write refusal cost three more relaunches.
- **Wakes per part:** A 1, B 2, C 2, D 2, FIX-1 3.
- **Starts:** 4 started, 1 refused, 1 card clicked. Messages to sessions: 6.
- **Cost:** 9.78 USD (see "Cost, and which model where").
- **Two faults found and fixed** (D-85):
  - a redelivery's final review wrote over the first one's files;
  - a reviewer quoted a line with backticks of its own in a way the check could not read.

**Not seen live** (as of 0.4; the 0.5 round's list adds to it). The app was a stub, so none of this has been seen in the app:
- its refusal texts, and a card keeping its model and effort;
- a card's session waking the chat by itself;
- the 8 and 9 limits;
- `stop_session` on a running turn;
- a real `gh` and `bind_pr`;
- what archiving frees.

The round's plan did not reach these:
- the chain past the card (a live session, your question, the subagent's yes) and Remote Control's `create_session`;
- the watchdog's escalation after a second stop;
- the machine check and the usage-limit pause;
- a `(prep)` pause, open questions, `--addendum`;
- a `ci` gate with conditional tests;
- the explorer.

The CLI probes of each part (D-77 to D-84) cover most of them with stubs.

## Results of the 0.3 round

One plan of four parts in a three-repo lab (root, backend and frontend as repos of their own, local bare remotes, a stand-in `gh`). The coordinator was a `claude -p` chat with the app's session tools replaced by a stub. Each part's session was a real `claude -p` session, run with the prompt the coordinator gave the stub's `start_session` and resumed with each message it wrote.

| Part | Model | Turns | What it exercised |
|---|---|---|---|
| A · `count()` | Haiku medium | 1 | reviewed OK in round 1; checked by the chat |
| B · `add()` and clean data | Sonnet medium | 2 | the pause before B.2, decided under the delegation given with the yes |
| C · the total on the page | Sonnet medium | 2 | a question only you could answer (UI text), escalated and forwarded verbatim |
| D · the README | Haiku medium | 2 | «para» while at work; its `done` arrived during the pause, and the queued pausa came after |

- **Your presses:** 6. The command, a change with the yes («…A y D en Haiku; autorizo el borrado…»), the plain yes, the answer for C, «para» and «continúa».
- **Wakes per part:** A 1, B 2, C 2, D 2.
- **Starts:** four sessions started; no start was refused, and no card was needed.
- **Delivery,** on «continúa»: backend PR #1, frontend PR #2 and root PR #3, in that order, each checked against its branch.

**Still open**, because the round could not show them with a stubbed app:
- whether a session start counts in the app's 10-message quota (baton counts it);
- whether a card keeps the model and effort it was proposed with (baton checks them at its first event);
- whether a compaction or the tenth wake-up breaks the chain of automated turns.

**Not seen live** (in the app), as of 0.3; the current list is the 0.5 round's, above:
- a start inside a chain of events, a refused start and its card clicked, and an effort raised by an event;
- the message and wake limits reached;
- a session stopped mid-turn with `stop_session`, a session gone at «continúa», and a session archived;
- a real `gh`, and a real `entrega` by a session's `deliver` hook;
- a delegation taken back, a profile's `allow` and `alwaysAsk`, and a `merge` under a delegated `publish`;
- `--adapt`'s questions answered by a person, a launch from a map, and its hash check at the launch.

The CLI probes of each part (`docs/DECISIONS.md`, D-58 to D-69) cover them with stubs.

## Results of the 0.2 tests

Two plans in a throwaway repo (Opus chat, Haiku/low and Opus implementers, Sonnet reviewer).
- **t1:** 2 parts and 2 presses. It saw a retry, a replan after a NO review, `humanBeforePublish` and a local `merge`.
- **t2:** 11 parts and 3 presses. It saw a second replan, a rule proposed from a finding repeated across plans, and two lost wake-ups picked up with "sigue".

v0.1's five plans cost 1.6 to 4.2 USD each.

## Files

- **In your checkout,** `.baton/runs/<run>/` (the profile's `runsDir`; a session that the app starts may not write under `.claude/`, so runs left `.claude/runs/` in 0.3.1, where earlier runs stay and are still read): `state.json`, `events.jsonl` (the trace, a line per event, from 0.4), `decisions.md`, `report.md`, and at the end a copy of the sessions' files.
  - `.baton/runs/findings.jsonl` collects review and Critic findings across plans, one line each with its round's time, written by `node scripts/findings.mjs log`; `findings.mjs repeated` finds the categories in two or more plans, and each becomes a proposed rule in the report.
  - `.baton/runs/spend.jsonl` holds what each run cost, a line a run, written with its report (0.8, D-115). The next table's estimate comes from it.
  - `.baton/runs/_maps/` holds `--adapt`'s maps.
- **The sessions' folder** is the plan's worktree with `workspace: worktree`, and the run folder itself with `checkout`. It holds `brief.md` (one for the whole plan), `settled.md`, `result-<part>.md` (the part's `done`), `result-<part>-deliver.md`, `-close.md` and `-after-merge.md` (later turns of that session, each in its own file), `inbox-<part>.md` (what the chat wrote to a session at work, D-116), `subagent-rules.md` (the rules of a part done in a subagent, D-114), `review-<part>-r<n>.md`, `critic-<part>-r<n>.md`, `pause-<part>.md`, for a round run by `claude -p` its `.prompt.txt`, `.json`, `.err` and `.done` (D-91) and, for a part that audits by batches, one `batches-<part>-r<n>.json` per round (written by `node scripts/batches.mjs split`). A reopened run (0.4, D-80) appends its `FIX-<n>` and addendum parts to `brief.md`, under "Parts added after the delivery", and keeps each addendum's sheet as `addendum-<k>.md`; their files carry their ids (`result-FIX-1.md`).
- **Every review opens with an inventory** (from 0.4, D-77): one row per file of the part's diff, with a fact quoted from that file at HEAD. The chat runs `node scripts/batches.mjs inventory` on the last round before it takes a part as done: it counts the rows itself, looks for the reviewer row's skills, and reads two rows at random. From 0.6 (D-98), a closing part may write its repetitions' results down after its last round without another one: its result names each such file and its source in `annotations:` and the HEAD the round read in `reviewedHead:`. The chat then runs the inventory with `--after <reviewedHead>`, which fails when another file changed, and checks that each annotated file records results and that each figure matches its source.
- **The final review of the pull request** (from 0.4, D-78): before a delivery that publishes (`pr`, `merge` or a `deliver` hook), the last part's session reviews each repo's whole pull request in batches, one fresh auditor per batch with the repo's review skills, and fixes what they find: a P1 or P2 (🟠) blocks and opens a second round on those files alone; a P3 (🟡) is fixed once and opens nothing; 🟠 still open after two rounds come to you. Its files are `batches-final-<repo>-r<n>.json`, `final-<repo>-r<n>-b<k>.md` and `result-<part>-final.md`; the final review of a redelivery, run by a part added after the delivery, puts that part after the repo (`final-<repo>-FIX-1-r1-b1.md`), so the first one's files stay (D-85).
- **Before publishing** (from 0.4, D-78), `node scripts/delivery.mjs` measures each repo's delivery (files and lines, split into code, tests, detectors and baseline, docs) and asks you, with a push, when it grew past `sizeAlert`; and it stops the delivery on an e-mail address outside `testDomains` in what the delivery adds. An address that a later commit removed stays in the history: the report then recommends a squash merge, and baton does not merge those commits itself.
- `/.claude/worktrees/` and `/.baton/runs/` (the `runsDir`) are added to `.git/info/exclude`. The profile is the repo's to commit or not.
- **`state.json`** is written only by `node scripts/state.mjs apply <state.json> <event>`: the chat says what happened (a part done, a session started, a word of yours) and the script writes it, with the time from the clock and a check of the whole state before each write (D-73). `node scripts/state.mjs validate <state.json>` checks a state by hand.
- **`prompts/model-data.md`** (from 0.7, D-108), in the plugin, holds the figures behind the model table: each model's id, price, weight and cost by effort, with the source and the date of each. A test fails when `prompts/models.md` or `scripts/usage.mjs` says something else.
- **`scripts/limit.mjs`** (from 0.7, D-107), in the plugin, says from a session's transcript and its result whether your usage limit stopped it, when it resets, and what the run does about it. Of the transcript it prints only the app's own message.
- **`scripts/report.mjs`** (from 0.7, D-111), in the plugin, rebuilds four sections of a run's `report.md` from its files and the sessions' transcripts, and leaves the rest as it is, but for the paths of your machine. It also says which commits the report cites that are not on their branch.
- **`scripts/clean.mjs`** (from 0.7, D-111), in the plugin, writes the paths of your machine relative to the checkout, or with `~`, in each body and comment before it goes to GitHub.
- **`scripts/memory.mjs`** (from 0.8, D-114), in the plugin, says how many more sessions fit, by the memory that can still be reserved and not by the free RAM.
- **`scripts/spend.mjs`** (from 0.8, D-115), in the plugin, estimates what a table takes of your week, writes the lines you read about it, and looks at the counter before each part. Its figures are in `prompts/model-data.md`, "The week's limit".
- **`decisions.md`** is written only by `node scripts/decisions.mjs add` (from 0.5, D-86), one row at a time with the clock's time, never with Write or Edit.
- **Windows:** the scripts read the event or the row and write the state and the log as UTF-8. The chat passes the event through a Bash heredoc, PowerShell 7's pipe (UTF-8) or a file written with Write; Windows PowerShell 5.1's pipe is not UTF-8. baton's other files are written with Write and Edit only, which keep them UTF-8: a shell redirection can leave cp1252 bytes, as seen in two probes, and the next `json.load` then fails. `docs/DESIGN.es.md` has the details and the shape of `state.paused`.

## Limits of the app

Seen in real use (`docs/analysis/fase4a.es.md`, F6 and F13), and what baton does about each (from 0.4, D-81):

- **Remote Control.** A chat you drive through Remote Control was refused both `start_session` and cards (`fase4a`, 05-11, and a demo on 02-11; `r0-kit-ia` and `r1-kit-ia`, from automated turns). The card's refusal does not come as an error: the app answers «Nothing was proposed…», and baton takes it as a refusal (0.6.1, D-103). Another Remote Control coordinator had no `start_session` at all but a `create_session` tool, which started its three parts (`post4c-idem`); baton uses that tool when it is all the chat has. A session started that way does not wake the chat at its turn ends, so its prompt asks it to send the first lines of its result to the chat at each turn end; when that cannot be asked, baton says so with a push, and «sigue» picks the part up. When nothing starts, baton sends the part to a live session of the run that it started, the one of the part just done, set to the part's approved model and effort, as a `per-plan` run would; a session it cannot lower to the row does not take it. With no such session, the part goes on in a background subagent of the chat, which your yes includes from 0.8 (`subagent-implementer`, D-114). Only if you took that row out does it ask you, with a push: start it from the desktop app, or say yes to the subagent.
- **Turns opened by another session.** A turn of the chat opened by another session's message (not its turn end), by the end of a background task or by a subagent cannot start a session either. The order is then (D-114): `start_session`, only with the chat at the part's effort; a live session of the run at the part's row; and, as your yes includes it (`subagent-implementer`), a subagent of the chat, in the background, which does what the session would, its reviews too, while the chat goes on attending you. It has no window of its own: «¿cómo va?» says since when it works, and a «para» reaches it once the call it is on returns. Without that row, a live session below the row, a card you click, and your answer last. A card that starts outside the plan's folder writes a `.write-check` first, so a folder the session cannot write stops the part at once.
- **Seen live in the 0.6 run** (this plan's own run, with 0.5.0 installed; `docs/probes/0.6-app-results.md`, «Seen live in the 0.6 run»):
  - from the person's turn, a start with the worktree as `cwd` written with `\` passed;
  - from an automated turn, the same start was refused: «Nothing started: that folder is a worktree or lies inside a folder this session works in…». The retry without `cwd` started a session in the checkout, and the app then refused that session's writes into the worktree («Do not write to other sessions' worktrees from this session»). So in a worktree run, every later part went by message to the live session of the part before (D-81 step 3): four times, each delivered;
  - a part sent that way runs at most at the chat's own effort;
  - the first `archive_session`, with `session` set to the id, was denied because the app's hook changed it to the session's label. Repeated with the label, it was refused for live work: most likely a background task the session had left running, not its Remote Control link, as first thought (D-104). 0.6.0 sent the first call without `session` (D-100), which the app denied too; from 0.6.1 it carries the label.
- **The effort of a part above the chat's** (D-104). The app asks you to approve each raise of a session above the chat's own effort, and the run waited for you: 1 h 12, 6 h 52 and 8 h 09 the longest in MSG's runs. From 0.8 (D-113) baton raises the chat itself, once, with your yes, and every session then starts at its row: one click, none if you raise it first in the selector, and none is asked when your yes says you are leaving. After that, no session is raised unless you say «raise <part>», which your next message brings as an offer, once (again if the part's session is replaced, its row goes up, or you asked for it as you left). Without it the part runs at the chat's effort. Not measured: that a session started in the same turn as the raise takes the new level. If the chat's effort drops during the run, the next start says which parts it leaves below their rows.
- **What counts as activity of a session** (D-109). `set_session_model` moves the session's `lastActivityAt` (two of two in `correctivo-gen`); `set_session_effort` does not (six of six). baton reads that time to tell whether a session took a message, so each of its routes that changes a model sends the message after it.
- **The label of a session** (D-104). The app checks which session a call names, and denied every archive and every `clear_session` that did not carry its label. baton reads the label in the same turn and sends it from the first call.
- **A long skill after a compaction** (D-104, D-112). When the app compacts the chat, it gives back each skill's text cut at 60,000 characters (20,000 until 2026-12-10), also with several skills in the chat. `/baton:event` fits in that since 0.7 (D-107); the files beside it do not come back, so baton reads again those the next event asks for, and the script's reminders say what is owed (D-103). **A skill loaded since the last compaction may not come back when the app restarted in between**, or an older copy may come in its place (seen up to 2.1.345; the 0.7 round's one, on 2.1.354, came back): baton loads it again when it is missing. When an old copy came, its script sees that the run is of a later version, writes nothing, and tells the chat to load the skill again (0.7, D-112). A copy of 0.6 or before cannot see it. From 0.8 a run sees by itself that a later version is installed, and loads it (D-114); a copy of before does not, until the new skill is loaded: "Upgrading" says what to say, and the sign of a miss.
- **A card at night** (B6). Each part after the first starts from an automated turn, and the app may refuse that start; until 0.7 that could leave a card waiting for your click for hours. From 0.8 (D-114) the parts opened ahead start with a message, and one with no session goes to a live session or to a subagent of the chat, with no card, unless you took `subagent-implementer` out of your yes.
- **Sessions opened ahead** (`openAhead`, 0.5, D-92; 4 without the key from 0.8, D-114). In your turns, where the app lets a chat start them, baton opens some of the later parts' sessions, and each part then starts with a message, which an automated turn may send. Each holds 0.5 to 1 GB of memory while it waits (D-82) and wakes the chat once when it is opened. Once in the turn that opens them, baton reads how much memory can still be reserved, and as many are opened as that says, at most `openAhead` (`scripts/memory.mjs`; on macOS it is not read, and nothing limits it); it stops at the first the app refuses. A launch that waits for the week's reset opens them too, the first part's among them, in the turn of your yes: the turn that takes the run up could open none. What is not measured (probe S4, `docs/probes/0.6-app-results.md`): whether such a session expires or stops answering after hours. One that no longer answers, or that another chat opened, is stopped, and its part starts as one with none.
- **The account's usage limit** (D-82). When the limit is reached with your credits off, every session of the run stops until the reset the app names; with them on, what is at work goes on and is charged ("Cost, and which model where"). baton takes the stop as a pause with that time, never as a failure: the part's session says so in its result (or baton finds it in the session's transcript, with `scripts/limit.mjs` from 0.7, D-107), the run is `paused` with `resumeAt`, and a push tells you when. Without the row `usage-limit-wake`, nothing wakes the chat at the reset, so say «continúa» after it. With it (0.6, D-99; in your yes from 0.8, D-113), the chat schedules one wake 5 minutes after the reset and resumes the run itself; a stop, a pause, or your word to go on before it or not to go on alone cancels it (`CronDelete`; the week's stays when you only go on, D-115), and the state says so. The wake lives only while the app runs: after a restart, any word of yours sets it again, or say «continúa» once the reset is past. With no reset time known, nothing is scheduled. When the reset is already past by the time baton sees the limit, it pauses nothing and the part goes on; and a run paused for the limit goes on when the app itself continues the chat. A pause of your own only ends with your word, and a question you have not answered stays yours to answer, whatever the limit cuts. Credits used up or a spend limit, with no reset, are told to you with the app's words after one retry. **When it does not help** (D-107): a limit of your whole account (session, 5-hour, weekly) stops the coordinating chat as well, so it writes, pushes and schedules nothing. For the week's, the wake of the launch is already there (0.8, D-115). Else it helps when only a part stops: a limit of one model, with the chat on another. A part's turn that the limit cuts does not usually wake the chat either: baton sees it at its next event or your next word. After a 5-hour limit the app has often continued the stopped chats by itself, about two minutes past the reset; after a weekly one it has not. If the run stands still after a reset, say «sigue». **Fable's own limit** (D-108) stops a part's Fable row alone, which goes on with its reserve. An implementer on Fable whose coordinating chat is on Fable too has no way out of it, since both stop: launch from a chat on Opus with that part on Opus, or wait for the reset.
- **The machine has to stay awake** while a run works. Asleep, every session and the coordinating chat stop, and no push can leave to tell you.
- **Messages «queued».** The app may answer a message to a session with «queued» (7 of 77 in `fase4a`): it is not lost, but nothing in that turn shows that the session took it, and it is not read until a result after it. baton counts it as sent, notes it, and checks at the next event that the session took it; one that never opened a turn is the watchdog's stopped part, with one «continue» and then a question to you.

## Limitations

- **The launch is yours to type.** The first part starts only from your own message in the desktop app; after that, "Limits of the app" above says what happens when the app will not start a session.
- **A message the app refuses.** The app may stop delivering a chat's messages to other sessions when it has sent many since you last wrote in it. baton puts no limit of its own since 0.8 (21 in one turn went out, D-114): when the app refuses one, a part's start goes another way, and any other message waits for a word of yours, with a push.
- **An older Claude Code may stop waking the chat.** Up to 2.1.317 (November 2026) the app woke a chat for 10 turn ends in a row without a word from you, and dropped the next. From 2.1.341 (December 2026) up to 36 in a row were seen, and baton no longer stops for them (0.7, D-112). On an older app, if the run goes quiet, «sigue» picks it up, with nothing lost: the part's result is written.
- **A model above the chat's** cannot be launched: your yes raises the chat to it, with one click (0.8, D-113), or you lower the row. Denied, the launch waits.
- **Empty worktree folders** stay on Windows while a session still uses them as its working folder. Since 0.6 (D-100) the close removes the run's with a call that refuses a folder that is not empty (`rmdir` in Bash, `[System.IO.Directory]::Delete` in PowerShell, where `rmdir` is `Remove-Item`), right after it archives the last part's session; a folder that stays is a row, and a session baton could not archive is yours to archive from the sidebar.
- **`settings.local.json` does not reach a worktree.** The repo's committed `deny` rules do apply in auto mode.
- **Permission dialogs** in a part's session are seen only in the sidebar; baton never answers them.
- **Installed from a folder** (development), the plugin runs from a cache copy that a new session does not refresh while the version stays the same: uninstall and install again after a change.

## Contributing

```bash
claude plugin validate . --strict
node --test scripts/
```

Skill frontmatter is not checked by `validate`; keep descriptions as YAML block scalars (`description: >-`). Design decisions are in [`docs/DECISIONS.md`](docs/DECISIONS.md); the design, in Spanish, in [`docs/DESIGN.es.md`](docs/DESIGN.es.md).

## License

MIT, see [LICENSE](LICENSE).
