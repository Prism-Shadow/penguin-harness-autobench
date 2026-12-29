# AutoBench

[简体中文](docs/README.zh.md)

AutoBench is a [PenguinHarness](https://github.com/Prism-Shadow/penguin-harness) plugin for building and improving benchmarks for AI agents. Describe the capability you want to measure and the sources AutoBench may use. It finds suitable tasks in those sources, builds an environment and grader for each one, and runs model trials to check what the tasks actually measure.

Each release pairs a **Harbor task collection** with **Evaluation**, the command and configuration for running it. You can also ask [Benchmark Judge](https://github.com/Saigyouji-Yuyuko1000/benchmark-judge) to assess the benchmark independently. AutoBench can use those findings to improve both the tasks and the way it creates them.

## What can you build?

| Capability | Source material | Example task |
|---|---|---|
| Software maintenance | A repository, issue reports and merged changes | Fix a settings bug so a user's saved preferences survive a restart. |
| Table analysis | Financial statements with both quarterly and year-to-date totals | How much did third-quarter revenue grow compared with the same quarter last year? |

You can supply a closed collection, suggest starting points or authorize a search for public data. AutoBench can study how other benchmarks work while drawing task data exclusively from your collection.

## Get started

Enable `@penguinharness/autobench` in PenguinHarness and select **AutoBench**. Describe your project to [`autobench-super`](skills/autobench-super/SKILL.md) in plain language.

> Build a 10-task benchmark to test whether an agent can fix bugs in an existing project without breaking related behavior. Use only the repository and issue history I provided. Have Benchmark Judge review the first release, then produce and assess one revision.

You can also ask for a plan and cost estimate, stop after generation, or submit an [existing benchmark](skills/autobench-super/references/contracts.md#existing-benchmarks) for review. To run generated tasks, prepare Docker and configure model access in PenguinHarness. Only external assessment requires access to the Benchmark Judge repository.

## How AutoBench works

The **Super Agent** coordinates the project from the initial request through each release. It delegates design to the Meta Agent, who directs the workers that build the tasks. Super also coordinates any independent assessment.

1. **Research and design.** The [Meta Agent](skills/autobench-meta/SKILL.md#auto-research) studies how comparable benchmarks organize data, handle construction challenges, vary difficulty and reflect real work. It uses the papers, public examples and a sample of your material to design the tasks and Evaluation together.
2. **Build and try one task.** [Pipeline workers](skills/autobench-pipeline/SKILL.md) prepare a workspace, write the request, verify a reference solution and test the grader. A fresh reviewer checks the task. Model trials show how agents actually approach it.
3. **Produce the collection.** Meta uses the pilot to refine the method. Workers build the remaining tasks in parallel. Each goes through independent review and model trials before Super saves the tasks and Evaluation together.
4. **Assess and improve.** When requested, Super arranges an independent assessment of the release. Meta uses the findings to revise the next version. Earlier releases remain available for comparison.

For example, a patch might update a preference on screen but lose it on restart. If that patch earns full credit, the test missed the behavior the user cares about. Meta can ask workers to reopen the application during verification and check other tasks that use the same test pattern.

## What you get

The first release lives in `.autobench/archive/published/v0/`. Each later round gets its own directory.

| Output | Contents |
|---|---|
| [`harbor_tasks/`](skills/autobench-pipeline/references/00-global-rules.md#harbor-task) | A request, task configuration, reproducible environment, verified solution (Oracle) and grader for each task |
| [`evaluation/`](skills/autobench-pipeline/references/00-global-rules.md#evaluation) | The tested command, settings and dependencies for running a model on the tasks |
| [Run records](skills/autobench-super/references/contracts.md#where-to-inspect-a-run) | Design decisions, calibration results, costs, optional Judge reports and version comparisons, stored separately from the release |

Internal model trials (calibration) and external assessment use the same Evaluation. Each attempt runs PenguinHarness inside a fresh Docker container with the public task materials. Solutions and grading tests stay out of the solver's workspace.

## Project guides

- [Researching benchmark designs](skills/autobench-meta/references/kb-query-protocol.md) · [Improving the next version](skills/autobench-meta/references/evolution-policy.md)
- [Task construction](skills/autobench-pipeline/SKILL.md#find-the-right-stage) · [Review and calibration](skills/autobench-pipeline/references/05-review-calibrate.md)
- [Project settings](skills/autobench-super/references/contracts.md) · [Workspaces and round history](skills/autobench-super/references/state-machine.md)

## Development

Use Node.js 24 or later to build and test the plugin.

```sh
npm install
npm run build
npm test
```
