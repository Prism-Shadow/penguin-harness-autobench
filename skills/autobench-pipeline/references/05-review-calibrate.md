# 05 — Step 4: Self-Review & Pre-Calibration (自审与预校准)

## Goal
Before publishing the synthesized Harbor benchmark to the Fixed Judge, self-audit the task package and pre-calibrate its difficulty, using **one clean feedback arrow back to Step 1 (`Design Environment`)** when revision is needed.

## Baseline V0 Procedure

### A. Agent Self-Review (自审查错)
1. **Cross-Artifact Consistency Check**: Inspect `environment/`, `instruction.md`, `solution/solve.sh`, and `tests/test.sh` together from a solver's perspective:
   - Do Environment, Instruction, and Rubric/Verifier agree 100% (no missing files, no untested/unstated hidden rules, no leakage)?
2. **Executable Sanity Check (`check-sanity.mjs`)**:
   - For real container tasks (recommended whenever Docker is available):
     ```bash
     node "<pipeline_skill_dir>/scripts/check-sanity.mjs" --docker <task_dir>
     ```
   - For fast local fixture checks (when Docker is unavailable):
     ```bash
     node "<pipeline_skill_dir>/scripts/check-sanity.mjs" --local <task_dir>
     ```
   - Verify every task satisfies the universal baseline:
     - `Oracle` (`solution/solve.sh`) passes cleanly (`reward == 1`, or `>= 0.9` with `--continuous`);
     - `No-op` (untouched environment) fails (`reward == 0`, or `< 0.5` with `--continuous`);
     - `tests/test.sh` explicitly writes a valid finite number in `[0, 1]` to `/logs/verifier/reward.txt` (or `reward.json`) without crashing or falsely passing empty checks.

### B. Pre-Calibration (难度预校准)
1. Run a lightweight calibration rollout using `calibration_model` from `run_config.yaml` (**distinct from Judge's pinned model ladder** so pre-calibration does not overfit to Judge's exact models) to check empirical difficulty before handing off to the Fixed Judge:
   - **Too Easy / Saturated**: Trivial pass requiring minimal reasoning (risks pushing Judge strong models > 70%).
   - **Broken / Unsolvable**: Fails due to ambiguous prompt, broken environment, or faulty grader (risks collapsing Judge strong models < 10%).
   - **Healthy Band**: Solvable by capable agents while meaningfully separating weaker ones.

### C. Single Feedback Route (唯一回流至 Step 1 `Design Environment`)
- **If Review finds defects OR Pre-Calibration shows wrong difficulty**:
  - Loop back **ONLY to Step 1 (`Design Environment`)** with structured diagnostic notes, then flow cleanly forward through Step 2 (`Write Instruction`) and Step 3 (`Write Rubric & Verifier`) so all three artifacts stay tightly synchronized. (If `environment/` itself needs no change, Step 1 passes straight through.)
  - Cap feedback loops at **2 iterations per task**.
- **If a seed item is fundamentally unusable (or still fails after 2 loops)**:
  - **Drop the task** and draw a fresh seed from `workspace/clean_seeds.jsonl` — do **NOT** loop back to Step 0 (`Global Data Preprocess`). Log the failure cleanly in `<round_dir>/stage_logs/review_calibration/` so `Meta Agent` can diagnose systemic issues in the next round.

### D. Final Validation & Publish Bundle
Once tasks pass Review & Pre-Calibration, run:
```bash
node "<pipeline_skill_dir>/scripts/validate-harbor.mjs" <round_dir>/harbor_tasks \
  --publish <round_dir>/published_benchmark \
  --benchmark-id <domain>-autobench-v<t> \
  --domain <domain>
```
Save review & calibration summaries strictly inside `<round_dir>/stage_logs/review_calibration/`.

> **Evolution Hook (V1+)**: Meta Agent may later evolve review and calibration rigor using methods retrieved from the external AutoResearch KB and Web Search whenever Judge traces reveal quality or calibration bottlenecks.
