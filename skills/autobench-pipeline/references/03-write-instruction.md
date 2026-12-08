# 03 — Task Instruction Authoring (编写题面)

## Goal
Author a clear, self-contained, realistic task prompt (`instruction.md`) and Harbor 1.0 metadata (`task.toml`) for each `harbor_tasks/<task_id>/`.

## Modular Stage Guidance (Designed by Meta from V0 Onward)
- **Flexible Authoring Order**: Pipeline workers may draft `instruction.md` directly from mined task blueprints (and then materialize the matching environment & verifier), or draft it after inspecting a materialized `environment/` — just verify before finishing that every path, tool, or artifact named in `instruction.md` actually exists in `environment/`.
- **Core Quality Checklist**:
  1. **`task.toml`**: Record canonical Harbor 1.0 metadata (`version = "1.0"`, `[metadata]`, `[verifier]`, `[agent]`, `[environment]` resource/timeout bounds).
  2. **`instruction.md`**:
     - State the realistic engineering goal, observable symptoms/context, required behavioral invariants, and hard constraints clearly and concisely.
     - Keep all graded requirements fairly inferable from `instruction.md` and workspace docs (no hidden mind-reading requirements).
     - **Behavioral Specs — NEVER Pseudocode Recipes**: Never leak the reference solution, hidden test code, exact library-call recipes, regexes, or step-by-step spoon-feeding that turns a real engineering problem into mechanical transcription.

> **Evolution Hook (V1+)**: Meta Agent may refine prompt realism, difficulty framing, or multi-stage task mining based on Judge results, full Judge Traces, and external KB / Web retrieval.
