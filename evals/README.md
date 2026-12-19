# AnythingLLM RAG 评测资产索引

> 评测对象：AnythingLLM RAG 检索 / 生成 / 拒答 / 版本链路 ｜ 平台：Arize Phoenix + OpenTelemetry（OpenInference）
> 当前状态（2026-12-19）：**阶段 01–07 主线已完成**（总验收记录见 [reports/final-acceptance.md](reports/final-acceptance.md)）：阶段 01 环境、02 埋点、03 数据集、04 评分器与基线、05 四组对比实验、06 自动化回归（含门禁退化/恢复验证 [reports/gate-validation/README.md](reports/gate-validation/README.md)、PR quick 云端门禁与缓存种子 workflow、T1 单测 `server/__tests__/evals/` 4 套件 40 用例）均已完成并留档；阶段 07 总验收完成六条标准逐项证据、交付物清点与诚实声明。首次本地发版全量回归 **v0.2.0 PASS**（160 题 ok 160 / error 0 / judge_error 0，0 FAIL / 17 WARN，Phoenix Experiment `baseline__formal-v3-full__release-v0.2.0-8397739`，留档 [reports/releases/v0.2.0/](reports/releases/v0.2.0/) 与 [releases/index.md](reports/releases/index.md)）。冻结语料/数据集已入库；quick/full 基线 [baseline-quick.json](baselines/baseline-quick.json)/[baseline-full.json](baselines/baseline-full.json) 与逐题基线 `per-question-*.json` 已生成。后续优化与在线评测规划（reranker 诊断与优化、BM25 混合检索、在线评测）已写入 `plan/08–10`，排在阶段 07 之后，不阻塞主线。

## 核心文档

| 文档 | 说明 |
|---|---|
| [RAG_EVAL_PLAN.md](../RAG_EVAL_PLAN.md) | 完整评测方案（v2.1：语料库 v2 重建 + V3 题集口径 + 指标/trace/评分器/实验/自动化/路线图） |
| [plan/00-README.md](plan/00-README.md) | 分阶段实施计划索引（01 环境 → 02 埋点 → 03 数据集 → 04 评分器 → 05 对比实验 → 06 自动化 → 07 总验收；08–10 为总验收后的后续规划） |
| [plan/08-reranker-diagnosis-and-optimization.md](plan/08-reranker-diagnosis-and-optimization.md) | 后续规划：reranker 失效诊断（H1–H6 假设）与中文/多语言 reranker 对比实验（排在阶段 07 之后） |
| [plan/09-hybrid-retrieval-bm25.md](plan/09-hybrid-retrieval-bm25.md) | 后续规划：BM25 多路召回 + RRF 融合的离线验证、真实链路集成与对比实验（排在阶段 07 之后） |
| [plan/10-online-evaluation.md](plan/10-online-evaluation.md) | 后续规划：在线评测设计（无参考指标、采样/脱敏/judge 校准、告警、A/B 实验，排在阶段 07 之后） |
| [plan/03-dataset-construction.md](plan/03-dataset-construction.md) | 当前正式数据集计划（语料库 v2 重建 + 200 正式 + 40 鲁棒性 + 出题 80 篇池 + 防坑） |
| [corpus-full/planning/corpus-generation-rules.md](corpus-full/planning/corpus-generation-rules.md) | 语料库 v2 生成规则：Cluster Ledger、通用/分领域约束、质量门（来自旧语料审计教训） |
| [corpus-full/prompts/corpus-doc-generate.v1.md](corpus-full/prompts/corpus-doc-generate.v1.md) | 单篇语料生成 AI prompt（账本驱动输出契约） |
| [corpus-full/prompts/corpus-doc-audit.v1.md](corpus-full/prompts/corpus-doc-audit.v1.md) | 单篇语料独立审计 AI prompt |
| [ENVIRONMENT.md](ENVIRONMENT.md) | 环境与模型基线清单（max_tokens=8192 等经验） |
| [schema/schema-v3.md](schema/schema-v3.md) | V3 正式题集/知识卡字段口径（`schema-v3-formal`；含鲁棒性字段与 near_miss 复核） |
| [corpus-full/planning/corpus-v2-source-schema.md](corpus-full/planning/corpus-v2-source-schema.md) | 语料库 v2 单篇生成输出契约（对齐 corpus-doc-generate.v1） |
| [corpus-full/planning/cluster-ledger-schema.md](corpus-full/planning/cluster-ledger-schema.md) | 语料库 v2 簇级事实账本 Schema |
| [corpus-full/planning/annotation-sop-v3.md](corpus-full/planning/annotation-sop-v3.md) | 标注 SOP v3（语料生成/审计/题集抽检/judge 校准） |

## 目录结构

```
evals/
├── README.md / ENVIRONMENT.md / package.json
├── plan/                     # 分阶段实施计划（00–07）
├── schema/                   # schema-v3.md + validate_questions_v3.py + samples/v3/（含 fixture-corpus）
├── corpus-full/              # 语料逻辑与规则 + 冻结语料源/成品/账本/知识卡（已入库）
│   ├── planning/             # corpus-generation-rules.md、difficulty-rubric.md
│   ├── prompts/              # 语料生成/审计 prompt + V3 知识卡/出题/judge prompt
│   ├── tools/                # 生成/校验/渲染/灌库/知识卡/出题/judge/实测/分析/导入/冻结工具
│   ├── reports/              # 历史 pilot 经验报告（旧数据已删除，仅作经验记录）
│   └── ledgers/ sources/ files/ knowledge/ manifest.json source-sha256.json   # 语料 v2 重建后本地数据（❌ git）
├── datasets/                 # 冻结数据集：chunks / qset / 指纹（已入库）
├── evaluators/               # 阶段 04 评分器：确定性 + LLM-judge（prompt/版本/校准）
├── harness/                  # 阶段 04 执行器：run.js / calibrate.js / lib
├── baselines/                # 基线快照 baseline.json（阶段 04，入库）
├── reports/                  # 阶段 04 基线报告与 judge 校准记录（入库）
└── artifacts/                # 本地实验产物/灌库日志（❌ gitignore，不入库）
```

## 当前口径要点

- **语料库 v2**：旧 corpus-full 800 篇（含 `corpus_id=corpus-full-380f44b069fc`）已删除；重新构建 `corpus-full-v2`（8 领域 × 50 篇；PDF 103 / DOCX 88 / XLSX 53 / MD 156；chunk 500/20；bge-small-zh-v1.5）。先生成 Cluster Ledger（实体/数值/版本账本），再用 `corpus-doc-generate.v1` 生成、程序校验 + `corpus-doc-audit.v1` 审计 + 人工抽检。
- **正式题量**：200 正式题（8 领域 × 25；T1 32/T2 28/T3 40/T4 22/T5 20/T6 18/T7 16/T8 14/T9 10）+ 40 鲁棒性题 = 240；出题文档池 80 篇（8×10）；分集 Dev 40 / Regression-full 120 / Hidden 40（smoke 约 20）。
- **V3 证据口径**：无 `claim.quote` / `evidence_quotes`；证据以 chunk 原文为准；`key_facts` 结构化并与 `expected_answer` 双向一致；judge-answer v2 拆分 gold evidence 与 retrieved context。
- **旧资产已清理**：corpus-small/168 题/420 题/1,000 题旧计划、qset-v1/v2、Schema v1/v2、旧语料/旧数据/旧 artifacts/旧 workspace 均已删除。
- **语料/数据集入库（2026-12-19 调整）**：冻结语料源/成品/ledger/manifest/知识卡/数据集提交进 git，供云端 PR quick 与本地 full 直接复用；仅 `evals/artifacts/` 等临时产物继续 gitignore。
- **阶段 06 自动化口径**：云端 CI 只跑 PR quick 门禁（regression-smoke 20 题，确定性指标硬门槛，judge 关闭，临时 Phoenix 仅采 trace，不写回 Experiment）；full 全量回归（hidden 40 + regression-full 120）在本地发版前用 `node evals/harness/release.js --version <v>` 执行并留档到 `evals/reports/releases/`；workspace 灌库走 Actions 缓存复用（种子 workflow 在 main 上灌库保存缓存，缓存 key 绑定语料+分块/embedding 相关代码）。

## 复现入口

```bash
# V3 校验器自测
python3 evals/schema/validate_questions_v3.py --self-test

# 语料 v2 规则/提示词
ls evals/corpus-full/planning/corpus-generation-rules.md \
   evals/corpus-full/prompts/corpus-doc-generate.v1.md \
   evals/corpus-full/prompts/corpus-doc-audit.v1.md

# 旧语料相关检查确认已清空（应无输出/目录不存在）
ls evals/corpus-full/sources evals/corpus-full/files evals/datasets 2>/dev/null || true

# 阶段 04：评分器自测 + judge 校准复算（缓存命中，无 LLM 新调用）
node evals/evaluators/self-test.js
node evals/harness/calibrate.js --records evals/artifacts/p4/calib-baseline/runs.jsonl \
  --gold evals/evaluators/judge-calibration-gold.json \
  --out-dir evals/artifacts/p4-judge-calibration --judge-model glm-4-flash

# 阶段 04：基线报告/快照重聚合与复现性对比
node evals/harness/run.js --suite formal-v3-formal-200 --variant baseline \
  --run-id p4-baseline-200-20261218 --out-dir evals/artifacts/p4/p4-baseline-200 \
  --reaggregate --snapshot-out evals/baselines/baseline.json \
  --report-out evals/reports/baseline-formal-200.md

# 阶段 06：评分器/埋点契约单测（随 yarn test）
yarn test server/__tests__/evals

# 阶段 06：本地起 AnythingLLM + Phoenix 后，首次灌库（幂等；CI 缓存未命中时自动执行）
node evals/harness/bootstrap-workspace.js --base-url http://localhost:3002

# 阶段 06：PR quick 等价命令（确定性指标硬门槛，judge 关闭）
node evals/harness/run.js --suite quick --variant baseline --run-id local-quick \
  --out-dir evals/artifacts/ci/quick --base-url http://localhost:3002 --no-judge --skip-phoenix-sync
node evals/harness/gate.js --suite quick \
  --baseline evals/baselines/baseline-quick.json \
  --per-question-baseline evals/baselines/per-question-quick.json \
  --current evals/artifacts/ci/quick/results.json \
  --out evals/artifacts/ci/quick/gate.json --markdown evals/artifacts/ci/quick/gate.md

# 阶段 06：本地发版前全量回归（工作区必须干净；通过后留档到 evals/reports/releases/<version>/）
node evals/harness/release.js --version v0.2.0
```
