---
name: autobench-pipeline
description: Build, review, repair and calibrate Harbor tasks under an AutoBench project spec. Use for synthesis workers and independent internal reviewers.
version: 2026.12.29.3
---

# AutoBench Pipeline

Execute the method supplied by Meta. In a project, read the numbered files under `.autobench/spec/current/` and the round's `pipeline_scripts/` read-only. The links below point to the bundled starting versions for design or standalone use. Use the project copies whenever they exist.

## Find the right stage

| Stage | Question | Output |
|---|---|---|
| [00 · Shared rules](references/00-global-rules.md) | What must every task preserve? | Harbor contract and isolation rules |
| [01 · Mining](references/01-preprocess.md) | Which real decisions should the benchmark cover? | Authorized, diverse candidate pool |
| [02 · Environment](references/02-design-env.md) | What can a solver see and use? | Reproducible workspace |
| [03 · Instruction](references/03-write-instruction.md) | What outcome does a user need? | `instruction.md` and `task.toml` |
| [04 · Oracle and verifier](references/04-rubric-verifier.md) | How can we establish correctness and award credit? | `solution/` and `tests/` |
| [05 · Review and calibration](references/05-review-calibrate.md) | What did the solver actually have to do? | Independent findings and measured results |

## Run the batch

Work in `.autobench/workspaces/pipeline/v<t>/`. Start with 00 and the stages relevant to your assignment. Stages 02–04 can proceed in any order or in parallel. Reconcile the prompt, workspace, Oracle and checks before review.

1. Mine candidates and run one pilot through construction, verification, independent review, calibration and any repairs. Run the pilot using [Evaluation](references/00-global-rules.md#evaluation) as designed by Meta. Share findings with Meta before expanding.
2. Build the remaining tasks in parallel under distinct `harbor_tasks/<task_id>/` directories. Send review and calibration evidence to Meta. Follow its decision on repairs or replacements. Give each fresh reviewer only the inputs defined in stage 05.
3. Assemble validated tasks under `published_benchmark/harbor_tasks/` alongside the tested `evaluation/` directory. Verify the documented command works from the bundle alone. Keep stage logs and author materials outside it. Return the inventory, review results and costs to Meta.
