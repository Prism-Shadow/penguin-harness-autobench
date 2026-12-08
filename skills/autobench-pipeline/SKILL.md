---
name: autobench-pipeline
description: Flexible, parallel-capable Harbor 1.0 benchmark synthesis pipeline — outlines essential V0 building blocks (data cleaning & task mining, instruction authoring, rubric/verifier construction, environment synthesis, calibration & review) while keeping topology, ordering, and fan-out open for V0 adaptation and V1+ search.
version: 2026.12.08.3
---

# AutoBench Harbor Synthesis Pipeline (`autobench-pipeline`)

This Skill outlines the **essential building blocks** of a Harbor 1.0 benchmark synthesis pipeline and bundles the starter **Textual Framework Spec** (`references/00..05*.md`). During an active AutoBench project run, read the project-local spec copy in `.autobench/spec/current/00..05*.md` (initialized by `workspace-lifecycle.mjs init-project`) so `Meta Agent` can evolve the pipeline freely without modifying installed plugin files.

**Design Philosophy — High-Standard Modular Pipeline With Clean Execution**:
- Treat `01..05*.md` as **modular synthesis capabilities**, NOT a rigid single-threaded lockstep order!
- A high-standard benchmark synthesis pipeline covers these 5 essential building blocks (designed and specialized by `Meta Agent` from `V0` onward using the AutoResearch KB + recent papers + seed inputs, then executed cleanly by standalone Pipeline Workers with `.autobench/spec/current/` mounted read-only):
  1. **Data Cleaning & Task Mining (`01-preprocess.md`)** — inspect whatever free-form inputs the user supplied (traces, papers, repos, benchmarks, docs, logs, or mixed sources), clean noise, and mine diverse, authentic candidate task blueprints.
  2. **Environment Synthesis (`02-design-env.md`)** — materialize realistic, reproducible Harbor `environment/` sandboxes (`Dockerfile`, multi-module workspace fixtures, mock services) with **zero spoiler comments and zero hidden-test leakage**.
  3. **Task Instruction Authoring (`03-write-instruction.md`)** — author realistic, behavior/invariant-driven, leak-free `instruction.md` and `task.toml` (never pseudocode recipes).
  4. **Rubric & Verifier Construction (`04-rubric-verifier.md`)** — author `solution/solve.sh` + Rubric / Verifier (`tests/test.sh` and grading helpers) testing real behavior and edge cases.
  5. **Independent Review & Empirical Calibration (`05-review-calibrate.md`)** — run executable Docker sanity checks (`check-sanity.mjs --docker`: Oracle=1, No-op=0), dispatch **independent Reviewer sub-agents** (never author self-stamps), run **real empirical solver calibration rollouts** inside isolated Harbor/Docker containers (never hand-written `estimated_band` guesses; overlap with Judge models is fine), and loop failed/too-easy tasks through pipeline-internal repair/hardening workers before publishing.
- **Parallelism, Open Topology & Strict Architect/Executor Separation**:
  - You do **NOT** have to execute strictly one task at a time or lock into a single fixed arrow!
  - `Meta Agent` designs the high-standard pipeline (Spec + orchestration scripts + worker prompts) and then **steps back** — clean Pipeline Workers (Miner → Parallel Builders → Independent Reviewers → Calibration Runner → Repair Workers) execute the full synthesis loop end-to-end without Meta hand-writing or hand-patching individual tasks!
  - Verify end-to-end pipeline wiring (including sanity, independent review, and calibration) on **1 pilot task** first, then fan out parallel workers across the full target batch.

## Indicative Parallel-Capable V0 Architecture (Adaptable — Not Locked!)

```text
  Any Free-Form User Inputs (traces, papers, repos, benchmarks, docs, prompts...)
         │
         ▼
  [Data Cleaning & Task Mining (`01-preprocess.md`)]
     • Clean/denoise raw inputs, avoid contamination, mine diverse candidate task specs
         │
         ├──► Worker Pipeline #1 ──┐
         ├──► Worker Pipeline #2 ──┼──► Each worker covers the core synthesis capabilities:
         └──► Worker Pipeline #N ──┘      • Write Instruction (`03-write-instruction.md`)
                                          • Write Rubric & Verifier (`04-rubric-verifier.md`)
                                          • Synthesize Environment (`02-design-env.md`)
                                          • Calibrate & Self-Review (`05-review-calibrate.md`)
                                          (order & repair loops flexible per task/domain!)
         │
         ▼ [All valid tasks collected]
  validate-harbor.mjs --publish ... --domain <domain> -> published_benchmark/
```

## Core Guidelines

Load `.autobench/spec/current/00-global-rules.md` (or bundled `references/00-global-rules.md` when standalone) first, then consult `01..05*.md` as building-block guides:

1. **Adapt to Free-Form Inputs (`01-preprocess.md`)**: Inspect whatever seed sources are recorded in `workspaces/super/run_config.yaml`. Write a concise heuristic plan (`workspace/preprocess_plan.md` and optional `workspace/v0_data_heuristics.md`) describing how you clean, slice, mine task ideas, and allocate quotas across inputs, emitting a structured candidate pool (`workspace/clean_seeds.jsonl`).
2. **Verify Wiring Early, Then Fan Out in Parallel**: Synthesize and verify **1 quick pilot task** end-to-end first (`check-sanity.mjs` Oracle=1, No-op=0) to confirm environment, verifier, and Harbor layout work smoothly on this dataset, then fan out **parallel worker pipelines** across the remaining candidate task specs!
3. **Synthesize Consistent Harbor 1.0 Artifacts (`02` / `03` / `04`)**: Whether you draft the instruction/rubric first or materialize the environment first, ensure the final `environment/`, `instruction.md`, `task.toml`, `solution/solve.sh`, and `tests/test.sh` are 100% mutually consistent and leak-free.
4. **Independent Review & Empirical Calibration (`05-review-calibrate.md`)**: Run `check-sanity.mjs --docker`, dispatch an **independent Reviewer sub-agent** to audit every task (no author self-stamping), and run **real empirical calibration rollouts** inside isolated containers with actual model(s) from `run_config.yaml` (strictly no hand-written `estimated_band` guesses; using strong/frontier models that overlap with Judge is allowed). Repair, harden, or drop defective/too-easy tasks before publishing.
5. **Publish & Stage Logs**:
   ```bash
   node "<this skill directory>/scripts/validate-harbor.mjs" <round_dir>/harbor_tasks \
     --review-calibration-dir <round_dir>/stage_logs/review_calibration \
     --require-calibration \
     --publish <round_dir>/published_benchmark \
     --benchmark-id <domain>-autobench-v<t> \
     --domain <domain>
   ```
   Save pipeline plans, mining outputs, worker logs, and calibration/review summaries inside **`<round_dir>/stage_logs/`** so `Super Agent` organizes them into `Meta Agent`'s workspace for `V1+` analysis.
