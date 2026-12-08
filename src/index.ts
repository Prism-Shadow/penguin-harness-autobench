import { Component } from "@prismshadow/penguin-core/plugin";
import type { Plugin } from "@prismshadow/penguin-core/plugin";

/**
 * PenguinHarness AutoBench Plugin declaration (v0.2.0).
 * Data-only manifest compiled into `ifaces.json` via `penguin-gen-ifaces`.
 *
 * Control & Isolation Architecture (Zero Hardcoded Tool-Intercept Hooks):
 *   Super Agent (`autobench-super`) is the pure master orchestrator (free-form input intake,
 *   Docker/Harbor container & bind-mount isolation, spec snapshots, post-round SHA-256 integrity
 *   verification, full Judge trace delivery, and scoreboard curve tracking).
 *   It orchestrates:
 *     1. `autobench-meta`     — Pipeline architect & evolution engine: in V0 builds/runs a flexible,
 *                               parallel-capable Harbor synthesis pipeline; in V1+ reads full Judge
 *                               results & traces, queries AutoResearch KB + Web Search, evolves Spec & rebuilds
 *     2. `autobench-pipeline` — Editable Harbor 1.0 synthesis building blocks & validation/sanity scripts
 *     3. `autobench-judge`    — Self-contained fixed 3-ruler Harbor evaluation suite (brand-new isolated
 *                               Judge container/instance per round)
 */
@Component({
  contributes: {
    "PluginLibraryModule.cards": [
      {
        id: "autobench.card",
        title: "AutoBench Pipeline & Judge",
        titleZh: "AutoBench 自进化基准合成与评测套件",
        description:
          "Native Harbor 1.0 benchmark synthesis and fixed 3-ruler evaluation plugin on PenguinHarness: Super Agent accepts any free-form user inputs and enforces real OS-level isolation via Docker & Harbor containers (no brittle hardcoded hooks); Meta Agent builds a flexible parallel-capable V0 pipeline and evolves V1+ specs via full Judge results & traces + AutoResearch KB + Web Search; and a fresh isolated Judge runs self-contained partial-order ([10%, 70%] band), RSI transfer, and Rubric audits.",
        descriptionZh:
          "由 Super Agent 总控的原生 Harbor 1.0 基准合成与评测插件：支持自由输入任意素材（Trace、论文、Benchmark、代码库等），通过 Docker 与 Harbor 容器挂载实现物理隔离（无需硬编码工具拦截脚本）；Meta Agent 负责构建灵活可并行的 V0 流水线，并在 V1+ 读取完整 Judge 结果与完整 Judge Trace 结合外部 AutoResearch 知识库与互联网持续演化；每轮新开独立 Judge 做三维评估。",
        shortDescription:
          "Docker/Harbor-isolated flexible Harbor synthesis, fresh-instance fixed Judge & full-trace Meta evolution.",
        shortDescriptionZh:
          "Docker/Harbor 容器隔离的灵活并行基准合成、固定 Judge 与全量 Trace 驱动进化。",
        category: "rsi",
        icon: "icon.svg",
        quickStart: {
          prompt:
            "Use the `autobench-super` Skill. Inspect the free-form inputs I provide and check which models are actually connected in PenguinHarness (pausing to ask me only if fewer than 3 graded models are available), propose a flexible, parallel-capable V0 Harbor benchmark synthesis & Docker/Harbor-isolated Judge evaluation plan, and wait for my go-ahead before launching.",
          promptZh:
            "使用 `autobench-super` Skill。读取我自由提供的任意输入素材并探查 PenguinHarness 实际已接入的模型（仅在可用分级模型不足 3 个时暂停找我补充或确认），先给出灵活可并行、基于 Docker/Harbor 隔离的 V0 基准合成与固定 Judge 评测方案，等我确认后启动。",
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
  },
})
export class AutoBenchPlugin {}

export default { modules: [AutoBenchPlugin] } satisfies Plugin;
