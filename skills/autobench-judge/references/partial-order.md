# Ruler 1 · Self-Contained Strong-vs.-Weak Partial Order & `[10%, 70%]` Band

## Objective
Directly verify three fundamental benchmark properties without coupling to any external evaluation plugin:
1. **Strong-vs.-Weak Partial Order**: Stronger models consistently outscore weaker models across a multi-tier cross-model ladder on our synthesized Harbor 1.0 benchmark.
2. **Anti-Saturation Ceiling (`<= 70%`)**: Even the strongest frontier model(s) must NOT saturate the benchmark — both overall **pass rate AND mean score must stay ≤ 70% (`<= 0.70`)** so meaningful headroom remains.
3. **Anti-Collapse Floor (`>= 10%`)**: Frontier models must NOT collapse near zero (`< 10%`), preventing reward-hacking of the `<= 70%` cap via impossible, underspecified, or broken tasks.

## Discovering Available Models in PenguinHarness (`>= 3` Models Ready to Go)

Do **not** hard-require specific model brands or assume hardcoded model IDs exist in every environment:
1. Check `evaluation.model_ladder` in `.autobench/workspaces/super/run_config.yaml` and verify those models are actually available/connected in the current PenguinHarness runtime (if unconfigured or invoked standalone, explore PenguinHarness's connected providers/models first — never printing raw API secrets).
2. **Minimum requirement (`>= 3` usable models with capability spread)**: **Any 3 or more connected models** that span a clear capability gradient (e.g., weak / mid / strong, or strong frontier + mid + small model across any families) are sufficient to run partial-order grading cleanly!
3. **Pause only when genuinely insufficient**: If fewer than 3 usable models are connected, a configured model endpoint is unreachable, or all available models sit at the exact same capability tier with no clear strong-vs.-weak gap:
   - **Stop and ask the user** (returning `status: "needs_models"` with a clear summary of discovered models and what is missing).
   - **Never** fabricate scores, hallucinate unavailable model IDs, or silently collapse Ruler 1 down to a single model!

## Example Cross-Model Pool & Paper-Backed Partial Order

Cross-model comparison across any providers/families is explicitly allowed! As a **typical reference example** (not a hard requirement — adapt freely to whatever `>= 3` models PenguinHarness has connected):
- **Top Frontier Tier (`expected_rank: 3`)**: e.g., latest flagship **GPT** / **Claude** / **Gemini** (peer frontier models may share the same `expected_rank: 3`).
- **Mid Tier (`expected_rank: 2`)**: e.g., flagship **DeepSeek** / **Qwen (千问)** or mid-tier reasoning models.
- **Weak / Small Tier (`expected_rank: 1`)**: e.g., smaller **Qwen (千问)** (7B–14B class) or lighter/older small models.

**Expected Partial Order Calibration**:
- For whatever `>= 3` models are actually connected in PenguinHarness, Judge Agent **may search recent papers and public leaderboards** (e.g., SWE-bench, LiveCodeBench, Terminal-Bench, Chatbot Arena, domain papers) to establish and verify the normal expected partial order before pinning `expected_rank` values. Once pinned for `V0`, keep the same model ladder fixed across `V0 → Vt` so rounds stay apples-to-apples comparable.

## Self-Contained Execution (Judge Spawns Isolated Solver Sub-Agents Directly)
1. Read `evaluation.model_ladder` from `.autobench/workspaces/super/run_config.yaml` (or construct & pin the ladder from the configured pool above).
2. Switch guard role before launching solvers so Solvers cannot read `solution/` or `tests/`:
   ```bash
   node "<super_skill_dir>/scripts/workspace-lifecycle.mjs" set-role <project_root> solver
   ```
3. For each model in `model_ladder` and each synthesized Harbor task in `benchmark_dir/harbor_tasks/<task_id>/`:
   - Initialize a clean isolated per-task sandbox from `environment/` (Docker container when available, or clean workspace copy with zero `solution/` / `tests/` files).
   - Spawn a fresh, isolated **Solver sub-agent** (`run_subagent`) pinned to that model seeing ONLY `instruction.md` and the agent-visible `environment/`.
   - After the Solver finishes (or times out), switch back to `judge` role for verification (or execute verification cleanly outside the solver sandbox), run `tests/test.sh` against the final sandbox state, and read `/logs/verifier/reward.txt` (or `reward.json`, finite float in `[0, 1]`).
   - Run consistent trials per model (e.g., `runs = 1` for fast sweeps, `runs = 3` for final reporting; record `pass_rate` / `task_pass_rates` when `runs > 1`).
4. Restore guard role to `judge`:
   ```bash
   node "<super_skill_dir>/scripts/workspace-lifecycle.mjs" set-role <project_root> judge
   ```
5. Export **complete per-task × per-model scores** to `<judge_workspace>/public_traces/per_task_scores.json` and **full Solver trajectories & verifier outputs** on our synthesized Harbor tasks into `<judge_workspace>/public_traces/ruler1_solver_traces/` (consumed both by Ruler 3's Rubric Auditor and by Meta Agent in the next round so Meta sees exactly how each model behaved on every task).

## Computed Metrics (`score-report.mjs`)
- **`kendall_tau` (Partial-Order Concordance / Somers' $D$)**: Evaluates concordant vs. discordant pairs across strictly ordered `expected_rank` tiers (ideal `1.0`). Naturally supports tied peer ranks (e.g., GPT & Claude both rank 3) without penalizing tiny score differences between peers, while still penalizing flat/collapsed ties across different tiers.
- **`tier_spread`**: `strongest_tier_score - weakest_tier_mean` (separation power).
- **`strongest_tier_score` & `strongest_tier_pass_rate`**: Mean score and full-pass rate of the top-rank frontier model(s).
- **`strong_model_min_floor: 0.10` & `strong_model_collapsed`**: Flagged `true` whenever `strongest_tier_score < 0.10` (emits `strong_model_collapsed_under_10pct`).
- **`strong_model_max_cap: 0.70` & `strong_model_saturated`**: Flagged `true` whenever any top-rank model has `score > 0.70` OR `pass_rate > 0.70` (emits `strong_model_saturated_over_70pct`).
- **`item_inversion_rate`**: Fraction of tasks where a strictly weaker tier outscores a strictly stronger tier (inverted tasks are **never** counted as healthy; `> 0.20` emits `high_item_inversion`).
- **`healthy_difficulty_band_ratio`**, **`saturated_zero_ratio`**, **`saturated_one_ratio`**: Per-task difficulty distribution monitors across the ladder.
