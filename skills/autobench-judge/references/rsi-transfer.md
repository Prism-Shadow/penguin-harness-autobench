# Ruler 2 · Self-Contained RSI Closed-Loop Transfer

## Objective
Measure **genuine downstream utility** directly inside the Judge without coupling to external RSI toolkit plugins: does optimizing a clean baseline Agent on our synthesized Harbor benchmark make it measurably stronger on an independent, frozen `Dev` benchmark?

## Activation Switch (`enable_rsi_transfer: auto | true | false`)
- **`auto` (default)**: Run Ruler 2 whenever a valid, non-empty frozen `dev_benchmark_dir` is configured in `run_config.yaml`. If the user supplied only raw seed data with no frozen Dev benchmark, **gracefully skip Ruler 2** by writing `"rsi_transfer": { "enabled": false }` into `judge_raw_inputs.json` (`score-report.mjs` automatically renormalizes composite weights across Ruler 1 & Ruler 3).
- **`true`**: Require `dev_benchmark_dir` and run Ruler 2.
- **`false`**: Skip Ruler 2 cleanly.

## Self-Contained Execution (Judge Spawns Baseline & Optimization Sub-Agents Directly)
1. **Clean Baseline Measurement (`dev_baseline`)**:
   - Initialize a clean, minimal baseline Test Agent artifact (a fixed, concise starter system-prompt / skill file — kept identical across `V0 → Vt`) inside `<judge_workspace>/env/rsi_eval/`.
   - **Baseline Caching**: Because the baseline Test Agent and frozen `dev_benchmark_dir` do not change across rounds of the same run, Super Agent may pass a verified immutable `dev_baseline` measurement recorded in `V0` (or Judge measures it cleanly on `dev_benchmark_dir` when absent) to save repeated baseline compute.
2. **Lightweight Self-Contained RSI Loop on Synthesized Benchmark (`V<t>`)**:
   - Scope guard role to `optimizer` so the Optimizer cannot read `dev_benchmark_dir`, `eval_heldout/`, or task `solution/` / `tests/` internals outside grading feedback:
     ```bash
     node "<super_skill_dir>/scripts/workspace-lifecycle.mjs" set-role <project_root> optimizer
     ```
   - Spawn an isolated **Optimizer sub-agent** (`run_subagent`) paired with a clean clone of the baseline Test Agent, using ONLY our synthesized Harbor benchmark (`benchmark_dir/harbor_tasks`) as its improvement arena for a fixed small round budget (e.g., `3` bounded prompt/skill optimization iterations with pinned model settings).
   - Restore `set-role <project_root> judge` immediately afterward.
   - Record `train_gain = best_train_score - initial_train_score`, and export the Optimizer's full trajectories and prompt/skill edits performed **on our synthesized benchmark** into `<judge_workspace>/public_traces/ruler2_rsi_traces/` so Meta Agent can see what capability (or shortcut) the synthesized benchmark actually taught!
3. **Frozen Dev Transfer Measurement (`dev_after_rsi`)**:
   - Freeze the evolved Test Agent artifact (prompt/skill edits produced on `V<t>`) and evaluate it on the independent frozen `dev_benchmark_dir` → record `dev_after_rsi` (keep all raw `eval_dev/` files and Dev-side solver trajectories strictly inside `<judge_workspace>/judge_private/`, exporting ONLY aggregate `dev_baseline`, `dev_after_rsi`, `dev_delta` to `public_traces/`).
4. **Transfer Signal**:
   - `dev_delta = dev_after_rsi - dev_baseline`.
   - Diagnostic interpretation:
     - `train_gain > 0` AND `dev_delta > 0`: genuine generalizable benchmark signal.
     - `train_gain > 0.05` AND `dev_delta <= 0`: overfit or reward-hackable benchmark (`score-report.mjs` automatically emits `rsi_no_transfer` for Meta Agent).
     - `train_gain <= 0`: tasks too noisy or zero-gradient.

## Anti-Leakage Invariant
The Optimizer sub-agent MUST NEVER access `dev_benchmark_dir` or `heldout_benchmark_dir`. Held-out evaluation stays strictly offline outside the evolution loop.
