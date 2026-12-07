# 03 — Step 2: Write Instruction (编写题面)

## Goal
Grounded strictly in the concrete environment materialized in Step 1 (`Design Environment`), author a clear, self-contained, unambiguous task prompt (`instruction.md`) and metadata (`task.toml`).

## Baseline V0 Procedure
For each task `harbor_tasks/<task_id>/`:
1. **`task.toml`**: Record canonical Harbor 1.0 metadata (`version = "1.0"`, `[metadata]`, `[verifier]`, `[agent]`, `[environment]` resource/timeout bounds).
2. **`instruction.md`**:
   - State the realistic task goal, observable context, required deliverables, and hard constraints clearly and concisely.
   - Verify every file path, tool, or data entity referenced in `instruction.md` actually exists in Step 1's `environment/`.
   - Never leak the reference solution, hidden test details, or artificial step-by-step spoon-feeding that collapses real difficulty.

> **Evolution Hook (V1+)**: Meta Agent may refine prompt realism, conciseness, or domain framing based on `V0/V1` Judge results and external KB / Web retrieval.
