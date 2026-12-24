# 04 · Establish the Oracle and grade the work

## Verify the Oracle

Write a reproducible `solution/solve.sh` using only solver-visible inputs. Never hardcode answers or read hidden files. Cross-check the result against source evidence or an independent method before treating it as correct.

## Define what earns credit

Check the meaning of the delivered result. Look for material contradictions, missing work or harmful side effects that a keyword check would miss. Accept equivalent solutions. If a check forces a solver to reproduce the Oracle's intermediate steps solely for grading convenience, redesign it.

Use deterministic checks for observable state and behavior where possible. For open-ended work, define specific criteria with positive and negative evidence. Require all essential conditions when an omission makes the result unusable. Where parts have independent value, partial credit can reflect that.

## Implement the verifier

Grade the submission as delivered. Keep test fixtures from overwriting the solver's work. Follow the [reward contract](00-global-rules.md#harbor-task) in `tests/test.sh`. Use `${VERIFIER_LOG_DIR:-/logs/verifier}` for local and container runs. Handle missing required work or a solver crash with a clean zero. Record infrastructure failures separately for diagnosis and rerun.
