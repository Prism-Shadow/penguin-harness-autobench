# AutoBench workspaces and evaluation

## Run configuration

The Super Agent writes `.autobench/workspaces/super/run_config.yaml`. Accept free-form seed material such as repositories, traces, papers, logs, benchmarks or user notes. Record the approved scope without requiring a user-written manifest.

| Field | Value |
|---|---|
| `schema_version`, `dataset_name` | Configuration version and dataset identifier |
| `domain`, `task_goal`, `target_count` | Target capability, intended use and benchmark size |
| `seed_inputs`, `seed_notes`, `cutoff_date` | Initial materials (possibly empty), permission to discover additional sources, constraints and revision boundary |
| `enable_external_kb`, `kb_endpoint` | Enable KB and web research by default unless disabled for the run. Record the KB location |
| `generation`, `calibration_models` or `calibration_model`, `budget` | Author and solver settings, trials, tools and cost limits |
| `round_limit` | Final generation round, starting at v0 |
| `isolation` | Docker and Harbor settings, including any reserved held-out directory |
| `evaluation` | Scope, intended use, optional Judge revision and user-specified constraints |

Use `seed_notes` to pass along the user’s source instructions. `enable_external_kb` controls methods research independently. Discovery access applies to seed collection only. Keep secrets and restricted source paths out of published material. Supply each worker with only its authorized subset. The lifecycle script creates workspaces and mount suggestions. The coordinator must enforce isolation using the actual container runtime.

## AutoResearch KB Query Contract

Regardless of the internal representation used by `AutoBench-Knowledge-Base`, Meta Agent interacts with it through a stable query abstraction (when `enable_external_kb: true`):

- **Input**:
  - `domain`: free-text target domain / capability focus
  - `stage`: `preprocess | design-env | write-instruction | rubric-verifier | review-calibrate | judge`
  - `failure_symptoms`: list of standardized tags (e.g., `["high_fn_rigid_assert", "leakage_or_shortcut", "missing_coverage"]`)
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

## Published input

The Super Agent supplies a clean, read-only `published_benchmark/` as `benchmark_dir`. Its `harbor_tasks/` directory is `tasks_dir`. Include only runnable tasks and approved dataset documentation, build requirements and optional manifest. Exclude Git history, working files, author notes, prior answers and logs. Links must resolve inside their own component. Verify the tasks in Harbor before publication.

### Harbor 1.0 task layout

```text
<round_dir>/published_benchmark/harbor_tasks/<task_id>/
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

Example `task.toml`. Choose resources and time limits for the task and approved run budget.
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

## Existing benchmarks

For a benchmark produced elsewhere, use the published task set directly in [the evaluation step](../SKILL.md#3-coordinate-evaluation). Provide a read-only input and a fresh private workspace for each benchmark. The AutoBench Super Agent schedules the evaluation using the same procedure as for a newly generated benchmark. Keep generation sessions, prior model answers and unrelated projects out of the evaluation workspace.

Follow the external repository for the evaluation procedure. Retain the report and record the actual Judge revision alongside the benchmark identifier. For a comparison, keep evaluation conditions consistent across the selected task sets.
