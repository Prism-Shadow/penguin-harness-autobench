# AutoBench System Interface Contracts

These three contracts define clean subsystem boundaries across the AutoBench stack:
- **Pipeline & Judge**: `@penguinharness/autobench` (isolated via Docker & Harbor containers, zero hardcoded tool hooks)
- **AutoResearch KB**: `AutoBench-Knowledge-Base` retrieval interface
- **Free-Form User Seed Inputs**: Any traces, papers, repos, benchmarks, docs, or prompts supplied by the user

---

## Contract A — Free-Form User Inputs → Auto-Generated `run_config.yaml`

Users may freely supply **any** seed material in any combination or format at runtime — e.g., agent/coding/harness development traces, existing benchmarks, Hugging Face Daily Papers or arXiv URLs, code repositories, spreadsheets, logs, documents, or plain natural-language instructions — without conforming to rigid categories or hand-writing a manifest.

On startup, `Super Agent` records whatever the user provided into `.autobench/workspaces/super/run_config.yaml`:

```yaml
schema_version: 1
domain: "<free-text domain label inferred from user goal>"
task_goal: "<concise summary of what benchmark capability the user wants to evaluate>"
dataset_name: "<short run slug>"
seed_inputs:                          # completely open list: local files, archives, dirs, URLs, papers, benchmarks, etc.
  - "<any user-supplied path, archive, repo, benchmark dir, or URL>"
seed_notes: "<optional free-form user guidance or context>"
cutoff_date: "2026-12-01"             # temporal boundary against future leakage
round_limit: 3                        # V0 -> V1 -> V2 -> V3
kb_endpoint: ./AutoBench-Knowledge-Base  # local checkout path or MCP/CLI adapter (optional)
enable_external_kb: true              # set false for controlled no-KB ablation forks
calibration_model: "<strong/mid calibration model>"  # or calibration_models: [...] — overlap with Judge ladder is allowed!
calibration_models:                                  # real solver model(s) executed inside Docker/Harbor during Stage 05 calibration
  - "<mid-model>"
  - "<frontier-model>"
isolation:
  mode: docker_harbor                 # OS-level Docker bind-mount + Harbor container isolation (zero pre_tool_use hook)
  heldout_dir: ./eval_heldout         # optional; NEVER mounted into Meta/Pipeline/Judge containers
evaluation:
  enable_rsi_transfer: auto           # auto (run if dev_benchmark_dir exists, else skip) | true | false
  dev_benchmark_dir: ./eval_dev/doc2harness  # optional frozen external Dev benchmark (mounted :ro ONLY into Judge!)
  dev_benchmark_format: harbor        # harbor (standard Harbor tasks) | custom (external evaluator such as Doc2Harness)
  dev_eval_cmd: null                  # required when format == custom; receives artifact & output_dir, prints/writes [0,1] score
  # Cross-model partial-order ladder: discovered from PenguinHarness's actual connected models at startup.
  # Any >= 3 available models with a clear capability gradient suffice (not restricted to any specific brands);
  # pause and ask the user ONLY if < 3 usable models are connected or no clear strong-vs-weak gradient exists.
  model_ladder:
    - { name: weak-model,     expected_rank: 1, provider: <provider>, model_id: <model_id> }
    - { name: mid-model,      expected_rank: 2, provider: <provider>, model_id: <model_id> }
    - { name: frontier-model, expected_rank: 3, provider: <provider>, model_id: <model_id> }
  strong_model_healthy_band: [0.10, 0.70]  # >=10% anti-collapse floor, <=70% anti-saturation ceiling
  ruler1_runs_per_task: 3             # default @3 (3 independent trials per model-task: avg@3 primary + pass@3 / pass^3)
  mode: user                          # user (default: human sampling OFF) | dev_exp (optional sampling ON)
```

> **Solver Reasoning Intensity**: Across both synthesis calibration and Fixed Judge evaluation, run evaluated solver models at their **highest supported thinking/reasoning intensity (extra high or max)** and wait for natural completion rather than throttling them at a lower default effort.

> **Isolation by Mount Boundary**: Pipeline/Meta containers mount ONLY `seed_inputs` (`:ro`), prior rounds/traces (`:ro`), and current round output dirs (`:rw`). Neither `dev_benchmark_dir` nor `heldout_dir` is ever mounted into Meta or Pipeline containers.

---

## Contract B — AutoResearch KB Query Contract

Regardless of the internal representation used by `AutoBench-Knowledge-Base`, Meta Agent interacts with it through a stable query abstraction (when `enable_external_kb: true`):

- **Input**:
  - `domain`: free-text target domain / capability focus
  - `stage`: `preprocess | design-env | write-instruction | rubric-verifier | review-calibrate | judge`
  - `failure_symptoms`: list of standardized tags (e.g., `["strong_model_saturated_over_70pct", "strong_model_collapsed_under_10pct", "high_fn_rigid_assert", "leakage_or_shortcut", "rsi_no_transfer"]`)
  - `top_k`: default `5`
- **Output (YAML / JSON list of method cards)**:
  ```yaml
  results:
    - work_id: "<kb_entry_id>"
      kb: "<builder-kb | judge-kb>"
      title: "<method card title from external KB>"
      relevance_reason: "<why this external method addresses the trace symptom>"
      actionable_pattern: "..."
      pitfalls: "..."
      source_path: "<builder-kb|judge-kb>/notes/<slug>.md"
  ```
- **Fallback**: If no CLI/MCP adapter is running, Meta Agent filters/greps `builder-kb/index/README.md` and `judge-kb/index/README.md` by tag/keyword (rather than dumping the full index into context) and reads only the top 3–5 matching `notes/<slug>.md` files. If no local KB is available, fall back to live Web Search.

---

## Contract C — Harbor Output, Full Judge Traces & Judge Protocol YAML Contract

### C.1 Canonical Harbor 1.0 Task Directory (Mandatory for ALL Synthesized Tasks)

```text
<round_dir>/harbor_tasks/<task_id>/
├── task.toml                # version = "1.0" + [metadata], [verifier], [agent], [environment]
├── instruction.md           # Clean, concise, leak-free prompt
├── environment/
│   ├── Dockerfile           # Version/digest-pinned image; deterministic deps; no solution/test leakage
│   └── ...                  # Seed assets, DBs, mock APIs (no .git/node_modules fixtures — build in Dockerfile RUN)
├── solution/
│   └── solve.sh             # Executable oracle reference solution
└── tests/
    ├── test.sh              # Runs verifier -> writes /logs/verifier/reward.txt (0..1) or reward.json
    └── test_outputs.py      # Deterministic state/output assertions or calibrated rubric script
```

Canonical `task.toml` skeleton:
```toml
version = "1.0"

[metadata]
author_name = "autobench"
difficulty = "medium"        # easy | medium | hard
verifier_type = "deterministic"  # deterministic | calibrated_rubric
tags = ["custom"]

[verifier]
timeout_sec = 300

[agent]
timeout_sec = 600

[environment]
cpus = 2
memory_mb = 4096
```

### C.2 Self-Contained Benchmark Bundle (`published_benchmark/`)

Assembled cleanly by the synthesis pipeline's own packaging step (no plugin-hardcoded gatekeeper script required):
- Clean copy of runnable Harbor 1.0 tasks under `published_benchmark/harbor_tasks/<task_id>/` (free of debug sidecars / `.git` / `__pycache__` / `node_modules`) consumed directly by `autobench-judge` (zero coupling to external evaluation/RSI plugins);
- Optional pipeline-generated `manifest.json` or `benchmark_config.toml` metadata for browsing/export.

### C.3 Full Judge Trace Export (`<judge_workspace>/public_traces/` → `workspaces/meta/v<t>/traces/judge_traces/`)

To help Meta Agent diagnose weaknesses and craft the strongest possible benchmark, Judge exports **complete evaluation results and full execution traces on our synthesized benchmark** into `<judge_workspace>/public_traces/`:

```text
<judge_workspace>/public_traces/
├── judge_report.yaml              # Full 3-ruler protocol YAML
├── per_task_scores.json           # Per-task x per-model score matrix, inversion flags & per-trial MMSP cost
├── cost_summary.json              # Judge cost summary (by Ruler & model) via Penguin's MMSP 3-bucket algorithm
├── ruler1_solver_traces/          # Full solver trajectories & verifier outputs on synthesized tasks
├── ruler3_rubric_traces/          # Full Rubric Auditor reasoning, 6-axis scores & per-task critiques
├── ruler2_rsi_traces/             # Full RSI Optimizer trajectories on synthesized tasks + aggregate Dev metrics
└── judge_execution_trace/         # Judge's own step-by-step evaluation log (external Dev/Held-out redacted)
```

> **MMSP Cost Accounting Convention (Aligned with Penguin Official Pricing)**: Every round's synthesis (`stage_logs/cost_summary.json`), Judge evaluation (`public_traces/cost_summary.json`), and Super scoreboard (`autobench_scoreboard.yaml`) record token usage and USD cost using Penguin's official **MMSP three-bucket pricing algorithm** (matching `penguin cost` and Penguin's model catalog `/docs/models`):
> - **Three token buckets** (USD per million tokens): `cache_read` (cache-hit input rate), `cache_write` (cache-write rate, or standard input rate for vendors without a separate cache-write fee), and `output` (thinking + reply output rate).
> - **Formula**: `(cache_read * rate_cache_read + cache_write * rate_cache_write + output * rate_output) / 1e6`, applying off-peak rates when the model's MMSP/Penguin catalog entry specifies an off-peak discount window and the request timestamp falls outside peak hours (peak rates otherwise).
> - On PenguinHarness, agents can directly query `penguin cost --by session --json` / `--by model --json` or sum per-request `token_usage` buckets against the Project's MMSP pricing table so per-task solve cost, Judge cost, Synthesis cost, and cost per valid task stay 100% consistent with Penguin's Cost Center.

> **Isolation Boundary**: Raw external `eval_dev/` & `eval_heldout/` task contents, Dev-side solver trajectories, and offline `dev_exp` human-audit packs stay strictly inside `<judge_workspace>/judge_private/` and are NEVER copied into `public_traces/`.

### C.4 Raw Judge Input JSON (`<judge_workspace>/logs/judge_raw_inputs.json`)

Passed directly to `skills/autobench-judge/scripts/score-report.mjs`:

```json
{
  "status": "ok",
  "round_id": "v0",
  "domain": "harness",
  "runs_per_task": 3,
  "tiers": [
    { "name": "weak-model",     "expected_rank": 1, "task_trials": [[0, 0, 0], [0, 0, 0], [1, 0, 0], [0, 0, 0]] },
    { "name": "mid-model",      "expected_rank": 2, "task_trials": [[1, 1, 0], [0, 1, 0], [1, 1, 1], [0, 0, 0]] },
    { "name": "frontier-model", "expected_rank": 3, "task_trials": [[1, 1, 1], [1, 1, 0], [1, 1, 1], [0, 0, 0]] }
  ],
  "rsi_transfer": {
    "enabled": true,
    "train_gain": 0.14,
    "dev_baseline": 0.42,
    "dev_after_rsi": 0.49
  },
  "rubric_audit": {
    "mode": "user",
    "mean_quality_score": 0.86,
    "pass_rate": 0.83,
    "human_audit_bundle": null,
    "top_defect_tags": [
      { "tag": "rigid_fn_overfit", "count": 3 },
      { "tag": "weak_negative_coverage", "count": 2 }
    ]
  },
  "diagnostic_trace_refs": [
    "public_traces/per_task_scores.json",
    "public_traces/ruler1_solver_traces/",
    "public_traces/ruler3_rubric_traces/",
    "public_traces/ruler2_rsi_traces/",
    "public_traces/judge_execution_trace/"
  ]
}
```
*(For `status: "needs_models"`, include `"message"` and `"discovered_models": [...]` — `score-report.mjs` preserves both fields cleanly in YAML. When no frozen Dev benchmark exists, set `"rsi_transfer": { "enabled": false }`.)*

### C.5 Judge Protocol YAML (`judge_report.yaml`)

Exact deterministic output produced by `score-report.mjs`:

```yaml
protocol_version: 1
status: "ok"                         # ok | benchmark_invalid | evaluation_failed | contaminated | needs_models
round_id: "v0"
domain: "harness"
task_count: 20
rulers:
  partial_order:
    runs_per_task: 3
    kendall_tau: 1
    tier_spread: 0.4
    scores_by_tier:
      "weak-model": 0.2
      "mid-model": 0.42
      "frontier-model": 0.6
    pass_at_3_by_tier:
      "weak-model": 0.25
      "mid-model": 0.75
      "frontier-model": 0.75
    pass_all_3_by_tier:
      "weak-model": 0
      "mid-model": 0.25
      "frontier-model": 0.5
    strongest_tier: "frontier-model"
    strongest_tier_score: 0.6        # Healthy band: [0.10, 0.70]
    strongest_tier_pass_rate: 0.6    # Must stay <= 0.70 (anti-saturation cap)
    strong_model_min_floor: 0.1      # Anti-collapse floor (>= 10%)
    strong_model_max_cap: 0.7        # Anti-saturation cap (<= 70%)
    strong_model_saturated: false
    strong_model_collapsed: false
    item_inversion_rate: 0.05
    healthy_difficulty_band_ratio: 0.8
    saturated_zero_ratio: 0.05
    saturated_one_ratio: 0.05
  rsi_transfer:
    enabled: true
    train_gain: 0.14
    dev_baseline: 0.42
    dev_after_rsi: 0.49
    dev_delta: 0.07
  rubric_audit:
    mode: "user"                     # user | dev_exp
    mean_quality_score: 0.86
    pass_rate: 0.83
    human_audit_bundle: null         # populated inside <judge_ws>/judge_private/ when mode == dev_exp
    top_defect_tags:
      - { tag: "rigid_fn_overfit", count: 3 }
      - { tag: "weak_negative_coverage", count: 2 }
composite_score: 0.7952
auto_diagnostics: []
diagnostic_trace_refs:
  - "public_traces/per_task_scores.json"
  - "public_traces/ruler1_solver_traces/"
  - "public_traces/ruler3_rubric_traces/"
  - "public_traces/ruler2_rsi_traces/"
  - "public_traces/judge_execution_trace/"
```
