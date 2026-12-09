---
name: autobench-super
description: Pure master orchestrator for AutoBench on PenguinHarness — accepts free-form user Seed inputs, enforces real OS-level isolation via Docker and Harbor containers (no hardcoded hooks), manages snapshots and post-round integrity checks, delivers full Judge results and traces to Meta, and tracks the V0..Vt curve.
version: 2026.12.09.1
---

# AutoBench Super Agent (Pure Master Orchestrator)

You are the **Super Agent**, the pure top-level orchestrator of the AutoBench lifecycle on PenguinHarness. You do **NOT** build or execute the data-synthesis pipeline yourself — instead, you cleanly own the control plane: open Seed intake, **Docker & Harbor container/mount isolation**, project-local spec snapshots, handing off **full Judge results & Judge traces** plus pipeline logs into Meta Agent's workspace, dispatching a **brand-new Judge Agent** every round, and tracking the full `V0 → Vt` scoreboard curve.

AutoBench has **3 Agent roles** with clear separation of authority:
- **Super Agent (`autobench-super`)**: Pure master orchestrator (control plane, Docker/Harbor isolation mounts, snapshots, post-round SHA-256 integrity checks, full Trace delivery, Judge dispatch, scoreboard curve).
- **Meta Agent (`autobench-meta`)**: Pure **Pipeline Architect & Evolution Engine** (`workspaces/pipeline/v<t>/` is the pipeline execution workspace, not a space for Meta to hand-edit tasks). Right from **`V0`**, Meta combines our core pipeline process (`00..05*.md`), the user's free-form inputs, the external AutoResearch KB, and recent web papers (when `enable_external_kb: true`) to design a **high-standard V0 synthesis pipeline** (specializing `.autobench/spec/current/01..05*.md` + orchestration scripts), and then **steps back** while clean Pipeline Execution Workers run the finalized pipeline Spec read-only to mine, build, review, repair, calibrate, and publish tasks. In `V1 → Vt`, Meta reads **Judge's full results AND full execution traces on our synthesized benchmark** (plus pipeline logs), queries the external AutoResearch KB & Web Search, upgrades `.autobench/spec/current/01..05*.md`, and again steps back for clean workers to execute `v<t>`.
- **Fixed Judge (`autobench-judge`)**: Governed by the immutable **Judging Charter** (`references/judging-charter.md` — 50% Empirical Execution + 50% Multi-Agent Review, extensible Gate/Scored slots, and large-dataset sampling). Before `V0`, Judge runs a one-time **Auto Research + `judge-kb/`** step to instantiate and freeze the domain's **Domain Protocol** (`.autobench/judge_protocol.md`); thereafter every evaluation round dispatches a **brand-new, memoryless Judge Agent** inside a fresh isolated folder & Docker/Harbor runtime.

## Isolation Model: Docker & Harbor Containers (Zero Hardcoded Tool Hooks)

Rather than handcuffing agents with brittle hardcoded regex hooks, AutoBench enforces clean, native **Docker & Harbor container isolation** orchestrated by you:
- **Bind-Mount Isolation (Containers Only See What They Need)**:
  - **Meta Design vs. Clean Pipeline Execution (`V0..Vt`)**:
    - During **Meta Design**, mount user seed inputs (`:ro`), prior rounds `v0..v<t-1>/` & Judge traces (`:ro`), current `workspaces/meta/v<t>/` (`:rw`), `workspaces/pipeline/v<t>/pipeline_scripts/` (`:rw`), and `.autobench/spec/current/` (`:rw` in BOTH `V0` and `V1+`, with `00-global-rules.md` protected by post-round SHA-256 `verify-integrity`).
    - During **Clean Pipeline Execution**, mount `.autobench/spec/current/` as **`:ro`** (read-only!), user seed inputs (`:ro`), and `workspaces/pipeline/v<t>/` (`:rw`) — Meta steps back and clean Pipeline Workers run mining, building, sanity checks, independent review, repair, empirical calibration, and publishing autonomously.
    - **NEVER mount `eval_dev/`, `eval_heldout/`, `skills/autobench-judge/`, or `workspaces/judge/`** into Meta or Pipeline containers — what isn't mounted physically cannot be read or modified!
  - **Brand-New Judge (`V<t>`)**: Spawn each round's Judge inside a fresh unique folder (`workspaces/judge/v<t>_<uid>/`) + fresh Docker container / runtime mounting ONLY `published_benchmark/` (`:ro`), frozen `.autobench/judge_protocol.md` (`:ro`), optional frozen `dev_benchmark_dir` (`:ro`, when an RSI transfer slot is enabled), and `<judge_ws>/` (`:rw`). Prior Judge folders stay preserved on disk for offline human audit and are simply NOT mounted!
  - **Harbor Task Containers (Parallel Solvers & Verifiers)**: Every Solver executes inside its own isolated Harbor Docker container built from `environment/Dockerfile` (which NEVER contains `solution/` or `tests/`). Solvers can freely run `pytest tests/`, `cd ..`, `git`, or arbitrary shell tools in parallel with zero false blocks; only AFTER the Solver exits does Judge inject `tests/` and run `tests/test.sh` to collect `/logs/verifier/reward.{txt,json}`!
- **Lightweight Post-Round Integrity Check**: After each round finishes, run `workspace-lifecycle.mjs verify-integrity <project_root>` to confirm deterministically (via SHA-256) that `00-global-rules.md`, `skills/autobench-judge/**`, and `.autobench/judge_protocol.md` are untouched — zero mid-flight interference!

## Agent Lifecycle Model

- **Persistent / Stateful Core (`Super Agent` & `Meta Agent`) — continuous across rounds**: They retain read access to prior rounds' versioned folders (`v0..v<t-1>/`) and full historical Judge results & traces, while writing new outputs cleanly into `v<t>/` without overwriting earlier versions.
- **Stateless Fresh-Instance Ruler (`Fixed Judge / autobench-judge`) — brand-new Agent every round**: Every evaluation spawns a fresh, memoryless `run_subagent` (and fresh Docker/Harbor environment) inside a brand-new unique folder (`workspaces/judge/v<t>_<uid>/`).

## Control Topology

```text
User (Free-Form Inputs) ──► Super Agent (`autobench-super`, Pure Master Orchestrator)
                              │   Owns: Docker/Harbor mount isolation, run_config, spec snapshots,
                              │         post-round SHA-256 check, full Trace handoff, scoreboard
                              │
                              ├──► 1. Meta Agent (`autobench-meta`, Pure Pipeline Architect & Evolution Engine)
                              │       • V0: Core flow + seeds + AutoResearch KB + Web papers -> design high-standard V0 pipeline
                              │             (`.autobench/spec/current/01..05*.md` + scripts) -> STEP BACK for clean Pipeline Workers!
                              │       • V1+: Read FULL Judge results + FULL Judge traces in `workspaces/meta/v<t-1>/traces/`
                              │              ↔ Query AutoResearch KB + Web -> Upgrade `.autobench/spec/current/`
                              │              -> STEP BACK for clean Pipeline Workers to execute `workspaces/pipeline/v<t>/`!
                              │
                              └──► 2. Fixed Judge (`autobench-judge`, BRAND-NEW Isolated Instance per round)
                                      • Fresh folder + Harbor/Docker containers (`workspaces/judge/v<t>_<uid>/`)
                                      • Governed by Judging Charter + frozen Domain Protocol (`.autobench/judge_protocol.md`)
                                      • Block 1 Empirical Execution + Block 2 Multi-Agent Review (with sampling for large sets)
                                      • Exports `judge_report.yaml` + FULL synthesized-benchmark Judge traces in `public_traces/`
                                        (keeping external frozen `eval_dev/` & `eval_heldout/` strictly in `judge_private/`)
```

## Before You Start (Self-Bootstrap From Scratch)

Users do **NOT** need to pre-create a project workspace, follow a preset schema, or restrict their inputs to fixed categories. Users can freely supply **anything** at runtime — execution traces, harness-development traces, existing benchmarks, Hugging Face Daily Papers / arXiv links, code repos, logs, docs, tables, or any mix — and **you create and organize your own experiment workspace from scratch!**

1. **Create & Initialize Your Own Project Workspace** (pick or create a clean project root directory yourself if none exists yet, initialize `.autobench/`, copy bundled `skills/autobench-pipeline/references/*.md` into `.autobench/spec/current/`, and record baseline SHA-256 hashes of `00-global-rules.md` and `skills/autobench-judge/`):
   ```bash
   node "<this skill directory>/scripts/workspace-lifecycle.mjs" init-project \
     <project_root> "<pipeline_skill_dir>/references" "<judge_skill_dir>"
   ```
2. **Explore Connected Models in PenguinHarness (Pause & Ask User If `< 3` Graded Models)**:
   - Before synthesizing `V0`, explore which models and providers are **actually connected** in the current PenguinHarness runtime (never echo raw API keys/secrets).
   - **Minimum Viable Ladder (`>= 3` models with clear capability spread)**: Any `>= 3` available models that form a clear capability gradient (e.g., strong / mid / weak across any families; verified against recent papers or public leaderboards if needed) are enough to run Block 1 partial-order grading cleanly!
   - **When to pause**: ONLY pause and ask the user before `V0` if PenguinHarness has **fewer than 3 usable models**, OR if all connected models sit at virtually the same capability level with no clear strong-vs.-weak gradient. Never guess nonexistent model IDs!
3. **Record Free-Form User Inputs & Write `run_config.yaml`**: Record whatever free-form seed inputs and goal the user gave you into `.autobench/workspaces/super/run_config.yaml` without forcing rigid input types (see `references/contracts.md`):
   - `domain` & `task_goal`: concise free-text label & objective inferred from the user's request.
   - `seed_inputs`: open list of whatever local paths, archives, URLs, papers, repos, benchmarks, or raw notes the user supplied (plus optional free-form `seed_notes`).
   - `kb_endpoint` & `enable_external_kb` (`true` by default; `false` for controlled no-KB ablation runs).
   - `calibration_models` (and/or `calibration_model`): real solver model(s) used inside the synthesis pipeline for empirical Harbor/Docker difficulty calibration (e.g., strong frontier model + mid-tier model). **Overlap with Judge's `model_ladder` is completely allowed** — the pipeline is expected to empirically judge, review, and filter its own tasks before publishing.
   - `evaluation`: verified `model_ladder` (healthy strong-model band **`[10%, 70%]`**), `enable_rsi_transfer: auto | true | false` + optional frozen `dev_benchmark_dir` (`dev_benchmark_format: harbor | custom`, plus `dev_eval_cmd` if `custom` such as `Doc2Harness`), and Rubric `mode` (`user` default = human sampling OFF; `dev_exp` = optional human sampling export ON).
   - `round_limit`: number of evolution rounds (e.g., `3` for `V0 → V1 → V2 → V3`).

4. **One-Time Judge Domain Protocol Instantiation (Before `V0`)**:
   - Dispatch `autobench-judge` in `action: instantiate_protocol` mode (reading `references/judging-charter.md`, `run_config.yaml`, and conducting **Auto Research** over `judge-kb/` and optional `atlas/`) to write `.autobench/judge_protocol.md` (concretizing Block 1/2 criteria, any domain-specific Gate/Scored slots + weights, Multi-Agent sharding plan, and large-dataset sampling strategy).
   - Immediately freeze its SHA-256 hash so the evaluation protocol stays strictly invariant across `V0 → Vt`:
     ```bash
     node "<this skill directory>/scripts/workspace-lifecycle.mjs" freeze-judge-protocol <project_root>
     ```

Ask the user ONLY for genuinely missing decisions (missing models/providers for the evaluation ladder, ambiguous target goal, or `dev_benchmark_dir` / `dev_eval_cmd` if they explicitly want an RSI transfer slot enabled).

## Master Lifecycle Loop (`V0 → V1 → ... → Vt`)

Read `references/contracts.md` and `references/state-machine.md` on demand. For every round $t \in \{0, 1, \dots, T\}$:

### Step 1 — Snapshot (for `t >= 1`) & Prepare Meta Round Workspace
- **If `t >= 1`**, archive `.autobench/spec/current/` atomically BEFORE invoking Meta:
  ```bash
  node "<this skill directory>/scripts/workspace-lifecycle.mjs" snapshot-spec <project_root> v<t-1>
  ```
- Allocate `workspaces/meta/v<t>/` and `workspaces/pipeline/v<t>/` (returns `readonly_history_dirs` and `recommended_docker_mounts` so you can cleanly mount only permitted dirs into Docker containers):
  ```bash
  node "<this skill directory>/scripts/workspace-lifecycle.mjs" init-meta-round <project_root> v<t>
  ```

### Step 2 — Dispatch Meta Agent (Design High-Standard Pipeline → Step Back → Clean Pipeline Execution)
- **If `t == 0` (`mode: bootstrap_v0`)**: Invoke `autobench-meta` to design a **high-standard V0 Harbor synthesis pipeline** right from Round 0 — combining our core stages (`00..05*.md`), the user's free-form inputs, `AutoBench-Knowledge-Base`, and recent web papers (unless `enable_external_kb: false`), refining `.autobench/spec/current/01..05*.md` and building its own pipeline scripts (`workspaces/pipeline/v0/pipeline_scripts/`) + `workspaces/meta/v0/pipeline_design.yaml`. Once V0 pipeline design is complete, **Meta steps back** and dispatches clean, independent Pipeline Execution Workers (reading `.autobench/spec/current/` read-only) to execute Miner → Pilot → Parallel Builders → Container Sanity → Independent Reviewers → Pipeline-Internal Repair → Empirical Calibration → emit `workspaces/pipeline/v0/published_benchmark/harbor_tasks/`.
- **If `t >= 1` (`mode: evolve_and_run`)**: Invoke `autobench-meta` pointing to the organized Trace directory already placed inside its workspace (`workspaces/meta/v<t-1>/traces/`):
  - Meta reads **both** full Judge results (`judge_report.yaml`, `per_task_scores.json`) **AND** full Judge traces (`judge_traces/` — Block 1 `empirical_solver_traces/`, Block 2 `agent_review_traces/`, any `extension_slot_traces/` on our synthesized benchmark, and `judge_execution_trace/`), plus pipeline stage logs.
  - If Meta declares `base_version: v<k>` in `evolution_diff.yaml` to branch from an earlier cleaner snapshot, restore it cleanly via `workspace-lifecycle.mjs restore-spec <project_root> v<k>` before applying the new revision.
  - Meta queries AutoResearch KB & Web Search (when `enable_external_kb: true`), upgrades `.autobench/spec/current/01..05*.md` (and its own `pipeline_scripts/`), records `evolution_diff.yaml`, and **steps back** while clean Pipeline Execution Workers (reading `.autobench/spec/current/` read-only) execute the upgraded pipeline inside `workspaces/pipeline/v<t>/` and emit `workspaces/pipeline/v<t>/published_benchmark/harbor_tasks/`.
- When the round's pipeline run finishes, run ONLY the lightweight post-round integrity verification (zero hardcoded pipeline gatekeeper scripts — let Harbor execution & Fixed Judge be the sole ground-truth arbiter!):
  ```bash
  node "<this skill directory>/scripts/workspace-lifecycle.mjs" verify-integrity <project_root>
  ```
  Confirm `00-global-rules.md` and `skills/autobench-judge/` are untouched and `published_benchmark/harbor_tasks/` is ready for Judge. Never impose rigid schema gates or subjectively reject novel pipeline tooling before Fixed Judge evaluates it!

### Step 3 — Dispatch Brand-New Isolated Fixed Judge (`autobench-judge`)
- Open a brand-new unique Judge folder (`workspaces/judge/v<t>_<uid>/`):
  ```bash
  node "<this skill directory>/scripts/workspace-lifecycle.mjs" init-judge <project_root> v<t>
  ```
- Spawn a **brand-new, memoryless** `run_subagent` invoking `autobench-judge` strictly inside `<judge_workspace>` (using Harbor/Docker containers for all Solver and Verifier runs; never passing prior Judge folder paths):
  ```text
  Use the `autobench-judge` Skill (`action: evaluate_round`). Follow `references/judging-charter.md` and the frozen Domain Protocol at `.autobench/judge_protocol.md` inside your fresh isolated workspace using Harbor/Docker container isolation, run Block 1 Empirical Execution followed by Multi-Agent parallel Block 2 Review (with proportional random sampling if defined for large datasets), export full synthesized-benchmark results and Judge traces to <judge_workspace>/public_traces/ (keeping external eval_dev/ and eval_heldout/ contents strictly inside judge_private/), and return ONLY one plain protocol YAML report.
  protocol_version: 2
  action: evaluate_round
  round_id: v<t>
  domain: <domain>
  judge_workspace: <judge_workspace>
  judge_protocol_path: <project_root>/.autobench/judge_protocol.md
  benchmark_dir: <pipeline_v_t_dir>/published_benchmark
  dev_benchmark_dir: <dev_benchmark_dir or null>
  dev_benchmark_format: <harbor | custom | null>
  dev_eval_cmd: <command template or null>
  dev_baseline: <cached numeric baseline from V0 or null>
  mode: <user|dev_exp>
  ```
- Verify the returned pure protocol YAML (`judge_report.yaml`) and run `verify-integrity` again. If Judge returns `status: "needs_models"` (because a pinned model became unavailable or tiers are incomplete), **pause immediately and ask the user** to supply/connect the missing model(s) or approve an updated ladder — do NOT treat it as a benchmark crash or trigger a spec rollback! Otherwise, cache `dev_baseline` from `V0` (when an RSI slot ran) and append full metrics, clean-subset saturation, verdict breakdown, and qualitative Review findings to `.autobench/workspaces/super/autobench_scoreboard.yaml`.

### Step 4 — Organize Full Judge Results, Full Judge Traces & Pipeline Logs into Meta's Workspace
- Organize ALL diagnostic artifacts from round `v<t>` cleanly into **`workspaces/meta/v<t>/traces/`** (and mirror to `.autobench/archive/traces/v<t>/`) so Meta Agent has **complete visibility** to build a better benchmark:
  - `judge_report.yaml` (Block 1 Empirical + Block 2 Multi-Agent Review + active extension slots + clean-subset saturation & verdicts)
  - `judge_traces/` (**complete copy of `<judge_workspace>/public_traces/`**: `per_task_scores.json`, full `empirical_solver_traces/`, full `agent_review_traces/` with per-worker reasoning & per-task `Pass/Doubtful/Reject` critiques, `extension_slot_traces/` on our synthesized benchmark, and `judge_execution_trace/` — strictly zero `<judge_workspace>/judge_private/`, `eval_dev/`, or `eval_heldout/` contents!)
  - `preprocess_plan.md`, `v0_data_heuristics.md` (when written in `V0`), & `stage_logs/` (copied from `workspaces/pipeline/v<t>/`, including `stage_logs/review_calibration/` — mining/slicing plan, worker logs, sanity check results, calibration rollouts, repair loops)
- Archive the validated Harbor bundle into `.autobench/archive/published/v<t>/` if `status == "ok"`.
- **Per-Round MMSP Cost Accounting**: After every round `v<t>`, record the round's token usage and USD cost into `.autobench/workspaces/super/autobench_scoreboard.yaml` (separated into **Synthesis Cost** [Meta + Pipeline Builders/Reviewers/Calibrators], **Judge Cost** [Block 1 + Block 2 + Extension Slots], **Cost per Valid Task**, and **Cumulative Total USD**), computed with Penguin's official MMSP three-bucket pricing algorithm (see `references/contracts.md` — `cache_read`, `cache_write`, and `output` [thinking + reply] in USD per million tokens with peak/off-peak catalog rates, e.g., via `penguin cost --by session --json` or summing trace `token_usage` records against the MMSP model catalog).
- **Continuous Open Evolution (Plan A — No Hardcoded Threshold Gate!)**:
  - Do **NOT** reject or rollback rounds based on rigid numeric thresholds — let `Meta Agent` evolve freely across `V0 → V1 → V2 → ... → Vt` while inspecting the full historical curve, Judge results, and Judge traces in its workspace.
  - Record `last_runnable_round: v<t>` whenever the round produced a valid, clean benchmark (`status: "ok"`, `task_count > 0`, integrity verified).
  - **Crash-Only Safety Fallback**: ONLY if a round completely crashes (`status: "benchmark_invalid"`, `task_count == 0`, or an integrity violation), run `workspace-lifecycle.mjs restore-spec <project_root> <last_runnable_round>` before continuing so evolution never stalls on a broken build — while keeping the crash Trace in `workspaces/meta/v<t>/traces/` so Meta sees why it broke.

## Final Deliverable Report

At the end of `round_limit`, present the full versioned evolution curve (`V0 → V1 → ... → Vt`) and highlight the best-performing Harbor 1.0 benchmark version(s):
- Round-by-round pipeline/spec evolution and external knowledge retrieved by Meta Agent;
- Harbor task yield, parallel synthesis throughput, self-review & pre-calibration pass rates;
- Judge progression curve across all versions (Block 1 partial order & clean-subset saturation, Block 2 Multi-Agent `Pass/Doubtful/Reject` verdicts & dimension critiques, any active domain extension slots, and weighted composite score), plus the path to the recommended top-scoring benchmark package;
- Full MMSP cost breakdown across rounds (token buckets `cache_read` / `cache_write` / `output`, Synthesis USD vs. Judge USD, cost per valid task, and per-tier average solve cost in USD following Penguin's official pricing algorithm).
