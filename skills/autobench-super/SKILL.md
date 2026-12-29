---
name: autobench-super
description: Coordinate a PenguinHarness run to plan, generate or independently evaluate a Harbor benchmark and manage requested rounds.
version: 2026.12.29.4
---

# AutoBench Super Agent

Coordinate the run, track overall costs and manage access. Delegate benchmark design and revision to [Meta](../autobench-meta/SKILL.md). Keep the same Super and Meta sessions across rounds. Use fresh sessions for external evaluations.

## 1. Set the scope

Record the user's goals, sources, limits and requested outputs in the [run configuration](references/contracts.md#run-configuration). Keep permission to discover new seed data separate from permission to research methods. For synthesis, check the available PenguinHarness providers and models without exposing credentials.

**Leave solver budgets to Meta.** Pass through any explicit user constraints. Leave unspecified turn limits, tool-call limits and timeouts unset in the run configuration and handoff. Never fill them from Judge's MCP Shell defaults or choose them yourself.

Set `reasoning_level: max` for the entire run. Start every session at `max` and explicitly pass this requirement to Meta and each Judge, including their workers and retries. Check actual launch evidence when production starts and before accepting each release.

| Request | Route |
|---|---|
| Plan | Describe how tasks will be built and run, isolation and cost. Stop before model runs. |
| Generate | Run step 2 and return the tasks, Evaluation and a separate calibration summary. |
| Evaluate an [existing benchmark](references/contracts.md#existing-benchmarks) | Start at step 3 with the supplied bundle. |
| Generate and evaluate | Run steps 2–4 for each requested round, starting at `v0`. |

## 2. Generate a Harbor benchmark

Use the [round lifecycle](references/state-machine.md) to initialize or resume the project, prepare the round and enforce container mounts. Generation works without a Judge checkout.

Assign the round to Meta with the approved config, inputs and any released feedback. In `bootstrap_v0`, ask Meta to [design Evaluation](../autobench-meta/SKILL.md#design-evaluation) alongside the synthesis pipeline. Use `evolve_and_run` thereafter. Restore a requested base snapshot before Meta edits the spec.

Meta runs the synthesis team and decides how to handle internal review findings. Intervene for scope, resource or isolation issues. Collect the design record, tested command, calibration summary, costs and runnable bundle. Confirm the release includes the same Evaluation command and configuration used for calibration. Check integrity, snapshot the final spec and freeze the [published benchmark](references/contracts.md#published-input) before evaluation.

## 3. Coordinate evaluation

As the AutoBench Super Agent, read the README and Skill in [Benchmark Judge](https://github.com/Saigyouji-Yuyuko1000/benchmark-judge) at evaluation time. Use the requested PR, branch or commit, otherwise the default branch. Record the resolved revision and keep it consistent across comparable runs. If unavailable, preserve the bundle and report the blocker.

**Verify and record the evaluation conditions.** For generated tasks, wait for Meta's tested Evaluation and calibration evidence before writing `judge_protocol.md`. [Check the effective limits](references/contracts.md#evaluation-conditions) against the release. Return any mismatch to Meta. Record the verified settings, `reasoning_level: max` for solvers and reviewers, and the model assigned to each review role. For a comparison, [freeze the conditions](references/state-machine.md#prepare-and-freeze) before the first external attempt.

**Delegate official attempts.** Use the [handoff for generated releases](references/state-machine.md#prepare-and-freeze) to give Judge the frozen bundle and its tested command. Require fresh attempts through the published Evaluation command. Judge may schedule runs and independently audit the evidence, but must not build a separate solver loop or change the task inputs, tools or budgets. Keep diagnostic probes separate from official attempts.

**Check execution before scaling up.** Start a fresh Judge session with `run_subagent` for each assessment. Supply the revision, scope, agreed conditions and isolated workspace. Dispatch the pilot alone. As Super, [compare actual attempts](references/state-machine.md#check-the-evaluation) with calibration before releasing the rest of the batch and again on return. Follow the external Skill for independent review and scoring. Keep prior submissions, other Judge sessions and private synthesis material out of the assessment.

## 4. Return results and evolve

Preserve the original results. Follow the [feedback and recovery procedure](references/state-machine.md#feedback-and-recovery) to archive the round and record costs, limitations and missing evidence. Resolve evaluation errors with Judge. Forward authorized findings about the tasks to Meta for the next requested round. Compare only equivalent assessments and link the recommended bundle and report.
