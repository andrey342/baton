# <What this plan does>

One or two lines on the goal. baton proposes a model for each part and waits for your yes, then runs the parts below in order, each reviewed by a fresh read-only reviewer until OK, and delivers the way this repo asks.

baton: mode=normal

<!--
Options on the `baton:` line, all optional, space-separated `key=value`:
  mode=cheap|normal|thorough   where baton's model proposal starts (the profile's models.start otherwise); you approve the table
  models=B:opus/high,C:sonnet  starting points for the implementer of the parts named; you approve the table
  delivery=branch|pr|merge|none   overrides the profile for this plan
  branch=<name>   work on this branch (an existing one, for a second iteration on an open pull request)
  base=<ref>      base branch for the worktree and the pull request (default: the profile's, else the current branch)
  branchCreatedBy=baton|hook|part:<id>|part:first   who makes this plan's branches (default: the profile's branch.createdBy)
  partHeading=<regex>   headings that are parts, with a named group id, for a plan numbered its own way (e.g. ^(?:\d+(?:\.\d+)*\s+)?(?<id>P\d+|CA)\b)
  decided=§5,§13   numbered sections that count as "Already decided"
  finalReview=opus/high|off   the final review of the pull request before it is published (the profile's roles.finalReview otherwise)
  finalReviewFirst=fable/high  the model of that review's first round alone
  scope=40 | scope=backend:300,frontend:30   the files you expect to deliver, per repo: a first delivery that grows past it asks before publishing
A plan in another format can stay as it is: /baton:plan --adapt <plan> writes a map baton uses instead.
-->

## Already decided

Facts the implementer may need and should not ask about. baton's supervisor answers questions from this section, the parts and the repo's rules; anything not written here comes to you.

- …

## Part A — <first piece of work>

What to do, in plain words: the files, the behaviour, what is already decided.

**Acceptance**
- A check a reviewer can run or read (a test passes, a command prints something).
- Another one.

## Part B — <next piece>

What to do.

**Acceptance**
- …

## Pause before part C

A heading or a line that starts with "Pause" makes baton stop there and ask you to continue, once. Delete it if you want the plan to run through.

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

