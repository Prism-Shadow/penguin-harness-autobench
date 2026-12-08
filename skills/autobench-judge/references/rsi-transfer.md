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

> **Critical Controlled-Comparison Invariant (Applies to BOTH `harbor` and `custom` Dev Formats)**:
> - **NEVER** evaluate an unimplemented empty starter skeleton (e.g., a stub raising `NotImplementedError`) as `dev_baseline`, and **NEVER** let Judge itself read the Dev specification and hand-code the `dev_after_rsi` artifact! Doing so compares an empty stub against Judge-written code and creates a meaningless fake transfer gain.
> - `dev_baseline` and `dev_after_rsi` MUST be produced by the **EXACT SAME target Solver model** (running at its highest supported thinking intensity to natural completion, with identical starter environment and task inputs), differing **ONLY** in whether the frozen RSI guidance/playbook/skills learned solely from our synthesized benchmark are attached!
> - **Zero Dev Leakage into the RSI Playbook**: The RSI Optimizer MUST run as a **fresh, isolated sub-agent** that sees ONLY our synthesized benchmark (`benchmark_dir/harbor_tasks`) and Solver trajectories on those synthesized tasks — NEVER Judge's conversation history (if Judge touched `dev_benchmark_dir`) and NEVER any file, CLI flag, hook name, filename, or requirement from `dev_benchmark_dir`.

1. **Isolated RSI Loop on Synthesized Benchmark (`V<t>`) — Run BEFORE Any Dev Spec Exposure**:
   - Pin a clean target Solver model (typically a mid-tier model from the ladder with meaningful headroom, running at its highest supported thinking intensity to natural completion) and a minimal baseline Test Agent prompt/skill artifact (kept identical across `V0 → Vt`).
   - Measure `initial_train_score` of this baseline target Solver on `benchmark_dir/harbor_tasks` (reusing the clean Ruler 1 score of that same model when settings match).
   - Spawn a **brand-new isolated RSI Optimizer sub-agent** (zero `dev_benchmark_dir` access or mention!) to analyze Solver failures strictly on our synthesized Harbor tasks and synthesize a compact, domain-general evolved guidance artifact (prompt/playbook/skills) over a bounded optimization budget (e.g., `1–3` iterations).
   - Measure `best_train_score` of the **exact same target Solver** with the frozen evolved guidance attached on `benchmark_dir/harbor_tasks` → record `train_gain = best_train_score - initial_train_score`, and export the Optimizer's full trajectories and clean evolved playbook/skill edits into `<judge_workspace>/public_traces/ruler2_rsi_traces/`.
2. **Controlled Apples-to-Apples Frozen Dev Measurement (`dev_baseline` vs. `dev_after_rsi`)**:
   - **Standard `harbor` Dev benchmark**: Run the **same target Solver** on `dev_benchmark_dir` in two isolated sweeps — once with the baseline prompt (`dev_baseline`, cacheable across rounds since neither starter prompt nor frozen Dev changes) and once with the frozen evolved guidance attached (`dev_after_rsi`).
   - **Custom build-from-spec Dev benchmark (e.g., `Doc2Harness`)**: Spawn **two fresh, independent runs of the exact same target Solver model** (at highest thinking intensity, natural completion), each starting from an identical clean copy of the Dev starter skeleton + Dev spec inside `<judge_workspace>/judge_private/dev_eval/`:
     - **Baseline Build (`dev_baseline`)**: Target Solver receives ONLY the Dev starter skeleton + Dev spec (no RSI playbook) → builds `baseline_built_artifact/` → graded by `dev_eval_cmd` (cacheable across rounds).
     - **After-RSI Build (`dev_after_rsi`)**: Exact same Target Solver receives the identical Dev starter skeleton + Dev spec **plus the frozen, leak-free RSI playbook/skills** induced strictly from our synthesized benchmark → builds `evolved_built_artifact/` → graded by `dev_eval_cmd`.
   - Keep all raw `eval_dev/` files, custom evaluator logs, and Dev-side solver build trajectories strictly inside `<judge_workspace>/judge_private/`, exporting ONLY aggregate `dev_baseline`, `dev_after_rsi`, and `dev_delta` to `public_traces/`.
3. **Transfer Signal**:
   - `dev_delta = dev_after_rsi - dev_baseline`.
   - Diagnostic interpretation:
     - `train_gain > 0` AND `dev_delta > 0`: genuine generalizable benchmark signal.
     - `train_gain > 0.05` AND `dev_delta <= 0`: overfit or reward-hackable benchmark (`score-report.mjs` automatically emits `rsi_no_transfer` for Meta Agent).
     - `train_gain <= 0`: tasks too noisy or zero-gradient.

## Anti-Leakage Invariant
`dev_benchmark_dir` and `eval_heldout/` are NEVER mounted into Meta, Pipeline, or RSI Optimizer containers — only Judge's final frozen Dev evaluation reads `dev_benchmark_dir` (`:ro`), and `eval_heldout/` stays strictly offline outside the evolution loop.
