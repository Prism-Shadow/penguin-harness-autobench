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
 *     3. `autobench-judge`    — Self-contained fixed 3-ruler Harbor evaluation suite (brand-new Agent per run)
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
          "Native Harbor 1.0 benchmark synthesis and fixed multi-ruler evaluation plugin on PenguinHarness: Super Agent accepts any free-form user inputs and orchestrates workspaces, snapshots, and full Judge trace delivery; Meta Agent builds a flexible parallel-capable V0 pipeline and evolves V1+ specs via full Judge results & traces + AutoResearch KB + Web Search; and a fresh stateless Judge runs self-contained partial-order ([10%, 70%] band), RSI transfer, and Rubric audits.",
        descriptionZh:
          "由 Super Agent 做纯顶层总控的原生 Harbor 1.0 基准合成与评测插件：支持用户自由输入任意原始素材（Trace、论文、Benchmark、代码库等）；Meta Agent 负责建链与进化（V0 构建灵活可并行的初始流水线，V1+ 读取完整 Judge 结果与完整 Judge Trace 并结合外部 AutoResearch 知识库与互联网持续演化）；Super 每轮新开全新自研 Judge Agent 独立评估。",
        shortDescription:
          "Super-controlled flexible Harbor benchmark synthesis, fresh-instance fixed Judge & full-trace Meta evolution.",
        shortDescriptionZh:
          "Super 总控灵活可并行 Harbor 合成、固定 Judge 与全量 Trace 驱动的 Meta 进化。",
        category: "rsi",
        icon: "icon.svg",
        quickStart: {
          prompt:
            "Use the `autobench-super` Skill. Inspect the free-form inputs I provide (or in the current workspace) and check which models are actually connected in PenguinHarness (pausing to ask me only if fewer than 3 graded models are available), propose a flexible, parallel-capable V0 Harbor benchmark synthesis & fixed Judge evaluation plan, and wait for my go-ahead before launching.",
          promptZh:
            "使用 `autobench-super` Skill。读取我自由提供的任意输入素材并探查 PenguinHarness 实际已接入的模型（仅在可用分级模型不足 3 个时暂停找我补充或确认），先给出灵活可并行的 V0 Harbor 基准合成与固定 Judge 评测方案，等我确认后启动。",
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
        version: "2026.12.07.3",
        path: "hooks",
        pre_tool_use: [{ command: "guard-isolation.mjs", timeout: 10 }],
      },
    ],
  },
})
export class AutoBenchPlugin {}

export default { modules: [AutoBenchPlugin] } satisfies Plugin;
