# 00 · Shared rules

This file stays fixed for the project. Meta adapts stages 01–05 and the workers execute a read-only revision. Keep each round's new synthesis artifacts under `workspaces/pipeline/v<t>/` within `.autobench/`. Treat earlier rounds as read-only.

## What the task measures

**What must the solver decide independently to demonstrate the target capability?** Make the goal clear and leave those decisions open. Preserve this principle in both the writing and review instructions when adapting the pipeline.

Check the Oracle against independent evidence. Have a fresh reviewer assess each revision. Send review and calibration findings, including evidence from successful attempts, to Meta.

## Harbor task

Every released task must run under Harbor 1.0 and include these files.

| File | Contract |
|---|---|
| `instruction.md` | The public request and requirements |
| `task.toml` | `version = "1.0"`, with `[metadata]`, `[verifier]`, `[agent]` and `[environment]`. Use `metadata.verifier_type = "deterministic"` by default or `"calibrated_rubric"` for open-ended work. |
| `environment/Dockerfile` | Pinned image, reproducible dependencies and authorized fixtures. No symlinks in the build context. |
| `solution/solve.sh` | Executable, verified Oracle |
| `tests/test.sh` | Write a finite score in `[0, 1]` to `/logs/verifier/reward.txt` or `/logs/verifier/reward.json`. An exit code alone is insufficient. |

## Visibility

Solvers receive the instruction and task environment. Keep solutions, hidden tests, private evidence, grading logs and credentials out of both. Check public files, history, examples and comments for leaked answers or copies of private checks.
