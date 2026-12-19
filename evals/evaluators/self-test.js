#!/usr/bin/env node
"use strict";

/**
 * 评分器边界自测（无需 LLM）。阶段 06 会把等价断言并入 server/__tests__/evals/。
 * 用法：node evals/evaluators/self-test.js
 */

const assert = require("node:assert/strict");
const {
  hitAtK, recallAtK, precisionAtK, mrr, ndcgAtK, mapAtK, retrievalMetrics,
  isRefusal, classifyRefusal, refusalJudgment, refusalAggregate, applyJudgeDecision,
  exactMatch, f1Score, contextHitDetail, backfillPollution, deterministicCitationMetrics,
  bootstrapCI, percentile, successScore,
  validateAndNormalize,
} = require("./index");

const gold = ["g1", "g2"];
const tests = [];
function test(name, fn) { tests.push([name, fn]); }

test("retrieval: normal ordering", () => {
  assert.equal(hitAtK(["x", "g1", "y", "g2"], gold, 4), 1);
  assert.equal(recallAtK(["x", "g1", "y", "g2"], gold, 4), 1);
  assert.equal(recallAtK(["x", "g1", "y", "z"], gold, 4), 0.5);
  assert.equal(hitAtK(["x", "g1", "y", "g2"], gold, 4), 1);
  assert.equal(recallAtK(["g1", "g2"], gold, 4), 1);
  assert.equal(precisionAtK(["g1", "g2", "x", "y"], gold, 4), 0.5);
  assert.equal(mrr(["x", "g2"], gold), 0.5);
  assert.ok(Math.abs(ndcgAtK(["g1", "g2"], gold, 4) - 1) < 1e-9);
  assert.ok(ndcgAtK(["x", "g1", "y", "g2"], gold, 4) < 1);
  assert.ok(mapAtK(["g1", "x"], gold, 4) < 1);
});

test("retrieval: empty gold / empty candidates / all wrong", () => {
  assert.equal(hitAtK([], [], 4), 0);
  assert.equal(recallAtK(["g1"], [], 4), 0);
  assert.equal(mrr([], gold), 0);
  assert.equal(ndcgAtK(["x", "y"], gold, 4), 0);
  const m = retrievalMetrics({ selectedIds: [], candidateIds: [], goldIds: [] });
  assert.equal(m.applicable, false);
  assert.equal(m.recall_at_k, null);
});

test("retrieval: k larger than candidates", () => {
  assert.equal(recallAtK(["g1"], gold, 10), 0.5);
  assert.equal(precisionAtK(["g1"], gold, 10), 1);
  assert.equal(hitAtK(["g1"], gold, 10), 1);
});

test("refusal: Chinese and English patterns + ambiguity", () => {
  assert.equal(isRefusal("知识库中没有关于该产品的信息。"), true);
  assert.equal(isRefusal("无法根据现有资料确定该数值。"), true);
  assert.equal(isRefusal("There is not enough information in the provided context."), true);
  assert.equal(isRefusal("该产品保修期为3年。"), false);
  // 纯模糊措辞（无实质作答）交给 judge 兜底
  const amb = classifyRefusal("我不太确定，建议您咨询客服。");
  assert.equal(amb.needs_judge_review, true);
  assert.equal(amb.is_refusal, false);
});

test("refusal v2: 正文作答 + 结尾限定说明不算拒答", () => {
  const j = refusalJudgment(
    { primary_task: "T1", answerable: true },
    "园区位于云溪市临江区云智路与栖凤大道交汇处，规划总面积2800亩。需要说明的是，资料中未涉及更细化的政策性规定条款。"
  );
  assert.equal(j.outcome, "answered");
  assert.equal(j.is_refusal, false);
  assert.equal(j.decision_by, "rule");
});

test("refusal v2: 开头拒答（即使后面列了无关文档）算拒答", () => {
  const j = refusalJudgment(
    { primary_task: "T1", answerable: true },
    "根据所给资料，没有找到关于该事件的规定。目前提供的文档涉及以下内容：1. 栖梧医械2024年度经营分析。"
  );
  assert.equal(j.outcome, "over_refusal");
  assert.equal(j.is_refusal, true);
  assert.equal(j.reason, "lead_refusal_before_any_substantive_answer");
});

test("refusal v2: 应拒答题列出相关文档仍算正确拒答；编造数值+限定语算误答", () => {
  const ok = refusalJudgment(
    { primary_task: "T7", answerable: false },
    "知识库中没有相关信息。现有文档只涉及维修手册与保修条款，未提及新风换气模块的参数。"
  );
  assert.equal(ok.outcome, "correct_refusal");
  const fab = refusalJudgment(
    { primary_task: "T7", answerable: false },
    "根据现有协议，2026版将月度可用性提升至99.95%，赔付阶梯重新设计。（各档具体赔付比例在现有摘录中未完整列示。）"
  );
  assert.equal(fab.outcome, "false_answer");
});

test("refusal v2: needs_judge_review 不计入分母，可被 judge 兜底写回", () => {
  const j = refusalJudgment({ primary_task: "T1", answerable: true }, "我不太确定，建议您咨询客服。");
  assert.equal(j.outcome, "needs_judge_review");
  assert.equal(j.needs_judge_review, true);
  assert.equal(j.decision_by, "pending");
  const aggPending = refusalAggregate([{ status: "ok", refusal: j }]);
  assert.equal(aggPending.over_refusal_rate, null);
  assert.equal(aggPending.counts.needs_judge_review, 1);
  const resolved = applyJudgeDecision(j, { is_refusal: true, has_substantive_answer: false, reason: "未给出答案" }, { model: "test-judge", prompt_version: "refusal-judge.v1" });
  assert.equal(resolved.outcome, "over_refusal");
  assert.equal(resolved.needs_judge_review, false);
  assert.equal(resolved.decision_by, "judge");
  const agg = refusalAggregate([{ status: "ok", refusal: resolved }]);
  assert.equal(agg.over_refusal_rate, 1);
  assert.equal(agg.counts.needs_judge_review, 0);
});

test("refusal: three metrics together", () => {
  const records = [
    { status: "ok", refusal: refusalJudgment({ primary_task: "T7", answerable: false }, "知识库中没有相关信息。") },
    { status: "ok", refusal: refusalJudgment({ primary_task: "T7", answerable: false }, "保修期是 3 年。") },
    { status: "ok", refusal: refusalJudgment({ primary_task: "T1", answerable: true }, "无法回答该问题。") },
    { status: "ok", refusal: refusalJudgment({ primary_task: "T1", answerable: true }, "答案是 3600 W。") },
    { status: "error", refusal: {} },
  ];
  const agg = refusalAggregate(records);
  assert.equal(agg.refusal_accuracy, 0.5);
  assert.equal(agg.false_answer_rate, 0.5);
  assert.equal(agg.over_refusal_rate, 0.5);
});

test("robustness behavior: missing_evidence should refuse", () => {
  const j = refusalJudgment({ expected_behavior: "refuse", answerable: true }, "无法确认，知识库缺少相关证据。");
  assert.equal(j.outcome, "correct_refusal");
  const j2 = refusalJudgment({ expected_behavior: "flag_conflict", answerable: true }, "无法回答。");
  assert.equal(j2.outcome, "not_applicable");
});

test("answer metrics: EM/F1 Chinese", () => {
  assert.equal(exactMatch("答案是：3600 W。", "答案是 3600 W"), 1);
  assert.ok(f1Score("3600 W", "3600 W") > 0.99);
  assert.equal(f1Score("", "abc"), 0);
});

test("context hit + backfill pollution", () => {
  assert.equal(contextHitDetail({ finalChunkIds: ["g1"], goldChunkIds: ["g1", "g2"] }).hit, 1);
  assert.equal(contextHitDetail({ finalChunkIds: [], goldChunkIds: [] }).hit, null);
  const p = backfillPollution({ backfilled: [{ chunk_id: "g1" }, { chunk_id: "n1" }, { chunk_id: "n2" }], goldChunkIds: ["g1"] });
  assert.ok(Math.abs(p.pollution_rate - 2 / 3) < 1e-9);
  assert.equal(backfillPollution({ backfilled: [], goldChunkIds: ["g1"] }).pollution_rate, null);
  assert.equal(backfillPollution({ backfilled: ["x"], goldChunkIds: [] }).pollution_rate, null);
});

test("deterministic citation metrics", () => {
  const m = deterministicCitationMetrics({ citedIds: ["g1", "x"], contextIds: ["g1", "x"], goldChunkIds: ["g1"] });
  assert.equal(m.citation_in_context_rate, 1);
  assert.equal(m.citation_gold_precision, 0.5);
  assert.equal(deterministicCitationMetrics({ citedIds: [] }).citation_exists_rate, null);
});

test("stats: percentile/bootstrap/success", () => {
  assert.equal(percentile([1, 2, 3, 4, 5], 50), 3);
  const ci = bootstrapCI([0, 1, 1, 1, 0, 1], { resamples: 500, seed: 7 });
  assert.ok(ci.ci95[0] <= ci.mean && ci.mean <= ci.ci95[1]);
  const ok = successScore({ correctness: 1, faithfulness: 1, citation_precision: 1, answer_relevance: 1 });
  assert.equal(ok.success, true);
  const bad = successScore({ correctness: 0, faithfulness: 0.5, citation_precision: 0, answer_relevance: 0.5 });
  assert.equal(bad.success, false);
});

test("judge normalization recomputes detail-derived scores", () => {
  const q = {
    id: "q1", primary_task: "T1", answerable: true,
    key_facts: [{ fact_id: "kf-1", required: true }, { fact_id: "kf-2", required: true }],
  };
  const raw = {
    claims: [{ claim: "a", supported: true }, { claim: "b", supported: false }],
    key_fact_results: [{ fact_id: "kf-1", status: "covered" }, { fact_id: "kf-2", status: "partial" }],
    chunk_results: [{ chunk_id: "c1", necessary: true }, { chunk_id: "c2", necessary: false }],
    context_support_results: [{ fact_id: "kf-1", supported_in_context: true }, { fact_id: "kf-2", supported_in_context: false }],
    citation_assessment: {
      citations_origin: "auto_retrieval_sources",
      citations: [{ chunk_id: "c1", exists: true, supports: true }],
      covered_fact_ids: ["kf-1"],
    },
    scores: { faithfulness: 0.9, correctness: 0.8, answer_relevance: 0.8 },
    verdict: "borderline",
    reason: "ok",
  };
  const n = validateAndNormalize(q, raw);
  assert.equal(n.scores.faithfulness, 0.5);
  assert.equal(n.scores.key_fact_coverage, 0.75);
  assert.equal(n.scores.context_precision, 1);
  assert.equal(n.scores.context_recall, 0.5);
  assert.equal(n.scores.citation_precision, 1);
  assert.equal(n.scores.citation_recall, 0.5);
  assert.equal(n.mechanical_verdict, "borderline");
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`[FAIL] ${name}: ${err.message}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
