# `@penguinharness/autobench`

**AutoBench** is a native **PenguinHarness** Skill plugin for **automated Harbor 1.0 benchmark synthesis, self-contained multi-ruler evaluation, and external-knowledge-driven pipeline evolution**.

Instead of hardcoding heavy, brittle domain-specific scripts into a static benchmark generator, AutoBench keeps the base `V0` synthesis skeleton minimal, transparent, and guidance-driven — allowing the executing Agent to adapt heuristically to the input data format in `V0`, and then letting **`Meta Agent`** systematically evolve the Textual Framework Spec across `V1 → Vt` using real round Traces, the external [`AutoBench-Knowledge-Base`](https://github.com/Prism-Shadow/AutoBench-Knowledge-Base) (AutoResearch KB), and live Web Search.

---

## 1. System Architecture & Evolution Loop

![AutoBench System Architecture Overview](docs/assets/architecture.svg)

AutoBench converges cleanly onto **3 Agent roles** with strict authority and workspace separation (zero coupling to external evaluation or RSI plugins):

| Agent Role | Skill | Lifecycle | Dedicated Workspace | Core Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **Super Agent** | `autobench-super` | Persistent across `V0 → Vt` | `.autobench/workspaces/super/`<br>`.autobench/archive/` | Pure top-level orchestrator (never builds the synthesis pipeline itself): inspects any free-form Seed input, explores models connected in PenguinHarness, initializes `.autobench/spec/current/`, manages pre-edit snapshots, organizes full Traces into Meta's workspace, dispatches a brand-new Judge each round, and tracks the continuous `V0 → Vt` curve. |
| **Meta Agent** | `autobench-meta`<br>*(drives `autobench-pipeline`)* | Persistent across `V0 → Vt` | `.autobench/workspaces/meta/v<t>/`<br>`.autobench/workspaces/pipeline/v<t>/` | End-to-end owner of **building and evolving** the synthesis pipeline: in `V0`, builds and runs directly from the minimal base Spec (optionally adding lightweight data-adaptive heuristics for the input format); in `V1+`, diagnoses workspace Traces, queries AutoResearch KB + Web Search, revises `.autobench/spec/current/01..05*.md`, and rebuilds/runs `v<t>`. |
| **Fixed Judge** | `autobench-judge` | **Brand-new stateless Agent per round** | `.autobench/workspaces/judge/v<t>_<uid>/` | Self-contained 4-ruler evaluation suite dispatched exclusively by Super Agent inside a fresh unique folder + fresh `env/` every round (prior folders remain on disk for human audit, blocked from cross-run reads). Directly spawns isolated Solver / Auditor / Optimizer sub-agents on native Harbor 1.0 benchmarks and returns plain protocol YAML (`judge_report.yaml`). |

> **Workspace & Spec Hygiene**: At project startup (`workspace-lifecycle.mjs init-project`), bundled reference specs are copied into `.autobench/spec/current/` so installed plugin files are never mutated. Prior version directories (`v0..v<t-1>/`) remain read-only for cross-round traceability.

---

## 2. Harbor 1.0 Synthesis Pipeline (`autobench-pipeline`)

![Harbor Synthesis Pipeline: Heuristic Step 0 and 4-Step Single-Feedback Loop](docs/assets/pipeline-loop.svg)

The synthesis workflow follows a **"heuristic upfront, stable in the loop"** rhythm:

1. **Step 0 — Heuristic Global Data Preprocess (`01-preprocess.md`, runs once globally)**:
   - Accepts **any** free-form seed input (execution traces, code repositories, spreadsheets, documents, prompts, papers, or existing benchmarks) without requiring users to hand-write a YAML manifest.
   - The Agent inspects the real input modality on the spot and designs `workspace/preprocess_plan.md` (what to keep vs. denoise, how to slice & group, per-group task quotas, how to pair each slice with an environment via `env_hint`, and entity-level split isolation), exporting `workspace/clean_seeds.jsonl`.
   - In Round `V0`, the Agent may also record lightweight, data-format-adaptive rules in `workspace/v0_data_heuristics.md` (archived into `V0` Traces so `V1+` can inspect what worked vs. what broke).
2. **Core 4-Step Harbor Synthesis Loop (`02..05*.md`, Single Feedback Arrow)**:
   - **Step 1 · Design Environment (`02-design-env.md`)**: Environment-first — construct concrete runnable `environment/{Dockerfile, fixtures}` before writing prompts or graders.
   - **Step 2 · Write Instruction (`03-write-instruction.md`)**: Ground `instruction.md` and `task.toml` strictly in Step 1's environment with zero answer leakage.
   - **Step 3 · Write Rubric & Verifier (`04-rubric-verifier.md`)**: Author working `solution/solve.sh` and `tests/test.sh` (supporting `verifier_type: deterministic` by default and `calibrated_rubric` for open-ended domains) writing numeric `[0, 1]` scores to `/logs/verifier/reward.txt` (or `reward.json`).
   - **Step 4 · Self-Review & Pre-Calibration (`05-review-calibrate.md`)**: Cross-artifact audit, executable sanity verification via `scripts/check-sanity.mjs` (`--docker` isolated network-none container or `--local` fixture mode checking `Oracle = 1`, `No-op = 0`), and lightweight pre-calibration using a separate `calibration_model`.
   - **Single Feedback Route**: Defects or difficulty mismatches loop back **only to Step 1 (`Design Environment`)** (capped at 2 loops; Step 1 passes straight through if `environment/` needs no change). Unusable individual seeds are dropped and replaced from `clean_seeds.jsonl` without re-running Step 0.
3. **Static Anti-Leakage Gate & Publish (`scripts/validate-harbor.mjs --publish`)**:
   - Enforces canonical Harbor 1.0 structure (`task.toml`, `instruction.md`, `environment/Dockerfile`, `solution/solve.sh`, `tests/test.sh`), rejects symlinks, unpinned base images (`FROM python` / `:latest`), and `COPY tests/` or `COPY .` leaks, then emits a clean `published_benchmark/harbor_tasks/` bundle + SHA-256 `manifest.json` (plus PenguinHarness `benchmark_config.toml` & `CASE-*` wrappers).

---

## 3. Self-Contained Fixed Judge & Anti-Cheating Guard

![Self-Contained 4-Ruler Fixed Judge and Fail-Closed Guard Hook](docs/assets/judge-and-guard.svg)

### Model Discovery Before Launch
Before running `V0`, `Super Agent` probes which models are actually connected in the current PenguinHarness runtime (never echoing raw API secrets). **Any `>= 3` usable models with a clear capability gradient** (same-family or cross-model — e.g., Gemini tiers, or GPT / Claude / DeepSeek / Qwen & small models) are sufficient to run Ruler 1; if fewer than 3 usable models are available or no clear gradient exists, the system pauses cleanly (`status: "needs_models"`) and asks the user before burning compute.

### Four Fixed Rulers (`autobench-judge`)

| Ruler | Execution Order | What It Measures | Key Anti-Gaming / Calibration Controls |
| :--- | :---: | :--- | :--- |
| **1. Partial Order & Difficulty Band** | 1st *(Always ON)* | Strong-vs.-weak model partial-order concordance (**Somers' $D$ / Kendall's $\tau$**, natively supporting peer frontier ties), tier spread, and per-item inversion rate. | Enforces strong-model **`[10%, 70%]` healthy band** (`>= 10%` anti-collapse floor + `<= 70%` anti-saturation cap); inverted tasks never count as healthy; Judge may consult papers/leaderboards to verify expected ranks. |
| **3. Strong-Model Rubric Audit** | 2nd *(Always ON)* | Isolated frontier model audits every task on a fixed 6-axis Rubric using **both static task files and sanitized Ruler 1 failure/surprise trajectories**. | **Anti-Leakage (Axis 3)** & **Verifier Soundness (Axis 4)** are hard veto gates; `no_score_inversion` reports exact defect tag counts; `mode: user` keeps human sampling OFF while `mode: dev_exp` exports stratified human-agreement packs into `judge_private/`. |
| **2. Self-Contained RSI Transfer** | 3rd *(Auto)* | Runs a bounded self-contained prompt/skill optimization loop on synthesized tasks (`V<t>`), then evaluates the frozen evolved agent on an independent frozen `Dev` benchmark (`dev_delta`). | `enable_rsi_transfer: auto` gracefully skips and renormalizes composite weights when a raw-seed user has no frozen `Dev` benchmark; emits `rsi_no_transfer` if train gains fail to transfer. |
| **4. Small-Model SFT/RL Transfer** | 4th *(Optional, default OFF)* | Tests whether verified synthesized trajectories improve a small model via SFT or RL on an independent held-out benchmark. | Preserves `{ enabled, method, base_score, trained_score, delta }`; omitted from composite score when disabled. |

### Fail-Closed Guard Interceptor (`hooks/guard-isolation.mjs`)
Executed automatically on every `pre_tool_use` call (inert outside active AutoBench workspaces, **fail-closed** if `.autobench/guard_state.json` is malformed):
- **`GUARD_SELF_PROTECTED`**: Blocks non-Super modification of `guard-isolation.mjs`, `guard_state.json`, and `00-global-rules.md`.
- **`FIXED_JUDGE_PROTECTED`**: Protects `skills/autobench-judge/` from edits while permitting read/execution (e.g., `score-report.mjs`).
- **`HELDOUT_CONTAMINATION_BLOCKED` & `SOLVER_CHEATING_BLOCKED`**: Blocks non-Judge access to `eval_heldout/`, `eval_dev/`, `judge_private/`, and `workspaces/judge/` (while letting Super read sanitized `public_traces/`); blocks `solver` and `optimizer` sub-roles from reading `solution/` or `tests/`.
- **`JUDGE_CROSS_RUN_ISOLATION`**: Blocks a newly spawned Judge (and its child Solvers/Optimizers) from reading prior Judge folders via direct paths, symlinks, `..` traversal, or shell commands.
- **`SNAPSHOT_REQUIRED_BEFORE_EDIT` & `WORKSPACE_BOUNDARY_VIOLATION`**: Requires `snapshot_ready: true` before Meta edits `.autobench/spec/current/01..05*.md` and enforces per-round write jails across both file tools and shell redirections.

---

## 4. Continuous `V0 → Vt` Evolution Policy

- **External Knowledge on Demand (`V1+`)**: `Meta Agent` diagnoses organized Traces in `workspaces/meta/v<t-1>/traces/`, filters `AutoBench-Knowledge-Base` (`builder-kb` & `judge-kb`) + targeted Web Search, edits at most 1–2 files in `.autobench/spec/current/01..05*.md` per round, logs `evolution_diff.yaml`, and spawns a clean pipeline execution worker so gains are strictly attributable to the revised Textual Spec. Set `enable_external_kb: false` to run controlled no-KB ablation forks from the same `V0` baseline.
- **No Rigid Threshold Rollback (Plan A)**: Real benchmark evolution is non-monotonic; Super Agent records every round's full curve in `autobench_scoreboard.yaml` without prematurely killing exploratory rounds. Meta may optionally declare `base_version: v<k>` to branch from an earlier clean snapshot, while Super triggers automatic snapshot restoration **only on hard crashes** (`status: "benchmark_invalid"`, `task_count == 0`, or contamination).

---

## 5. Repository Structure & Contracts

```text
penguin-harness-autobench/
├── package.json & tsconfig.json             # @penguinharness/autobench v0.1.0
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
│   ├── autobench-pipeline/                  # Heuristic Step 0 + 4-step Harbor synthesis spec
│   │   ├── SKILL.md
│   │   ├── references/{00-global-rules, 01-preprocess, 02-design-env,
│   │   │               03-write-instruction, 04-rubric-verifier, 05-review-calibrate}.md
│   │   └── scripts/{validate-harbor.mjs, check-sanity.mjs}
│   ├── autobench-judge/                     # Self-contained fixed 4-ruler Judge + scorer
│   │   ├── SKILL.md
│   │   ├── references/{partial-order, rsi-transfer, rubric-audit, small-model-opt}.md
│   │   └── scripts/score-report.mjs
│   └── autobench-meta/                      # Meta Agent + KB query protocol + evolution policy
│       ├── SKILL.md
│       └── references/{kb-query-protocol.md, evolution-policy.md}
└── test/
    └── plugin.test.mjs                      # 8 end-to-end automated unit & security tests
```

Three explicit subsystem contracts are documented in [`skills/autobench-super/references/contracts.md`](skills/autobench-super/references/contracts.md):
- **Contract A**: Open Seed intake → auto-generated `.autobench/workspaces/super/run_config.yaml` (with connected model discovery & `enable_rsi_transfer` / `enable_external_kb` switches).
- **Contract B**: `AutoBench-Knowledge-Base` structured query & index-grep fallback protocol.
- **Contract C**: Canonical Harbor 1.0 task layout, `published_benchmark/` bundle, `judge_raw_inputs.json`, and deterministic `judge_report.yaml`.

---

## 6. Quick Start & Local Verification

### Start in PenguinHarness
Place any seed material (execution traces, repos, tables, prompts, papers, or existing benchmarks) in your PenguinHarness workspace, enable `@penguinharness/autobench`, and prompt:

```text
Use the `autobench-super` Skill. Inspect the seed data in the current Workspace and check which models are actually connected in PenguinHarness (pausing to ask me if key strong/weak evaluation tiers are missing), propose a V0 Harbor benchmark synthesis & fixed Judge evaluation plan for this domain, and wait for my go-ahead before launching.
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
