# Improving the next round

## Find the cause

Read the previous round's `workspaces/meta/v<t-1>/traces/` under `.autobench/`. Use the authorized report, released records in `judge_traces/`, pipeline logs and scoreboard excerpt. Treat unavailable evidence as missing. Keep the Judge's private workspace and held-out inputs out of synthesis.

Compare similar tasks under comparable conditions. Explain how changes in the task mix, Evaluation settings or budget limit conclusions from mean scores. A high solve rate alone cannot establish a grading defect.

Look at successes as well as failures. Which decisions did solvers make independently? When task materials supply a decision or a shortcut earns credit, revisit the prompt and grading together. Trace recurring issues back to the stage that introduced them and the check that missed them.

## Choose a revision

Improve the reusable method. Keep changes focused, typically within one or two stages. Preserve the variety of sources and decisions. Avoid task-specific exceptions, cosmetic penalties, hidden requirements, tighter timeouts or withholding documentation needed to do the work.

| `edit_type` | Basis for the change |
|---|---|
| `methodology_upgrade` | A recurring failure in released evidence and relevant [research](kb-query-protocol.md) when enabled |
| `architecture_upgrade` | Evidence that the division of work, mining, parallelism or feedback flow needs revision. Explain any wider changes. |
| `engineering_fix` | Reproducible script, build or integration failure. The failing trace is sufficient. |

If an earlier runnable version offers a better starting point, request its `base_version` from Super before editing. A spec restore covers the Markdown stages only. Carry forward the matching `evaluation/` directory and any needed scripts. Keep the per-attempt limits and counting rules fixed across comparable rounds. If a change affects solver conditions, tell Super, recalibrate affected tasks and report the results separately until the comparison uses matching conditions.

Record `edit_type`, optional `base_version`, `root_causes` with evidence, `external_sources`, `hypothesis`, `edited_files` and `expected_metric_shifts` in the new round's `evolution_diff.yaml`. Check the hypothesis against fresh attempts.
