# Round lifecycle

Super manages project directories, access, snapshots and recovery. Paths are relative to `.autobench/`. Set `S` to the Super skill directory, `ROOT` to the project outside the source repositories and `ROUND` to a round ID such as `v0`.

## Prepare and freeze

Run the [lifecycle helper](../scripts/workspace-lifecycle.mjs) from the trusted coordinator workspace. Append the middle column to `node "$S/scripts/workspace-lifecycle.mjs"`.

| When | Command and argument | Super's action |
|---|---|---|
| New project | `init-project "$ROOT" "$S/../autobench-pipeline/references"` | Copy the starter once. Resume an existing project with its original manifest. |
| Each synthesis round | `init-meta-round "$ROOT" "$ROUND"` | Prepare both workspaces and apply the appropriate mounts below. |
| Meta requests an earlier base | `restore-spec "$ROOT" "$BASE"` | Restore the chosen stages 01–05. Leave project-wide rules in place. |
| Before publication | `verify-integrity "$ROOT"`, then `snapshot-spec "$ROOT" "$ROUND"` | Record task hashes, image digests and inventory. Archive `harbor_tasks/` and the tested `evaluation/` directory together in `archive/published/v<t>/`. |
| After the first release is calibrated, before external assessment | `freeze-judge-protocol "$ROOT"` | Super records the [verified conditions](contracts.md#evaluation-conditions) from Evaluation in `.autobench/judge_protocol.md`. For a supplied benchmark, use its existing conditions. Freeze once and pass the same file read-only to each Judge. |
| External evaluation of a generated release | `init-judge "$ROOT" "$ROUND" --generated` | Require `evaluation/` alongside `harbor_tasks/`. Omit `--generated` for a supplied benchmark. Record the Judge revision, scope and run identifiers. Verify integrity again on return. |

The helper lists edits to the global rules or comparison protocol under `changes`. Super judges their impact from the actual run settings. Continue after wording or formatting edits. If a change affects how a task is solved or judged, keep the affected results separate and follow the [evaluation conditions](contracts.md#evaluation-conditions). A missing or unusable document still needs repair.

## Access by phase

The helper suggests mounts. Super enforces them in Docker or Harbor. Supply authorized inputs separately and change access with the phase.

| Phase | Read-only inputs | Writable workspace |
|---|---|---|
| Meta design | Approved inputs and history, including released feedback | Current Meta directory, spec stages 01–05, pipeline scripts and `published_benchmark/evaluation/` |
| Worker execution | Approved seeds and pipeline history, current spec, scripts and `evaluation/` | Current pipeline outputs only |
| Meta reviews findings | Current spec, scripts and `stage_logs/review_calibration/` | Current Meta directory for decisions |
| Independent Reviewer | Scoped current task materials from stage 05 | Its own review output |
| External Judge | Frozen bundle and any agreed policy | Fresh `workspaces/judge/v<t>_<uid>/` |
| Solver for a generated task | Public instruction and task image | Fresh Docker container running the full PenguinHarness solver |

Use the phase-specific plans from `init-meta-round` in the order needed. Select `recommended_meta_design_mounts` for design, `recommended_pipeline_run_mounts` for execution and `recommended_meta_review_mounts` for feedback. Meta prepares Evaluation in `evaluation_dir`. Workers use that directory read-only and keep results outside the bundle.

Keep `eval_dev/`, `eval_heldout/` and Judge workspaces out of synthesis. Workers have no Meta workspace. A Reviewer or solver receives only the inputs for its role, even when launched by a worker. Keep solutions, tests, verifier logs and credentials out of solver sessions. Run verification after the solver exits.

For a shared revision, switch Meta back to design access after readers of the old spec finish. Resume worker execution with read-only instructions. Preserve prior versions and frozen releases.

## Check the evaluation

For a generated benchmark, use the calibrated entry point in the returned `evaluation_dir`. If it is missing or unusable, stop the handoff and report the release defect to Meta. Do not substitute another runner.

Dispatch a pilot covering each distinct solver configuration, including models shared with calibration. Judge writes new results in its own workspace. For generated benchmarks, compare the pilot with [internal calibration](../../autobench-pipeline/references/05-review-calibrate.md#calibrate-with-real-attempts) and the frozen protocol.

| Evidence | What Super checks |
|---|---|
| Final prompt and attachments | The solver received the published task verbatim and only its public inputs. |
| Container mounts, processes and tool records | Each generated attempt ran the full PenguinHarness solver in its own Docker container. The server and native tools ran there. Private files stayed inaccessible. |
| Launch and session records | The command, workspace, tools, turn counting, timeouts and stopping behavior matched Evaluation. A solver may leave a tool unused or answer incorrectly. |
| Request metadata and review assignments | Each solver and reviewer used `max`, including retries. Check each role as it starts. Confirm who actually performed it. |

Release the batch in a separate dispatch only when the conditions match. A configuration file alone cannot establish what ran.

If a wait expires, follow the original session while it is running. Keep the agreed reasoning level and budget on retries. Correct any mismatch before expanding the batch. On return, check for changes across the batch. Record deviations and missing evidence alongside the scores. Keep affected results out of comparisons until verified.

## Feedback and recovery

Save the original report. Assemble the authorized feedback in `workspaces/meta/v<t>/traces/` and mirror it to `archive/traces/v<t>/`.

- Include the full authorized report, limitations and relevant scoreboard history.
- Copy released execution records from the Judge's `public_traces/` into `judge_traces/`. Preserve the report format and mark missing exports. Exclude `judge_private/`, external evaluation sets, secrets and private deliberations.
- Include the pipeline's `workspace/preprocess_plan.md`, optional `workspace/v0_data_heuristics.md` and `stage_logs/`.

Update `last_runnable_round` for each intact, runnable, nonempty release. Keep dispatch errors with Super and Judge. Send Meta supported findings about the tasks or Evaluation for revision in the next round. Only a crash, invalid or empty release, or failed integrity check triggers automatic recovery. Preserve diagnostics, restore the last runnable spec if available and resolve integrity violations before continuing. Report the blocker if recovery is impossible.

For an interrupted or unavailable Judge, retain the frozen benchmark and outstanding work. Resume the assessment under its original conditions when possible. A changed benchmark, policy or Judge revision needs a distinct assessment. Leave missing results unset.

## Batch cleanup

From the trusted host, run `python3 "$S/scripts/docker_batch.py" labels "$ROOT/.autobench"` once. Reuse the returned labels across rounds, including retries. Give Meta and Judge the labels for their launchers. Apply each kind's exact label only to disposable resources the project creates. Keep the marker and Docker socket outside task containers.

Wait until generation, calibration, verification and Judge have finished. Check the archived release and results, then run the following once for the project. For a cancelled run, first preserve the available evidence. Leave suspended work intact.

```sh
python3 "$S/scripts/docker_batch.py" plan "$ROOT/.autobench"
python3 "$S/scripts/docker_batch.py" clean "$ROOT/.autobench"
```

Check the plan before removal. If disk pressure threatens the next dispatch, pause new work, drain active attempts and preserve progress before an early cleanup. Record free space before and after. Retain resources of uncertain ownership. Never prune the shared daemon or its build cache. If a run needs a private builder, record its identity at creation and retire it separately after its last use.

## Scoreboard and costs

Maintain `workspaces/super/autobench_scoreboard.yaml` with version changes, sources, task count, yield, throughput, review and calibration results, report paths, Judge revision, findings and limits. Compare equivalent runs and preserve reported units.

Separate synthesis and external evaluation costs. Count each session once, including failures. Use `penguin cost --by session --json` or Penguin's MMSP peak/off-peak rates for `cache_read`, `cache_write` and `output`. Report per-model solve costs, cost per valid task and cumulative USD. Leave unknown values and ratios with zero denominators unset.
