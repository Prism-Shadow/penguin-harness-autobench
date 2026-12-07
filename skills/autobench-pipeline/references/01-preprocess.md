# 01 — Step 0: Heuristic Global Data Preprocess (启发式全量数据预处理 · 闭环前置)

## Goal
Unlike Steps 1–4 (which follow a stable, uniform Harbor synthesis loop), raw Seed inputs vary drastically across tasks (e.g., execution trace logs, code repos, spreadsheets, documents, or existing benchmarks). Therefore, **Step 0 runs once globally before the synthesis loop as a heuristic, Agent-designed stage**: inspect the actual data on the spot, design a tailored cleaning/slicing/allocation/environment-pairing plan, execute it, and export a clean seed pool.

## Heuristic 3-Step Procedure (Inspect → Design Plan → Execute)

### 1. Inspect & Sample All Seed Data
- Read `workspaces/super/run_config.yaml` and sample across all `seed_paths` to understand the real shape of the data (modalities, structure, noise patterns, implicit environment/tool clues, and scale).

### 2. Heuristically Design the Preprocessing Plan (`workspace/preprocess_plan.md`)
Instead of applying a rigid one-size-fits-all script, design a concrete plan tailored to this specific dataset by answering 5 guiding questions:
1. **What to Keep vs. Clean (Denoise)**: What counts as high-signal material vs. corrupted, empty, duplicate, secret-leaking, or low-value noise in this dataset? (If the input is an `existing_benchmark`, separate prompts/environments from gold answers so answers never leak.)
2. **How to Slice & Group (Granularity)**: What is the most natural slicing & grouping unit?
   - *Example*: Given a collection of **agent trace files**, decide how to segment long traces (by session, key decision/failure turning point, or tool-use episode) and how to cluster related traces into coherent `source_group`s.
   - *Example*: Given repos/tables/docs, group by parent repo, workbook, or topic entity.
3. **How to Allocate Task Quotas (Quota per Group)**: How many total tasks should be synthesized, and how many tasks should each sliced group contribute so no single oversized file or trace dominates the benchmark?
4. **How to Pair Seeds with Environments (`env_hint`)**: For each sliced group, outline what kind of Harbor sandbox environment, initial files/state snapshot, dependencies, or mock tools Step 1 (`Design Environment`) should construct from this seed (e.g., reconstructing the pre-action workspace state implied by a trace file).
5. **How to Isolate Splits (Anti-Contamination)**: Ensure synthesis seeds and any frozen evaluation/held-out split are separated at the **`source_group` (entity) level** so the same source never leaks across both sides.

### 3. Execute Once Globally & Export Structured Seed Pool
- Run lightweight script(s) implementing your `workspace/preprocess_plan.md` across the entire dataset once.
- Export `workspace/clean_seeds.jsonl` where each entry carries clean universal fields:
  - `seed_id`, `source_path`, `source_group`, `format`, `task_quota`, `brief_summary`, and `env_hint` (the heuristic environment-pairing sketch for Step 1).
- Log dataset totals, group allocations, and drop statistics into `stage_logs/01_preprocess_report.yaml` (preserving `preprocess_plan.md` in Traces so `Meta Agent` can inspect and evolve the preprocessing strategy in later rounds).
- **Outside the Per-Task Feedback Loop**: Individual bad tasks discovered later in Step 4 do **NOT** trigger re-running Step 0 — simply drop that seed and draw another from `workspace/clean_seeds.jsonl`.

> **Evolution Hook (V1+)**: Meta Agent reviews `preprocess_plan.md`, `01_preprocess_report.yaml`, and Judge Traces across rounds and may refine these heuristics using external AutoResearch KB and Web Search whenever upstream data quality or slicing limits downstream benchmark quality.
