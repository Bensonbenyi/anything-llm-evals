# 阶段 06：评测自动化与回归门禁（CI 接入）

> 所属：[实施计划索引](00-README.md) ｜ 上一阶段：[05 版本对比实验](05-version-comparison-experiments.md) ｜ 下一阶段：[07 总验收与规模化](07-final-acceptance-and-scale.md)
> 对应方案：第 9 章 Phase 4、第 8 章全章
> 目标：让评测从"一次性报告"变成"持续防退化"——三层自动化进入 CI，人为制造的质量退化必须能被门禁拦截。

---

## 前置依赖

- 阶段 04 的基线快照 `evals/baselines/baseline.json` 已冻结。
- 阶段 05 证明执行器与评分器在真实实验中稳定可用。

## 已确认的执行口径（2026-12-19 决策记录）

> 与下文原计划文本冲突处，以本节为准。

1. **拒答口径（refusal-v2）**：采用“确定性规则为主 + LLM judge 兜底”。
   - 规则改为按句判断回答结构：拆句、区分“实质作答句 / 拒答句 / 限定说明句”，只有回答主体是拒答（没有实质作答）才判拒答；正文答了、结尾补一句“资料未提及/无法确认”不算拒答。
   - 规则拿不准的边界题（如开头拒答但后面给了部分事实、仅有模糊措辞）交 judge 复核；judge 复核 prompt 独立版本化并配小校准金标。
   - 规则升版后**离线重算**基线 200 题与阶段 05 四个实验（基于本地已存 `runs.jsonl`，不重跑 RAG），更新 `baseline.json` 的 `evaluator_versions.refusal` 与受影响报告，旧口径数字保留但标版本。
2. **门禁分层**：
   - PR `quick` 门禁只把**确定性指标**（检索/上下文/确定性引用/硬错误/error 率）作为硬门槛；
   - 依赖生成回答的指标（judge 语义分、success_rate、拒答三指标、时延/RSS 等）在**发版全量回归**时判定，不进入 PR 硬门禁（避免 n=20 下双判据统计功效低导致误判）。
3. **触发方式调整（取消 nightly）**：
   - 取消每晚定时的 `full` 全量回归，控制成本；
   - `full`（Hidden 40 + Regression-full 120 = 160 题，全量评分 + 性能）仅在**版本发布前/发布时**触发（release tag + `workflow_dispatch` 手动入口）；
   - 趋势改为按发版记录（每次发版留存指标），不做每晚曲线。
4. **Phoenix 口径**：
   - PR `quick`：起临时 Phoenix 仅用于收集 trace 计算检索指标；**不写回 Experiment**（`--skip-phoenix-sync`），报告作为 CI artifact 上传；
   - 发版 `full`：**写回 Experiment**（需持久化 Phoenix，供发版前查看与留档）。
5. **数据规模**：`quick` = regression-smoke 20 题（不跑 200 题）；`full` = 160 题；200 题基线作为冻结参照，其逐题记录按题号切片得到 quick/full 基线（smoke 20 题在基线中全为 ok）。

### 2026-12-19 补充决策（PR quick 云端 + full 本地发布）

> 与上文冲突处，以本节为准。

6. **语料入库**：改为冻结语料/数据集直接提交进 git（调整 `.gitignore`）：`evals/corpus-full/` 的 sources/files/ledgers/knowledge/manifest/source-sha256，`evals/corpus-robustness/`，`evals/datasets/`（corpus-full-v2 与 corpus-robustness 的 chunks/题集/指纹）。仅 `evals/artifacts/` 等临时产物继续忽略。CI 不再需要外部数据源。
7. **全量灌库 + 缓存复用**：quick 与 full 都使用 corpus-full-v2 全量 400 篇（5378 chunk）。CI 用 GitHub Actions cache 缓存灌好的 workspace 状态（`server/storage/{lancedb,anythingllm.db,documents,vector-cache}`）和本地模型（`server/storage/models`）；缓存 key 绑定语料指纹 + 分块/embedding 参数 + 灌库相关被测代码（TextSplitter / EmbeddingEngines / files / vectorDbProviders / collector 解析），不绑定 `evals/` harness。种子 workflow 在 main 分支灌库并保存缓存，PR quick 只还原缓存；未命中时自动灌库兜底。
8. **vectorId 重映射**：灌库每次生成新的随机 `vectorId`，冻结题集的 `gold_chunk_ids` 与之解耦。harness 新增通用重映射：按语料文档 + chunk 文本把冻结 chunk id 映射到当前 workspace 的真实 vectorId，同时扩展 chunk 文本索引供检索/上下文/judge 使用；若分块结果与冻结 `chunks.jsonl` 不一致（如 TextSplitter 改动）则明确报错提示需重建数据集/基线。
9. **full 全量回归改在本地执行，不再跑云端 full**：
   - 云端 CI 只保留 **PR quick 门禁**（`.github/workflows/rag-eval.yaml`，确定性指标硬门槛，judge 关闭，临时 Phoenix 仅采 trace、不回写 Experiment，报告作为 artifact 并自动评论 PR）+ 种子缓存 workflow（`.github/workflows/seed-eval-workspace.yaml`）；
   - 新增本地发布流程 `evals/harness/release.js`：校验工作区干净且绑定发布 commit → 本地跑 full（hidden 40 + regression-full 120，全量 judge）→ 跑 gate → 通过后把报告/门禁结论写入 `evals/reports/releases/<version>/` 留档（趋势按发版记录，不设云端 full、不做 nightly）；
   - 不再需要云端持久 Phoenix；本地直接用已有持久 Phoenix 采 trace/可选回写 Experiment。
10. **性能类指标只记录 WARN**：full 门禁里时延（TTFT P95 / E2E P95 等）与 token/成本类指标只输出 WARN，不参与 FAIL；确定性/语义/拒答指标按容差 + 配对显著性双判据判定。
11. **Judge 模型不更换**：继续使用 `glm-4-flash`（`judge-rag.v1` / `rag-semantic-v1`），基线无需重判。
12. **清理上游遗留 workflow**：删除 `sponsors.yaml`、`build-and-push-image.yaml`、`build-and-push-image-semver.yaml`、`build-qa-tag.yaml`、`cleanup-qa-tag.yaml`；保留 `run-tests.yaml`、`lint.yaml`、`check-package-versions.yaml`、`check-translations.yaml`。

### 已完成的前置准备（2026-12-19）

- **refusal-v2 已实现并离线重算**：`evals/evaluators/refusal.js` 按句判断回答主体，规则拿不准时由 `evals/evaluators/refusal-judge.js` + `prompts/refusal-judge.v1.md` 兜底；`evals/harness/recalc-refusal.js` 对基线 200、鲁棒性 40、repro-smoke 与阶段 05 全部 runs 离线重算（旧结果保留在记录 `refusal_v1` 字段）；基线/阶段 05 报告已重生成。记录见 [refusal-v2-recompute.md](../reports/refusal-v2-recompute.md)、`evals/artifacts/refusal-v2-recalc-summary.json`。基线 `snapshot_id` 更新为 `baseline-20261218-refusal-v2`（过度拒答率 0.3552→0.2787，pending=0）。
- **quick / full 基线切片已生成**：`evals/harness/build-suite-baselines.js` 从 200 题基线切片，产出 [baseline-quick.json](../baselines/baseline-quick.json)（regression-smoke 20 题，全部 ok）与 [baseline-full.json](../baselines/baseline-full.json)（hidden 40 + regression-full 120 = 160 题，159 ok + 1 error）；已验证 `quick ⊂ full ⊂ formal-200`。

### 待确认项（2026-12-19 已全部拍板，见上节补充决策）

- ~~**quick 语料灌库方式**~~ → 已定：全量 400 篇灌库 + workspace 缓存复用。
- ~~**judge 模型是否更换**~~ → 已定：不更换，继续 `glm-4-flash`。遗留小项：`refusal-judge.v1` 兜底 prompt 尚未做校准集评估（存量 579 条记录未触发该兜底，优先级低，后续单独处理）。

### 实施进展（2026-12-19）

- 已落地：T1 单测 `server/__tests__/evals/`；quick/full suite；`gate.js` + 逐题基线 `per-question-{quick,full}.json`；gold chunk 重映射 `lib/goldmap.js`；`bootstrap-workspace.js`（全量灌库+幂等）；本地发版流程 `release.js`；CI workflow `rag-eval.yaml`（PR quick）与 `seed-eval-workspace.yaml`（缓存种子）；语料/数据集入库；旧 workflow 清理。
- 本地环境已从原项目 原项目目录 迁回（`.env.development`、`server/storage` 的 DB/LanceDB/文档/vector-cache/模型、`node_modules`），workspace `rag-eval-corpus-full-v2` 5378 chunk 与冻结 `chunks.jsonl` 完全对齐；已本地跑通 20 题 quick + gate（确定性指标与基线完全一致，PASS，artifacts 见 `evals/artifacts/env-check-quick/`）。
- 已完成门禁有效性验证（2026-12-19 本地）：人为退化（检索丢弃排序前 2 个结果）被 quick+gate 拦截（6 项硬门槛 FAIL、exit=1、0 error），恢复代码后重跑 PASS（Δ=0、exit=0）；两次报告与 PR 评论预览留档于 [gate-validation](../reports/gate-validation/README.md)。
- 云端 CI 已验证（2026-12-19）：种子 workflow `Seed eval workspace cache` 在 `main` 上运行成功（run `50457542304` / `50464462324`）；PR quick 门禁在测试 PR #1（分支 `test/quick-gate-pr`）运行成功（run `50466196127`，全部步骤 success：quick 20 题通过、gate PASS、PR 评论已由 github-actions[bot] 发布、artifact 上传成功）；验证完成后已关闭测试 PR #1 并删除测试分支。
- 首次本地发版全量回归已完成（2026-12-19，v0.2.0）：160 题（Hidden 40 + Regression-full 120）全部 ok（0 error / 0 judge_error），full gate **PASS**（0 FAIL / 17 WARN），结果写回 Phoenix Experiment `baseline__formal-v3-full__release-v0.2.0-8397739`，留档见 [reports/releases/v0.2.0/](../reports/releases/v0.2.0/) 与 [releases/index.md](../reports/releases/index.md)；验收记录见 [reports/final-acceptance.md](../reports/final-acceptance.md)。

## 任务指令

### 1. T1：评分器与埋点契约单测（并入现有 yarn test）

1. 为全部确定性评分器与聚合函数编写单元测试，放在 `server/__tests__/evals/`，随现有 `yarn test` 秒级执行（第 8.3 节）。覆盖正常路径与边界：空 gold、空候选、全错排序、k 大于候选数、拒答规则的中英文与礼貌性拒答变体等。
2. 编写埋点契约测试：`EVAL_TRACING_ENABLED` 未开启时 `withSpan` 直通且无额外开销；开启时包装后的 `performSimilaritySearch` 返回结构与原实现完全一致（contextTexts/sources/message 不变）；span 属性不含密钥与超长全文。
3. **慢评测脚本（调 LLM/embedding、灌库）绝不放入 `__tests__`**，避免拖慢并污染现有 jest 体系（第 8.2 节）。

### 2. T2/T3：quick / full 两套回归 suite

4. 在执行器上实现 suite 分层（第 8.4.3 节）：
   - `quick`：corpus-full + regression-smoke（约 20 题）+ 确定性指标全量 + LLM-judge 仅抽约 5 题，用于 PR 门禁；
   - `full`：corpus-full + Hidden 40 + Regression-full 120 + 全量 LLM-judge + 性能压测，用于 nightly 与发版前。
5. 两个 suite 都输出统一格式的报告 JSON/Markdown（含与基线的 diff 和失败样例），供门禁与 PR 评论消费。

### 3. 门禁判定（gate）

6. 实现 `evals/harness/gate.js`：读取基线快照与本次报告，按第 8.4.2 节规则表逐项判定——**容差 ε 与统计显著性双判据**同时满足才 FAIL；时延类指标用相对容差（+15%）；硬错误率零容忍，任何新增硬错误直接 FAIL。
7. 样本量不足的切片（如 T7）只降级为 WARN，不阻断合并。
8. 门禁输出机器可读结论（pass/fails 列表）与人可读摘要，供 CI 退出码与 PR 评论使用。

### 4. CI 集成（新增独立 workflow，不动现有 CI）

9. 参照现有 `run-tests.yaml` 的结构与 Node 版本，新增 `.github/workflows/rag-eval.yaml`（第 8.5 节）：
   - PR 触发且带路径过滤（仅 chats/vectorDbProviders/TextSplitter/evals 等相关路径改动时跑 quick）；
   - nightly 定时跑 full，另保留手动触发入口；
   - 复用 rerank/embedding 模型缓存，避免每次冷启动下载；
   - 报告作为 artifact 上传（无论成败）；
   - 密钥走 CI secrets；若不宜在 CI 使用云 API，改用本地 Ollama + 本地 embedding 实现零外部依赖回归。
10. 实现 PR 自动评论：贴"门禁结论 + 关键指标 diff 表"，让评审一眼看到质量变化（第 8.8 节）。
11. 按第 8.6 节触发矩阵自查：无关改动不触发评测、主干合并与夜间跑 full、发版前三层全跑。

### 5. Flaky 治理与趋势

12. 落实第 8.7 节：确定性优先、温度=0、关键判定 3 次多数投票、单题异常重试 1 次后记 error、error 与 wrong 分开统计且 error 率纳入门禁、每个 variant 独立 namespace/DB。
13. 将每次 nightly 指标留存（写回 Phoenix 或时序存储），形成随 commit 漂移的趋势曲线，用于发现渐进式退化。

### 6. 门禁有效性验证（本阶段关键验收动作）

14. **人为制造一次质量退化**（例如临时调坏 similarityThreshold 或破坏检索返回），跑 quick + gate，确认门禁 FAIL 且 PR 评论正确展示退化指标。
15. 恢复正常后重跑，确认门禁 PASS。两次结果连同报告一并留存，作为"门禁真的能挡回归"的证据。

## 交付物

- `server/__tests__/evals/` 单测（评分器 + 埋点契约），随 `yarn test` 运行。
- `evals/harness/run.js` 的 quick/full suite、`evals/harness/gate.js`。
- `.github/workflows/rag-eval.yaml` + PR 自动评论。
- 人为退化被拦截 / 恢复后放行的两次验证报告。
- nightly 趋势留存机制。

## 完成标准（DoD）

- [x] 一次人为制造的质量退化能被门禁拦截，恢复后能放行（两次记录见 [gate-validation](../reports/gate-validation/README.md)，2026-12-19 本地完成）。
- [x] PR 上可见门禁结论与关键指标 diff；报告 artifact 可取（PR #1 云端 run `50466196127`：gate PASS + bot 自动评论 + artifact 上传成功；测试 PR 已关闭留档）。
- [x] T1 单测随 `yarn test` 全绿，且未拖慢/污染现有测试与 lint 流程（`server/__tests__/evals/` 4 个套件 40 个用例，2026-12-19 实测 0.8s 全绿）。
- [x] quick 成本可控（小语料 + judge 抽检），full 只在发版前运行（口径调整见"已确认的执行口径"：取消 nightly，full 走本地 `release.js`）。
- [x] error 与 wrong 分开统计，小样本切片仅 WARN（gate 单测 + [gate-validation](../reports/gate-validation/README.md) 中 20 题 0 error、35 条 WARN 不阻断）。

## 防坑提示

- 只看容差会把噪声当回归、只看显著性会放过微小真实退化——双判据缺一不可。
- 单题报错绝不允许被算作"答错"混入质量指标，否则可以用报错逃避评分；反之 error 率过高也必须 FAIL。
- 现有 `run-tests.yaml` / `lint.yaml` 保持原样，新流水线独立新增。