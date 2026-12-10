# Reading a repo's rules into a baton profile

Shared by `/baton:setup` and by `/baton:run` when the repo has no `.claude/baton.json`. Read only; nothing here writes. Run shell commands from the repo's top folder (`git rev-parse --show-toplevel`); since they only read, they may be chained (the shell rule of `/baton:run`, 65).

## 1. What to read, if it exists

- Rules: `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, `.claude/CLAUDE.md`, every file in `.claude/rules/`.
- Repo skills: `.claude/skills/*/SKILL.md`, only the `name` and `description` of each. Repo agents: `.claude/agents/*.md`, only the names.
- Settings: `.claude/settings.json` and `.claude/settings.local.json`, for hooks, `permissions.deny`/`allow` and `enabledPlugins`. Never change them. Only `settings.json` (committed) reaches a plan's worktree; `settings.local.json` is not there.
- `.mcp.json`, only the server names.
- CI: `.github/workflows/*.yml`, only the `run:` commands of the steps that test, build or lint, and the names in their `env:` (never a value, never `secrets`).
- The stack: `package.json` (its `scripts` and `packageManager`), lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lockb`), `*.sln`/`*.csproj`, `pyproject.toml`/`requirements*.txt`, `Cargo.toml`, `go.mod`, `Makefile`.
- Git: `git remote -v`, `git symbolic-ref --short refs/remotes/origin/HEAD` (may fail: no origin), `git branch --list main master develop`, `git branch --show-current`.
- Only when the rules ask for pull requests and there is an `origin`: `gh auth status`.

## 2. What to take from it

Each key below is **detected** only when something above says it; otherwise it keeps the default and is not written.

| Key | Detected from | Default |
|---|---|---|
| `base` | the branch the rules say work starts from or merges into; else `origin/HEAD`; else the one of `main`, `master`, `develop` that exists | the checkout's current branch |
| `branchPrefix` | the rules' lines about branches: the prefix they ask for (`feat/`, `fix/`, `feature/`, `codex/`…). When they give one per kind of work (`feat/` for features, `fix/` for fixes), take the one for features and say both | `baton/` |
| `gates` | the commands the rules name to check work (tests, lint, build, typecheck), exactly as written; else by stack: `npm test` when `package.json` has a real `test` script (not npm's default `echo "Error: no test specified" && exit 1`), plus `npm run lint` when it has `lint`; `dotnet test`; `pytest`; `cargo test`; `go test ./...`. Use the package manager the lockfile names (`pnpm test`, `yarn test`). Each one a string, or an object when one of its two keys below is detected | none |
| `gates[].requiresEnv` | the variables the rules say the tests need, or the `env:` names (never their values) of the CI step that runs the same command | not written |
| `gates[].ci` | `true` for the gate whose command is the one the CI workflow runs for tests (a `run:` step of `.github/workflows/*.yml`, the same command or the same script), or that the rules call the CI's local equivalent; at most one per repo | not written |
| `install` | the rules' setup command; else by lockfile: `npm ci`, `pnpm install --frozen-lockfile`, `yarn install --frozen-lockfile`, `bun install --frozen-lockfile`; `dotnet restore` for a solution; nothing for Python, Rust, Go | none |
| `delivery` | `pr` when the rules ask for a pull request and there is an `origin` and `gh auth status` passes; `merge` when they ask for a local merge; `branch` when they say to leave the branch | `branch` |
| `humanBeforePublish` | `true` when the rules ask for explicit authorization before a push, a pull request or a merge | `false` |
| `rules` | the rule files that exist, repo-relative | none |
| `roles.implementer.skills`, `roles.reviewer.skills` | repo skills whose description says they apply to writing code, reviewing, commits or conventions; both roles get the convention skills. Write `roles` only when a skill was detected, and only `skills` under it: a role's `model` and `effort` stay out of the profile unless the person set them | `[]` |
| `notes` | in one or two lines each, the repo's own processes the implementer and the reviewer must respect: a commit convention, levels of review, files never to touch, a language for user-facing text. It goes into every brief, so baton's own reasoning (why the delivery is what it is) stays out of it | `""` |

- **A gate is a string or an object** (4). The 0.3 form, a command string (`"npm test"`), is still valid and means `{ "run": "npm test" }`: a gate with neither `requiresEnv` nor `ci` is written as a string, and a profile of 0.3 needs no change. The object form is `{ "run": "<command>", "requiresEnv": ["<VAR>", …], "ci": true }`, both keys optional. `requiresEnv` names the variables without which some of the gate's tests are skipped (a skip on a variable, a category that needs a service): baton then counts those tests as not run, never as green, unless the variables are set where the gate runs. `ci: true` marks the gate that stands for the repo's pipeline: it also runs before each delivery that publishes (`skills/event/deliver.md`, step 0). `resultsDir` (L11, D-88), a folder outside the repo for the gate's result files, is never detected: the person writes it, with the `{{resultsDir}}` marker in the gate's `run` (`templates/baton.json`). Say each detected key with the file it came from.
- A rule that asks for a pull request but the repo has no `origin`, or `gh` is missing or not signed in: `delivery` stays `branch`, and say why.
- **`requirements`** (10, D-83): what the person must have before a run (a login, a GitHub App on an organization, an account), each `{ "what", "check" }` or `{ "env" }`. Detected only from what the rules or the CI say in words («requires the Acme GitHub App», «run `az login` first»), each with its file; a `check` only when the rules give a command that only reads (`gh auth status`), else `null`. Variables already in a gate's `requiresEnv` are not repeated: the proposal lists them with the requirements.
- **Never detected** (D-82): `archiveVerifiedSessions`, `true` unless the person writes `false`; and the machine check (`hooks.beforePart` with `machine`, `PLUGIN/skills/run/hooks.md`), whose thresholds are the person's. When the repo runs Docker or end-to-end tests (a Glob of `**/docker-compose*.yml` and `**/compose*.yaml`, or Testcontainers, Playwright or Cypress in what step 1 read), say in one line that a machine check can measure the host and the Docker VM before those parts, and that without the person's thresholds it measures and asks nothing.
- A rule that contradicts baton (for example "never use worktrees", "commit only when asked") wins: put it in `notes` in its own words, so the brief passes it to the implementer, and say it.
- At most one open question, and only when the rules are ambiguous on something that changes the run (two base branches, two delivery styles). Everything else is decided from what is written and said.

## 3. The profile

The profile is `.claude/baton.json` with `version: 2` and the detected keys only. Its full shape, with every default, is the plugin's `templates/baton.json` (the skill that sent you here gives its absolute path). A key the profile leaves out takes the default of the table above; `reviewRounds` defaults to 3, `runsDir` (never detected) to `.baton/runs`, and `models`, `roles`, `modes` and the keys of 0.3 (`workspace`, `repos`, `hooks`, `authority` and the rest) to the values in that template. A `version: 1` profile is read the same way: its keys mean what they meant, and the ones it lacks take the template's defaults; a v1 `roles.<role>.model` or `effort` stands where v2 has `models.start`. `humanBeforePublish` also takes `"ask-once"`, which only the person sets. A key that starts with `$` (`$gates`, `hooks.$comment`) is a note of the template, never a setting, and is not copied into a profile.
