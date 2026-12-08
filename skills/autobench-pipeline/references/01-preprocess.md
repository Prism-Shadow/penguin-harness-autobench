# 01 — Data Cleaning & Task Mining (数据清洗与题面挖掘)

## Goal
Turn **any free-form user seed inputs** (execution traces, coding/harness development traces, existing benchmarks, Hugging Face Daily Papers / research papers, code repositories, logs, tables, docs, or mixed sources) into a clean, deduplicated pool of candidate task blueprints ready for parallel synthesis.

## Modular Stage Guidance (Designed by Meta from V0 Onward)

1. **Inspect Whatever the User Provided**:
   - Read `workspaces/super/run_config.yaml` and sample across all `seed_inputs` to understand their actual format, scale, noise patterns, and implicit engineering/reasoning tasks.
   - Do **not** assume one fixed file layout — handle single files, archives, folders, URLs/papers, or multi-source combinations naturally.
2. **Clean, Denoise & Prevent Leakage**:
   - Filter out corrupted, empty, duplicate, secret-leaking, or low-signal items.
   - If an input happens to be an existing benchmark or contains reference solutions, separate problem context from ground truth so answers never leak into synthesis prompts.
   - Separate synthesis sources from any external evaluation split at the entity/group level (`source_group`).
3. **Mine Diverse Candidate Task Ideas (Optional Upstream Miner Agent)**:
   - You may use a dedicated **Miner Agent** (or lightweight heuristic script + LLM miner) to discover diverse, high-value task ideas from the cleaned inputs, balance quotas across source groups so one huge file doesn't dominate, and sketch initial requirements or `env_hint`s for downstream workers.
4. **Emit Clean Pool & Plan**:
   - Save your heuristic strategy to `workspace/preprocess_plan.md` (and optional `workspace/v0_data_heuristics.md`), export candidate task seeds/blueprints to `workspace/clean_seeds.jsonl` (e.g., `seed_id`, `source_path`, `source_group`, `brief_summary`, optional `task_idea` / `env_hint` / `task_quota`), and log summary stats to `stage_logs/01_preprocess_report.yaml`.
   - When an individual candidate turns out unusable downstream, simply drop it and pull another candidate without redoing full-corpus cleaning unless a systemic flaw is discovered.

> **Evolution Hook (V1+)**: Meta Agent inspects `preprocess_plan.md`, `01_preprocess_report.yaml`, and full Judge Traces across rounds and may upgrade cleaning, slicing, or multi-agent task mining strategies freely.
