# <What this plan does>

One or two lines on the goal. baton proposes a model for each part and waits for your yes, then runs the parts below in order, each reviewed by a fresh read-only reviewer until OK, and delivers the way this repo asks.

baton: mode=normal

<!--
Options on the `baton:` line, all optional, space-separated `key=value`:
  mode=cheap|normal|thorough   cheap or thorough: the profile's modes.<mode>, which the table compares with its recommendation in «Differs from»; normal changes nothing. You approve the table
  models=B:opus/high,C:sonnet  your own rows for the implementer of the parts named, compared with baton's recommendation in «Differs from»; you approve the table
  delivery=branch|pr|merge|none   overrides the profile for this plan
  branch=<name>   work on this branch (an existing one, for a second iteration on an open pull request)
  base=<ref>      base branch for the worktree and the pull request (default: the profile's, else the current branch)
  branchCreatedBy=baton|hook|part:<id>|part:first   who makes this plan's branches (default: the profile's branch.createdBy)
  partHeading=<regex>   headings that are parts, with a named group id, for a plan numbered its own way (e.g. ^(?:\d+(?:\.\d+)*\s+)?(?<id>P\d+|CA)\b)
  decided=§5,§13   numbered sections that count as "Already decided"
  finalReview=opus/high|off   the final review of the pull request before it is published: a row compared with baton's recommendation, or off
  finalReviewFirst=opus/xhigh  that review's first round alone, compared with the first round baton recommends (or that it recommends none)
  scope=40 | scope=backend:300,frontend:30   the files you expect to deliver, per repo: a first delivery that grows past it asks before publishing
  reviewRounds=4   the review rounds of each part (the profile's reviewRounds otherwise, 3 by default)
  criticRounds=2   the Critic rounds of a part and the review rounds they open (the profile's criticRoundLimit otherwise, 3 by default)
  auditRounds=2   the rounds of a part's audit by batches (the profile's auditRoundLimit otherwise, 3 by default)
  snapshot=backend,frontend   the repos the profile's snapshot hook records, its snapshotRepos marker (default: the run's repos other than the root)
A plan in another format can stay as it is: /baton:plan --adapt <plan> writes a map baton uses instead.
-->

## Already decided

Facts the implementer may need and should not ask about. baton's supervisor answers questions from this section, the parts and the repo's rules; anything not written here comes to you.

- …

## Open questions

What is still open but has an answer to start from. baton lists these before your yes: answer them with it («Q1: Postgres»), or leave one to take its default. The answers go to the run's `settled.md`, with the question and your words; this file is never edited for them, so its hash stays the same. A question with no default needs your answer before the launch. Delete the section if you have none.

- **Q1** (parts B, C): <the question> — default: <the answer taken if you say nothing>

## Requirements

What you must have before the run: a login, a GitHub App on an organization, an environment variable. baton checks what it can and lists the rest before your yes. Delete the section if you have none.

- …

## Assumptions

What this plan takes as true about the code, the data or another system («the API already returns X»). baton looks for evidence of each before your yes and lists what it could not find. Delete the section if you have none.

- …

## Part A — <first piece of work>

What to do, in plain words: the files, the behaviour, what is already decided.

**Acceptance**
- A check a reviewer can run or read (a test passes, a command prints something).
- «No X anywhere» names the sweep that proves it: a test, a script or a `grep` over every element, which fails when one X appears.

<!--
A part that needs something only one session may use at a time, one of the resources in .claude/baton.json, names it on a line of its own:
  **Uses:** docker-stack, browser        (**Usa:** in a Spanish plan)
An exclusive resource (the Docker stack, computer use) is the part's from its start to its done; a pool (browsers) gives the part one item of its own, named in the message that starts it. At a pause inside the part, baton lends what it holds to the worker doing the pause's work and gives it back before the part goes on.
-->

## Part B — <next piece>

What to do.

**Acceptance**
- …

## Pause before part C

A heading or a line that starts with "Pause" makes baton stop there and ask you to continue, once. Delete it if you want the plan to run through.

<!--
A pause that only prepares, where you just have to do some steps before the part can start, says (prep) in its heading, as in "Pause before part C (prep)", and lists the steps under it, those that wait for you first and those that expire last, marked (expires): for example, adding your user to the docker-users group (sudo), then signing in to staging through an OAuth link (expires).
baton asks one step at a time, and part C starts by itself after your last «Done». You can do the steps ahead while the parts before it run («adelanta la pausa de C»); the ones that expire wait for the part before C to be done.
-->

## Part C — <last piece>

What to do.

**Acceptance**
- …

<!--
A closing part, one that certifies the plan with long repetitions (a full E2E or QA pass, a load run), keeps this order:
  1. freeze the code: every fix the plan asks for is in;
  2. the review and the Critic of that code;
  3. only then the repetitions that certify, which change no code;
  4. a fix a repetition asks for goes back through review and Critic on what it changed, before the repetitions it touches run again.
Hours of E2E before a Critic that then finds a defect certify nothing.
-->

## Final review

Optional: the axes the final review of the pull request checks across every part, before it is published. Delete the section if you have none.

- <an axis, e.g. "every precondition can be reproduced from an empty organization">

