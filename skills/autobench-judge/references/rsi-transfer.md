# Ruler 2 · Self-Contained RSI Closed-Loop Transfer

## Objective
Measure **genuine downstream utility** directly inside the Judge without coupling to external RSI toolkit plugins: does optimizing a clean baseline Agent on our synthesized Harbor benchmark make it measurably stronger on an independent, frozen `Dev` benchmark?

## Activation Switch (`enable_rsi_transfer: auto | true | false`)
- **`auto` (default)**: Run Ruler 2 whenever a valid, non-empty frozen `dev_benchmark_dir` is configured in `run_config.yaml`. If the user supplied only raw seed data with no frozen Dev benchmark, **gracefully skip Ruler 2** by writing `"rsi_transfer": { "enabled": false }` into `judge_raw_inputs.json` (`score-report.mjs` automatically renormalizes composite weights across Ruler 1 & Ruler 3).
- **`true`**: Require `dev_benchmark_dir` and run Ruler 2.
- **`false`**: Skip Ruler 2 cleanly.

## Supported Frozen Dev Benchmark Formats (`dev_benchmark_format`)
1. **`harbor` (default)**: `dev_benchmark_dir` contains standard Harbor 1.0 tasks (`<task_id>/{task.toml, instruction.md, environment/, tests/}`). Evaluate both baseline and evolved Test Agent artifacts via isolated Harbor Docker containers (`environment/` → post-solve `tests/test.sh`).
2. **`custom` (external benchmark evaluators such as `Doc2Harness`)**: `dev_benchmark_dir` points to a frozen external evaluation suite mounted read-only (`:ro`), paired with `dev_eval_cmd` from `run_config.yaml` / Judge dispatch:
   - Judge invokes `dev_eval_cmd` passing the frozen Test Agent artifact path and a writable output directory inside `<judge_workspace>/judge_private/dev_eval/<run_tag>/` (so all external evaluator build artifacts, logs, and caches stay cleanly inside `judge_private/`!).
   - Parse the resulting normalized score in `[0, 1]` (e.g., `pass / (pass + fail)` from `catalog_receipt.json` in `Doc2Harness`).

## Self-Contained Execution (Docker / Harbor Isolated)
1. **Clean Baseline Measurement (`dev_baseline`)**:
   - Initialize a clean, minimal baseline Test Agent artifact (a fixed, concise starter system-prompt / skill file — kept identical across `V0 → Vt`) inside `<judge_workspace>/env/rsi_eval/`.
   - **Baseline Caching**: If Super Agent passes a verified `dev_baseline` cached from `V0` (since neither the starter Test Agent nor the frozen `dev_benchmark_dir` changes across rounds), reuse it directly; otherwise measure it cleanly on `dev_benchmark_dir` inside `<judge_workspace>/judge_private/dev_eval/baseline/`.
2. **Lightweight Self-Contained RSI Loop on Synthesized Benchmark (`V<t>`)**:
   - Spawn an isolated **Optimizer sub-agent** paired with a clean clone of the baseline Test Agent, using ONLY our synthesized Harbor benchmark (`benchmark_dir/harbor_tasks`, executed in Harbor Docker containers where Solvers never see `solution/` or `tests/` and NEVER have `dev_benchmark_dir` mounted!) for a fixed small round budget (e.g., `3` bounded prompt/skill optimization iterations with pinned model settings).
   - Record `train_gain = best_train_score - initial_train_score`, and export the Optimizer's full trajectories and prompt/skill edits performed **on our synthesized benchmark** into `<judge_workspace>/public_traces/ruler2_rsi_traces/` so Meta Agent can see what capability (or shortcut) the synthesized benchmark actually taught!
3. **Frozen Dev Transfer Measurement (`dev_after_rsi`)**:
   - Freeze the evolved Test Agent artifact (prompt/skill edits produced on `V<t>`) and evaluate it on the independent frozen `dev_benchmark_dir` (`harbor` or `custom` via `dev_eval_cmd`) → record `dev_after_rsi` (keep all raw `eval_dev/` files, custom evaluator logs, and Dev-side solver trajectories strictly inside `<judge_workspace>/judge_private/`, exporting ONLY aggregate `dev_baseline`, `dev_after_rsi`, `dev_delta` to `public_traces/`).
4. **Transfer Signal**:
   - `dev_delta = dev_after_rsi - dev_baseline`.
   - Diagnostic interpretation:
     - `train_gain > 0` AND `dev_delta > 0`: genuine generalizable benchmark signal.
     - `train_gain > 0.05` AND `dev_delta <= 0`: overfit or reward-hackable benchmark (`score-report.mjs` automatically emits `rsi_no_transfer` for Meta Agent).
     - `train_gain <= 0`: tasks too noisy or zero-gradient.

## Anti-Leakage Invariant
`dev_benchmark_dir` and `eval_heldout/` are NEVER mounted into Meta, Pipeline, or RSI Optimizer containers — only Judge's final frozen Dev evaluation reads `dev_benchmark_dir` (`:ro`), and `eval_heldout/` stays strictly offline outside the evolution loop.
