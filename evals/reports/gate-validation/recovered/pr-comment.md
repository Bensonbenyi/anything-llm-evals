<!-- rag-eval-gate -->
**RAG Eval quick gate** ｜ run: 本地验证（与 .github/workflows/rag-eval.yaml 评论生成逻辑一致）

# RAG Eval Gate — quick

> 结论：**PASS ✅** ｜ 基线：`baseline-20261218-refusal-v2-quick` ｜ 本次 run：`gate-validation-recovered` ｜ 生成时间：2026-12-19T03:43:36.931Z

- 硬门槛失败项：0 ｜ WARN：3 ｜ 展示项：13

## 硬错误 / error 统计

- 基线 error 题：无；本次 error 题：无；新增：无
- error_rate：基线 0 → 当前 0；judge_error：基线 0 → 当前 0

## 关键指标 diff

| 指标 | 层 | 门槛 | 基线 | 当前 | Δ | 配对95%CI | ε | 判定 | 说明 |
|---|---|---|---:|---:|---:|---|---:|---|---|
| Hit@k (retrieval_hit_at_k) | L1 检索 | 硬门槛 | 0.4444 | 0.4444 | 0 | [0, 0] | 0.03 | ok |  |
| Recall@k (retrieval_recall_at_k) | L1 检索 | 硬门槛 | 0.3333 | 0.3333 | 0 | [0, 0] | 0.03 | ok |  |
| Precision@k (retrieval_precision_at_k) | L1 检索 | 硬门槛 | 0.1806 | 0.1806 | 0 | [0, 0] | 0.03 | ok |  |
| MRR (retrieval_mrr) | L1 检索 | 硬门槛 | 0.3426 | 0.3426 | 0 | [0, 0] | 0.03 | ok |  |
| nDCG@k (retrieval_ndcg_at_k) | L1 检索 | 硬门槛 | 0.3019 | 0.3019 | 0 | [0, 0] | 0.03 | ok |  |
| MAP@k (retrieval_map_at_k) | L1 检索 | 硬门槛 | 0.2577 | 0.2577 | 0 | [0, 0] | 0.03 | ok |  |
| 候选召回@limit (retrieval_candidate_recall_at_limit) | L1 检索 | 硬门槛 | 0.3333 | 0.3333 | 0 | [0, 0] | 0.03 | ok |  |
| 空召回率 (retrieval_empty_recall_rate) | L1 检索 | 硬门槛 | 0.5556 | 0.5556 | 0 | [0, 0] | 0.03 | ok |  |
| Context Hit (context_hit) | L2 上下文 | 硬门槛 | 0.4444 | 0.4444 | 0 | [0, 0] | 0.03 | ok |  |
| 引用落在上下文比例 (citation_in_context_rate) | L2 确定性引用 | 硬门槛 | 1 | 1 | 0 | [0, 0] | 0.03 | ok |  |
| 引用命中 gold 精度 (citation_gold_precision) | L2 确定性引用 | 硬门槛 | 0.1806 | 0.1806 | 0 | [0, 0] | 0.03 | ok |  |
| Context Recall (context_recall) | L2 上下文(judge) | 仅展示 | 0.7593 | — | — | — | 0.03 | info | 基线或本次缺少该指标数据 |
| Context Precision (context_precision) | L2 上下文(judge) | 仅展示 | 0.7778 | — | — | — | 0.03 | info | 基线或本次缺少该指标数据 |
| Faithfulness (faithfulness) | L3 生成(judge) | 仅展示 | 0.85 | — | — | — | 0.03 | info | 基线或本次缺少该指标数据 |
| Answer Relevance (answer_relevance) | L3 生成(judge) | 仅展示 | 0.815 | — | — | — | 0.03 | info | 基线或本次缺少该指标数据 |
| Correctness (correctness) | L3 生成(judge) | 仅展示 | 0.79 | — | — | — | 0.03 | info | 基线或本次缺少该指标数据 |
| Key Fact Coverage (key_fact_coverage) | L3 生成(judge) | 仅展示 | 0.8 | — | — | — | 0.03 | info | 基线或本次缺少该指标数据 |
| Citation Precision (citation_precision) | L3 生成(judge) | 仅展示 | 0.7361 | — | — | — | 0.03 | info | 基线或本次缺少该指标数据 |
| Citation Recall (citation_recall) | L3 生成(judge) | 仅展示 | 0.7593 | — | — | — | 0.03 | info | 基线或本次缺少该指标数据 |
| Success Rate (success_rate) | L5 端到端 | 仅展示 | 0.75 | — | — | — | 0.03 | info | 基线或本次缺少该指标数据 |
| Success Score (success_score) | L5 端到端 | 仅展示 | 0.805 | — | — | — | 0.03 | info | 基线或本次缺少该指标数据 |
| 拒答正确率 (refusal_accuracy) | L3 拒答 | 仅展示 | 1 | 1 | 0 | [0, 0] | 0.05 | info |  |
| 误答率 (false_answer_rate) | L3 拒答 | 仅展示 | 0 | 0 | 0 | [0, 0] | 0.05 | info |  |
| 过度拒答率 (over_refusal_rate) | L3 拒答 | 仅展示 | 0.1667 | 0.2222 | +0.0556 | [0, 0.1667] | 0.05 | info | 超过容差（非硬门槛，仅展示） |
| e2e_ms P95 (perf.e2e_ms.p95) | L4 性能 | 仅展示 | 22131.9 | 27333.1 | +5201.25 | — | 15% | warn | P95 变慢超过 15%，仅记录 WARN |
| ttft_ms P95 (perf.ttft_ms.p95) | L4 性能 | 仅展示 | 35.25 | 41.4 | +6.15 | — | 15% | warn | P95 变慢超过 15%，仅记录 WARN |
| wall_ttft_ms P95 (perf.wall_ttft_ms.p95) | L4 性能 | 仅展示 | 1559 | 1149.1 | -409.9 | — | 15% | ok | 性能类指标仅记录 |
| similarity_search_ms P95 (perf.similarity_search_ms.p95) | L4 性能 | 仅展示 | 230.9 | 106.3 | -124.6 | — | 15% | ok | 性能类指标仅记录 |
| llm_generate_ms P95 (perf.llm_generate_ms.p95) | L4 性能 | 仅展示 | 21785.6 | 27159.2 | +5373.6 | — | 15% | warn | P95 变慢超过 15%，仅记录 WARN |
| 平均 total tokens (perf.mean_total_tokens) | L4 成本 | 仅展示 | 2101.1 | 2119.8 | +18.65 | — | 15% | ok | token/成本类指标仅记录 |

## WARN（不阻断）

- [overall] e2e_ms P95 (perf.e2e_ms.p95)：基线 22131.9 → 当前 27333.1，Δ=+5201.25（P95 变慢超过 15%，仅记录 WARN）
- [overall] ttft_ms P95 (perf.ttft_ms.p95)：基线 35.25 → 当前 41.4，Δ=+6.15（P95 变慢超过 15%，仅记录 WARN）
- [overall] llm_generate_ms P95 (perf.llm_generate_ms.p95)：基线 21785.6 → 当前 27159.2，Δ=+5373.6（P95 变慢超过 15%，仅记录 WARN）

## 参考信息（非硬门槛）

- [overall] Context Recall (context_recall)：基线 0.7593 → 当前 —，Δ=—（基线或本次缺少该指标数据）
- [overall] Context Precision (context_precision)：基线 0.7778 → 当前 —，Δ=—（基线或本次缺少该指标数据）
- [overall] Faithfulness (faithfulness)：基线 0.85 → 当前 —，Δ=—（基线或本次缺少该指标数据）
- [overall] Answer Relevance (answer_relevance)：基线 0.815 → 当前 —，Δ=—（基线或本次缺少该指标数据）
- [overall] Correctness (correctness)：基线 0.79 → 当前 —，Δ=—（基线或本次缺少该指标数据）
- [overall] Key Fact Coverage (key_fact_coverage)：基线 0.8 → 当前 —，Δ=—（基线或本次缺少该指标数据）
- [overall] Citation Precision (citation_precision)：基线 0.7361 → 当前 —，Δ=—（基线或本次缺少该指标数据）
- [overall] Citation Recall (citation_recall)：基线 0.7593 → 当前 —，Δ=—（基线或本次缺少该指标数据）
- [overall] Success Rate (success_rate)：基线 0.75 → 当前 —，Δ=—（基线或本次缺少该指标数据）
- [overall] Success Score (success_score)：基线 0.805 → 当前 —，Δ=—（基线或本次缺少该指标数据）
- [overall] 拒答正确率 (refusal_accuracy)：基线 1 → 当前 1，Δ=0
- [overall] 误答率 (false_answer_rate)：基线 0 → 当前 0，Δ=0
- [overall] 过度拒答率 (over_refusal_rate)：基线 0.1667 → 当前 0.2222，Δ=+0.0556（超过容差（非硬门槛，仅展示））

## 切片视图（按题型；n<30 仅 WARN）

| 题型 | 基线 n | 当前 n | 发现 |
|---|---:|---:|---|
| T1 | 3 | 3 | 无 |
| T2 | 3 | 3 | 无 |
| T3 | 2 | 2 | 无 |
| T4 | 2 | 2 | 无 |
| T5 | 2 | 2 | 无 |
| T6 | 2 | 2 | 无 |
| T7 | 2 | 2 | 无 |
| T8 | 2 | 2 | 无 |
| T9 | 2 | 2 | 无 |

