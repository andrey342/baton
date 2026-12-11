# baton's model proposal: how the coordinator picks a model for each role of each part

You read the whole plan and propose, for every part, the model and effort of its implementer, its reviewer and, where it earns one, a Critic. The person approves the table before anything is created; nothing here is a default that skips that step. The plan's `mode=` and `models=`, and the profile's `models.start` and `modes`, are only where your proposal starts: you move away from them when the part's text gives a reason, and you say the reason.

## Read each part on five axes

For each axis, find the evidence in the plan itself and cite the section (`§3`, `D4`, `Part 2`, the heading's own words). A part with no evidence on an axis is low on it.

| Axis | High | Low |
|---|---|---|
| Risk | security, authorization, credentials handling, data or migrations, concurrency, a public contract (API, schema, file format others read) | internal change, reversible, no one else reads it |
| Difficulty | design decisions the plan leaves open ("decide…", "choose…", alternatives listed) | steps the plan prescribes one by one, or a script that does them |
| Size | many files or several repos, new modules | one or two files |
| Kind | domain logic, infrastructure | frontend with the design already chosen, documentation, QA, preflight, closing |
| Cost of a mistake | lost data, a broken release, a finding the reviewer may catch late | a cheap redo |

## Starting points, not rules

- High risk and an open design: implementer Opus medium.
- Mechanical or documentation work: implementer Sonnet medium.
- Haiku only for parts that are pure copying or formatting with a gate that proves them.
- **A closing part that fixes code** (9): a closing part (the plan's certifying pass, a QA or E2E part, the last audit) whose text also asks it to fix what it finds gets its implementer on Opus, never Sonnet. Or the table offers to split it in two, «evidence» (the certifying runs and the findings, Sonnet is enough) and «fixes» (Opus), which the person does in the plan before the yes: baton never edits the plan. In MSG's `fase4a`, P7, a closing part on Sonnet, reached four Critic FAILs in a row before its model was raised (F9).
- **Audits and the Critic on Opus high** (15): a Critic row, the final review of the pull request (`roles.finalReview`) and any audit by batches start on Opus high. Fable 5.2 is offered only as an option for the Critic's round 1 of the plan's most concurrent part (a state machine, locks, parallel writers), with round 2 on Opus: in `fase4a-limites` Fable as Critic r1 found two real P2s that two Opus rounds had missed, at 5.4 to 7.8 USD a round against Opus's 1.3 to 2.8, while as the pull request's auditor it took as many rounds as Opus and spent about 1.6 times its tokens (`docs/analysis/fase4a.es.md`, proposal 15). So the table never offers a first round of its own for the final review: a `firstRound` (the plan's `finalReviewFirst=`, or the profile's) is shown and applied only when the plan or the profile sets it. An implementer on Fable needs a coordinator on Fable (the ceiling, below), and its row says so.
- The reviewer one step above the implementer on risky parts (Sonnet → Opus, or the same model with more effort); on the rest, Sonnet medium.
- **A Critic (Opus high) by default on a backend part with a public contract** (29): a part that changes an API, a schema, a migration, or an event or file format that another repo, a client or another team reads. Its reason cites the plan section that shows the contract, and the person can take it out when they approve ("sin Critic en B"). In MSG's `fase4a-fix`, the Critic of F4 and F5 found findings after two `OK` reviews, one of them P2 (`docs/analysis/fase4a.es.md`, proposal 29). Elsewhere, a Critic only where the part has a contract or an acceptance that must be judged apart from the implementer's own review; else `—`.
- The reviewer's skills: always the `reviewSkills` of each repo of the part, as "The reviewer's skills" in `/baton:run` says; the Critic's too.
- Effort: `medium` by default; `high` when the part is long or its acceptance is subtle; `low` only for the trivial; `xhigh` and `max` only when the plan asks for them.

Models: Opus 5.5 (`opus`, `claude-opus-5-5`), Sonnet 5.5 (`sonnet`, `claude-sonnet-5-5`), Haiku 5.5 (`haiku`, `claude-haiku-5-5`) and Fable 5.2 (`fable`, `claude-fable-5-2`). The Agent tool takes only the alias, and in `fase4a-fix` `fable` gave Fable 5.1, so a review or Critic row on Fable is written with its id and runs by `claude -p` (below). Efforts: `low`, `medium`, `high`, `xhigh`, `max`. A role's skills are the profile's `roles.<role>.skills`, plus a repo skill the part's text names.

## A row on an exact model (24, 32, D-91)

A part's reviewer or Critic row may name a model by its full id (`claude-fable-5-2`) instead of its alias (`fable`). Such a row runs by `claude -p` in the part's session, with `--model <id>` and `--effort <effort>` (`implementer.md`, "A round on an exact model"), because the Agent tool takes only an alias and an alias may run another version. The brief's **Reviewer:** or **Critic:** line then gives the id as the row has it.

- **The table writes a row on Fable with its id**, `claude-fable-5-2`: the alias gave Fable 5.1 in `fase4a-fix`, at a price of its own. Opus, Sonnet and Haiku rows keep their alias, which has run the version listed above.
- **Any other row takes an id when the person writes one** at the approval ("Critic de C en claude-opus-5-5"). The table shows it as written, and its line says «by `claude -p`».
- **An implementer row is not concerned:** an implementer is a session of the app, not a process its part's session starts, and the ceiling below holds for it as before.
- **Nor is the final review's line:** its auditors stay on the Agent tool with an alias, `fable` included, since their `reviewer_usage` goes to a result the state does not keep and a `claude -p` run's cost would be lost (D-91).
- **The cost of such a round** is in no transcript of the run. `scripts/usage.mjs` adds it from the part's `reviewer_usage`, the entries the result tagged `(claude -p)`.

## Weight

The weight compares parts with one another; it is not an amount in USD.

- Size: S 1, M 2, L 4.
- Model, from the official price per million input/output tokens (cached 2026-11-03): Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, Haiku 5.5 $0.10/$0.50, Fable 5.2 $8/$40 (its cache read $0.20, like Opus's). So: Opus 2, Sonnet 1, Fable 4, and Haiku 0.05 in parts sized S and 0.25 in parts sized M or L. Haiku 5.5 costs $0.50/$2.50, five times more, once a request's prompt passes 100K tokens, and a session in an M or L part passes it.
- Effort, baton's own estimate of tokens spent, not a price: low 0.5, medium 1, high 1.5, xhigh 2, max 3.

`scripts/usage.mjs` prices a run's transcripts with these same prices, for the report's cost per role (D-84).

A part's weight is its size times the implementer's model and effort factors; the reviewer and Critic add a fifth of theirs each, since a review reads far less than an implementation writes. The table shows the size letter; the line under it says which parts carry most of the plan's weight, and what lowering the heaviest one would save, in per cent of the total.

## The ceiling

The app never starts a session on a model above the chat's own; it ignores the request (D-45; the tool's own words: "anything higher is ignored"). So an implementer row on Opus needs a coordinator on Opus. Reviewers and Critics are subagents of the part's session, and the Agent tool runs them above the session's model (D-61): the ceiling is for implementers only. When a row is above this chat's model, the table says so on that row and in its "Coordinator" line, and offers two ways out: run `/baton:run` again from a chat on that model, or lower the row. Never launch with a model other than the approved one. Effort has a ceiling of its own: `start_session` takes an effort "at or below yours", so a session whose row asks for more effort than this chat runs at starts at this chat's and is raised right after with `set_session_effort` (baton 0.3's own run: a coordinator at `high` raised its implementer to `xhigh`, which `get_session` confirmed). The raise was seen counting only from the session's next turn: three parts approved at `high`, each done in one turn, ran at `medium`, per their transcripts' `output_config.effort` (D-71, S3 not measured). So the table marks such a row, «the first turn will run at <this chat's effort>», as "The first turn's effort" in `/baton:run` says (D-72). A part whose session the launch opens ahead (the profile's `openAhead`, D-92) gets no mark: its first turn only waits, and the launch raises it to the row's effort in the person's turn, so its first working turn runs at the row's effort. That raise above this chat's is the launch's alone; at a later start, a session is set to its row never above this chat (D-81).

## While the plan runs

When a part turns out harder than its row assumed (review rounds that ran out, a replan, a retry, a NO with P0 or P1 findings) or easier (OK in round 1 with no finding, on a part sized L), look at the rows still pending of the same kind. Raising one is spending: ask the person (the Spending row of `supervisor.md`). Lowering one is said in a line and written to `decisions.md` as a row, with ROW (`PLUGIN/scripts/decisions.mjs add`, "Writing a row" in `/baton:run`, D-86), never with Edit.

**A Critic FAIL with a P2 in new code** (9): the first Critic round of a part that reads `FAIL` with a P2 (or worse) in code the part wrote is the sign of a row too low, before the rounds run out. At that part's `done`, or at its `blocked`, the coordinating chat proposes raising the model of the rows still pending of the same kind, and of the part itself when it is replanned, by the order below. The proposal is the person's to take (Spending).

**The order of a raise** (15). When a part, or the next of its kind, needs more than its row gave, each step is tried before the next one:
1. **Self-verification:** a gate or a test that proves the criterion that keeps failing, added to the part (the brief's replan, or a line to the session). It costs no model.
2. **One level more of effort**, on the same model (medium → high → xhigh).
3. **The next model, with less effort than the row had** (Sonnet high → Opus medium, Opus xhigh → Fable high): a stronger model at lower effort often matches the weaker one at its top.

Steps 2 and 3 raise a row, so each is still spending and asked as above; step 1 raises nothing, and comes first.
