# `@penguinharness/autobench`

**AutoBench** is a native **PenguinHarness** Skill plugin for **automated Harbor 1.0 benchmark synthesis, self-contained multi-ruler evaluation, and external-knowledge-driven pipeline evolution**.

Instead of hardcoding brittle domain recipes, rigid input enums, bare-bones V0 rough drafts, or restrictive `pre_tool_use` regex hooks, AutoBench enforces clean **OS-level Docker & Harbor container isolation** orchestrated by `Super Agent`: users freely supply whatever inputs they want (agent/harness traces, Hugging Face Daily Papers, existing benchmarks, code repositories, docs, or mixed sources); right from **`V0`**, `Meta Agent` combines our core pipeline process (`00..05*.md`), [`AutoBench-Knowledge-Base`](https://github.com/Prism-Shadow/AutoBench-Knowledge-Base), and live Web / recent benchmark papers to design a **high-standard synthesis pipeline** (including mandatory **Independent Review** and **Real Empirical Docker/Harbor Calibration**) and then **steps back** so clean Pipeline Workers execute end-to-end; in `V1 → Vt`, `Meta Agent` reads **Judge's full results AND full synthesized-benchmark Judge traces** plus KB/Web to upgrade the pipeline further and again steps back for clean execution.

---

## 1. System Architecture & Evolution Loop

![AutoBench System Architecture Overview](docs/assets/architecture.svg)

AutoBench converges cleanly onto **3 Agent roles** with zero coupling to external evaluation or RSI plugins and zero hardcoded tool-intercept hooks:

| Agent Role | Skill | Lifecycle | Dedicated Workspace | Core Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **Super Agent** | `autobench-super` | Persistent across `V0 → Vt` | `.autobench/workspaces/super/`<br>`.autobench/archive/` | Pure top-level orchestrator (never builds the synthesis pipeline itself): accepts any free-form user inputs, bootstraps its workspace from scratch, discovers connected models in PenguinHarness, orchestrates **Docker & Harbor container mount isolation**, manages atomic spec snapshots + post-round SHA-256 integrity checks, delivers **full Judge results & full Judge traces** into Meta's workspace, dispatches a brand-new Judge each round, and tracks the continuous `V0 → Vt` curve. |
| **Meta Agent** | `autobench-meta`<br>*(architects `autobench-pipeline`)* | Persistent across `V0 → Vt` | `.autobench/workspaces/meta/v<t>/`<br>`.autobench/workspaces/pipeline/v<t>/` | Pure **Pipeline Architect & Evolution Engine**: in **`V0`**, combines core pipeline stages (`00..05*.md`), user seeds, AutoResearch KB, and web papers to design a **high-standard V0 pipeline** (`.autobench/spec/current/01..05*.md` + orchestration scripts), then **steps back** while clean Pipeline Workers run end-to-end (Meta never hand-edits tasks); in `V1+`, reads **full Judge results + full Judge traces** + KB/Web to upgrade the pipeline Spec and again steps back for clean worker execution. |
| **Fixed Judge** | `autobench-judge` | **Brand-new stateless instance per round** | `.autobench/workspaces/judge/v<t>_<uid>/` | Self-contained 3-ruler evaluation suite dispatched exclusively by Super Agent inside a fresh unique folder & isolated Docker/Harbor runtime every round (prior Judge folders stay on disk for human audit and are simply never mounted). Directly runs parallel Harbor Solver containers, Rubric Auditor, and self-contained RSI Transfer (supporting both Harbor and custom external evaluators like `Doc2Harness`), exporting `judge_report.yaml` + full synthesized-benchmark traces to `public_traces/` (keeping external `eval_dev/` & `eval_heldout/` strictly inside `judge_private/`). |

> **Workspace & Spec Hygiene**: At project startup (`workspace-lifecycle.mjs init-project`), bundled reference specs are copied into `.autobench/spec/current/` so installed plugin files are never mutated, and baseline SHA-256 hashes of `00-global-rules.md` and `skills/autobench-judge/` are recorded for non-intrusive post-round verification (`verify-integrity`).

---

## 2. Flexible, Parallel-Capable Harbor Synthesis (`autobench-pipeline`)

![Flexible Parallel Harbor Synthesis Pipeline](docs/assets/pipeline-loop.svg)

Rather than locking `V0` into one rigid single-threaded ordering, `autobench-pipeline` defines **5 modular building blocks** with open topology and parallel execution so both `V0` and `V1+` keep a rich search space:

1. **Free-Form User Inputs → Data Cleaning & Task Mining (`01-preprocess.md`)**:
   - Users freely supply any combination of execution traces, harness-development traces, Hugging Face Daily Papers / arXiv links, existing benchmarks, repositories, logs, or prompts — no fixed input enum or hand-written manifest required.
   - Clean/denoise raw inputs, prevent contamination, and optionally use an upstream **Miner Agent** to extract diverse candidate task blueprints into `workspace/clean_seeds.jsonl` (saving the heuristic plan in `workspace/preprocess_plan.md` / `v0_data_heuristics.md`).
2. **1-Task Canary Pilot → Parallel Worker Fan-Out (`02..05*.md`)**:
   - Verify end-to-end wiring on **1 quick pilot Harbor task first** (`check-sanity.mjs --docker`: two-stage container isolation verifying Oracle=1, No-op=0), then fan out **multiple parallel synthesis worker pipelines** concurrently across disjoint `task_id`s!
   - Each synthesis worker covers the core capabilities in whichever order fits the seed data best:
     - **Task Instruction Authoring (`03-write-instruction.md`)**: Realistic, leak-free `instruction.md` and `task.toml`.
     - **Rubric & Verifier Authoring (`04-rubric-verifier.md`)**: Working `solution/solve.sh` + `tests/test.sh` (`deterministic` or `calibrated_rubric`) writing numeric `[0, 1]` scores to `/logs/verifier/reward.txt` (or `reward.json`).
     - **Environment Synthesis (`02-design-env.md`)**: Reproducible `environment/{Dockerfile, fixtures}` (supports multi-stage Dockerfiles; build `.git`/`node_modules` inside `Dockerfile RUN` steps; zero leakage).
     - **Independent Review & Empirical Calibration (`05-review-calibrate.md`)**: Two-stage Docker sanity check (`scripts/check-sanity.mjs --docker`), **independent Reviewer sub-agents** (never author self-stamps), and **real empirical Docker/Harbor solver calibration rollouts** with strong/mid models (zero `estimated_band` stubs; overlap with Judge models allowed), plus pipeline-internal repair/hardening loops.
3. **Static Anti-Leakage + Calibration Gate & Publish (`scripts/validate-harbor.mjs --require-calibration --publish`)**:
   - Enforces canonical Harbor 1.0 structure, supports multi-stage `FROM <stage>` and delegated reward writes in `tests/` helpers, rejects symlinks, untagged base images, broad `COPY .` / `COPY ./` / `COPY tests/` leaks, **and rejects missing independent reviews or hand-written `estimated_band` stubs**, then emits a clean `published_benchmark/harbor_tasks/` bundle + SHA-256 `manifest.json`.

---

## 3. Self-Contained Fixed Judge, Full Trace Handoff & Docker/Harbor Isolation

![Self-Contained 3-Ruler Fixed Judge and Docker/Harbor Container Isolation](docs/assets/judge-and-isolation.svg)

### Model Discovery Before Launch
Before running `V0`, `Super Agent` creates its own project workspace from scratch and probes which models are actually connected in the current PenguinHarness runtime (never echoing raw API secrets). **Any `>= 3` usable models with a clear capability gradient** are sufficient to run Ruler 1; if fewer than 3 usable models are available or no clear gradient exists, the system pauses cleanly (`status: "needs_models"`, preserving `message` and `discovered_models`) and asks the user before burning compute.

### Three Fixed Rulers (`autobench-judge`) & Full Trace Visibility for Meta

| Ruler | Execution Order | What It Measures | Key Controls & Traces Exported to Meta |
| :--- | :---: | :--- | :--- |
| **1. Partial Order & Difficulty Band** | 1st *(Always ON)* | Strong-vs.-weak model partial-order concordance (**Somers' $D$ / Kendall's $\tau$**, natively supporting peer frontier ties), tier spread, and per-item inversion rate. | Runs **parallel Harbor Docker Solver containers** (zero `solution/` or `tests/` inside container; Verifier injected post-solve); enforces strong-model **`[10%, 70%]` healthy band**; exports `per_task_scores.json` & **full `ruler1_solver_traces/`** to Meta. |
| **3. Strong-Model Rubric Audit** | 2nd *(Always ON)* | Isolated frontier model audits every task on a fixed 6-axis Rubric using **both static task files and Ruler 1 solver trajectories**. | **Anti-Leakage (Axis 3)** & **Verifier Soundness (Axis 4)** are hard veto gates; `mode: user` keeps human sampling OFF by default; exports **full `ruler3_rubric_traces/`** (reasoning, 6-axis scores, critiques) to Meta. |
| **2. Self-Contained RSI Transfer** | 3rd *(Auto)* | Runs a bounded self-contained prompt/skill optimization loop on synthesized tasks (`V<t>`), then evaluates the frozen evolved agent on an independent frozen `Dev` benchmark (`dev_delta`). | Supports BOTH Harbor `dev_benchmark_dir` AND custom external evaluators (`dev_benchmark_format: custom` + `dev_eval_cmd`, e.g., `Doc2Harness`), plus `V0` `dev_baseline` caching; exports **full `ruler2_rsi_traces/` on synthesized tasks** + aggregate `dev_delta` to Meta (keeping raw `eval_dev/` strictly inside `judge_private/`). |

### Real OS-Level Docker & Harbor Container Isolation (Zero Hardcoded Hooks)
Instead of brittle regex `pre_tool_use` hooks that break `pytest tests/`, `cp`, `cd ..`, and parallel workers:
- **Bind-Mount Boundary (`recommended_docker_mounts`)**: Meta/Pipeline containers mount ONLY user seeds (`:ro`), prior rounds/traces (`:ro`), and current round outputs (`:rw`) — `eval_dev/`, `eval_heldout/`, `skills/autobench-judge/`, and `workspaces/judge/` are never mounted.
- **Harbor Task Sandboxes**: Every Solver runs inside its own container built strictly from `environment/Dockerfile`, completely free to run tests, git, and build tools in parallel; `/tests` is injected ONLY after the Solver exits.
- **Fresh Judge Container per Round**: Prior Judge directories stay on disk for offline audit and are never mounted into new Judge runs.
- **Post-Round SHA-256 Verification**: `workspace-lifecycle.mjs verify-integrity` verifies after every round that `00-global-rules.md` and `skills/autobench-judge/**` were never modified, without ever interrupting agents mid-turn.

---

## 4. Continuous `V0 → Vt` Evolution Policy

- **Full Judge Traces + External Knowledge (`V1+`)**: `Meta Agent` inspects **both** full Judge results (`judge_report.yaml`, `per_task_scores.json`) **AND** full synthesized-benchmark Judge traces (`workspaces/meta/v<t-1>/traces/judge_traces/`) alongside pipeline logs, queries `AutoBench-Knowledge-Base` + targeted Web Search, revises `.autobench/spec/current/01..05*.md` (supporting `methodology_upgrade`, `architecture_upgrade`, or `engineering_fix`), logs `evolution_diff.yaml`, and spawns clean parallel pipeline workers. Set `enable_external_kb: false` for controlled no-KB ablation forks.
- **No Rigid Threshold Rollback (Plan A)**: Real benchmark evolution is non-monotonic; Super Agent records every round's full curve in `autobench_scoreboard.yaml`. Meta may optionally declare `base_version: v<k>` (restored cleanly via `workspace-lifecycle.mjs restore-spec`), while Super restores the last runnable snapshot **only on hard crashes** (`status: "benchmark_invalid"`, `task_count == 0`, or an integrity violation).

---

## 5. Repository Structure & Contracts

```text
penguin-harness-autobench/
├── package.json & tsconfig.json             # @penguinharness/autobench v0.3.0
├── src/index.ts & ifaces.json               # 1 card, 4 Skills (zero hardcoded hooks!)
├── icon.svg & LICENSE & README.md
├── docs/assets/                             # Architecture, Pipeline & Judge/Docker Isolation SVGs
├── skills/
│   ├── autobench-super/                     # Super Agent orchestrator + contracts + Docker/Harbor state machine
│   │   ├── SKILL.md
│   │   ├── references/{contracts.md, state-machine.md}
│   │   └── scripts/workspace-lifecycle.mjs  # Versioned dirs, Docker mount blueprints, snapshots & SHA-256 check
│   ├── autobench-pipeline/                  # Flexible, parallel-capable Harbor synthesis building blocks
│   │   ├── SKILL.md
│   │   ├── references/{00-global-rules, 01-preprocess, 02-design-env,
│   │   │               03-write-instruction, 04-rubric-verifier, 05-review-calibrate}.md
│   │   └── scripts/{validate-harbor.mjs, check-sanity.mjs}
│   ├── autobench-judge/                     # Self-contained fixed 3-ruler Judge + scorer
│   │   ├── SKILL.md
│   │   ├── references/{partial-order, rsi-transfer, rubric-audit}.md
│   │   └── scripts/score-report.mjs
│   └── autobench-meta/                      # Meta Agent + KB query protocol + evolution policy
│       ├── SKILL.md
│       └── references/{kb-query-protocol.md, evolution-policy.md}
└── test/
    └── plugin.test.mjs                      # 9 end-to-end automated unit & integrity tests
```

Three explicit subsystem contracts are documented in [`skills/autobench-super/references/contracts.md`](skills/autobench-super/references/contracts.md):
- **Contract A**: Free-form user inputs → auto-generated `.autobench/workspaces/super/run_config.yaml` (Docker/Harbor isolation config, connected model discovery, Harbor + custom `dev_eval_cmd` RSI switches).
- **Contract B**: `AutoBench-Knowledge-Base` structured query & index-grep fallback protocol.
- **Contract C**: Canonical Harbor 1.0 task layout, `published_benchmark/` bundle, full synthesized-benchmark `public_traces/` export to Meta, `judge_raw_inputs.json`, and deterministic `judge_report.yaml`.

---

## 6. Quick Start & Local Verification

### Start in PenguinHarness
Enable `@penguinharness/autobench` and freely give Super Agent whatever inputs you have (local trace archives, Hugging Face Daily Papers / URLs, existing benchmarks, code repos, or prompts):

```text
Use the `autobench-super` Skill. Inspect the free-form inputs I provide and check which models are actually connected in PenguinHarness (pausing to ask me only if fewer than 3 graded models are available), propose a flexible, parallel-capable V0 Harbor benchmark synthesis & Docker/Harbor-isolated Judge evaluation plan, and wait for my go-ahead before launching.
```

### Run Local Unit & Integrity Tests (Zero External Dependencies)

```bash
node --test test/plugin.test.mjs
```

Expected output (**9/9 passing**):

```text
✔ 1. Plugin manifest (v0.3.0, zero hooks), ifaces.json SHA-256, and all 4 SKILL.md frontmatters are valid
✔ 2. Workspace lifecycle separates Meta Design (:rw spec) from Clean Pipeline Execution (:ro spec) across V0 and V1+
✔ 3. Post-round SHA-256 verify-integrity allows 01..05 edits and catches 00-global-rules or judge tampering
✔ 4. Harbor validator supports multi-stage Dockerfiles & delegated rewards, warns on .git, and rejects leaks
✔ 5. Sanity check verifies canonical /logs/verifier/reward.{txt,json}, --continuous, --timeout, and rejects false passes
✔ 6. Judge score-report handles tied ladder, [10%, 70%] band, needs_models metadata, and rejects NaN inputs
✔ 7. Skills and references contain zero stale hardcoded guard-hook references
✔ 8. Natural numeric round sorting orders v2 before v10
✔ 9. Harbor validator enforces real independent_review and empirical_calibration under --require-calibration (rejecting estimated_band stubs)
ℹ tests 9 · pass 9 · fail 0
```
