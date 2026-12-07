# 02 — Environment Synthesis (合成可运行环境)

## Goal
Materialize a real, self-contained, reproducible **Harbor 1.0 `environment/`** (`Dockerfile` + initial workspace files, repos, fixtures, or mock services) for each synthesized task.

## Flexible V0 Guidance
- **Flexible Ordering**: Depending on the task and seed modality, you may build `environment/` **first** (grounding the prompt in an already-built sandbox) OR synthesize `environment/` **from** a mined task blueprint & instruction — whichever fits the seed data more naturally, as long as the final environment, prompt, and verifier stay 100% synchronized.
- **Parallelizable**: Multiple synthesis workers can build independent task environments concurrently under `harbor_tasks/<task_id>/environment/`.
- **Core Quality Checklist**:
  1. Author `Dockerfile` with a version/digest-pinned base image and deterministic dependencies (no floating unpinned tags, no symlinks escaping the build context).
  2. Populate realistic initial workspace files, datasets, snapshots, or local mock services required by the task.
  3. Ensure **zero leakage** of reference answers, `solution/`, or `tests/` inside `environment/`.
  4. Preserve scenario diversity across `source_group`s so tasks do not collapse onto one repetitive template.

> **Evolution Hook (V1+)**: Meta Agent may evolve environment richness, realism, container caching, or domain scaffolding based on full Judge Traces and external KB / Web retrieval.
