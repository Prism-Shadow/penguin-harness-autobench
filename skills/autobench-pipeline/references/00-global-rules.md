# 00 · Global rules

These principles apply to every benchmark AutoBench generates. Meta and workers read them when adapting the method to a project.

- **Project scope.** Super records the user's goal, permitted inputs and explicit constraints in `workspaces/super/run_config.yaml`. Pass each role the parts it needs.
- **Auto Research.** Within that scope, Meta adapts stages 01–05, prepares the scripts and designs Evaluation. Workers use the approved revision read-only. Send findings to Meta for changes.

Paths are relative to `.autobench/`. Keep new synthesis artifacts in `workspaces/pipeline/v<t>/` and earlier rounds read-only.

## Task quality

- **Preserve the decision being tested.** Explain the goal and required outcome. Leave the solver to make the decisions that demonstrate the target capability. Check both the instruction and the public materials for shortcuts.
- **Establish correctness.** Check the Oracle against independent evidence. Test the verifier with correct and incorrect submissions. Every scored requirement must follow from the public task.
- **Review independently.** Give each revision to a fresh reviewer. Report review and calibration findings to Meta, including evidence from successful attempts.

## Harbor task

Every released task must run under Harbor 1.0 and include these files.

| File | Contract |
|---|---|
| `instruction.md` | The public request and requirements |
| `task.toml` | `version = "1.0"`, with `[metadata]`, `[verifier]`, `[agent]` and `[environment]`. Use `metadata.verifier_type = "deterministic"` by default or `"calibrated_rubric"` for open-ended work. |
| `environment/Dockerfile` | Pinned image, reproducible dependencies and authorized fixtures. No symlinks in the build context. |
| `solution/solve.sh` | Executable, verified Oracle |
| `tests/test.sh` | Write a finite score in `[0, 1]` to `/logs/verifier/reward.txt` or `/logs/verifier/reward.json`. An exit code alone is insufficient. |

## Evaluation

Ship the command, configuration, dependencies and any adapter in `evaluation/` alongside `harbor_tasks/`. Document how to run one task with a chosen model and a fresh output directory from the release alone.

### Conditions shared by every attempt

| Rule | What it requires |
|---|---|
| Reasoning | Use `max` throughout production and evaluation, including reviewers, nested sessions and retries. Verify actual request settings. If unavailable or unverified, pause affected work and tell Meta during production or Super during external evaluation. |
| Execution | Start a fresh Docker task container for every attempt and retry. Run the entire PenguinHarness solver inside it with fresh state, including the CLI, server, native tools and any subagents. Never send the workspace or tool calls to a host solver or connect to a host Penguin server. |
| Comparability | Production trials, internal calibration and external Judge use the same tested command, tools and per-attempt rules. Keep these conditions fixed across comparable rounds. |

### What Meta decides

During Auto Research, Meta chooses the task workflow, tool access, turn counting, limits, retries and stopping rules within the user's constraints. Put these settings in the configuration the runner consumes. If an underlying tool silently adds a limit, report it to Meta before continuing.

### What to verify

Check that the runtime enforces the declared conditions. A client timeout can leave the solver running. Confirm that the solver and subagents have stopped before passing the submission or resulting state to an isolated verifier. Record the container ID, score, effective limits, usage, stop reason and observable actions alongside the result. Keep run outputs outside the release.

## Storage and cleanup

Separate deliverables from disposable work. Save the submission, score, logs and authorized traces before releasing scratch space, including on errors and cancellations. Keep reproducible build caches out of submissions and archives. Preserve files needed for grading or replay.

Use Super's resource labels for disposable Docker resources created by this run. Keep shared images, inputs and persistent volumes unlabelled. Let the runtime close individual sandboxes normally. Super handles Docker cleanup in bulk after the last requested round, once work has stopped and the results are safe.

## Visibility

Give the solver `instruction.md` verbatim, the original public task environment and authorized services. Check files, Git history, examples and comments for leaked answers or hidden tests. Never preprocess the inputs or add summaries, previews, hints or intermediate results during dispatch.

Keep `solution/`, `tests/`, private evidence, grading logs, other sessions, the synthesis workspace and the host Docker socket inaccessible throughout solving. Provide model access without exposing reusable credentials.
