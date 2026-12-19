# 阶段 07 总验收记录（Final Acceptance）

> 所属：[阶段 07 计划](../plan/07-final-acceptance-and-scale.md) ｜ 验收日期：2026-12-19 ｜ 基线 commit：`8397739d4`（main）
> 说明：本文件逐条对照 [RAG_EVAL_PLAN.md](../../RAG_EVAL_PLAN.md) 第 9.4 节总验收标准与第 9.2 节交付物清单给出证据；证据优先链接仓库内可复跑文件、Phoenix 记录与 CI 运行记录。

---

## 1. 六条总验收标准逐项核验

### 标准 1：能在 Phoenix 中下钻任意一次请求的完整 span 树，并解释各阶段耗时与召回

**证据**：Phoenix 本地项目 `anythingllm-rag-eval`（UI `http://localhost:6006`，OTLP `127.0.0.1:4317`）。以基线 trace `524be8caa213d658ff6b2e1e88414faa`（题目 `v3-t1-d2-0006`）为例，经 `evals/harness/lib/phoenix.js` 的 `getTraceSpans` 查询得到 8 个 span：

| span | 类型 | 耗时 | 说明 |
|---|---|---:|---|
| `rag.chat` | CHAIN（根） | 6,020 ms | 单题完整请求；带 `eval.run_id/eval.case_id/eval.variant/eval.corpus_id` |
| `rag.routing` | CHAIN | 2 ms | 路由/模式判断 |
| `retrieval.similarity_search` | RETRIEVER | 82 ms | 含 `retrieval.top_k` / `threshold` / `selected` |
| └ `embedding.query` | EMBEDDING | 23 ms | query 向量化 |
| └ `retrieval.vector_search` | RETRIEVER | 57 ms | LanceDB 向量检索，span 含候选 chunk_id/score/rank |
| `context.backfill` | CHAIN | 0 ms | 历史上下文回填（该题无回填） |
| `context.assemble` | CHAIN | 26 ms | 最终上下文组装（含 final_chunk_ids / token_count） |
| `llm.generate` | LLM | 5,889 ms（97.8%） | 生成阶段；含 model、prompt/completion tokens、TTFT |

**解释**：该请求耗时主要在 `llm.generate`（5.9s）；检索链路总计约 82ms（embedding 23ms + 向量检索 57ms），回填 0ms、组装 26ms，路由 2ms。召回情况可直接从 `retrieval.vector_search` 的 `retrieval.candidates`（chunk_id/score/rank）与 `context.assemble` 的 `context.final_chunk_ids` 查看，并与冻结 `chunks.jsonl` 及题目 gold_chunk_ids 对齐验证。开发模式下可用 harness 的 `getTraceSpans({ phoenixUrl, project: "anythingllm-rag-eval", traceId })` 或 Phoenix UI `/projects/anythingllm-rag-eval/traces` 下钻；详细说明见 `evals/plan/02-tracing-instrumentation.md` 与 `evals/ENVIRONMENT.md` §5–6。

### 标准 2：能对任意两个 variant 产出带显著性检验的对比报告

**证据**：阶段 05 四份单变量实验报告 + 工具 `evals/harness/compare-variants.js`（配对 Δ、95% bootstrap CI、配对置换检验、布尔成功用 McNemar 精确检验）：

| 实验 | 报告 | 关键结果 |
|---|---|---|
| 1 rerank on/off | [p5-exp1-rerank-on-off.md](../reports/p5-exp1-rerank-on-off.md) | 负面结果：Recall@4 0.3654→0.1966（p=0.0412 显著变差）、nDCG@4 0.3087→0.1569（p=0.0408）、TTFT 1.07s→4.80s；质量 judge 差异不显著 |
| 2 topN 扫描 | [p5-exp2-topn-sweep.md](../reports/p5-exp2-topn-sweep.md) | Dev 选 topN=6；Hidden 确认 correctness 0.665→0.76（Δ=+0.095，p=0.0316 显著），success 0.675→0.75（p=0.25），过量拒答 0.3077→0.2308 |
| 3 代码优化 E1 | [p5-exp3-code-opt-e1.md](../reports/p5-exp3-code-opt-e1.md) | rerank 候选上限 50→20：rerank 耗时 3.67s→1.59s（-57%，p=0.0002），TTFT 4.80s→2.65s，质量无显著下降（correctness p=0.475） |
| 4 提示词 concise | [p5-exp4-prompt-opt.md](../reports/p5-exp4-prompt-opt.md) | 质量持平（success 0.675→0.675，p=1.0）；字数 -45.2%、completion tokens -42.1%、E2E -39.7%（均 p=0.0002）；拒答变化不显著 |

汇总见 [p5-summary.md](../reports/p5-summary.md)；每实验报告均包含表 A 效果、表 B 成本、表 C 显著性、质量-时延帕累托图与失败样例。

### 标准 3：关键指标都有确定性或已校准的评分器

**证据**：指标→评分器映射表：

| 层 / 指标 | 评分器 | 类型 / 版本与校准 |
|---|---|---|
| L1 检索：Hit@k、Recall@k、Precision@k、MRR、nDCG@k、MAP@k、候选召回@limit、空召回率 | `evals/evaluators/retrieval.js` | 确定性（`retrieval-v1`），单测覆盖空 gold/空候选/全错排序等边界 |
| L2：Context Hit、回填污染率、EM、token F1、确定性引用命中 | `evals/evaluators/answer_metrics.js` | 确定性（`answer-metrics-v1`） |
| L3 拒答：拒答正确率 / 误答率 / 过度拒答率 | `evals/evaluators/refusal.js` + `refusal-judge.js` | 确定性规则 `refusal-v2`（按句判定回答主体，边界样本 judge 兜底）；离线重算记录 [refusal-v2-recompute.md](../reports/refusal-v2-recompute.md) |
| L3 语义：Faithfulness、Answer Relevance、Correctness、Key Fact Coverage、Context Precision/Recall、Citation Precision/Recall | `evals/evaluators/judge/semantic.js` + `prompts/judge-rag.v1.md` | LLM-judge `glm-4-flash`（≠ 被测 `glm-5.3-flash`，temp=0）；20 题校准：verdict κ=1.0、key_fact κ=0.9305、整体 Spearman=0.849；记录 [judge-calibration.md](../reports/judge-calibration.md)、[judge-version.json](../evaluators/judge-version.json) |
| L4 性能与成本：各阶段时延、TTFT、token、RSS | `evals/evaluators/performance.js` | 确定性（`performance-v1`），从 span 属性聚合 |
| L5 成功率 / 成功分 / 置信区间 / 切片 | `evals/evaluators/stats.js` | 确定性（`success-v1` 冻结权重 `0.4/0.3/0.2/0.1`，阈值 0.7；bootstrap 固定种子） |

说明：judge 校准单维 faithfulness Spearman=0.6098 低于 0.7，已在 [judge-calibration.md](../reports/judge-calibration.md) 如实记录；context/citation 四维本轮校准金标未附完整上下文原文，未纳入 Spearman（其 judge 输出同时保留确定性引用指标）。

### 标准 4：评测可通过 CI 自动挡回归，PR 可见指标 diff

**证据**：
- **PR quick 门禁**：`.github/workflows/rag-eval.yaml` 在测试 PR #1（`test/quick-gate-pr`）云端运行成功（run `50466196127`，7 分钟）：20 题 quick 跑完、gate PASS、artifact 上传成功、bot 自动评论了指标 diff 表（PR #1 已关闭留档）。缓存种子 workflow `seed-eval-workspace.yaml` 在 main 运行成功（run `50457542304` / `50464462324`）。
- **门禁真的能挡退化**：人为退化实验（临时修改 LanceDB 检索丢弃排序前 2 个结果）→ quick+gate **FAIL**（6 项硬门槛失败、exit=1、20/20 题 0 error）；恢复代码后重跑 **PASS**（Δ=0、exit=0）。记录 [gate-validation/README.md](../reports/gate-validation/README.md)（含退化补丁、两轮报告、summary.json 与 PR 评论预览）。
- **单测**：`server/__tests__/evals/` 4 套件 40 用例随 `yarn test` 运行，2026-12-19 实测 0.8s 全绿。
- **门禁口径**：容差 ε + 配对 bootstrap 显著性双判据；硬错误零容忍（相对基线新增）；小样本切片（n<30）降级 WARN；性能类只 WARN。

**首次本地发版全量回归 v0.2.0（2026-12-19）**：`release.js` 同口径 full 套件（Hidden 40 + Regression-full 120 = 160 题，全量 judge）实际执行并留档 [releases/v0.2.0/](../reports/releases/v0.2.0/)：题量 160，**ok 160 / error 0 / judge_error 0**，门禁 **PASS**（0 项硬门槛失败，17 条 WARN 均为小样本切片或性能/token 记录）。核心指标：success_rate **0.675**、correctness **0.6675**、faithfulness **0.7416**、answer_relevance 0.6944、context_recall 0.6737、recall@4 0.2821、ndcg@4 0.2505；拒答正确率 0.9375 / 误答率 0.0625 / 过度拒答率 0.3403。结果已写回 Phoenix Experiment `baseline__formal-v3-full__release-v0.2.0-8397739`（dataset `RGF0YXNldDo4` / experiment `RXhwZXJpbWVudDoxMQ==`，160 runs / 4,160 evaluations，0 失败）。留档文件：report.md、gate.md/json、aggregate.json、run-manifest.json、release.json 与 [releases/index.md](../reports/releases/index.md) 趋势索引。

> 过程说明（如实记录）：首次 full 执行时 1 题（`v3-t5-d2-0004`）judge 输出超过模型 4096 token 输出上限被截断为非法 JSON（finish_reason=length），judge_error=1 导致门禁仅因"judge error 高于基线"FAIL；已增加 judge 截断重试精简输出兜底（commit `036a68aaf`，不改变 prompt/rubric/评分标准）后补评该题成功，重跑 judge_error=0、门禁 PASS。同时为 full 建立 Phoenix Dataset `formal-v3-full`（160 题 = hidden + regression-full）以完成 Experiment 写回。

### 标准 5：所有对外声称的"提升 X%"都能追溯到具体 Experiment 与 traceId

**证据**：
- 基线 200 题：Phoenix Experiment `baseline__formal-v3-formal-200__20261218`（dataset `RGF0YXNldDo3` / experiment `RXhwZXJpbWVudDox`，200 runs / 5,214 evaluations），报告 [baseline-formal-200.md](../reports/baseline-formal-200.md)。
- 鲁棒性 40 题：`baseline__formal-v3-robustness__20261218`（`RGF0YXNldDo2` / `RXhwZXJpbWVudDoy`，40 runs / 984 evals），报告 [baseline-robustness.md](../reports/baseline-robustness.md)。
- 阶段 05 四个实验：Experiment 分别为 `RXhwZXJpbWVudDoz`（exp1 rerank-on）、`RXhwZXJpbWVudDo0`（exp2 topn-6 hidden）、`RXhwZXJpbWVudDoxMA==`（exp3 E1）、`RXhwZXJpbWVudDo5`（exp4 concise）；逐题 baseline/variant traceId 索引见 [p5-trace-index.json](../reports/p5-trace-index.json)。
- 抽查验证：`p5-trace-index.json` 中 exp1 的 baseline trace `524be8caa213d658ff6b2e1e88414faa` 已通过 Phoenix API 成功查回 8 个 span（见标准 1），variant trace `b5f77280c08d472b70eefa0bfb210a96` 同样在索引中；实验 2 Dev 扫描的四个 Experiment 也记录在 p5-summary §3。
- 所有报告中的数字均来自 `evals/artifacts/p*/runs.jsonl` 的实测记录（聚合脚本 `evals/harness/run.js` + `compare-variants.js`），而非手填。

### 标准 6：全流程可被第三人按 SOP 复现

**证据与复现入口**：
- 环境与模型清单（冻结）：[ENVIRONMENT.md](../ENVIRONMENT.md)（含模型、温度、embedding/rerank、已知坑 K1–K9、外发合规结论）；
- 总索引与命令速查：[evals/README.md](../README.md)；
- 执行器与实验 SOP：[evals/harness/README.md](../harness/README.md)（含 8 步实验流程、断点续跑、灌库、quick/full 门禁、发版流程）；
- 分阶段实施文档：[evals/plan/01–06](../plan/00-README.md)，各阶段含 DoD 与防坑；
- 数据/题集冻结与校验：[schema-v3.md](../schema/schema-v3.md)、`validate_questions_v3.py --self-test`、`dataset-version.json`（绑定语料指纹、版本、文件哈希）；
- 复现性实测：[reproducibility-check.md](../reports/reproducibility-check.md)（同 20 题独立重跑：确定性指标逐题一致、judge 平均差 0.0076）；
- 本次验收流程（2026-12-19）在干净 commit 上按文档命令实际执行了 `node evals/harness/release.js --version v0.2.0` 全量回归并留档，见 [evals/reports/releases/v0.2.0/](../reports/releases/v0.2.0/)。

**诚实说明**：截至本记录，复现由项目作者按文档/脚本完成，**尚未由独立第三方从零执行一次**；文档已将所有外部依赖（本地 AnythingLLM、Phoenix、API Key、模型缓存、语料数据）和命令固化，具备第三人复现条件。该条以“文档 + 实测可执行”留档，后续可请他人按 README/ENVIRONMENT 再验证一次。

---

## 2. 交付物清单清点（对照 RAG_EVAL_PLAN 第 9.2 节）

| 类别 | 交付物 | 位置/证据 |
|---|---|---|
| 文档 | 评测方案、实施计划、索引 | [RAG_EVAL_PLAN.md](../../RAG_EVAL_PLAN.md)、[evals/README.md](../README.md)、[evals/plan/](../plan/00-README.md)（01–07 主线 + 08–10 后续规划） |
| 数据 | 400 篇语料库 + 240 题题集 + 指纹/SHA-256/版本 | `evals/corpus-full/`（files/sources/ledgers/knowledge/manifest/source-sha256）、`evals/corpus-robustness/`（51 篇/511 chunks）、`evals/datasets/corpus-full-v2-0dea63bde9bc/`（chunks + qset-v3-formal + qset-robustness + dataset-version.json + corpus-fingerprint.json） |
| 代码-评测 | 评分器、指标函数、harness、gate、实验对比、release | `evals/evaluators/`、`evals/harness/`（run.js、gate.js、release.js、compare-variants.js、calibrate.js、bootstrap-workspace.js、lib/*） |
| 代码-埋点 | tracing 初始化与链路包装（默认关闭） | `server/utils/eval/tracing.js`（`EVAL_TRACING_ENABLED` 控制）、`server/__tests__/evals/tracing.contract.test.js` |
| 报告 | 基线报告、4 份对比实验报告、校准/复现/门禁验证、发版留档 | `evals/reports/`（baseline-formal-200.md、baseline-robustness.md、judge-calibration.md、p5-exp1..4 + p5-summary.md、refusal-v2-recompute.md、reproducibility-check.md、gate-validation/、releases/） |
| CI | PR quick workflow + 缓存种子 + 单测 | `.github/workflows/rag-eval.yaml`、`.github/workflows/seed-eval-workspace.yaml`、`server/__tests__/evals/`（4 套件 40 用例） |
| 资产 | Phoenix Dataset / Experiment / Trace | 5 个 Phoenix Dataset（dev/regression-full/regression-smoke/hidden/robustness）+ baseline/实验 Experiment；trace 索引 `evals/reports/p5-trace-index.json`；本地 Phoenix volume `phoenix_data` |
| 规范 | 语料生成/审计规则、标注 SOP、judge 校准记录、防坑清单、schema | `evals/corpus-full/planning/`（corpus-generation-rules.md、annotation-sop-v3.md、difficulty-rubric.md 等）、`evals/corpus-full/prompts/`、`evals/evaluators/prompts/judge-rag.v1.md`、`evals/schema/schema-v3.md`、ENVIRONMENT.md §10 已知坑 |
| 基线/门禁 | 冻结基线快照 + quick/full 门禁基线 + 逐题基线 | `evals/baselines/baseline.json`、`baseline-quick.json`、`baseline-full.json`、`per-question-quick.json`、`per-question-full.json` |

---

## 3. 诚实声明与已知局限（对应第 10.3 节）

1. **离线 ≠ 线上**：语料是自建虚构中文语料（8 领域），题库为合成题；真实用户提问分布、口语化/多轮长程行为、生产负载与缓存效应均未覆盖。在线评测与 A/B 已规划为 [阶段 10](../plan/10-online-evaluation.md)（尚未实施）。
2. **judge 的偏差与校准范围**：judge 为 `glm-4-flash` + 代理审核金标（proxy-review，非人类双人标注）；单维 faithfulness Spearman=0.61 不达 0.7；context/citation 四维本轮校准集未附完整上下文原文，未纳入 Spearman；judge 对边界语义判定仍有随机性/模型偏差。
3. **样本量与统计功效**：阶段 05 实验为 Hidden/Dev 各 40 题，单轮运行（未 3 次重复）；部分结论处于边缘显著或未达显著（如 topN=6 的 success p=0.25、concise 过度拒答 p=0.6291），只能按当前样本口径解读。
4. **生成随机性**：生成温度冻结为 1.0（模型推荐配置），同一输入回答措辞会变化；基线 200 题有 1 题因 think 块耗尽预算空回答，记为 error（`v3-t3-d2-0008`），error 与 wrong 分开统计。
5. **性能数据机器依赖**：时延/RSS 为本地 MacBook Air M1 8GB 单轮实测，受网络/机器负载影响，不能跨机器直接比较；未配置金额单价，仅统计 token。
6. **口径变更留痕**：拒答评分器经历 `refusal-v1 → refusal-v2` 离线重算（2026-12-19），旧结果保留在记录 `refusal_v1` 字段并写入 [refusal-v2-recompute.md](../reports/refusal-v2-recompute.md)；`refusal-judge.v1` 兜底 prompt 尚未单独做校准集评估（存量 579 条记录未触发该兜底，低优先级遗留已记录）。
7. **基线弱项未隐藏**：检索本身偏弱（Recall@4 0.3176、空召回率 58.47%）；D6 英文技术文档切片 recall@4 0.0145、success_rate 0.16；实验 1 rerank-on 为负面结果；实验 3 的 E1 只说明相对 rerank-on 的耗时下降，不构成推荐开启 rerank 的结论；topN=6/concise-prompt 等发现尚未设为默认基线。
8. **后续扩展未实施**：阶段 07 可选 Phase 5（Agent 任务、跨 workspace 安全、corpus-large、失败样例库、SOP 一键复现）未开展；后续优化/在线评测规划已落盘 `plan/08–10`。

---

## 4. 合规底线确认

- **语料合规**：400 篇语料全部为虚构合成内容（示例邮箱均为 `.example` 域名，企业/人名/编号虚构），无真实企业数据、无个人隐私、无第三方版权文本；语料指纹与 source-sha256 已冻结。
- **数据外发**：生成与 judge 使用云端 OpenAI 兼容端点（glm-5.3-flash / glm-4-flash），外发内容为虚构语料与题目，结论已记录于 [ENVIRONMENT.md](../ENVIRONMENT.md) §8；embedding/rerank 本地 ONNX，不出域。
- **密钥与隐私**：`.env*`（除 example）与本地 DB/LanceDB/模型/artifacts 均 gitignore；工作流密钥走 GitHub Secrets；报告与 Trace 中不含 API key/密钥（2026-12-19 对 tracked 文件与提交历史检索未发现真实密钥；tracked 文件中的本机 hostname 已脱敏处理）。
- **许可**：被测系统为 AnythingLLM 快照，仓库保留 MIT [LICENSE](../../LICENSE) 及上游说明。

---

## 5. 验收结论

六条总验收标准均有可追溯证据；第 9.2 节交付物清单已清点；诚实声明与合规确认已写入本文件。阶段 01–07 主线闭环完成，后续优化（08–10）作为 backlog 推进。

- 总验收记录：本文件
- 首次发版全量回归留档：[evals/reports/releases/v0.2.0/](../reports/releases/v0.2.0/)
