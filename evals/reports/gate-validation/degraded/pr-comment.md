<!-- rag-eval-gate -->
**RAG Eval quick gate** ｜ run: 本地验证（与 .github/workflows/rag-eval.yaml 评论生成逻辑一致）

# RAG Eval Gate — quick

> 结论：**FAIL ❌** ｜ 基线：`baseline-20261218-refusal-v2-quick` ｜ 本次 run：`gate-validation-degraded` ｜ 生成时间：2026-12-19T03:38:06.198Z

- 硬门槛失败项：6 ｜ WARN：35 ｜ 展示项：13

## ❌ 失败项

| 范围 | 指标 | 层 | 基线 | 当前 | Δ | 配对95%CI | ε | 说明 |
|---|---|---|---:|---:|---:|---|---:|---|
| overall | Hit@k (retrieval_hit_at_k) | L1 检索 | 0.4444 | 0.2222 | -0.2222 | [-0.4444, -0.0556] | 0.03 | 变差超过容差且统计显著 |
| overall | Recall@k (retrieval_recall_at_k) | L1 检索 | 0.3333 | 0.1111 | -0.2222 | [-0.3889, -0.0741] | 0.03 | 变差超过容差且统计显著 |
| overall | nDCG@k (retrieval_ndcg_at_k) | L1 检索 | 0.3019 | 0.1116 | -0.1903 | [-0.3752, -0.0214] | 0.03 | 变差超过容差且统计显著 |
| overall | MAP@k (retrieval_map_at_k) | L1 检索 | 0.2577 | 0.0833 | -0.1744 | [-0.358, -0.0093] | 0.03 | 变差超过容差且统计显著 |
| overall | 空召回率 (retrieval_empty_recall_rate) | L1 检索 | 0.5556 | 0.7778 | +0.2222 | [0.0556, 0.4444] | 0.03 | 变差超过容差且统计显著 |
| overall | Context Hit (context_hit) | L2 上下文 | 0.4444 | 0.2222 | -0.2222 | [-0.4444, -0.0556] | 0.03 | 变差超过容差且统计显著 |

## 硬错误 / error 统计

- 基线 error 题：无；本次 error 题：无；新增：无
- error_rate：基线 0 → 当前 0；judge_error：基线 0 → 当前 0

## 关键指标 diff

| 指标 | 层 | 门槛 | 基线 | 当前 | Δ | 配对95%CI | ε | 判定 | 说明 |
|---|---|---|---:|---:|---:|---|---:|---|---|
| Hit@k (retrieval_hit_at_k) | L1 检索 | 硬门槛 | 0.4444 | 0.2222 | -0.2222 | [-0.4444, -0.0556] | 0.03 | fail | 变差超过容差且统计显著 |
| Recall@k (retrieval_recall_at_k) | L1 检索 | 硬门槛 | 0.3333 | 0.1111 | -0.2222 | [-0.3889, -0.0741] | 0.03 | fail | 变差超过容差且统计显著 |
| Precision@k (retrieval_precision_at_k) | L1 检索 | 硬门槛 | 0.1806 | 0.1389 | -0.0417 | [-0.1528, 0.0694] | 0.03 | ok | 变差超过容差但未达统计显著（双判据未同时满足） |
| MRR (retrieval_mrr) | L1 检索 | 硬门槛 | 0.3426 | 0.1667 | -0.1759 | [-0.4167, 0.0556] | 0.03 | ok | 变差超过容差但未达统计显著（双判据未同时满足） |
| nDCG@k (retrieval_ndcg_at_k) | L1 检索 | 硬门槛 | 0.3019 | 0.1116 | -0.1903 | [-0.3752, -0.0214] | 0.03 | fail | 变差超过容差且统计显著 |
| MAP@k (retrieval_map_at_k) | L1 检索 | 硬门槛 | 0.2577 | 0.0833 | -0.1744 | [-0.358, -0.0093] | 0.03 | fail | 变差超过容差且统计显著 |
| 候选召回@limit (retrieval_candidate_recall_at_limit) | L1 检索 | 硬门槛 | 0.3333 | 0.3333 | 0 | [0, 0] | 0.03 | ok |  |
| 空召回率 (retrieval_empty_recall_rate) | L1 检索 | 硬门槛 | 0.5556 | 0.7778 | +0.2222 | [0.0556, 0.4444] | 0.03 | fail | 变差超过容差且统计显著 |
| Context Hit (context_hit) | L2 上下文 | 硬门槛 | 0.4444 | 0.2222 | -0.2222 | [-0.4444, -0.0556] | 0.03 | fail | 变差超过容差且统计显著 |
| 引用落在上下文比例 (citation_in_context_rate) | L2 确定性引用 | 硬门槛 | 1 | 1 | 0 | [0, 0] | 0.03 | ok |  |
| 引用命中 gold 精度 (citation_gold_precision) | L2 确定性引用 | 硬门槛 | 0.1806 | 0.1389 | -0.0417 | [-0.1528, 0.0694] | 0.03 | ok | 变差超过容差但未达统计显著（双判据未同时满足） |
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
| 过度拒答率 (over_refusal_rate) | L3 拒答 | 仅展示 | 0.1667 | 0.3333 | +0.1667 | [0, 0.3333] | 0.05 | info | 超过容差（非硬门槛，仅展示） |
| e2e_ms P95 (perf.e2e_ms.p95) | L4 性能 | 仅展示 | 22131.9 | 26501.3 | +4369.45 | — | 15% | warn | P95 变慢超过 15%，仅记录 WARN |
| ttft_ms P95 (perf.ttft_ms.p95) | L4 性能 | 仅展示 | 35.25 | 24.05 | -11.2 | — | 15% | ok | 性能类指标仅记录 |
| wall_ttft_ms P95 (perf.wall_ttft_ms.p95) | L4 性能 | 仅展示 | 1559 | 1203.8 | -355.25 | — | 15% | ok | 性能类指标仅记录 |
| similarity_search_ms P95 (perf.similarity_search_ms.p95) | L4 性能 | 仅展示 | 230.9 | 84.7 | -146.2 | — | 15% | ok | 性能类指标仅记录 |
| llm_generate_ms P95 (perf.llm_generate_ms.p95) | L4 性能 | 仅展示 | 21785.6 | 26348.2 | +4562.55 | — | 15% | warn | P95 变慢超过 15%，仅记录 WARN |
| 平均 total tokens (perf.mean_total_tokens) | L4 成本 | 仅展示 | 2101.1 | 1572.1 | -529 | — | 15% | ok | token/成本类指标仅记录 |

## WARN（不阻断）

- [overall] e2e_ms P95 (perf.e2e_ms.p95)：基线 22131.9 → 当前 26501.3，Δ=+4369.45（P95 变慢超过 15%，仅记录 WARN）
- [overall] llm_generate_ms P95 (perf.llm_generate_ms.p95)：基线 21785.6 → 当前 26348.2，Δ=+4562.55（P95 变慢超过 15%，仅记录 WARN）
- [slice:T1] Hit@k (retrieval_hit_at_k)：基线 0.3333 → 当前 0，Δ=-0.3333（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T1] Recall@k (retrieval_recall_at_k)：基线 0.3333 → 当前 0，Δ=-0.3333（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T1] Precision@k (retrieval_precision_at_k)：基线 0.0833 → 当前 0，Δ=-0.0833（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T1] MRR (retrieval_mrr)：基线 0.3333 → 当前 0，Δ=-0.3333（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T1] nDCG@k (retrieval_ndcg_at_k)：基线 0.3333 → 当前 0，Δ=-0.3333（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T1] MAP@k (retrieval_map_at_k)：基线 0.3333 → 当前 0，Δ=-0.3333（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T1] 空召回率 (retrieval_empty_recall_rate)：基线 0.6667 → 当前 1，Δ=+0.3333（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T1] Context Hit (context_hit)：基线 0.3333 → 当前 0，Δ=-0.3333（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T1] 引用命中 gold 精度 (citation_gold_precision)：基线 0.0833 → 当前 0，Δ=-0.0833（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T2] Hit@k (retrieval_hit_at_k)：基线 0.6667 → 当前 0.3333，Δ=-0.3333（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T2] Recall@k (retrieval_recall_at_k)：基线 0.3333 → 当前 0.2222，Δ=-0.1111（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T2] MRR (retrieval_mrr)：基线 0.4444 → 当前 0.3333，Δ=-0.1111（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T2] nDCG@k (retrieval_ndcg_at_k)：基线 0.302 → 当前 0.2551，Δ=-0.0469（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T2] 空召回率 (retrieval_empty_recall_rate)：基线 0.3333 → 当前 0.6667，Δ=+0.3333（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T2] Context Hit (context_hit)：基线 0.6667 → 当前 0.3333，Δ=-0.3333（超出容差但配对样本 n=3 < 30，仅提示）
- [slice:T5] Hit@k (retrieval_hit_at_k)：基线 1 → 当前 0.5，Δ=-0.5（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T5] Recall@k (retrieval_recall_at_k)：基线 1 → 当前 0.25，Δ=-0.75（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T5] Precision@k (retrieval_precision_at_k)：基线 0.5 → 当前 0.25，Δ=-0.25（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T5] MRR (retrieval_mrr)：基线 1 → 当前 0.25，Δ=-0.75（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T5] nDCG@k (retrieval_ndcg_at_k)：基线 0.9386 → 当前 0.1934，Δ=-0.7452（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T5] MAP@k (retrieval_map_at_k)：基线 0.875 → 当前 0.125，Δ=-0.75（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T5] 空召回率 (retrieval_empty_recall_rate)：基线 0 → 当前 0.5，Δ=+0.5（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T5] Context Hit (context_hit)：基线 1 → 当前 0.5，Δ=-0.5（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T5] 引用命中 gold 精度 (citation_gold_precision)：基线 0.5 → 当前 0.25，Δ=-0.25（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T6] Hit@k (retrieval_hit_at_k)：基线 1 → 当前 0.5，Δ=-0.5（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T6] Recall@k (retrieval_recall_at_k)：基线 0.8333 → 当前 0.25，Δ=-0.5833（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T6] Precision@k (retrieval_precision_at_k)：基线 0.5 → 当前 0.25，Δ=-0.25（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T6] MRR (retrieval_mrr)：基线 0.75 → 当前 0.25，Δ=-0.5（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T6] nDCG@k (retrieval_ndcg_at_k)：基线 0.7081 → 当前 0.1934，Δ=-0.5147（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T6] MAP@k (retrieval_map_at_k)：基线 0.5833 → 当前 0.125，Δ=-0.4583（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T6] 空召回率 (retrieval_empty_recall_rate)：基线 0 → 当前 0.5，Δ=+0.5（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T6] Context Hit (context_hit)：基线 1 → 当前 0.5，Δ=-0.5（超出容差但配对样本 n=2 < 30，仅提示）
- [slice:T6] 引用命中 gold 精度 (citation_gold_precision)：基线 0.5 → 当前 0.25，Δ=-0.25（超出容差但配对样本 n=2 < 30，仅提示）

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
- [overall] 过度拒答率 (over_refusal_rate)：基线 0.1667 → 当前 0.3333，Δ=+0.1667（超过容差（非硬门槛，仅展示））

## 切片视图（按题型；n<30 仅 WARN）

| 题型 | 基线 n | 当前 n | 发现 |
|---|---:|---:|---|
| T1 | 3 | 3 | retrieval_hit_at_k=warn(-0.3333); retrieval_recall_at_k=warn(-0.3333); retrieval_precision_at_k=warn(-0.0833); retrieval_mrr=warn(-0.3333); retrieval_ndcg_at_k=warn(-0.3333); retrieval_map_at_k=warn(-0.3333); retrieval_empty_recall_rate=warn(+0.3333); context_hit=warn(-0.3333); citation_gold_precision=warn(-0.0833) |
| T2 | 3 | 3 | retrieval_hit_at_k=warn(-0.3333); retrieval_recall_at_k=warn(-0.1111); retrieval_mrr=warn(-0.1111); retrieval_ndcg_at_k=warn(-0.0469); retrieval_empty_recall_rate=warn(+0.3333); context_hit=warn(-0.3333) |
| T3 | 2 | 2 | 无 |
| T4 | 2 | 2 | 无 |
| T5 | 2 | 2 | retrieval_hit_at_k=warn(-0.5); retrieval_recall_at_k=warn(-0.75); retrieval_precision_at_k=warn(-0.25); retrieval_mrr=warn(-0.75); retrieval_ndcg_at_k=warn(-0.7452); retrieval_map_at_k=warn(-0.75); retrieval_empty_recall_rate=warn(+0.5); context_hit=warn(-0.5); citation_gold_precision=warn(-0.25) |
| T6 | 2 | 2 | retrieval_hit_at_k=warn(-0.5); retrieval_recall_at_k=warn(-0.5833); retrieval_precision_at_k=warn(-0.25); retrieval_mrr=warn(-0.5); retrieval_ndcg_at_k=warn(-0.5147); retrieval_map_at_k=warn(-0.4583); retrieval_empty_recall_rate=warn(+0.5); context_hit=warn(-0.5); citation_gold_precision=warn(-0.25) |
| T7 | 2 | 2 | 无 |
| T8 | 2 | 2 | 无 |
| T9 | 2 | 2 | 无 |

