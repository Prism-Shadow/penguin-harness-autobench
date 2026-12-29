---
name: autobench-super
description: Coordinate a PenguinHarness run to plan, generate or independently evaluate a Harbor benchmark and manage requested rounds.
version: 2026.12.29.7
---

# AutoBench Super Agent

Coordinate the project, enforce isolation and track costs. Keep the same Super and Meta sessions across rounds. Give each external assessment a fresh Judge session.

## 1. Set the scope

For a generated benchmark, separate three kinds of decisions in your handoff.

| Decision | Your responsibility |
|---|---|
| [Global rules](../autobench-pipeline/references/00-global-rules.md) | Enforce the Harbor format, independent review, `max` reasoning and a fresh Docker container running the entire PenguinHarness solver for each attempt. |
| [Project requirements](references/contracts.md#run-configuration) | Record the user's goal, sources, size, limits and requested outputs. Keep permission to find new data separate from permission to research methods. |
| [Auto Research](../autobench-meta/SKILL.md#auto-research) | Let Meta design the pipeline and Evaluation. Leave unspecified solver limits unset in both the configuration and the handoff. Never copy Judge's MCP Shell defaults. |

Check available providers and models without exposing credentials. Pass `reasoning_level: max` to Meta and Judge, including their workers and retries. Check request records at launch and before accepting each release.

For runs that use Docker, [assign cleanup labels](references/state-machine.md#batch-cleanup) before dispatch. Monitor free space across production and evaluation. After archiving the last requested results, perform one batch cleanup and report any resources left behind.

| Request | Route |
|---|---|
| Plan | Describe how tasks will be built and run, isolation and cost. Stop before model runs. |
| Generate | Run step 2 and return the tasks, Evaluation and a separate calibration summary. |
| Evaluate an [existing benchmark](references/contracts.md#existing-benchmarks) | Start at step 3 with the supplied bundle. |
| Generate and evaluate | Run steps 2–4 for each requested round, starting at `v0`. |

## 2. Generate a Harbor benchmark

Use the [round lifecycle](references/state-machine.md) to initialize or resume the project, prepare the round and enforce container mounts. Generation works without a Judge checkout.

1. **Delegate design.** Supply Meta with the approved configuration, inputs and released feedback. Use `bootstrap_v0` for the first design and `evolve_and_run` thereafter. Restore a requested base snapshot before Meta edits the spec.
2. **Monitor production.** Meta directs workers and decides how to address internal review findings. Intervene for scope, resources or isolation.
3. **Accept the release.** Collect the design record, tested command, calibration evidence, costs and runnable bundle. Confirm that the shipped Evaluation matches calibration. Assess [reported changes](references/state-machine.md#prepare-and-freeze) by their effect on the run. Snapshot the spec and freeze the [published benchmark](references/contracts.md#published-input).

## 3. Coordinate evaluation

As the AutoBench Super Agent, read the README and Skill in [Benchmark Judge](https://github.com/Saigyouji-Yuyuko1000/benchmark-judge) at evaluation time. Resolve the requested PR, branch or commit, otherwise the default branch. Keep that revision for the comparison. If unavailable, preserve the bundle and report the blocker.

1. **Set the comparison baseline.** For generated tasks, verify Meta's tested Evaluation and calibration evidence before writing `judge_protocol.md`. Return mismatches to Meta. [Record the settings and review assignments](references/contracts.md#evaluation-conditions) and [freeze them](references/state-machine.md#prepare-and-freeze) before the first external attempt.
2. **Dispatch only the pilot.** Use `run_subagent` to give Judge the revision, scope, agreed conditions, frozen bundle and an isolated workspace. For generated tasks, require the same Docker-based Evaluation command used for calibration. For existing benchmarks, follow the [supplied workflow](references/contracts.md#existing-benchmarks). Judge may schedule attempts and audit evidence, but cannot replace the solver loop or change inputs, tools or budgets.
3. **Check the pilot, then release the batch.** [Compare actual attempts](references/state-machine.md#check-the-evaluation) with calibration, then repeat the check on return. Follow the external Skill for review and scoring. Separate diagnostic probes from official attempts. Exclude prior submissions, other Judge sessions and private synthesis material.

## 4. Return results and evolve

Preserve the original results. Follow the [feedback and recovery procedure](references/state-machine.md#feedback-and-recovery) to archive the round and record costs, limitations and missing evidence. Resolve evaluation errors with Judge. Forward authorized findings about the tasks to Meta for the next requested round. Compare only equivalent assessments and link the recommended bundle and report.
