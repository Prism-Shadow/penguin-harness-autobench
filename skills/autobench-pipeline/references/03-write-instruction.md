# 03 — Task Instruction Authoring (编写题面)

## Goal
Author a clear, self-contained, realistic task prompt (`instruction.md`) and Harbor 1.0 metadata (`task.toml`) for each `harbor_tasks/<task_id>/`.

## Flexible V0 Guidance
- **Flexible Authoring Order**: You may draft `instruction.md` directly from mined task blueprints (and then materialize the matching environment & verifier), or draft it after inspecting a materialized `environment/` — just verify before finishing that every path, tool, or artifact named in `instruction.md` actually exists in `environment/`.
- **Core Quality Checklist**:
  1. **`task.toml`**: Record canonical Harbor 1.0 metadata (`version = "1.0"`, `[metadata]`, `[verifier]`, `[agent]`, `[environment]` resource/timeout bounds).
  2. **`instruction.md`**:
     - State the realistic goal, observable context, required deliverables, and hard constraints clearly and concisely.
     - Keep all graded requirements fairly inferable from `instruction.md` and workspace docs (no hidden mind-reading requirements).
     - Never leak the reference solution, hidden test code, or artificial step-by-step spoon-feeding that destroys real difficulty.

> **Evolution Hook (V1+)**: Meta Agent may refine prompt realism, difficulty framing, or multi-stage task mining based on Judge results, full Judge Traces, and external KB / Web retrieval.
