# RAG Eval Gate — full

> 结论：**PASS ✅** ｜ 基线：`baseline-20261218-refusal-v2-full` ｜ 本次 run：`release-v0.2.0-8397739` ｜ 生成时间：2026-12-19T15:06:15.128Z

- 硬门槛失败项：0 ｜ WARN：17 ｜ 展示项：0

## 硬错误 / error 统计

- 基线 error 题：v3-t3-d2-0008；本次 error 题：无；新增：无
- error_rate：基线 0.0063 → 当前 0；judge_error：基线 0 → 当前 0

## 关键指标 diff

| 指标 | 层 | 门槛 | 基线 | 当前 | Δ | 配对95%CI | ε | 判定 | 说明 |
|---|---|---|---:|---:|---:|---|---:|---|---|
| Hit@k (retrieval_hit_at_k) | L1 检索 | 硬门槛 | 0.3916 | 0.3889 | -0.0027 | [0, 0] | 0.03 | ok |  |
| Recall@k (retrieval_recall_at_k) | L1 检索 | 硬门槛 | 0.284 | 0.2821 | -0.002 | [0, 0] | 0.03 | ok |  |
| Precision@k (retrieval_precision_at_k) | L1 检索 | 硬门槛 | 0.1154 | 0.1146 | -0.0008 | [0, 0] | 0.03 | ok |  |
| MRR (retrieval_mrr) | L1 检索 | 硬门槛 | 0.2937 | 0.2917 | -0.002 | [0, 0] | 0.03 | ok |  |
| nDCG@k (retrieval_ndcg_at_k) | L1 检索 | 硬门槛 | 0.2522 | 0.2505 | -0.0018 | [0, 0] | 0.03 | ok |  |
| MAP@k (retrieval_map_at_k) | L1 检索 | 硬门槛 | 0.2153 | 0.2138 | -0.0015 | [0, 0] | 0.03 | ok |  |
| 候选召回@limit (retrieval_candidate_recall_at_limit) | L1 检索 | 硬门槛 | 0.284 | 0.2821 | -0.002 | [0, 0] | 0.03 | ok |  |
| 空召回率 (retrieval_empty_recall_rate) | L1 检索 | 硬门槛 | 0.6084 | 0.6111 | +0.0027 | [0, 0] | 0.03 | ok |  |
| Context Hit (context_hit) | L2 上下文 | 硬门槛 | 0.3916 | 0.3889 | -0.0027 | [0, 0] | 0.03 | ok |  |
| 引用落在上下文比例 (citation_in_context_rate) | L2 确定性引用 | 硬门槛 | 1 | 1 | 0 | [0, 0] | 0.03 | ok |  |
| 引用命中 gold 精度 (citation_gold_precision) | L2 确定性引用 | 硬门槛 | 0.1154 | 0.1146 | -0.0008 | [0, 0] | 0.03 | ok |  |
| Context Recall (context_recall) | L2 上下文(judge) | 硬门槛 | 0.688 | 0.6737 | -0.0143 | [-0.0344, 0.0127] | 0.03 | ok |  |
| Context Precision (context_precision) | L2 上下文(judge) | 硬门槛 | 0.722 | 0.7251 | +0.0031 | [-0.0181, 0.0355] | 0.03 | ok |  |
| Faithfulness (faithfulness) | L3 生成(judge) | 硬门槛 | 0.7505 | 0.7416 | -0.009 | [-0.0338, 0.024] | 0.03 | ok |  |
| Answer Relevance (answer_relevance) | L3 生成(judge) | 硬门槛 | 0.7135 | 0.6944 | -0.0191 | [-0.0418, 0.0088] | 0.03 | ok |  |
| Correctness (correctness) | L3 生成(judge) | 硬门槛 | 0.6918 | 0.6675 | -0.0243 | [-0.0503, 0.0063] | 0.03 | ok |  |
| Key Fact Coverage (key_fact_coverage) | L3 生成(judge) | 硬门槛 | 0.7341 | 0.7269 | -0.0072 | [-0.0198, 0.0142] | 0.03 | ok |  |
| Citation Precision (citation_precision) | L3 生成(judge) | 硬门槛 | 0.676 | 0.651 | -0.0249 | [-0.0618, 0.0175] | 0.03 | ok |  |
| Citation Recall (citation_recall) | L3 生成(judge) | 硬门槛 | 0.6725 | 0.6374 | -0.0351 | [-0.0674, 0.0037] | 0.03 | ok | 变差超过容差但未达统计显著（双判据未同时满足） |
| Success Rate (success_rate) | L5 端到端 | 硬门槛 | 0.673 | 0.675 | +0.002 | [-0.0252, 0.0377] | 0.03 | ok |  |
| Success Score (success_score) | L5 端到端 | 硬门槛 | 0.715 | 0.6923 | -0.0226 | [-0.0459, 0.006] | 0.03 | ok |  |
| 拒答正确率 (refusal_accuracy) | L3 拒答 | 硬门槛 | 0.9375 | 0.9375 | 0 | [0, 0] | 0.05 | ok |  |
| 误答率 (false_answer_rate) | L3 拒答 | 硬门槛 | 0.0625 | 0.0625 | 0 | [0, 0] | 0.05 | ok |  |
| 过度拒答率 (over_refusal_rate) | L3 拒答 | 硬门槛 | 0.3007 | 0.3403 | +0.0396 | [-0.014, 0.0909] | 0.05 | ok |  |
| e2e_ms P95 (perf.e2e_ms.p95) | L4 性能 | 仅展示 | 49224.5 | 53308 | +4083.55 | — | 15% | ok | 性能类指标仅记录 |
| ttft_ms P95 (perf.ttft_ms.p95) | L4 性能 | 仅展示 | 42 | 39.1 | -2.9 | — | 15% | ok | 性能类指标仅记录 |
| wall_ttft_ms P95 (perf.wall_ttft_ms.p95) | L4 性能 | 仅展示 | 1446.5 | 1312.5 | -134 | — | 15% | ok | 性能类指标仅记录 |
| similarity_search_ms P95 (perf.similarity_search_ms.p95) | L4 性能 | 仅展示 | 262.1 | 156.2 | -105.9 | — | 15% | ok | 性能类指标仅记录 |
| llm_generate_ms P95 (perf.llm_generate_ms.p95) | L4 性能 | 仅展示 | 48970.7 | 53122.2 | +4151.55 | — | 15% | ok | 性能类指标仅记录 |
| 平均 total tokens (perf.mean_total_tokens) | L4 成本 | 仅展示 | 2446.3 | 2514.4 | +68.0919 | — | 15% | ok | token/成本类指标仅记录 |

## WARN（不阻断）

- [slice:T1] 过度拒答率 (over_refusal_rate)：基线 0.1111 → 当前 0.1667，Δ=+0.0556（超出容差但配对样本 n=18 < 30，仅提示）
- [slice:T4] Faithfulness (faithfulness)：基线 0.9333 → 当前 0.8667，Δ=-0.0667（超出容差但配对样本 n=15 < 30，仅提示）
- [slice:T4] Answer Relevance (answer_relevance)：基线 0.8333 → 当前 0.8，Δ=-0.0333（超出容差但配对样本 n=15 < 30，仅提示）
- [slice:T4] Citation Precision (citation_precision)：基线 0.8667 → 当前 0.8，Δ=-0.0667（超出容差但配对样本 n=15 < 30，仅提示）
- [slice:T4] Citation Recall (citation_recall)：基线 0.8267 → 当前 0.76，Δ=-0.0667（超出容差但配对样本 n=15 < 30，仅提示）
- [slice:T4] Success Score (success_score)：基线 0.862 → 当前 0.82，Δ=-0.042（超出容差但配对样本 n=15 < 30，仅提示）
- [slice:T5] 过度拒答率 (over_refusal_rate)：基线 0.1818 → 当前 0.2727，Δ=+0.0909（超出容差但配对样本 n=11 < 30，仅提示）
- [slice:T7] Correctness (correctness)：基线 1 → 当前 0.9375，Δ=-0.0625（超出容差但配对样本 n=16 < 30，仅提示）
- [slice:T7] Success Score (success_score)：基线 1 → 当前 0.9375，Δ=-0.0625（超出容差但配对样本 n=16 < 30，仅提示）
- [slice:T8] Context Recall (context_recall)：基线 0.7083 → 当前 0.6667，Δ=-0.0417（超出容差但配对样本 n=8 < 30，仅提示）
- [slice:T8] Citation Precision (citation_precision)：基线 0.75 → 当前 0.625，Δ=-0.125（超出容差但配对样本 n=8 < 30，仅提示）
- [slice:T8] Citation Recall (citation_recall)：基线 0.75 → 当前 0.625，Δ=-0.125（超出容差但配对样本 n=8 < 30，仅提示）
- [slice:T8] 过度拒答率 (over_refusal_rate)：基线 0.375 → 当前 0.5，Δ=+0.125（超出容差但配对样本 n=8 < 30，仅提示）
- [slice:T9] Correctness (correctness)：基线 0.875 → 当前 0.8，Δ=-0.075（超出容差但配对样本 n=8 < 30，仅提示）
- [slice:T9] Citation Precision (citation_precision)：基线 0.875 → 当前 0.8438，Δ=-0.0313（超出容差但配对样本 n=8 < 30，仅提示）
- [slice:T9] Success Score (success_score)：基线 0.875 → 当前 0.8362，Δ=-0.0387（超出容差但配对样本 n=8 < 30，仅提示）
- [slice:T9] 过度拒答率 (over_refusal_rate)：基线 0.125 → 当前 0.25，Δ=+0.125（超出容差但配对样本 n=8 < 30，仅提示）

## 切片视图（按题型；n<30 仅 WARN）

| 题型 | 基线 n | 当前 n | 发现 |
|---|---:|---:|---|
| T1 | 18 | 18 | over_refusal_rate=warn(+0.0556) |
| T2 | 27 | 27 | 无 |
| T3 | 40 | 40 | 无 |
| T4 | 15 | 15 | faithfulness=warn(-0.0667); answer_relevance=warn(-0.0333); citation_precision=warn(-0.0667); citation_recall=warn(-0.0667); success_score=warn(-0.042) |
| T5 | 11 | 11 | over_refusal_rate=warn(+0.0909) |
| T6 | 17 | 17 | 无 |
| T7 | 16 | 16 | correctness=warn(-0.0625); success_score=warn(-0.0625) |
| T8 | 8 | 8 | context_recall=warn(-0.0417); citation_precision=warn(-0.125); citation_recall=warn(-0.125); over_refusal_rate=warn(+0.125) |
| T9 | 8 | 8 | correctness=warn(-0.075); citation_precision=warn(-0.0313); success_score=warn(-0.0387); over_refusal_rate=warn(+0.125) |

