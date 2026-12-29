# Learning from existing benchmarks

Start from the capability the user wants to measure. Look for benchmarks where solvers face similar decisions, even if the data comes from a different domain. Read the relevant papers alongside public examples, dataset documentation and grading code where available. Check how the published tasks implement the authors' design.

Respect the project's research scope. If `enable_external_kb` is false, skip knowledge base and web searches and work from authorized local material. Keep restricted data out of queries. Permission to collect new task data is governed separately by `seed_notes`. Never reuse or paraphrase evaluation questions, solutions or held-out instances.

## Compare design choices

| Question | What to look for |
|---|---|
| How is the data organized? | Trace one public example from its original sources to the files a solver sees, the expected deliverable and the evidence used for grading. Check how related examples are grouped or split. |
| What was hard for the builders? | Look for ambiguous requests, unreliable answers, shortcuts or valid alternatives the grader might reject. How did the authors detect and resolve these problems? |
| What makes a task harder for solvers? | Compare easier and harder examples. Which additional decision, dependency or trade-off tests the target skill? Look for results or error analyses that support the explanation. |
| How well does the task reflect real work? | Compare the user's goal, available information, tools and acceptance criteria with a real workflow. Which simplifications would change what a successful solver has to do? |

## Use the findings in the pilot

In `pipeline_design.yaml`, cite the relevant paper sections or release files in `sources_consulted`. Use the design rationale to connect the evidence to a choice for this project and an observation that would support or challenge it. Distinguish observed results from ideas that still need testing. If sources are limited, identify the gap and use the pilot to investigate it.

For example, suppose a benchmark tests bug fixes by replaying a user's actions. Your own issue reports describe saved preferences disappearing after restart. Adapt the idea by reopening the application in the test. Try a patch that updates the screen but never saves the preference. The pilot should show whether the verifier rejects that patch and accepts a fix that persists the change.

In later rounds, use the released evidence to focus research on the specific problem. Record the resulting decision and expected effect in `evolution_diff.yaml`.

## Find sources

Use the knowledge base to locate relevant work. Follow its references to the original materials. Search the web directly when the index is unavailable or coverage is thin.

When configured, query `kb_endpoint` with the following fields.

| Field | Value |
|---|---|
| `domain` | The capability or domain |
| `stage` | `preprocess`, `design-env`, `write-instruction`, `rubric-verifier`, `review-calibrate` or `judge` |
| `failure_symptoms` | Applicable tags, such as `high_fn_rigid_assert`, `leakage_or_shortcut` or `missing_coverage` |
| `top_k` | Defaults to 5 |

The YAML or JSON `results` list contains method cards with `work_id`, `kb`, `title`, `relevance_reason`, `actionable_pattern`, `pitfalls` and `source_path`.

For a local `AutoBench-Knowledge-Base` checkout, start with `builder-kb/index/README.md` for synthesis or `judge-kb/index/README.md` for grading and calibration. Read the most relevant entries in `notes/`.
