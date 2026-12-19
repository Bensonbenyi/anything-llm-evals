# 阶段 04 评测执行器（Harness）

> 所属：[阶段 04 评分器与基线](../plan/04-evaluators-and-baseline.md) ｜ 方案依据：`RAG_EVAL_PLAN.md` 5.7 / 6 / 8.4.1

## 文件

| 文件 | 职责 |
|---|---|
| `run.js` | 主执行器：预检/预热 → 应用 variant（System Prompt/检索配置，结束后恢复）→ 逐题调用 AnythingLLM（`POST /api/workspace/:slug/stream-chat`，带 `x-eval-*` header，产生 `rag.chat` trace）→ 确定性评分 → LLM-judge → 回写 Phoenix Dataset Experiment → 聚合/报告/基线快照 |
| `variants.json` + `variants/` | variant 注册表：`baseline`（不变）；`concise-prompt`（在默认 System Prompt 末尾追加 [concise-prompt.v1.txt](variants/concise-prompt.v1.txt) 简洁作答约束）。支持 `workspace_overrides`（topN/similarityThreshold/vectorSearchMode）供后续阶段 05 变体使用 |
| `compare-variants.js` | 同题配对对比：baseline vs variant 的均值/Δ/配对 bootstrap 95% CI/置换检验或 McNemar p 值、拒答指标、按题型切片、成功翻转 trace 索引 |
| `calibrate.js` | judge 校准：在 20 题校准集上运行 judge，对照人工/代理金标计算 Cohen's κ / Spearman / MAE，输出 `calibration-report.json` |
| `build-calibration-bundle.js` | 生成紧凑校准审核材料包（题干/预期/key_facts/gold 证据/回答）供代理审核标注 |
| `recalc-refusal.js` | refusal-v2 离线重算：读取已存 `runs.jsonl` 重算拒答判定与三指标，同步不可答题 `success` 与 aggregate/results，旧结果保留在 `refusal_v1` |
| `build-suite-baselines.js` | 从冻结 200 题基线按题号切片生成 `baseline-quick.json`（smoke 20 题）与 `baseline-full.json`（hidden 40 + regression-full 120 = 160 题） |
| `build-per-question-baselines.js` | 从基线 runs.jsonl 抽取逐题指标生成 `per-question-quick.json` / `per-question-full.json`，供 gate 配对显著性检验 |
| `lib/goldmap.js` | workspace vectorId 重映射：重灌后按语料文档+chunk 文本把冻结 gold_chunk_ids 映射到当前 vectorId，并扩展 chunk 文本索引 |
| `gate.js` | 质量门禁：容差 ε + 配对 bootstrap 显著性双判据；quick 只把确定性指标作硬门槛，full 含语义/拒答；性能/token 仅 WARN；硬错误零容忍（相对基线新增）；小样本切片仅 WARN |
| `bootstrap-workspace.js` | 幂等准备评测 workspace：创建 workspace/API key、基线配置、通过真实上传链路全量灌入 corpus-full-v2 400 篇（5378 chunk） |
| `release.js` | 本地发版全量回归流程：检查 git 干净 → 跑 full → 跑 gate → PASS 后留档到 `evals/reports/releases/<version>/` 并更新趋势索引 |
| `lib/anythingllm.js` | AnythingLLM SSE 调用、SQLite workspace 完整性/历史清空/T6 history 预置 |
| `lib/phoenix.js` | Phoenix REST：Dataset/Example、Experiment、Run、Evaluation、trace/span 回查 |
| `lib/dataset.js` | 套件定义（`quick` = regression-smoke 20；`full` = hidden 40 + regression-full 120；formal-v3-* 分集；robustness）、chunk 映射 |
| `lib/aggregate.js` | 整体/切片聚合、失败样例分类、误差与错误分开统计 |

## 运行前置

1. Phoenix：`docker ps` 确认 `phoenix` 运行；UI `http://localhost:6006`，OTLP `127.0.0.1:4317`。
2. AnythingLLM 带 tracing 启动（与日常 dev server 隔离，示例端口 3002）：

```bash
cd server
NODE_ENV=development EVAL_TRACING_ENABLED=true \
  PHOENIX_PROJECT_NAME=anythingllm-rag-eval \
  PHOENIX_COLLECTOR_ENDPOINT=http://localhost:4317 \
  SERVER_PORT=3002 node index.js
```

3. `server/.env.development` 已配置 `GENERIC_OPEN_AI_MAX_TOKENS=8192`、`LLM_PROVIDER='generic-openai'`、`GENERIC_OPEN_AI_MODEL_PREF='glm-5.3-flash'`、embedding `Xenova/bge-small-zh-v1.5`；API key 仅本地读取，不写入任何 trace/报告。

## 常用命令

```bash
# 评分器自测（无 LLM）
node evals/evaluators/self-test.js

# 冒烟（2 题，跳过 judge，不写 Phoenix）
node evals/harness/run.js --suite formal-v3-regression-smoke --limit 2 \
  --run-id p4-smoke --out-dir evals/artifacts/p4/smoke --no-judge --skip-phoenix-sync

# 正式基线：200 正式题（创建/复用 formal-v3-formal-200 Dataset）
node evals/harness/run.js --suite formal-v3-formal-200 --variant baseline \
  --run-id p4-baseline-200 --judge-model glm-4-flash --judge-concurrency 6 \
  --experiment-name baseline__formal-v3-formal-200__p4-baseline-200 \
  --snapshot-out evals/baselines/baseline.json \
  --report-out evals/reports/baseline-formal-200.md

# 鲁棒性 40 题
node evals/harness/run.js --suite formal-v3-robustness --variant baseline \
  --run-id p4-baseline-robustness --judge-model glm-4-flash --judge-concurrency 6 \
  --experiment-name baseline__formal-v3-robustness__p4-baseline-robustness

# 断点续跑（默认会复用已 ok 的 RAG 结果，只补跑缺失题与未完成 judge）
node evals/harness/run.js --suite formal-v3-formal-200 --variant baseline \
  --run-id p4-baseline-200 --out-dir evals/artifacts/p4/p4-baseline-200 --resume

# concise-prompt variant（已接入，按后续对比实验计划运行；只改变生成侧 System Prompt，检索配置与 baseline 一致，结束后自动恢复）
# 说明：运行前确保 AnythingLLM 服务以 EVAL_TRACING_ENABLED=true 启动；suite/run-id/out-dir 按实验计划填写
node evals/harness/run.js --suite <suite> --variant concise-prompt \
  --run-id <run-id> --out-dir evals/artifacts/<run-id> \
  --judge-model glm-4-flash --judge-concurrency 8 --warmup 2 \
  --experiment-name concise-prompt__<suite>__<run-id>

# 阶段 06：本地门禁（quick 示例；full 用 baseline-full / per-question-full）
node evals/harness/run.js --suite quick --variant baseline --run-id local-quick \
  --out-dir evals/artifacts/ci/quick --base-url http://localhost:3002 --no-judge --skip-phoenix-sync
node evals/harness/gate.js --suite quick \
  --baseline evals/baselines/baseline-quick.json \
  --per-question-baseline evals/baselines/per-question-quick.json \
  --current evals/artifacts/ci/quick/results.json \
  --out evals/artifacts/ci/quick/gate.json --markdown evals/artifacts/ci/quick/gate.md

# 阶段 06：本地发版前全量回归（工作区必须干净；gate PASS 后写入 evals/reports/releases/<version>/）
node evals/harness/release.js --version v0.2.0

# 与 baseline 同题配对对比（variant 结果生成后执行）
node evals/harness/compare-variants.js \
  --baseline evals/artifacts/p4/p4-baseline-200/runs.jsonl \
  --variant evals/artifacts/<run-id>/runs.jsonl \
  --baseline-label baseline --variant-label concise-prompt \
  --out evals/artifacts/<run-id>/comparison.json \
  --report evals/reports/concise-prompt-vs-baseline.md
```

## 关键口径

- **variant 管理**：variant 定义在 `evals/harness/variants.json`；`concise-prompt` 只追加 `concise-prompt.v1.txt` 到 workspace `openAiPrompt`（`final_prompt_sha256` 写入 preflight-report/run-manifest/Phoenix Experiment metadata/快照），跑完 `finally` 恢复原 prompt；检索配置（topN=4、similarityThreshold=0.25、vectorSearchMode=default）由 preflight 校验与 baseline 一致。
- **每题隔离**：开始前清空 `workspace_chats`；T6 按题目 `history` 预置真实多轮历史；结束后清空；按题切换 `chatMode`（T6=chat，其余=query；以题目字段为准）。
- **重试与 error**：单题异常重试 1 次；仍失败记 `status=error`，与答错分开统计，error 不进入质量指标分母，error_rate 单独报告。
- **trace 读取**：按 `eval.run_id + eval.case_id` 从 Phoenix 回查 `rag.chat` 根 span，读取 `retrieval.vector_search.candidates`、`retrieval.similarity_search.selected`、`context.backfill.backfilled`、`context.assemble.final_chunk_ids`、`llm.generate` token/TTFT；原始 span 摘要存入 `traces/<qid>.json`。
- **Phoenix 写回**：`POST /v1/datasets/{id}/experiments` 创建 Experiment（metadata 绑定 run/variant/版本/评分器/judge 版本），每题 `POST /v1/experiments/{id}/runs`（`trace_id` 关联真实 trace），每个评分器 `POST /v1/experiment_evaluations`（`annotator_kind` = CODE/LLM）。同一 run_id 可幂等重同步。
- **报告产物**：`runs.jsonl`（逐题完整记录）、`results.json`、`aggregate.json`、`failure-samples.json`、`preflight-report.json`、`phoenix-sync.json`、`run-manifest.json`、`report.md`（或 `--report-out` 指定位置）。
- **基线快照**：`--snapshot-out evals/baselines/baseline.json`，绑定 corpus 指纹、dataset/qset 版本、配置、模型/embedding/reranker 标识、git commit、硬件、评分器/judge 版本、Phoenix experiment id、整体指标 + CI + 切片。
- **样本量提示**：切片 `n < 30` 自动标注“样本量不足30，仅供参考”。

## 阶段 06 CI 口径（2026-12-19）

- 云端只跑 PR quick 门禁（`.github/workflows/rag-eval.yaml`）：20 题、judge 关闭、确定性指标硬门槛、临时 Phoenix 只采 trace、不写回 Experiment；报告上传 artifact 并自动评论 PR。
- workspace 灌库状态与本地模型走 GitHub Actions 缓存：`.github/workflows/seed-eval-workspace.yaml` 在 main 分支灌库并保存缓存；cache key 绑定语料文件 + TextSplitter/EmbeddingEngines/files/vectorDbProviders/lance/collector 解析相关代码，不绑定 `evals/` harness。
- full 全量回归不在云端跑：发版前本地执行 `release.js`，依赖本地 AnythingLLM（env 见上）+ 本地 Phoenix（trace API 6006）。
- 重灌后 vectorId 变化由 `lib/goldmap.js` 自动重映射；若分块结果与冻结 chunks.jsonl 不一致（如 TextSplitter/embedding 改动），会明确报错要求重建数据集/基线。
