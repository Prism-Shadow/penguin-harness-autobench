# 00 — Global Pipeline Invariants (Immutable Across All Versions)

These lightweight invariants apply across all versions (`V0 → Vt`) and **cannot be modified by Meta Agent**. Everything else in `01..05*.md` is intentionally kept clean in `V0` and freely evolved by `Meta Agent` in `V1+`.

1. **Unified Harbor 1.0 Output**: Every synthesized task MUST be a valid Harbor 1.0 directory containing:
   - `task.toml` (`version = "1.0"`, `[metadata]`, `[verifier]`, `[agent]`, `[environment]`; `metadata.verifier_type` is `"deterministic"` by default, or `"calibrated_rubric"` for open-ended domains such as `writing-style`)
   - `instruction.md`
   - `environment/Dockerfile` (version/digest-pinned base image + required runtime fixtures; zero symlinks)
   - `solution/solve.sh` (non-empty verified working reference solution)
   - `tests/test.sh` (explicitly writes a numeric score in `[0, 1]` to `/logs/verifier/reward.txt` or `/logs/verifier/reward.json`; never rely on exit-code-only grading)
2. **Zero Leakage**: Never copy `solution/`, `tests/`, or held-out ground truth into agent-facing `environment/` images or `instruction.md`.
3. **One-Time Global Preprocess & Single Feedback Route**: Step 0 (`01-preprocess.md`) runs once globally across all seed data before entering the synthesis loop. Within the synthesis loop (`Step 1 → Step 2 → Step 3 → Step 4`), feedback from Step 4 loops back **only to Step 1 (`Design Environment`)** (capped at 2 loops per task) so Environment, Instruction, and Rubric/Verifier stay synchronized. Unusable individual seeds are dropped and replaced from `clean_seeds.jsonl`; systemic dataset issues are logged for `Meta Agent` to upgrade Step 0 in the next round.
4. **Keep Base Spec General — Allow Lightweight Data-Adaptive Heuristics in V0, Evolve Externally in V1+**: Do not hardcode domain-specific paper recipes into the bundled Skill. On the first run (`V0`), the Agent may inspect the actual input data format and add lightweight, round-local heuristic rules (`workspace/v0_data_heuristics.md` + `workspace/preprocess_plan.md`) tailored to the current data modality (strictly obeying Rules 1–3). Deeper domain mechanisms are retrieved from the external AutoResearch KB and Web Search by `Meta Agent` during `V1+` when real Traces and Judge metrics call for them.
5. **Workspace Hygiene**: Write all new outputs and logs for round `v<t>` strictly inside `workspaces/pipeline/v<t>/`. Earlier rounds `v0..v<t-1>/` may be read for reference but must never be modified.
