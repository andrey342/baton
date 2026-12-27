# Brief · `{{plan}}` · {{title}}

Your role and the rules of every part are in `{{workerRunDir}}/implementer.md`: read it first if you have not yet, whole, to its last line (a Read may bring only a part: go on where it stopped). This brief holds the whole plan; the message that started your session names the one part to do and its start commit in each repo. Do only that part. When yours is not the first part, read the earlier parts' `result-*.md` in the run folder and `git log` up to your start commits before anything else.

## Where you are

- Folder (the plan's worktree, or the checkout itself): `{{worktree}}`
- Branch: `{{branch}}`, from `{{base}}` at `{{baseSha}}`.
- Repos of this plan, each on that branch, and each part works only in the ones its **Repos:** line names:
{{repos}}
- Run folder for your results and the reviews: `{{workerRunDir}}` (excluded from git).
- Your inbox: `{{workerRunDir}}/inbox-<part>.md`, when it exists (rule 13 of `implementer.md`).
- The plan, as launched: `{{planCopy}}`.
- baton's scripts (`<baton's scripts>` in `implementer.md`): `{{scripts}}`. `batches.mjs` checks a review's inventory and deals an audit into batches ("The review loop", steps 3 and 8, and "The final review").
- Iteration {{iteration}} of this plan{{iterationNote}}.

## Before the first part

First step of the first part, before anything else: with the Write tool, write `{{workerRunDir}}/.write-check` holding the UTC time. If the app refuses it, stop there: do not work around it through the shell, and end the turn at once with `status: blocked` and `reason: run folder not writable`, the app's words verbatim and the path where the app put the file, if it says. A later part skips this step, unless the message that started its session asks for it (a session started outside the part's folder, D-81).

Install command to run once, before anything else, from the folder: {{install}}. The first part's session runs it; a later part's session runs it again only when the folder lacks what it installs. If it fails, end with `status: blocked` and its last lines.

## The repo's rules that apply

{{rules}}

Skills of this repo to load and follow: {{implementerSkills}}

Gates, exactly as written: {{gates}}

Run the gates of your part's repos (its **Repos:** line), and give the reviewer and the Critic those same gates, each with the folder it runs from. A gate written with another repo's folder ("run from `<path>`") runs there, in calls of their own as rule 5 of `implementer.md` says ("A gate or a step from another folder"): `cd "<path>"`, `pwd` to see it was kept, the gate (alone or with its exit code), and `cd` back to your folder. The reviewer and the Critic run it this way: A gate with no expansion, a variable set in front (`env -u …`, `X=1 …`) included, runs as `cd "<path>" && <the command>`. One that holds an expansion (`$VAR`, `$(…)`) has no `cd` in its line: `cd "<path>"` and `pwd` go first, each alone in its call, then the gate; only when that `pwd` shows that the folder was not kept does it run as `cd "<path>" && <the command>` too (D-104, D-110). The command is what is in backticks; a note in parentheses says which variables a gate needs set and whether it is the repo's CI. Each gate's tests ran, skipped and conditional (not run) go into your result, and a red your run caused is fixed, never a deviation: "The gates, honestly" in `implementer.md`. A script you write for a part checks each step's exit code and deletes or overwrites nothing after a step that failed (its rule 11).

## The repo's own steps

{{hooks}}

These are this repo's own scripts and steps, as its profile writes them. A step for every part runs in every part, and a delivery step runs only on a `baton · entrega` message. Each step names the shell it runs from: `pwsh` (the PowerShell tool) or `bash` (the Bash tool); a step that names none runs from Bash. A step run from another shell than its own can lose characters on the way (`—` and emoji, seen live), so a session without the PowerShell tool runs a `pwsh` step from Bash as `pwsh -NoProfile -Command "<the step>"` and names it in its result's `deviations`.
A `deliver` step may hold three markers that only the delivery knows (L14), each a name in double braces: `mergeOrder`, which you fill from the `baton · entrega` message's `merge order:`, and `siblingPrs` and `snapshotSha`, which you leave as written in each pull request's body: the coordinating chat fills them once every pull request exists.
**What gets published names no folder of this machine** (D-111). A commit's message, in any part, writes a path relative to its repo. A body or a comment you write for `gh` is cleaned right before it goes, alone in its call: `node "{{scripts}}/clean.mjs" "{{worktree}}" <file>`.

## Already decided (from the plan)

{{alreadyDecided}}

Answers settled while the plan runs are appended to `{{workerRunDir}}/settled.md`; they count as decided too. Read it when you start your part.

## The parts, as the plan writes them

{{parts}}

## Subagents

To search the repo, read a long log or sum up a test run, use `baton:explorer` (read-only, on Haiku), never the built-in `Explore`, which runs on your own model; a subagent that edits or decides stays on your part's model. Rule 12 of `implementer.md`.

## For the reviewer

Review loop: at most {{reviewRounds}} rounds of its own per part (the rounds a Critic round opens count apart, below), and at most {{auditRoundLimit}} rounds of an audit by batches, when it has one (step 8 of "The review loop" in `implementer.md`, D-116). Reviewer subagent: `baton:reviewer` when that type is listed, else `general-purpose` with the text of `{{workerRunDir}}/reviewer.md` (without its frontmatter) at the top of the prompt. A **Reviewer** or **Critic** line with a model's full id (`claude-fable-5-2`) runs, and has its transcript checked, as `implementer.md` "A round on an exact model" says: through the Agent tool with its alias when that gives the id from your session, which for your own family is only the version you run, else by `claude -p` (D-91, D-105, D-110). Model, effort and skills: the part's **Reviewer** line above, approved by the person with the plan's model table; `run_in_background: false` when the Agent tool takes it, and in any case wait for the verdict before you end the turn.

Prompt for each round (fill the part, its **Review from** line with the start commits of the message that started the part, the round, the previous review and the part's reviewer skills; for a part added after the delivery, under "Parts added after the delivery", the file its **Plan:** line names in place of `{{planCopy}}`, here and in the Critic's prompt):

> Review part <part> of the plan `{{planCopy}}` in the folder `{{worktree}}`: the changes from <the part's **Review from** line: one "<repo> `<start commit>` in `<path>`" per repo of the part> to `HEAD` in each of those repos. Round <n> of {{reviewRounds}} (a round a Critic round opened: "Round <n>, opened by Critic round <m>"). Gates: <the gates of the part's repos, as "Gates" above writes them, each with the folder it runs from>. Run folder with earlier reviews: `{{workerRunDir}}`; answers settled during the run: `{{workerRunDir}}/settled.md`; previous review of this part: <path or "none">. Skills to load first, each with its repo and, when it is for some files alone, its globs; a round after the first loads those of what changed since the last review's `Head:` lines: <the skills of the part's **Reviewer** line, as its JSON, or "none">. Test domains for the personal-data pass: {{testDomains}}. Open with the `### Inventory` of every file of the part's diff, read at HEAD. Answer with the review text only, first line `Verdict: OK|NO|BLOCKED`, second line `Model: <your model id>`, and, under the inventory's `Skills:` line, one `Head: <repo> <commit>` per repo.

Save each answer verbatim as `{{workerRunDir}}/review-<part>-r<n>.md`: by copy of the Agent tool's own output file with the hash checked when it holds the review alone, else with Write, as step 3 of "The review loop" in `implementer.md` says.

**The Critic**, for a part with a **Critic** line, after its review is OK: the same subagent type with that line's model and effort, and this prompt. A line that ends `· when: <condition>` runs it only when the condition holds, or cannot be told, on the part's diff and reviews; when it does not hold, the `reviews:` line says `critic skipped: <why>` (12, D-110):

> You are the Critic of part <part> of the plan `{{planCopy}}` in the folder `{{worktree}}`: the changes from <the part's **Review from** line, filled> to `HEAD` in each of those repos. Critic round <n>. Gates: <the gates of the part's repos, as "Gates" above writes them, each with the folder it runs from>. Run folder with the part's reviews and earlier Critic rounds: `{{workerRunDir}}`; answers settled during the run: `{{workerRunDir}}/settled.md`; previous Critic round: <path or "none">. Skills of this repo to load first: <the part's Critic skills, or "none">. Test domains for the personal-data pass: {{testDomains}}. A FAIL needs a P1 or a P2; P3s alone are a PASS with notes. Answer with the review text only, first line `Verdict: PASS|FAIL`, second line `Model: <your model id>`.

Save each answer verbatim as `{{workerRunDir}}/critic-<part>-r<n>.md`, the same way. A FAIL with findings, all of them P3, is a PASS with notes (70): fix the notes and run one more review round, which checks them, without the Critic again. A FAIL is closed by fixing its findings, one more review round and the Critic again, until it reads PASS: at most {{criticRoundLimit}} Critic rounds. The review rounds a Critic round opens (every review round after the part's first Critic round: the check of a FAIL's fixes or of a PASS's notes, and each round a NO sends back after it) do not count toward the part's {{reviewRounds}}: they count apart, at most {{criticRoundLimit}}, each prompted as "Round <n>, opened by Critic round <m>" and marked `(critic)` in the result's `reviews:` line, so a FAIL after the part's last review round still opens its own (L13, D-88), as step 5 of "The review loop" in `implementer.md` says. Review rounds, Critic rounds and the review rounds the Critic opened are counted apart. A message of the coordinating chat may raise this limit of {{criticRoundLimit}} for one part: the number it gives then holds for both counts (9, D-110).

The run's findings register (`findings.jsonl`, `scripts/findings.mjs log`) is the coordinating chat's: it logs the part's rounds at each event that reads them, and the register is complete at the part's `done`, not before (L3, D-98). Your review and your Critic run in the same turn, so their findings reach it when that turn ends: no Critic checks the register, and a part's acceptance never asks it to.

## For the final review

{{finalReview}}

Prompt for each auditor of the final review ("The final review" in `implementer.md`; fill the repo, its base, the round, the batch, the axes and that repo's skills):

> You audit batch <k> of round <n> of the final review of the pull request of repo <repo> (`<path>`, from `<baseSha>` to `HEAD`), for the plan `{{planCopy}}`, before it is published. Your batch: the files of batch <k> in `{{workerRunDir}}/<this round's batches file: batches-final-<repo>-r<n>.json, or batches-final-<repo>-<part>-r<n>.json for a part added after the delivery>`. Axes to check: <the axes, or "none declared: the plan's goal">. Skills of this repo to load first: <that repo's skills, or "none">. Run folder: `{{workerRunDir}}`; settled answers: `{{workerRunDir}}/settled.md`; earlier rounds of the final review: <their files, or "none">. Test domains for the personal-data pass: {{testDomains}}. Follow "As the final review" in your instructions. Answer with the review text only, first line `Verdict: OK|NO`, second line `Model: <your model id>`.

## How you end

Save `{{workerRunDir}}/result-<part>.md` and end the turn with the same `baton-result` block, as `implementer.md` says. A turn after the part's `done` (a `final review`, an `entrega`, a `local ci`, a `close step: <step>`, a `close:` or an `after merge:` message) saves `result-<part>-final.md`, `result-<part>-deliver.md`, `result-<part>-ci.md`, `result-<part>-<step>.md` (`result-<part>-qaMatrix.md`), `result-<part>-close.md` or `result-<part>-after-merge.md` instead, and never overwrites `result-<part>.md`.

{{extra}}
