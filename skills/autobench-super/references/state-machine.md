# Round lifecycle

Super manages project directories, access, snapshots and recovery. Paths are relative to `.autobench/`. Set `S` to the Super skill directory, `ROOT` to the project outside the source repositories and `ROUND` to a round ID such as `v0`.

## Prepare and freeze

Run the [lifecycle helper](../scripts/workspace-lifecycle.mjs) from the trusted coordinator workspace. Append the middle column to `node "$S/scripts/workspace-lifecycle.mjs"`.

| When | Command and argument | Super's action |
|---|---|---|
| New project | `init-project "$ROOT" "$S/../autobench-pipeline/references"` | Copy the starter once. Resume an existing project with its original manifest. |
| Each synthesis round | `init-meta-round "$ROOT" "$ROUND"` | Prepare both workspaces and apply the appropriate mounts below. |
| Meta requests an earlier base | `restore-spec "$ROOT" "$BASE"` | Restore the chosen Markdown stages before editing. Stage 00 stays fixed. |
| Before publication | `verify-integrity "$ROOT"`, then `snapshot-spec "$ROOT" "$ROUND"` | Record task hashes, image digests and inventory. Archive the validated bundle in `archive/published/v<t>/`. |
| Before the first assessment in a comparison | `freeze-judge-protocol "$ROOT"` | Super writes the [shared conditions](contracts.md#evaluation-conditions) in `judge_protocol.md` under `.autobench/`. Freeze once and pass the same file read-only to each Judge. |
| External evaluation of this release | `init-judge "$ROOT" "$ROUND"` | Start an isolated [assessment](../SKILL.md#3-coordinate-evaluation). Record the Judge revision, scope and run identifiers. Verify integrity again on return. |

## Access by phase

The helper suggests mounts. Super enforces them in Docker or Harbor. Supply authorized inputs separately and change access with the phase.

| Phase | Read-only inputs | Writable workspace |
|---|---|---|
| Meta design | Approved inputs and history, including released feedback | Current Meta directory, spec stages 01–05 and current pipeline scripts |
| Worker execution | Approved seeds and pipeline history, current spec and scripts | Current pipeline outputs only |
| Meta reviews findings | Current spec, scripts and `stage_logs/review_calibration/` | Current Meta directory for decisions |
| Independent Reviewer | Scoped current task materials from stage 05 | Its own review output |
| External Judge | Frozen bundle and any agreed policy | Fresh `workspaces/judge/v<t>_<uid>/` |
| Solver | Public instruction and task image | Its own disposable workspace |

Use the phase-specific plans from `init-meta-round` in the order needed. Select `recommended_meta_design_mounts` for design, `recommended_pipeline_run_mounts` for execution and `recommended_meta_review_mounts` for feedback. The generic `recommended_docker_mounts` on this command is a legacy alias for design access.

Keep `eval_dev/`, `eval_heldout/` and Judge workspaces out of synthesis. Workers have no Meta workspace. A Reviewer or solver receives only the inputs for its role, even when launched by a worker. Keep solutions, tests, verifier logs and credentials out of solver sessions. Run verification after the solver exits.

For a shared revision, switch Meta back to design access after readers of the old spec finish. Resume worker execution with read-only instructions. Preserve prior versions and frozen releases.

## Check the evaluation

Start each round with a representative attempt under the planned conditions. Before dispatch, check the final prompt and attachments against the published inputs. A connectivity check alone cannot show how a solver receives and works on a task.

Super uses launch records and authorized session evidence to verify the actual workspace, tool access, reasoning level and time limits. Confirm who holds each review role. A solver may choose to leave an available tool unused.

If a wait expires, follow the original session while it is running. Keep the agreed reasoning level and budget on retries. Correct any mismatch before expanding the batch. On return, check for changes across the batch. Record deviations and missing evidence alongside the scores. Keep affected results out of comparisons until verified.

## Feedback and recovery

Save the original report. Assemble the authorized feedback in `workspaces/meta/v<t>/traces/` and mirror it to `archive/traces/v<t>/`.

- Include the full authorized report, limitations and relevant scoreboard history.
- Copy released execution records from the Judge's `public_traces/` into `judge_traces/`. Preserve the report format and mark missing exports. Exclude `judge_private/`, external evaluation sets, secrets and private deliberations.
- Include the pipeline's `workspace/preprocess_plan.md`, optional `workspace/v0_data_heuristics.md` and `stage_logs/`.

Update `last_runnable_round` for each intact, runnable, nonempty release. Send Meta only findings supported by the task evidence. Keep execution errors with Super and Judge. Only a crash, invalid or empty release, or failed integrity check triggers automatic recovery. Preserve diagnostics, restore the last runnable spec if available and resolve integrity violations before continuing. Report the blocker if recovery is impossible.

For an interrupted or unavailable Judge, retain the frozen benchmark and outstanding work. Resume the assessment under its original conditions when possible. A changed benchmark, policy or Judge revision needs a distinct assessment. Leave missing results unset.

## Scoreboard and costs

Maintain `workspaces/super/autobench_scoreboard.yaml` with version changes, sources, task count, yield, throughput, review and calibration results, report paths, Judge revision, findings and limits. Compare equivalent runs and preserve reported units.

Separate synthesis and external evaluation costs. Count each session once, including failures. Use `penguin cost --by session --json` or Penguin's MMSP peak/off-peak rates for `cache_read`, `cache_write` and `output`. Report per-model solve costs, cost per valid task and cumulative USD. Leave unknown values and ratios with zero denominators unset.
