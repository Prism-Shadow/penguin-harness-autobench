# AutoBench on PenguinHarness

Describe the capability you want to measure and the material an agent may use. AutoBench designs a production pipeline, builds Harbor tasks and delivers a runnable **Evaluation** command. An independent [Benchmark Judge](https://github.com/Saigyouji-Yuyuko1000/benchmark-judge) can assess the release and inform the next round.

## Who decides what?

| Layer | Decisions | Where to look |
|---|---|---|
| **Global rules** | Every generated task has a verified Oracle, an independent review and a shared way to run it. Each attempt runs the full PenguinHarness solver inside a fresh Docker container. All models use `max` reasoning. | [00 · Global rules](skills/autobench-pipeline/references/00-global-rules.md) |
| **Project requirements** | The user sets the goal, permitted data, target size and any explicit constraints. Super records them and coordinates the run. | [Run configuration](skills/autobench-super/references/contracts.md#run-configuration) |
| **Auto Research** | Meta studies the material, adapts the five stages and designs how solvers will work. Workers test the method on a pilot. Meta revises it using the evidence. | [Meta's design](skills/autobench-meta/SKILL.md#auto-research) and [stages 01–05](skills/autobench-pipeline/SKILL.md#find-the-right-stage) |

**Who sets the time limit for one task?** If the user specifies one, Super passes it on. Otherwise Meta tries representative tasks and decides whether a limit serves the benchmark. Internal calibration and external Judge use the same tested settings.

![How global rules, project requirements and Auto Research determine solver limits](docs/assets/rule-layers.svg)

## Start a run

Load [autobench-super](skills/autobench-super/SKILL.md) in PenguinHarness. Supply a fixed collection, provide starting links or allow discovery of public sources. [Researching methods](skills/autobench-meta/references/kb-query-protocol.md) and collecting new task data have separate permissions.

| Goal | What to provide | What you get |
|---|---|---|
| Plan | A capability and constraints | Proposed workflow and cost estimate |
| Generate | Seed material or permission to discover sources | Harbor tasks, a runnable [Evaluation](skills/autobench-pipeline/references/00-global-rules.md#evaluation) command and separate calibration results |
| Evaluate | An existing frozen benchmark and assessment scope | Independent report under the selected Judge revision |
| Generate and evaluate | Generation and assessment goals, plus the requested rounds | Versioned releases, reports and a comparison |

## How one round works

![AutoBench responsibilities and two feedback paths](docs/assets/architecture.svg)

1. **Design.** Super records the project requirements. Meta samples the material and designs the tasks and [Evaluation](skills/autobench-meta/SKILL.md#design-evaluation) together.
2. **Build and calibrate.** Workers produce a pilot, check the [Oracle and verifier](skills/autobench-pipeline/references/04-rubric-verifier.md) and collect [independent review and trial results](skills/autobench-pipeline/references/05-review-calibrate.md). [Meta decides what to repair](skills/autobench-meta/SKILL.md#act-on-review-findings) before scaling up.
3. **Publish.** Super freezes the tested `harbor_tasks/` and `evaluation/` together. A generation-only run can finish here.
4. **Evaluate and revise.** When requested, Super checks the Judge pilot against calibration before starting the full assessment. Meta receives the approved findings for the next round.

**What stays comparable?** Meta can improve the tasks and production method between rounds. Super keeps the [evaluation conditions](skills/autobench-super/references/contracts.md#evaluation-conditions) and review assignments fixed for the comparison. If an improvement requires changing how solvers work, recalibrate and report those results separately.

<details>
<summary>Review, isolation and round history</summary>

![Internal review and Meta's repair decisions](docs/assets/pipeline-loop.svg)

![Independent evaluation of a frozen release](docs/assets/judge-and-isolation.svg)

[Run files and logs](skills/autobench-super/references/contracts.md#where-to-inspect-a-run) · [Revision policy](skills/autobench-meta/references/evolution-policy.md) · [Round lifecycle](skills/autobench-super/references/state-machine.md) · [Workspace helper](skills/autobench-super/scripts/workspace-lifecycle.mjs)

</details>

## Develop and verify

Use Node.js 24 or later.

```sh
npm install
npm run build
npm test
```
