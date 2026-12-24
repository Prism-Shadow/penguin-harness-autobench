# AutoBench on PenguinHarness

AutoBench builds runnable Harbor benchmarks from source repositories, development traces and other approved material. The AutoBench Super Agent coordinates both generation and independent evaluation. It can also evaluate a Harbor task set built by another generator.

![AutoBench design and evaluation](docs/assets/architecture.svg)

## Generate a benchmark

Load `autobench-super` in Penguin Harness. Describe the capability you want to measure, the available material, target size and budget. For generation alone, ask for the published tasks and calibration logs. For an end-to-end run, include the evaluation goal and the number of evolution rounds.

You can supply a fixed collection, invite the miner to supplement it with public sources, or just describe the capability and let it find suitable raw material. Source discovery is separate from researching synthesis methods.

| Skill | Responsibility |
|---|---|
| [autobench-super](skills/autobench-super/SKILL.md) | Manages versions, access, isolation and publication, then schedules reviews and collects results |
| [autobench-meta](skills/autobench-meta/SKILL.md) | Designs the synthesis process and improves it in later rounds using released reports and traces |
| [autobench-pipeline](skills/autobench-pipeline/SKILL.md) | Mines tasks, prepares environments, writes instructions and graders, reviews and calibrates |

![Parallel task generation](docs/assets/pipeline-loop.svg)

The pipeline runs a pilot before expanding to parallel workers. Each task includes `instruction.md`, `task.toml`, `environment/Dockerfile`, `solution/solve.sh` and `tests/test.sh`. Keep hidden tests and solutions outside the solver image. Give grading a clean environment. Preserve unsuccessful attempts and infrastructure failures separately from scored submissions.

## Evaluate a frozen benchmark

![Registration, evaluation and reporting](docs/assets/judge-and-isolation.svg)

At evaluation time the same Super Agent reads the README and Skill in the [Benchmark Judge](https://github.com/Saigyouji-Yuyuko1000/benchmark-judge) repository. These define how to evaluate the benchmark. AutoBench includes no scoring implementation or Judge version lock. Synthesis can run without access to that repository.

The [Super Agent](skills/autobench-super/SKILL.md#3-coordinate-evaluation) assigns work to independent sessions, tracks progress and collects the report. If a run specifies a PR, branch or commit, it reads the Judge instructions at that revision. Otherwise it uses the default branch. It records the revision, archives the benchmark and gives Meta the released report, public execution traces and pipeline logs for the next round. For [existing benchmarks](skills/autobench-super/references/contracts.md#existing-benchmarks), it starts directly at evaluation.

The [round lifecycle](skills/autobench-super/references/state-machine.md) covers isolation, recovery, version comparisons and separate synthesis and evaluation costs.

## Develop and verify

Use Node.js 24 or later.

```sh
npm install
npm run build
npm test
```
