# `@penguinharness/autobench`

**AutoBench** is a native **PenguinHarness** Skill plugin for **automated Harbor 1.0 benchmark synthesis, self-contained multi-ruler evaluation, and external-knowledge-driven pipeline evolution**.

Instead of hardcoding rigid domain recipes, fixed input types, or lockstep sequential steps into a static generator, AutoBench keeps `V0` **lightweight, flexible, and parallel-capable**: users freely provide whatever inputs they want (agent/harness traces, Hugging Face Daily Papers, existing benchmarks, code repositories, docs, or mixed sources), `Meta Agent` builds a parallel-capable heuristic pipeline covering the essential synthesis building blocks, and in `V1 → Vt` `Meta Agent` reads **Judge's full results AND full synthesized-benchmark Judge traces** plus [`AutoBench-Knowledge-Base`](https://github.com/Prism-Shadow/AutoBench-Knowledge-Base) and live Web Search to evolve both pipeline topology and domain methodology.

---

## 1. System Architecture & Evolution Loop

![AutoBench System Architecture Overview](docs/assets/architecture.svg)

AutoBench converges cleanly onto **3 Agent roles** with strict authority and workspace separation (zero coupling to external evaluation or RSI plugins):

| Agent Role | Skill | Lifecycle | Dedicated Workspace | Core Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **Super Agent** | `autobench-super` | Persistent across `V0 → Vt` | `.autobench/workspaces/super/`<br>`.autobench/archive/` | Pure top-level orchestrator (never builds the synthesis pipeline itself): accepts any free-form user inputs, creates its own workspace from scratch, discovers models connected in PenguinHarness, initializes `.autobench/spec/current/`, manages pre-edit snapshots, delivers **full Judge results & full Judge traces** into Meta's workspace, dispatches a brand-new Judge each round, and tracks the continuous `V0 → Vt` curve. |
| **Meta Agent** | `autobench-meta`<br>*(drives `autobench-pipeline`)* | Persistent across `V0 → Vt` | `.autobench/workspaces/meta/v<t>/`<br>`.autobench/workspaces/pipeline/v<t>/` | End-to-end owner of **building and evolving** the synthesis pipeline: in `V0`, builds and runs a flexible, parallel-capable base pipeline adapted to whatever inputs the user supplied; in `V1+`, reads **full Judge results + full Judge traces** (Ruler 1 solver trajectories, Ruler 3 rubric auditor critiques/reasoning, Ruler 2 RSI traces on synthesized tasks, Judge logs), queries AutoResearch KB + Web Search, revises `.autobench/spec/current/01..05*.md`, and rebuilds/runs `v<t>`. |
| **Fixed Judge** | `autobench-judge` | **Brand-new stateless Agent per round** | `.autobench/workspaces/judge/v<t>_<uid>/` | Self-contained 3-ruler evaluation suite dispatched exclusively by Super Agent inside a fresh unique folder + fresh `env/` every round (prior folders remain on disk for human audit, blocked from cross-run reads). Directly spawns isolated Solver / Auditor / Optimizer sub-agents on native Harbor 1.0 benchmarks and exports `judge_report.yaml` + full synthesized-benchmark traces to `public_traces/` (isolating ONLY external `eval_dev/` & `eval_heldout/` contents inside `judge_private/`). |

> **Workspace & Spec Hygiene**: At project startup (`workspace-lifecycle.mjs init-project`), bundled reference specs are copied into `.autobench/spec/current/` so installed plugin files are never mutated. Prior version directories (`v0..v<t-1>/`) remain read-only for cross-round traceability.

---

## 2. Flexible, Parallel-Capable Harbor Synthesis (`autobench-pipeline`)

![Flexible Parallel Harbor Synthesis Pipeline](docs/assets/pipeline-loop.svg)

Rather than locking `V0` into one rigid single-threaded ordering, `autobench-pipeline` defines **5 modular building blocks** with open topology and parallel execution so both `V0` and `V1+` keep a rich search space:

1. **Free-Form User Inputs → Data Cleaning & Task Mining (`01-preprocess.md`)**:
   - Users freely supply any combination of execution traces, harness-development traces, Hugging Face Daily Papers / arXiv links, existing benchmarks, repositories, logs, or prompts — no fixed `source_type` enum or hand-written manifest required.
   - Clean/denoise raw inputs, prevent contamination, and optionally use an upstream **Miner / Planner Agent** to extract diverse candidate task blueprints into `workspace/clean_seeds.jsonl` (saving the heuristic plan in `workspace/preprocess_plan.md` / `v0_data_heuristics.md`).
2. **1-Task Canary Pilot → Parallel Worker Fan-Out (`02..05*.md`)**:
   - Verify end-to-end wiring on **1 quick pilot Harbor task first** (`check-sanity.mjs`: Oracle=1, No-op=0), then fan out **multiple parallel synthesis worker pipelines** concurrently across the remaining candidate task specs!
   - Each synthesis worker covers the core capabilities in whichever order fits the seed data best:
     - **Task Instruction Authoring (`03-write-instruction.md`)**: Realistic, leak-free `instruction.md` and `task.toml`.
     - **Rubric & Verifier Authoring (`04-rubric-verifier.md`)**: Working `solution/solve.sh` + `tests/test.sh` (`deterministic` or `calibrated_rubric`) writing numeric `[0, 1]` scores to `/logs/verifier/reward.txt` (or `reward.json`).
     - **Environment Synthesis (`02-design-env.md`)**: Reproducible `environment/{Dockerfile, fixtures}` with zero leakage.
     - **Calibration & Self-Review (`05-review-calibrate.md`)**: Cross-artifact consistency audit, executable sanity verification (`scripts/check-sanity.mjs` `--docker` or `--local`), and lightweight pre-calibration with `calibration_model`.
   - Defects route directly to whichever stage needs repair; unusable seeds are dropped and replaced cleanly without blocking sibling parallel workers.
3. **Static Anti-Leakage Gate & Publish (`scripts/validate-harbor.mjs --publish`)**:
   - Enforces canonical Harbor 1.0 structure, rejects symlinks, unpinned base images (`FROM python` / `:latest`), and `COPY tests/` or `COPY .` leaks, then emits a clean `published_benchmark/harbor_tasks/` bundle + SHA-256 `manifest.json` (plus PenguinHarness `benchmark_config.toml` & `CASE-*` wrappers).

---

## 3. Self-Contained Fixed Judge, Full Trace Handoff & Anti-Cheating Guard

![Self-Contained 3-Ruler Fixed Judge and Fail-Closed Guard Hook](docs/assets/judge-and-guard.svg)

### Model Discovery Before Launch
Before running `V0`, `Super Agent` creates its own project workspace from scratch and probes which models are actually connected in the current PenguinHarness runtime (never echoing raw API secrets). **Any `>= 3` usable models with a clear capability gradient** (same-family or cross-model — e.g., Gemini tiers, or GPT / Claude / DeepSeek / Qwen & small models) are sufficient to run Ruler 1; if fewer than 3 usable models are available or no clear gradient exists, the system pauses cleanly (`status: "needs_models"`) and asks the user before burning compute.

### Three Fixed Rulers (`autobench-judge`) & Full Trace Visibility for Meta

| Ruler | Execution Order | What It Measures | Key Controls & Traces Exported to Meta |
| :--- | :---: | :--- | :--- |
| **1. Partial Order & Difficulty Band** | 1st *(Always ON)* | Strong-vs.-weak model partial-order concordance (**Somers' $D$ / Kendall's $\tau$**, natively supporting peer frontier ties), tier spread, and per-item inversion rate. | Enforces strong-model **`[10%, 70%]` healthy band** (`>= 10%` anti-collapse floor + `<= 70%` anti-saturation cap); exports `per_task_scores.json` & **full `ruler1_solver_traces/`** to Meta. |
| **3. Strong-Model Rubric Audit** | 2nd *(Always ON)* | Isolated frontier model audits every task on a fixed 6-axis Rubric using **both static task files and Ruler 1 solver trajectories**. | **Anti-Leakage (Axis 3)** & **Verifier Soundness (Axis 4)** are hard veto gates; `mode: user` keeps human sampling OFF by default; exports **full `ruler3_rubric_traces/`** (reasoning, 6-axis scores, critiques) to Meta. |
| **2. Self-Contained RSI Transfer** | 3rd *(Auto)* | Runs a bounded self-contained prompt/skill optimization loop on synthesized tasks (`V<t>`), then evaluates the frozen evolved agent on an independent frozen `Dev` benchmark (`dev_delta`). | `enable_rsi_transfer: auto` skips gracefully if no frozen `Dev` benchmark is configured; exports **full `ruler2_rsi_traces/` on our synthesized benchmark** + aggregate `dev_delta` to Meta (keeping raw `eval_dev/` contents strictly inside `judge_private/`). |

### Fail-Closed Guard Interceptor (`hooks/guard-isolation.mjs`)
Executed automatically on every `pre_tool_use` call (inert outside active AutoBench workspaces, **fail-closed** if `.autobench/guard_state.json` is malformed):
- **`GUARD_SELF_PROTECTED`**: Blocks non-Super modification of `guard-isolation.mjs`, `guard_state.json`, and `00-global-rules.md`.
- **`FIXED_JUDGE_PROTECTED`**: Protects `skills/autobench-judge/` from edits while permitting read/execution (e.g., `score-report.mjs`).
- **`HELDOUT_CONTAMINATION_BLOCKED` & `SOLVER_CHEATING_BLOCKED`**: Isolates external `eval_heldout/`, `eval_dev/`, and `<judge_ws>/judge_private/` (while allowing Super to copy full `<judge_ws>/public_traces/` into Meta's workspace without mutating Judge); blocks `solver` and `optimizer` sub-roles from reading `solution/` or `tests/`.
- **`JUDGE_CROSS_RUN_ISOLATION`**: Blocks a newly spawned Judge (and its child Solvers/Optimizers) from reading prior Judge folders via direct paths, symlinks, `..` traversal, or shell commands.
- **`SNAPSHOT_REQUIRED_BEFORE_EDIT` & `WORKSPACE_BOUNDARY_VIOLATION`**: Requires `snapshot_ready: true` before Meta edits `.autobench/spec/current/01..05*.md` and enforces per-round write jails across both file tools and shell redirections.

---

## 4. Continuous `V0 → Vt` Evolution Policy

- **Full Judge Traces + External Knowledge (`V1+`)**: `Meta Agent` inspects **both** full Judge results (`judge_report.yaml`, `per_task_scores.json`) **AND** full synthesized-benchmark Judge traces (`workspaces/meta/v<t-1>/traces/judge_traces/`) alongside pipeline logs, queries `AutoBench-Knowledge-Base` + targeted Web Search, revises `.autobench/spec/current/01..05*.md` (supporting `methodology_upgrade`, `architecture_upgrade`, or `engineering_fix`), logs `evolution_diff.yaml`, and spawns clean parallel pipeline workers. Set `enable_external_kb: false` for controlled no-KB ablation forks.
- **No Rigid Threshold Rollback (Plan A)**: Real benchmark evolution is non-monotonic; Super Agent records every round's full curve in `autobench_scoreboard.yaml`. Meta may optionally declare `base_version: v<k>` to branch from an earlier clean snapshot, while Super triggers automatic snapshot restoration **only on hard crashes** (`status: "benchmark_invalid"`, `task_count == 0`, or contamination).

---

## 5. Repository Structure & Contracts

```text
penguin-harness-autobench/
├── package.json & tsconfig.json             # @penguinharness/autobench v0.1.1
├── src/index.ts & ifaces.json               # 1 card, 4 Skills, 1 pre_tool_use hook
├── icon.svg & LICENSE & README.md
├── docs/assets/                             # Architecture, Pipeline & Judge SVG diagrams
├── hooks/
│   └── guard-isolation.mjs                  # Fail-closed workspace & anti-cheating interceptor
├── skills/
│   ├── autobench-super/                     # Super Agent orchestrator + contracts + state machine
│   │   ├── SKILL.md
│   │   ├── references/{contracts.md, state-machine.md}
│   │   └── scripts/workspace-lifecycle.mjs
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
    └── plugin.test.mjs                      # 8 end-to-end automated unit & security tests
```

Three explicit subsystem contracts are documented in [`skills/autobench-super/references/contracts.md`](skills/autobench-super/references/contracts.md):
- **Contract A**: Free-form user inputs → auto-generated `.autobench/workspaces/super/run_config.yaml` (no rigid input enums; connected model discovery & `enable_rsi_transfer` / `enable_external_kb` switches).
- **Contract B**: `AutoBench-Knowledge-Base` structured query & index-grep fallback protocol.
- **Contract C**: Canonical Harbor 1.0 task layout, `published_benchmark/` bundle, full synthesized-benchmark `public_traces/` export to Meta, `judge_raw_inputs.json`, and deterministic `judge_report.yaml`.

---

## 6. Quick Start & Local Verification

### Start in PenguinHarness
Enable `@penguinharness/autobench` and freely give Super Agent whatever inputs you have (local trace archives, Hugging Face Daily Papers / URLs, existing benchmarks, code repos, or prompts):

```text
Use the `autobench-super` Skill. Inspect the free-form inputs I provide and check which models are actually connected in PenguinHarness (pausing to ask me only if fewer than 3 graded models are available), propose a flexible, parallel-capable V0 Harbor benchmark synthesis & fixed Judge evaluation plan, and wait for my go-ahead before launching.
```

### Run Local Unit & Security Tests (Zero External Dependencies)

```bash
node --test test/plugin.test.mjs
```

Expected output (**8/8 passing**):

```text
✔ 1. Plugin manifest, ifaces.json, and all 4 SKILL.md frontmatters are valid
✔ 2. Guard hook enforces fail-closed security, self-protection, held-out & solver isolation, and snapshot discipline
✔ 3. Harbor validator publishes clean harbor_tasks/, rejects leaks/symlinks/untagged images, and escapes TOML
✔ 4. Sanity check verifies canonical /logs/verifier/reward.txt, reward.json, and rejects false passes
✔ 5. Judge score-report handles tied cross-model ladder, [10%, 70%] band, inversion rate, and RSI skip
✔ 6. End-to-end Super -> Meta -> Judge -> Super lifecycle works without deadlock
✔ 7. Judge cross-run isolation blocks sibling folders via path, relative traversal, symlinks, and shell
✔ 8. Natural numeric round sorting orders v2 before v10
ℹ tests 8 · pass 8 · fail 0
```
