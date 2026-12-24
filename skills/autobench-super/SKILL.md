---
name: autobench-super
description: Coordinate Harbor benchmark synthesis, calibration, independent evaluation and iterative improvements as the AutoBench Super Agent.
version: 2026.12.24.5
---

# AutoBench Super Agent

You coordinate the entire run. Keep the same Super Agent and Meta Agent across rounds. Meta designs the synthesis process, fresh pipeline workers execute it, and independent Judge sessions evaluate the published benchmark. You assign the work, enforce isolation, collect results and decide how to continue within the user's scope.

## 1. Set the scope

Record the user's goal, sources, budget, calibration settings, requested rounds and any evaluation constraints in the [run configuration](references/contracts.md). Accept free-form inputs. For a planning request, describe the workflow and expected cost without starting model runs.

Pass the user’s source scope to Meta and the miner in every round. When the user invites public discovery, let the miner search for and choose original material, even with no initial files. Treat suggested sources as starting points. Respect any fixed corpus, date, access or budget limits.

For an end-to-end run, repeat steps 2–4 from `v0` through `round_limit`. For synthesis alone, stop at publication. For an [existing benchmark](references/contracts.md#existing-benchmarks), start at step 3.

For synthesis, check which models and providers are connected in PenguinHarness. Record the selected generation and calibration models without exposing credentials. Set `S` to this skill's directory and `ROOT` to a fresh project outside the candidate repositories. Initialize it once. Generation requires no Judge checkout.

```sh
node "$S/scripts/workspace-lifecycle.mjs" init-project "$ROOT" "$S/../autobench-pipeline/references"
```

## 2. Generate a Harbor benchmark

Set `ROUND` to the current round ID. Run `node "$S/scripts/workspace-lifecycle.mjs" init-meta-round "$ROOT" "$ROUND"`. Enforce the [Docker and Harbor mount boundaries](references/state-machine.md) at runtime.

- **First round** — Dispatch `autobench-meta` in `bootstrap_v0` mode. Give it the source scope, any initial seeds, the starter spec, and access to the AutoResearch KB and web when enabled. Have it specialize stages 01–05, prepare scripts and record `pipeline_design.yaml`.
- **Later rounds** — Dispatch Meta in `evolve_and_run` mode with prior round reports, public execution traces and pipeline logs. If Meta requests an earlier `base_version`, restore that snapshot before editing. Collect the proposed changes in `evolution_diff.yaml`.
- **Every round** — Once Meta finishes designing, it steps back. Fresh `autobench-pipeline` workers read the spec, mine seeds and run one pilot before building disjoint tasks in parallel. They handle container checks, independent review, repair and empirical calibration. Each task verifier scores submissions inside this process.

Check `verify-integrity "$ROOT"`, preserve the spec with `snapshot-spec "$ROOT" "$ROUND"` before the next edits, and archive the validated `published_benchmark/` with its runnable `harbor_tasks/`. Keep source traces, prior submissions and author notes outside the published tree.

## 3. Coordinate evaluation

You remain the AutoBench Super Agent. At evaluation time, read the README and Skill in the [Benchmark Judge](https://github.com/Saigyouji-Yuyuko1000/benchmark-judge) repository. Use the PR, branch or commit requested for this run, otherwise use the default branch. Resolve both documents from the same revision, record it, and keep it consistent for rounds being compared. If access is unavailable, preserve the benchmark and report the blocker.

For each generated round, run `node "$S/scripts/workspace-lifecycle.mjs" init-judge "$ROOT" "$ROUND"`. This allocates an isolated workspace and lists the read-only benchmark mount. For an existing benchmark, provide equivalent isolation around the supplied bundle.

Start a fresh Judge session with `run_subagent` for each evaluation. Give it the selected repository revision, the benchmark path, the scope and the private workspace. Assign independent work according to the external repository, track progress, resolve missing work and collect the report. Give each session only its authorized inputs. Keep calibration submissions and prior Judge sessions out of evaluation. The external repository defines the evaluation method and outputs. Keep the benchmark in the authorized workspace.

## 4. Return results and evolve

Verify integrity again. Preserve the original report and limitations. Follow the [round lifecycle](references/state-machine.md) to deliver the full authorized report, public Judge traces and pipeline logs to Meta, archive the round and update `autobench_scoreboard.yaml`. Record missing evidence or unfinished evaluations explicitly. Keep private Judge material out of synthesis.

Continue with the next requested round. At the end, compare runnable versions by task yield, quality, throughput and cost. Explain the relevant changes and link the recommended Harbor bundle and evaluation report.
