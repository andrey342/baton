# The repo's own process: hooks, branch creation, untracked files and the close

Read by `/baton:run` at the launch, and by `/baton:event`, `deliver.md` and `/baton:status close` when the run's profile has `hooks` (a hook that is not `null`; a key that starts with `$` is a note, below) or `untrackedPolicy: "exclude-local"`, or the run's `branchCreatedBy` (the state's: the plan's `branchCreatedBy=`, else the profile's `branch.createdBy`; a state of 0.3.0 without the field takes the profile's) is other than `baton` (D6). baton runs a repo's own scripts where the repo asks for them, and never invents one: a hook is only what the profile writes.

## Hooks

`hooks.<name>` is either `{ "by": "coordinator" | "session", "run": "<command>" }` or `{ "by": "session", "text": "<instruction>" }`. It may also have `repo` (the repo it acts on, `root` by default), `shell` and, for `snapshot`, `after` (the repos it waits for). A key of `hooks` that starts with `$` (the template's `$comment`, which shows the shape) is a note, never a hook: it is not listed, run, sent or copied to the state, and a profile "has hooks" only when one of its hooks is not `null`.

**`shell`**, `"pwsh"` or `"bash"`: the shell the hook runs from. A hook without it runs from Bash, as in 0.3.0. A script written for one shell can lose characters when the other launches it: in `post4c-idem`, `task-pr.ps1` run from Bash lost `—` and 🟡 in the pull request's text, and was run again from PowerShell. So:
- **A coordinator hook** runs with the tool of its shell: `pwsh` with the PowerShell tool, `bash` with the Bash tool. A chat without the PowerShell tool runs a `pwsh` hook from Bash as `pwsh -NoProfile -Command "<the hook>"`, and its `decisions.md` row says so.
- **A session hook** goes into the brief with its shell: "<the step> (from `pwsh`)" or "(from `bash`)", and the brief's "The repo's own steps" says what that means for the session (`templates/brief.md`).

**Markers**, replaced before a hook is run or written anywhere:

| Marker | Value |
|---|---|
| `{{run}}` | the run id |
| `{{planSlug}}` | the plan's file name without extension |
| `{{yyyymmdd}}` | the launch's date, UTC |
| `{{repoRunId}}` | the profile's `repoRunId` format with its markers filled, `{{yyyymmdd}}-{{run}}` by default; kept in `state.repoRunId` |
| `{{branch}}` | the run's branch |
| `{{repo}}` | the repo the hook acts on (`deliver` runs once per repo) |
| `{{repos}}` | the run's repos, comma-separated, in `deliveryOrder` |
| `{{report}}` | `runDir/report.md` |
| `{{title}}` | the plan's title |

The text that is run, sent or written into the brief never holds a `{{`: check it before. A marker not in this table stops the launch, which names it. The profile's `branch.name` takes the same markers.

**Who runs which, and when:**

| Hook | When | `by: "coordinator"` | `by: "session"` |
|---|---|---|---|
| `onStart` | at the launch, before the first session | runs in launch batch 4, before the branches | the brief makes it the first step of the first part |
| `beforePart` | at the start of each part | runs before each part's session starts (or its message is sent) | the brief makes it every part's first step |
| `afterPart` | before each part's review | not possible (the review is inside the session): taken as `session`, and said | the brief makes it every part's last step before the review |
| `snapshot` | after the submodules' delivery, before the root's | replaces baton's own snapshot commit (`deliver.md`) | part of the session's delivery: needs a `deliver` hook |
| `deliver` | at the delivery, per repo in `deliveryOrder` | runs per repo instead of baton's own push and pull request | the session delivers on `baton · entrega: <repos>` (`deliver.md`) |
| `onClose` | at the close, after the person's merge | runs at the close | sent to the last part's session at the close, as `baton · close:` |
| `afterMerge` | at the close, after `onClose` | runs at the close | sent to the last part's session at the close, as `baton · after merge:` |

**Running a coordinator hook.** One command, alone in its call and with no `cd` in front of it, in the foreground, from the checkout (the profile writes paths from there), with the tool of its `shell`, as written once its markers are filled. It must end in about two minutes: anything longer belongs to a session (`by: "session"`), since nothing runs in the background from the coordinator. Its exact command, exit code and last lines become a `decisions.md` row. A non-zero exit stops the step it belongs to (the launch, the delivery, the close), says so, and escalates.

**Session hooks in the brief** go under its "The repo's own steps" section, filled, each with the shell it runs from (`shell` above; "from `bash`" when the hook names none). `beforePart` and `afterPart` hold for every part. The delivery steps (`snapshot`, and `deliver` once per repo with `{{repo}}` filled, in the order) run only on a `baton · entrega` message. Without session hooks the section says "none".

## Who creates the branches

The plan's `baton:` line says it for one plan, `branchCreatedBy=<value>`; without it, the profile's `branch.createdBy`. The proposal writes the one it took as the state's `branchCreatedBy`, so it is chosen per plan and never carried over from an earlier run (D-73):
- **`baton`** (default): the launch makes them, as its batch 4 says.
- **`hook`**: `onStart` makes them. baton creates none. Right after the hook, each repo must show the branch: `git -C <path> rev-parse --verify <branch>`, and in a checkout run `git -C <path> branch --show-current`. Each repo's `repos.<name>` keeps `branch`, `branchSha` (the `rev-parse`, in full) and `createdBy: "hook"`, in the launch's STATE. A repo without it stops the launch, which names the repo.
- **`part:<id>`**: that part makes them. **`part:first`**, in a profile that serves many plans, is the first part of each, and is written to the state as `part:<its id>`. The brief says so as that part's first step. Until it is done, each repo's `startSha` is its base's commit. At that part's `done`, the same check runs before anything else.

`branchSha`, whoever made the branch, is the branch's head as baton last saw it: STATE `done` writes each repo's `endSha` there at every part's `done`.

In a worktree run, a branch made by a hook is added as `git worktree add .claude/worktrees/baton-<run> <branch>`.

## Untracked files

In a checkout run, at the launch's clean-start check (`/baton:run` step 10), the untracked files of each repo follow `untrackedPolicy`:
- **`stop`** (default): the launch stops and names each file with its repo.
- **`ignore`**: they are named in a line, and the launch goes on.
- **`exclude-local`**: before anything else in batch 4, each untracked path goes into that repo's own exclude file as one anchored line, `/<path relative to the repo>`.
  - The file is `git -C <path> rev-parse --git-path info/exclude` (a submodule has its own). Edit it, or Write it if absent.
  - Each line goes into `state.excluded` as `{ "repo", "path", "line" }` (with the launch's STATE, in its `set`), and the clean check runs again.
  - Nothing outside those lines changes. A file the repo already ignores is left alone.

A proposal or dry run only says what would happen.

## The close

**Which runs** it closes: a run `delivered` or `stopped` without `closedAt`. It happens:
- for a `delivered` run, when the person says the work is merged ("merged", "ya está mergeado", "cierra", `/baton:status close`), or right after a `merge` delivery that baton made itself;
- for a `stopped` run, when the person asks to close it. Nothing was merged, so `onClose` and `afterMerge` do not run. Only steps 2 to 4 do: the repos back to their bases and the exclusions out.

Until then, such a run still holds a checkout: its repos may be on its branch and its lines in the exclude files, so `/baton:run` step 10 counts it as open.

In this order:
1. `onClose`, then `afterMerge`.
   - A coordinator hook runs.
   - A session hook goes as a message to the last part's session: `onClose` as `baton · close: <its text>`, `afterMerge` as `baton · after merge: <its text>`. When the run's root holds submodules of the run, the message ends with the gitlink rule of step 2, so the session does not ask about it (`post4c-idem` asked with `needs: human`): "A root gitlink that is an ancestor of its submodule base's head, with an empty `git diff --stat` between the two, is what a merge commit leaves: leave it as it is, say so in your result, and do not ask." When it pushes (a gitlink bump, say), it goes as `baton · entrega: <repos> · close: <its text>` (or `· after merge: <its text>`), since only an `entrega` lets a session push. When that session no longer exists, start one for it, as `/baton:event` "The next part's session" says (this turn is the person's), named `baton-<run12>-close`.
   - The session saves each step's result in a file of its own, `result-<last part>-close.md` and `result-<last part>-after-merge.md`, never over the part's `result-<last part>.md` (49). With both as session hooks, `close:` goes first and `after merge:` after its `done`.
   - With a session hook, the close waits for it. STATE with `set` for `status: closing` and `closing.phase: "close"` (and `sent: 1` for the message), and end the turn. Steps 2 to 4 must not run under a session that is still working in the checkout. That session's next result is an event (`/baton:event` finds the run by `closing` and the session by its name). A `done` there goes on with steps 2 to 4. A `blocked` or `failed` escalates, and the run stays `closing`.
2. **Back to the bases, brought up to date** (33, 73). Each command below runs alone in its call, with `git -C <path>` and no `cd` in front of it.
   - **The switch.** In a checkout run, each repo goes back to its base, `git -C <path> switch <base>`, when its tree is clean: submodules first, then a root that holds them. The root's check is `status --porcelain --ignore-submodules=all`, as everywhere in a run, since its gitlinks follow the submodules. Otherwise say which stays on the branch.
   - **The pull** (33), for a `delivered` run: each repo that is now on its base, right after its switch, runs `git -C <path> pull --ff-only`. In a worktree run nothing is switched, so it is the checkout's repo when it is on its base with a clean tree. The person merged on the remote, so the local base is behind it (`fase4a-fix`), and the next run would branch from an old commit. `--ff-only` never makes a merge commit and never rewrites anything. A pull that fails (no upstream, no network, a base that has diverged, which `--ff-only` refuses) changes nothing: the line says so with git's words, and the close goes on. A `stopped` run merged nothing and pulls nothing.
   - **The root's gitlinks** (73), for a `delivered` run whose root holds submodules of the run, after every pull, when the root and the submodule are both on their bases (one left on the branch was said above). For each submodule, read `git -C <root> ls-tree HEAD <sub path>` (the gitlink, `G`) and `git -C <sub> rev-parse HEAD` (its base's head, `B`).
     - `G` equal to `B`: nothing to say.
     - Different: `git -C <sub> merge-base --is-ancestor <G> <B>` (exit 0 when `G` is an ancestor) and `git -C <sub> diff --stat <G> <B>`. An ancestor with an empty diff is what a pull request merged with a merge commit leaves: the base moved one commit ahead with the same tree. It is good as it is, without a question, and the line says it: "<sub>: the root's gitlink `<G, 7 characters>` is an ancestor of <base> `<B, 7 characters>` with the same tree (a merge commit); left as it is".
     - Anything else (not an ancestor, or files in the diff): a `decisions.md` row "the root's gitlink for <sub> is not its base's head" with both commits and the `diff --stat`, said in the line. baton never commits on a base, so the close goes on, and moving the gitlink is the person's.
3. Each `state.excluded` line is removed from its exclude file with Edit, exactly that line, and `state.excluded` empties.
4. One STATE (`PLUGIN/scripts/state.mjs`, "Writing the state" in `/baton:run`) for steps 3 and 4: `set` with `excluded: []`, `closedAt: "$now"`, the status back to what it was (`delivered` or `stopped`) and `closing.phase: null`. The script validates the state before it writes it, so a `closedAt` is never written twice (42). Then a `decisions.md` row "closed", and one line.
