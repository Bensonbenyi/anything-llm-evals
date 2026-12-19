#!/usr/bin/env node
"use strict";

/**
 * 阶段 06 质量门禁（gate）：读取基线快照 + 逐题基线 + 本次 results.json，逐项判定。
 *
 * 判定口径（2026-12-19 决策）：
 * - quick（PR 门禁）：只把确定性指标作为硬门槛（检索 / 上下文命中 / 确定性引用 / 硬错误 / error 率）；
 *   依赖生成回答的指标（judge 语义分、success、拒答、性能）只展示、不阻断。
 * - full（本地发版回归）：确定性 + 语义 + 拒答指标为硬门槛；性能/token/成本指标只记录 WARN。
 * - 硬门槛采用“容差 ε + 配对 bootstrap 显著性”双判据：变差超过 ε 且配对 95% CI 完全落在变差侧才 FAIL。
 * - 硬错误零容忍：任何相对基线“新增”的 error 题直接 FAIL（基线已有的 error 题不算新增）。
 * - 样本量不足（切片配对 n < 30）只降级为 WARN，不阻断。
 *
 * 用法：
 *   node evals/harness/gate.js --suite quick \
 *     --baseline evals/baselines/baseline-quick.json \
 *     --per-question-baseline evals/baselines/per-question-quick.json \
 *     --current evals/artifacts/ci/quick/results.json \
 *     --out evals/artifacts/ci/quick/gate.json \
 *     --markdown evals/artifacts/ci/quick/gate.md
 *
 * 退出码：0 = PASS；1 = FAIL；2 = 参数/输入错误。
 */

const fs = require("fs");
const path = require("path");
const { SCALAR_METRICS } = require("./lib/aggregate");
const { ROOT } = require("./lib/dataset");

const MIN_SLICE_PAIRS = 30;

const DETERMINISTIC_RULES = [
  { key: "retrieval_hit_at_k", direction: "up", epsilon: 0.03, layer: "L1 检索", label: "Hit@k" },
  { key: "retrieval_recall_at_k", direction: "up", epsilon: 0.03, layer: "L1 检索", label: "Recall@k" },
  { key: "retrieval_precision_at_k", direction: "up", epsilon: 0.03, layer: "L1 检索", label: "Precision@k" },
  { key: "retrieval_mrr", direction: "up", epsilon: 0.03, layer: "L1 检索", label: "MRR" },
  { key: "retrieval_ndcg_at_k", direction: "up", epsilon: 0.03, layer: "L1 检索", label: "nDCG@k" },
  { key: "retrieval_map_at_k", direction: "up", epsilon: 0.03, layer: "L1 检索", label: "MAP@k" },
  { key: "retrieval_candidate_recall_at_limit", direction: "up", epsilon: 0.03, layer: "L1 检索", label: "候选召回@limit" },
  { key: "retrieval_empty_recall_rate", direction: "down", epsilon: 0.03, layer: "L1 检索", label: "空召回率" },
  { key: "context_hit", direction: "up", epsilon: 0.03, layer: "L2 上下文", label: "Context Hit" },
  { key: "citation_in_context_rate", direction: "up", epsilon: 0.03, layer: "L2 确定性引用", label: "引用落在上下文比例" },
  { key: "citation_gold_precision", direction: "up", epsilon: 0.03, layer: "L2 确定性引用", label: "引用命中 gold 精度" },
];

const SEMANTIC_RULES = [
  { key: "context_recall", direction: "up", epsilon: 0.03, layer: "L2 上下文(judge)", label: "Context Recall" },
  { key: "context_precision", direction: "up", epsilon: 0.03, layer: "L2 上下文(judge)", label: "Context Precision" },
  { key: "faithfulness", direction: "up", epsilon: 0.03, layer: "L3 生成(judge)", label: "Faithfulness" },
  { key: "answer_relevance", direction: "up", epsilon: 0.03, layer: "L3 生成(judge)", label: "Answer Relevance" },
  { key: "correctness", direction: "up", epsilon: 0.03, layer: "L3 生成(judge)", label: "Correctness" },
  { key: "key_fact_coverage", direction: "up", epsilon: 0.03, layer: "L3 生成(judge)", label: "Key Fact Coverage" },
  { key: "citation_precision", direction: "up", epsilon: 0.03, layer: "L3 生成(judge)", label: "Citation Precision" },
  { key: "citation_recall", direction: "up", epsilon: 0.03, layer: "L3 生成(judge)", label: "Citation Recall" },
  { key: "success_rate", direction: "up", epsilon: 0.03, layer: "L5 端到端", label: "Success Rate" },
  { key: "success_score", direction: "up", epsilon: 0.03, layer: "L5 端到端", label: "Success Score" },
];

const REFUSAL_RULES = [
  { key: "refusal_accuracy", direction: "up", epsilon: 0.05, layer: "L3 拒答", label: "拒答正确率", indicator: "correct_refusal" },
  { key: "false_answer_rate", direction: "down", epsilon: 0.05, layer: "L3 拒答", label: "误答率", indicator: "false_answer" },
  { key: "over_refusal_rate", direction: "down", epsilon: 0.05, layer: "L3 拒答", label: "过度拒答率", indicator: "over_refusal" },
];

const PERF_LATENCY_KEYS = ["e2e_ms", "ttft_ms", "wall_ttft_ms", "similarity_search_ms", "llm_generate_ms"];
const PERF_REL_EPS = 0.15;

function parseArgs(argv) {
  const args = {
    suite: null,
    baseline: null,
    perQuestionBaseline: null,
    current: null,
    out: null,
    markdown: null,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`参数 ${a} 缺少值`);
      return argv[i];
    };
    if (a === "--suite") args.suite = next();
    else if (a === "--baseline") args.baseline = next();
    else if (a === "--per-question-baseline") args.perQuestionBaseline = next();
    else if (a === "--current") args.current = next();
    else if (a === "--out") args.out = next();
    else if (a === "--markdown") args.markdown = next();
    else if (a === "--help" || a === "-h") {
      console.log(
        "用法：node evals/harness/gate.js --suite quick|full --baseline <baseline.json> " +
          "--per-question-baseline <per-question.json> --current <results.json> [--out gate.json] [--markdown gate.md]"
      );
      process.exit(0);
    } else throw new Error(`未知参数: ${a}`);
  }
  if (!args.baseline || !args.current) throw new Error("需要 --baseline 与 --current");
  return args;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pairedBootstrap(deltas, { resamples = 4000, alpha = 0.05, seed = 20261219 } = {}) {
  const arr = deltas.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (arr.length === 0) return { n: 0, mean: null, ci95: [null, null] };
  const point = arr.reduce((a, b) => a + b, 0) / arr.length;
  if (arr.length === 1) return { n: 1, mean: point, ci95: [point, point] };
  const rng = mulberry32(seed);
  const means = new Array(resamples);
  for (let r = 0; r < resamples; r += 1) {
    let sum = 0;
    for (let i = 0; i < arr.length; i += 1) sum += arr[Math.floor(rng() * arr.length)];
    means[r] = sum / arr.length;
  }
  means.sort((a, b) => a - b);
  const loIdx = Math.floor((alpha / 2) * resamples);
  const hiIdx = Math.min(resamples - 1, Math.ceil((1 - alpha / 2) * resamples) - 1);
  return { n: arr.length, mean: point, ci95: [means[loIdx], means[hiIdx]] };
}

function metricValueFromGetter(record, getter) {
  let v;
  try {
    v = getter(record);
  } catch (_) {
    v = null;
  }
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  return null;
}

function currentQuestionEntries(results) {
  const map = {};
  for (const rec of results.records || []) {
    const metrics = {};
    for (const [name, getter] of Object.entries(SCALAR_METRICS)) {
      const v = metricValueFromGetter(rec, getter);
      if (v != null) metrics[name] = v;
    }
    const r = rec.refusal || {};
    map[rec.question_id] = {
      status: rec.status,
      primary_task: rec.primary_task || null,
      domain: rec.domain || null,
      difficulty: rec.difficulty || null,
      format: rec.format || null,
      chat_mode: rec.chat_mode || null,
      metrics,
      refusal: {
        should_refuse: r.should_refuse === true,
        outcome: r.outcome || null,
        needs_judge_review: r.needs_judge_review === true || r.outcome === "needs_judge_review",
      },
    };
  }
  return map;
}

function refusalIndicator(entry, indicator) {
  const r = entry.refusal || {};
  if (r.needs_judge_review || r.outcome === "needs_judge_review") return null;
  if (indicator === "correct_refusal" || indicator === "false_answer") {
    if (!r.should_refuse) return null;
    if (indicator === "correct_refusal") return r.outcome === "correct_refusal" ? 1 : 0;
    return r.outcome === "false_answer" ? 1 : 0;
  }
  if (indicator === "over_refusal") {
    if (r.should_refuse) return null;
    if (r.outcome !== "over_refusal" && r.outcome !== "answered") return null;
    return r.outcome === "over_refusal" ? 1 : 0;
  }
  return null;
}

function seriesForRule(rule, entries) {
  const series = {};
  for (const [qid, entry] of Object.entries(entries)) {
    let value = null;
    if (rule.indicator) value = refusalIndicator(entry, rule.indicator);
    else if (entry.metrics && typeof entry.metrics[rule.key] === "number") value = entry.metrics[rule.key];
    if (value != null && Number.isFinite(value)) series[qid] = value;
  }
  return series;
}

function meanOfSeries(series) {
  const vals = Object.values(series);
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function evaluateRule({ rule, enforced, baselineEntries, currentEntries, baselineMean = null, currentMean = null }) {
  const baseSeries = seriesForRule(rule, baselineEntries);
  const curSeries = seriesForRule(rule, currentEntries);
  const baseMean = baselineMean != null ? baselineMean : meanOfSeries(baseSeries);
  const curMean = currentMean != null ? currentMean : meanOfSeries(curSeries);
  const pairs = [];
  for (const qid of Object.keys(baseSeries)) {
    if (Object.prototype.hasOwnProperty.call(curSeries, qid)) {
      pairs.push([baseSeries[qid], curSeries[qid]]);
    }
  }
  const boot = pairedBootstrap(pairs.map(([b, c]) => c - b));
  const result = {
    key: rule.key,
    label: rule.label,
    layer: rule.layer,
    scope: rule.scope || "overall",
    direction: rule.direction,
    epsilon: rule.epsilon,
    enforced,
    kind: rule.kind || "metric",
    baseline_mean: baseMean,
    current_mean: curMean,
    delta: baseMean != null && curMean != null ? curMean - baseMean : null,
    paired_n: boot.n,
    paired_mean_delta: boot.mean,
    paired_ci95: boot.ci95,
    significance: null,
    worse: null,
    verdict: "ok",
    note: null,
  };
  if (baseMean == null && curMean == null) {
    result.verdict = "ok";
    result.note = "基线/本次均不适用（无有效样本）";
    return result;
  }
  if (baseMean == null || curMean == null) {
    result.verdict = enforced ? "warn" : "info";
    result.note = "基线或本次缺少该指标数据";
    return result;
  }
  const delta = curMean - baseMean;
  const worseAmount = rule.direction === "up" ? -delta : delta;
  const exceed = worseAmount > rule.epsilon;
  result.worse = worseAmount;
  if (result.kind === "relative") {
    const rel = baseMean > 0 ? delta / baseMean : null;
    result.relative_delta = rel;
    const worsen = rule.direction === "up" ? -rel : rel;
    result.worse = worsen;
    result.verdict = worsen != null && worsen > rule.epsilon ? "warn" : "ok";
    if (result.verdict === "warn") result.note = "性能/token 类指标仅记录 WARN，不阻断";
    return result;
  }
  let sig = false;
  if (boot.n >= 2 && boot.ci95[0] != null) {
    sig = rule.direction === "up" ? boot.ci95[1] < 0 : boot.ci95[0] > 0;
  }
  result.significance = sig;
  if (!enforced) {
    result.verdict = "info";
    result.note = exceed ? "超过容差（非硬门槛，仅展示）" : null;
    return result;
  }
  if (!exceed) {
    result.verdict = "ok";
    return result;
  }
  if (rule.minPairs != null && boot.n < rule.minPairs) {
    result.verdict = "warn";
    result.note = `超出容差但配对样本 n=${boot.n} < ${rule.minPairs}，仅提示`;
    return result;
  }
  if (sig) {
    result.verdict = "fail";
    result.note = "变差超过容差且统计显著";
  } else {
    result.verdict = "ok";
    result.note = "变差超过容差但未达统计显著（双判据未同时满足）";
  }
  return result;
}

function evaluateHardErrors({ suite, baselineEntries, currentEntries, baseline, results }) {
  const baseErrors = Object.entries(baselineEntries)
    .filter(([, e]) => e.status !== "ok")
    .map(([qid]) => qid);
  const curErrors = Object.entries(currentEntries)
    .filter(([, e]) => e.status !== "ok")
    .map(([qid]) => qid);
  const baseSet = new Set(baseErrors);
  const newErrors = curErrors.filter((qid) => !baseSet.has(qid));
  const baseAgg = baseline;
  const curAgg = results.aggregate || {};
  const baseErrorRate = baseAgg.error_rate ?? null;
  const curErrorRate = curAgg.error_rate ?? null;
  const errorRateWorse = baseErrorRate != null && curErrorRate != null && curErrorRate > baseErrorRate;
  const baseJudgeErrors = baseAgg.judge_error_count ?? 0;
  const curJudgeErrors = curAgg.judge_error_count ?? 0;
  const judgeErrorWorse = curJudgeErrors > baseJudgeErrors;
  const fail = newErrors.length > 0 || errorRateWorse || (suite === "full" && judgeErrorWorse);
  const out = {
    verdict: fail ? "fail" : "ok",
    baseline_error_ids: baseErrors,
    current_error_ids: curErrors,
    new_error_ids: newErrors,
    baseline_error_rate: baseErrorRate,
    current_error_rate: curErrorRate,
    error_rate_worse: errorRateWorse,
    baseline_judge_error_count: baseJudgeErrors,
    current_judge_error_count: curJudgeErrors,
    judge_error_worse: judgeErrorWorse,
    note: "硬错误零容忍：相对基线新增 error 题直接 FAIL（基线既有 error 不算新增）",
  };
  return out;
}

function evaluatePerfWarnings({ baseline, results }) {
  const rows = [];
  const basePerf = (baseline && baseline.performance) || {};
  const curAgg = results.aggregate || {};
  const curPerf = curAgg.performance || {};
  for (const key of PERF_LATENCY_KEYS) {
    const b = basePerf.latencies?.[key]?.p95;
    const c = curPerf.latencies?.[key]?.p95;
    if (b == null || c == null) continue;
    const rel = b > 0 ? (c - b) / b : null;
    rows.push({
      key: `perf.${key}.p95`,
      label: `${key} P95`,
      layer: "L4 性能",
      scope: "overall",
      direction: "down",
      epsilon: PERF_REL_EPS,
      enforced: false,
      kind: "relative",
      baseline_mean: b,
      current_mean: c,
      delta: c - b,
      relative_delta: rel,
      worse: rel,
      significance: null,
      verdict: rel != null && rel > PERF_REL_EPS ? "warn" : "ok",
      note: rel != null && rel > PERF_REL_EPS ? "P95 变慢超过 15%，仅记录 WARN" : "性能类指标仅记录",
    });
  }
  const bt = basePerf.tokens?.mean_total_tokens;
  const ct = curPerf.tokens?.mean_total_tokens;
  if (bt != null && ct != null) {
    const rel = bt > 0 ? (ct - bt) / bt : null;
    rows.push({
      key: "perf.mean_total_tokens",
      label: "平均 total tokens",
      layer: "L4 成本",
      scope: "overall",
      direction: "down",
      epsilon: PERF_REL_EPS,
      enforced: false,
      kind: "relative",
      baseline_mean: bt,
      current_mean: ct,
      delta: ct - bt,
      relative_delta: rel,
      worse: rel,
      significance: null,
      verdict: rel != null && rel > PERF_REL_EPS ? "warn" : "ok",
      note: "token/成本类指标仅记录",
    });
  }
  return rows;
}

function evaluateSlices({ suite, hardRules, baselineEntries, currentEntries }) {
  const groups = new Set();
  for (const entry of [...Object.values(baselineEntries), ...Object.values(currentEntries)]) {
    if (entry.primary_task) groups.add(entry.primary_task);
  }
  const out = {};
  const rows = [];
  for (const group of [...groups].sort()) {
    const bEntries = {};
    const cEntries = {};
    for (const [qid, e] of Object.entries(baselineEntries)) if (e.primary_task === group) bEntries[qid] = e;
    for (const [qid, e] of Object.entries(currentEntries)) if (e.primary_task === group) cEntries[qid] = e;
    const groupRows = [];
    for (const rule of hardRules) {
      const ruleWithScope = { ...rule, scope: `slice:${group}`, minPairs: MIN_SLICE_PAIRS };
      const res = evaluateRule({
        rule: ruleWithScope,
        enforced: true,
        baselineEntries: bEntries,
        currentEntries: cEntries,
      });
      // 切片样本不足：即使显著也降级 WARN
      if (res.verdict === "fail" && res.paired_n < MIN_SLICE_PAIRS) {
        res.verdict = "warn";
        res.note = `切片 ${group} 配对样本 n=${res.paired_n} < ${MIN_SLICE_PAIRS}，仅 WARN`;
      }
      groupRows.push(res);
      if (res.verdict === "fail" || res.verdict === "warn") rows.push(res);
    }
    out[group] = {
      baseline_n: Object.keys(bEntries).length,
      current_n: Object.keys(cEntries).length,
      findings: groupRows.filter((r) => r.verdict !== "ok"),
    };
  }
  return { slices: out, rows };
}

function fmt(v, digits = 4) {
  if (v == null) return "—";
  if (typeof v !== "number") return String(v);
  if (Math.abs(v) >= 100) return Number(v.toFixed(1)).toString();
  return Number(v.toFixed(digits)).toString();
}

function fmtDelta(v) {
  if (v == null) return "—";
  const s = Number(v.toFixed(4)).toString();
  return v > 0 ? `+${s}` : s;
}

function buildMarkdown(gate) {
  const lines = [];
  lines.push(`# RAG Eval Gate — ${gate.suite}`);
  lines.push("");
  lines.push(
    `> 结论：**${gate.pass ? "PASS ✅" : "FAIL ❌"}** ｜ 基线：\`${gate.baseline_snapshot_id || "—"}\` ｜ 本次 run：\`${gate.current_run_id || "—"}\` ｜ 生成时间：${gate.generated_at}`
  );
  lines.push("");
  lines.push(`- 硬门槛失败项：${gate.failed.length} ｜ WARN：${gate.warnings.length} ｜ 展示项：${gate.infos.length}`);
  lines.push("");
  if (gate.failed.length > 0) {
    lines.push("## ❌ 失败项");
    lines.push("");
    lines.push("| 范围 | 指标 | 层 | 基线 | 当前 | Δ | 配对95%CI | ε | 说明 |");
    lines.push("|---|---|---|---:|---:|---:|---|---:|---|");
    for (const f of gate.failed) {
      const ci = f.paired_ci95 && f.paired_ci95[0] != null ? `[${fmt(f.paired_ci95[0])}, ${fmt(f.paired_ci95[1])}]` : "—";
      lines.push(
        `| ${f.scope} | ${f.label} (${f.key}) | ${f.layer} | ${fmt(f.baseline_mean)} | ${fmt(f.current_mean)} | ${fmtDelta(f.delta)} | ${ci} | ${fmt(f.epsilon)} | ${f.note || ""} |`
      );
    }
    lines.push("");
  }
  const he = gate.hard_errors;
  lines.push("## 硬错误 / error 统计");
  lines.push("");
  lines.push(
    `- 基线 error 题：${he.baseline_error_ids.length ? he.baseline_error_ids.join(", ") : "无"}；本次 error 题：${he.current_error_ids.length ? he.current_error_ids.join(", ") : "无"}；新增：${he.new_error_ids.length ? he.new_error_ids.join(", ") : "无"}`
  );
  lines.push(
    `- error_rate：基线 ${fmt(he.baseline_error_rate)} → 当前 ${fmt(he.current_error_rate)}；judge_error：基线 ${he.baseline_judge_error_count} → 当前 ${he.current_judge_error_count}`
  );
  lines.push("");
  lines.push("## 关键指标 diff");
  lines.push("");
  lines.push("| 指标 | 层 | 门槛 | 基线 | 当前 | Δ | 配对95%CI | ε | 判定 | 说明 |");
  lines.push("|---|---|---|---:|---:|---:|---|---:|---|---|");
  for (const m of gate.metrics) {
    const ci = m.paired_ci95 && m.paired_ci95[0] != null ? `[${fmt(m.paired_ci95[0])}, ${fmt(m.paired_ci95[1])}]` : "—";
    const eps = m.kind === "relative" ? `${Math.round(m.epsilon * 100)}%` : fmt(m.epsilon);
    lines.push(
      `| ${m.label} (${m.key}) | ${m.layer} | ${m.enforced ? "硬门槛" : "仅展示"} | ${fmt(m.baseline_mean)} | ${fmt(m.current_mean)} | ${fmtDelta(m.delta)} | ${ci} | ${eps} | ${m.verdict} | ${m.note || ""} |`
    );
  }
  lines.push("");
  if (gate.warnings.length > 0) {
    lines.push("## WARN（不阻断）");
    lines.push("");
    for (const w of gate.warnings) {
      lines.push(
        `- [${w.scope}] ${w.label} (${w.key})：基线 ${fmt(w.baseline_mean)} → 当前 ${fmt(w.current_mean)}，Δ=${fmtDelta(w.delta)}${w.note ? `（${w.note}）` : ""}`
      );
    }
    lines.push("");
  }
  if (gate.infos.length > 0) {
    lines.push("## 参考信息（非硬门槛）");
    lines.push("");
    for (const i of gate.infos) {
      lines.push(`- [${i.scope}] ${i.label} (${i.key})：基线 ${fmt(i.baseline_mean)} → 当前 ${fmt(i.current_mean)}，Δ=${fmtDelta(i.delta)}${i.note ? `（${i.note}）` : ""}`);
    }
    lines.push("");
  }
  if (gate.slices && Object.keys(gate.slices).length > 0) {
    lines.push("## 切片视图（按题型；n<30 仅 WARN）");
    lines.push("");
    lines.push("| 题型 | 基线 n | 当前 n | 发现 |");
    lines.push("|---|---:|---:|---|");
    for (const [task, s] of Object.entries(gate.slices)) {
      const findings = s.findings.length
        ? s.findings.map((f) => `${f.key}=${f.verdict}(${fmtDelta(f.delta)})`).join("; ")
        : "无";
      lines.push(`| ${task} | ${s.baseline_n} | ${s.current_n} | ${findings} |`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

function runGate({ suite, baseline, perQuestionBaseline, results }) {
  const mode = suite || baseline.suite;
  if (!mode) throw new Error("无法确定 suite");
  const isFull = mode === "full";
  const baselineEntries = perQuestionBaseline.questions || {};
  const currentEntries = currentQuestionEntries(results);

  const hardRules = [...DETERMINISTIC_RULES, ...(isFull ? [...SEMANTIC_RULES, ...REFUSAL_RULES] : [])];
  const metrics = [];
  for (const rule of hardRules) {
    metrics.push(
      evaluateRule({
        rule,
        enforced: true,
        baselineEntries,
        currentEntries,
      })
    );
  }
  if (!isFull) {
    // quick：语义/拒答指标只展示，不阻断
    for (const rule of [...SEMANTIC_RULES, ...REFUSAL_RULES]) {
      const res = evaluateRule({
        rule,
        enforced: false,
        baselineEntries,
        currentEntries,
      });
      res.layer = rule.layer;
      metrics.push(res);
    }
  }
  const perfRows = evaluatePerfWarnings({ baseline, results });
  metrics.push(...perfRows);

  const hardErrors = evaluateHardErrors({ suite: mode, baselineEntries, currentEntries, baseline, results });
  const { slices, rows: sliceRows } = evaluateSlices({
    suite: mode,
    hardRules: [...DETERMINISTIC_RULES, ...(isFull ? [...SEMANTIC_RULES, ...REFUSAL_RULES] : [])],
    baselineEntries,
    currentEntries,
  });

  const failed = [];
  const warnings = [];
  const infos = [];
  for (const m of metrics) {
    if (m.verdict === "fail") failed.push(m);
    else if (m.verdict === "warn") warnings.push(m);
    else if (m.verdict === "info") infos.push(m);
  }
  if (hardErrors.verdict === "fail") {
    failed.push({
      key: "hard_errors",
      label: "硬错误 / error 率",
      layer: "硬错误",
      scope: "overall",
      baseline_mean: hardErrors.baseline_error_rate,
      current_mean: hardErrors.current_error_rate,
      delta: null,
      epsilon: 0,
      paired_ci95: [null, null],
      note: hardErrors.new_error_ids.length
        ? `新增 error 题: ${hardErrors.new_error_ids.join(", ")}`
        : hardErrors.error_rate_worse
          ? "error 率高于基线"
          : "judge error 数高于基线",
    });
  }
  for (const row of sliceRows) {
    if (row.verdict === "fail") failed.push(row);
    else if (row.verdict === "warn") warnings.push(row);
  }
  return {
    suite: mode,
    generated_at: new Date().toISOString(),
    baseline_snapshot_id: baseline.snapshot_id || null,
    current_run_id: results.run_id || null,
    pass: failed.length === 0,
    failed,
    warnings,
    infos,
    hard_errors: hardErrors,
    metrics,
    slices,
  };
}

function main() {
  const args = parseArgs(process.argv);
  const baseline = JSON.parse(fs.readFileSync(path.resolve(ROOT, args.baseline), "utf8"));
  const suite = args.suite || baseline.suite;
  const perQuestionPath = path.resolve(
    ROOT,
    args.perQuestionBaseline || `evals/baselines/per-question-${suite}.json`
  );
  const perQuestionBaseline = JSON.parse(fs.readFileSync(perQuestionPath, "utf8"));
  const currentPath = path.resolve(ROOT, args.current);
  let results;
  if (fs.statSync(currentPath).isDirectory()) {
    results = JSON.parse(fs.readFileSync(path.join(currentPath, "results.json"), "utf8"));
  } else {
    results = JSON.parse(fs.readFileSync(currentPath, "utf8"));
  }
  const gate = runGate({ suite, baseline, perQuestionBaseline, results });
  const markdown = buildMarkdown(gate);
  if (args.out) {
    const out = path.resolve(ROOT, args.out);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(gate, null, 2) + "\n");
  }
  if (args.markdown) {
    const md = path.resolve(ROOT, args.markdown);
    fs.mkdirSync(path.dirname(md), { recursive: true });
    fs.writeFileSync(md, markdown + "\n");
  }
  console.log(`[gate] suite=${gate.suite} pass=${gate.pass} failed=${gate.failed.length} warnings=${gate.warnings.length}`);
  for (const f of gate.failed.slice(0, 10)) {
    console.log(`[gate][FAIL] ${f.scope} ${f.key}: baseline=${fmt(f.baseline_mean)} current=${fmt(f.current_mean)} delta=${fmtDelta(f.delta)} ${f.note || ""}`);
  }
  process.exit(gate.pass ? 0 : 1);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    process.exit(2);
  }
}

module.exports = {
  DETERMINISTIC_RULES,
  SEMANTIC_RULES,
  REFUSAL_RULES,
  MIN_SLICE_PAIRS,
  pairedBootstrap,
  evaluateRule,
  evaluateHardErrors,
  currentQuestionEntries,
  runGate,
  buildMarkdown,
};
