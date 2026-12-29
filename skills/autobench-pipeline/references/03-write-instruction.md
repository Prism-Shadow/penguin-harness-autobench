# 03 · Write the task

Describe the outcome a user needs, the constraints that matter and what to deliver in `instruction.md`. Use the language and level of detail natural to the task. A solver should be able to infer every graded requirement from the request and available materials.

## Check the level of detail

Explain what counts as a correct result without giving a step-by-step solution. Specify a method only when the task genuinely requires it. A list of required intermediate results can give away the method just as clearly as explicit instructions.

Would the user still ask for each deliverable if an expert reviewed the work directly? Remove requests added only to simplify grading. Read the instruction and workspace together and keep hidden tests private.

## Configure the task

Set the metadata and resources in `task.toml` using the [Harbor task contract](00-global-rules.md#harbor-task). Keep solver limits consistent with Meta's [Evaluation](00-global-rules.md#evaluation). Refer any missing or conflicting settings to Meta.
