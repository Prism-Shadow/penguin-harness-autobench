import { Component } from "@prismshadow/penguin-core/plugin";
import type { Plugin } from "@prismshadow/penguin-core/plugin";

/**
 * PenguinHarness AutoBench Plugin declaration.
 * Data-only manifest compiled into `ifaces.json` via `penguin-gen-ifaces`.
 *
 * Control topology:
 *   Super Agent (`autobench-super`) is the pure master orchestrator (Seed intake, snapshots, Trace organization, Judge dispatch, curve tracking).
 *   It orchestrates:
 *     1. `autobench-meta`     — Pipeline architect & evolution engine: in V0 builds/runs `autobench-pipeline` directly; in V1+ reads organized Traces placed in its workspace, queries AutoResearch KB + Web Search, revises Textual Spec & rebuilds
 *     2. `autobench-pipeline` — Editable Harbor 1.0 synthesis spec & scripts driven by Meta Agent
 *     3. `autobench-judge`    — Self-contained fixed 4-ruler Harbor evaluation suite (brand-new Agent per run)
 *   Enforced at runtime by `hooks/guard-isolation.mjs` (`pre_tool_use`).
 */
@Component({
  contributes: {
    "PluginLibraryModule.cards": [
      {
        id: "autobench.card",
        title: "AutoBench Pipeline & Judge",
        titleZh: "AutoBench 自进化基准合成与评测套件",
        description:
          "Native Harbor 1.0 benchmark synthesis and fixed multi-ruler evaluation plugin on PenguinHarness: Super Agent orchestrates workspaces, snapshots, and trace delivery; Meta Agent builds V0 and evolves V1+ textual specs via AutoResearch KB and Web Search; and a fresh stateless Judge runs self-contained partial-order ([10%, 70%] band), RSI transfer, and Rubric audits.",
        descriptionZh:
          "由 Super Agent 做纯顶层总控的原生 Harbor 1.0 基准合成与评测插件：由 Meta Agent 统一负责建链与进化（V0 先按极简通用框架直接建链跑通，V1+ 读取工作区里整理好的全量 Trace 检索外部 AutoResearch 知识库与互联网改框重建），并由 Super 每轮新开全新自研 Judge Agent 独立评估。",
        shortDescription:
          "Super-controlled Harbor benchmark synthesis, fresh-instance fixed Judge & Meta KB evolution.",
        shortDescriptionZh:
          "Super 总控通用 Harbor 合成 Pipeline、固定 Judge 与 Meta 知识进化。",
        category: "rsi",
        icon: "icon.svg",
        quickStart: {
          prompt:
            "Use the `autobench-super` Skill. Inspect the seed data in the current Workspace and check which models are actually connected in PenguinHarness (pausing to ask me if key strong/weak evaluation tiers are missing), propose a V0 Harbor benchmark synthesis & fixed Judge evaluation plan for this domain, and wait for my go-ahead before launching.",
          promptZh:
            "使用 `autobench-super` Skill。先自动检查当前工作区里的任意 Seed 数据并探查 PenguinHarness 实际已接入的模型（如缺少强/弱偏序梯队模型则先暂停找我补充或确认），给出面向该领域的 V0 Harbor 基准合成与固定 Judge 评测方案，等我确认后启动。",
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
        id: "autobench.skill.judge",
        name: "autobench-judge",
        path: "skills/autobench-judge",
      },
      {
        id: "autobench.skill.meta",
        name: "autobench-meta",
        path: "skills/autobench-meta",
      },
    ],
    "PluginLibraryModule.hooks": [
      {
        id: "autobench.hooks",
        version: "2026.12.07.1",
        path: "hooks",
        pre_tool_use: [{ command: "guard-isolation.mjs", timeout: 10 }],
      },
    ],
  },
})
export class AutoBenchPlugin {}

export default { modules: [AutoBenchPlugin] } satisfies Plugin;
