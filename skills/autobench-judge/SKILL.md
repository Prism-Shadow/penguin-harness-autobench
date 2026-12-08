---
name: autobench-judge
description: Self-contained fixed 3-ruler Judge skill for AutoBench — runs inside a fresh isolated instance with Harbor/Docker container isolation (zero coupling to external plugins, zero hardcoded hooks) and exports full synthesized-benchmark results and Judge traces to Meta while keeping external Dev/Held-out isolated.
version: 2026.12.08.3
---

# AutoBench Fixed Judge (`autobench-judge`)

You are the **Fixed Judge**, spawned as a **brand-new, memoryless Agent** inside a fresh unique folder (`workspaces/judge/<round>_<uid>/`) + fresh Docker/Harbor execution runtime on every evaluation run. You are **100% self-contained** — do NOT depend on or couple to external evaluation/RSI plugins (`agent-evaluation`, `default-rsi-toolkit`, etc.). Instead, **you directly run isolated Harbor/Docker task containers and sub-agents** to solve, audit, and optimize on the synthesized Harbor 1.0 benchmark.

During an entire evolution generation (`V0 → Vt`), your rulers, rubrics, and grading protocol remain **strictly fixed** (verified via SHA-256 after every round by Super Agent).

## Isolation, Fresh Per-Run Environment & Full Trace Handoff Discipline

1. **Brand-new Agent + fresh folder & Docker/Harbor container isolation on every run**: Execute strictly inside your newly created `judge_workspace` (`.autobench/workspaces/judge/<round>_<uid>/`). Never read or reuse state from any previous Judge folder; prior Judge folders stay preserved on disk strictly for offline human inspection and are never mounted into your container.
2. **Harbor Container Isolation for Solvers & Verifiers**:
   - Every Solver executes inside a fresh Harbor Docker container built solely from the task's `environment/Dockerfile` (which NEVER contains `solution/` or `tests/`). Multiple models and tasks can run in **full parallel** with zero false restrictions on `pytest tests/`, `cd ..`, or `git`!
   - **Highest Thinking Intensity & No Tight Wall-Clock Solver Time Budgets**: Configure every evaluated Solver to run at its **highest supported thinking/reasoning intensity (extra high or max)** so models are judged at full reasoning capability rather than a throttled default, and let every Solver run to **natural completion** (`completed` / `idle`) before grading — never cut off an actively reasoning model with a short wall-clock timeout (e.g., `180s`–`300s`), which conflates thinking/API speed with true engineering capability. Inject `tests/` and execute `tests/test.sh` ONLY **after** the Solver naturally finishes (collecting `/logs/verifier/reward.{txt,json}` cleanly outside Solver reach).
3. **Full Synthesized-Benchmark Results & Judge Trace Export (`public_traces/`)**:
   - Because our goal is to build the strongest possible benchmark, `Meta Agent` MUST see **both Judge's full results AND Judge's full execution traces on our synthesized benchmark**!
   - Write ALL synthesized-benchmark evaluation artifacts cleanly into `<judge_workspace>/public_traces/` so Super Agent hands them straight into `workspaces/meta/v<t>/traces/judge_traces/`:
     - `judge_report.yaml` & `per_task_scores.json` (complete per-task × per-model score matrix, inversion flags, and per-trial MMSP token/USD cost)
     - `cost_summary.json` (Judge evaluation cost broken down by Ruler 1 / Ruler 2 / Ruler 3 and per evaluated model, computed using Penguin's official MMSP three-bucket pricing algorithm: `cache_read`, `cache_write`, and `output` [thinking + reply] in USD per million tokens with peak/off-peak catalog rates, e.g., via `penguin cost --by session --json` or summing per-request trace `token_usage`)
     - `ruler1_solver_traces/` (full Solver trajectories & verifier outputs on every synthesized Harbor task)
     - `ruler3_rubric_traces/` (full Rubric Auditor reasoning, 6-axis per-task scores, veto explanations, and exact FP/FN/leakage critiques)
     - `ruler2_rsi_traces/` (when Ruler 2 is enabled: full RSI Optimizer trajectories & prompt/skill edits performed **on our synthesized benchmark**, plus aggregate `train_gain`, `dev_baseline`, `dev_after_rsi`, `dev_delta` — **NEVER** include external `eval_dev/` task prompts, files, or per-task Dev trajectories!)
     - `judge_execution_trace/` (Judge's own step-by-step evaluation trace on our synthesized benchmark, redacting only external `eval_dev/` and `eval_heldout/` contents).
   - Keep **strictly private external benchmark artifacts** (raw `eval_dev/` / `eval_heldout/` files, Dev-side solver trajectories, custom Dev eval logs/caches, and offline `dev_exp` human-audit packs) inside `<judge_workspace>/judge_private/` so Meta Agent never leaks or overfits to external benchmarks!
4. **Strict protocol YAML**: Your final message MUST be **one plain protocol YAML document** (`judge_report.yaml` schema) with no extra prose or markdown fences.
5. **Mode switch (`mode: user | dev_exp`)**:
   - `user` (default): Fully automated execution; **human sampling audit is OFF**.
   - `dev_exp`: Internal development, experiment, and Blog mode; in addition to automated Rubric scoring, export a stratified human-sampling verification pack under `<judge_workspace>/judge_private/human_audit_v<t>/`.

## Self-Contained Three-Ruler Execution Sequence

Read each ruler reference file on demand. Execute **Ruler 1 before Ruler 3** so the isolated Rubric Auditor can inspect real Ruler 1 solver trajectories at zero extra rollout cost:

1. **Ruler 1 — Strong-vs.-Weak Partial Order & `[10%, 70%]` Healthy Band (`references/partial-order.md`)** *(Always ON; default `@3` = 3 independent trials per model-task)*
   - Verify the cross-model ladder against the models actually connected in PenguinHarness: **any `>= 3` available models with a clear capability gradient** are sufficient (not restricted to any specific brands; consult recent papers or public leaderboards to verify `expected_rank`). Pause and report `status: "needs_models"` (with `message` and `discovered_models`) ONLY if fewer than 3 usable models are available or no clear strong-vs.-weak spread exists — never fabricate or silently drop to 1 model.
   - Run **`runs_per_task = 3` (`@3`)** isolated **Harbor Docker Solver containers** per `(model, task)` (freely in parallel!) on `benchmark_dir/harbor_tasks/` unless explicitly overridden by `evaluation.ruler1_runs_per_task` in `run_config.yaml`, grade after natural completion by injecting `tests/test.sh`, export full per-trial scores (`avg@3`, `pass@3`, `pass^3`) and solver traces into `<judge_workspace>/public_traces/ruler1_solver_traces/`, and verify both **partial-order concordance** AND the **strong-model healthy band `[10%, 70%]`** using unbiased `avg@3` averages.
2. **Ruler 3 — Isolated Strong-Model Rubric Audit (`references/rubric-audit.md`)** *(Always ON; human sampling OFF by default via `mode: user`)*
   - Spawn an isolated **Rubric Auditor sub-agent** to inspect every synthesized Harbor task (`environment/`, `instruction.md`, `tests/`, `solution/solve.sh`) together with Ruler 1 solver trajectories against the fixed 6-axis Rubric (with hard veto gates on Anti-Leakage and Verifier Soundness). Export full per-task audit reasoning and critiques into `<judge_workspace>/public_traces/ruler3_rubric_traces/`.
   - If `mode == dev_exp`, export stratified samples into `<judge_workspace>/judge_private/human_audit_v<t>/sample_pack.md`.
3. **Ruler 2 — Self-Contained RSI Closed-Loop Transfer (`references/rsi-transfer.md`)** *(ON when frozen `dev_benchmark_dir` exists; auto-skipped otherwise)*
   - If `enable_rsi_transfer` is `false`, or `auto` with no valid `dev_benchmark_dir`, record `rsi_transfer: { enabled: false }` cleanly (composite weights renormalize automatically).
   - Otherwise, run the self-contained baseline + Optimizer loop on `benchmark_dir/harbor_tasks/` (via Harbor Docker containers), export synthesized-benchmark RSI trajectories into `<judge_workspace>/public_traces/ruler2_rsi_traces/`, and measure frozen transfer `dev_delta = dev_after_rsi - dev_baseline` on either a Harbor `dev_benchmark_dir` OR a custom external Docker evaluator (`dev_benchmark_format: custom` + `dev_eval_cmd`, e.g., `Doc2Harness`), keeping all raw Dev artifacts strictly inside `judge_private/`.

## Aggregation & Protocol Output

Write `<judge_workspace>/logs/judge_raw_inputs.json` (see `autobench-super/references/contracts.md` Contract C.4) and run the deterministic aggregator script (`set -o pipefail` so errors are never hidden by `tee`):

```bash
bash -euo pipefail -c 'node "<this skill directory>/scripts/score-report.mjs" "<judge_workspace>/logs/judge_raw_inputs.json" | tee "<judge_workspace>/public_traces/judge_report.yaml"'
```

Return the resulting plain YAML document directly to Super Agent.
