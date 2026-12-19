# 阶段 08（后续）：Reranker 失效诊断与优化（中文重排模型实验）

> 所属：[实施计划索引](00-README.md) ｜ 前置阶段：[07 总验收与规模化固化](07-final-acceptance-and-scale.md)（**排在总验收之后，非主线阻塞项**）
> 对应方案：[RAG_EVAL_PLAN.md](../../RAG_EVAL_PLAN.md) 第 7 章（版本对比实验）
> 目标：先查清"开启 rerank 反而变差"的真正原因，再验证换成中文/多语言 reranker 能否让 rerank 从负收益变为正收益；无论结论正负，都要留下可追溯的诊断与实验记录。

---

## 背景与已有证据（先读这一节）

阶段 05 样板实验 1（`rerank-on` vs `baseline`，Hidden 40）与实验 3（`rerank-opt-e1`）的结论：

- 当前 rerank 模型固定为 `Xenova/ms-marco-MiniLM-L-6-v2`（见 `server/utils/EmbeddingRerankers/native/index.js`），是英文 MS MARCO 训练的 cross-encoder；当前语料为中文（4 篇格式、8 领域，`corpus-full-v2`）。
- `rerank-on` 实测：Recall@4 0.3654 → 0.1966、nDCG@4 0.3087 → 0.1569（均显著变差，p≈0.04）；over-refusal 0.3077 → 0.4359；TTFT 1.07s → 4.80s；rerank 阶段均值 3.67s；生成语义指标（correctness 0.665→0.655 等）统计上不显著。
- 实验 3（E1）只改了 rerank 候选上限 50→20（`EVAL_RERANK_SEARCH_LIMIT_CAP=20`）：rerank 阶段 3.67s → 1.59s（-57%，p=0.0002），检索指标略升，语义质量无显著下降；但对照组 `rerank-on` 本身仍低于 baseline，所以**没有改变"当前 reranker 不划算"的结论**。
- 当前 rerank 流程（`server/utils/vectorDbProviders/lance/index.js`）：先向量检索取 `searchLimit`（`min(50, max(10, topN, ceil(totalEmbeddings*0.1)))`）个候选 → 用 `similarityThreshold`（基线 0.25）预过滤 → 全部候选送 cross-encoder 打分 → 排序取 `topN`（基线 4）。

> 注意：`score` 字段在 default 模式是 cosine 相似度、在 rerank 模式是 `rerank_score`，量纲不同，不能把两种模式的 score 数值直接对比；本阶段只比排序/指标。

## 待验证假设（做实验前先列清楚，避免瞎试）

| 编号 | 假设 | 验证方式（离线即可） |
|---|---|---|
| H1 | **语言错配**：英文 reranker 对中文"问题+文档"打分校准差/近似乱排，把向量检索排好的 top4 搅乱 | 对比 gold chunk 在 rerank 前后名次；gold vs 非 gold 的 `rerank_score` 分布/AUC；按题型切片 |
| H2 | **候选池上限**：gold chunk 压根不在 top-50 向量候选里，reranker 再强也救不了 | 统计 Dev 40 的 gold 在向量 top-50 的召回率 |
| H3 | **输入截断**：cross-encoder `truncation: true`，query + 500 字中文 chunk 可能超过 512 token，证据尾部被截断 | 统计 tokenizer 后 token 长度分布、被截断样本比例；抽查被截断的失败题 |
| H4 | **预过滤阈值**：先按 cosine ≥ 0.25 过滤再 rerank，可能过滤掉"cosine 偏低但字面/语义相关"的 gold | 统计被阈值丢弃的候选里 gold 占比（在更大候选池上） |
| H5 | **输出条数/候选上限交互**：topN=4 只保留 4 条，重排一错就直接掉召回；候选上限 50 vs 20 的取舍 | 复用/扩展实验 3 的 cap 对比（但与换模型分开做，保持单变量） |
| H6 | 其他（如 score 阈值误用、过滤逻辑、并发/预热） | 看 trace span 属性与代码路径 | 

## 前置依赖

- 阶段 07 总验收完成，冻结基线与 quick/full 门禁基线不再变动。
- 本地环境可用：AnythingLLM（3002 带 tracing）+ collector + Phoenix；workspace `rag-eval-corpus-full-v2` 与冻结 `chunks.jsonl` 对齐。
- 被测系统改动放在独立分支，不混入评测代码（遵循 EVAL 隔离规则）。

## 任务指令

### R0：离线诊断（重点，不发 LLM 请求、不调 judge）

1. 写一个可复跑的离线诊断脚本（建议放 `evals/tools/` 或 harness 旁路脚本，不改被测主干）：对 Dev 40 题按基线同一 embedding 模型/queryPrefix 生成查询向量，在本地 LanceDB 上取向量 top-50 候选，按 `goldmap` 对齐冻结 gold chunk id。
2. 对每道题记录并汇总：
   - gold 是否在向量 top-50 / top-4（候选召回上限，验证 H2）；
   - 当前 reranker 重排前后 gold 的名次、Recall@4 / nDCG@4 / MRR / empty recall 变化（验证 H1）；
   - gold 与随机非 gold 的 `rerank_score` 分布差异 / AUC（验证 H1）；
   - tokenizer 后 query+chunk 的 token 长度分布与截断率（验证 H3）；
   - cosine ≥ 0.25 过滤前后 gold 丢失比例（验证 H4）；
   - 每道题可按 T1–T9 切片，找出"重排后反而掉出 top4"的典型失败案例。
3. 产出诊断报告 `evals/reports/reranker-diagnosis.md` + 机读产物（建议 `evals/artifacts/reranker-diagnosis/`）。
4. **决策门**：如果 H2/H4 影响很大（大量 gold 不在候选池或被预过滤），先记录结论并转向阶段 09（候选池/多路召回）；如果主要是 H1/H3，则进入 R1。

### R1：候选中英文/多语言 reranker 筛选（仅离线检索指标，Dev 40）

1. 候选模型需满足：能通过 `@xenova/transformers` 在本地加载 ONNX（或等价本地推理），可离线缓存，许可证明确；优先中文/多语言 cross-encoder。候选示例（**以实际可下载的 ONNX 版本为准，不预先承诺**）：
   - `BAAI/bge-reranker-base`（或其 Xenova ONNX 版本）；
   - `BAAI/bge-reranker-v2-m3`（多语言，注意模型体积与 CPU 速度）；
   - `mixedbread-ai/mxbai-rerank-xsmall-v1`（仓库注释提到过的备选，需实测慢多少）；
   - `Xenova/jina-reranker-v2-base-multilingual` 等。
2. 先用 R0 的离线回放对 2–3 个候选（Dev 40，按需控制候选数）比较 Recall@4 / nDCG@4 / MRR，并测单题耗时、进程 RSS（本机 M1 8GB，内存不归还 OS 的坑要注意）。
3. 选定 1 个模型进入 R2；把模型 id、缓存路径/文件哈希、tokenizer 配置写入报告。
4. 代码实现要求：reranker 模型通过**非默认的环境变量/配置**可切换（默认行为保持 `Xenova/ms-marco-MiniLM-L-6-v2` 不变），不要让基线/quick 门禁受影响；若模型被用于默认配置，再走"新基线变更流程"。

### R2：完整生成 + judge 对照实验（Dev 40 选型 → Hidden 40 确认）

1. 注册新 variant（建议名 `rerank-zh`，定义写入 `evals/harness/variants.json`，由 `applyVariant` 应用到 workspace）：
   - 只改**reranker 模型**这一个变量（`vectorSearchMode=rerank` 固定；候选上限先固定 50，与 `rerank-on` 对齐）；
   - 若之后要验证候选上限 20，另起 `rerank-zh-cap20` 单独实验，不与模型替换混在一起；
   - 预检通过 `require_baseline_retrieval_config=false` 放行 rerank 模式，其他配置仍必须与基线一致。
2. 严格执行阶段 05 的实验纪律（单变量、同题配对、预热 2 条、单轮时延如实记录、judge 版本/prompt 冻结）。
3. 对比方案：
   - 主对照：`rerank-zh` vs `baseline`（同 Hidden 40），给出表 A/B/C + 帕累托图 + 失败样例 + traceId 索引 + Phoenix Experiment；
   - 辅助对照：`rerank-zh` vs `rerank-on`（同 Hidden 40），说明"换模型"相对"旧 reranker"的增量收益；
   - 若 R2 里想验证 cap 20，再与 `rerank-opt-e1` 对照，单独报告。
4. **调参只看 Dev 40，结论只看 Hidden 40**；不得在 Hidden 40 上反复试模型/参数。
5. 预先写死采纳判据（避免看到结果再改口）：
   - 检索层：Recall@4 / nDCG@4 相对 baseline 有统计显著提升（或至少不显著下降且明显优于 `rerank-on`）；
   - 生成层：success_rate / correctness / faithfulness 相对 baseline 不显著下降；over-refusal 不恶化；
   - 成本：rerank 阶段均值、TTFT、E2E 增量在可接受范围内（建议预先设定 rerank 阶段均值上限，如 ≤ 1.5s，或明确写"按实测讨论"）；
   - 难度/题型切片：尤其看 T1/T4/T9 精确检索题与 T7/扰题是否被 rerank 改善。
6. 若结果正向：
   - 先在报告中给出"是否建议采纳"的结论与理由；
   - 如果决定把 `rerank-zh` 设为默认配置，则属于**基线变更**：重跑 200 题基线 → 重建 `baseline-quick/full.json` 与 `per-question-*.json` → 更新 `ENVIRONMENT.md`、README、CI workspace/model 缓存 key（如果新模型进入默认路径）→ 旧报告标注口径版本；不得悄悄改默认配置而沿用旧基线。
   - 若暂不设为默认，保持 `baseline` 不变，只留实验记录。

## 交付物

- `evals/reports/reranker-diagnosis.md`（R0 诊断报告 + 假设逐条结论）。
- `evals/reports/p8-exp-rerank-zh.md`（完整对比报告，若执行了 R2）。
- 对应 artifacts：`evals/artifacts/reranker-diagnosis/`、`evals/artifacts/p8/rerank-zh-*`（runs.jsonl / comparison.json / traces 等，gitignore）。
- 被测代码改动：本地/独立分支上的 reranker 模型可配置实现（默认行为不变）；若采纳则更新基线相关资产。
- 新增/更新 variant 定义与（若需要）模型缓存说明。

## 完成标准（DoD）

- [ ] R0 对 H1–H6 每一假说给出基于数据的结论（不是口头猜测），诊断报告可被第三人复跑。
- [ ] 若做 R2：换用中文/多语言 reranker 后，所有对比均有配对 Δ、95% CI、p 值、成本、失败样例与 traceId；单变量自查通过。
- [ ] 若正向且决定采纳：完成基线更新流程（200 题 / quick / full 基线重建 + 文档更新），回归门禁用新基线 PASS。
- [ ] 若仍无正收益或未采纳：如实记录负面结果与原因，不改默认基线，不污染现有门禁。

## 防坑提示

- **不要**在 Hidden 40 上反复调模型/参数选最佳（那是偷看考卷）；选型用 Dev 40，Hidden 只做一次确认。
- **不要**把多个变量塞进一个 variant（模型 + cap + topN 一起改，就说不清是谁起的作用）。
- **不要**只比 judge 语义分：rerank 首先影响检索层，L1 Recall/nDCG 明显掉了就是失败，语义 judge n=40 可能不显著不代表没问题。
- **不要**拿 default 模式的 cosine score 和 rerank 的 `rerank_score` 直接比数值大小。
- 换模型要测 CPU 耗时和 RSS（8GB 内存机器上大模型可能拖慢甚至 OOM），并在报告里记录模型版本/文件指纹。
- 保持评测代码与被测变更隔离；默认行为不被动到，避免误伤 quick CI 门禁。
