# 05 · Review and calibrate

Check the task before publication. Internal calibration and external evaluation use separate sessions, submissions and cost records.

## Test the verifier

Use isolated Docker or Harbor containers. Inject `/tests` only after solving. Confirm that the Oracle earns full credit and the untouched baseline earns zero or a low score for continuous rubrics.

Probe likely grading mistakes. Can an equally valid answer earn the same credit? Can a plausible wrong answer pass superficial checks? Establish expected outcomes independently of the verifier.

## Review each revision independently

Use a fresh Reviewer, separate from the author. Supply the benchmark goal, neutral criteria and current artifacts. Withhold earlier verdicts, repair claims and expected conclusions.

Read the instruction, requested output and workspace as a solver would. Could someone follow the steps or fill in the requested fields and skip a decision the benchmark aims to test? If so, show Meta which detail gives away that decision and what the solver should work out independently. Keep requirements that define a correct result.

Then inspect the Oracle and verifier. Check both directions. Every required outcome should be assessed and every scored condition should follow from solver-visible materials. Flag shortcuts, hidden requirements and unsupported assumptions in the answer key.

## Calibrate with real attempts

Use [Evaluation](00-global-rules.md#evaluation) in `published_benchmark/evaluation/` from the pilot onward. Run independent attempts with the configured `calibration_models` or `calibration_model`. Apply the benchmark's reasoning and budget policy to every attempt. If the command cannot support the intended workflow, return the evidence to Meta for repair before continuing.

### Pilot checks

| Check | Evidence for Super |
|---|---|
| Isolation | Inspect mounts and processes. Confirm that the Penguin server and native tools run inside the task container. Check that the solver can read public inputs and save its work. Use a separate smoke test if needed. |
| Runtime | Match the tested command, actual model requests and effective limits to Meta's Evaluation. Use a separate boundary test if ordinary attempts finish early. |
| Interaction | Check whether each model could inspect its work and act on feedback where the task calls for it. A valid attempt can earn zero. |
| Storage | Check a submission and its archive for stray build caches. Confirm the result can be replayed and disposable Docker resources can be identified by batch. |

Send the tested command and evidence for each model to Super. Pause and return discrepancies to Meta for repair before expanding.

### Diagnose the results

Preserve each score and stop reason. Distinguish a voluntary stop, a budget limit and a broken run. When trials repeat, report consistency per task alongside the mean. Record model overlap with external evaluation where known.

Prioritize traces that can change the diagnosis.

| Observation | What to check |
|---|---|
| A solver earns credit | Have an independent reviewer compare observable actions and the submission to the task version shown. Did the solver make the intended decisions? Did the materials or verifier offer a shortcut? |
| Different solvers fail the same check | Revisit the Oracle and verifier against the source evidence before calling the task difficult. |
| Attempts vary or models diverge | Compare the task version, Evaluation settings, tools and budgets before attributing the gap to ability. |

## Return findings to Meta

Save the task revision, evidence, likely cause and uncertainty in `stage_logs/review_calibration/`. Separate findings from scores and omit private deliberations and credentials. Send blocking findings to Meta as soon as they surface, including before calibration if running trials would waste the budget.

Apply Meta's repair or replacement decision. Repeat independent review and recalibrate the revised task. Keep earlier attempts identifiable by revision. Report the validated inventory and synthesis, review and calibration costs in the round logs, with usage totals in `stage_logs/cost_summary.json`.
