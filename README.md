# AutoBench on PenguinHarness

AutoBench turns repositories, development traces and other authorized sources into runnable Harbor benchmarks. One Super Agent coordinates the run. Meta owns the synthesis method and directs revisions. Workers build the tasks. An external Judge can evaluate the frozen release.

![AutoBench responsibilities and two feedback paths](docs/assets/architecture.svg)

## Start a run

Load [autobench-super](skills/autobench-super/SKILL.md) in PenguinHarness. Describe the capability, sources, target size and budget. Choose the scope for this run.

| Goal | What to provide | What you get |
|---|---|---|
| Plan | A capability and constraints | Proposed workflow and cost estimate |
| Generate | Seed material or permission to discover sources | Harbor tasks, a runnable [Evaluation](skills/autobench-pipeline/references/00-global-rules.md#evaluation) command and separate calibration results |
| Evaluate | An existing frozen benchmark and assessment scope | Independent report under the selected Judge revision |
| Generate and evaluate | Generation and assessment goals, plus the requested rounds | Versioned releases, reports and a comparison |

You can restrict mining to a fixed collection, supply links as starting points or authorize public discovery without seeds. Research into synthesis methods has a [separate setting](skills/autobench-super/references/contracts.md#run-configuration).

## Where to look

| Question | Start here |
|---|---|
| Who decides what to fix after review? | [Meta's decision table](skills/autobench-meta/SKILL.md#act-on-review-findings) |
| How do I run a task? | [Evaluation](skills/autobench-pipeline/references/00-global-rules.md#evaluation) · [Evaluation conditions](skills/autobench-super/references/contracts.md#evaluation-conditions) |
| How are tasks built? | [Pipeline stage index](skills/autobench-pipeline/SKILL.md#find-the-right-stage) · [Harbor task layout](skills/autobench-pipeline/references/00-global-rules.md#harbor-task) |
| How do we catch grading errors? | [Oracle and verifier](skills/autobench-pipeline/references/04-rubric-verifier.md) · [Independent review and calibration](skills/autobench-pipeline/references/05-review-calibrate.md) |
| Why did this particular task or round change? | [Run files and logs](skills/autobench-super/references/contracts.md#where-to-inspect-a-run) · [Revision policy](skills/autobench-meta/references/evolution-policy.md) |
| How do we isolate sessions and resume work? | [Round lifecycle](skills/autobench-super/references/state-machine.md) · [Workspace helper](skills/autobench-super/scripts/workspace-lifecycle.mjs) |

The plugin ships the starter spec. Each new project gets its own copy in `.autobench/spec/current/`. For a completed round, inspect its snapshot under `.autobench/archive/snapshots/`.

## Before publication

Super passes along limits the user specifies. During Auto Research, Meta studies representative tasks and decides which turn and time limits are appropriate. Meta records these choices in `evaluation/` and checks them on a pilot. Super uses the verified settings when preparing the Judge protocol.

Production trials, internal calibration and external Judge attempts all run the same command with the same per-attempt limits. Evaluation defines what counts as a turn, when the clock starts and what stops a run. The number of independent attempts can differ between calibration and Judge.

Workers test the command on the pilot. A fresh Reviewer checks each revision. Meta decides whether to repair a draft, change the method for a group of tasks or accept a documented limitation.

![Internal review and Meta's repair decisions](docs/assets/pipeline-loop.svg)

## After publication

The release pairs `harbor_tasks/` with the tested `evaluation/` directory. When requested, the [same Super Agent](skills/autobench-super/SKILL.md#3-coordinate-evaluation) schedules an independent review following [Benchmark Judge](https://github.com/Saigyouji-Yuyuko1000/benchmark-judge). Judge collects fresh attempts through the published entry point. Super checks the actual conditions before expanding the batch. Only authorized findings go back to Meta for the next round. The evaluated bundle remains frozen.

<details>
<summary>Evaluation, isolation and reporting</summary>

![Independent evaluation of a frozen release](docs/assets/judge-and-isolation.svg)

</details>

## Develop and verify

Use Node.js 24 or later.

```sh
npm install
npm run build
npm test
```
