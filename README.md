# `@penguinharness/autobench`

**AutoBench** is a native **PenguinHarness** Skill plugin built around two goals: letting AI synthesize reliable **Harbor 1.0 Benchmarks**, and making the **benchmark-building process itself evolvable**.

Instead of hardcoding brittle domain scripts, fixed input enums, or restrictive `pre_tool_use` tool-intercept hooks, AutoBench relies on pure-text Skills and OS-level **Docker & Harbor container isolation** orchestrated by `Super Agent`:

- Users freely provide whatever raw inputs they have (agent/harness traces, papers, existing benchmarks, repositories, docs, or mixed sources).
- Starting from **`V0`**, `Meta Agent` draws on [`AutoBench-Knowledge-Base`](https://github.com/Prism-Shadow/AutoBench-Knowledge-Base) and targeted literature search to design an **Evolvable Synthesis Spec** (`.autobench/spec/current/01..05*.md`) — including independent review and real empirical Docker/Harbor calibration — and then **steps back**.
- `Pipeline Agent` expands the read-only Spec and fans out parallel **Synthesis Sub-Agents** (`造题子 Agent`) to build, verify, and package Harbor 1.0 tasks end-to-end.
- A brand-new stateless **Independent Judge** (`autobench-judge`) evaluates each round's synthesized Benchmark against frozen domain rules, exports full results and synthesized-benchmark Judge traces back through `Super Agent`, and drives `Meta Agent` to evolve the pipeline across `V0 → Vt`.

For a standalone benchmark audit, give `autobench-judge` a task set and intended use. Request `adr_audit` for validity (A), or specify probes A/B/C for validity, frontier separation and headroom, and learning gain. [Three questions, three verdicts · 中文](docs/adr-audit.md)

---

## 1. System Architecture & Evolution Loop

![AutoBench System Architecture Overview](docs/assets/architecture.svg)

AutoBench separates orchestration, process evolution, parallel task synthesis, and independent evaluation across **4 Skills** with zero hardcoded tool-intercept hooks:

| Role | Skill | Lifecycle | Dedicated Workspace | Core Responsibility |
| :--- | :--- | :--- | :--- | :--- |
| **Super Agent** | `autobench-super` | Persistent across `V0 → Vt` | `.autobench/workspaces/super/`<br>`.autobench/archive/` | Pure top-level orchestrator (never builds the pipeline itself): accepts free-form inputs, discovers connected models in PenguinHarness, enforces **Docker & Harbor container mount isolation**, manages atomic Spec snapshots and post-round SHA-256 integrity checks, delivers full Judge diagnostics and traces to Meta, launches a fresh Judge every round, and archives every round's Spec and Benchmark. |
| **Meta Agent** | `autobench-meta` | Persistent across `V0 → Vt` | `.autobench/workspaces/meta/v<t>/` | **Process Evolution Engine**: queries [`AutoBench-Knowledge-Base`](https://github.com/Prism-Shadow/AutoBench-Knowledge-Base) and live literature to author the **Evolvable Synthesis Spec** (`.autobench/spec/current/01..05*.md` + orchestration scripts) in `V0` and upgrade it in `V1+` using full Judge results and traces, then steps back cleanly without hand-editing individual tasks. |
| **Pipeline Agent & Sub-Agents** | `autobench-pipeline` | Clean isolated run per round (`:ro` Spec) | `.autobench/workspaces/pipeline/v<t>/` | **Parallel Synthesis Execution**: `Pipeline Agent` reads the frozen round Spec (`:ro`), validates end-to-end wiring on a 1-task canary pilot, fans out parallel **Synthesis Sub-Agents** (`×N`) across disjoint task sandboxes, runs independent self-review and empirical calibration, and packages runnable Harbor 1.0 tasks. |
| **Independent Judge** | `autobench-judge` | **Brand-new stateless instance per round** | `.autobench/workspaces/judge/v<t>_<uid>/` | **Independent Evaluation**: pure text-rule suite governed by the immutable **Judging Charter** (`50%` Empirical Execution + `50%` Multi-Agent Review, independent extensible slots with no cross-dimension veto) and a domain-tailored **Domain Protocol** (`.autobench/judge_protocol.md`, generated once before `V0` via Auto Research + Knowledge Base and frozen across `V0 → Vt`). Exports `judge_report.yaml` and synthesized-benchmark traces to `public_traces/` while isolating external evaluation sets in `judge_private/`. |

> **Workspace & Spec Hygiene**: At project startup (`workspace-lifecycle.mjs init-project`), bundled reference specs are copied into `.autobench/spec/current/` so installed plugin files are never mutated. Baseline SHA-256 hashes of `00-global-rules.md`, `skills/autobench-judge/`, and (after Phase A) `.autobench/judge_protocol.md` are recorded for non-intrusive post-round verification (`verify-integrity`).

---

## 2. Parallel, Evolvable Harbor Synthesis (`autobench-pipeline`)

![Parallel Evolvable Harbor Synthesis Pipeline](docs/assets/pipeline-loop.svg)

Different benchmark domains require fundamentally different synthesis workflows — coding benchmarks must strictly prevent environment and `.git` leakage, table QA benchmarks rely on multi-path answer verification during synthesis with single-path evaluation at test time, and scientific benchmarks often design high-level concepts before instantiating tasks. Rather than locking every domain into one rigid script, `autobench-pipeline` exposes **open-topology Markdown building blocks** (`01..05*.md`):

1. **Free-Form Inputs → Domain Blueprinting (`01-preprocess.md`)**:
   - Accepts any mix of execution traces, harness-development traces, papers, existing benchmarks, repositories, logs, or prompts with no fixed input schema.
   - `Pipeline Agent` follows the round's Spec to transform raw inputs into candidate task blueprints (`workspace/clean_seeds.jsonl`) using domain-appropriate preparation (e.g., trace cleaning and task mining, high-level concept design, or seed filtering).
2. **1-Task Canary Pilot → Parallel Synthesis Sub-Agents (`02..05*.md`)**:
   - The plugin ships **zero hardcoded pipeline gatekeeper scripts** inside `autobench-pipeline` (and **zero hardcoded scoring scripts** inside `autobench-judge`): `Meta Agent` designs whatever domain-tailored pipeline tooling fits best, judged by real Harbor execution and the Judge.
   - `Pipeline Agent` validates end-to-end wiring on **1 canary Harbor task first**, then fans out **×N parallel Synthesis Sub-Agents** across disjoint `task_id`s so a single bad seed never stalls sibling workers.
   - Each Synthesis Sub-Agent organizes 4 modular capabilities in whichever order suits the domain, with direct targeted self-repair loops:
     - **Task Instruction Authoring (`03-write-instruction.md`)**: Realistic, behavior-driven, leak-free `instruction.md` and `task.toml`.
     - **Verifier & Reference Solution (`04-rubric-verifier.md`)**: Working `solution/solve.sh` and `tests/test.sh` (`deterministic` or `calibrated_rubric`) emitting numeric `[0, 1]` rewards to `/logs/verifier/reward.txt` (or `reward.json`).
     - **Environment Packaging (`02-design-env.md`)**: Reproducible `environment/{Dockerfile, fixtures}` free of spoilers or leaked test suites.
     - **Independent Review & Empirical Calibration (`05-review-calibrate.md`)**: Container sanity checks (`Oracle=1, No-op=0`), independent Reviewer sub-agents (never author self-stamps), and real Docker/Harbor solver calibration rollouts with strong/mid models.
3. **Standard Harbor 1.0 Delivery (`published_benchmark/harbor_tasks/`)**:
   - Passing tasks are assembled into canonical Harbor 1.0 directories under `published_benchmark/harbor_tasks/<task_id>/` and handed off to a fresh, isolated Judge instance.

---

## 3. Independent Judge, Partial-Order Evolution & Docker/Harbor Isolation

![Independent Judge Evaluation Loop and Docker/Harbor Isolation](docs/assets/judge-and-isolation.svg)

### Model Discovery & Frozen Domain Protocol
Before launching `V0`, `Super Agent` initializes the project workspace, probes connected models in PenguinHarness (`>= 3` usable models spanning a clear capability gradient; pauses with `status: "needs_models"` otherwise), and runs `autobench-judge` (`action: instantiate_protocol`) once to combine the immutable **Judging Charter** with **Auto Research + [`AutoBench-Knowledge-Base`](https://github.com/Prism-Shadow/AutoBench-Knowledge-Base)** into a frozen `.autobench/judge_protocol.md`.

### Judging Charter (`autobench-judge`, Pure Text Rules — Zero Hardcoded Scoring Scripts)

| Block (Fixed 50 / 50) | Core Dimensions & Baseline Block Weights | Extensible Slots & Execution Discipline |
| :--- | :--- | :--- |
| **1. Empirical Execution (50%)** | `1.1 Partial Order` (**60%**): stronger models outperform weaker models without widespread inversions.<br>`1.2 Difficulty & Saturation` (**40%**): strongest model stays unsaturated on the **clean subset** after removing defective tasks. | Supports domain-specific slots (e.g., RSI transfer to frozen Dev). Runs parallel Harbor containers at highest thinking intensity (`@3` default) and exports `per_task_scores.json` + `empirical_solver_traces/`. |
| **2. Multi-Agent Review (50%)** | `2.1 Domain Authenticity` (**25%**) · `2.2 Anti-Leakage & Isolation` (**30%**) · `2.3 Verifier & Reference Solution Validity` (**45%** — blank=0, reference & equivalent variants=full, no FN & no FP). | **Multi-Agent parallel sharded Reviewers** score each dimension independently (`Pass=1 / Doubtful=0.5 / Reject=0`, pure weighted sum with **no cross-dimension veto**), aggregated via **simple mean** (**proportional random sampling** for large sets); supports domain slots (e.g., `hack agent`). |

- **Extensible Slot Weight Rules**: Top-level `50% / 50%` stays locked; every extensible slot is an **independent scored dimension (no veto slots)**, defaulting to `20%` (1 slot) or `30%` split evenly (`>=2` slots), capped at `30%` per block with original core weights scaled proportionally by `(1 - W_ext)`.

### Per-Domain Partial-Order Insertion & Closed-Loop Archiving *(Active Research Direction)*
Alongside absolute 50/50 Judging Charter scores, we are actively validating **per-domain good-to-bad Benchmark reference lists** so Judge reliability and round-over-round progress are anchored in partial order:
- Each domain maintains an ordered list spanning clean high-quality benchmarks and known defective benchmarks.
- Both during Judge validation and during live `V0 → Vt` synthesis, a candidate Benchmark (`V_t`) is anonymously inserted into its domain's ordered list to produce a relative position and diagnostic report.
- Each round's Spec and synthesized Benchmark are archived in the workspace and inserted into the sequence: if `V_t` ranks above `V_{t-1}`, the next iteration builds on the new Spec; if it regresses, `Meta Agent` is advised to revert to the stronger prior version.

### OS-Level Docker & Harbor Container Isolation (Zero Hardcoded Hooks)
Instead of brittle regex `pre_tool_use` hooks that break `pytest tests/`, `cp`, `cd ..`, and parallel workers:
- **Bind-Mount Boundary (`recommended_docker_mounts`)**: Meta/Pipeline containers mount only user inputs (`:ro`), prior rounds/traces (`:ro`), and current round outputs (`:rw`) — `eval_dev/`, `eval_heldout/`, `skills/autobench-judge/`, and `workspaces/judge/` are never mounted.
- **Harbor Task Sandboxes**: Every Solver runs inside its own container built strictly from `environment/Dockerfile`; `/tests` is injected only after the Solver exits.
- **Fresh Judge Container per Round**: Prior Judge directories remain on disk for offline audit and are never mounted into new Judge runs.
- **Post-Round SHA-256 Verification**: `workspace-lifecycle.mjs verify-integrity` verifies after every round that `00-global-rules.md`, `skills/autobench-judge/**`, and the frozen `.autobench/judge_protocol.md` were never modified, without interrupting agents mid-turn.

---

## 4. Continuous `V0 → Vt` Evolution Policy

- **Full Judge Results, Traces & External Knowledge (`V1+`)**: `Meta Agent` inspects full Judge outputs (`judge_report.yaml`, `per_task_scores.json`) and synthesized-benchmark Judge traces (`workspaces/meta/v<t-1>/traces/judge_traces/`) alongside pipeline logs, queries `AutoBench-Knowledge-Base` + targeted Web Search, revises `.autobench/spec/current/01..05*.md` (`methodology_upgrade`, `architecture_upgrade`, or `engineering_fix`), logs `evolution_diff.yaml`, and steps back for clean parallel execution. Set `enable_external_kb: false` for controlled no-KB ablation forks.
- **Versioned Archiving & Rollback**: `Super Agent` records every round's full curve in `autobench_scoreboard.yaml` and preserves per-round snapshots. `Meta Agent` may declare `base_version: v<k>` (restored cleanly via `workspace-lifecycle.mjs restore-spec`), while `Super Agent` automatically restores the last runnable snapshot on hard crashes (`status: "benchmark_invalid"`, `task_count == 0`, or an integrity violation).

---

## 5. Repository Structure & Contracts

```text
penguin-harness-autobench/
├── package.json & tsconfig.json             # @penguinharness/autobench v0.4.0
├── src/index.ts & ifaces.json               # 1 card, 4 Skills (zero hardcoded hooks or pipeline scripts)
├── icon.svg & LICENSE & README.md
├── docs/assets/                             # Architecture, Pipeline & Judge/Isolation SVGs
├── skills/
│   ├── autobench-super/                     # Super Agent orchestrator + contracts + Docker/Harbor state machine
│   │   ├── SKILL.md
│   │   ├── references/{contracts.md, state-machine.md}
│   │   └── scripts/workspace-lifecycle.mjs  # Versioned dirs, Docker mount blueprints, snapshots & SHA-256 check
│   ├── autobench-pipeline/                  # Pure Markdown Harbor synthesis building blocks (zero hardcoded scripts)
│   │   ├── SKILL.md
│   │   └── references/{00-global-rules, 01-preprocess, 02-design-env,
│   │                   03-write-instruction, 04-rubric-verifier, 05-review-calibrate}.md
│   ├── autobench-judge/                     # Pure text-rule Judge (Judging Charter + Auto Research Domain Protocol)
│   │   ├── SKILL.md
│   │   └── references/{judging-charter, domain-research, adr-audit}.md
│   └── autobench-meta/                      # Meta Agent + KB query protocol + evolution policy
│       ├── SKILL.md
│       └── references/{kb-query-protocol.md, evolution-policy.md}
└── test/
    └── plugin.test.mjs                      # Automated unit, contract & SHA-256 integrity tests
```

Three explicit subsystem contracts are documented in [`skills/autobench-super/references/contracts.md`](skills/autobench-super/references/contracts.md):
- **Contract A**: Free-form user inputs → auto-generated `.autobench/workspaces/super/run_config.yaml` (Docker/Harbor isolation config, connected model discovery, Harbor + custom `dev_eval_cmd` RSI switches).
- **Contract B**: `AutoBench-Knowledge-Base` structured query & index-grep fallback protocol.
- **Contract C**: Canonical Harbor 1.0 task layout, `published_benchmark/` bundle, full synthesized-benchmark `public_traces/` export to Meta, and Judging Charter `judge_report.yaml`.

---

## 6. Quick Start & Local Verification

### Start in PenguinHarness
Enable `@penguinharness/autobench` and give `Super Agent` whatever raw inputs you have (local trace archives, papers/URLs, existing benchmarks, code repos, or prompts):

```text
Use the `autobench-super` Skill. Inspect the free-form inputs I provide and check which models are actually connected in PenguinHarness (pausing to ask me only if fewer than 3 graded models are available), propose a flexible, parallel-capable V0 Harbor benchmark synthesis & Docker/Harbor-isolated Judge evaluation plan, and wait for my go-ahead before launching.
```

### Run Local Unit & Integrity Tests (Zero External Dependencies)

```bash
node --test test/plugin.test.mjs
```

Expected output (**6/6 passing**):

```text
✔ 1. Plugin manifest (v0.4.0, zero hooks, zero pipeline/judge hardcoded scripts), ifaces.json SHA-256, and all 4 SKILL.md frontmatters are valid
✔ 2. Workspace lifecycle separates Meta Design (:rw spec) from Clean Pipeline Execution (:ro spec) across V0 and V1+
✔ 3. Post-round SHA-256 verify-integrity locks 00-global-rules, Judging Charter, and frozen judge_protocol.md while allowing 01..05 edits
✔ 4. Judging Charter & Domain Research text rules encode all core dimensions, weights, slot caps, Multi-Agent review, and sampling
✔ 5. Skills and references contain zero stale hardcoded guard-hook, pipeline gatekeeper, or legacy score-report references
✔ 6. Natural numeric round sorting orders v2 before v10
ℹ tests 6 · pass 6 · fail 0
```
