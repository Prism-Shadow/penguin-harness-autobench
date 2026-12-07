# Ruler 4 · Small-Model Training Transfer (Optional)

> **Default**: `enable_small_model_transfer: false`. Enable only when dedicated GPU compute is configured and the team wants to test whether synthesized Harbor tasks + verified trajectories improve a small-parameter model via SFT or RL.

## Standard Optional Interface
When `enable_small_model_transfer: true`:
1. Export verified solver/oracle Harbor trajectories from `published_benchmark/harbor_tasks/` (`V<t>`).
2. Invoke the configured external training job hook (SFT or RL on a pinned small base model, e.g. Qwen 7B–8B class).
3. Evaluate the trained checkpoint against the base checkpoint on a frozen independent evaluation benchmark (separate from `published_benchmark`).
4. Populate `small_model_transfer: { enabled: true, method: "sft|rl", base_score, trained_score, delta }` inside `judge_raw_inputs.json` (`score-report.mjs` preserves all fields cleanly in `judge_report.yaml`).

When `enable_small_model_transfer: false`, Ruler 4 is cleanly omitted from `composite_score` weighting and reports `{ enabled: false, delta: null }`.
