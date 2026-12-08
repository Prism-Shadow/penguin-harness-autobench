# Ruler 1 · Self-Contained Strong-vs.-Weak Partial Order & `[10%, 70%]` Band

## Objective
Directly verify three fundamental benchmark properties without coupling to any external evaluation plugin:
1. **Strong-vs.-Weak Partial Order**: Stronger models consistently outscore weaker models across a multi-tier cross-model ladder on our synthesized Harbor 1.0 benchmark.
2. **Anti-Saturation Ceiling (`<= 70%`)**: Even the strongest frontier model(s) must NOT saturate the benchmark — both overall **pass rate AND mean score must stay ≤ 70% (`<= 0.70`)** so meaningful headroom remains.
3. **Anti-Collapse Floor (`>= 10%`)**: Frontier models must NOT collapse near zero (`< 10%`), preventing reward-hacking of the `<= 70%` cap via impossible, underspecified, or broken tasks.

## Discovering Available Models in PenguinHarness (`>= 3` Models Ready to Go)

Do **not** hard-require specific model brands or assume hardcoded model IDs exist in every environment:
1. Check `evaluation.model_ladder` in `.autobench/workspaces/super/run_config.yaml` and verify those models are actually available/connected in the current PenguinHarness runtime (never printing raw API secrets).
2. **Minimum requirement (`>= 3` usable models with capability spread)**: **Any 3 or more connected models** that span a clear capability gradient (e.g., weak / mid / strong, or strong frontier + mid + small model across any families) are sufficient to run partial-order grading cleanly!
3. **Pause only when genuinely insufficient**: If fewer than 3 usable models are connected, a configured model endpoint is unreachable, or all available models sit at the exact same capability tier with no clear strong-vs.-weak gap:
   - **Stop and ask the user** (writing `status: "needs_models"`, `message`, and `discovered_models` into `judge_raw_inputs.json` for `score-report.mjs`).
   - **Never** fabricate scores, hallucinate unavailable model IDs, or silently collapse Ruler 1 down to a single model!

## Example Cross-Model Pool & Paper-Backed Partial Order

Cross-model comparison across any providers/families is explicitly allowed! Adapt freely to whatever `>= 3` models PenguinHarness has connected (e.g., Gemini tiers, or GPT / Claude / DeepSeek / Qwen / small models). For whatever `>= 3` models are connected, Judge Agent **may search recent papers and public leaderboards** to verify the expected partial order before pinning `expected_rank` values; once pinned for `V0`, keep the same model ladder fixed across `V0 → Vt`.

## Self-Contained Execution (Harbor / Docker Container Isolation — Natively Parallel!)
1. Read `evaluation.model_ladder` from `.autobench/workspaces/super/run_config.yaml`.
2. For each `(model, task_id)` pair across `model_ladder` and `benchmark_dir/harbor_tasks/<task_id>/` (can run **fully in parallel** via Harbor CLI or per-task Docker containers!):
   - **Stage A — Isolated Solve Container (Highest Thinking Intensity + No Tight Solver Time Budget)**: Start a fresh Docker container built strictly from `environment/Dockerfile` (containing ONLY agent-visible workspace fixtures — ZERO `solution/`, ZERO `tests/`, ZERO `eval_dev/`, ZERO `eval_heldout/`). Run the Solver pinned to `model` at its **highest supported thinking/reasoning intensity (extra high or max)** seeing ONLY `instruction.md` and the container's filesystem. Inside its own Harbor container, the Solver is completely free to run `pytest tests/`, `cd ..`, `git`, build tools, etc., with zero hook interference! **Do NOT enforce tight wall-clock time budgets** that abort slower-thinking models mid-solve; wait until the Solver session finishes naturally (`completed` / `idle`), using only a generous hung-process safety ceiling if a CLI mandates a timeout parameter.
   - **Stage B — Post-Solve Verifier Injection & Rate-Limit Integrity Check**: ONLY after the Solver session has naturally finished (never while still `running`), verify from the session trace that it did **not** terminate prematurely on a transient API/concurrency error (e.g., `rate_limited` / `Too many concurrent requests`) — bound global solver concurrency cleanly and retry any rate-limited session rather than falsely grading untouched starter code as `reward = 0`. Once cleanly completed, inject `tests/` read-only (or via `docker cp`) into the container, run `bash /tests/test.sh` (honoring `[verifier].timeout_sec`), and read `/logs/verifier/reward.txt` (or `reward.json`, finite float in `[0, 1]`).
   - **Default Multi-Trial Protocol (`runs_per_task = 3`, i.e., `@3`)**: Unless `evaluation.ruler1_runs_per_task` explicitly overrides it in `run_config.yaml`, run **`3` independent fresh-container trials per `(model, task)`** to eliminate single-shot (`n = 1`) sampling noise and selection-bias artifacts. Pass raw per-task trial arrays as `task_trials: [[r1, r2, r3], ...]` into `judge_raw_inputs.json` (and full per-trial traces into `public_traces/ruler1_solver_traces/`).
   - **`avg@3` Primary + `pass@3` / `pass^3` Side-by-Side**: `score-report.mjs` uses **`avg@3`** (mean reward across the 3 trials) as the primary `task_scores[i]` and `strongest_tier_pass_rate` so partial-order concordance, `tier_spread`, `item_inversion_rate`, and the `[10%, 70%]` band are unbiased, while also reporting `pass_at_3_by_tier` (at least 1 of 3 passed) and `pass_all_3_by_tier` (all 3 passed).
3. Export **complete per-task × per-model scores and MMSP costs** to `<judge_workspace>/public_traces/per_task_scores.json` (including per-trial token buckets `cache_read`, `cache_write`, `output` and USD cost computed by Penguin's official MMSP three-bucket algorithm, plus aggregate per-model cost in `<judge_workspace>/public_traces/cost_summary.json`) and **full Solver trajectories & verifier outputs** on our synthesized Harbor tasks into `<judge_workspace>/public_traces/ruler1_solver_traces/` (consumed both by Ruler 3's Rubric Auditor and by Meta Agent in the next round).

## Computed Metrics (`score-report.mjs`)
- **`kendall_tau` (Partial-Order Concordance / Somers' $D$)**: Evaluates concordant vs. discordant pairs across strictly ordered `expected_rank` tiers (ideal `1.0`). Naturally supports tied peer ranks without penalizing tiny score differences between peers, while still penalizing flat/collapsed ties across different tiers.
- **`tier_spread`**: `strongest_tier_score - weakest_tier_mean` (separation power).
- **`strongest_tier_score` & `strongest_tier_pass_rate`**: Mean score and pass rate of the top-rank frontier model.
- **`strong_model_min_floor: 0.10` & `strong_model_collapsed`**: Flagged `true` whenever `strongest_tier_score < 0.10` (emits `strong_model_collapsed_under_10pct`).
- **`strong_model_max_cap: 0.70` & `strong_model_saturated`**: Flagged `true` whenever any top-rank model has `score > 0.70` OR `pass_rate > 0.70` (emits `strong_model_saturated_over_70pct`).
- **`item_inversion_rate`**: Fraction of tasks where a strictly weaker tier outscores a strictly stronger tier (inverted tasks are **never** counted as healthy; `> 0.20` emits `high_item_inversion`).
- **`healthy_difficulty_band_ratio`**, **`saturated_zero_ratio`**, **`saturated_one_ratio`**: Per-task difficulty distribution monitors across the ladder.
