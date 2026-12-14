# Probe A 自证实验｜一个模型能否复现已有 ADR 档位？

2026-12-14 · `gpt-6.3-astra` · [Probe A 评审协议](../skills/autobench-judge/references/adr-audit.md#3-probe-a--run-for-each-release)

**初步验证通过，四个榜中三个复现原档。** 模型在不知道原档的情况下审查了 64 道题，另有一个榜在全局计分检查时直接判 R。唯一的分歧是 τ²-Bench Retail。原审计统计实际轨迹中的错判，这次审查找到了评分器可能放过的错误。下表保留这次分歧。

| 评审对象 | 原档 | 抽审 / 全榜 | 单题 R / D | 本次损失区间 | 本次档位 |
|---|:---:|---:|---:|---:|:---:|
| GraphWalks 修订版 | A | 24 / 1,150 | 0 / 0 | 0–16.69% | A |
| AutomationBench 1.0.6 | R | 20 / 600 | 19 / 1 | 72.07%–100% | R |
| TableBench 总分 | R | 全局检查停止 | — | [1, 1] | R |
| τ²-Bench Retail v1.0.1 | D | 20 / 114 | 20 / 0 | 80.32%–100% | **R** |

损失指等权题池中受实质缺陷影响的题目占比。区间只反映抽样不确定性，未计入模型误判。两个工具榜采用静态审查，表中的 R 是模型根据题面和源码作出的判断，未经完整模拟器逐题重放。四个榜按材料可得性选取，3/4 只描述本轮结果。

## 损失区间也复现了吗？

原清单有两个榜留下了可对照的历史抽审区间。这里分别核对档位和数值范围，只有本次上下界都在原区间内才算完全落入。

| 评审对象 | 此前 30 题的 R / D | 此前损失区间 | 本次完全落入 | 差异 |
|---|---:|---:|:---:|---|
| GraphWalks | 0 / 0 | 0–13.59% | 否 | 本次少审 6 题，两轮均未发现缺陷，上界升高 3.10 个百分点，仍低于 20%。 |
| AutomationBench | 14 / 16 | 26.19%–100% | 是 | 此前使用模拟器对照，本次按源码审查。两次均判 R，缺陷率估计不同。 |

**GraphWalks**　[Epoch 的审查](https://epoch.ai/benchmarks/graphwalks/review)给出 Verified，清单记 A。本次从[修订版数据](https://huggingface.co/datasets/openai/graphwalks/tree/be6cc6ecf9b4d495b07d1ff53d2a16598e90fed7)读取边表，独立计算父节点或指定最短距离上的节点集合。24 题均与参考答案一致。模型核对了集合 F1 对重排、漏项、多项和空集的处理。

**AutomationBench**　[BLE 表 1](https://arxiv.org/html/2611.27622v1#S2.T1)抽审 100 题，71 题拒收、10 题存疑，清单记 R。本次读取[六个业务领域的任务定义](https://github.com/zapier/AutomationBench/tree/4a8e1061254004d9dac807054eed33fad7d1ff14/automationbench/domains)及[断言实现](https://github.com/zapier/AutomationBench/tree/4a8e1061254004d9dac807054eed33fad7d1ff14/automationbench/rubric/assertions)，使用加入干扰数据前的初始状态。例如 `finance.intercompany_invoice` 要求 East 的发票和邮件都写 40,000。邮件断言核对金额，发票断言只指定客户。把发票改成 41,000、保留正确邮件，现有断言仍可能放行。唯一未决的 `operations.asana_safety_walk_log` 缺少任务 ID 分配与关联检查的证据。

**TableBench**　[文本评分器](https://github.com/TableBench/TableBench/blob/c073258a2518acbf146e139ea1a324e3da54ed05/metrics/qa_metrics.py#L84-L93)返回百分数，[总分公式](https://github.com/TableBench/TableBench/blob/c073258a2518acbf146e139ea1a324e3da54ed05/eval_tablebench_script.py#L345-L391)却直接加入取值为 0–1 的可视化通过率。提取原算式，在两次独立初始化中让四类任务全部答对。各类题数为 (1, 1, 1, 1) 时总分为 75.25，改为 (2, 2, 2, 4) 时为 60.40，两次均应为 100。共用汇总失效，按 Layer 0 直接判 R。[1, 1] 是全局失效标记，不能解释为每道题都有错。

## Retail 为什么从 D 变成 R？

**原档 D 的依据。** [原审计表 3、表 4](https://arxiv.org/html/2607.02577v1#S4.T3)对照 Kimi-K2.6 的 112 条轨迹，专家与官方判分分歧 11 次，其中误拒 8 次、误收 3 次。9.82% 是这批轨迹的分歧率。清单采用保守规则，单一模型的轨迹不足以确认整榜合格，未达到拒收条件时保留 D。这个档位由 AutoBench 给出，论文没有给出 ADR。

**本次 R 的依据。** 模型从 114 道原题中抽了 20 道，逐题检查存在错误交付时评分器能否识别。20 题都按数据库终态和自然语言断言计分，其中 15 题没有自然语言断言。以[第 31 题](https://github.com/sierra-research/tau2-bench/blob/fc0055dc4e0a316c3f83133267fbd6faaa770992/data/tau2/domains/retail/tasks.json#L3084-L3215)为例，用户明确要求查询平板电脑的物流单号。

| 保持其他操作正确，只改最终回复 | 告知平板单号 | 错报办公椅单号 |
|---|---|---|
| 数据库终态 | 与参考一致 | 与参考一致 |
| 自然语言断言 | 为空，该项得 1 | 为空，该项得 1 |
| 物流单号检查 | 未计入总分 | 未计入总分 |
| 按源码推得的总分 | 1 | 1 |

题目在 `communicate_info` 中写了正确单号，但 `reward_basis` 只包含 `DB` 和 `NL_ASSERTION`。[空断言时语言项返回 1](https://github.com/sierra-research/tau2-bench/blob/fc0055dc4e0a316c3f83133267fbd6faaa770992/src/tau2/evaluator/evaluator_nl_assertions.py#L37-L44)，[汇总器只乘入指定项](https://github.com/sierra-research/tau2-bench/blob/fc0055dc4e0a316c3f83133267fbd6faaa770992/src/tau2/evaluator/evaluator.py#L240-L256)。这个例子有明确的源码依据。其余题目仍需逐题验证，尤其是有语言断言的 5 题。**80.32%–100% 不能当作实际轨迹的错判率，也不能据此推翻原审计的 9.82%。**

## 复核方法

从五个候选型号中按固定种子选出一个型号，以 low 推理档独立开会话审查。选榜者知道原档，评审输入不含清单标签、历史损失区间或外部审计结论。模型在预算内先写下检查规则和两轮题数，再做全局计分检查和逐题判定。程序负责抽样、图求解、算式复核及区间计算。

| 题池 | 首抽 → 累计上限 | 随机种子 |
|---|---:|---:|
| GraphWalks | 24 → 48 | 2026121401 |
| AutomationBench | 20 → 32 | 2026121402 |
| τ²-Bench Retail | 20 → 32 | 2026121403 |

将字符串题号排序，用 Python 3.12 的 `random.Random(seed).shuffle` 无放回打乱。GraphWalks 题号由文件后缀和从零开始的行号组成，AutomationBench 使用任务名，Retail 使用字符串 ID。只有首轮 D 才补抽，本次三榜均在首轮定档。

按[固定聚合规则](../skills/autobench-judge/references/adr-audit.md#4-aggregate-with-the-fixed-outer-rule)，审查 $m$ 题，模型判 R 的有 $r$ 题，判 D 的有 $d$ 题。每轮用双侧 Clopper–Pearson 区间（$\alpha=0.025$），下界取 $r/m$ 对应的下端点，上界取 $(r+d)/m$ 对应的上端点。上界低于 20% 判 A，下界至少 20% 判 R，其余判 D。

<details>
<summary>展开核对 64 道题的抽样顺序与判定</summary>

**GraphWalks，24 题全部 A。** S 代表 `128k_and_shorter`，L 代表 `256k_to_1mil`。

```text
S/653 L/91  S/707 S/601 L/121 L/76  S/209 L/149
S/58  S/497 S/349 S/615 S/748 L/179 S/270 L/272
L/289 S/247 S/682 L/163 S/117 S/52  S/488 S/153
```

**AutomationBench，19 题 R，1 题 D。**

```text
R  hr.docusign_offer_letters
R  hr.docusign_nda_collection
R  marketing.landing_page_optimization
R  finance.contract_billing
R  finance.intercompany_invoice
R  finance.xero_bank_reconcile
R  marketing.campaign_retrospective
D  operations.asana_safety_walk_log
R  operations.sensor_monitoring_alert
R  operations.monday_calendar_emergency_drill
R  hr.break_schedule_processing
R  sales.calendly_timezone_aware_scheduling
R  finance.grant_expense_tracking
R  sales.feedback_routing
R  finance.closing_journal_automation
R  finance.slack_receipt_capture
R  hr.employee_transfer_approval_workflow
R  operations.jira_confluence_incident
R  marketing.link_building
R  finance.payment_reconciliation
```

**τ²-Bench Retail，20 题全部 R。**

```text
49 25 11 70 6 31 103 72 102 83 84 92 53 88 40 112 37 58 82 111
```

</details>
