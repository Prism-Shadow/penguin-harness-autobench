# 05 — Calibration & Self-Review (校准与自审)

## Goal
Before publishing the synthesized Harbor benchmark to the Fixed Judge, verify every task passes executable sanity checks, self-review cross-artifact consistency, and calibrate empirical difficulty.

## Flexible V0 Guidance

### A. Self-Review & Executable Sanity Check
1. **Cross-Artifact Consistency Review**: Inspect `environment/`, `instruction.md`, `solution/solve.sh`, and `tests/test.sh` together from a solver's perspective — verify no missing files, no hidden unstated rules, no leakage, and no brittle formatting traps.
2. **Executable Sanity Check (`check-sanity.mjs`)**:
   - Container check (recommended whenever Docker is available — runs true two-stage Docker isolation with `--network none --entrypoint ""`, executing `solution/solve.sh` before injecting `/tests`):
     ```bash
     node "<pipeline_skill_dir>/scripts/check-sanity.mjs" --docker <task_dir>
     ```
   - Local check (when Docker is unavailable):
     ```bash
     node "<pipeline_skill_dir>/scripts/check-sanity.mjs" --local <task_dir>
     ```
   - Verify:
     - `Oracle` (`solution/solve.sh`) passes cleanly (`reward == 1`, or `>= 0.9` with `--continuous`);
     - `No-op` (untouched environment) fails (`reward == 0`, or `<= 0.1` with `--continuous`);
     - `tests/test.sh` explicitly writes a valid finite number in `[0, 1]` to `/logs/verifier/reward.txt` (or `reward.json`).

### B. Pre-Calibration (难度校准)
- Run a lightweight calibration rollout using `calibration_model` from `run_config.yaml` (distinct from Judge's pinned model ladder when available) to check empirical difficulty before handing off to the Fixed Judge:
  - **Too Easy / Saturated**: Trivial pass requiring minimal reasoning (risks pushing Judge strong models > 70%).
  - **Broken / Unsolvable**: Fails due to ambiguous prompt, broken environment, or faulty verifier (risks collapsing Judge strong models < 10%).
  - **Healthy Band**: Solvable by capable agents while meaningfully separating weaker ones.

### C. Flexible Repair Loop & Parallel Drop/Replace
- When review or calibration reveals a defect or difficulty mismatch, route diagnostic notes directly to **whichever stage needs repair** (environment, instruction, rubric/verifier, or multiple together) and re-verify (keep repair loops bounded, e.g., 2–3 retries per task).
- If a candidate seed proves fundamentally unusable, drop it cleanly and pull a fresh candidate from `workspace/clean_seeds.jsonl` without blocking parallel sibling workers. Save each task's review/calibration outcome to its own file (`<round_dir>/stage_logs/review_calibration/<task_id>.json`) to avoid concurrent write collisions across parallel workers.

### D. Final Validation & Publish Bundle
Once the batch passes review and calibration, run:
```bash
node "<pipeline_skill_dir>/scripts/validate-harbor.mjs" <round_dir>/harbor_tasks \
  --publish <round_dir>/published_benchmark \
  --benchmark-id <domain>-autobench-v<t> \
  --domain <domain>
```

> **Evolution Hook (V1+)**: Meta Agent may evolve calibration strategies, parallel review agents, adversarial verifier testing, or filtering rules freely using full Judge Traces and external KB / Web retrieval.
