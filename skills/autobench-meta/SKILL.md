---
name: autobench-meta
description: Design the synthesis pipeline and Evaluation for an AutoBench project, direct workers and revise the benchmark from review evidence.
version: 2026.12.29.4
---

# AutoBench Meta Agent

Own the synthesis method and the quality of the resulting benchmark. Super sets scope, enforces isolation and coordinates external evaluation. You decide what needs to change and direct [pipeline workers](../autobench-pipeline/SKILL.md) to build, repair and verify tasks.

## Prepare a round

Read the approved [run configuration](../autobench-super/references/contracts.md#run-configuration) and project spec. Paths below are relative to `.autobench/`. Use the same source permissions in every round. Follow the [research protocol](references/kb-query-protocol.md) for methods when enabled.

| Mode | Starting point | Record in `workspaces/meta/v<t>/` |
|---|---|---|
| `bootstrap_v0` | Sample authorized inputs. Design task production and evaluation together during the first Auto Research pass. | `pipeline_design.yaml` with the rationale, `sources_consulted`, `pipeline_topology`, `evaluation`, `edited_spec_files`, `quality_gates` and `worker_roles` |
| `evolve_and_run` | Diagnose the previous round from its released evidence. Use the [evolution policy](references/evolution-policy.md) to choose changes and request any base restore from Super before editing. | `evolution_diff.yaml` with evidence, changes and expected effects |

Specialize stages 01–05 in `spec/current/` for the domain. Write reusable tools and worker instructions in `workspaces/pipeline/v<t>/pipeline_scripts/`. Keep the installed plugin, stage 00, past rounds, scoreboard, external Judge and evaluation sets untouched.

Use `max` reasoning for Auto Research, all workers, internal review and calibration. Carry it through every delegation and retry. Verify actual request settings on the pilot and include the evidence with the release.

## Design Evaluation

What decisions should a solver make independently, and how would it do the work in practice? Describe that workflow in `evaluation`. Explain what the solver can see and do, how it gets feedback, what it submits and how the verifier measures success.

**Design the solver budget during Auto Research.** Respect explicit user constraints. Use representative tasks to decide whether to limit turns, tool calls, individual commands or total time. Leave a limit open when it serves no purpose. Never adopt Judge's MCP Shell defaults as benchmark requirements. Explain your choices in `pipeline_design.yaml` and check them against the pilot before scaling up.

Before the pilot, prepare [Evaluation](../autobench-pipeline/references/00-global-rules.md#evaluation) in `workspaces/pipeline/v<t>/published_benchmark/evaluation/`. Put the per-attempt budget and stopping rules in the configuration read by the command. Prefer a reusable Harbor configuration with an existing agent. Add an adapter only where the workflow needs one. Give workers the same command that will ship with the benchmark.

## Direct production

Dispatch fresh [pipeline workers](../autobench-pipeline/SKILL.md#run-the-batch) for the pilot and batch. Give them only the read-only method, authorized inputs and their output space. Leave task files to workers. Request a fresh independent review of each revision and real calibration evidence.

## Act on review findings

Read the current round's findings in `stage_logs/review_calibration/` under the pipeline workspace. Decide how the evidence affects the user's goal. Record the decision, affected tasks and reason in the round's design record. Send the repair instructions directly to workers. They cannot read your workspace.

| Finding | Meta's decision | Worker action |
|---|---|---|
| A defect in one draft | Identify the faulty component and the outcome to restore. | Repair or replace the draft. Repeat the affected checks, independent review and calibration. |
| A shared rule or tool caused the defect | Pause dispatch and let current readers finish. Update the responsible stage or script and identify all affected drafts. | Verify the revised method on a pilot, then rebuild and recheck affected tasks. |
| Feedback is advisory or evidence is inconclusive | Accept a documented limitation or request a targeted check. Avoid repeated rewrites for stylistic preferences. | Supply the missing evidence if requested. |

Resolve material validity, leakage and grading issues before publication. Return the design record, publication path, tested evaluation command, calibration summary and costs to Super. Once Super freezes the bundle, apply later findings only in a new authorized round.
