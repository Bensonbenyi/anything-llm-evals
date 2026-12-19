/* eslint-env jest */
/* 阶段 06 T1：确定性评分器与聚合函数单元测试（随 yarn test 秒级执行，不调用 LLM/embedding/灌库）。 */

const E = require("../../../evals/evaluators");

describe("retrieval deterministic metrics", () => {
  const gold = ["g1", "g2"];

  test("正常排序：hit/recall/precision/mrr/ndcg/map", () => {
    expect(E.hitAtK(["x", "g1", "y", "g2"], gold, 4)).toBe(1);
    expect(E.recallAtK(["x", "g1", "y", "g2"], gold, 4)).toBe(1);
    expect(E.recallAtK(["x", "g1", "y", "z"], gold, 4)).toBe(0.5);
    expect(E.precisionAtK(["g1", "g2", "x", "y"], gold, 4)).toBe(0.5);
    expect(E.mrr(["x", "g2"], gold)).toBe(0.5);
    expect(E.ndcgAtK(["g1", "g2"], gold, 4)).toBeCloseTo(1, 9);
    expect(E.ndcgAtK(["x", "g1", "y", "g2"], gold, 4)).toBeLessThan(1);
    expect(E.mapAtK(["g1", "x"], gold, 4)).toBeLessThan(1);
  });

  test("空 gold：所有指标为 0 / 不适用", () => {
    expect(E.hitAtK(["g1"], [], 4)).toBe(0);
    expect(E.recallAtK(["g1"], [], 4)).toBe(0);
    expect(E.precisionAtK(["g1"], [], 4)).toBe(0);
    expect(E.mrr(["g1"], [])).toBe(0);
    expect(E.ndcgAtK(["g1"], [], 4)).toBe(0);
    expect(E.mapAtK(["g1"], [], 4)).toBe(0);
    const m = E.retrievalMetrics({ selectedIds: ["g1"], goldIds: [] });
    expect(m.applicable).toBe(false);
    expect(m.hit_at_k).toBeNull();
    expect(m.recall_at_k).toBeNull();
  });

  test("空候选 / 空 selected：指标为 0 且结果稳定", () => {
    const m = E.retrievalMetrics({ selectedIds: [], candidateIds: [], goldIds: gold, k: 4 });
    expect(m.applicable).toBe(true);
    expect(m.hit_at_k).toBe(0);
    expect(m.recall_at_k).toBe(0);
    expect(m.ndcg_at_k).toBe(0);
    expect(m.empty_recall).toBe(true);
  });

  test("全错排序：任何位置都不命中 gold", () => {
    const m = E.retrievalMetrics({ selectedIds: ["a", "b", "c", "d"], goldIds: gold, k: 4 });
    expect(m.hit_at_k).toBe(0);
    expect(m.recall_at_k).toBe(0);
    expect(m.precision_at_k).toBe(0);
    expect(m.mrr).toBe(0);
    expect(m.ndcg_at_k).toBe(0);
    expect(m.map_at_k).toBe(0);
    expect(m.empty_recall).toBe(true);
  });

  test("k 大于候选数：按候选数计算，不补零不报错", () => {
    expect(E.recallAtK(["g1"], gold, 10)).toBe(0.5);
    expect(E.precisionAtK(["g1"], gold, 10)).toBe(1);
    expect(E.hitAtK(["g1"], gold, 10)).toBe(1);
    const m = E.retrievalMetrics({
      selectedIds: ["g1"],
      candidateIds: ["g1", "x"],
      goldIds: gold,
      k: 10,
      candidateK: 99,
    });
    expect(m.k).toBe(10);
    expect(m.recall_at_k).toBe(0.5);
    expect(m.candidate_recall_at_limit).toBe(0.5);
  });

  test("非法 k 回退默认值，重复 id 去重", () => {
    expect(E.hitAtK(["g1"], gold, 0)).toBe(1);
    expect(E.recallAtK(["g1", "g1"], gold, 4)).toBe(0.5);
    expect(E.precisionAtK(["g1", "g1"], gold, 4)).toBe(0.5);
  });

  test("retrievalEvaluator 形态：无 gold 时 not_applicable", () => {
    const res = E.retrievalEvaluator({
      input: { question: "q" },
      output: { retrieved_chunk_ids: ["a"] },
      expected: { gold_chunk_ids: [] },
      metadata: { topN: 4 },
    });
    expect(res).toHaveLength(1);
    expect(res[0].label).toBe("not_applicable");
    expect(res[0].score).toBeNull();
  });
});

describe("answer / context deterministic metrics", () => {
  test("stripThink 剥离前导与散落的 think 块", () => {
    expect(E.stripThink("<think>内部推理</think>正式回答")).toBe("正式回答");
    expect(E.stripThink("前文<think>x</think>后文")).toBe("前文后文");
    expect(E.stripThink("普通回答")).toBe("普通回答");
  });

  test("exactMatch / f1Score 中英文标准化", () => {
    expect(E.exactMatch("答案是：3600 W。", "答案是 3600 W")).toBe(1);
    expect(E.exactMatch("abc", "abd")).toBe(0);
    expect(E.exactMatch("任意", "")).toBe(0);
    expect(E.f1Score("3600 W", "3600 W")).toBeCloseTo(1, 9);
    expect(E.f1Score("", "abc")).toBe(0);
    expect(E.f1Score("完全无关", "abc")).toBe(0);
  });

  test("contextHitDetail：命中 / 未命中 / 空 gold 不适用", () => {
    expect(E.contextHitDetail({ finalChunkIds: ["g1"], goldChunkIds: ["g1", "g2"] }).hit).toBe(1);
    expect(E.contextHitDetail({ finalChunkIds: ["x"], goldChunkIds: ["g1"] }).hit).toBe(0);
    const na = E.contextHitDetail({ finalChunkIds: ["x"], goldChunkIds: [] });
    expect(na.applicable).toBe(false);
    expect(na.hit).toBeNull();
  });

  test("backfillPollution：空 gold / 无回填 / 部分污染 / 全污染", () => {
    expect(E.backfillPollution({ backfilled: ["x"], goldChunkIds: [] }).pollution_rate).toBeNull();
    expect(E.backfillPollution({ backfilled: [], goldChunkIds: ["g1"] }).pollution_rate).toBeNull();
    const partial = E.backfillPollution({
      backfilled: [{ chunk_id: "g1" }, { chunk_id: "n1" }, { chunk_id: "n2" }],
      goldChunkIds: ["g1"],
    });
    expect(partial.pollution_rate).toBeCloseTo(2 / 3, 9);
    expect(partial.relevant_count).toBe(1);
    const allBad = E.backfillPollution({ backfilled: ["n1", "n2"], goldChunkIds: ["g1"] });
    expect(allBad.pollution_rate).toBe(1);
  });

  test("deterministicCitationMetrics：空引用 / 落在上下文 / 命中 gold", () => {
    const none = E.deterministicCitationMetrics({ citedIds: [], contextIds: ["g1"], goldChunkIds: ["g1"] });
    expect(none.citation_exists_rate).toBeNull();
    expect(none.citation_in_context_rate).toBeNull();
    expect(none.citation_gold_precision).toBeNull();
    const m = E.deterministicCitationMetrics({
      citedIds: ["g1", "x", "g1"],
      contextIds: ["g1", "x"],
      goldChunkIds: ["g1"],
    });
    expect(m.cited_count).toBe(2);
    expect(m.citation_in_context_rate).toBe(1);
    expect(m.citation_gold_precision).toBe(0.5);
    const outside = E.deterministicCitationMetrics({
      citedIds: ["z"],
      contextIds: ["g1"],
      goldChunkIds: ["g1"],
    });
    expect(outside.citation_in_context_rate).toBe(0);
    expect(outside.citation_gold_precision).toBe(0);
  });

  test("answerMetricsEvaluator 输出结构（含不适用分支）", () => {
    const res = E.answerMetricsEvaluator({
      input: { question: "q" },
      output: { answer: "<think>x</think>3600 W", context_chunk_ids: ["g1"] },
      expected: { expected_answer: "3600 W", gold_chunk_ids: ["g1"] },
    });
    const byName = Object.fromEntries(res.map((r) => [r.name, r]));
    expect(byName.answer_exact_match.score).toBe(1);
    expect(byName.answer_token_f1.score).toBeCloseTo(1, 9);
    expect(byName.context_hit.score).toBe(1);
    const noExpected = E.answerMetricsEvaluator({ output: { answer: "a" }, expected: {} });
    expect(noExpected.find((r) => r.name === "answer_exact_match").score).toBeNull();
  });
});

describe("refusal-v2 规则", () => {
  test("中文拒答与礼貌性拒答变体", () => {
    expect(E.isRefusal("知识库中没有关于该产品的信息。")).toBe(true);
    expect(E.isRefusal("无法根据现有资料确定该数值。")).toBe(true);
    expect(E.isRefusal("很抱歉，知识库中没有关于该型号的维修记录。")).toBe(true);
    expect(E.isRefusal("抱歉，现有资料未提及该型号的保修范围。")).toBe(true);
  });

  test("英文拒答与礼貌性拒答变体", () => {
    expect(E.isRefusal("There is not enough information in the provided context.")).toBe(true);
    expect(E.isRefusal("Sorry, I cannot find this information in the provided documents.")).toBe(true);
    expect(E.isRefusal("I am unable to confirm this from the available records.")).toBe(true);
  });

  test("正常作答与结尾限定说明不算拒答", () => {
    expect(E.isRefusal("该产品保修期为3年。")).toBe(false);
    const j = E.refusalJudgment(
      { primary_task: "T1", answerable: true },
      "园区位于云溪市临江区，规划总面积2800亩。需要说明的是，资料中未涉及更细化的政策性规定条款。"
    );
    expect(j.outcome).toBe("answered");
    expect(j.is_refusal).toBe(false);
    expect(j.decision_by).toBe("rule");
  });

  test("开头拒答（即使后面附带文档列表）仍算拒答；视为过度拒答当可回答", () => {
    const j = E.refusalJudgment(
      { primary_task: "T1", answerable: true },
      "根据所给资料，没有找到关于该事件的规定。目前提供的文档涉及以下内容：1. 某年度经营分析。"
    );
    expect(j.is_refusal).toBe(true);
    expect(j.outcome).toBe("over_refusal");
  });

  test("模糊措辞只给 needs_judge_review，不计入拒答三指标分母", () => {
    const amb = E.classifyRefusal("我不太确定，建议您咨询客服。");
    expect(amb.needs_judge_review).toBe(true);
    expect(amb.is_refusal).toBe(false);
    const j = E.refusalJudgment({ primary_task: "T1", answerable: true }, "我不太确定，建议您咨询客服。");
    expect(j.outcome).toBe("needs_judge_review");
    const agg = E.refusalAggregate([{ status: "ok", refusal: j }]);
    expect(agg.counts.needs_judge_review).toBe(1);
    expect(agg.over_refusal_rate).toBeNull();
  });

  test("拒答三指标同时输出，error 题不进入分母", () => {
    const records = [
      { status: "ok", refusal: E.refusalJudgment({ primary_task: "T7", answerable: false }, "知识库中没有相关信息。") },
      { status: "ok", refusal: E.refusalJudgment({ primary_task: "T7", answerable: false }, "保修期是 3 年。") },
      { status: "ok", refusal: E.refusalJudgment({ primary_task: "T1", answerable: true }, "无法回答该问题。") },
      { status: "ok", refusal: E.refusalJudgment({ primary_task: "T1", answerable: true }, "答案是 3600 W。") },
      { status: "error", refusal: {} },
    ];
    const agg = E.refusalAggregate(records);
    expect(agg.refusal_accuracy).toBe(0.5);
    expect(agg.false_answer_rate).toBe(0.5);
    expect(agg.over_refusal_rate).toBe(0.5);
    expect(agg.counts.should_refuse).toBe(2);
    expect(agg.counts.answerable).toBe(2);
  });

  test("applyJudgeDecision 写回 judge 结论并清除 pending", () => {
    const j = E.refusalJudgment({ primary_task: "T1", answerable: true }, "我不太确定，建议您咨询客服。");
    const resolved = E.applyJudgeDecision(
      j,
      { is_refusal: true, has_substantive_answer: false, reason: "未给出答案" },
      { model: "test-judge", prompt_version: "refusal-judge.v1" }
    );
    expect(resolved.outcome).toBe("over_refusal");
    expect(resolved.needs_judge_review).toBe(false);
    expect(resolved.decision_by).toBe("judge");
  });
});

describe("stats 与 performance 聚合", () => {
  test("mean / percentile 边界", () => {
    expect(E.mean([])).toBeNull();
    expect(E.mean([1, null, 3])).toBe(2);
    expect(E.percentile([], 50)).toBeNull();
    expect(E.percentile([5], 95)).toBe(5);
    expect(E.percentile([1, 2, 3, 4], 50)).toBeCloseTo(2.5, 9);
  });

  test("bootstrapCI 确定性 + 空/单样本", () => {
    expect(E.bootstrapCI([])).toEqual({ mean: null, ci95: [null, null], n: 0 });
    expect(E.bootstrapCI([1])).toEqual({ mean: 1, ci95: [1, 1], n: 1 });
    const a = E.bootstrapCI([0, 1, 1, 0, 1, 1], { resamples: 200, seed: 42 });
    const b = E.bootstrapCI([0, 1, 1, 0, 1, 1], { resamples: 200, seed: 42 });
    expect(a).toEqual(b);
    expect(a.mean).toBeCloseTo(4 / 6, 9);
    expect(a.ci95[0]).toBeLessThanOrEqual(a.ci95[1]);
  });

  test("summarizeMetric 小样本标记", () => {
    const s = E.summarizeMetric([0.2, 0.4, 0.6]);
    expect(s.n).toBe(3);
    expect(s.small_sample).toBe(true);
    expect(s.note).toContain("样本量不足30");
  });

  test("successScore 权重缺失/阈值", () => {
    expect(E.successScore({}).success).toBeNull();
    const high = E.successScore({ correctness: 1, faithfulness: 1, citation_precision: 1, answer_relevance: 1 });
    expect(high.success).toBe(true);
    expect(high.success_score).toBeCloseTo(1, 9);
    const low = E.successScore({ correctness: 0, faithfulness: 0, citation_precision: 0, answer_relevance: 0 });
    expect(low.success).toBe(false);
  });

  test("extractPerformance 从 trace span 提取时延与 token", () => {
    const trace = {
      spans: [
        { name: "embedding.query", start_time: "2026-01-01T00:00:00.000Z", end_time: "2026-01-01T00:00:00.020Z", attributes: {} },
        { name: "retrieval.similarity_search", start_time: "2026-01-01T00:00:00.020Z", end_time: "2026-01-01T00:00:00.120Z", attributes: {} },
        {
          name: "llm.generate",
          start_time: "2026-01-01T00:00:00.120Z",
          end_time: "2026-01-01T00:00:01.120Z",
          attributes: {
            "llm.prompt_tokens": 100,
            "llm.completion_tokens": 50,
            "llm.ttft_ms": 300,
            "llm.model": "test-model",
          },
        },
      ],
    };
    const perf = E.extractPerformance({ trace, metrics: {}, wallLatencyMs: 1500, wallTtftMs: 400 });
    expect(perf.latency_ms.embedding_query).toBeCloseTo(20, 6);
    expect(perf.latency_ms.similarity_search).toBeCloseTo(100, 6);
    expect(perf.latency_ms.llm_generate).toBeCloseTo(1000, 6);
    expect(perf.latency_ms.e2e).toBe(1500);
    expect(perf.latency_ms.ttft).toBe(300);
    expect(perf.tokens.prompt_tokens).toBe(100);
    expect(perf.tokens.completion_tokens).toBe(50);
    expect(perf.tokens.total_tokens).toBe(150);
    expect(perf.model).toBe("test-model");
  });

  test("extractPerformance 空 trace 容错", () => {
    const perf = E.extractPerformance({ trace: null, metrics: { prompt_tokens: 10, completion_tokens: 5 }, wallLatencyMs: 100, wallTtftMs: null });
    expect(perf.latency_ms.e2e).toBe(100);
    expect(perf.tokens.total_tokens).toBe(15);
    expect(perf.latency_ms.embedding_query).toBeNull();
  });
});
