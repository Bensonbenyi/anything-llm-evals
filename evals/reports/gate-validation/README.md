# 阶段 06 门禁有效性验证：人为退化拦截 + 恢复放行（2026-12-19）

> 对应计划：[阶段 06](../../plan/06-automation-regression.md) 任务 14/15（DoD：一次人为制造的质量退化能被门禁拦截，恢复后能放行）。
> 环境：本地 AnythingLLM（server 3002，`EVAL_TRACING_ENABLED=true`）+ collector 8888 + Phoenix 6006/4317；workspace `rag-eval-corpus-full-v2`（400 篇 / 5378 chunk）；suite=`quick`（regression-smoke 20 题，`--no-judge --skip-phoenix-sync`）；门禁基线 `baseline-20261218-refusal-v2-quick`。

## 结论

| 轮次 | 代码状态 | run_id | gate 结论 | 退出码 | 硬门槛失败 | 说明 |
|---|---|---|---:|---:|---:|---|
| 退化 | 临时补丁（见 `degradation.patch`） | `gate-validation-degraded` | **FAIL ❌** | 1 | 6 | 检索指标确定性下降且统计显著，20/20 题正常完成（0 error） |
| 恢复 | 恢复为仓库 HEAD 代码 | `gate-validation-recovered` | **PASS ✅** | 0 | 0 | 确定性指标与基线完全一致（Δ=0），3 条性能 P95 WARN 不阻断 |

## 退化方式（真实执行链路，不绕过系统）

临时修改 `server/utils/vectorDbProviders/lance/index.js` 的 `similarityResponse`：保留向量检索调用与 span，但在组装上下文时**丢弃排序最高的前 2 个结果**（`if (idx < 2) return;`，补丁全文见 [degradation.patch](degradation.patch)），然后重启 server 跑 quick。验证后已 `git checkout` 恢复，`git diff` 为空。

> 注：最初尝试“过滤掉全部检索结果”时，AnythingLLM 命中“无相关文档”短路分支，只返回 `textResponse` 不发 `finalizeResponseStream`，harness 记为 `partial` 错误而非指标退化，因此改用“丢弃排序前 2 个结果”的退化方式（更贴近真实的检索截断/排序回归）。

## 退化轮指标 diff（gate FAIL）

20 题全部 ok、0 error（说明不是靠报错挡住，而是指标下降被双判据拦截）：

| 指标 | 基线 | 退化后 | Δ | 配对 95% CI | 判定 |
|---|---:|---:|---:|---|---|
| Hit@k | 0.4444 | 0.2222 | -0.2222 | [-0.4444, -0.0556] | FAIL |
| Recall@k | 0.3333 | 0.1111 | -0.2222 | [-0.3889, -0.0741] | FAIL |
| nDCG@k | 0.3019 | 0.1116 | -0.1903 | [-0.3752, -0.0214] | FAIL |
| MAP@k | 0.2577 | 0.0833 | -0.1744 | [-0.3580, -0.0093] | FAIL |
| 空召回率 | 0.5556 | 0.7778 | +0.2222 | [0.0556, 0.4444] | FAIL |
| Context Hit | 0.4444 | 0.2222 | -0.2222 | [-0.4444, -0.0556] | FAIL |

WARN 35 条：性能 P95（仅记录）+ 小样本切片（n<30 降级为 WARN），均不阻断。

## 恢复轮（gate PASS）

恢复代码并重启 server 后重跑：确定性指标与基线全部一致（Δ=0，配对 CI [0,0]），0 FAIL；仅 3 条性能 P95 WARN（`e2e_ms` / `ttft_ms` / `llm_generate_ms`，按决策性能类只记录 WARN、不参与 FAIL）。

## PR 评论展示验证

`degraded/pr-comment.md` 与 `recovered/pr-comment.md` 按 `.github/workflows/rag-eval.yaml` 评论步骤的同一逻辑生成（`<!-- rag-eval-gate -->` 标记 + 运行链接头 + `gate.md` 全文），已确认退化评论包含 **FAIL**、失败项表格与关键指标 diff，恢复评论包含 **PASS**。实际 GitHub PR 评论将在首次 Actions 运行后生成。

## 留档文件

```
evals/reports/gate-validation/
├── README.md                   # 本说明
├── summary.json                # 两轮 gate 结论与失败项机读摘要
├── degradation.patch           # 退化临时补丁（已恢复，未入库到 server 代码）
├── degraded/                   # 退化轮产物：report.md、gate.md/json、aggregate.json、results.json、preflight-report.json、run-manifest.json、pr-comment.md
└── recovered/                  # 恢复轮产物（同上）
```

复现命令见 [evals/harness/README.md](../../harness/README.md) 与 [evals/README.md](../../README.md)（本地服务启动后依次跑 quick → gate；退化轮需先临时应用 `degradation.patch` 并重启 server）。
