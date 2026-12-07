# 00 — Global Pipeline Invariants (Immutable Across All Versions)

These 4 minimal invariants apply across all versions (`V0 → Vt`) and **cannot be modified by Meta Agent**. Everything else — stage ordering, parallelism, multi-agent task mining, feedback routing, and domain methods in `01..05*.md` — is intentionally left flexible in `V0` and freely evolved by `Meta Agent` in `V1+`.

1. **Unified Harbor 1.0 Output**: Every synthesized task MUST be a valid Harbor 1.0 directory containing:
   - `task.toml` (`version = "1.0"`, `[metadata]`, `[verifier]`, `[agent]`, `[environment]`; `metadata.verifier_type` is `"deterministic"` by default, or `"calibrated_rubric"` for open-ended domains)
   - `instruction.md`
   - `environment/Dockerfile` (version/digest-pinned base image + required runtime fixtures; zero symlinks)
   - `solution/solve.sh` (non-empty verified working reference solution)
   - `tests/test.sh` (explicitly writes a numeric score in `[0, 1]` to `/logs/verifier/reward.txt` or `/logs/verifier/reward.json`; never rely on exit-code-only grading)
2. **Zero Leakage**: Never copy `solution/`, `tests/`, or held-out ground truth into agent-facing `environment/` images or `instruction.md`.
3. **Open Pipeline Architecture & External Evolution**: Do not hardcode domain-specific paper recipes or rigid single-format input assumptions into the bundled Skill. In `V0`, build a clean, flexible, parallel-capable heuristic pipeline adapted to whatever free-form seed inputs the user supplied (strictly obeying Rules 1–2). In `V1+`, `Meta Agent` may freely reshape pipeline topology, stage ordering, parallelism, and domain techniques based on Judge results, Judge traces, AutoResearch KB, and Web Search.
4. **Workspace Hygiene**: Write all new outputs and logs for round `v<t>` strictly inside `workspaces/pipeline/v<t>/`. Earlier rounds `v0..v<t-1>/` may be read for reference but must never be modified.
