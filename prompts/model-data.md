# baton's model data

Checked: 2026-12-22

The figures behind `models.md`, `scripts/usage.mjs`, `scripts/spend.mjs` and the ids `skills/event/start.md` starts sessions on. `models.md` holds the rules and repeats only the figures a proposal needs; open this file when a figure is asked for, when it is due, or when a model in use is not in it. `scripts/test/model-data.test.mjs` fails when one of those files says something else than this one.

**Due** 45 days after the date above, or as soon as a session's or a review's `Model:` line names an id that is not in the first table. A proposal made with the data due says so in one line under the table; it changes no row by itself.

## Models

| Model | Alias | Id | Weight | Vendor's default effort |
|---|---|---|---|---|
| Haiku 5.5 | `haiku` | `claude-haiku-5-5` | 0.05 (S), 0.25 (M, L) | medium |
| Sonnet 5.6 | `sonnet` | `claude-sonnet-5-6` | 1 | medium |
| Opus 5.6 | `opus` | `claude-opus-5-6` | 2 | medium |
| Fable 5.2 | `fable` | `claude-fable-5-2` | 7 | high (medium in Claude Code) |

Defaults: Anthropic, *Effort* (`platform.claude.com/docs/en/build-with-claude/effort`, read 2026-12-22), which says «Start with `medium`, the default» for Opus 5.6 and Sonnet 5.6 and «Start with `high`» for Fable 5.2; Claude Code's own default for Fable, from Anthropic's launch post of Fable 5.2 (read 2026-12-21).

**The weight** is the cost of a task against Sonnet's, both at `high`, from the same sources as the ratios: Opus/Sonnet 1.81 (1.51 to 2.07), Fable/Opus 3.37 (2.10 to 5.19), Fable/Sonnet 7.16 (6.69 to 7.84), each over the sources that have both. **Its rule:** Opus is its measured ratio rounded, and Fable the integer that comes closest, in proportion, to its two measured ratios at once, against Opus and against Sonnet, never a product of rounded ones. Not the price per token, which gave Fable 4: Fable spends more tokens on the same task. Haiku's comes from its price, in two tiers, since no source here gives its cost by effort.

## Prices

USD per million tokens, Anthropic's *Pricing* page (`platform.claude.com/docs/en/about-claude/pricing`), read 2026-12-22. A cache write costs 1.25 times the input, a one-hour write 2 times. The first column is what `usage.mjs` looks for in a transcript's model id, most specific first.

| Id contains | Input | Output | Cache read |
|---|---|---|---|
| `fable-5-2` | 8 | 40 | 0.2 |
| `mythos-5-2` | 8 | 40 | 0.2 |
| `fable-5-1` | 10 | 50 | 0.25 |
| `mythos-5-1` | 10 | 50 | 0.25 |
| `fable` | 10 | 50 | 1 |
| `mythos` | 10 | 50 | 1 |
| `opus` | 4 | 20 | 0.2 |
| `sonnet` | 2 | 10 | 0.1 |
| `haiku-4-5` | 1 | 5 | 0.1 |
| `haiku` | 0.1 | 0.5 | 0.01 |
| `haiku`, prompt over 100K tokens | 0.5 | 2.5 | 0.05 |

`opus` and `sonnet` hold for 5.5 and 5.6, `fable` and `mythos` for version 5.

## Cost by effort

What a task costs at each effort against the same model at `high`.

**The rule:** the geometric mean of the ratio in every source that has the model at `high`, to two decimals below 1 and one above; **†** when the highest source is more than 1.25 times the lowest, so the figure is an order of size and never a row's only reason. baton's own runs come first once they have measured that same model; today none has (they ran on Opus 5.5).

| Model | low | medium | high | xhigh | max | Sources |
|---|---|---|---|---|---|---|
| Haiku 5.5 | 0.35 | 0.65 | 1 | 1.5 | 2.5 | AA, output tokens |
| Sonnet 5.6 | 0.45 † | 0.57 | 1 | 1.8 | 4.4 † | AA, FC, CB |
| Opus 5.6 | 0.72 | 0.77 | 1 | 1.6 | 6.5 † | AA, FC, CB, BH |
| Fable 5.2 | 0.39 † | 0.45 † | 1 | 1.7 † | 4.1 † | AA, FC, CB, BH |

Haiku's row is weaker than the rest: one source, read once, in tokens and not in cost, rounded.

### What each source measured

USD per task and score, read 2026-12-21; BH for Opus 5.6, 2026-12-22. A score compares only within its source.

| Model | Source | low | medium | high | xhigh | max |
|---|---|---|---|---|---|---|
| Sonnet 5.6 | AA | 0.553 · 45.9 | 0.730 · 49.1 | 1.404 · 54.2 | 2.795 · 57.4 | 7.818 · 59.1 |
| Sonnet 5.6 | FC | 0.4775 · 42.1 | 0.5896 · 46.6 | 0.9597 · 49.5 | 1.6076 · 52.1 | 3.7906 · 52.0 |
| Sonnet 5.6 | CB | 0.72 · 48.5 | 0.92 · 51.1 | 1.57 · 53.7 | 2.57 · 57.0 | 6.24 · 58.9 |
| Opus 5.6 | AA | 1.417 · 58.7 | 1.577 · 58.9 | 2.122 · 61.2 | 3.350 · 62.0 | 11.371 · 64.8 |
| Opus 5.6 | FC | 1.2771 · 56.2 | 1.3481 · 56.0 | 1.8224 · 55.7 | 3.115 · 57.6 | 12.6821 · 56.0 |
| Opus 5.6 | CB | 2.27 · 58.9 | 2.56 · 58.6 | 3.25 · 61.0 | 4.62 · 60.9 | 15.62 · 63.9 |
| Opus 5.6 | BH | 17.95 · 51.3 | 18.29 · 51 | 22.25 · 52.7 | 34.95 · 58 | 216.14 · 64.3 |
| Fable 5.2 | AA | 3.740 · 50.6 | 4.612 · 53.5 | 11.003 · 58.1 | 18.260 · 59.0 | 32.630 · 61.6 |
| Fable 5.2 | FC | 2.0982 · 35.3 | 2.4824 · 38.8 | 6.7214 · 46.2 | 14.1875 · 50.2 | 44.703 · 48.2 |
| Fable 5.2 | CB | 4.26 · 53.4 | 5.01 · 54.2 | 10.51 · 56.5 | 17.84 · 58.8 | 48.11 · 61.3 |
| Fable 5.2 | BH | 24.32 · 41 | 26.55 · 41.5 | 46.67 · 43 | 61.01 · 49 | 139.65 · 58 |

Haiku 5.5, thousands of output tokens in AA: 39.8, 70.2, 109, 164, 281.

- **AA**, Artificial Analysis Intelligence Index v5.1 (`artificialanalysis.ai/models/claude-opus-5-6` and each model's page): independent; nine evaluations, not only coding.
- **FC**, FrontierCode 2.0 (chart of `anthropic.com/claude-opus-5-6-and-sonnet-5-6`): coding in Claude Code, but published by the vendor. Opus 5.6 stays between 55.7 and 57.6 at every effort, a spread that may mean nothing; its `max` covers 629 of 660 attempts.
- **CB**, CursorBench 4.1 (`cursor.com/evals`): coding, in another vendor's harness.
- **BH**, Bug Hunt Bench (`github.com/phuryn/bug-hunt-bench`), a score of 105, with 9 points of range on one same configuration. Opus 5.6 from its README of 2026-12-22 (276 rows), 3 runs each. Opus 5.5 at `high` reads 22.25 USD there too, by chance: `results/runs.csv` gives each run with its model id, 20.56, 21.47 and 24.73 for `claude-opus-5-6`, 23.03, 21.76 and 21.94 for `claude-opus-5-5`.

**What they show, and what they do not.** From `medium` to `high` Opus 5.6 costs 1.3 times more for +2.3, −0.3, +2.4 and +1.7 points (AA, FC, CB, BH); from `high` to `xhigh`, 1.6 times more for +0.8, +1.9, −0.1 and +5.3. Opus 5.6 at `low` scores above Sonnet 5.6 at `xhigh` in the three that have both. Fable 5.2 scores below Opus 5.6 at the same effort in the four and costs 3.4 times more at `high`; Anthropic still calls it its most capable model and sends to it the work where Opus at `xhigh` or `max` falls short (*Choosing the right model*, read 2026-12-22). All of them score work done alone, from one prompt: none measures a part of a plan with a reviewer behind it, nor a pair of models reading each other.

**Reviewing** has one source, CodeRabbit (`coderabbit.ai/blog/claude-opus-sonnet-5-6-code-review`, read 2026-12-21; one vendor, with no sample size or cost given). Known bugs found, `low` to `xhigh`: Opus 5.6 73.0, 73.8, 75.5 and 74.3 %; Sonnet 5.6 70.3, 70.3, 70.3 and 71.6 %. At `high` Opus 5.6 is right in 38.5 % of its comments, with 20.3 a pull request, against 54.7 % and 12.3 for Opus 5.5; a correct comment missing from the key counts as wrong.

## The week's limit

Read: 2026-12-27. What `scripts/spend.mjs` estimates a run's share of the week with (22, D-115). A dollar is the equivalent API price of `usage.mjs`, not money paid. USD that 1 % takes, at the normal rate:

| Plan | Opus, of the week | Fable, of the week | Fable, of its own limit | How it is known |
|---|---|---|---|---|
| Pro | 2.9 | — | — | estimated: a tenth of Ultra, by the official 1, 5 and 10; Fable is not in it, only with credits |
| Max | 13.9 | 6 | 3 | Opus measured: 13.9, 14.1 and 13.6 in three nearly whole weeks; Fable estimated, half of Ultra |
| Ultra | 29.5 | 12 | 6 | measured: Opus 29.0 and 30.0, in two stretches; Fable, in one alone |

- **Sonnet and Haiku** count as Opus for each dollar: not measured.
- **The promotion:** use takes half of the limit until 2027-01-04T00:00Z. Measured since 2026-12-21: Opus 64 to 68 USD for each point on Ultra.
- **The margin:** what a run really spent is between 0.7 and 1.9 times its estimate. Over the 21 measured runs (`scripts/test/fixtures/spend-runs.json`), 19 have an earlier one of their repo: the median is 1.04, and 14 fall inside; the worst, 2.86.
- **The pace:** 11.5 USD an hour, the median of 5 runs (9.6 to 23.9, waits included), until the repo has 3 of its own, whose waits are taken out. Hours read from the files' times, at most 3 between two; only the last 5 runs' are measured, and three of the others sit at that cap. The hours it gives, over the same 19: the median is 0.81, and 15 are within double.
- **The coordinator:** 9 % over the parts (7 to 9 % of a run), until a run of the repo has it measured.
- **A part with no size written** (a run of before 0.8) counts 3, the mean of the 140 measured: with it in place of every size of the earlier runs, the median is 0.96 and 14 of 19 fall inside, as with the sizes.
- **The next part's figure** is the launch's, not corrected by what the run has spent: replayed over the 21 runs, a correction spared the limit's cut to 0 to 3 parts of some 80 (D-115).
- **What credits pay** (`12429409` and `15424964`, read 2026-12-27): with them on, work goes on by itself past the 5-hour limit, the week's and Fable's own, and is charged, in Claude Code too; a verified Ultra account has no 5-hour limit, and a 5-hour window that `get_usage` lists shows it on any plan. The account's Settings › Usage turns them off, and «Adjust limit» there sets a monthly cap in money. Neither page says what becomes of work under way.
- **Not measured:** the 5-hour limit of Pro and Max, use outside the computer the figures come from, and the final review apart from the part whose session runs it.

How: every `get_usage` answer in one account's transcripts from 2026-11-30 to 2026-12-27 against the API price of the messages between two of them. Official pages, read 2026-12-26, under `support.claude.com/en/articles/`: `11647753` (the limits), `17728952` (Ultra), `11049741` (Max), `15424964` (Fable by plan), `19096155` (the promotion), `12429409` (credits).

## Bringing it up to date

1. Read each source above again, and the vendor's *Models*, *Effort* and *Pricing* pages; change the figures, the reading dates and the date at the top.
2. **A new version of a model with no data yet** takes its family's place at once: its id here and in `start.md` and `models.md`, since a session's subagents inherit its version; the vendor's default effort for the new one, not the old row's; its family's previous ratios and weight with † in every cell, until a source gives its cost by effort. A level does not spend the same from one version to the next: from Opus 5.5 to 5.6, over the same four sources, `low` went from 0.33 to 0.72 and `max` from 3.3 to 6.5. In USD per task, `low`, `high` and `max`, Opus 5.5 cost 1.164, 4.167 and 12.222 in AA; 0.7461, 2.423 and 12.8661 in FC; 1.43, 3.87 and 11.88 in CB; 8.34, 22.25 and 58.53 in BH (read 2026-12-21).
3. Copy into `models.md` the ratios, weights and row factors that changed, and into `usage.mjs` the prices.
4. The week's limit: measure it again once the promotion is over, and copy its figures into `spend.mjs`.
5. Run `node --test scripts/test/model-data.test.mjs`, and read `models.md` again: a starting point whose figures changed may no longer hold.
