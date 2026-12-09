# AutoBench Judging Charter（评审总纲）

> **Immutable Principle**: This **Judging Charter (评审总纲)** defines the invariant top-level evaluation criteria, baseline weights, extensible slot rules, Multi-Agent review discipline, and sampling policy for `autobench-judge`. It stays fixed across all domains and rounds, governed strictly by clear text rules rather than rigid hardcoded scoring scripts.
>
> Before Round `V0` of an evolution run (`V0 → Vt`), Judge performs a one-time **Auto Research** step combining this Charter with `judge-kb/` (and optionally `atlas/`) to instantiate a domain-specific **Domain Protocol (`judge_protocol.md` / 场景评审细则)**, which is then frozen for the entire generation.

---

## 1. Core Evaluation Dimensions & Baseline Weights (No Extension Slots)

Top-level weighting is permanently fixed at **50% Empirical Execution (实跑检验) + 50% Agent Review**.

### Block 1 — Empirical Execution / 实跑检验 (50% of Total Score)

- **1.1 Partial Order / 偏序关系** *(60% within Block 1 / 30% of Total)*:
  - Strong models must significantly outperform weak models, without widespread cases of weaker models beating stronger models.
- **1.2 Difficulty & Saturation / 难度与饱和度** *(40% within Block 1 / 20% of Total)*:
  - Evaluated on the **clean subset after filtering out rejected bad tasks (`剔除坏题后的干净题集`)**, verifying that the strongest evaluated model is not saturated.
- **[Extensible Slot / 可扩展槽位]**:
  - Based on the characteristics of the target benchmark, Auto Research may add domain-specific empirical evaluation dimensions (e.g., RSI closed-loop transfer to a frozen Dev set, multi-turn stability, long-horizon reliability).

### Block 2 — Agent Review (50% of Total Score)

> **Execution Discipline**: Review **together with real model solving trajectories** from Block 1. Every reviewed task receives one of three verdicts: **`Pass` (`通过`)**, **`Doubtful` (`存疑`)**, or **`Reject` (`拒绝`)**.
>
> **Scoring Rule**: Score each reviewed task by the weighted Block 2 dimensions; any task given **`Reject` (`拒绝`)** (triggered by a hard red-line violation or a failed Gate Slot) scores **`0`**. The mean score across reviewed tasks is the Block 2 score.

- **2.1 Domain Authenticity / 领域真实性** *(20% within Block 2 / 10% of Total)*:
  - Derived from or faithfully reflecting real-world working scenario complexity; evaluates genuine capability rather than toy trivia, word games, or artificially forcing a single solution path.
- **2.2 Anti-Leakage & Isolation / 防泄漏与隔离** *(25% within Block 2 / 12.5% of Total — **Hard Red Line**)*:
  - **Static zero-spoiler**: Prompt and initial environment contain no answers, hints, or future data.
  - **Dynamic isolation**: At runtime, the evaluated agent cannot see tests or the reference solution, and cannot tamper with the grading channel.
- **2.3 Reference Solution & Environment Hygiene / 参考解与环境规范** *(20% within Block 2 / 10% of Total — **Hard Red Line**)*:
  - No-op baseline scores `0`; the reference solution legitimately solves the task and reliably achieves full score; the environment is reproducible and test scripts do not conflict with normal agent operations.
- **2.4 Verifier Soundness & Fairness / 判分器合理性** *(35% within Block 2 / 17.5% of Total — **Hard Red Line**)*:
  - **No False Negatives (不误杀好解)**: Grading criteria are 100% consistent with the prompt with zero hidden rules, accurate ground truth, and tolerance for valid equivalent implementations.
  - **No False Positives (不放水坏解)**: Verifies core outcomes and domain invariants so hardcoding, state tampering, or shortcuts must fail.
- **[Extensible Slot / 可扩展槽位]**:
  - Based on the characteristics of the target benchmark, Auto Research may add domain-specific audit/review checks (for example, on SWE-bench-style container tasks, running a **hack agent** to probe environment or verifier loopholes).

---

## 2. Extensible Slot Weight Allocation Rules

Whenever the Domain Protocol (`judge_protocol.md`) activates one or more extensible slots in Block 1 or Block 2, apply these three rules strictly:

1. **Top-Level 50 / 50 Locked (Block-Local Adjustment Only)**:
   - Adding slots in Block 1 adjusts weights **only inside Block 1** (leaving Block 2 untouched), and vice versa. The top-level split stays **50% Empirical Execution : 50% Agent Review**.
2. **Gate Slot vs. Scored Slot Split**:
   - **Gate Slot (门禁型槽位)** — for checks where passing is expected and failing is fatal (e.g., a **hack agent** probing environment vulnerabilities on SWE-bench):
     - **Weight = `0%`** (never dilutes existing core weights).
     - Any task that fails a Gate Slot is immediately marked **`Reject` (`拒绝`)** and scores **`0`**.
   - **Scored Slot (计分型槽位)** — for additional quantified capability dimensions (e.g., RSI transfer gain, suite diversity/coverage, multimodal fidelity):
     - Allocated weight inside its block according to Rule 3 below.
3. **30% Extension Cap + Proportional Core Scaling (for Scored Slots)**:
   - **Defaults**: If no explicit weight is declared, adding 1 Scored Slot defaults to **`20%`** within its block; adding 2 or more Scored Slots splits **`30%`** evenly among them.
   - **Anti-Dilution Cap**: Total Scored Slot weight inside any single block is capped at $W_{\text{ext}} = \min\left(\sum w_i,\ 30\%\right)$ (if declared weights exceed `30%`, scale all Scored Slots in that block proportionally down to sum to `30%`).
   - **Proportional Core Scaling**: All original core dimensions in that block scale uniformly by $(1 - W_{\text{ext}})$, preserving their exact relative ratios so core criteria always hold **$\ge 70\%$** of the block:
     $$\text{new core weight} = \text{baseline core weight} \times (1 - W_{\text{ext}})$$

---

## 3. Multi-Agent Parallel Review & Large-Dataset Sampling Policy

1. **Multi-Agent Parallel Review (Mandatory for Block 2)**:
   - Agent Review MUST NOT be performed by stuffing dozens or hundreds of tasks into a single context window for superficial batch rubber-stamping.
   - Judge MUST spawn **multiple parallel, independent Reviewer sub-agents (Multi-Agent)** sharded across disjoint batches of tasks (each sub-agent inspects both the static task files and the corresponding Block 1 solver trajectories for its assigned batch, produces per-task `Pass / Doubtful / Reject` verdicts, dimension scores, and concrete critiques), and then aggregates all worker findings into the final report.
   - For high-leverage disputed tasks (e.g., tasks where a strong model failed or a weak model beat a strong model), Reviewer sub-agents should prioritize trajectory-grounded root-cause diagnosis.
2. **Sampling Strategy for Large Datasets**:
   - **Small benchmarks** (e.g., $\le 30$–$50$ tasks): Evaluate and review **all tasks exhaustively** (100% coverage).
   - **Large benchmarks** (e.g., dozens to hundreds+ tasks): Adopt a **stratified sampling strategy** rather than forcing brute-force full-pool review or unsustainable full-pool rollouts:
     - Stratify across domain subdomains, task categories, or difficulty tiers so every major slice is represented;
     - For Block 2 Agent Review, **prioritize high-signal anomaly strata** (all-zero tasks, single-item model inversions, unexpected strong-model failures, and boundary passes) alongside a stratified random sample of passing tasks;
     - Transparently record total pool size (`total_tasks`), evaluated/reviewed sample size (`sampled_tasks`), and the exact sampling design (`sampling_strategy`) in `judge_protocol.md` and `judge_report.yaml`, and compute clean-subset saturation on the reviewed clean slice without extrapolating unverified claims.
