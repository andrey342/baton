# baton's model proposal: how the coordinator picks a model for each role of each part

You read the whole plan and recommend, for every part, the model and effort of its implementer, its reviewer and, where it earns one, a Critic, and for the run the final review's row and the pause worker's (D-97). Each row is your own recommendation for what that part has to do: where its risk lies (in writing it, for the implementer; in checking it, for the reviewer and the Critic), how many turns it will cost, and what a mistake costs. Its reason names that work, with the plan section that shows it. The person approves the table before anything is created; nothing here is a default that skips that step.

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

## Weighing a part: what to look at, and what earlier runs showed

Each row comes from the part's own work on the five axes, never from its kind alone: two documentation parts, or two backend parts, may need different rows. The lines below are ways to weigh a part, each with the evidence behind it; none of them names a model and an effort that hold for a kind of part, and none is a row by itself.

- **Where the risk is.** A part whose risk is in writing it (an open design, concurrency, a migration) needs it in its implementer; one whose risk is in checking it (a subtle acceptance, a contract another team reads, a claim that must hold in every file) needs it in its reviewer or Critic, and its implementer may need less. A part both prescribes step by step and proves with a gate needs little on either side.
- **How many turns it will cost.** A long part, or one that will meet review findings (a large diff, many files to keep consistent), spends its row's effort over every turn and every round: more effort that saves a round is worth it, more effort on a part that ends in one turn is not.
- **What a mistake costs.** Lost data, a broken release or a finding that surfaces after the delivery weighs a row up; a cheap redo, caught by a gate, weighs it down.
- **The reviewer against the implementer.** A reviewer that reads the part with less than the implementer wrote it misses what the implementer missed; on a part with its risk in checking it, the reviewer's row is the heavier one.
- **Evidence from earlier runs**, weighed with the rest and cited in the reason when it decides a row:
  - **A closing part that fixes code** (9): a closing part (the plan's certifying pass, a QA or E2E part, the last audit) whose text also asks it to fix what it finds. In MSG's `fase4a`, P7, a closing part on Sonnet, reached four Critic FAILs in a row before its model was raised to Opus (F9). Weigh its fixes as code work, or offer to split it in two, «evidence» (the certifying runs and the findings) and «fixes», which the person does in the plan before the yes: baton never edits the plan.
  - **Audits and the Critic** (15): in `fase4a-limites`, Fable 5.2 as the Critic's round 1 of the plan's most concurrent part (a state machine, locks, parallel writers) found two real P2s that two Opus high rounds had missed, at 5.4 to 7.8 USD a round against Opus's 1.3 to 2.8, while as the pull request's auditor it took as many rounds as Opus and spent about 1.6 times its tokens (`docs/analysis/fase4a.es.md`, proposal 15). A Critic, an audit by batches and the final review read what others wrote and judge it apart: weigh how much a missed P2 would cost against that price. The final review's first round (`firstRound`) is a row like any other: recommend one, with its reason, when the pull request has a part whose first audit is worth a stronger model, and none otherwise. An implementer on Fable needs a coordinator on Fable (the ceiling, below).
  - **A Critic on a part with a public contract** (29): a part that changes an API, a schema, a migration, or an event or file format that another repo, a client or another team reads. In MSG's `fase4a-fix`, the Critic of F4 and F5 found findings after two `OK` reviews, one of them P2 (`docs/analysis/fase4a.es.md`, proposal 29). Recommend a Critic where the part has a contract or an acceptance that must be judged apart from its own review, citing the section that shows it; else `—`. The person can take it out when they approve ("sin Critic en B").
  - **Haiku** costs a twentieth of Sonnet on short prompts, and five times more once a prompt passes 100K tokens ("Weight"): a part that copies or formats, with a gate that proves every line, may be worth it; one that must judge is not.
- **The reviewer's skills**: always the `reviewSkills` of each repo of the part, as "The reviewer's skills" in `/baton:run` says; the Critic's too.
- **Effort**: what the part's work needs, any of `low`, `medium`, `high`, `xhigh` and `max`, `xhigh` and `max` included, with the reason. More when the part is long, its acceptance subtle or a mistake costly; less when its steps are prescribed and a gate proves them. A part whose own text asks for an effort, or caps one, is followed, and its reason says so; a preference the person wrote in the plan's "Already decided" is compared in «Differs from», like every written value (below, D-97).

## The table's columns and the notes under it (D-97)

- **What the part does**, before the roles: one line taken from the part's text (its goal or its first item), so the person sees what each row is for. A row's reason names that work, not the part's kind.
- **The notes under the table**, never a row's cell: the ceiling (a row on a model above this chat's, below) and the first turn's effort (a row whose effort is above this chat's, below; in a `per-plan` run a later part with such an effort runs below its row: at this chat's effort once a part before it took the session down to it or below, else at the effort the launch raised it to, since only the launch raises an effort above this chat's), each naming its rows.
- **One implementer model with `sessions: "per-plan"`.** The plan has one implementer session, so its implementer rows share one model: the one the most demanding part needs, and every implementer reason names that part ("one session: the model C needs"). Its effort stays per part, and so do the reviewer and Critic rows: each part's message raises or lowers the session's effort to its row first, never above this chat's (`/baton:event`, "The next part's session"). A `FIX-<n>` part goes to that session while it lives and is not archived, on its model, with an effort of its own and a reason that says so; when the session is gone or archived, the FIX's new session starts on its recommended rows by the rule of `/baton:event` ("Reopening a delivered run", its rows). The line that announces the FIX says which of the two it is.
- **Differs from**, a line under the table, only when a value written in the plan or the profile, or a preference the person wrote in the plan, says something else than a row: the plan's `models=`, `finalReview=` and `finalReviewFirst=`; `mode=cheap` or `mode=thorough`, with `modes.<mode>` of the profile; the profile's `models.start`, `roles.finalReview` and `roles.pauseWorker`, and a version 1 profile's `roles.<role>` (read as its `models.start`); `inherit` in any of them means this chat's model. One entry per row it differs on: the value, where it is written, and what it would change in the weight («B: `models=B:haiku/low` (plan) · the table recommends Opus high: its risk is in the migration; haiku/low would save ~40 % of the plan's weight»). Never `mode=normal`, and with none of them, no line. The person's answer «usa lo del plan» or «usa mis preferencias» applies those values to the rows the line names (`/baton:run`, step 3, "A change").

Models: Opus 5.6 (`opus`, `claude-opus-5-6`), Sonnet 5.6 (`sonnet`, `claude-sonnet-5-6`), Haiku 5.5 (`haiku`, `claude-haiku-5-5`) and Fable 5.2 (`fable`, `claude-fable-5-2`). The Agent tool takes only the alias, and the version an alias runs depends on the session that calls it (below); in `fase4a-fix` `fable` gave Fable 5.1 (today it gives 5.2), so a review or Critic row on Fable is written with its id and runs by `claude -p` (below). Efforts: `low`, `medium`, `high`, `xhigh`, `max`. A role's skills are the profile's `roles.<role>.skills`, plus a repo skill the part's text names.

## A row on an exact model (24, 32, D-91)

A part's reviewer or Critic row may name a model by its full id (`claude-fable-5-2`) instead of its alias (`fable`). Such a row runs by `claude -p` in the part's session, with `--model <id>` and `--effort <effort>` (`implementer.md`, "A round on an exact model"), because the Agent tool takes only an alias and an alias may run another version. The brief's **Reviewer:** or **Critic:** line then gives the id as the row has it.

- **The table writes a row on Fable with its id**, `claude-fable-5-2`: the alias gave Fable 5.1 in `fase4a-fix`, at a price of its own; today it gives 5.2. Opus, Sonnet and Haiku rows keep their alias.
- **A subagent inherits its session's version** (D-105). An alias of the same family as the session that calls it runs that session's version: `opus` from a session on Opus 5.5 is Opus 5.5, from one on 5.6, 5.6. An alias of another family, and an alias given to `claude -p`, which has no session above it, runs the version the alias gives today, the one listed above from Claude Code 2.1.354. So an implementer started on its id takes reviewers of its family to the same version. Launch from a chat on the versions listed above, whose own subagents (the pause worker's among them) then run them too, and leave each session on the version it started with: moving one to another version (`set_session_model`) may ask the person, and the run waits for the answer ("The row's model" in `/baton:event`: a row with an alias holds on every version of it).
- **Any other row takes an id when the person writes one** at the approval ("Critic de C en claude-opus-5-6"). The table shows it as written, and its line says «by `claude -p`».
- **An implementer row is not concerned:** an implementer is a session of the app, not a process its part's session starts, and the ceiling below holds for it as before.
- **Nor is the final review's line:** its auditors stay on the Agent tool with an alias, `fable` included, since their `reviewer_usage` goes to a result the state does not keep and a `claude -p` run's cost would be lost (D-91).
- **The cost of such a round** is in no transcript of the run. `scripts/usage.mjs` adds it from the part's `reviewer_usage`, the entries the result tagged `(claude -p)`.

## Weight

The weight compares parts with one another; it is not an amount in USD.

- Size: S 1, M 2, L 4.
- Model, from the official price per million input/output tokens (Anthropic's *Pricing* page, read 2026-12-22): Opus 5.6 $4/$20, Sonnet 5.6 $2/$10, Haiku 5.5 $0.10/$0.50, Fable 5.2 $8/$40 (its cache read $0.20, like Opus's). So: Opus 2, Sonnet 1, Fable 4, and Haiku 0.05 in parts sized S and 0.25 in parts sized M or L. Haiku 5.5 costs $0.50/$2.50, five times more, once a request's prompt passes 100K tokens, and a session in an M or L part passes it.
- Effort, baton's own estimate of tokens spent, not a price: low 0.5, medium 1, high 1.5, xhigh 2, max 3.

`scripts/usage.mjs` prices a run's transcripts with these same prices, for the report's cost per role (D-84).

**A row's weight factor** is its model's factor times its effort's (Opus `medium` 2 × 1 = 2, Sonnet `max` 1 × 3 = 3); Haiku's is the one of the part's size. A `FIX-<n>` part's rows are compared with the rows the person approved in the run by this factor and by model (Haiku < Sonnet < Opus < Fable; an id such as `claude-fable-5-2` counts as its model), as "Reopening a delivered run" in `/baton:event` says (D-97).

A part's weight is its size times the implementer's model and effort factors; the reviewer and Critic add a fifth of theirs each, since a review reads far less than an implementation writes. The table shows the size letter; the line under it says which parts carry most of the plan's weight, and what lowering the heaviest one would save, in per cent of the total.

## The ceiling

The app never starts a session on a model above the chat's own; it ignores the request (D-45; the tool's own words: "anything higher is ignored"). So an implementer row on Opus needs a coordinator on Opus. Reviewers and Critics are subagents of the part's session, and the Agent tool runs them above the session's model (D-61): the ceiling is for implementers only. When a row is above this chat's model, the note under the table names it, as does its "Coordinator" line, and offers two ways out: run `/baton:run` again from a chat on that model, or lower the row. Never launch with a model other than the approved one. Effort has a ceiling of its own: `start_session` takes an effort "at or below yours", so a session whose row asks for more effort than this chat runs at starts at this chat's and is raised right after with `set_session_effort` (baton 0.3's own run: a coordinator at `high` raised its implementer to `xhigh`, which `get_session` confirmed). The raise was seen counting only from the session's next turn: three parts approved at `high`, each done in one turn, ran at `medium`, per their transcripts' `output_config.effort` (D-71, S3 not measured). So the note under the table names such a row, «the first turn will run at <this chat's effort>», as "The first turn's effort" in `/baton:run` says (D-72, D-97). A part whose session the launch opens ahead (the profile's `openAhead`, D-92) is not named there: its first turn only waits, and the launch raises it to the row's effort in the person's turn, so its first working turn runs at the row's effort. That raise above this chat's is the launch's alone; at a later start, a session is set to its row never above this chat (D-81).

## While the plan runs

When a part turns out harder than its row assumed (review rounds that ran out, a replan, a retry, a NO with P0 or P1 findings) or easier (OK in round 1 with no finding, on a part sized L), look at the rows still pending of the same kind. Raising one is spending: ask the person (the Spending row of `supervisor.md`). Lowering one is said in a line and written to `decisions.md` as a row, with ROW (`PLUGIN/scripts/decisions.mjs add`, "Writing a row" in `/baton:run`, D-86), never with Edit.

**A Critic FAIL with a P2 in new code** (9): the first Critic round of a part that reads `FAIL` with a P2 (or worse) in code the part wrote is the sign of a row too low, before the rounds run out. At that part's `done`, or at its `blocked`, the coordinating chat proposes raising the model of the rows still pending of the same kind, and of the part itself when it is replanned, by the order below. The proposal is the person's to take (Spending).

**The order of a raise** (15). When a part, or the next of its kind, needs more than its row gave, each step is tried before the next one:
1. **Self-verification:** a gate or a test that proves the criterion that keeps failing, added to the part (the brief's replan, or a line to the session). It costs no model.
2. **One level more of effort**, on the same model (medium → high → xhigh).
3. **The next model, with less effort than the row had** (Sonnet high → Opus medium, Opus xhigh → Fable high): a stronger model at lower effort often matches the weaker one at its top.

Steps 2 and 3 raise a row, so each is still spending and asked as above; step 1 raises nothing, and comes first.
