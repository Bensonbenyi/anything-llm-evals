# qset-robustness（formal-v3.0 鲁棒性 Suite）

- 题数：40（8 领域 × 5；场景订单：missing_evidence 8 / false_premise 8 / conflicting_sources 8 / distractor_noise 6 / version_conflict 6 / partial_evidence 4）
- 题面文件：`robustness.jsonl`（schema_version=v3-formal，suite=robustness）
- 独立 overlay：`evals/corpus-robustness/`（37 篇正式 base 副本 + 14 篇 overlay，51 篇 / 511 chunks）
- 独立 workspace：`rag-eval-robustness`（workspace_id=9）
- 独立 corpus：`corpus-robustness-32bb3efd4807`
- 检验报告：`qc-report.json`、`duplication-report.json`、`qc/warnings-review.json`、`qc/robustness-check.json`
- 成对比较与判定规则：`evals/corpus-full/planning/robustness-suite-rules.md`
- 说明：`expected_answer` 保留完整语料参考事实，实际评分以 `expected_behavior` 与 `scenario` 为准；`missing_evidence` / `partial_evidence` 为真实移除文档而非只改题面。
