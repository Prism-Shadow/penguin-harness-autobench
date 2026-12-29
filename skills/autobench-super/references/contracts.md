# Project inputs and outputs

## Run configuration

Super translates the user's request into `.autobench/workspaces/super/run_config.yaml`. Accept free-form requests. Apply the [global rules](../../autobench-pipeline/references/00-global-rules.md) and leave open design choices to Meta.

| Source | Fields | What to record |
|---|---|---|
| Project | `schema_version`, `dataset_name` | Configuration version and identifier |
| User goal | `domain`, `task_goal`, `target_count` | Capability, intended use and size |
| Source permissions | `seed_inputs`, `seed_notes`, `cutoff_date` | Starting material, discovery permissions and revision limits |
| Method research | `enable_external_kb`, `kb_endpoint` | [Research settings](../../autobench-meta/references/kb-query-protocol.md), enabled by default |
| Run scope | `generation`, `calibration_models` or `calibration_model`, `evaluation` | Models, independent attempts, authorized tools, assessment scope and optional Judge revision |
| Run limits | `round_limit`, `budget` | Last synthesis round counting from `v0`, overall resources and any explicit user limits on a solver attempt |
| Global rules | `reasoning_level`, `isolation` | `max`, Docker and Harbor settings, including any reserved held-out directory |

Carry `seed_notes` into every round. A fixed collection stays closed. When discovery is authorized, miners may find original sources even without seed files. Keep credentials and private source paths out of the release.

**Leave unspecified solver limits unset.** A request for three benchmark versions sets the round count. It says nothing about the time, turns or tool calls available to solve one task. Meta decides those during Auto Research.

## Evaluation conditions

After calibration, Super records the tested [Evaluation](../../autobench-pipeline/references/00-global-rules.md#evaluation) in `judge_protocol.md`. Use the conditions of the first external assessment as the baseline for comparison.

| Source | Keep fixed for the comparison |
|---|---|
| Global rules | `max` for solvers and all review roles, including replacement reviewers and retries. Confirm actual effort per request. Never lower it to meet a timeout. |
| Tested Evaluation | Command, container setup, original inputs for each task, tools, network access, submission format, turn counting, time limits and retry policy. Judge runs it without local overrides. |
| Assessment plan | Judge revision, solver panel, repeat counts and model assignments for initial review, verification and arbitration. |

Calibration and Judge may use different model panels or repeat counts. For a given task, one attempt gets the same conditions in both stages. Meta may revise the tasks in a later round. If the way solvers work changes, [recalibrate affected tasks and report separately](../../autobench-meta/references/evolution-policy.md#choose-a-revision).

## Where to inspect a run

Paths are relative to `.autobench/`. Replace `v<t>` with the round identifier, such as `v0`.

| Question | Look here |
|---|---|
| What did the user request? | `workspaces/super/run_config.yaml` |
| What was fixed for the external comparison? | `judge_protocol.md` after calibration |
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
