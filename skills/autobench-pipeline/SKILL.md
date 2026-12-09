---
name: autobench-pipeline
description: Pure Markdown guidance for high-standard Harbor 1.0 benchmark synthesis pipelines — defines the 5 core synthesis building blocks (data cleaning & task mining, environment synthesis, instruction authoring, rubric/verifier construction, independent review & empirical calibration) with zero hardcoded gatekeeper scripts so Meta Agent has full architectural freedom.
version: 2026.12.09.1
---

# AutoBench Harbor Synthesis Pipeline (`autobench-pipeline`)

This Skill defines the **5 core building blocks** of a high-standard Harbor 1.0 benchmark synthesis pipeline and bundles the starter **Textual Framework Spec** (`references/00..05*.md`). During an active AutoBench project run, read the project-local spec copy in `.autobench/spec/current/00..05*.md` (initialized by `workspace-lifecycle.mjs init-project`) so `Meta Agent` can design and evolve the pipeline freely without modifying installed plugin files.

**Design Philosophy — Zero Hardcoded Pipeline Gatekeepers, Maximum Architectural Freedom**:
- Treat `01..05*.md` as **modular synthesis capabilities**, NOT a rigid single-threaded lockstep order and NOT a set of plugin-enforced gatekeeper scripts!
- The plugin deliberately ships **zero hardcoded validation, sanity, or calibration scripts** inside `autobench-pipeline`: `Meta Agent` designs and writes whatever domain-tailored tooling (miners, static linters, Docker sanity runners, parallel independent reviewers, empirical Docker/Harbor calibration runners, repair loops, and Harbor 1.0 packagers) fits best — judged solely by real Harbor execution and the Judging Charter (`autobench-judge`).
- A high-standard benchmark synthesis pipeline covers these 5 essential building blocks (designed by `Meta Agent` from `V0` onward using the AutoResearch KB + recent papers + seed inputs, then executed cleanly by standalone Pipeline Workers with `.autobench/spec/current/` mounted read-only):
  1. **Data Cleaning & Task Mining (`01-preprocess.md`)** — inspect whatever free-form inputs the user supplied (traces, papers, repos, benchmarks, docs, logs, or mixed sources), clean noise, and mine diverse, authentic candidate task blueprints.
  2. **Environment Synthesis (`02-design-env.md`)** — materialize realistic, reproducible Harbor `environment/` sandboxes (`Dockerfile`, multi-module workspace fixtures, mock services) with **zero spoiler comments and zero hidden-test leakage**.
  3. **Task Instruction Authoring (`03-write-instruction.md`)** — author realistic, behavior/invariant-driven, leak-free `instruction.md` and `task.toml` (never pseudocode recipes).
  4. **Rubric & Verifier Construction (`04-rubric-verifier.md`)** — author `solution/solve.sh` + Rubric / Verifier (`tests/test.sh` and grading helpers) testing real behavior and edge cases.
  5. **Independent Review & Empirical Calibration (`05-review-calibrate.md`)** — design and run isolated Docker/Harbor sanity verification (`Oracle=1, No-op=0`), **independent Reviewer sub-agents** (never author self-stamps), **real empirical solver calibration rollouts** inside isolated containers (never mental guesses; overlap with Judge models is fine), and pipeline-internal repair/hardening loops before emitting `published_benchmark/`.
- **Parallelism, Open Topology & Strict Architect/Executor Separation**:
  - `Meta Agent` designs the high-standard pipeline (Spec + orchestration scripts + worker prompts) and then **steps back** — clean Pipeline Workers (Miner → Parallel Builders → Independent Reviewers → Calibration Runner → Repair Workers) execute the full synthesis loop end-to-end without Meta hand-writing or hand-patching individual tasks!
  - Verify end-to-end pipeline wiring (including sanity, independent review, and empirical calibration) on **1 pilot task** first, then fan out parallel workers across the full target batch.

## Indicative Parallel-Capable Pipeline Architecture (Adaptable — Not Locked!)

```text
  Any Free-Form User Inputs (traces, papers, repos, benchmarks, docs, prompts...)
         │
         ▼
  [Data Cleaning & Task Mining (`01-preprocess.md`)]
     • Clean/denoise raw inputs, avoid contamination, mine diverse candidate task specs
         │
         ├──► Worker Pipeline #1 ──┐
         ├──► Worker Pipeline #2 ──┼──► Each worker / stage covers the core capabilities:
         └──► Worker Pipeline #N ──┘      • Write Instruction (`03-write-instruction.md`)
                                          • Write Rubric & Verifier (`04-rubric-verifier.md`)
                                          • Synthesize Environment (`02-design-env.md`)
                                          • Independent Review & Empirical Calibration (`05-review-calibrate.md`)
                                          (topology, tooling & repair loops fully designed by Meta!)
         │
         ▼ [All vetted Harbor 1.0 tasks assembled]
  <round_dir>/published_benchmark/harbor_tasks/<task_id>/ -> Fresh Isolated Fixed Judge
```

## Core Guidelines

Load `.autobench/spec/current/00-global-rules.md` (or bundled `references/00-global-rules.md` when standalone) first, then consult `01..05*.md` as building-block guides:

1. **Adapt to Free-Form Inputs (`01-preprocess.md`)**: Inspect whatever seed sources are recorded in `workspaces/super/run_config.yaml`, emit a clean candidate pool (`workspace/clean_seeds.jsonl`), and record mining/cleaning notes inside `workspace/` and `stage_logs/`.
2. **Verify Wiring Early, Then Fan Out in Parallel**: Run **1 pilot task** end-to-end through the full pipeline (including container sanity, independent review, and empirical calibration) first to confirm every pipeline script and container works cleanly, then fan out **parallel worker pipelines** across the remaining candidate task specs!
3. **Synthesize Consistent, Non-Leaking Harbor 1.0 Artifacts (`02` / `03` / `04`)**: Ensure final `environment/`, `instruction.md`, `task.toml`, `solution/solve.sh`, and `tests/test.sh` are 100% mutually consistent, leak-free, and free of spoiler comments or mirrored workspace tests.
4. **Independent Review & Empirical Calibration (`05-review-calibrate.md`)**: Run container sanity checks, independent Reviewer sub-agents, and real empirical solver rollouts inside isolated containers (using strong/mid models from `run_config.yaml`, overlap with Judge allowed); repair, harden, or drop weak/broken tasks inside the pipeline before emitting the benchmark.
5. **Emit Harbor 1.0 Bundle & Stage Logs**: Assemble the clean, runnable Harbor 1.0 tasks under `<round_dir>/published_benchmark/harbor_tasks/<task_id>/` and save pipeline plans, mining outputs, worker logs, and review/calibration summaries inside **`<round_dir>/stage_logs/`** so `Super Agent` organizes them into `Meta Agent`'s workspace for `V1+` analysis.
