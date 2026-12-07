---
name: autobench-pipeline
description: General Harbor 1.0 benchmark synthesis pipeline — one-time heuristic global Data Preprocess followed by a 4-step synthesis loop (Design Environment -> Write Instruction -> Write Rubric/Verifier -> Self-Review & Pre-Calibration with a single feedback arrow back to Design Environment).
version: 2026.12.07.4
---

# AutoBench Harbor Synthesis Pipeline (`autobench-pipeline`)

This Skill defines the **general-purpose V0 synthesis workflow** and bundles the initial **Textual Framework Spec** (`references/00..05*.md`). During an active AutoBench project run, read the project-local spec copy in `.autobench/spec/current/00..05*.md` (initialized by `workspace-lifecycle.mjs init-project`) so `Meta Agent` can evolve the spec safely without modifying installed plugin files.

**Design Philosophy**: Keep the initial `V0` pipeline skeleton **clean, minimal, and domain-agnostic** so it works out of the box on any seed data. On the first run (`V0`), the executing Agent **may inspect the actual input data format and attach lightweight, data-adaptive heuristic rules** (`workspace/v0_data_heuristics.md` alongside Step 0's `workspace/preprocess_plan.md`) so the base pipeline fits the concrete data modality naturally without hardcoding domain recipes into the Skill. Deeper, literature-backed domain specializations are discovered and promoted into `.autobench/spec/current/01..05*.md` by `Meta Agent` during `V1 → Vt` via the external AutoResearch KB and Web Search based on real Trace & Judge evidence.

## General V0 Pipeline (Global Preprocess + 4-Step Synthesis Loop)

```text
  Any Free-Form Seed Input (raw data, repos, tables, logs, existing benchmark...)
         │
         ▼
  [Step 0 · Global One-Time] 启发式全量数据预处理 (`01-preprocess.md`)
         │  -> Inspect data, design preprocess_plan.md, emit clean_seeds.jsonl
         ▼
  ┌────────────────────────────────────────────────────────────────────────────┐
  │                 Core Synthesis Loop (Single Feedback Arrow)                │
  │                                                                            │
  │  [Step 1] Design Environment (`02-design-env.md`)                          │
  │      │     -> environment/{Dockerfile, fixtures} + env_design.md           │
  │      ▼                                                                     │
  │  [Step 2] 编写题面 (`03-write-instruction.md`)                              │
  │      │     -> task.toml + instruction.md (grounded strictly in Step 1 env) │
  │      ▼                                                                     │
  │  [Step 3] 编写 Rubric / 评分机 (`04-rubric-verifier.md`)                    │
  │      │     -> solution/solve.sh + tests/test.sh (aligned to env + prompt)  │
  │      ▼                                                                     │
  │  [Step 4] 自审与预校准 (`05-review-calibrate.md`)                           │
  │      │  ├─ Review: self-audit + scripts/check-sanity.mjs (Oracle=1, Noop=0)│
  │      │  └─ Calibration: quick difficulty check (separate calibration model)│
  │      │                                                                     │
  │      ├──► [If defective or wrong difficulty] Single feedback arrow back    │
  │      │    ONLY to Step 1 (Design Environment) to resync Env->Prompt->Grader│
  │      │    (max 2 loops; drop unusable individual seeds instead of          │
  │      │     re-running Step 0!)                                             │
  └──────┼─────────────────────────────────────────────────────────────────────┘
         ▼ [Pass]
  validate-harbor.mjs --publish ... --domain <domain> -> published_benchmark/
```

## Execution Procedure

Load `.autobench/spec/current/00-global-rules.md` (or bundled `references/00-global-rules.md` when standalone) first, then read each stage file immediately before executing that step:

0. **Step 0 — Heuristic Global Data Preprocess (`01-preprocess.md`)**: Run **once globally across all raw seed inputs** recorded in `workspaces/super/run_config.yaml`. Inspect the actual dataset, heuristically design a tailored preprocessing plan (`workspace/preprocess_plan.md` — how to denoise, slice & group, set per-group task quotas, pair seeds with target environments via `env_hint`, and isolate splits), execute it once, and emit `workspace/clean_seeds.jsonl`. Never loop individual task failures back here.
1. **Step 1 — Design Environment (`02-design-env.md`)**: Environment-First — design the scenario, capability target, and concrete runnable **Harbor `environment/`** (`Dockerfile` + data/workspace fixtures) before writing prompts or graders. (On feedback loops where `environment/` itself needs no change, verify and pass cleanly through to Step 2.)
2. **Step 2 — Write Instruction (`03-write-instruction.md`)**: Grounded strictly in the concrete environment built in Step 1, author `task.toml` and `instruction.md` with clear, unambiguous goals and zero leakage.
3. **Step 3 — Write Rubric & Verifier (`04-rubric-verifier.md`)**: Author the working reference solution (`solution/solve.sh`) and Rubric / Verifier (`tests/test.sh` + helper scripts) strictly aligned to both Step 1's environment state and Step 2's instruction.
4. **Step 4 — Self-Review & Pre-Calibration (`05-review-calibrate.md`)**:
   - **Review**: Self-audit consistency across Env, Instruction, and Grader; run `node "<this skill directory>/scripts/check-sanity.mjs" [--docker] <task_dir>` (`Oracle = 1`, `No-op = 0`).
   - **Pre-Calibration**: Run a lightweight calibration rollout using `calibration_model` (distinct from Judge's pinned model ladder) to verify difficulty is neither trivially saturated nor broken/unsolvable.
   - **Single Feedback Route**: If defects or difficulty mismatches appear, loop back **ONLY to Step 1 (`Design Environment`)** with diagnostic notes so Env → Instruction → Rubric/Verifier stay synchronized (max 2 loops per task; drop unusable individual seeds and draw a fresh seed from `clean_seeds.jsonl`).
5. **Publish & Stage Logs**:
   ```bash
   node "<this skill directory>/scripts/validate-harbor.mjs" <round_dir>/harbor_tasks \
     --publish <round_dir>/published_benchmark \
     --benchmark-id <domain>-autobench-v<t> \
     --domain <domain>
   ```
   Write all stage, review, and calibration logs strictly inside **`<round_dir>/stage_logs/`** (Super Agent collects them into `workspaces/meta/v<t>/traces/` and `.autobench/archive/traces/v<t>/` after the round completes).
