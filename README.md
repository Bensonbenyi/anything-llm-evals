# RAG / Agent 质量评测体系（基于 AnythingLLM）

> 为 AnythingLLM 的 RAG 链路搭建的一套**可复现、可追溯、可自动挡回归**的评测与优化实验体系：覆盖自建评测语料/题库、五层指标体系、确定性评分器 + 校准 LLM-judge、OpenTelemetry/Arize Phoenix 全链路 Trace、单变量配对显著性实验、以及 GitHub Actions PR 门禁与本地发版全量回归。

[实测截图](#实测截图) ｜ [评测资产总览](evals/README.md) ｜ [完整评测方案](RAG_EVAL_PLAN.md) ｜ [分阶段实施计划](evals/plan/00-README.md) ｜ [基线报告](evals/reports/baseline-formal-200.md) ｜ [实验总结](evals/reports/p5-summary.md) ｜ [门禁有效性验证](evals/reports/gate-validation/README.md)

> 仓库中的 `server/`、`frontend/`、`collector/` 为被测系统 AnythingLLM 的快照（MIT），本项目的核心产出在 `evals/`、`server/utils/eval/`、`server/__tests__/evals/` 与 `.github/workflows/rag-eval.yaml`。

---

## 项目速览

| 维度 | 内容 |
|---|---|
| 评测对象 | AnythingLLM RAG 检索 / 上下文组装 / 生成 / 拒答链路（`glm-5.3-flash` 生成，`bge-small-zh-v1.5` 向量，本地 ONNX embedding） |
| 语料 | 自建虚构中文语料 **400 篇**（8 领域 × 50 篇，PDF/DOCX/XLSX/MD 四格式），**5,378 chunks**（500/20），账本驱动生成 + 程序校验 + 独立 AI 审计 + 抽检 |
| 题库 | **200 正式题**（T1–T9 九类任务：事实检索/语义理解/多跳/表格数值/摘要/多轮/T7 无答案/抗干扰/版本冲突）+ **40 鲁棒性题**（6 场景）；Dev 40 / Regression 120 / Hidden 40 文档隔离 |
| 指标体系 | 五层：L1 检索 → L2 上下文 → L3 生成/拒答 → L4 性能与成本 → L5 端到端；确定性评分优先，LLM-judge 只做语义判定并单独校准冻结 |
| 可观测性 | OpenTelemetry → Arize Phoenix：每题一条 Trace，8 个 span（routing / embedding / vector_search / rerank / backfill / assemble / llm.generate 等） |
| 实验平台 | 单变量配对实验：bootstrap 95% CI、置换检验、McNemar；所有数字可追溯到 Phoenix Experiment + traceId |
| 自动化 | PR 20 题 quick 门禁（确定性指标硬门槛 + 自动 PR 评论）+ 本地发版 160 题 full 回归 + 40 个评分器/埋点单测（<1s） |

---

## 评测体系设计

1. **先建"可信的尺子"，再测系统**
   - 确定性评分器优先：检索 Hit/Recall/nDCG/MRR/MAP、Context Hit、EM/F1、拒答规则、时延/token 全部零成本、零随机性；
   - LLM-judge（`judge-rag.v1` / `glm-4-flash`，temperature=0，不与被测模型相同）在 20 题金标校准集上：verdict **κ=1.0**、key_fact **κ=0.9305**、整体连续分 **Spearman=0.849**；prompt/模型/rubric 版本冻结，变更必须升版重校准；
   - 错误（error）与答错（wrong）严格分开统计，error 率本身纳入门禁，避免"报错逃避评分"。

2. **真实可复现的工程验证**
   - 独立重跑验证：20 题检索/上下文确定性指标 **20/20 逐题完全一致**，judge 152 对分数平均绝对差 0.0076；
   - 门禁有效性做了"人为退化"实验：临时丢弃检索 top2 结果 → **6 项硬门槛 FAIL（exit=1，0 error）**；恢复后重跑 **PASS（Δ=0）**；
   - 门禁不是简单比均值：采用"最小容差 ε + 配对 bootstrap 显著性"双判据，小样本切片降级 WARN，性能类只 WARN 不阻断。

3. **严谨的对比实验设计（正负结果都保留）**
   - 每个实验只改一个变量、同题配对、Dev 40 选点 / Hidden 40 确认、先预热、judge 版本冻结；
   - 发现并保留了一个**负面结果**：英文 reranker 在中文语料上反而让 Recall@4 从 0.3654 掉到 0.1966、首字时延增加约 3.7s，因此如实判定"不建议默认开启"，并进一步设计中文 reranker 诊断计划。

4. **CI / 发版闭环**
   - GitHub Actions PR quick 门禁：corpus 已入库，Actions 缓存灌好的 workspace 与本地模型；临时 Phoenix 只采 trace，报告作为 artifact 上传并自动评论 PR 指标 diff；
   - 本地发版 full 回归：`release.js` 绑定干净 commit，跑 160 题全量 judge → gate → 通过后留档到 `evals/reports/releases/<version>/` 形成趋势；
   - 评分器/埋点契约单测并入既有 `yarn test`：4 个套件 40 个用例，0.8s 全绿。

---

## 实测截图

> 截图均采自本机 Phoenix 实例（project `anythingllm-rag-eval`）里的真实运行记录，不是示意图；对应数据与 `evals/artifacts/`、各报告为同源产物。

### 一条评测 Trace 的完整链路

题目 `v3-t9-d8-0010`（v0.2.0 发版全量回归中的一道 T9 版本冲突题，run `release-v0.2.0-8397739`）的 Trace 详情：一次 `rag.chat` 下展开 8 个 span（`rag.routing` → `retrieval.similarity_search`（含 `embedding.query` / `retrieval.vector_search`）→ `context.backfill` → `context.assemble` → `llm.generate`），耗时 8.8s。

![Phoenix Trace 详情](evals/reports/figures/screenshots/phoenix-trace-overview.png)

根 span 的评测属性（`eval.variant` / `eval.corpus_id` / `eval.case_id` / `eval.run_id`），把每次调用与冻结语料、题集、运行批次绑定：

![Phoenix Trace 评测属性](evals/reports/figures/screenshots/phoenix-trace-eval-attributes.png)

`llm.generate` span 的模型与用量属性（`glm-5.3-flash`、prompt 1,332 tokens、completion 667 tokens、TTFT 29 ms，以及返回的 sources chunk 列表）：

![Phoenix llm.generate span 属性](evals/reports/figures/screenshots/phoenix-span-llm-generate.png)

### Phoenix Experiment：发版全量回归（v0.2.0，160 题）

release v0.2.0 全量 160 题回归的 Experiment（`baseline__formal-v3-full__release-v0.2.0-8397739`）：顶部是各指标均值图表，下方逐题对照输入 / 参考要点 / 模型回答（示例为 T1 事实检索题）。

![Phoenix Experiment：release v0.2.0](evals/reports/figures/screenshots/phoenix-experiment-release-v0.2.0.png)

### 四组对比实验图表

topN 参数扫描（Dev 40）：检索召回随 topN 上升，但上下文 token 成本同步增长，用于选拐点：

![topN 参数扫描](evals/reports/figures/p5-exp2-topn-sweep.svg)

各实验质量 vs 时延（帕累托图，左上更优；完整数据与 p 值见 [实验总结](evals/reports/p5-summary.md)）：

| 实验 1：rerank on/off（负面结果） | 实验 2 确认：topN=6（Hidden 40） |
|---|---|
| ![实验 1 帕累托图](evals/reports/figures/p5-exp1-pareto.svg) | ![实验 2 确认帕累托图](evals/reports/figures/p5-exp2-hidden-pareto.svg) |
| **实验 3：rerank 候选上限 50→20** | **实验 4：concise-prompt** |
| ![实验 3 帕累托图](evals/reports/figures/p5-exp3-pareto.svg) | ![实验 4 帕累托图](evals/reports/figures/p5-exp4-pareto.svg) |

---

## 基线与实验数据

### 基线（formal-v3.0，200 题，199 ok / 1 error）

| 层 | 指标 | 基线值 |
|---|---|---:|
| L1 检索 | Hit@4 / Recall@4 / nDCG@4 / MRR | 0.4153 / 0.3176 / 0.2731 / 0.3060 |
| L1 检索 | 空召回率 | 58.47% |
| L2 上下文 | Context Precision / Context Recall（judge） | 0.7336 / 0.6964 |
| L3 生成 | Faithfulness / Correctness / Key Fact Coverage | 0.7496 / 0.6945 / 0.7375 |
| L5 端到端 | Success Rate / Success Score | 0.6734 / 0.7167 |
| 拒答（refusal-v2） | 拒答正确率 / 误答率 / 过度拒答率 | 0.9375 / 0.0625 / 0.2787 |
| L4 性能 | E2E P50 / P95；均值总 token | 12,204 / 45,703 ms；2,370.8 tokens/题 |

> 鲁棒性 40 题：success_rate 0.525，correctness 0.545，faithfulness 0.6875（失败样例与切片见 [baseline-robustness.md](evals/reports/baseline-robustness.md)）。

### 四组单变量对比实验（同题配对，Hidden 40，见 [实验总结](evals/reports/p5-summary.md)）

| 实验 | 变量 | 结果摘要 |
|---|---|---|
| 1 | rerank on/off | **负面结果**：Recall@4 0.3654→0.1966（p=0.041），nDCG@4 0.3087→0.1569（p=0.041），TTFT 1.07s→4.80s；判定不建议默认开启 |
| 2 | topN 扫描 2/4/6/8/10 | Dev 推荐 topN=6；Hidden 确认 correctness 0.665→0.76（Δ=+0.095，**p=0.0316 显著**），success 0.675→0.75，过度拒答 0.3077→0.2308 |
| 3 | 代码优化：rerank 候选上限 50→20 | rerank 耗时均值 3.67s→1.59s（**-57%**，p=0.0002），TTFT 4.80s→2.65s；质量无显著下降（correctness p=0.475） |
| 4 | 提示词优化 concise-prompt | 质量持平（success 0.675→0.675），回答字数 **-45.2%**、completion tokens **-42.1%**、E2E **-39.7%**（均 p=0.0002）；过度拒答变化不显著 |

### 首次发版全量回归（v0.2.0，2026-12-19）

- **160 题**（Hidden 40 + Regression-full 120，全量 LLM-judge）：ok 160 / error 0 / judge_error 0
- 门禁结果：**PASS**（0 项硬门槛失败，17 条 WARN 均为小样本切片或性能/token 记录）
- 指标：success_rate **0.675** / correctness **0.6675** / faithfulness **0.7416** / recall@4 0.2821 / nDCG@4 0.2505
- Phoenix Experiment：`baseline__formal-v3-full__release-v0.2.0-8397739`（160 runs / 4,160 evaluations）
- 留档：[report.md](evals/reports/releases/v0.2.0/report.md) ｜ [gate.md](evals/reports/releases/v0.2.0/gate.md) ｜ [趋势索引](evals/reports/releases/index.md)

---

## 仓库结构与关键入口

```
evals/
├── plan/             # 分阶段实施计划 01–07 + 后续规划 08–10（reranker/BM25/在线评测）
├── schema/           # V3 题集 Schema + 校验器（--self-test）
├── corpus-full/      # 400 篇语料源/成品/账本/知识卡/生成与审计规则
├── corpus-robustness/# 鲁棒性 overlay 语料（51 篇）
├── datasets/         # 冻结数据集：chunks / 题集 / 指纹 / dataset-version
├── evaluators/       # 确定性评分器 + LLM-judge prompt/版本/校准记录
├── harness/          # 执行器 run.js / gate.js / release.js / compare-variants.js / bootstrap-workspace.js
├── baselines/        # 冻结基线快照（formal-200 / quick / full / 逐题）
└── reports/          # 基线、四份对比实验、校准、复现性、门禁验证与发版留档
server/utils/eval/    # OTEL tracing 埋点（默认关闭，EVAL_TRACING_ENABLED 开启）
server/__tests__/evals/ # 评分器与埋点契约单测
.github/workflows/rag-eval.yaml          # PR quick 门禁 + 自动评论
.github/workflows/seed-eval-workspace.yaml # workspace/模型缓存种子
```

**快速自检（无需 LLM 调用）：**

```bash
node evals/evaluators/self-test.js                 # 评分器自测
node evals/schema/validate_questions_v3.py --self-test
yarn test server/__tests__/evals                   # 4 套件 40 用例
```

完整运行需要本地 AnythingLLM + Phoenix + 模型 API Key（配置在 `server/.env.development`，不入库）；步骤见 [evals/README.md](evals/README.md)、[evals/ENVIRONMENT.md](evals/ENVIRONMENT.md) 与 [evals/harness/README.md](evals/harness/README.md)。

---

## 诚实声明与后续

- 离线评测 ≠ 线上体验：当前题库/语料为合成的中文单语料域，真实流量分布、线上 A/B 与在线漂移监控尚未实施（见后续规划 [阶段 10](evals/plan/10-online-evaluation.md)）；
- judge 为代理审核（非人类双人标注），单维 faithfulness Spearman=0.61 已如实记录；n=40 实验统计功效有限；生成 temperature=1 存在随机波动；性能数据依赖本机 M1/8GB 环境，单轮测量；
- 归档的负面结果与失败样例（如 rerank-on、D6 英文文档弱项、基线 1 条 error）均未隐藏；
- 后续规划已落盘：[阶段 08 reranker 诊断与中文重排](evals/plan/08-reranker-diagnosis-and-optimization.md)、[阶段 09 BM25 混合检索](evals/plan/09-hybrid-retrieval-bm25.md)、[阶段 10 在线评测设计](evals/plan/10-online-evaluation.md)。

**致谢与许可**：被测系统基于 [AnythingLLM](https://github.com/Mintplex-Labs/anything-llm) 快照（MIT License，见 [LICENSE](LICENSE)）；评测语料均为虚构合成，无真实企业数据与个人隐私；评测 Trace 与报告中不含 API Key 或密钥。
