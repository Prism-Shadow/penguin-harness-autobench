# Round lifecycle

The Super Agent manages the session history, storage and isolation. Paths below are relative to `.autobench/`. Run lifecycle commands as `node "$S/scripts/workspace-lifecycle.mjs" <command> "$ROOT" [round]` in the trusted coordinator workspace.

## Isolation during each round

Use the script's mount suggestions when launching Docker or Harbor. The script creates directories and checks integrity. The Super Agent enforces the actual mounts.

| Role | Read-only inputs | Writable workspace |
|---|---|---|
| Meta | Authorized seeds, prior round directories and released traces | `workspaces/meta/v<t>/`, current pipeline scripts and `spec/current/` stages 01–05 |
| Pipeline workers | Seeds, current spec and authorized prior pipeline rounds | `workspaces/pipeline/v<t>/` |
| Fresh Judge | Frozen `published_benchmark/` and any agreed common evaluation policy | New `workspaces/judge/v<t>_<uid>/` |
| Harbor solver | Public task instructions and task image | Its own disposable workspace |

Keep `eval_dev/`, `eval_heldout/` and Judge workspaces out of synthesis. Pipeline workers receive no Meta workspace. Each evaluation starts without access to the synthesis workspace or prior Judge folders. Build solver images from `environment/`. Keep solutions, tests, verifier logs and credentials hidden. Run the verifier after the solver exits.

## From generation to evaluation

1. Run `init-project` once. Reuse the existing manifest when resuming a project. If the user supplies a comparison policy, `freeze-judge-protocol` records its hash across rounds.
2. Run `init-meta-round` for each round. Preserve the previous spec before edits. If Meta declares `base_version`, use `restore-spec` with that version before applying changes. Global rules remain immutable.
3. After clean execution, run `verify-integrity` and `snapshot-spec`. Record task hashes, image digests and the inventory. Preserve each validated bundle under `archive/published/v<t>/`.
4. Use `init-judge` to prepare a fresh workspace. The [Super Agent schedules and tracks independent evaluation](../SKILL.md#3-coordinate-evaluation). Preserve the actual Judge revision, scope and run identifiers. Repeat `verify-integrity` on return.

## Feedback and recovery

The Super Agent saves the original results, then assembles `workspaces/meta/v<t>/traces/` and mirrors the directory to `archive/traces/v<t>/`. Include the following artifacts when available.

- The full report authorized for Meta, limitations and the relevant scoreboard history.
- A complete copy of the released execution records for the synthesized tasks, from `<judge_workspace>/public_traces/` to `judge_traces/`. Preserve the external report format. If an export is unavailable, record the gap. Never copy `judge_private/`, external evaluation sets, credentials or private deliberations.
- The pipeline's `preprocess_plan.md`, `v0_data_heuristics.md` and `stage_logs/`, including `stage_logs/review_calibration/`.

Update `last_runnable_round` for each intact, runnable, nonempty benchmark. A low score is evidence for the next round. Only a crash, invalid or empty benchmark, or failed integrity check triggers automatic recovery. Keep diagnostics and restore the last runnable spec if available. Resolve any integrity violation and verify again before continuing. With no runnable snapshot, report the blocker.

For an unavailable Judge or interrupted evaluation, keep the benchmark and record the outstanding work. Resume the same assessment under its original conditions when possible. Never turn missing results into a score or a generation failure. A changed benchmark, policy or Judge revision requires a distinct assessment.

## Scoreboard and final report

Maintain `workspaces/super/autobench_scoreboard.yaml` across rounds. Record the version and spec changes, sources, valid task count, yield, throughput, review and calibration outcomes, report paths, Judge revision, findings and limitations. Preserve reported units and missing values. Compare results only under equivalent evaluation conditions.

Record synthesis and Judge costs separately, including costs from failed attempts. Use `penguin cost --by session --json` or token usage with Penguin's MMSP peak/off-peak catalog rates for `cache_read`, `cache_write` and `output`. Count each session once. Report per-model solve costs, cost per valid task and cumulative USD. Leave unavailable figures and ratios with zero denominators unset.

After the requested rounds, present the evolution across versions and the path to the most suitable runnable release for the user's goal.
