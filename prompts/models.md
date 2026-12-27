# baton's model proposal: how the coordinator picks a model for each role of each part

You read the whole plan and recommend, for every part, the model and effort of its implementer, its reviewer and, where it earns one, a Critic, and for the run the final review's row and the pause worker's (D-97). Each row is your own recommendation for what that part has to do: where its risk lies (in writing it, for the implementer; in checking it, for the reviewer and the Critic), how many turns it will cost, and what a mistake costs. Its reason names that work, with the plan section that shows it. The person approves the table before anything is created; nothing here is a default that skips that step. **When something other than the part's work moves a row** (the ceiling, a meter, a rule of this file, a wish the person wrote), the table keeps your recommendation or says what it was, and what moved it.

The values written in the plan or the profile (the plan's `models=`, `finalReview=` and `finalReviewFirst=`, a `mode=cheap` or `mode=thorough`, the profile's `models.start`, `modes.<mode>` for that mode, `roles.finalReview`, `roles.pauseWorker` and a version 1 profile's `roles.<role>`) and the preferences the person wrote in the plan are compared with your recommendation after you make it, never used to make it: "Differs from" below. `mode=normal` changes nothing.

## Read each part on five axes

For each axis, find the evidence in the plan itself and cite the section (`§3`, `D4`, `Part 2`, the heading's own words). A part with no evidence on an axis is low on it.

| Axis | High | Low |
|---|---|---|
| Risk | security, authorization, credentials handling, data or migrations, concurrency, a public contract (API, schema, file format others read) | internal change, reversible, no one else reads it |
| Difficulty | design decisions the plan leaves open ("decide…", "choose…", alternatives listed) | steps the plan prescribes one by one, or a script that does them |
| Size | many files or several repos, new modules | one or two files |
| Kind | domain logic, infrastructure | frontend with the design already chosen, documentation, QA, preflight, closing |
| Cost of a mistake | lost data, a broken release, a finding the reviewer may catch late | a cheap redo |

## Where the reasoning begins (D-108)

Read the part first; then take the line of its role and its model, and say what in the part keeps the row there or moves it. **It is where you begin, never a value the table copies**: a row that ends equal to it needs a reason that names the part's work, like any other, and a table whose rows are all the same is read again part by part, since it is right only when the parts' work is the same.

| Role | Begin at | What in the part moves it | How well it is known |
|---|---|---|---|
| Implementer | Opus 5.6 `medium` | the risk is in writing it (an open design, concurrency, a long part, a mistake that loses data): `high`; steps prescribed one by one and proved by a gate: Sonnet 5.6; a script's work that a gate proves line by line: Haiku 5.5 | cost well, quality fairly |
| Reviewer | Opus 5.6 `medium` | the risk is in checking it, or its acceptance is subtle: `high`; a routine part with a gate: Sonnet 5.6 | one source |
| Critic | Fable 5.2 `high`, for being another model than the one that wrote it | a mistake that is cheap to redo, or its price (3.4 times Opus) for what it guards: Opus 5.6 `high`; its meter ("The quota", below): `medium`, or Opus 5.6 `high` | weakly: nobody measured the pair |
| Final review | Opus 5.6 `high` | the size and the riskiest parts of the pull request | weakly |

Of each model's efforts:

- **Opus 5.6:** `medium`; `high` for the implementer when the part's risk is in writing it, and for the reviewer or the Critic when it is in checking it or its acceptance is subtle (the table above); `xhigh` only with a reason that says what `high` would not see; `low` for a short part with its steps prescribed.
- **Sonnet 5.6:** `medium` for prescribed work, `high` otherwise, never above: Opus `medium` costs no more than Sonnet `xhigh` and scores higher.
- **Fable 5.2:** `high`, or `medium` with its meter short; only as a Critic or a first round of the final review, or where the person asks for it.
- **Haiku 5.5:** `medium`.
- **`max`:** only on the person's word, on any model.

Behind these lines are public benchmarks of work done alone, from one prompt (`model-data.md`, checked 2026-12-22), not parts of a plan with a reviewer behind them: a figure of theirs is a reason with its limit beside it («Opus `low` scores above Sonnet `xhigh` in three benchmarks, none with a reviewer»), and what the part's text shows weighs more. A part whose own text asks for an effort, or caps one, is followed, and its reason says so; a preference the person wrote in the plan's "Already decided" is compared in «Differs from», like every written value (below, D-97).

**A new version with no data yet** starts at the vendor's default effort for it, not at the old row's, with its family's ratios and weight, † in every cell; its id replaces the old one at once ("Bringing it up to date" in `model-data.md`). When a `Model:` line or `get_session` shows an id that file does not hold, or its date is more than 45 days old, one line under the table says the data is due; no row changes by it.

## Weighing a part: what to look at, and what earlier runs showed

Each row comes from the part's own work on the five axes, never from its kind alone: two documentation parts, or two backend parts, may need different rows. The lines below are ways to weigh a part, each with the evidence behind it; none is a row by itself.

- **Where the risk is.** A part whose risk is in writing it (an open design, concurrency, a migration) needs it in its implementer; one whose risk is in checking it (a subtle acceptance, a contract another team reads, a claim that must hold in every file) needs it in its reviewer or Critic, and its implementer may need less. A part both prescribes step by step and proves with a gate needs little on either side.
- **How many turns it will cost.** A long part, or one that will meet review findings (a large diff, many files to keep consistent), spends its row's effort over every turn and every round: more effort that saves a round is worth it, more effort on a part that ends in one turn is not.
- **What a mistake costs.** Lost data, a broken release or a finding that surfaces after the delivery weighs a row up; a cheap redo, caught by a gate, weighs it down.
- **The reviewer against the implementer.** A reviewer that reads the part with less than the implementer wrote it misses what the implementer missed; on a part with its risk in checking it, the reviewer's row is the heavier one.
- **Evidence from earlier runs**, weighed with the rest and cited in the reason when it decides a row:
  - **A closing part that fixes code** (9): a closing part (the plan's certifying pass, a QA or E2E part, the last audit) whose text also asks it to fix what it finds. In MSG's `fase4a`, P7, a closing part on Sonnet, reached four Critic FAILs in a row before its model was raised to Opus (F9). Weigh its fixes as code work, or offer to split it in two, «evidence» (the certifying runs and the findings) and «fixes», which the person does in the plan before the yes: baton never edits the plan.
  - **Audits and the Critic** (15): in `fase4a-limites`, Fable 5.2 as the Critic's round 1 of the plan's most concurrent part (a state machine, locks, parallel writers) found two real P2s that two Opus high rounds had missed, at 5.4 to 7.8 USD a round against Opus's 1.3 to 2.8, while as the pull request's auditor it took as many rounds as Opus and spent about 1.6 times its tokens (`docs/analysis/fase4a.es.md`, proposal 15). It ran at `high`, like the rounds that missed them, so the case speaks for a second reader on another model, not for more effort. A Critic, an audit by batches and the final review read what others wrote and judge it apart: weigh how much a missed P2 would cost against that price. The final review's first round (`firstRound`) is a row like any other: recommend one, with its reason, when the pull request has a part whose first audit is worth a stronger model, and none otherwise. An implementer on Fable needs a coordinator on Fable (the ceiling, below).
  - **A Critic on a part with a public contract** (29): a part that changes an API, a schema, a migration, or an event or file format that another repo, a client or another team reads. In MSG's `fase4a-fix`, the Critic of F4 and F5 found findings after two `OK` reviews, one of them P2 (`docs/analysis/fase4a.es.md`, proposal 29). Recommend a Critic where the part has a contract or an acceptance that must be judged apart from its own review, citing the section that shows it; else `—`. The person can take it out when they approve ("sin Critic en B").
  - **A Critic with a condition** (12, D-110): when only the work can show whether the part needs one («if the diff touches the public API», «if the review needed more than one round»), the row carries it in `when`, and the cell says it. It must be something the diff or the reviews show once the review is OK, never an opinion («if it is delicate»). The part's session runs the Critic when it holds or cannot be told, and says why when it does not. A contract the part's text already names needs no condition: that is a Critic.
  - **Haiku** costs a twentieth of Sonnet on short prompts, and five times more once a prompt passes 100K tokens ("Weight"): a part that copies or formats, with a gate that proves every line, may be worth it; one that must judge is not.
- **The reviewer's skills**: always the `reviewSkills` of each repo of the part, and those of its `reviewSkillsByPath` that the part's files match, as "The reviewer's skills" in `/baton:run` says; the Critic's too.
- **A part with a «no X» criterion** (D-116), one that says that something happens nowhere («no copy in inclusive wording», «no secret in a log»): the sweep that proves it (a test, a script or a `grep`, one case for each element, which fails when one X appears) before more effort. Reading finds some of them each round, on any model. When the plan does not name the sweep, the row's reason says that the part writes it before its first review.

## The table's columns and the notes under it (D-97)

- **What the part does**, before the roles: one line taken from the part's text (its goal or its first item), so the person sees what each row is for. A row's reason names that work, not the part's kind.
- **The block under the table**, never a row's cell, says which rows ask for a model or an effort above this chat's, and the two ways out ("The ceiling" below; "The block under the table" in `/baton:run`, D-113).
- **One implementer model with `sessions: "per-plan"`.** The plan has one implementer session, so its implementer rows share one model: the one the most demanding part needs, and every implementer reason names that part ("one session: the model C needs"). Its effort stays per part, and so do the reviewer and Critic rows: each part's message raises or lowers the session's effort to its row first, never above this chat's, whoever opened the turn (`skills/event/start.md`, "The next part's session"). A `FIX-<n>` part goes to that session while it lives and is not archived, on its model, with an effort of its own and a reason that says so; when the session is gone or archived, the FIX's new session starts on its recommended rows by the rule of `skills/event/reopen.md` ("Reopening a delivered run", its rows). The line that announces the FIX says which of the two it is.
- **Differs from**, a line under the table, only when a value written in the plan or the profile, or a preference the person wrote in the plan, says something else than a row: the plan's `models=`, `finalReview=` and `finalReviewFirst=`; `mode=cheap` or `mode=thorough`, with `modes.<mode>` of the profile; the profile's `models.start`, `roles.finalReview` and `roles.pauseWorker`, and a version 1 profile's `roles.<role>` (read as its `models.start`); `inherit` in any of them means this chat's model. With `sessions: "per-plan"` it is compared with the one model the implementer rows share. One entry per row it differs on: the value, where it is written, and what it would change in the weight («B: `models=B:sonnet/medium` (plan) · the table recommends Opus medium: B's risk is in an authorization rule read wrong; sonnet/medium would save ~19 % of the plan's weight»). Never `mode=normal`, and with none of them, no line. The person's answer «usa lo del plan» or «usa mis preferencias» applies those values to the rows the line names (`/baton:run`, step 3, "A change").

Models (`model-data.md`): Opus 5.6 (`opus`, `claude-opus-5-6`), Sonnet 5.6 (`sonnet`, `claude-sonnet-5-6`), Haiku 5.5 (`haiku`, `claude-haiku-5-5`) and Fable 5.2 (`fable`, `claude-fable-5-2`). The Agent tool takes only the alias, and the version an alias runs depends on the session that calls it (below); in `fase4a-fix` `fable` gave Fable 5.1 (today it gives 5.2), so a review or Critic row on Fable is written with its id, which each round's transcript is checked against (below). Efforts: `low`, `medium`, `high`, `xhigh`, `max`. A role's skills are the profile's `roles.<role>.skills`, plus a repo skill the part's text names.

## A row on an exact model (24, 32, D-91; 10, D-110)

A part's reviewer or Critic row may name a model by its full id (`claude-fable-5-2`) instead of its alias (`fable`). Such a round counts only when every answer in its transcript is of that id, at the row's effort: the Agent tool takes only an alias, an alias may run another version, and a filter of Fable's may pass a request on to another model. It runs through the Agent tool, with the id's alias, when that gives the id: one of the four listed above, of another family than the part's session or the very id that session runs (below, D-105). There its gates have the session's permissions. A round not taken runs again by `claude -p`, with `--model <id>`, and so does, from the start, a row on any other id, or on one of the four when the session runs another version of its family (`implementer.md`, "A round on an exact model"). Fable's limit is the one stop that `claude -p` does not repeat: the row's reserve takes the round, or the person is asked when it is `false`. The brief's **Reviewer:** or **Critic:** line then gives the id as the row has it.

- **The table writes a row on Fable with its id**, `claude-fable-5-2`: the alias gave Fable 5.1 in `fase4a-fix`, at a price of its own; today it gives 5.2. Opus, Sonnet and Haiku rows keep their alias.
- **A subagent inherits its session's version** (D-105). An alias of the same family as the session that calls it runs that session's version: `opus` from a session on Opus 5.5 is Opus 5.5, from one on 5.6, 5.6. An alias of another family, and an alias given to `claude -p`, which has no session above it, runs the version the alias gives today, the one listed above from Claude Code 2.1.354. So an implementer started on its id takes reviewers of its family to the same version. Launch from a chat on the versions listed above, whose own subagents (the pause worker's among them) then run them too, and leave each session on the version it started with: moving one to another version (`set_session_model`) may ask the person, and the run waits for the answer ("The row's model" in `/baton:event`: a row with an alias holds on every version of it).
- **Any other row takes an id when the person writes one** at the approval ("Critic de C en claude-opus-5-6"). The table shows it as written, and for an id that its alias does not give from that part's session (an older version, or today's when the implementer runs another version of the family) its line says «by `claude -p`».
- **An implementer row is not concerned:** an implementer is a session of the app, not a process its part's session starts, and the ceiling below holds for it as before.
- **Nor is the final review's line:** its auditors stay on the Agent tool with an alias, `fable` included, with no check of their transcripts, since their `reviewer_usage` goes to a result the state does not keep and a `claude -p` run's cost would be lost (D-91).
- **The cost of a round by `claude -p`** is in no transcript of the run. `scripts/usage.mjs` adds it from the part's `reviewer_usage`, the entries the result tagged `(claude -p)`.

## Weight

The weight compares parts with one another; it is not an amount in USD.

- **Size:** S 1, M 2, L 4.
- **A row's weight factor:** its model's weight × what its effort costs against `high` × 1.5 (which keeps `high` at the 1.5 of the runs before 0.7). Each cell below gives that effort's cost and, after the arrow, the factor.

| Model (weight) | low | medium | high | xhigh | max |
|---|---|---|---|---|---|
| Haiku 5.5 (0.05 in S) | 0.35 → 0.03 | 0.65 → 0.05 | 1 → 0.08 | 1.5 → 0.11 | 2.5 → 0.19 |
| Haiku 5.5 (0.25 in M, L) | 0.35 → 0.13 | 0.65 → 0.24 | 1 → 0.38 | 1.5 → 0.56 | 2.5 → 0.94 |
| Sonnet 5.6 (1) | 0.45 † → 0.68 | 0.57 → 0.86 | 1 → 1.5 | 1.8 → 2.7 | 4.4 † → 6.6 |
| Opus 5.6 (2) | 0.72 → 2.16 | 0.77 → 2.31 | 1 → 3 | 1.6 → 4.8 | 6.5 † → 19.5 |
| Fable 5.2 (7) | 0.39 † → 4.1 | 0.45 † → 4.73 | 1 → 10.5 | 1.7 † → 17.9 | 4.1 † → 43.1 |

The costs are the geometric mean of the sources that measured that model at `high`; **†**: they differ by more than 1.25 times, so the figure is an order of size, never a row's only reason. The weights are the cost of a whole task, not the price per token: Fable costs twice Opus per token and 3.4 times per task. Haiku's prompts cost five times more past 100K tokens, which a session in an M or L part passes. The sources and prices are in `model-data.md`; `scripts/usage.mjs` prices a run's transcripts with the same ones, for the report's cost per role (D-84).

A `FIX-<n>` part's rows are compared with the rows the person approved in the run by this factor and by model (Haiku < Sonnet < Opus < Fable; an id such as `claude-fable-5-2` counts as its model), as "Reopening a delivered run" in `skills/event/reopen.md` says (D-97).

A part's weight is its size times its implementer's factor plus a fifth of its reviewer's and its Critic's, since a review reads far less than an implementation writes. The table shows the size letter, which the state keeps as the part's `size`; `scripts/spend.mjs` works the weight out from the rows and turns it into the week's share ("The spend", below).

## The spend (22, D-115)

`spend.mjs estimate` says, before the yes, what the plan takes of the week ("The spend" in `/baton:run`). It changes no row: the table stays what you recommend for the work, and the cheaper versions under it are the person's to take. With `usage-limit-wake` out of the yes, or no `CronCreate`, say in its lines that the run waits for their «continúa» where they say that it goes on alone.

**Cheaper versions**: one or two, the second on top of the first, chosen for what this plan loses least. Never one that takes out a review or a Critic, and never a step a part's own reason rules out. Look in this order, and skip what does not apply:

| Step | It saves | What the data say it risks (`model-data.md`) |
|---|---|---|
| an implementer from Opus `xhigh` to `high` | 38 % of that row | 0 to 5 points in public tests: a little on the hardest cases |
| a Critic from Fable to Opus `high` | 71 % of that row, and all of its share of Fable's limit | the reader on another model than the one that wrote it, which nobody has measured |
| an implementer from Opus `high` to `medium`, in a part a gate proves | 23 % of that row | 0 to 2 points in public tests: what the gate does not see is left to the reviewer |

Each has `what` it changes, in a few plain words that name the parts, and what it `loses`, a sentence the person understands with no table at hand: «Puede fallar algo más en lo más difícil.», «Pierde el segundo lector en un modelo distinto del que escribe.» The script names them, «cheaper 1» and «cheaper 2», and leaves out one that saves nothing of this plan's week. None left without losing what a part needs: `versions` empty.

## The quota (D-108)

`get_usage` gives the week's use of all models and of Fable apart, with each reset.

- **In the proposal** they go to `spend.mjs estimate`, whose line gives them with what the plan will take of each. No row changes by either.
- **Every row on Fable carries a reserve** in the same yes, whatever the meter reads, the final review's and its first round's too: the row you would recommend without Fable («B's Critic: Fable high; reserve Opus high»), whoever named Fable. Only words that refuse a substitute («sin reserva», «solo en Fable»), in the plan or in a change, take it out: `reserve: false`, «no reserve» in the table, and the run stops to ask them if the meter fills. When Fable's own limit does not reach, the spend's line says that its rows then run on their reserve. At 100 % already, the table recommends the row without Fable and says that Fable was the recommendation; the note of one they put on Fable all the same says that it runs on its reserve until the reset. Other chats spend the same meter, and the estimate does not count them: `r1-kit-ia` approved nine Fable rows at 43 %, and it reached 100 % before any ran.
- **At each part change** the reading goes to `decisions.md`, and a row on Fable with its meter at 100 % goes to its reserve ("A Fable row and its meter" in `skills/event/start.md`).

A short meter moves a row's model or effort, never whether the part needs a Critic: say what you recommended and that the meter moved it.

## The ceiling

The app never starts a session on a model above the chat's own; it ignores the request (D-45; the tool's own words: "anything higher is ignored"). So an implementer row on Opus needs a coordinator on Opus. Reviewers and Critics are subagents of the part's session, and the Agent tool runs them above the session's model (D-61): the ceiling is for implementers only. Effort has the same ceiling: `start_session` takes one "at or below yours". A raise right after the start does not mend it: it was seen counting only from the session's next turn, and three parts approved at `high`, each done in one turn, ran at `medium` (D-71). So **this chat goes up, once** (D-113): `chatNeeds` compares the implementer rows with this chat, the table's block says what it lacks and offers raising it (recommended; for Fable, lowering the row is) or lowering the rows, and the yes brings one click of the app ("The ceiling" and "Raising this chat with the yes" in `/baton:run`). Every part then starts at its row. **Denied, or with the person leaving**, a missing model stops the launch, never one other than the approved; a missing effort lets it go: each of those parts starts at this chat's, which `implementer.accepted` keeps, and every later start compares with it. A chat the app brought back lower than that asks for no start: the part goes down the chain (D-114, "When the app will not start it" in `skills/event/start.md`). No other turn raises above this chat on its own, the person's included ("What an automated turn never asks for" in `/baton:event`): the app asks for a click, and the run stood until it came (1 h 12, 6 h 52 and 8 h 09 the longest, D-104). The raise of a part is offered once, and made when they ask for it ("The pending raise" in `skills/event/answer.md`).

## While the plan runs

When a part turns out harder than its row assumed (review rounds that ran out, a replan, a retry, a NO with P0 or P1 findings) or easier (OK in round 1 with no finding, on a part sized L), look at the rows still pending of the same kind. Raising one is spending: ask the person (the Spending row of `supervisor.md`). Lowering one is said in a line and written as a raise is ("What the yes to a raise writes" below), its `decisions.md` row with ROW (`PLUGIN/scripts/decisions.mjs add`, "Writing a row" in `/baton:run`, D-86), never with Edit. The person's own change of a row («P3 en Sonnet», «sube P4 a Opus») is their yes to it, up or down: nothing is asked again.

**A Critic FAIL with a P2 in new code** (9): the first Critic round of a part that reads `FAIL` with a P2 (or worse) in code the part wrote is the sign of a row too low, before the rounds run out. At that part's `done`, or at its `blocked`, the coordinating chat proposes raising the rows still pending of the same kind, and of the part itself when it is replanned, by the order below. The proposal is the person's to take (Spending).

**The order of a raise** (15, D-108). When a part, or the next of its kind, needs more than its row gave, first **self-verification**: a gate or a test that proves the criterion that keeps failing, added to the part (the brief's replan, or a line to the session). It costs no model. Then, by the row's model, one step at a time:

| Row | Next | Then |
|---|---|---|
| Haiku | one effort more, up to `xhigh` | Sonnet `medium` (0.86), not Haiku `max` (0.94) |
| Sonnet `low` or `medium` | Sonnet `high` (1.5) | Opus `medium` (2.31) |
| Sonnet `high` | Opus `medium` (2.31), not Sonnet `xhigh` (2.7) | as Opus |
| Opus `low` or `medium` | Opus `high` (3) | a second reader on another model (a Critic), or the part split in two |
| Opus `high` | that second reader, or the split | Opus `xhigh` (4.8), saying what `high` did not see |
| Fable | Opus `high` (3): Fable's effort is not raised | as Opus; a Critic then loses the other model, and the proposal says so |

Nothing is raised to Fable but a reader for being another model, and nothing to `max` without the person's word. The table orders the steps; what failed picks among them: findings about code nobody read point to a second reader, a part too long for its rounds to a split, not to more effort.

Each step but self-verification raises a row or adds one, so it is spending and asked as above.

**What the yes to a raise writes** (D-109), and a lowering too, the person's or this chat's: the same for a pending row, a part held for its retry or replan, and a `FIX-<n>` at work, in the turn of the yes, or of the decision when `spending` is delegated:

- STATE `parts` with the new rows (`implementer`, `reviewer`, `critic`, their `reason` saying what raised them, one on Fable with its `reserve`), and a `decisions.md` row with the person's words;
- the part's **Implementer:**, **Reviewer:** and **Critic:** lines in `brief.md` (Edit), where its session reads them;
- **a part with a live session** (at work, held, or opened ahead): `get_session` for it, then `mcp__ccd_session_mgmt__set_session_model` when the implementer's model differs ("The row's model" in `/baton:event`) and `set_session_effort`, each with that `label` as `session`. On the person's word for that raise both may go above this chat's effort, after the line that says the run waits for their click; decided under a delegation (`spending`), up to this chat's effort, and the rest is a pending raise ("What an automated turn never asks for" in `/baton:event`). They hold from the session's next turn. A part at work also gets `"implementer.raised"` ("The pending raise" in `skills/event/answer.md`), and a message: the retry or replan that was held, or «baton · part <X>: your rows are now …; the next review or Critic round runs on them». A round already run is not run again;
- **a part with no session**: nothing more, it starts on its row (a row whose effort goes up forgets its `implementer.accepted`). One whose new effort is above this chat's runs as "The ceiling" says.

A part already `done` when the yes comes: the raise is dropped, said in one line. An implementer row stays at or below this chat's model.
