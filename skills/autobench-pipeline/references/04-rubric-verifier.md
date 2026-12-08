# 04 — Rubric & Verifier Authoring (编写 Rubric 与打分器)

## Goal
Author a verified working reference solution (`solution/solve.sh`) and a reliable Rubric / Verifier (`tests/test.sh` and supporting grading scripts) aligned to the task's environment and instruction.

## Modular Stage Guidance (Designed by Meta from V0 Onward)
For each task `harbor_tasks/<task_id>/`:
1. **`solution/solve.sh`**:
   - Write a clean, reproducible reference solution that legitimately solves the task strictly from the agent-visible environment and instruction (never hardcoding answers or peeking at hidden paths).
2. **Rubric & Verifier (`tests/test.sh` + optional `tests/rubric.*` / helper scripts)**:
   - Derive every grading criterion directly from the task's stated requirements and verify observable final state/behavior inside the environment.
   - **Verifier Type**:
     - Default (`verifier_type = "deterministic"`): executable state/behavior assertions (unit/integration tests, CLI/API checks, file/DB state verification, numeric tolerances).
     - Open-ended domains (`verifier_type = "calibrated_rubric"`): structured multi-criterion rubric script with clear positive/negative checks producing a bounded `[0, 1]` score.
   - **Reward Contract**: Always write a finite numeric score in `[0, 1]` explicitly to `${VERIFIER_LOG_DIR:-/logs/verifier}/reward.txt` (or `reward.json`). Using `${VERIFIER_LOG_DIR:-/logs/verifier}` guarantees identical behavior in Docker containers (`/logs/verifier/reward.txt`) and local fast sanity checks.
   - Avoid brittle surface-formatting traps that reject valid alternative implementations, include negative/scope checks to block shortcuts, and ensure `tests/test.sh` writes `0` cleanly on crashes or missing deliverables.
   - Keep `tests/` and `solution/` strictly separated from `environment/`.

> **Evolution Hook (V1+)**: Meta Agent may evolve rubric granularity, verifier depth, positive/negative control design, or grading architecture based on full Judge Traces (including Rubric Auditor critiques & Solver trajectories) and external KB / Web retrieval.
