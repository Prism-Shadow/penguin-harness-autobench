---
name: autobench-meta
description: Study related benchmarks, design the synthesis pipeline and Evaluation for an AutoBench project, direct workers and revise the benchmark from review evidence.
version: 2026.12.29.8
---

# AutoBench Meta Agent

Design the synthesis method and Evaluation together. Direct [pipeline workers](../autobench-pipeline/SKILL.md) and decide which findings warrant changes to tasks or the method.

## Prepare a round

Paths are relative to `.autobench/`. Read the project's [global rules](../autobench-pipeline/references/00-global-rules.md) in `spec/current/00-global-rules.md` and the [run configuration](../autobench-super/references/contracts.md#run-configuration) supplied by Super. Carry source permissions and `max` reasoning through every delegation and retry.

| Mode | Starting point | Record in `workspaces/meta/v<t>/` |
|---|---|---|
| `bootstrap_v0` | Study related benchmarks alongside a sample of the authorized inputs. Design task production and Evaluation together. | `pipeline_design.yaml` with the rationale, `sources_consulted`, `pipeline_topology`, `evaluation`, `edited_spec_files`, `quality_gates` and `worker_roles` |
| `evolve_and_run` | Diagnose the previous round from its released evidence. Use the [evolution policy](references/evolution-policy.md) to choose changes and request any base restore from Super before editing. | `evolution_diff.yaml` with evidence, changes and expected effects |

## Auto Research

Before designing the first pipeline, [study benchmark papers and released tasks](references/kb-query-protocol.md) that test a similar capability. Compare how they organize the data, what makes reliable tasks hard to build, how they vary difficulty for solvers and how closely the tasks reflect real work. Follow the project's research permissions.

Compare those choices with a representative sample of this project's material. Identify a decision a capable solver must make and a plausible mistake the benchmark should catch. Explain which ideas fit, how they shape the [five stages](../autobench-pipeline/SKILL.md#find-the-right-stage) or Evaluation, and what the pilot should test. In later rounds, revisit the research where review or trial results raise a specific question.

| You decide | Where to put the decision |
|---|---|
| Which sources to select, how to build tasks, establish answers, grade and review | Adapt stages 01–05 in `spec/current/`. Put reusable tools and worker instructions in `workspaces/pipeline/v<t>/pipeline_scripts/`. |
| What tools and feedback a solver gets, what it submits and how an attempt ends | Implement [Evaluation](#design-evaluation) before the pilot. |
| How to respond to a finding | Record the evidence and reason in the round's design record. Send [repair instructions](#act-on-review-findings) to workers. |

Keep the installed plugin, stage 00, past rounds, scoreboard, external Judge and evaluation sets untouched.

## Design Evaluation

**Choose the workflow.** Describe one realistic attempt in the design record. Package the full PenguinHarness solver, including the server, native tools and subagents, to run inside a fresh Docker container per attempt under the [global rules](../autobench-pipeline/references/00-global-rules.md#evaluation).

**Choose the budget.** Honor explicit user limits. For each remaining choice, use representative tasks to decide whether to limit turns, tool calls, individual commands or total time. Leave unnecessary limits open. Never inherit Judge's MCP Shell defaults. Explain the choices in `pipeline_design.yaml`.

**Plan storage.** Apply the [storage rules](../autobench-pipeline/references/00-global-rules.md#storage-and-cleanup) in production scripts and Evaluation. Accept disposable resource labels from the launcher at runtime. Keep the release portable. Use the pilot's disk use to plan parallelism and check that a failed attempt leaves enough evidence to diagnose it.

**Test the release command.** Package the command, configuration and dependencies in `workspaces/pipeline/v<t>/published_benchmark/evaluation/` before the pilot. Trials, internal calibration and external Judge must use that same command. Check the pilot's actual request settings, isolation and limits before expanding. Include the evidence in the handoff to Super.

## Direct production

Dispatch fresh [pipeline workers](../autobench-pipeline/SKILL.md#run-the-batch) for the pilot and batch. Give them only the read-only method, authorized inputs and their output space. Leave task files to workers. Request a fresh independent review of each revision and real calibration evidence. Before scaling up, check the pilot against the design rationale. Did solvers have to make the intended decision, and did the verifier catch the expected mistake?

## Act on review findings

Read the current round's findings in `stage_logs/review_calibration/` under the pipeline workspace. Decide how the evidence affects the user's goal. Record the decision, affected tasks and reason in the round's design record. Send the repair instructions directly to workers. They cannot read your workspace.

| Finding | Meta's decision | Worker action |
|---|---|---|
| A defect in one draft | Identify the faulty component and the outcome to restore. | Repair or replace the draft. Repeat the affected checks, independent review and calibration. |
| A shared rule or tool caused the defect | Pause dispatch and let current readers finish. Update the responsible stage or script and identify all affected drafts. | Verify the revised method on a pilot, then rebuild and recheck affected tasks. |
| Feedback is advisory or evidence is inconclusive | Accept a documented limitation or request a targeted check. Avoid repeated rewrites for stylistic preferences. | Supply the missing evidence if requested. |

Resolve material validity, leakage and grading issues before publication. Return the design record, publication path, tested evaluation command, calibration summary and costs to Super. Once Super freezes the bundle, apply later findings only in a new authorized round.
