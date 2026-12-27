# Work in subagents of this chat

Read by the coordinator from `/baton:event` when no session can be had for a part, or for the delivery or the close, and `subagent-implementer` covers it (step 3 of "When the app will not start it" in `start.md`); at each notice of such a subagent; and at the person's words, a pause or a cut while one is out. PLUGIN is the plugin folder that skill names, and its rules hold here.

A subagent cannot start a subagent of its own, so the work splits: this chat calls the implementer, each review, each Critic and each fix. **Each step is one Agent call in the background, and the turn ends** (1, D-114): in the foreground, as 0.7 made them, a part held this chat for hours and nobody was attended. The notice of its end opens the turn that decides the next step, as a session's turn end does. It is the only work this chat leaves in the background. The part after it goes down the chain again, from its first step.

## One step

**The state** holds the step under way in the part's `subagent`, `{ "id", "step", "round", "at" }`, written by the script from the event's `subagent`, and every id of the part in `subagentIds`, for its cost and for a notice that comes twice. In a phase it is `current`'s, which stays `done`. While it is there the part has its worker: no session, no card and no second subagent, which the script refuses. The part's `session` stays `{ "name", "id": null }`, or none.

1. **Before the call**, in one message with it, the STATE first: `part` and `"subagent": { "step": "<step>", "round": <n> }`, with the event's other changes. At the first step of a part or phase, after the event of its own that writes the refused start, also `trace` `"start": "subagent"` (the script sets the part's `startedAt`), `set` `status: running` (`closing` in a phase) and `waiting: null` when the run waited on that start, a push notification "Part <X> goes on inside this chat, since the app starts no session for it now. Nothing is asked of you.", and a `decisions.md` row "decided under delegation (subagent-implementer: <scope>)", or with their words when they gave it for this part. Then the Agent call, `run_in_background: true`, the model by its alias and the effort of the step's row.
2. **After it**, STATE `"subagent": { "id": "<the agent's id, as the call gave it>" }`, and the line: «Part <X>: <the step> at work in this chat». End the turn; nothing polls it.
3. **Its notice** is an event, with `trace` `"origin": "notification"` and `wake: true`. Its id says whose it is:
   - the part's `subagent.id`, or, while that is null, the id of the call this conversation shows (`"subagent": { "id" }` goes first in the STATE's list): the step ended. What it left is read, and the next step decided;
   - another of `subagentIds`: the second notice of a step decided already. The quiet writes ("Turn ends that need no reads" in `/baton:event`), with the row "quiet wake, part <X> (second notice of <step>)".

   A step that ended with nothing to decide (no new result file, no verdict): STATE `update` with `part`, `noBlock: true` and `wake: true`, whose `next` says what to send its id, as for a session (step 2 of `/baton:event`); first, whether the usage limit cut it ("After a cut" below).

A call that the app refuses is made once more; refused again, `"subagent": null` and the question of step 4 of the chain, with its words.

**A message for it** (an answer, a check that failed, a retry, a replan) goes by SendMessage to `subagent.id`, with `sent: 1`: at work it reads it between two calls, and ended it goes on from its own transcript. Its `step` and `round` stay, and its next notice is that step's. So a question of the part waits for the person as any part's does, and their answer goes there. A message for the implementer when the last step was a review or a Critic is the task of a new `fix`.

## A part, step by step

Each step's reads go in one message: `state.json`, the step's file and its time, and for each repo of the part `log --oneline <startSha>..HEAD` and `status --porcelain`; with "The review loop" of `<workerRunDir>/implementer.md` when it is not in this conversation. It is what this chat now runs, steps 1 to 8, with its limits of rounds.

- **`work`**: `subagent_type: "general-purpose"`, the implementer's row at the part's effort, with the part's start `prompt` and `background` ("The next part's session" in `start.md`), the folder's sentences, and these last ones: "You run as a subagent of the coordinating chat, which runs your reviews: do the part, commit it and do what `implementer.md` "The review loop" asks before its "The review, round by round" (the gates with their counts, each new assertion broken once), skip the rounds, and end with your result block, `status: done` with no `reviews:` line (or `question`, `blocked`, `failed`). Run every command in the foreground: the end of your turn is the end of this step." It saves `result-<X>.md`. A `done` there is not the part's yet: its time goes in `resultAt`, and round 1 of the review follows. Any other status goes by its case in step 2 of `/baton:event`.
- **`review`**, `round` n: `subagent_type: "baton:reviewer"`, with the brief's reviewer prompt filled as step 2 of "The review loop" says, on the **Reviewer** row. At its notice, its text is saved from its transcript, never written out again: `node "PLUGIN/scripts/cli-review.mjs" subagent <id> --model <the row's full id, or for an alias the id that its Model: line gives> --out "<workerRunDir>/review-<X>-r<n>.md"`, with `--effort <effort>` when the row has a full id. Exit 1 with a verdict in the notice (the row's exact model did not answer it all, say): Write it as the notice brings it, and a `decisions.md` row says which model ran (D-91, D-110); this chat runs no `claude -p`. Its cost, the `usd` it prints, goes in that round's row: `obs: review r<n> of <X>, <verdict>` with "r<n> <usd> USD" as its why (`c<n>` for a Critic, `?` with no figure).
  - `OK`: the Critic when the part has one (its `when` read as step 5 there says), else the part is decided.
  - `NO`: a `fix`, then round n+1. The rounds used up: `review rounds exhausted`, as "A question, a block or a failure" in `stops.md` says.
- **`critic`**, `round` n: the same on the **Critic** row, saved as `critic-<X>-r<n>.md`. `PASS`: the part is decided. `FAIL`: a `fix`, one more `review`, then the Critic again.
- **`fix`**, `round` of the review it answers: as `work`, its task "Fix or refute every finding of `<the review's file>` as step 4 of "The review loop" in `implementer.md` says, commit, and end with your result block, saved over `result-<X>.md`." A check of the `done` that failed is a `fix` too, that message its task.

- **`audit b<k>`**, only for a part whose audit goes by batches (step 8 there): before round 1, one batch at a time, each answer saved as a review's, in `audit-<X>-r1-b<k>.md`.

**The part is decided** at the notice of its last round, from its files, as a session's `done`: the rest of the reads of step 1 of `/baton:event`, then `done.md`, whole. `result-<X>.md` counts whether its time was decided before or not; `reviewerUsage` comes from the rounds' rows. The `done` clears `subagent`, and the next part's start goes down the chain from its first step.

## The delivery and the close

A phase with no session goes down the same chain ("A session for the close's work" in `start.md`), and step 3 there does its work in steps of `current` (D-114, which changes D-78 and D-104). Each call is a `general-purpose` on `current`'s implementer row, its prompt the one that the phase's session would have got, with the folder's sentences and "You run as a subagent of the coordinating chat. Run every command in the foreground: the end of your turn is the end of this step."; its result file is the phase's (step 1 of `/baton:event`), decided as if a session had ended.

- **`deliver`**, **`local-ci`**, **`steps <the step>`** and **`close`**: one call each, its task the phase's message whole («baton · entrega: …», «baton · local ci: …», «baton · close step: …», «baton · close: …» or «baton · after merge: …»).
- **`review`** (the final review) splits, since its auditors are subagents too. This chat runs steps 1, 2 and 5 of "The final review" in `<workerRunDir>/implementer.md`:
  1. the batches, with `batches.mjs split`, in this turn;
  2. **`audit <repo>-b<k>`**, `round` n: one auditor per batch, `baton:reviewer` on the state's `finalReview` row (round 1 on its `firstRound`, when it has one), **one at a time**: each notice saves its answer as a review's, in `final-<repo>-r<n>-b<k>.md`, checks its inventory with `batches.mjs`, and launches the next;
  3. **`fix`**, `round` n, after the last one, with findings or without: "Do steps 3, 4 and 6 of "The final review" in `implementer.md` for round <n>, whose answers are <files>: fix every 🟠 and 🟡, and these notes the parts left open: <them, or none>; run the gates it asks for, and save `result-<current>-final.md`." Without a round (`· ci gates only`), this step alone;
  4. with a 🟠 in round 1, round 2, on the files its step 5 names. A 🟠 still there after it: the `fix` leaves it, and ends with the `question` of that step; a round the person grants then runs the same way.

  Then step 0 of `deliver.md` decides the result.

What the coordinating chat does itself in a delivery or a close (a push, a pull request, a merge, the report) it does here too, in the turn that decides the step before.

## After a cut

Whoever has the step has it until the app says that it does not exist (D-114). In doubt, **the go-on message** goes to `subagent.id`: "baton · sigue: mira `git log` and the run folder for what is done, finish this step from there and end as you were told." At work, it reads it; ended or cut, it takes the step up again. `sent: 1`, and the state as it is.

- **When**: the app was closed and opened, «sigue», «continúa», the app's own continue after a limit, or the limit's scheduled wake, with the step's file no later than `subagent.at`. A later file, or a review that the `cli-review.mjs subagent` above takes, is a step whose notice was lost: it is decided, and nothing is sent.
- **`id` null**: the turn broke around the call. This conversation shows the call and its id: STATE writes it. It shows none: it never went out, and is made now.
- **The app does not know the id**, by its own words: only then does another take the step. The same step again, its STATE with `"gone": "<the app's words>"` beside `step` and `round`, and its prompt ending "Another subagent left this step half way: read `git log` and `git status` first, and go on from there." Any other error of SendMessage launches nothing: the line quotes it, and the next event sends again.
- **Another chat took the run** ("Which chat" in `resume.md`): its subagents answer only the chat that called them. Exit 3 of `cli-review.mjs subagent <id> --model <the row's id>` is one still at work there: nothing is launched, and the line says so and that «sigue», here, reads its result. Else, its file, or the step again as one the app does not know.
- **The usage limit** cut it when its notice, or `limit` in what `cli-review.mjs subagent` prints, names it («You've hit your … limit · resets …»). Fable's own: "A Fable row and its meter" in `start.md`, then the same step on the new row, after a `"subagent": null` in the same list. The account's: the pause's writes of `limit.md`, `resumeAt` the reset its words give in UTC, or null, with `subagent` as it is; what ends the pause sends the go-on message. When the limit stopped this chat too, the run is not paused: the app's continue, or «sigue», sends it.
- **«Para»** (`pause` in `/baton:status`): the same «baton · pausa: …» goes to its id, with no `stop_session`, and the part is `paused`, `subagent` kept. A step that only reads (`review`, `critic`, `audit`) gets "baton · pausa: start nothing more, and end your turn with the one line «paused»." Its notice is a result in a run `paused` (step 2 of `/baton:event`): one that ended whole is saved, and `paused.held` keeps `{ "part": "<X>", "step": "<step> r<n>" }`; no next step starts. «Continúa»: a step held is decided; `work` or `fix` gets "baton · continúa <X> desde `pause-<X>.md`"; the others, the go-on message.
- **«Stop»**: `TaskStop` with the id, and `"subagent": null` in the STATE that stops the run.

**What looks at sessions does not look at it**: "The watchdog" and "Reconciling" in `/baton:event`, and `limit.mjs`, skip a part or phase with `subagent`. At any event, or word of theirs but a report, more than an hour after `subagent.at`, that same `cli-review.mjs subagent` says whether it lives: exit 4, gone quiet, gets the go-on message.
