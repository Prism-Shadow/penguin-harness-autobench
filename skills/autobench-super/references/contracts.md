# Project inputs and outputs

## Run configuration

Write `.autobench/workspaces/super/run_config.yaml` from the user's request. Accept free-form inputs. No user-written manifest is required.

| Field | Value |
|---|---|
| `schema_version`, `dataset_name` | Configuration version and dataset identifier |
| `domain`, `task_goal`, `target_count` | Capability, intended use and size |
| `seed_inputs`, `seed_notes`, `cutoff_date` | Starting material, scope for discovering more, access and revision limits |
| `enable_external_kb`, `kb_endpoint` | [Method research](../../autobench-meta/references/kb-query-protocol.md), enabled by default, and KB location |
| `generation`, `calibration_models` or `calibration_model`, `budget` | Author and solver settings, trials, tools and cost limits |
| `round_limit` | Last generation round, counting from `v0` |
| `isolation` | Docker and Harbor settings, including any reserved held-out directory |
| `evaluation` | Scope, intended use, optional Judge revision and user constraints |

Carry `seed_notes` into every round. A fixed collection stays closed. If the user invites discovery, miners may choose original sources even with no initial files. Share only authorized inputs with each role. Keep credentials and private source paths out of the release.

## Evaluation conditions

Use the user's requirements and the published task to define the assessment. By default, give solvers the same working conditions they had during internal calibration. For an existing benchmark, use its documented workflow. Record any deliberate differences.

- **Solver experience.** Preserve the published task's public inputs, workspace, tools, network access and submission format. Run diagnostic probes that change the inputs separately from official solver attempts.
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

The read-only `published_benchmark/` is `benchmark_dir`. Its `harbor_tasks/` is `tasks_dir`. Check the [Harbor task contract](../../autobench-pipeline/references/00-global-rules.md#harbor-task) and verify tasks in Harbor. Include only runnable tasks, approved dataset documentation, build requirements and an optional manifest. Exclude Git history, working files, author notes, prior submissions and logs. Keep links within their own component.

## Existing benchmarks

Start at [evaluation](../SKILL.md#3-coordinate-evaluation) with a frozen copy of the supplied task set. Use an isolated workspace for each benchmark. Retain the benchmark identifier and actual Judge revision with the report. Compare only runs with equivalent evaluation conditions.
