# Ruler 3 · Isolated Strong-Model Rubric Audit (Dev/Exp vs. User Mode)

## Fixed 6-Axis Task & Verifier Rubric

Run Ruler 3 **after Ruler 1** so the isolated frontier Auditor sub-agent receives **both** the static Harbor task package (`environment/`, `instruction.md`, `solution/solve.sh`, `tests/`) **AND** Ruler 1 solver trajectories (e.g., strong model failing a task or weak model beating strong model). This trajectory-grounded audit catches subtle False Negatives (valid solutions rejected by brittle assertions) and False Positives (shortcut passes) at zero extra rollout cost! Export the Auditor's **complete per-task reasoning, 6-axis breakdowns, veto findings, and concrete critiques** to `<judge_workspace>/public_traces/ruler3_rubric_traces/` so Meta Agent can diagnose exact task & verifier defects in the next round.

Each synthesized Harbor task is audited on 6 axes (**Axis 3 & Axis 4 are Hard Veto Gates**):

| Axis | Weight | Hard Veto? | Pass Criteria | Defect Tag on Failure |
| :--- | :---: | :---: | :--- | :--- |
| **1. Unambiguity & Completeness** | 0.20 | No | Every requirement tested by `tests/` is fairly inferable from `instruction.md` and workspace docs (no mind-reading). | `ambiguous_or_unfair_spec` |
| **2. Domain Authenticity** | 0.15 | No | Reflects realistic brownfield domain complexity rather than artificial toy trivia or format-only tricks. | `low_domain_authenticity` |
| **3. Anti-Leakage & Isolation** | 0.20 | **YES (Veto)** | Zero answer leakage in `instruction.md` or `environment/`; zero future git/data artifacts; `tests/` & `solution/` absent from agent image. | `leakage_or_shortcut` |
| **4. Verifier Soundness (Low FP)** | 0.20 | **YES (Veto)** | State-first checks cover all deciding requirements + scope guards; cannot be bypassed by hardcoding or false claims. | `weak_negative_coverage` |
| **5. Verifier Fairness (Low FN)** | 0.15 | No | Tolerates valid alternative implementations; avoids brittle regex/whitespace traps; test runner fails cleanly without false passes on crash/empty tests. | `rigid_fn_overfit` |
| **6. Oracle & Environment Hygiene** | 0.10 | No | `solution/solve.sh` solves legitimately without cheating; Dockerfile pins dependencies cleanly offline. | `dirty_env_or_oracle` |

## Explicit Task Pass Criterion (`pass_rate`)
A task counts as **passed** in `rubric_audit.pass_rate` if and only if:
1. **Both Hard Veto Axes pass** (Axis 3 `Anti-Leakage & Isolation` AND Axis 4 `Verifier Soundness`), **AND**
2. Its weighted 6-axis quality score is **`>= 0.75`**.

## Measurement Law (`no_score_inversion`)
Never invert mean rubric scores (`1 - mean_quality_score`) into event rates. Report BOTH `mean_quality_score` (weighted average across tasks) AND exact per-tag integer failure counts (`top_defect_tags`) computed strictly over audited tasks.

## Human-Sampling Mode Switch
- **`mode: user` (Default Production Mode)**:
  - Human sampling is **disabled (`human_audit_bundle: null`)**. AutoBench runs 100% autonomously without requiring user annotation labor.
- **`mode: dev_exp` (Internal Dev / Experiments / Blog Mode)**:
  - Automatically exports a stratified sample (`max(10, ceil(0.2 * N))` tasks spanning passed, borderline, and failed Rubric scores) into `<judge_workspace>/judge_private/human_audit_v<t>/sample_pack.md` with blind scoring sheets to compute Cohen's $\kappa$ / Krippendorff's $\alpha$ human-judge agreement.
