# 阶段 09（后续）：混合检索（BM25 多路召回 + 融合）实验与落地

> 所属：[实施计划索引](00-README.md) ｜ 前置阶段：[07 总验收与规模化固化](07-final-acceptance-and-scale.md)（**排在总验收之后，非主线阻塞项**；建议在阶段 08 之后或与其独立开展）
> 对应方案：[RAG_EVAL_PLAN.md](../../RAG_EVAL_PLAN.md) 第 2 章（检索链路）、第 4 章 L1 指标、第 7 章（对比实验）
> 目标：验证"向量召回 + BM25 关键词召回 + 融合排序"是否能在中文语料上显著提升检索质量（尤其是精确词面匹配题），若有效则接入真实 AnythingLLM 请求链路并用配对实验量化收益与成本。

---

## 背景与动机

- 当前 AnythingLLM 的 LanceDB 检索**只有向量检索**一条路（`server/utils/vectorDbProviders/lance/index.js`），`vectorSearchMode` 仅支持 `default` 与 `rerank`。
- 基线 200 题检索指标偏弱：Hit@4 0.4153、Recall@4 0.3176、**空召回率 58.47%**（超过一半的题，送入上下文的 top4 里没有 gold chunk）。
- 语料是中文技术/学术虚构文档，含大量精确词面信息（专有名词、模型名、版本号、日期、数字，如"澈澜（CheLan）""三阶段融合重排框架"）。向量检索擅长语义泛化，但**对精确词/数字/罕见实体容易漏**；BM25（基于词频和逆文档频率的关键词检索算法）正好补这块。
- 已有线索：实验 2 把 topN 从 4 提到 6，Hidden 40 上 correctness 0.665→0.76（p=0.0316 显著），说明"给对更多相关上下文"有红利；但当前默认向量检索只取 topN=4 就截断，且 0.25 阈值会先过滤——召回上限本身可能被卡住。
- 预期：多路召回 + RRF（Reciprocal Rank Fusion，倒数排名融合：把两路排名换算成 `1/(k+rank)` 相加）可提升 Recall@4 / nDCG@4，尤其 T1 事实检索、T4 表格数值、T9 版本题。
- 风险：中文没有空格，BM25 依赖分词质量；引入第二路索引/查询有工程量和延迟成本；如果向量第一路候选深度不够，融合也可能无增益。

## 前置依赖

- 阶段 07 总验收完成；冻结基线、数据集、quick/full 门禁基线稳定。
- 本地环境（AnythingLLM 3002 + collector + Phoenix + workspace `rag-eval-corpus-full-v2`）可用。
- 被测系统改动放独立分支；评测脚本/题库/基线不混入被测变更。

## 任务指令

### B0：口径与方案设计（先写清楚再写代码）

1. **中文分词方案**（先离线对比，选 1 个进主线，避免同时改多个变量）：
   - 方案 a：字符 unigram/bigram（无需外部依赖，确定性强，如中文按 1-gram 或 2-gram，英文数字按词）；
   - 方案 b：jieba / 其他分词库（需评估依赖与维护成本）；
   - 统一小写、去标点、数字/英文按词；停用词表可选但先固定为默认不启用，作为单独变量。
2. **BM25 参数**：先固定经典默认 `k1=1.2, b=0.75`；索引单位 = chunk 文本（与 `chunks.jsonl` 同粒度，使用同一批 5378 个 chunk）；是否给 doc title 加权先不做，留作后续单独实验。
3. **融合方案**：主方案用 RRF（k=60，排名转分数），先不做手工权重调参；候选深度初始预注册（例如向量路 topK=20、BM25 路 topK=20，融合后取 topN=4）。可选备选：归一化分数加权融合，作为对照但不与 RRF 混着调。
4. **阈值语义**：当前向量路径先按 cosine ≥ 0.25 过滤再取 topN。混合模式下需明确：向量路是否仍应用阈值、BM25 路是否有最低分门槛、融合后是否再过阈值；把决策写进方案，避免不同实验口径不一致。
5. **落地技术选型（先 spike 再定）**：
   - 方案 A：查询时在应用进程内对 LanceDB 表的 chunk 文本构建/缓存 BM25 统计并检索（实现简单、不改摄入链路；需评估 5378 chunk 内存/构建耗时，以及生产规模下的扩展性限制，作为实验原型明确标注）；
   - 方案 B：使用当前版本 LanceDB 自带的 FTS/全文索引能力（需先确认当前 `@lancedb/lancedb` 版本支持情况及 Node API）；若支持则需在灌库时维护索引，并更新 `bootstrap-workspace.js`、CI 缓存 key 与重灌流程；
   - 方案 C：独立检索服务（超出本项目范围，暂不做）。
   - 无论哪种方案，**必须是真实 AnythingLLM 请求链路里的检索行为**，不能只在 harness 里用离线脚本重排结果冒充系统能力。

### B1：离线检索验证（不调生成 LLM、不调 judge，成本几乎为零）

1. 用冻结语料 `evals/datasets/corpus-full-v2-0dea63bde9bc/chunks.jsonl` 与 Dev 40 题，写离线回放脚本计算并对比以下组合的 L1 指标：
   - 对照 0：`baseline`（向量 top4 + 阈值 0.25）；
   - 对照 1：**向量只扩大候选池**（topK=20 再截 topN=4，不接 BM25）——用于把"候选池变大的收益"和"BM25 本身的收益"分开；
   - 实验：BM25-only；向量 + BM25 RRF 融合。
2. 指标：Hit@4、Recall@4、Precision@4、MRR、nDCG@4、MAP@4、empty recall；按题型切片（T1/T4/T9 精确匹配 vs 其他），记录每路召回耗时与候选重叠率。
3. **决策门**：如果混合方案相对"对照 1（仅扩大候选池）"没有明显 L1 增益，先停下来记录负面结果（或只考虑调候选池/阈值），不要继续做 server 集成；如果增益明显，进入 B2。
4. 选型/选参只看 Dev 40；结论最终在 Hidden 40 确认。

### B2：被测系统集成（独立分支）

1. 在 `server/models/workspace.js` 的 `vectorSearchMode` 枚举扩展新值（如 `hybrid`；保持 `default`/`rerank` 与默认值不变），新增 variant（如 `hybrid-bm25`，`workspace_overrides: { vectorSearchMode: "hybrid" }`，并在 `variants.json` 中写清分词、RRF、候选深度等参数）。
2. 在 LanceDB provider 中实现混合检索路径：
   - 向量路按候选深度取候选（保留既有 span 结构或新增 `retrieval.vector_search` 属性）；
   - 新增 `retrieval.bm25_search` span（候选 chunk_id、BM25 分数、排名、分词方式/参数）；
   - 新增 `retrieval.fusion` span（两路排名、融合分、最终选中 chunk 列表）；
   - 最终结果仍返回标准 `contextTexts/sourceDocuments/scores` 结构，`sources` 与 `vectorId` 对齐不变（不破坏 `goldmap` 重映射与现有评分器）。
3. 同步更新 harness 侧 trace 解析（若有新增 span 字段需兼容旧记录；旧 suit 不回归）和契约单测（`server/__tests__/evals/`）；如改动了灌库/索引链路，更新 `bootstrap-workspace.js` 与 `.github/workflows/rag-eval.yaml`、`seed-eval-workspace.yaml` 的缓存 key，确保 CI 仍能复用或重建 workspace。
4. 写明 `default`/`rerank` 旧路径行为不变，防止影响现有基线与 quick 门禁。

### B3：完整生成 + judge 对比实验（Dev 40 选型 → Hidden 40 确认）

1. 新 variant 与 `baseline` 同题配对跑，沿用阶段 05 的 8 步实验纪律（单变量、预热、同 judge/prompt/模型版本；生成温度按冻结基线；性能记录为单轮并注明条件）。
2. 若 B1 显示了"向量候选池扩大"本身有贡献，可把 `vector-pool-20` 或已有 `topn-6` 作为对照纳入报告，说明混合方案的增量来自哪里。
3. 报告给出：表 A 效果（L1/L2/L3/L5，含 T1/T4/T9 与 T7 切片）、表 B 成本（BM25 耗时、检索总耗时、TTFT/E2E、token、RSS）、表 C 显著性（配对 Δ、95% CI、p 值、McNemar 等）、失败样例、traceId 索引与 Phoenix Experiment。
4. 预先写死采纳判据：检索 L1 显著提升 + 生成 quality 不显著下降 + 检索耗时增量可接受；若不满足则保留为实验结论，不改默认基线。
5. 若决定采纳为默认：属于基线变更，需按阶段 08 同样流程重跑 200 题基线、重建 quick/full 基线、更新文档与 CI 缓存 key，旧报告标注版本。

## 交付物

- 设计方案记录（分词/融合/阈值/索引方案选型与理由，可并入报告或 README）。
- `evals/reports/p9-hybrid-bm25.md`（离线 L1 报告 + 完整对比报告；含负面结论也要留）。
- 离线评测脚本与产物（`evals/artifacts/p9/...`，gitignore）。
- 被测代码改动（独立分支）：混合检索实现、workspace 模式枚举、trace span、测试；按需更新灌库/CI 缓存与基线。
- 新增 variant 定义与（若采纳）更新后的基线资产。

## 完成标准（DoD）

- [ ] B0 方案参数先注册再实验；B1 离线 L1 对比完成，含"仅扩大向量候选池"对照，能说清 BM25 的独立贡献。
- [ ] B2 集成走真实请求链路，trace 可下钻看到两路召回与融合过程；旧模式回归测试通过、quick 门禁不受影响。
- [ ] B3 完整实验有配对显著性、成本、切片与 traceId；单变量与调参纪律自查通过。
- [ ] 无论正负，结论与限制如实写入报告；若采纳为默认，基线更新流程完成且新门禁 PASS。

## 防坑提示

- 中文 BM25 的分词是成败关键：先离线比 unigram/bigram/jieba，别拍脑袋假设分词没问题。
- 一定要有"只扩大向量候选池"的对照，否则会把"多给候选"的收益误算成 BM25 的功劳。
- 融合时注意两路分数不可直接相加（cosine 与 BM25 量纲不同）；RRF 只用排名，别混用原始分数。
- 不要把 `rerank` 与 `hybrid` 一次全开（两个变量），先单独验证混合检索。
- 若用查询时内存构建 BM25，明确标注原型与生产扩展性限制；若走持久化 FTS，记得同步更新灌库、缓存 key 与 CI 流程。
- 修改 `vectorSearchMode` 枚举/默认值要谨慎：默认值必须保持 `default`，否则所有既有基线/CI 都会漂移。
