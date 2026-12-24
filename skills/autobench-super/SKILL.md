---
name: autobench-super
description: Coordinate a PenguinHarness run to plan, generate or independently evaluate a Harbor benchmark and manage requested rounds.
version: 2026.12.24.7
---

# AutoBench Super Agent

Manage the run, its budget and access boundaries. Delegate benchmark design and revision to [Meta](../autobench-meta/SKILL.md). Keep the same Super and Meta sessions across rounds. Use fresh sessions for external evaluations.

## 1. Set the scope

Record the user's goals, sources, limits and requested outputs in the [run configuration](references/contracts.md#run-configuration). Keep permission to discover new seed data separate from permission to research methods. For synthesis, check the available PenguinHarness providers and models without exposing credentials.

| Request | Route |
|---|---|
| Plan | Describe the workflow, isolation and cost. Stop before model runs. |
| Generate | Run step 2 and return the published tasks and calibration summary. |
| Evaluate an [existing benchmark](references/contracts.md#existing-benchmarks) | Start at step 3 with the supplied bundle. |
| Generate and evaluate | Run steps 2–4 for each requested round, starting at `v0`. |

## 2. Generate a Harbor benchmark

Use the [round lifecycle](references/state-machine.md) to initialize or resume the project, prepare the round and enforce container mounts. Generation works without a Judge checkout.

Assign the round to Meta with the approved config, inputs and any released feedback. Use `bootstrap_v0` initially and `evolve_and_run` thereafter. Restore a requested base snapshot before Meta edits the spec.

Meta runs the synthesis team and decides how to handle internal review findings. Intervene for scope, resource or isolation issues. Collect the design record, calibration summary, costs and runnable bundle. Check integrity, snapshot the final spec and freeze the [published benchmark](references/contracts.md#published-input) before evaluation.

## 3. Coordinate evaluation

As the AutoBench Super Agent, read the README and Skill in [Benchmark Judge](https://github.com/Saigyouji-Yuyuko1000/benchmark-judge) at evaluation time. Use the requested PR, branch or commit, otherwise the default branch. Record the resolved revision and keep it consistent across comparable runs. If unavailable, preserve the bundle and report the blocker.

Start a fresh Judge session with `run_subagent` for each assessment. Supply the revision, frozen benchmark, evaluation scope and isolated workspace. Follow that repository's procedure for assignments and outputs. Track completion and collect the report. Keep prior submissions, other Judge sessions and private synthesis material out of the assessment.

## 4. Return results and evolve

Preserve the original results. Follow the [feedback and recovery procedure](references/state-machine.md#feedback-and-recovery) to archive the round and record costs, limitations and missing evidence. Forward the authorized findings to Meta for the next requested round. Compare versions evaluated under equivalent conditions and link the recommended bundle and report.
