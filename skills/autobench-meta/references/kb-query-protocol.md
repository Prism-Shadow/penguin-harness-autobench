# Researching synthesis methods

Use this protocol for the first design and later revisions. If `enable_external_kb` is false, skip KB and web research for methods. Permission to collect seed data is governed separately by `seed_notes`.

Start with the target capability in `v0`. In later rounds, narrow the search to the stage and symptoms supported by released evidence. Keep restricted data out of queries.

## Look up relevant methods

When configured, query `kb_endpoint` with the following fields.

| Field | Value |
|---|---|
| `domain` | The capability or domain |
| `stage` | `preprocess`, `design-env`, `write-instruction`, `rubric-verifier`, `review-calibrate` or `judge` |
| `failure_symptoms` | Applicable tags, such as `high_fn_rigid_assert`, `leakage_or_shortcut` or `missing_coverage` |
| `top_k` | Defaults to 5 |

The YAML or JSON `results` list contains method cards with `work_id`, `kb`, `title`, `relevance_reason`, `actionable_pattern`, `pitfalls` and `source_path`.

For a local `AutoBench-Knowledge-Base` checkout, search the indexes first. Use `builder-kb/index/README.md` for synthesis and `judge-kb/index/README.md` for grading and calibration. Read only the most relevant notes in `notes/`, typically three to five.

## Apply the findings

Check recent papers and open implementations for practices relevant to the current problem. Use targeted web research directly if the KB is missing, unreachable or sparse. Record which sources informed the design and why. Never reuse or paraphrase evaluation questions, solutions or held-out instances.
