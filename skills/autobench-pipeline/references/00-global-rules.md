# 00 — Global Pipeline Invariants (Immutable Across All Versions)

These 4 minimal invariants apply across all versions (`V0 → Vt`) and **cannot be modified by Meta Agent**. Everything else — stage ordering, parallelism, multi-agent task mining, domain methodology, independent review, empirical calibration, and feedback routing in `01..05*.md` — is actively designed by `Meta Agent` from `V0` onward and evolved further in `V1+`.

1. **Unified Harbor 1.0 Output**: Every synthesized task MUST be a valid Harbor 1.0 directory containing:
   - `task.toml` (`version = "1.0"`, `[metadata]`, `[verifier]`, `[agent]`, `[environment]`; `metadata.verifier_type` is `"deterministic"` by default, or `"calibrated_rubric"` for open-ended domains)
   - `instruction.md`
   - `environment/Dockerfile` (version/digest-pinned base image + required runtime fixtures; zero symlinks)
   - `solution/solve.sh` (non-empty verified working reference solution)
   - `tests/test.sh` (explicitly writes a numeric score in `[0, 1]` to `/logs/verifier/reward.txt` or `/logs/verifier/reward.json`; never rely on exit-code-only grading)
2. **Zero Leakage**: Never copy `solution/`, `tests/`, held-out ground truth, bug-explaining spoiler comments, or mirrored hidden-verifier tests into agent-facing `environment/` images or `instruction.md`.
3. **High-Standard Pipeline Design & Clean Architect/Executor Separation**: Do not hardcode narrow single-domain recipes into the bundled starter Skill. Instead, starting right in **`V0`**, `Meta Agent` designs a **high-standard synthesis pipeline** tailored to the user's free-form inputs by combining these core stages (`01..05*.md`), the external AutoResearch KB, and live Web / recent benchmark papers (unless `enable_external_kb: false` is set for ablation), and then **steps back** so clean, independent Pipeline Execution Workers run the finalized pipeline Spec read-only to synthesize, review, repair, calibrate, and publish tasks. In `V1+`, `Meta Agent` upgrades the pipeline further using full Judge results, full Judge traces, AutoResearch KB, and Web Search, again stepping back before clean workers execute `v<t>`.
4. **Workspace Hygiene**: Write all new outputs and logs for round `v<t>` strictly inside `workspaces/pipeline/v<t>/`. Earlier rounds `v0..v<t-1>/` may be read for reference but must never be modified.
