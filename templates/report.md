# <Plan title> — baton report

<!-- baton:header -->
<Written by `node PLUGIN/scripts/report.mjs` (D-111), never by hand, as is every text between two comments like these (every path of this file, a hand's too, goes relative to the checkout, or with `~`: it is published): the plan, the branch and its base, the repos, each one's delivery, each redelivery, the merge with squash when a removed e-mail address stays in the commits, the order, the way back to the base, and when it started and was delivered. A note of yours goes after the closing comment.>
<!-- /baton:header -->

## Parts

### Part A — <title>
- **Result:** done · review r1 NO (2 findings) → r2 OK
- **Commits:** `<sha>` <subject> · `<sha>` <subject> (per repo when the part has several: `backend <sha>` …)
- **Gates:** `npm test` → 0
- **Summary:** <the implementer's one or two lines>

### Part B — <title>
…

### Part FIX-1 — <title> (seen in the pull request, <date>)
- **Result:** done · review r1 OK
- **Commits:** `<sha>` <subject>
- **Gates:** `npm test` → 0 (ran 48 · skipped 0 · conditional 0)
- **Summary:** <the implementer's one or two lines>

## Added after the delivery

<One entry per reopening of the delivered run (`state.reopens`, D-80), in order: a FIX for what you saw in the pull request, with your words verbatim, or an addendum with its sheet and your yes; its parts, their review rounds and findings, and when and how it was delivered again. "None." when the run was never reopened.>

- **<date>, a fix:** «He visto esto en la PR: <your words>» → FIX-1 (review r1 OK, 0 findings), delivered again <date> to the same pull request (comment `<url>`)
- **<date>, addendum 1** (`<sheet>`, «<your yes>»): parts D, E → delivered again <date>

## Settled while the plan ran

<The lines of `settled.md`: each answer, its part, and whether it came from the plan or from you. "None." when empty.>

## Decisions by the supervisor

<The rows of `decisions.md` without the `obs:` ones: decisions, answers and escalations. "None." when empty.>

| When | Part | Stop | Decision | Why |
|---|---|---|---|---|
| 20:12 | A | question | answered from the plan | The plan's "Already decided" says … |
| 20:40 | B | question | passed to you | Touches delivery, which is always yours |

Every row, observations included: `.baton/runs/<run>/decisions.md`

## Observations

<!-- baton:observations -->
<Written by `report.mjs`: the `obs:` rows of `decisions.md` by kind, one line each with its count, its parts and an example.>
<!-- /baton:observations -->

<A session not archived at the close, for the person to archive from the sidebar, goes here, after the comment: [baton · <title> · A](<its link>) (D-100). Nothing otherwise.>

## Reviews

| Part | Round | Verdict | Findings | File |
|---|---|---|---|---|
| A | 1 | NO | 2 | `.baton/runs/<run>/review-A-r1.md` |
| A | 2 | OK | 0 | `.baton/runs/<run>/review-A-r2.md` |

## Notes

<P3 notes of the Critic (a FAIL with only P3s is a PASS with notes, 70) and P3s of documentation (30), from each part's result: fixed in a later review round of the part, with that round, by the final review as its 🟡 (with its round), or left open. And each part whose Critic did not run because its condition did not hold, with both (D-110). "None." when there are none.>

- Part B · critic r1 · `src/api.ts:40` · <the note> · fixed in `<sha>`, checked in review r3

## Final review

<The final review of each repo's pull request before it was published (D-78), from `state.delivery.finalReview` and `result-<last part>-final.md`: per delivery and repo, its rounds with their batches, the 🟠 and 🟡 found and fixed (with the commits), the 🟡 left as notes, and any 🟠 published open with the person's answer. "None: <why>" when the delivery published nothing or the plan turned it off.>

| Delivery | Repo | Round | Model | Batches | 🟠 | 🟡 | Open |
|---|---|---|---|---|---|---|---|
| final | backend | 1 | Opus high | 4 | 2 | 5 | 0 |
| final | backend | 2 | Opus high | 1 | 0 | 0 | 0 |

## Size

<One table per delivery, the earlier ones from `state.delivery.size` and this one from the `entry` that `node PLUGIN/scripts/delivery.mjs size` printed at step 1 of the delivery (it enters the state only with its outcome), never counted by hand: a row per repo with its files and lines, the same per kind, and the growth against the delivery before or the plan's `scope=`, with the alert and the person's answer when there was one. The kinds come from the profile's `sizeAlert.kinds`.>

**Partial, <date> (pause before <part>)**

| Repo | Files | +/− | Code | Tests | Detectors and baseline | Docs | Against |
|---|---|---|---|---|---|---|---|
| backend | 310 | +26 076 / −179 | 120 | 150 | 0 | 40 | — (first delivery) |

**Final, <date>**

| Repo | Files | +/− | Code | Tests | Detectors and baseline | Docs | Against |
|---|---|---|---|---|---|---|---|
| backend | 1 732 | +67 623 / −10 058 | 610 | 420 | 640 | 62 | ×5.6 the partial: alert, «Publish it» |

E-mail addresses outside the test domains: <none | the hits that stopped a delivery and how they were settled | only in the history: merge with squash, above>.

## Local CI

<What `node PLUGIN/scripts/delivery.mjs checks` said of each pull request's CI, and, when the replica ran (`deliver.md` step 4b, D-93), its table from `result-<part>-ci.md` with its outcome and whether it went on the pull requests as a comment. "None: <why>" when nothing was published.>

| Repo | Checks | Workflow | Job | Command | Exit |
|---|---|---|---|---|---|
| backend | unavailable: 2 of 2 checks did not run (failed in 1 s) | ci.yml | build | `dotnet build` | 0 |

## Close

<The close's steps (`skills/event/close.md`, D-94), from `state.closing.steps`: each with its outcome, its why when skipped, and the `FIX-<n>` parts its failures went to; the paths of `qa-matrix.md`, the steps' `result-<part>-<step>.md` and `report-short.md`. "None: the profile has no closing" otherwise. With `pr`, `branch` or `none` the report is written and published before the close ends: each step as `state.closing.steps` has it, which at the first delivery is every step `pending` (the person's answers are not in yet, whatever was said earlier in the chat) and at a step's FIX redelivery the steps done before it with their outcomes; `close.md` fills the rest at its end.>

| Step | Outcome | FIX |
|---|---|---|
| freshReviewPerRepo | done: the final review of <at>, not run again | — |
| userReview | done: «<the person's words>» | FIX-2 |
| qaMatrix | done: 14 pass, 1 not run | — |
| shortReport | done: `.baton/runs/<run>/report-short.md` | — |

## Repeated findings

<Computed, never counted by hand: `node PLUGIN/scripts/findings.mjs repeated <runsDir>/findings.jsonl .claude/runs/findings.jsonl` (the second for runs of 0.3.0 and before) lists each finding category found in two or more plans of this repo, review and Critic findings alike. For each, propose here one rule for CLAUDE.md, in the repo's language, so the implementer stops failing on it. An empty list: "None yet.">

- `<category>` · <plans> plans, <findings> findings (<plan ids>): <the proposed rule>

## Proposed profile changes

<Each deviation accepted in two or more parts of this run (51, D-82: the `decisions.md` rows "deviation accepted", grouped by gate and cause, the "repeated" ones first), proposed as one change to `.claude/baton.json` so the next run does not accept it again by hand: a line in `notes`, a gate written as an object (`requiresEnv`, or the command that runs here), a `beforePart`, or the machine check's thresholds. You decide whether to apply it; baton never changes the profile. "None." when no deviation was accepted twice.>

- `<gate>` · accepted in parts <A, C> (<what ran instead, or the cause>): <the change, as the profile would write it, e.g. `"notes": "PSModulePath must hold … before pwsh gates"`>

## Cost

<!-- baton:cost -->
<Written by `report.mjs`: the cost by role and by part from the run's transcripts (`usage.mjs`, D-84), the rounds run by `claude -p` (D-91), each part's own count, the plan's usage and the trace. What was not found is "not measured", never 0.>
<!-- /baton:cost -->

## What needed you

<!-- baton:needed -->
<Written by `report.mjs`: one line per message of the person that the state holds (`presses`), and the times of those in the chat that it does not. The count is the plan's cost in presses.>
<!-- /baton:needed -->
