# refusal-v2 升级与离线重算记录（2026-12-19）

> 阶段 06 前置准备：按 2026-12-19 决策将拒答评分器从 `refusal-v1`（全文关键词匹配）升级为 `refusal-v2`（按句判断拒答主体 + judge 兜底），
> 并用本地已存 `runs.jsonl` **离线重算**基线 200 题、鲁棒性 40 题与阶段 05 全部实验；**未重跑 RAG/生成，也未重新调用语义 judge**。
> 明细数据：[refusal-v2-recalc-summary.json](../artifacts/refusal-v2-recalc-summary.json)（本地 artifacts，gitignore）

## 1. 为什么要升版

`refusal-v1` 对整条回答做全文关键词匹配，只要任意一句命中“未提及 / 无法确认 / 没有说明”就判为拒答，导致：

- 基线 200 题中 65 条被判“过度拒答”，人工抽查 62/65 条回答正文其实给出了内容，只是结尾补了“资料未涉及某细节”的限定说明；
- 同一批 smoke 20 题两次独立运行，过度拒答率 6/18=0.333 vs 4/18=0.222，波动 0.11，是门禁容差 0.05 的两倍多；
- 阶段 05 实验 4（concise-prompt）过度拒答率 0.3077→0.4359 的“上升”主要来自结尾限定说明触发关键词，而非回答未作答。

## 2. 规则 v2 设计（[refusal.js](../evaluators/refusal.js)）

1. 预处理：去掉 `<think>`、礼貌前缀；按句号/问号/感叹号/换行拆句；匹配时忽略引号内原文。
2. 句子分角色：
   - **拒答句**：表达“资料没有 / 无法回答 / 查不到”等；
   - **限定说明句**：已作答后以“注/但/不过/需要说明/至于/若需”等开头的补充；
   - **实质作答句**：给出了实体、数字、日期、结论、步骤等内容（含拒答词的句子只有在去掉拒答短语后仍有较长且带数字/英文的内容时才算实质句）。
3. 判定：
   - 没有实质作答句、只有拒答/元陈述 → **拒答**；
   - 开头（实质作答出现之前）就是拒答句 → **拒答**（后面即使列出检索到的无关文档也仍算拒答）；
   - 先有实质作答，拒答/限定措辞只出现在限定说明句或结尾软限定句 → **正常作答**（限定说明句包括“注/但/不过/需要说明/至于/若需”等开头，以及括号内的“（说明：…）”“（注：…）”解释性补充，例如“（说明：初版口径未包含…收入）”）；
   - 只出现模糊措辞且无实质作答（如“我不太确定，建议您咨询客服”）→ `needs_judge_review`，交给 judge 兜底；
   - 空回答 / think 耗尽 → 由 harness 记为 `error`，不进拒答分母。
4. judge 兜底（[refusal-judge.js](../evaluators/refusal-judge.js) + [prompts/refusal-judge.v1.md](../evaluators/prompts/refusal-judge.v1.md)）：
   - 只在 `needs_judge_review` 时调用，输出严格 JSON `{is_refusal, has_substantive_answer, reason}`；
   - 结果通过 `applyJudgeDecision` 写回（`decision_by="judge"`），失败记 `judge_error` 并保持待定；
   - 待定记录不进入拒答率分子/分母，单独计入 `counts.needs_judge_review`。

## 3. 离线重算结果（全部 ok 记录 579 条，规则全部有确定结论，pending=0）

重算脚本：[recalc-refusal.js](../harness/recalc-refusal.js)。每条记录保留旧结果于 `refusal_v1` 字段，新结果写入 `refusal`。

### 3.1 基线 200 题（[baseline.json](../baselines/baseline.json)，snapshot_id 更新为 `baseline-20261218-refusal-v2`）

| 指标 | refusal-v1 | refusal-v2 | 变化 |
|---|---:|---:|---|
| 可回答题 | 183 | 183 | — |
| 过度拒答 | 65 | 51 | **-14** |
| 过度拒答率 | 0.3552 | **0.2787** | -0.0765 |
| 应拒答题 | 16 | 16 | — |
| 正确拒答 | 16 | 15 | -1 |
| 误答 | 0 | 1 | +1（`v3-t7-d2-0004`：编造 2026 版协议调整具体数值，结尾仅补一句限定语，v1 误判为正确拒答） |
| 拒答正确率 / 误答率 | 1 / 0 | 0.9375 / 0.0625 | — |

翻转明细：`over_refusal→answered` 20 题（正文作答+结尾限定说明/括号内“（说明：…）”解释性补充被误判，v2 纠正）；`answered→over_refusal` 6 题（开头即拒答/部分拒答，v1 漏判）；`correct_refusal→false_answer` 1 题；不可答题 `success` 同步翻转 1 题（即 `v3-t7-d2-0004`）。

### 3.2 切片基线与阶段 05 数据

| 数据集 | n(ok) | 过度拒答率（v1→v2；实验行为 v2 配对 baseline→variant） | 说明 |
|---|---:|---|---|
| 基线 formal-200 | 199 | 0.3552 → **0.2787**（51/183） | `baseline.json` |
| 基线 regression-smoke 20（quick 基线） | 20 | 0.3333 → **0.1667**（3/18） | [baseline-quick.json](../baselines/baseline-quick.json) |
| 基线 hidden 40 + regression-full 120（full 基线） | 159 | — → **0.3007**（43/143） | [baseline-full.json](../baselines/baseline-full.json)，含基线 1 条 error（在 regression-full 内、不在 smoke 内） |
| 鲁棒性 40 | 40 | 0.5000 → 0.5625（9/16） | `baseline-robustness.md` 已重生成 |
| 实验 1 rerank-on（Hidden 40） | 40 | 0.4359 vs 基线 0.3077 | 配对 p=0.2623，不显著 |
| 实验 2 topN-6 Hidden 确认 | 40 | 0.2308 vs 基线 0.3077 | 配对 p=0.3683，不显著 |
| 实验 3 rerank-opt-e1（Hidden 40） | 40 | 0.3333 vs rerank-on 0.4359 | 配对 p=0.2925，不显著 |
| 实验 4 concise-prompt（Hidden 40） | 40 | **0.3590** vs 基线 0.3077 | 配对 p=0.6291，不显著（v1 口径为 0.4359） |

阶段 05 报告与 `comparison.json` 已用 refusal-v2 重新生成（[p5-summary.md](p5-summary.md)、各实验报告）；质量/成本/检索结论不变，仅拒答相关数字更新。

## 4. 已知限制（如实记录）

- 规则仍基于启发式句子结构，不理解语义；“开头拒答但后面给了实质答案”会判为拒答（按部分拒答/过度拒答计），这类边界题目前没有进入 judge 兜底（存量 579 条中无一条触发 `needs_judge_review`）。
- judge 兜底 prompt `refusal-judge.v1` 尚未做校准集评估（待后续 judge 评估阶段补齐）；存量数据不需要它，因为规则已全部给出确定结论。
- 离线重算只更新拒答判定与依赖它的不可答题 `success`；语义 judge 分数保持冻结（未重新调用 judge）。
- 旧口径数字可从各记录 `refusal_v1` 字段与 `evals/artifacts/refusal-v2-recalc-summary.json` 追溯。

## 5. 复现命令

```bash
node evals/evaluators/self-test.js

# 离线重算（默认覆盖基线 200 / 鲁棒性 40 / repro-smoke / 阶段 05 全部 runs；可加 --dry-run 预览）
node evals/harness/recalc-refusal.js

# 刷新冻结基线快照与报告（复用 runs.jsonl，不重跑）
node evals/harness/run.js --suite formal-v3-formal-200 --variant baseline \
  --run-id p4-baseline-200-20261218 --out-dir evals/artifacts/p4/p4-baseline-200 \
  --reaggregate --baseline-snapshot-id baseline-20261218-refusal-v2 \
  --snapshot-out evals/baselines/baseline.json \
  --report-out evals/reports/baseline-formal-200.md

# 生成 quick / full 门禁基线切片
node evals/harness/build-suite-baselines.js

# 重新生成阶段 05 对比与报告
node evals/harness/compare-variants.js --baseline evals/artifacts/p4/p4-baseline-200/runs.jsonl --variant evals/artifacts/p5/exp1-rerank-on-hidden/runs.jsonl --baseline-label baseline --variant-label rerank-on --out evals/artifacts/p5/exp1-rerank-on-hidden/comparison.json --report evals/artifacts/p5/exp1-rerank-on-hidden/comparison.md
node evals/harness/compare-variants.js --baseline evals/artifacts/p4/p4-baseline-200/runs.jsonl --variant evals/artifacts/p5/exp2-topn-6-hidden/runs.jsonl --baseline-label baseline --variant-label topn-6 --out evals/artifacts/p5/exp2-topn-6-hidden/comparison.json --report evals/artifacts/p5/exp2-topn-6-hidden/comparison.md
node evals/harness/compare-variants.js --baseline evals/artifacts/p5/exp1-rerank-on-hidden/runs.jsonl --variant evals/artifacts/p5/exp3-code-opt-e1-hidden/runs.jsonl --baseline-label rerank-on --variant-label rerank-opt-e1 --out evals/artifacts/p5/exp3-code-opt-e1-hidden/comparison.json --report evals/artifacts/p5/exp3-code-opt-e1-hidden/comparison.md
node evals/harness/compare-variants.js --baseline evals/artifacts/p4/p4-baseline-200/runs.jsonl --variant evals/artifacts/p5/exp4-concise-prompt-hidden/runs.jsonl --baseline-label baseline --variant-label concise-prompt --out evals/artifacts/p5/exp4-concise-prompt-hidden/comparison.json --report evals/artifacts/p5/exp4-concise-prompt-hidden/comparison.md
python3 evals/harness/build_p5_reports.py
```

## 6. quick / full 基线切片说明

脚本：[build-suite-baselines.js](../harness/build-suite-baselines.js)

- `quick`（[baseline-quick.json](../baselines/baseline-quick.json)）= regression-smoke **20 题**，覆盖 8 领域与 T1–T9；20 题全部 ok、无 error；`judge_policy = deterministic_only`（PR 门禁只把确定性指标当硬门槛）。
- `full`（[baseline-full.json](../baselines/baseline-full.json)）= hidden 40 + regression-full 120 = **160 题**，159 ok + 1 error（`v3-t3-d2-0008`）；`judge_policy = full_judge_and_perf`，发版前全量回归用。
- 关系：`quick 20 ⊂ full 160 ⊂ formal-200 200`（Dev 40 只在 formal-200 里，用于调参，不进回归门禁）；切片从现有基线逐题记录按题号筛选后重聚合，绑定源基线 snapshot_id 与题号列表，不重新调用被测系统。
