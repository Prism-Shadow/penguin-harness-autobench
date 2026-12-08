# 05 — Independent Review & Empirical Calibration (独立审题与真实难度校准)

## Goal
Even in `V0`, the synthesis pipeline MUST own its own quality bar before handing a benchmark to the Fixed Judge. Every published task MUST pass **three real, verified gates** — **no rubber-stamp author self-approvals and no mental/LLM-estimated difficulty guesses**:

1. **Executable Sanity Check (`check-sanity.mjs --docker`)** — container-isolated `Oracle == 1` and `No-op == 0`;
2. **Independent Cross-Artifact Review (独立审题)** — audited by a **separate Reviewer sub-agent** (distinct from the authoring session);
3. **Empirical Solver Calibration (真实模型解题校准)** — actually running real solver model(s) inside isolated Harbor/Docker containers and grading their attempts with `tests/test.sh`.

---

## Gate A — Executable Sanity Check (`check-sanity.mjs`)
1. Run true two-stage Docker isolation (`--network none --entrypoint ""`, running `solution/solve.sh` before injecting `/tests`):
   ```bash
   node "<pipeline_skill_dir>/scripts/check-sanity.mjs" --docker <task_dir>
   ```
   *(Fall back to `--local` only when Docker is genuinely unavailable.)*
2. Verify:
   - `Oracle` (`solution/solve.sh`) passes cleanly (`reward == 1`, or `>= 0.9` with `--continuous`);
   - `No-op` (untouched environment) fails (`reward == 0`, or `<= 0.1` with `--continuous`);
   - `tests/test.sh` explicitly writes a valid finite number in `[0, 1]` to `/logs/verifier/reward.txt` (or `reward.json`).

---

## Gate B — Independent Cross-Artifact Review (独立审题，禁止出题者自审贴标签)
- **Never let the authoring turn simply stamp `"pass"` on its own task.** Dispatch an **independent Reviewer sub-agent** (fresh context separate from the worker that authored the task; you may shard tasks across parallel Reviewer sub-agents for throughput).
- The Reviewer inspects `environment/`, `instruction.md`, `solution/solve.sh`, and `tests/test.sh` together from an adversarial solver's perspective and checks:
  1. **Spec Completeness & Zero Hidden Rules**: Every behavior asserted by `tests/test.sh` is clearly stated or naturally implied by `instruction.md` and workspace code — no secret formatting quirks, hidden filenames, or unannounced flags.
  2. **Zero Leakage**: No solution hints, verifier logic, test fixture secrets, or forbidden paths leaked in `instruction.md` or `environment/`.
  3. **Authentic Engineering Depth**: Genuine multi-step/multi-file engineering challenge — not a trivial single-function puzzle, contrived regex trap, or boilerplate wrapper.
  4. **Verifier Soundness**: `tests/test.sh` checks real functional invariants and negative/edge cases without overfitting to a single implementation style (no brittle exact-diff or AST checks).
- Record the Reviewer's actual audit inside `<round_dir>/stage_logs/review_calibration/<task_id>.json`:
  ```json
  "independent_review": {
    "executed": true,
    "reviewer_id": "<distinct reviewer subagent/session id>",
    "verdict": "pass | revise | drop",
    "findings": ["concrete issue found, or empty array [] if clean"],
    "revisions_applied": ["specific fix made and re-verified, or []"]
  }
  ```
- Any task with `verdict: "revise"` MUST be fixed and re-verified (sanity + re-review) until `verdict: "pass"`; any `verdict: "drop"` task MUST be dropped and replaced from `workspace/clean_seeds.jsonl`.

---

## Gate C — Empirical Difficulty Calibration (真实模型解题校准，严禁口头估算)
- **HARD RULE — Real Rollouts Only**: NEVER fabricate difficulty estimates like `"estimated_band": "healthy"` by reading the prompt! Every task MUST be empirically tested by running real solver model(s) inside an isolated Harbor/Docker container and grading the resulting container state with `tests/test.sh`.
- **Model Choice (Overlap With Judge Is Completely Fine!)**:
  - Use capable / frontier model(s) configured in `run_config.yaml` (`calibration_models` / `calibration_model` — e.g., strong frontier model + mid-tier model such as `gemini-4-argon`, `gemini-3.8-flash`, `deepseek-v4-pro`, or whatever strong/mid models are connected).
  - **Do NOT avoid strong models just because they also appear in the Fixed Judge's `model_ladder`** — internal calibration is how the synthesis pipeline judges and filters its own quality before publishing!
- **How to Execute Empirical Calibration**:
  - Run `harbor run` (if installed) OR spin up isolated Docker containers built from `environment/Dockerfile` (strictly WITHOUT mounting `solution/` or `tests/` during solving), let the calibration solver model attempt the task end-to-end inside the container, then inject `tests/` and execute `tests/test.sh` to read `/logs/verifier/reward.{txt,json}`.
  - Fan out calibration rollouts across parallel workers so a 20-task batch completes quickly.
- **Required Evidence in `<round_dir>/stage_logs/review_calibration/<task_id>.json`**:
  ```json
  "empirical_calibration": {
    "executed": true,
    "method": "harbor_run | docker_agent_rollout",
    "models_tested": [
      {
        "model": "<provider/model_id>",
        "reward": 0.0,
        "passed": false,
        "duration_sec": 92,
        "trajectory_path": "<relative path to saved solver rollout log/trace>",
        "failure_mode": "genuine_difficulty | prompt_ambiguity | env_bug | verifier_bug | none"
      }
    ],
    "empirical_band": "too_easy | healthy | broken_or_too_hard",
    "action": "keep | harden | fix | drop"
  }
  ```
- **Calibration Filter & Repair Decisions**:
  - **Too Easy / Saturated**: Solver(s) breeze through trivially (e.g., mid AND strong models both trivially pass in minimal steps, risking >70% strong-model saturation at Judge time) → **harden** by removing accidental hints, adding genuine multi-module coupling, realistic concurrency/fault/edge-case invariants, and re-running sanity + calibration.
  - **Broken / Ambiguous (`prompt_ambiguity`, `env_bug`, `verifier_bug`)**: Strong model fails due to unclear prompt, missing dependency, or buggy verifier → **fix** the offending stage and re-verify (bounded to 2–3 repair iterations).
  - **Healthy Band**: Solvable by careful engineering reasoning yet genuinely demanding (separates strong vs. weaker reasoning without being broken) → **keep**.
  - **Fundamentally Unusable** → **drop** cleanly and pull a fresh candidate from `workspace/clean_seeds.jsonl` without blocking sibling workers.

---

## Gate D — Final Validation & Publish Bundle
Once all tasks have passed Sanity (`Oracle=1, No-op=0`), **Independent Review (`verdict == "pass"`)**, and **Empirical Calibration (`executed == true`)**, publish with strict review/calibration enforcement:

```bash
node "<pipeline_skill_dir>/scripts/validate-harbor.mjs" <round_dir>/harbor_tasks \
  --review-calibration-dir <round_dir>/stage_logs/review_calibration \
  --require-calibration \
  --publish <round_dir>/published_benchmark \
  --benchmark-id <domain>-autobench-v<t> \
  --domain <domain>
```

> **Evolution Hook (V1+)**: Meta Agent may evolve multi-model calibration ladders, adversarial red-team reviewers, multi-pass repair routing, or verifier mutation testing freely using full Judge Traces and external KB / Web retrieval.
