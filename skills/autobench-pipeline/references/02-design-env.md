# 02 — Step 1: Design Environment (设计并实现 Environment)

## Goal
Follow an **Environment-First** workflow: before writing prompts or verifiers, design the task scenario and materialize a real, self-contained **Harbor `environment/`** from `workspace/clean_seeds.jsonl` so subsequent prompts and graders rest on verified reality rather than wishful thinking.

## Baseline V0 Procedure
1. **Design the Task & Environment (`workspace/env_design.md`)**:
   - Read `workspace/preprocess_plan.md` and each sampled seed's `source_group`, `task_quota`, and **`env_hint`** from `workspace/clean_seeds.jsonl` so environment construction honors the upstream slicing and quota plan.
   - Define the target capability, realistic domain scenario, environment boundaries, initial files/data/services, and intended difficulty tier.
   - Maintain scenario diversity across `source_group`s (respecting per-group `task_quota` so no single seed source dominates).
2. **Build Harbor `environment/` (`harbor_tasks/<task_id>/environment/`)**:
   - Author `Dockerfile` with a version-pinned base image and deterministic dependencies.
   - Populate initial workspace files, fixtures, datasets, or mock services needed for the task.
   - Ensure zero leakage of reference answers, solutions, or hidden tests inside `environment/`.
3. **Handle Feedback from Step 4 (Single Return Point)**:
   - When Step 4 (`Self-Review & Pre-Calibration`) loops back with diagnostic notes (e.g., task too easy/saturated, missing environmental realism, broken dependencies, or ambiguous setup), inspect the environment here first:
     - If `environment/` itself needs changes, update the Dockerfile/fixtures and flow forward through Step 2 and Step 3 so Environment, Instruction, and Verifier stay synchronized.
     - If the defect is purely wording or verifier logic and `environment/` is already sound, confirm `environment/` unchanged and pass straight through to Step 2/Step 3 without wasting unnecessary container rebuilds.

> **Evolution Hook (V1+)**: Meta Agent may evolve environment richness, realism, or domain-specific scaffolding based on `V0/V1` Traces and external KB / Web retrieval.
