# AutoBench

[English](../README.md)

AutoBench 是一个 [PenguinHarness](https://github.com/Prism-Shadow/penguin-harness) 插件，可以根据你的需求自动构建一套评测 AI Agent 的 Benchmark。你告诉它想测什么、可以用哪些材料，它就会从中挑选任务，为每道题构建答题环境和评分器，再让模型试做，检查题目能否测出你关心的能力。

每一版都交付一套 **Harbor 题库**和配套的 **Evaluation**。用 Evaluation 提供的命令和配置，就可以让不同模型在相同条件下答题。你还可以让 [Benchmark Judge](https://github.com/Saigyouji-Yuyuko1000/benchmark-judge) 独立评估题库质量。AutoBench 会根据评审结果改进下一版题目和出题方法。

## 可以用它做什么？

| 想测的能力 | 可以提供的材料 | 一道题的例子 |
|---|---|---|
| 软件维护 | 代码仓库、用户反馈和已合入的改动 | 用户保存了偏好设置，重启应用后却恢复了默认值。请修复这个问题。 |
| 表格分析 | 同时列出单季收入和年初至今累计收入的财报 | 公司今年第三季度的收入比去年同期增长了多少？ |

你可以限定只用给定的材料出题，也可以给几个参考链接，允许 Agent 自行寻找公开数据。即使出题材料限定在内部仓库，仍然可以让 Agent 查阅公开论文，研究同类 Benchmark 的设计。

## 如何开始

在 PenguinHarness 中启用 `@penguinharness/autobench`，选择 **AutoBench 基准合成与评审**，用自然语言向 [`autobench-super`](../skills/autobench-super/SKILL.md) 描述需求。

> 我想测一下 Agent 能不能在一个成熟项目里修好用户反馈的问题，同时保证相关功能还能正常使用。请只用我提供的仓库和历史 Issue 出 10 道题。第一版做完后，交给 Benchmark Judge 评审，再根据反馈改一版，看看两版的评审结果有什么变化。

你也可以先让 AutoBench 给出方案和费用估算，只生成题库，或直接评审一套[已有的 Benchmark](../skills/autobench-super/references/contracts.md#existing-benchmarks)。运行生成的任务需要准备 Docker，并在 PenguinHarness 中配置模型。只有委托外部评审时才需要访问 Benchmark Judge 仓库。

## 一套 Benchmark 是怎么做出来的？

**Super Agent** 负责统筹整个项目。它把需求交给 Meta Agent 设计出题方法，由 Meta Agent 安排 Worker 造题。题库发布后，Super Agent 可以安排独立评审。

![AutoBench 各角色的分工和反馈路径](assets/architecture.svg)

1. **研究同类工作，设计出题方法。** [Meta Agent](../skills/autobench-meta/SKILL.md#auto-research) 对照论文、公开样题和你提供的材料，研究同类题库怎样组织数据、出题时容易遇到什么问题、如何增加难度，以及题目与实际工作有多接近。它据此设计出题流程和 Evaluation。
2. **先做一道题。** [Worker](../skills/autobench-pipeline/SKILL.md) 准备答题环境、写题面、验证正确解、编写评分器。独立评审者检查题目，再让模型试做，观察模型靠什么拿到了分。
3. **批量造题。** Meta Agent 根据试做结果调整方法，Worker 再并行构建剩余题目。每道题都要经过独立审查和模型试做。Super Agent 把验证过的题库和 Evaluation 一起保存。
4. **独立评审并改进下一版。** 如果用户要求评审，Super Agent 会把这一版交给 Benchmark Judge。Meta Agent 根据反馈改进下一轮的出题方法，之前的版本保留供对照。

以保存偏好设置为例。有种修改能让界面立即显示新设置，重启后却依然丢失。如果这样的提交也拿了满分，说明评分器漏测了用户最在意的操作。Meta Agent 可以让 Worker 在测试里重新打开应用，核对设置是否还在，并排查其他同类题目。

## 最后会拿到什么？

第一版保存在 `.autobench/archive/published/v0/`，之后每一版都有独立目录。

| 产物 | 内容 |
|---|---|
| [`harbor_tasks/`](../skills/autobench-pipeline/references/00-global-rules.md#harbor-task) | 每道题的题面、任务配置、可复现的环境、经过验证的正确解（Oracle）和评分器 |
| [`evaluation/`](../skills/autobench-pipeline/references/00-global-rules.md#evaluation) | 运行题目需要的命令、配置和依赖 |
| [实验记录](../skills/autobench-super/references/contracts.md#where-to-inspect-a-run) | 设计依据、校准结果、费用，以及按需生成的评审报告和版本对比，单独保存在题库之外 |

造题期间的模型试做称为内部校准。内部校准和外部评审共用同一套 Evaluation。每次答题时，完整的 PenguinHarness 都在独立的 Docker 容器中运行。模型可以使用公开的题目材料，看不到正确解和隐藏测试。

## 进一步了解

- [三层规则与决策分工](assets/rule-layers.svg) · [同类 Benchmark 调研](../skills/autobench-meta/references/kb-query-protocol.md) · [版本迭代](../skills/autobench-meta/references/evolution-policy.md)
- [造题的五个步骤](../skills/autobench-pipeline/SKILL.md#find-the-right-stage) · [审查与校准](../skills/autobench-pipeline/references/05-review-calibrate.md) · [发布前如何返修](assets/pipeline-loop.svg)
- [项目配置](../skills/autobench-super/references/contracts.md) · [工作区和运行记录](../skills/autobench-super/references/state-machine.md) · [外部评审流程](assets/judge-and-isolation.svg)

## 本地开发

使用 Node.js 24 或更高版本构建并测试插件。

```sh
npm install
npm run build
npm test
```
