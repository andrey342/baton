# The repo's own process: hooks, branch creation, untracked files and the close

Read by `/baton:run` at the launch, and by `/baton:event`, `deliver.md` and `/baton:status close` when the run's profile has `hooks` (a hook that is not `null`; a key that starts with `$` is a note, below) or `untrackedPolicy: "exclude-local"`, or the run's `branchCreatedBy` (the state's: the plan's `branchCreatedBy=`, else the profile's `branch.createdBy`; a state of 0.3.0 without the field takes the profile's) is other than `baton` (D6). baton runs a repo's own scripts where the repo asks for them, and never invents one: a hook is only what the profile writes.

Every `decisions.md` row this file names is written with ROW, `PLUGIN/scripts/decisions.mjs add` ("Writing a row" in `/baton:run`, D-86), which takes the time from the clock; never with Write or Edit.

## Hooks

`hooks.<name>` is either `{ "by": "coordinator" | "session", "run": "<command>" }` or `{ "by": "session", "text": "<instruction>" }`; `beforePart` may also be the machine check, `{ "by": "coordinator", "machine": { … } }` ("The machine check" below). **`beforePart` is a list** (L5, D-101): `[ <hook>, <hook>, … ]`, session hooks and coordinator hooks together, the machine check one of them, each in the shape above (the coordinator entries in their order before the part starts, the session entries in theirs as its first steps: "With the other `beforePart` hooks" below); a single object, as before 0.6, is read as a list of one. A hook may also have `repo` (the repo it acts on, `root` by default), `shell` and, for `snapshot`, `after` (the repos it waits for). A key of `hooks` that starts with `$` (the template's `$comment`, which shows the shape) is a note, never a hook: it is not listed, run, sent or copied to the state, and a profile "has hooks" only when one of its hooks is not `null`.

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
| `{{snapshotRepos}}` | the repos the `snapshot` hook records, comma-separated, in `deliveryOrder`: the plan's `snapshot=<repos>`, kept in `state.snapshotRepos` (L15, D-90); when the state holds `null`, the run's repos other than the root (the root holds the gitlinks a snapshot records, never one of its repos) |
| `{{report}}` | `runDir/report.md` |
| `{{title}}` | the plan's title |
| `{{mergeOrder}}` | a session `deliver` hook only (L14, D-93): the order the person merges the pull requests in, the delivery's order (`backend → frontend → root`); filled by the session from the `baton · entrega` message's `merge order:` |
| `{{siblingPrs}}` | a session `deliver` hook only (L14, D-93): in each pull request's body, the URLs of the run's other pull requests; left as written by the session, filled by the coordinator once every pull request exists (`deliver.md`, "By the session") |
| `{{snapshotSha}}` | a session `deliver` hook only (L14, D-93): in a pull request's body, the root's snapshot commit (`deliver.md`, "The snapshot"), or "none" when the delivery made none; left by the session, filled by the coordinator as `{{siblingPrs}}` |

The text that is run, sent or written into the brief never holds a `{{`: check it before. **The three markers of the delivery** are the exception: `{{mergeOrder}}`, `{{siblingPrs}}` and `{{snapshotSha}}`, in a session `deliver` hook (its `run` or `text`, and the bodies its script writes), stay as written in the brief, since no part can know the pull requests' URLs or the snapshot before the delivery (N12 of `fase6`: three errata in the bodies a part prepared). The brief's check, «Filling the brief» and point 2 of batch 5 in `/baton:run` leave them out. Anywhere else (a coordinator hook, another hook) they stop the launch like any other. A marker not in this table stops the launch, which names it. The profile's `branch.name` takes the same markers, those three excepted.

**Who runs which, and when:**

| Hook | When | `by: "coordinator"` | `by: "session"` |
|---|---|---|---|
| `onStart` | at the launch, before the first session | runs in launch batch 4, before the branches | the brief makes it the first step of the first part |
| `beforePart` (a list, L5) | at the start of each part | runs before each part's session starts (or its message is sent), the coordinator entries in their order (never before a session for the delivery's or the close's work, D-111); the machine check, before the parts in `machineParts` | the brief makes each session entry one of the part's first steps, in their order, every part, after the coordinator entries have run |
| `afterPart` | before each part's review | not possible (the review is inside the session): taken as `session`, and said | the brief makes it every part's last step before the review |
| `snapshot` | after the submodules' delivery, before the root's | replaces baton's own snapshot commit (`deliver.md`) | part of the session's delivery: needs a `deliver` hook |
| `deliver` | at the delivery, per repo in `deliveryOrder` | runs per repo instead of baton's own push and pull request | the session delivers on `baton · entrega: <repos>` (`deliver.md`) |
| `onClose` | at the close, after the person's merge | runs at the close | sent to the last part's session at the close, as `baton · close:` |
| `afterMerge` | at the close, after `onClose` | runs at the close | sent to the last part's session at the close, as `baton · after merge:` |

**Running a coordinator hook.** One command, alone in its call and with no `cd` in front of it, in the foreground, from the checkout (the profile writes paths from there), with the tool of its `shell`, as written once its markers are filled. It must end in about two minutes: anything longer belongs to a session (`by: "session"`), since nothing runs in the background from the coordinator. Its exact command, exit code and last lines become a `decisions.md` row. A non-zero exit stops the step it belongs to (the launch, the delivery, the close), says so, and escalates.

## The machine check (52, 59, D-82)

An entry of `beforePart` may be **the machine check**: `{ "by": "coordinator", "machine": { … } }`, for a repo whose parts run Docker or end-to-end tests. In `cap-fiabilidad`, `sqlserver` died seven times with the host at 59–78 % and thirteen containers that were not the run's; in another run a part waited 4 h 08 min of the night on a «≥ 6 GB» nobody had set. So the machine is measured where the work runs, and the person is asked **before** the part starts, never half way through it or at night. The template's `hooks.$beforePart` is a whole example to copy into `beforePart`: a list holding a session hook and the machine check. Fields of `machine`:

| Field | What it is | Default |
|---|---|---|
| `parts` | the parts it runs before: part ids, and the words `docker` (a part whose text names Docker, Compose, a container or Testcontainers) and `e2e` (E2E, end-to-end, Playwright, Cypress or Selenium) | `["docker", "e2e"]` |
| `hostFreeMB` | the host's free memory, in MB, below which the person is asked | `null` |
| `vmFreeMB` | the free memory of the Docker VM, in MB, below which the person is asked | `null` |
| `host` | the command that prints the host's free memory in MB | Windows: `(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1KB` from `pwsh`; Linux: `free -m` (its `available` column); macOS: none, declare it |
| `vm` | the command that prints the Docker VM's memory, run with Docker as the work runs it | `docker run --rm alpine free -m` (its `available` column) |
| `runContainers` | the names of the containers that are the run's own (a name, or a prefix ending in `*`): the only ones `machine-environment` lets the coordinator stop or start (`supervisor.md`, "Delegation") | `[]` |
| `stack` | the containers that must be **running** before the part (a name, or a prefix ending in `*`, which a running container's name must match), L19, D-90 | `[]`: none checked |

**`stack` and `runContainers` are two lists** (L19, D-90), and `stack` is never taken from `runContainers` when it is absent. `runContainers` says which containers are the run's, so that baton may touch them; `stack` says which must be up before a part starts. They are not the same set: a run's own containers include those its tests start and remove themselves (Testcontainers, a `compose run`), which are down before every part, so a `stack` taken from them would hold every part; and a stack the run needs may hold a container that is not the run's to touch (a shared database, another project's service). A name in both is one baton may start under a `machine-environment` delegation; a name in `stack` alone is the person's to start, whatever the delegation says. In `fase6` the stack was down at the start, against what the plan said, and only the coordinator's own look before the proposal caught it (N4).

**The thresholds are the person's.** baton never proposes a number, since the «≥ 6 GB» of that run came from nowhere and its suites passed with 1.5 GB (proposal 52). With both `null` and an empty `stack`, the check measures and writes its file, the line gives the numbers, and nothing is asked. `stack` is the person's too: baton never fills it from the compose files. `/baton:setup` and the proposal say that a check without thresholds asks nothing.

**Which parts.** The proposal finds the machine check in `beforePart` (the entry with `machine`, whether `beforePart` is a list or a single object; a list holds one at most, and a second is said in the proposal and not run) and reads its `parts` against the plan (the words by each part's text and its `**Repos:**`), and the options line names the parts it found: «machine check before B, D (Docker; host 6144 MB, VM 3072 MB)». Those ids are the state's `machineParts`, written by the proposal and changed with it like any option («sin comprobación de máquina en D» revises it with `set`). It is **the one list** of the parts the check runs before: the launch copies `beforePart` as the profile writes it, and the check's own `parts` is never read after the proposal, so every event reads `machineParts` alone.

**The check**, before the start of each part in `machineParts` (its session, its message in a `per-plan` run, a replacement, a part resumed; never a session for the work of the delivery or the close, whose part is done, D-107), in a message of its own after the reads, each command alone in its call, in the foreground, with no `cd` in front: `host` (with the tool of its shell), then `vm`, then `docker ps` when Docker answers (its plain table, which holds no `{{` for the markers' check to stop on). The run's sessions alive come from the `list_sessions` the event already reads: those the state names, or named `baton-<run12>-…`, not archived. With a `stack`, `docker ps` runs whatever the thresholds say (Docker not answering is the same row as `vm` failing), and each of its entries must match a name in that table's `NAMES` column, which holds only the running containers (a stopped one is not listed by a plain `docker ps`). Then Write `<runDir>/machine-<part>.md` (`machine-<part>-<n>.md` for a later check of the same part): the time, each command with its exit code and output, the free memory read from it, each threshold and whether it holds, each `stack` entry with the running container that matches it or «not running», the run's sessions alive (link, part, running or idle, archived or not), and the containers not in `runContainers`, **listed only: never stopped, removed or restarted**. The file is the run's (`runDir`), never the worktree's.

**Below a threshold, a `stack` container not running**, or `vm` failing (Docker not running is the same row), the part does not start: a stopped container of the stack is the same `machine-environment` stop as the memory (L19, D-90). The part before it stays `done`, this one `pending`, and the run waits: STATE `set` with `status: waiting` and `waiting: { "kind": "machine", "part": "<part>", "file": "machine-<part>.md", "push": "$now" }` (`"push": "delegated"`, and no push sent, when a `machine-environment` delegation decides it in this turn, D-103), a `decisions.md` row, and the `machine-environment` row of `supervisor.md` (`skills/event/start.md`, "The machine check before a part"). At or above both, with every `stack` container running: the start goes on, and the line gives the numbers.

**With the other `beforePart` hooks** (L5, D-101). The machine check is one coordinator entry of the list: a repo whose sessions run their own command before each part (MSG's session hook) lists both, e.g.

```json
"beforePart": [
  { "by": "coordinator", "machine": { "parts": ["docker"], "hostFreeMB": 4096, "vmFreeMB": null, "stack": [] }, "shell": "pwsh" },
  { "by": "session", "run": "./scripts/task-start.ps1 {{repoRunId}}", "shell": "pwsh" }
]
```

**Two orders, not one.** The coordinator entries run in their order before the part starts (a failing one stops the rest and the start, `skills/event/start.md`); the session entries reach the brief in their order, as the session's first steps, below. So every coordinator entry, the machine check included, runs before every session entry, wherever it stands in the list: a session hook that starts what the check needs (a stack, say) cannot run before the check; make it a coordinator entry placed before the check instead. A coordinator entry with both `machine` and `run` (0.5's way to add a command to the check) still works: its `run` runs after the check passes. An entry of the list is one hook, so a session hook never shares an object with the machine check.

**Session hooks in the brief** go under its "The repo's own steps" section, filled, each with the shell it runs from (`shell` above; "from `bash`" when the hook names none). `beforePart` and `afterPart` hold for every part; each session entry of the `beforePart` list is a step of its own there, in the list's order, and its coordinator entries are not in the brief. The delivery steps (`snapshot`, and `deliver` once per repo with `{{repo}}` filled, in the order) run only on a `baton · entrega` message; the delivery's three markers stay as written, as "Markers" says. Without session hooks the section says "none".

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
- for a `delivered` run, when the person says the work is merged ("merged", "ya está mergeado", "cierra", `/baton:status close`), or right after a `merge` delivery that baton made itself, unless its local CI came back red, which waits for the person's word (`deliver.md`, step 4b; D-93);
- for a `stopped` run, when the person asks to close it. Nothing was merged, so `onClose` and `afterMerge` do not run. Only steps 2 to 4 do: the repos back to their bases and the exclusions out.

Until then, such a run still holds a checkout: its repos may be on its branch and its lines in the exclude files, so `/baton:run` step 10 counts it as open.

**Before step 1, what the merge leaves unanswered** (D-111), for a `delivered` run that published by `pr`, `branch`, `none` or a `deliver` hook. The script refuses `closedAt` over the last two:
- **A pull request not merged**: with this turn's reads, `gh pr view <its url> --json state` for each of `delivery.repos`. One still `OPEN` is asked about before anything else here: «The pull request of <repo> (<link>) is still open. If I finish the run now, it stays open on GitHub and a later fix is a new plan. If you merge it first, tell me when it is done.», «Finish the run anyway» / «I will merge it first». The first goes on, and that repo is never called merged: the ROW, the line and the skipped steps' `why` say «closed with <repo>'s pull request open». The second, or no answer, changes nothing and the run stays `delivered`. One `CLOSED` without a merge, or a `gh` that cannot say, is said in the line, and their word stands.
- **A CI red or still running** (`ciRed`, `ciPending` in STATE's output, after this turn's look at the pending ones): merging was their answer. A ROW and the line say it, «merged with the CI of <repo> red: <the checks>» or «… still running» («closed with <repo>'s pull request open and its CI red: …» for one left open), and the turn's first STATE has `"ciAnswered": [<those repos>]`, with no `ciLook`.
- **The profile's `closing` not over** (`closing` in the checkout's `.claude/baton.json` not empty, and `state.closing.steps` empty or with a step `pending` or `working`): follow "Merged before the close ended" in `PLUGIN/skills/event/close.md` (Read it), which comes back here. The line names the steps not run.

In this order:
1. `onClose`, then `afterMerge`.
   - A coordinator hook runs. One that fails escalates with its `waiting` set over the run's status, which stays as it is (`delivered`; D-107).
   - A session hook goes as a message to the last part's session: `onClose` as `baton · close: <its text>`, `afterMerge` as `baton · after merge: <its text>`. When the run's root holds submodules of the run, the message ends with the gitlink rule of step 2, so the session does not ask about it (`post4c-idem` asked with `needs: human`): "A root gitlink that is an ancestor of its submodule base's head, with an empty `git diff --stat` between the two, is what a merge commit leaves: leave it as it is, say so in your result, and do not ask." With a pull request left open, the message ends with «<repo>'s pull request is still open: its base does not hold the run's work, so do nothing that takes it as merged.» When it pushes (a gitlink bump, say), it goes as `baton · entrega: <repos> · close: <its text>` (or `· after merge: <its text>`), since only an `entrega` lets a session push. When that session no longer exists, start one for it, named `baton-<run12>-close`, as "A session for the close's work" in `skills/event/start.md` says (D-104); it is the last part's session from then on, so `after merge:` goes to it too. In the person's turn it starts; in an automated one (the close right after a `merge` that baton made can be) its card goes out, or with `next-part` a live session of the run takes it (D-109).
   - The session saves each step's result in a file of its own, `result-<last part>-close.md` and `result-<last part>-after-merge.md`, never over the part's `result-<last part>.md` (49). With both as session hooks, `close:` goes first and `after merge:` after its `done`.
   - With a session hook, the close waits for it. STATE with `set` for `status: closing` and `closing.phase: "close"`, and `sent: 1` for the message (left out when a session has to be started: this STATE goes before the start, which counts itself), and end the turn. Steps 2 to 4 must not run under a session that is still working in the checkout. That session's next result is an event (`/baton:event` finds the run by `closing` and the session by its name). A `done` there goes on with steps 2 to 4. A `blocked` or `failed` escalates, and the run stays `closing`.
2. **Back to the bases, brought up to date** (33, 73). Each command below runs alone in its call, with `git -C <path>` and no `cd` in front of it.
   - **The switch.** In a checkout run, each repo goes back to its base, `git -C <path> switch <base>`, when its tree is clean: submodules first, then a root that holds them. The root's check is `status --porcelain --ignore-submodules=all`, as everywhere in a run, since its gitlinks follow the submodules. Otherwise say which stays on the branch.
   - **The pull** (33), for a `delivered` run: each repo that is now on its base, right after its switch, runs `git -C <path> pull --ff-only`. In a worktree run nothing is switched, so it is the checkout's repo when it is on its base with a clean tree. The person merged on the remote, so the local base is behind it (`fase4a-fix`), and the next run would branch from an old commit. `--ff-only` never makes a merge commit and never rewrites anything. A pull that fails (no upstream, no network, a base that has diverged, which `--ff-only` refuses) changes nothing: the line says so with git's words, and the close goes on. A `stopped` run merged nothing and pulls nothing.
   - **The root's gitlinks** (73), for a `delivered` run whose root holds submodules of the run, after every pull, when the root and the submodule are both on their bases (one left on the branch was said above). For each submodule, read `git -C <root> ls-tree HEAD <sub path>` (the gitlink, `G`) and `git -C <sub> rev-parse HEAD` (its base's head, `B`).
     - `G` equal to `B`: nothing to say.
     - Different: `git -C <sub> merge-base --is-ancestor <G> <B>` (exit 0 when `G` is an ancestor) and `git -C <sub> diff --stat <G> <B>`. An ancestor with an empty diff is what a pull request merged with a merge commit leaves: the base moved one commit ahead with the same tree. It is good as it is, without a question, and the line says it: "<sub>: the root's gitlink `<G, 7 characters>` is an ancestor of <base> `<B, 7 characters>` with the same tree (a merge commit); left as it is".
     - Anything else (not an ancestor, or files in the diff): a `decisions.md` row "the root's gitlink for <sub> is not its base's head" with both commits and the `diff --stat`, said in the line. baton never commits on a base, so the close goes on, and moving the gitlink is the person's.
   - **The folders the delivery deleted** (L21, D-93), an optional look for a `delivered` run once every repo is back on its base (in a worktree run, the checkout's repo on its base with a clean tree; a repo left on the branch skips it, since its disk is the branch's). Git deletes files, not folders: a folder the plan removed can stay on disk, empty or holding files git ignores (`bin/`, `obj/`), when a process held it at the switch (N13 of `fase6`: `features/assistant`, empty, seen only by the person). One Bash call: `node "PLUGIN/scripts/delivery.mjs" leftovers --repo <repo>=<path>@<baseSha> [--repo …] --head <branch>`. It prints each repo's **roots**, the folders of `<baseSha>`'s tree that the branch no longer has (each under no other), and those still on disk with their file count and their empty folders. With none on disk, nothing is said. Otherwise the line lists them, "left on disk after the delivery deleted them: <repo> `<path>` (empty, or <n> files git ignores)", and a `decisions.md` row `obs: leftovers` holds the list. baton deletes nothing there, and asks nothing: removing them is the person's. An exit 2 (a branch already deleted, say) is said in a few words, and the close goes on.
3. Each `state.excluded` line is removed from its exclude file with Edit, exactly that line, and `state.excluded` empties. Each tab still in `state.tabs` is closed, one `stop_terminal_tab` call with `close: true` per tab, in a message of its own, as "Terminal tabs" in `skills/event/archive.md` says (L10, D-87): one this chat cannot close leaves the list with its row, and the line asks the person to close it.
4. One STATE (`PLUGIN/scripts/state.mjs`, "Writing the state" in `/baton:run`) for steps 3 and 4: `set` with `excluded: []`, `tabs: []`, `closedAt: "$now"`, the status back to what it was (`delivered` or `stopped`) and `closing.phase: null`. The script validates the state before it writes it, so a `closedAt` is never written twice (42). Then a `decisions.md` row "closed", and one line.
