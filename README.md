# `@penguinharness/autobench`

PenguinHarness plugin implementing the **AutoBench** Harbor 1.0 benchmark synthesis, self-contained fixed multi-ruler Judge, and external-knowledge-driven Meta evolution stack.

## Architecture Highlights

- **Super Agent Pure Master Orchestrator (`autobench-super`)**: Does NOT build synthesis pipelines directly — owns free-form Seed intake, project-local editable Spec initialization (`.autobench/spec/current/`), per-round snapshots, organizing full Traces directly into Meta Agent's workspace (`workspaces/meta/v<t>/traces/`), dispatching a brand-new Judge Agent every round, and recording the continuous `V0 → Vt` scoreboard curve (no rigid threshold gate; crash-only fallback).
- **Meta Agent Pipeline Architect & Evolution Engine (`autobench-meta`)**: End-to-end owner of building and evolving the synthesis pipeline — in `V0`, builds and runs the Harbor pipeline directly from the initial minimal Spec; in `V1 → Vt`, reads the organized Traces placed inside its workspace, queries the external `AutoBench-Knowledge-Base` (AutoResearch KB) + live Web Search, revises `.autobench/spec/current/01..05*.md`, and rebuilds/runs the upgraded pipeline in `workspaces/pipeline/v<t>/`.
- **General-Purpose Harbor Pipeline (`autobench-pipeline`)**: Driven by Meta Agent — heuristic one-time global **Step 0: Data Preprocess** (`preprocess_plan.md` → `clean_seeds.jsonl` with `env_hint` & quotas), followed by a clean 4-step synthesis loop (`1. Design Environment` → `2. Write Instruction` → `3. Write Rubric & Verifier` → `4. Self-Review & Pre-Calibration`, single feedback arrow back to Step 1) outputting canonical Harbor 1.0 packages.
- **Self-Contained Fixed Multi-Ruler Judge (`autobench-judge`)**: Dispatched exclusively by Super Agent with zero coupling to external evaluation/RSI plugins — spawns a **brand-new stateless Judge Agent** inside a fresh folder + fresh `env/` every run (prior folders preserved on disk for offline audit, blocked from cross-run reads), directly launching isolated sub-agents for:
  1. Strong-vs.-Weak Partial Order (recommended cross-model pool: flagship **GPT** & **Claude** > **DeepSeek** & **Qwen** > smaller **Qwen**; Judge may consult recent papers/leaderboards; healthy strong-model band **`[10%, 70%]`** for both anti-collapse & anti-saturation);
  2. Isolated Strong-Model Rubric Audit (`mode: user` / `mode: dev_exp`, with Ruler 1 failure/surprise trajectories and hard veto gates on leakage & soundness);
  3. Self-Contained RSI Transfer on frozen Dev (gracefully skipped when no Dev benchmark exists);
  4. Optional Small-Model Training Transfer (`enable_small_model_transfer`, default OFF).
- **Anti-Cheating Interceptor Script (`hooks/guard-isolation.mjs`)**: PenguinHarness `pre_tool_use` script enforcing fail-closed guard self-protection, per-Agent workspaces, fixed Judge protection, held-out & solver isolation, Judge cross-run isolation, and snapshot-before-edit discipline.

## Verify Locally

```bash
node --test test/plugin.test.mjs
```
