# 04 — Step 3: Write Rubric & Verifier (编写 Rubric 与评分机)

## Goal
Author a working reference solution (`solution/solve.sh`) and a reliable Rubric / Verifier (`tests/test.sh` and supporting grading scripts) strictly aligned to both Step 1's concrete environment and Step 2's instruction.

## Baseline V0 Procedure
For each task `harbor_tasks/<task_id>/`:
1. **`solution/solve.sh`**:
   - Write a clean, reproducible reference solution that legitimately solves the task strictly from the agent-visible environment and instruction (never hardcoding answers or inspecting hidden paths).
2. **Rubric & Verifier (`tests/test.sh` + optional `tests/rubric.*` / helper scripts)**:
   - Derive every grading check directly from the requirements stated in Step 2 (`instruction.md`) and verify real final environment state/deliverables built in Step 1 (`environment/`).
   - **Verifier Type**:
     - Default (`verifier_type = "deterministic"`): executable state/output assertions (unit/integration checks, DB/file/service assertions, numeric tolerances).
     - Open-ended domains (`verifier_type = "calibrated_rubric"`, e.g. `writing-style`): structured multi-criterion rubric script with clear positive/negative checks producing a bounded `[0, 1]` score.
   - **Reward Contract**: Always write the numeric score (`0`, `1`, or bounded `[0, 1]`) explicitly to `${VERIFIER_LOG_DIR:-/logs/verifier}/reward.txt` (or `reward.json`). Using `${VERIFIER_LOG_DIR:-/logs/verifier}` guarantees identical behavior inside Docker containers (`/logs/verifier/reward.txt`) and local fast sanity checks!
   - Avoid brittle surface-formatting traps that reject valid alternative solutions, and ensure `tests/test.sh` fails cleanly (`reward = 0`) if the solver crashes or leaves deliverables missing.
   - Keep `tests/` and `solution/` strictly separated from `environment/`.

> **Evolution Hook (V1+)**: Meta Agent may evolve verifier depth, rubric structure, or grading methodology based on `V0/V1` failure traces and techniques retrieved from the external AutoResearch KB and Web Search.
