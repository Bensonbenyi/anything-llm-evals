# 阶段 04/05 评测报告（formal-v3-regression-smoke / baseline）

> 生成时间：2026-12-19T03:43:36.824Z ｜ run_id：`gate-validation-recovered` ｜ suite：`quick` ｜ variant：`baseline`
> 语料：`corpus-full-v2-0dea63bde9bc` ｜ 题集：`formal-v3.0` / `qset-v3-formal-1` ｜ commit：`8de5ae5786f11535300a38760357ca2a89ebb78d`
> variant 版本：`baseline-v1` ｜ 冻结基线：默认 System Prompt，topN=4、similarityThreshold=0.25、vectorSearchMode=default ｜ System Prompt SHA-256：`214d8fc8e485812f9d0e7e7d0a05564e60328118b6ac87eafdd0af4c11d62ce2`

## 1. 运行概况

- 题量：20；成功（ok）：20；error：0（error_rate=0）
- judge 错误：0（judge_error_rate=0）；error 与 wrong 分开统计，error 不进入质量指标分母
- 生成模型：`glm-5.3-flash`（temperature=1.0）；judge：`未启用`（temperature=0）
- 配置：topN=4、similarityThreshold=0.25、vectorSearchMode=default、chunk=500/20

## 2. 五层指标总览（均值 + 95% bootstrap CI）

| 层 | 指标 | n | 均值 | 95% CI | 备注 |
|---|---|---:|---:|---|---|
| L1 检索 | hit_at_k | 18 | 0.4444 | [0.2222, 0.6667] | 样本量不足30，仅供参考 |
| L1 检索 | recall_at_k | 18 | 0.3333 | [0.1481, 0.537] | 样本量不足30，仅供参考 |
| L1 检索 | precision_at_k | 18 | 0.1806 | [0.0833, 0.2917] | 样本量不足30，仅供参考 |
| L1 检索 | mrr | 18 | 0.3426 | [0.1481, 0.5463] | 样本量不足30，仅供参考 |
| L1 检索 | ndcg_at_k | 18 | 0.3019 | [0.1279, 0.4791] | 样本量不足30，仅供参考 |
| L1 检索 | map_at_k | 18 | 0.2577 | [0.0988, 0.4275] | 样本量不足30，仅供参考 |
| L1 检索 | candidate_recall_at_limit | 18 | 0.3333 | [0.1481, 0.537] | 样本量不足30，仅供参考 |
| L1 检索 | empty_recall_rate | 18 | 0.5556 | [0.3333, 0.7778] | 样本量不足30，仅供参考 |
| L2 上下文 | context_hit | 18 | 0.4444 | [0.2222, 0.6667] | 样本量不足30，仅供参考 |
| L2 上下文 | context_precision (judge) | 0 | — | [—, —] |  |
| L2 上下文 | context_recall (judge) | 0 | — | [—, —] |  |
| L2 上下文 | backfill_pollution_rate | 0 | — | [—, —] |  |
| L3 生成 | faithfulness (judge) | 0 | — | [—, —] |  |
| L3 生成 | answer_relevance (judge) | 0 | — | [—, —] |  |
| L3 生成 | correctness (judge) | 0 | — | [—, —] |  |
| L3 生成 | key_fact_coverage | 0 | — | [—, —] |  |
| L3 生成 | citation_precision (judge) | 0 | — | [—, —] |  |
| L3 生成 | citation_recall (judge) | 0 | — | [—, —] |  |
| L3 生成 | exact_match (辅助) | 20 | 0 | [0, 0] | 样本量不足30，仅供参考 |
| L3 生成 | token_f1 (辅助) | 20 | 0.3426 | [0.2688, 0.4157] | 样本量不足30，仅供参考 |
| L5 端到端 | success_rate | 0 | — | [—, —] |  |
| L5 端到端 | success_score | 0 | — | [—, —] |  |

### 2.1 拒答三指标（必须同时报告）

- 应拒答题：2 题；正确拒答：2；误答：0
- 可回答题：18 题；过度拒答：4
- 拒答正确率：1 ｜ 误答率：0 ｜ 过度拒答率：0.2222

### 2.2 L4 性能与成本

| 指标 | n | mean | P50 | P95 | P99 |
|---|---:|---:|---:|---:|---:|
| e2e_ms | 20 | 11478.3 | 9624 | 27333.1 | 36880.2 |
| root_span_ms | 20 | 11459.5 | 9606.5 | 27314.5 | 36852.5 |
| embedding_query_ms | 20 | 24.6 | 21.5 | 39.8 | 51.1 |
| vector_search_ms | 20 | 36 | 33.5 | 67 | 67.8 |
| rerank_ms | 0 | — | — | — | — |
| similarity_search_ms | 20 | 63 | 57.5 | 106.3 | 110.9 |
| backfill_ms | 20 | 0 | 0 | 0 | 0 |
| assemble_ms | 20 | 28.9 | 26.5 | 50.4 | 56.5 |
| llm_generate_ms | 20 | 11343.3 | 9514.5 | 27159.2 | 36692.6 |
| ttft_ms | 20 | 28 | 28 | 41.4 | 47.5 |
| wall_ttft_ms | 20 | 912.3 | 874 | 1149.1 | 1196.2 |

- Token：prompt_total=26512，completion_total=15883，total=42395；均值 2119.8 tokens/题
- 金额成本：未配置 EVAL_PRICE_INPUT_PER_1M / EVAL_PRICE_OUTPUT_PER_1M；仅统计 token 成本口径

## 3. 切片视图（category × difficulty × chat_mode）

### 按题型（primary_task）

| 切片 | n | success_rate | correctness | faithfulness | recall@k | ndcg@k | 备注 |
|---|---:|---:|---:|---:|---:|---:|---|
| T1 | 3 | — | — | — | 0.3333 | 0.3333 | 样本量不足30，仅供参考 |
| T2 | 3 | — | — | — | 0.3333 | 0.302 | 样本量不足30，仅供参考 |
| T3 | 2 | — | — | — | 0.1667 | 0.1173 | 样本量不足30，仅供参考 |
| T4 | 2 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| T5 | 2 | — | — | — | 1 | 0.9386 | 样本量不足30，仅供参考 |
| T6 | 2 | — | — | — | 0.8333 | 0.7081 | 样本量不足30，仅供参考 |
| T7 | 2 | — | — | — | — | — | 样本量不足30，仅供参考 |
| T8 | 2 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| T9 | 2 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |

### 按领域（domain）

| 切片 | n | success_rate | correctness | faithfulness | recall@k | ndcg@k | 备注 |
|---|---:|---:|---:|---:|---:|---:|---|
| D1 | 3 | — | — | — | 0.3333 | 0.3333 | 样本量不足30，仅供参考 |
| D2 | 3 | — | — | — | 0.4444 | 0.4898 | 样本量不足30，仅供参考 |
| D3 | 2 | — | — | — | 0.6667 | 0.4367 | 样本量不足30，仅供参考 |
| D4 | 3 | — | — | — | 0.1111 | 0.0782 | 样本量不足30，仅供参考 |
| D5 | 2 | — | — | — | 0.8333 | 0.8213 | 样本量不足30，仅供参考 |
| D6 | 2 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| D7 | 2 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| D8 | 3 | — | — | — | 0.3333 | 0.217 | 样本量不足30，仅供参考 |

### 按难度

| 切片 | n | success_rate | correctness | faithfulness | recall@k | ndcg@k | 备注 |
|---|---:|---:|---:|---:|---:|---:|---|
| easy | 5 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| hard | 6 | — | — | — | 0.4444 | 0.3857 | 样本量不足30，仅供参考 |
| medium | 9 | — | — | — | 0.4167 | 0.39 | 样本量不足30，仅供参考 |

### 按 chat_mode

| 切片 | n | success_rate | correctness | faithfulness | recall@k | ndcg@k | 备注 |
|---|---:|---:|---:|---:|---:|---:|---|
| chat | 2 | — | — | — | 0.8333 | 0.7081 | 样本量不足30，仅供参考 |
| query | 18 | — | — | — | 0.2708 | 0.2511 | 样本量不足30，仅供参考 |

### 按格式

| 切片 | n | success_rate | correctness | faithfulness | recall@k | ndcg@k | 备注 |
|---|---:|---:|---:|---:|---:|---:|---|
| docx | 4 | — | — | — | — | 0.7645 | 样本量不足30，仅供参考 |
| md | 4 | — | — | — | — | 0 | 样本量不足30，仅供参考 |
| pdf | 8 | — | — | — | — | 0.3926 | 样本量不足30，仅供参考 |
| xlsx | 4 | — | — | — | — | 0 | 样本量不足30，仅供参考 |

### 按题型 × 难度 × chat_mode

| 切片 | n | success_rate | correctness | faithfulness | recall@k | ndcg@k | 备注 |
|---|---:|---:|---:|---:|---:|---:|---|
| T1|easy|query | 2 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| T1|medium|query | 1 | — | — | — | 1 | 1 | 样本量不足30，仅供参考 |
| T2|easy|query | 1 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| T2|hard|query | 1 | — | — | — | 0.6667 | 0.4367 | 样本量不足30，仅供参考 |
| T2|medium|query | 1 | — | — | — | 0.3333 | 0.4693 | 样本量不足30，仅供参考 |
| T3|hard|query | 1 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| T3|medium|query | 1 | — | — | — | 0.3333 | 0.2346 | 样本量不足30，仅供参考 |
| T4|easy|query | 1 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| T4|hard|query | 1 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| T5|hard|query | 2 | — | — | — | 1 | 0.9386 | 样本量不足30，仅供参考 |
| T6|medium|chat | 2 | — | — | — | 0.8333 | 0.7081 | 样本量不足30，仅供参考 |
| T7|easy|query | 1 | — | — | — | — | — | 样本量不足30，仅供参考 |
| T7|medium|query | 1 | — | — | — | — | — | 样本量不足30，仅供参考 |
| T8|medium|query | 2 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| T9|hard|query | 1 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |
| T9|medium|query | 1 | — | — | — | 0 | 0 | 样本量不足30，仅供参考 |

## 4. 失败样例清单（如实呈现，不挑成功题）

共 10 题触发至少一项失败/异常标记（error、正确性低、忠实度低、拒答错误、检索未命中、judge fail 等）。完整字段见 `failure-samples.json`。

| 题号 | 题型/领域/难度 | 失败类型 | 期望答案（截断） | 实际回答（截断） | traceId |
|---|---|---|---|---|---|
| v3-t1-d2-0007 | T1/D2/easy | retrieval_miss | 沈砚青的职务是云驰智算云计算有限公司法定代表人、总经理。 | 根据文档 d7-010.docx 的内容，沈砚清（您问题中写作“沈砚青”，文档中为“沈砚清”）的职务是**董事长兼总经理**。  他是该材料公司的负责人，在年报解读中指出：2024 年公司收入结构进一步均衡，隔膜涂层与回收业务占比上升，研发 | 5bd4997fb9b6a896c1903647e3ea9337 |
| v3-t1-d6-0024 | T1/D6/easy | over_refusal, retrieval_miss | NimbusLedger v2.0 Developer FAQ: Auth, Pagination, and Error Handling的文档版本是v2.0。 | 根据您提供的检索上下文，其中并未包含任何与 **NimbusLedger v2.0 Developer FAQ（Auth, Pagination, and Error Handling）** 相关的文档内容。  当前上下文仅包含以下四份文档 | 968a0ebcc73d8ce8bc94c1da0a7e24e3 |
| v3-t2-d1-0004 | T2/D1/easy | retrieval_miss | 倾斜后需要静置 2 小时。 | 根据《檀风 D3 相关条款》的说明，机器倾斜后需要**静置两小时**再通电使用。  这是为了保护压缩机——倾斜后机器内部的压缩机润滑油可能流动异常，静置一段时间可以让油回流到正常位置，避免损坏压缩机。这一点直接关系到使用安全与保修资格，建议 | e46123d2651cd2d1750acde851175e82 |
| v3-t3-d1-0004 | T3/D1/hard | over_refusal, retrieval_miss | 檀风 D3 整机保修期为 2 年（自购买之日起计算），换算为 24 个月；云驰智算与恒泰数科 2025 版主协议的协议期限为 24 个月。两者换算后均为 24 个月（2 年 × 12 个月/年 = 24 个月），因此檀风 D3 的整机保修期 | 根据当前知识库提供的检索内容，我需要分两部分回答：  **1. 《云驰智算与恒泰数科云数据库服务主协议（2025 版）》的协议期限**  可以确定：**24 个月**。该协议于 2025 年 3 月 1 日签署，自 2025 年 4 月 1 | b74fef54ff18250bcde20d0be0cb0fa4 |
| v3-t4-d4-0010 | T4/D4/easy | retrieval_miss | 纹叠v2.0配置 Recall@5为 70.6%；固定窗口基线 Recall@5为 65.1%；计算结果：70.6 - 65.1 = 5.5 %。 | 根据测试结果，两者相差 **5.5 个百分点**：  - **固定分块基线** Recall@5：65.1% - **纹叠 v2.0（动态重叠）** Recall@5：70.6% - **差值**：70.6% − 65.1% = **5.5 | 5ecc27d01fdec229c93ef110ded0d010 |
| v3-t4-d6-0012 | T4/D6/hard | over_refusal, retrieval_miss | v2.0 每 API key 的限流基线为 600 requests/minute per API key；v3.0 每 token 的限流上限为 1200 requests/minute per token；计算结果：1200 / 600 | 根据提供的文档内容，无法回答这个问题。  现有上下文中没有关于以下信息的内容：  1. **v2.0 的每 API key 限流基线**——上下文中唯一涉及限流的信息来自 d7-045.md，只提到“采用 OAuth2 客户端凭证鉴权，限流 | e37bba8b4e7320c353abfffd086bba2b |
| v3-t8-d7-0013 | T8/D7/medium | over_refusal, retrieval_miss | 按 v2.0 口径，2026 年营业收入预测为 6800 万元（该 FAQ 财务口径与商业计划书 v2.0 及配套财务模型一致）。6000 万元是 v1.0（岚计〔2025〕第018号）旧口径下的 2026 年预测值，不适用于本题所问的 v | 根据检索到的语料，其中并未包含所谓“2025-09 版投资人 FAQ”这份文件，因此无法直接引用该 FAQ 的原文表述。  不过，就 v2.0 修订版（岚计〔2025〕第021号）的最新口径而言，可确认的信息是一致的：  - **2026  | 6e30d01dd00a6e19ba5cac0898f17fe5 |
| v3-t8-d8-0014 | T8/D8/medium | retrieval_miss | 26.8公里。2025调整版方案规定，东延段新增后3号线正线全长为26.8公里；2024版原方案中的24.6公里属于旧版本（d8-011）的数值，不适用于本题所问的2025调整版。 | 根据2025年3月14日批复的《清河市轨道交通3号线建设方案（调整版）》，东延段新增后3号线的**正线全长为26.8公里**，其中包含新增的东延段2.2公里。  与2024版原方案区分如下：  \| 版本 \| 批复日期 \| 正线全长 \ | c0b63dcded96baa8d0da7dfbdc341fc2 |
| v3-t9-d4-0006 | T9/D4/hard | retrieval_miss | 当前版本（v2.0 消融实验报告 d4-018）中，数枢方法包含 4 个核心模块：单元格符号对齐模块、数值分桶嵌入模块、单元格排序模块、推理头解码器；旧版本（v1.0 数据集附录 d4-019）中核心模块数为 3 个，因此核心模块数由旧版本 | 根据文档内容，数枢（NumPivot）方法的核心模块数量变化如下：  ## 当前版本（v2.0）：4 个核心模块  数枢 v2.0 包含 4 个核心模块： 1. **单元格符号对齐模块**（由第一作者秦朗曦提出） 2. **数值分桶嵌入模块 | e7ed6ba707c9bdbd48b42d5121028adc |
| v3-t9-d8-0010 | T9/D8/medium | retrieval_miss | 按2025年《清河市轨道交通3号线建设方案（调整版）》（当前版本），3号线正线全长为26.8公里，全线设站21座，总投资增至186.2亿元。相比2024版方案（正线全长24.6公里、设站19座、总投资173.5亿元），东延段新增约2.2公里 | 根据2025年3月14日批复的《清河市轨道交通3号线建设方案（调整版）》，调整后的当前版本指标如下：  **调整版（当前版本）指标：** - 正线全长：26.8公里 - 全线设站：21座 - 总投资：186.2亿元  **与2024版方案（ | 549378a03e0a76603ebb22a8fa8ce9f4 |

## 5. 可复现性与追溯

- 硬件：Apple M1 / 8 核 / 8 GB / Node v24.14.0 / darwin 25.3.0
- 语料指纹：`46870de6934a44b737548120a1b3d54540615d8af16ab03d654db2102070d35c`
- 评分器版本：`{"retrieval":"retrieval-v1","refusal":"refusal-v2","answer_metrics":"answer-metrics-v1","performance":"performance-v1","stats":"stats-v1","judge_semantic":"judge-semantic-v1","judge_prompt":"judge-rag.v1","judge_rubric":"rag-semantic-v1","success_weights":"success-v1"}`
- 基线快照：`（未写出）`
- 每题 traceId 见 results.json / runs.jsonl / Phoenix Experiment。
