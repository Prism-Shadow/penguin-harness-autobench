import { Component } from "@prismshadow/penguin-core/plugin";
import type { Plugin } from "@prismshadow/penguin-core/plugin";

// The coordinator follows the external Judge repository only at evaluation time.
@Component({
  contributes: {
    "PluginLibraryModule.cards": [
      {
        id: "autobench.card",
        title: "AutoBench",
        titleZh: "AutoBench 基准合成与评审",
        description:
          "The AutoBench Super Agent coordinates synthesis and calibration, then schedules independent reviews following the Benchmark Judge repository.",
        descriptionZh:
          "AutoBench 的 Super Agent 负责合成和校准 Harbor 题库。进入评审阶段后，它参考 Benchmark Judge 仓库的说明安排评审，跟进进度并汇总结果。",
        shortDescription: "Harbor benchmark synthesis with evaluation guided by Benchmark Judge.",
        shortDescriptionZh: "由 AutoBench 的 Super Agent 组织造题与独立评审。",
        category: "rsi",
        icon: "icon.svg",
        quickStart: {
          prompt:
            "Use the autobench-super skill to plan a Harbor benchmark from my inputs. Describe scope, isolation and cost. When evaluation is requested, have the same Super Agent schedule reviews following the benchmark-judge repository.",
          promptZh:
            "用 autobench-super 根据我提供的材料规划 Harbor 题库。先说明合成范围、隔离方式和预估开销。需要评审时，由同一个 Super Agent 参考 benchmark-judge 仓库安排评审。",
          skills: ["autobench-super"],
        },
      },
    ],
    "PluginLibraryModule.skills": [
      {
        id: "autobench.skill.super",
        name: "autobench-super",
        path: "skills/autobench-super",
      },
      {
        id: "autobench.skill.pipeline",
        name: "autobench-pipeline",
        path: "skills/autobench-pipeline",
      },
      {
        id: "autobench.skill.meta",
        name: "autobench-meta",
        path: "skills/autobench-meta",
      },
    ],
  },
})
export class AutoBenchPlugin {}

export default { modules: [AutoBenchPlugin] } satisfies Plugin;
