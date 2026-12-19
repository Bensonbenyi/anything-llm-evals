/* eslint-env jest */
/* 阶段 06 T1 补充：门禁核心判定（容差 + 配对显著性双判据、硬错误零容忍）单元测试。 */

const gate = require("../../../evals/harness/gate");

function entries(valuesByTask) {
  const out = {};
  let i = 0;
  for (const [task, list] of Object.entries(valuesByTask)) {
    for (const value of list) {
      i += 1;
      const qid = `q-${i}`;
      out[qid] = {
        status: "ok",
        primary_task: task,
        metrics: value == null ? {} : { retrieval_recall_at_k: value },
        refusal: { should_refuse: false, outcome: "answered", needs_judge_review: false },
      };
    }
  }
  return out;
}

const rule = { key: "retrieval_recall_at_k", label: "Recall@k", layer: "L1", direction: "up", epsilon: 0.03 };

describe("gate 判定规则", () => {
  test("pairedBootstrap 确定性且给出均值与 95%CI", () => {
    const a = gate.pairedBootstrap([0.1, -0.1, 0.1, -0.1], { resamples: 500, seed: 7 });
    const b = gate.pairedBootstrap([0.1, -0.1, 0.1, -0.1], { resamples: 500, seed: 7 });
    expect(a).toEqual(b);
    expect(a.n).toBe(4);
    expect(a.mean).toBe(0);
    expect(a.ci95[0]).toBeLessThanOrEqual(a.ci95[1]);
  });

  test("下降超过容差且显著 → FAIL", () => {
    const base = entries({ T1: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] });
    const cur = entries({ T1: [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4] });
    const res = gate.evaluateRule({ rule, enforced: true, baselineEntries: base, currentEntries: cur });
    expect(res.verdict).toBe("fail");
    expect(res.significance).toBe(true);
  });

  test("下降超过容差但不够显著 → 不 FAIL（双判据缺一不可）", () => {
    const base = entries({ T1: [1, 1] });
    const cur = entries({ T1: [0.5, 1] });
    const res = gate.evaluateRule({ rule, enforced: true, baselineEntries: base, currentEntries: cur });
    expect(res.verdict).not.toBe("fail");
  });

  test("下降在容差内即使显著 → 不 FAIL", () => {
    const base = entries({ T1: Array(20).fill(1) });
    const cur = entries({ T1: Array(20).fill(0.99) });
    const res = gate.evaluateRule({ rule, enforced: true, baselineEntries: base, currentEntries: cur });
    expect(res.verdict).toBe("ok");
  });

  test("非硬门槛（quick 的语义类指标）永不 FAIL", () => {
    const base = entries({ T1: Array(20).fill(1) });
    const cur = entries({ T1: Array(20).fill(0) });
    const res = gate.evaluateRule({ rule, enforced: false, baselineEntries: base, currentEntries: cur });
    expect(res.verdict).toBe("info");
  });

  test("硬错误零容忍：新增 error 题 FAIL；基线既有 error 不算新增", () => {
    const base = entries({ T1: [1, 1] });
    base["q-1"].status = "error";
    const curSame = entries({ T1: [1, 1] });
    curSame["q-1"].status = "error";
    const results = { aggregate: { error_rate: 0.5, judge_error_count: 0 } };
    const ok = gate.evaluateHardErrors({
      suite: "full",
      baselineEntries: base,
      currentEntries: curSame,
      baseline: { error_rate: 0.5, judge_error_count: 0 },
      results,
    });
    expect(ok.verdict).toBe("ok");
    expect(ok.new_error_ids).toEqual([]);

    curSame["q-2"].status = "error";
    const bad = gate.evaluateHardErrors({
      suite: "full",
      baselineEntries: base,
      currentEntries: curSame,
      baseline: { error_rate: 0.5, judge_error_count: 0 },
      results: { aggregate: { error_rate: 1, judge_error_count: 0 } },
    });
    expect(bad.verdict).toBe("fail");
    expect(bad.new_error_ids).toEqual(["q-2"]);
  });
});
