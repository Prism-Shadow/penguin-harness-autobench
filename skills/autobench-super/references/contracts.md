# Project inputs and outputs

## Run configuration

Write `.autobench/workspaces/super/run_config.yaml` from the user's request. Accept free-form inputs. No user-written manifest is required.

| Field | Value |
|---|---|
| `schema_version`, `dataset_name` | Configuration version and dataset identifier |
| `domain`, `task_goal`, `target_count` | Capability, intended use and size |
| `seed_inputs`, `seed_notes`, `cutoff_date` | Starting material, scope for discovering more, access and revision limits |
| `enable_external_kb`, `kb_endpoint` | [Method research](../../autobench-meta/references/kb-query-protocol.md), enabled by default, and KB location |
| `generation`, `calibration_models` or `calibration_model` | Models, independent attempts and authorized tools |
| `budget` | Overall resource constraints and any solver limits explicitly requested by the user. Omit unspecified limits for Meta to design during Auto Research. |
| `reasoning_level` | `max` for every model in production and evaluation, including subagents and retries |
| `round_limit` | Last synthesis round, counting from `v0`. This only controls how many benchmark versions to produce. |
| `isolation` | Docker and Harbor settings, including any reserved held-out directory |
| `evaluation` | Scope, intended use, optional Judge revision and user constraints |

Carry `seed_notes` into every round. A fixed collection stays closed. If the user invites discovery, miners may choose original sources even with no initial files. Share only authorized inputs with each role. Keep credentials and private source paths out of the release.

## Evaluation conditions

Use the benchmark's [Evaluation](../../autobench-pipeline/references/00-global-rules.md#evaluation) from the first production trial through external assessment. Record the tested command and its effective settings in the frozen protocol. Every solver gets the same turn counting, time limits, tools and retry policy for a given task across stages and comparable rounds. Judge must use the published settings without local overrides.

Keep the number of synthesis rounds, time spent building and reviewing tasks, and the number of independent attempts separate from the solver budget. Calibration and Judge may use different model panels and repeat counts within scope. These choices never change how much time or how many turns one attempt gets.

- **Reasoning.** Set `max` explicitly for calibration, official answers, initial review, verification, arbitration and replacement reviewers. Record the model and effective effort for each attempt. If a runner cannot honor or confirm `max`, pause the affected work and report the mismatch. Never lower effort to fit a timeout or retry.
- **Solver experience.** Give the solver `instruction.md` verbatim and the original workspace, files, tools, network access and submission format. Keep solutions and tests hidden. Do not preprocess inputs or add previews, summaries, hints or intermediate results.
- **Comparable rounds.** Keep the Judge revision, solver models, repeat counts, reasoning levels, time and retry policies, and model assignments for initial review, verification and arbitration stable. The tasks and their published materials can change each round.

## Where to inspect a run

Paths are relative to `.autobench/`. Replace `v<t>` with the round identifier, such as `v0`.

| Question | Look here |
|---|---|
| Which rules did this run use? | `spec/current/` for active work, `archive/snapshots/spec_v<t>/` for a completed round and `spec_starter/` in the same snapshots directory for the initial copy |
| What did Meta decide? | `workspaces/meta/v<t>/pipeline_design.yaml` in the first round or `evolution_diff.yaml` later |
| What inputs and code produced the tasks? | `workspaces/pipeline/v<t>/workspace/` and `pipeline_scripts/` |
| Why did a draft change? | `workspaces/pipeline/v<t>/stage_logs/review_calibration/` and the round's design record |
| What was released? | `archive/published/v<t>/` |
| What feedback reached Meta? | `archive/traces/v<t>/` |
| How do rounds compare? | `workspaces/super/autobench_scoreboard.yaml` |

## Published input

Freeze `published_benchmark/` as a unit. It contains the [Harbor tasks](../../autobench-pipeline/references/00-global-rules.md#harbor-task) in `harbor_tasks/` and the tested entry point in `evaluation/`. A new release must run from these files and the documented dependencies alone. Include approved documentation and an optional manifest. Exclude Git history, private working files, author notes, prior submissions and logs. Keep links within their own component.

## Existing benchmarks

Start at [evaluation](../SKILL.md#3-coordinate-evaluation) with a frozen copy of the supplied benchmark. Use its own entry point or documented workflow if it predates the `evaluation/` layout. Check actual attempts against that workflow when calibration records are unavailable. Use an isolated workspace for each benchmark. Retain the benchmark identifier and actual Judge revision with the report. Compare only runs with equivalent evaluation conditions.
