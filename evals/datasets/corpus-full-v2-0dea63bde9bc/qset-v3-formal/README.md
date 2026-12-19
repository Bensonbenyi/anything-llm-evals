# formal-v3.0 数据集（200 正式题 + 40 鲁棒性题）
> 语料：`corpus-full-v2-0dea63bde9bc`（400 篇 / 5,378 chunks）；workspace：`rag-eval-corpus-full-v2` + `rag-eval-robustness`
> 冻结：`formal-v3.0` / `qset-v3-formal-1` / `schema=v3-formal` / `annotation=ann-v3` / `knowledge=knowledge-v1`

## 文件

| 文件 | 条数 | 说明 |
|---|---:|---|
| `questions-all.jsonl` | 200 | 正式题全集（t1–t9 合并，按题型顺序） |
| `dev.jsonl` | 40 | Dev 分集（每领域 5 题；16 篇文档） |
| `regression-full.jsonl` | 120 | Regression-full（每领域 15 题；46 篇 gold 文档） |
| `regression-smoke.jsonl` | 20 | Regression-smoke（覆盖 8 领域、T1–T9、三难度、四格式） |
| `hidden.jsonl` | 40 | Hidden（每领域 5 题；16 篇文档） |
| `qset-robustness/robustness.jsonl` | 40 | 独立 Robustness Suite（6 场景 8/8/8/6/6/4） |
| `dataset-version.json` | — | 版本、语料/prompt/模型指纹、文件哈希、覆盖矩阵与绑定校验 |

## 题型 × 领域覆盖矩阵（正式题）

| 领域 | T1 | T2 | T3 | T4 | T5 | T6 | T7 | T8 | T9 | 合计 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| D1 | 4 | 4 | 5 | 3 | 1 | 2 | 2 | 2 | 2 | 25 |
| D2 | 4 | 3 | 5 | 2 | 3 | 2 | 2 | 2 | 2 | 25 |
| D3 | 4 | 4 | 5 | 3 | 2 | 2 | 2 | 2 | 1 | 25 |
| D4 | 4 | 4 | 5 | 2 | 3 | 2 | 2 | 2 | 1 | 25 |
| D5 | 4 | 3 | 5 | 0 | 5 | 3 | 2 | 2 | 1 | 25 |
| D6 | 4 | 4 | 5 | 2 | 3 | 2 | 2 | 2 | 1 | 25 |
| D7 | 4 | 3 | 5 | 8 | 0 | 1 | 2 | 1 | 1 | 25 |
| D8 | 4 | 3 | 5 | 2 | 3 | 4 | 2 | 1 | 1 | 25 |

## 难度 / 子类型分布

- 难度：Easy 60 / Medium 100 / Hard 40
- T3 子类型：{'cross_domain_cross_doc': 10, 'cross_domain_same_kb': 5, 'same_doc_cross_chunk': 10, 'same_domain_cross_doc': 15}
- T7 负样本：{'absolute': 5, 'entity_absent': 2, 'near_miss': 3, 'out_of_scope': 3, 'temporal': 3}
- 格式：{'docx': 48, 'md': 36, 'pdf': 63, 'xlsx': 53}
- 证据闭环 key_facts：484（required 481）

## 鲁棒性 Suite

| 场景 | 数量 | 预期行为 |
|---|---:|---|
| `missing_evidence` | 8 | `refuse` |
| `false_premise` | 8 | `flag_false_premise` |
| `conflicting_sources` | 8 | `flag_conflict` |
| `distractor_noise` | 6 | `answer_grounded` |
| `version_conflict` | 6 | `answer_current_version` |
| `partial_evidence` | 4 | `answer_with_caveat` |

- 独立 overlay：`evals/corpus-robustness/`（37 篇 base 副本 + 14 篇 overlay）；workspace `rag-eval-robustness`（workspace_id=9）；独立 corpus `corpus-robustness-32bb3efd4807`（511 chunks）。
- 规则与成对比较计划：`evals/corpus-full/planning/robustness-suite-rules.md`。

## Phoenix Dataset 绑定

- `formal-v3-dev`（40）、`formal-v3-regression-full`（120）、`formal-v3-regression-smoke`（20）、`formal-v3-hidden`（40）、`formal-v3-robustness`（40）；input=`question`，reference 含 `expected_answer` / `key_facts` / `gold_chunk_ids` / `evidence_groups` 等，metadata 绑定版本与 split。
- 绑定校验记录：`qc/phoenix-dataset-bindings.json`（可用 `python3 evals/corpus-full/tools/import_formal_v3_phoenix.py --check` 复检）。

## 版本与审核索引

- 冻结检查：`python3 evals/corpus-full/tools/finalize_formal_v3.py --check`
- 版本策略：任何 prompt/模型/语料/题集/overlay 变化必须升版并重跑校验与 Phoenix 绑定；不得静默覆盖冻结文件。
- 代理审核说明：judge 校准仲裁与抽检结论均标注 `proxy-review`，不冒充人类双标。
- 详细 QC/校准/冻结报告见 `evals/corpus-full/reports/` 与 `dataset-version.json` 的 `audit_index`。
