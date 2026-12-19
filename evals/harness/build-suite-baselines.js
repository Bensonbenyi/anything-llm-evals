#!/usr/bin/env node
"use strict";

/**
 * 从冻结的 200 题基线切片生成 quick / full 两套回归门禁基线快照（无需重跑）：
 * - quick：regression-smoke 20 题（PR 门禁用，确定性指标硬门槛）
 * - full ：hidden 40 + regression-full 120 = 160 题（发版全量回归用）
 *
 * 说明：smoke 20 题本来就是 regression-full 120 题的子集，quick ⊂ full ⊂ formal-200；
 * 基线 formal-200 的 runs.jsonl 里所有题都跑过，因此按题号切片后重新聚合即可。
 * 切片会保留各分集的 ok/error 计数（例如基线唯一 error 题在 regression-full 中、不在 smoke 中）。
 *
 * 用法：
 *   node evals/harness/build-suite-baselines.js --dry-run
 *   node evals/harness/build-suite-baselines.js
 */

const fs = require("fs");
const path = require("path");
const { ROOT } = require("./lib/dataset");
const { aggregateRecords, buildFailureSamples } = require("./lib/aggregate");

const QSET_DIR = path.join(ROOT, "evals/datasets/corpus-full-v2-0dea63bde9bc/qset-v3-formal");

const SUITE_DEFS = {
  quick: {
    name: "quick",
    description: "PR 门禁快速回归：regression-smoke 20 题；确定性指标硬门槛，语义/拒答类指标只作提示",
    question_sets: [
      { split: "regression-smoke", file: "regression-smoke.jsonl" },
    ],
    judge_policy: "deterministic_only",
  },
  full: {
    name: "full",
    description: "发版前全量回归：hidden 40 + regression-full 120 = 160 题；全量评分与 judge",
    question_sets: [
      { split: "hidden", file: "hidden.jsonl" },
      { split: "regression-full", file: "regression-full.jsonl" },
    ],
    judge_policy: "full_judge_and_perf",
  },
};

function parseArgs(argv) {
  const args = {
    sourceBaseline: path.join(ROOT, "evals/baselines/baseline.json"),
    runs: path.join(ROOT, "evals/artifacts/p4/p4-baseline-200/runs.jsonl"),
    questionsDir: QSET_DIR,
    outDir: path.join(ROOT, "evals/baselines"),
    dryRun: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`参数 ${a} 缺少值`);
      return argv[i];
    };
    if (a === "--source-baseline") args.sourceBaseline = path.resolve(ROOT, next());
    else if (a === "--runs") args.runs = path.resolve(ROOT, next());
    else if (a === "--questions-dir") args.questionsDir = path.resolve(ROOT, next());
    else if (a === "--out-dir") args.outDir = path.resolve(ROOT, next());
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "--help" || a === "-h") {
      console.log("用法：node evals/harness/build-suite-baselines.js [--source-baseline <json>] [--runs <runs.jsonl>] [--questions-dir <dir>] [--out-dir <dir>] [--dry-run]");
      process.exit(0);
    } else throw new Error(`未知参数: ${a}`);
  }
  return args;
}

function readJsonl(file) {
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

function loadSplitIds(questionsDir, file) {
  const fullPath = path.join(questionsDir, file);
  if (!fs.existsSync(fullPath)) throw new Error(`题集文件不存在: ${fullPath}`);
  const ids = [];
  for (const q of readJsonl(fullPath)) {
    const id = q.id || q.question_id;
    if (id) ids.push(id);
  }
  return ids;
}

function metricMeansForSnapshot(agg) {
  const metrics = {};
  for (const [k, v] of Object.entries(agg.metrics || {})) {
    metrics[k] = {
      mean: v.mean,
      ci95: v.ci95,
      n: v.n,
      small_sample: v.small_sample || false,
    };
  }
  return metrics;
}

function buildSuiteSnapshot({ source, records, def, questionIds, splitCounts }) {
  const agg = aggregateRecords(records, { suite: def.name });
  const snapshot = {
    snapshot_id: `${source.snapshot_id}-${def.name}`,
    created_at: new Date().toISOString(),
    derived_from: {
      snapshot_id: source.snapshot_id,
      created_at: source.created_at || null,
      suite: source.suite,
      run_id: source.run_id || null,
      file: "evals/baselines/baseline.json",
      note: "从 200 题冻结基线的逐题 runs.jsonl 按题号切片重聚合，未重新调用被测系统；evaluator_versions 以源基线为准（含 refusal-v2 重算后的口径）。",
    },
    variant: source.variant,
    variant_definition: source.variant_definition || null,
    suite: def.name,
    gate_suite: {
      name: def.name,
      description: def.description,
      question_sets: def.question_sets.map((s) => s.split),
      split_counts: splitCounts,
      question_count: questionIds.length,
      question_ids: questionIds,
      judge_policy: def.judge_policy,
      source_baseline_snapshot: source.snapshot_id,
      source_run_id: source.run_id || null,
    },
    dataset_name: source.dataset_name,
    corpus_id: source.corpus_id,
    dataset_version: source.dataset_version,
    qset_version: source.qset_version,
    robustness_qset_version: source.robustness_qset_version,
    schema_version: source.schema_version,
    annotation_version: source.annotation_version,
    corpus_fingerprint: source.corpus_fingerprint,
    config: source.config,
    embedding_model: source.embedding_model,
    reranker_model: source.reranker_model,
    llm_model: source.llm_model,
    generation_temperature: source.generation_temperature,
    judge_model: source.judge_model,
    judge_version: source.judge_version,
    evaluator_versions: source.evaluator_versions,
    success_definition: source.success_definition,
    git: source.git,
    hardware: source.hardware,
    run_id: source.run_id,
    phoenix: source.phoenix,
    question_count: records.length,
    ok_count: agg.ok_count,
    error_count: agg.error_count,
    error_rate: agg.error_rate,
    judge_error_count: agg.judge_error_count,
    judge_error_rate: agg.judge_error_rate,
    metrics: metricMeansForSnapshot(agg),
    refusal: agg.refusal,
    performance: {
      latencies: agg.performance.latencies,
      tokens: agg.performance.tokens,
      cost: agg.performance.cost,
    },
    slices: agg.slices,
    failure_sample_count: buildFailureSamples(records).length,
  };
  return { snapshot, agg };
}

function main() {
  const args = parseArgs(process.argv);
  if (!fs.existsSync(args.sourceBaseline)) throw new Error(`源基线不存在: ${args.sourceBaseline}`);
  if (!fs.existsSync(args.runs)) throw new Error(`基线 runs.jsonl 不存在: ${args.runs}`);
  const source = JSON.parse(fs.readFileSync(args.sourceBaseline, "utf8"));
  const records = readJsonl(args.runs);
  const byId = new Map(records.map((r) => [r.question_id, r]));

  const allIds = new Map();
  for (const [name, def] of Object.entries(SUITE_DEFS)) {
    const ids = [];
    const splitCounts = {};
    for (const set of def.question_sets) {
      const splitIds = loadSplitIds(args.questionsDir, set.file);
      splitCounts[set.split] = splitIds.length;
      for (const id of splitIds) {
        if (!allIds.has(id)) allIds.set(id, []);
        allIds.get(id).push(`${name}:${set.split}`);
        if (!ids.includes(id)) ids.push(id);
      }
    }
    def.ids = ids;
    def.splitCounts = splitCounts;
  }
  const quickSet = new Set(SUITE_DEFS.quick.ids);
  const quickSubsetOfFull = [...quickSet].every((id) => SUITE_DEFS.full.ids.includes(id));
  const fullSubsetOfSource = SUITE_DEFS.full.ids.every((id) => byId.has(id));

  for (const [name, def] of Object.entries(SUITE_DEFS)) {
    const missing = def.ids.filter((id) => !byId.has(id));
    if (missing.length > 0) throw new Error(`suite ${name} 有 ${missing.length} 题在基线 runs.jsonl 中缺失: ${missing.slice(0, 5).join(", ")}`);
    const suiteRecords = def.ids.map((id) => byId.get(id));
    const { snapshot, agg } = buildSuiteSnapshot({
      source,
      records: suiteRecords,
      def,
      questionIds: def.ids,
      splitCounts: def.splitCounts,
    });
    const outPath = path.join(args.outDir, `baseline-${name}.json`);
    const summary = {
      suite: name,
      file: path.relative(ROOT, outPath),
      questions: snapshot.question_count,
      splits: def.splitCounts,
      ok_count: snapshot.ok_count,
      error_count: snapshot.error_count,
      error_rate: snapshot.error_rate,
      metrics: {
        retrieval_recall_at_k: snapshot.metrics.retrieval_recall_at_k?.mean,
        retrieval_ndcg_at_k: snapshot.metrics.retrieval_ndcg_at_k?.mean,
        retrieval_hit_at_k: snapshot.metrics.retrieval_hit_at_k?.mean,
        context_recall: snapshot.metrics.context_recall?.mean,
        correctness: snapshot.metrics.correctness?.mean,
        faithfulness: snapshot.metrics.faithfulness?.mean,
        success_rate: snapshot.metrics.success_rate?.mean,
      },
      refusal: snapshot.refusal,
      evaluator_versions: snapshot.evaluator_versions,
      quick_subset_of_full: name === "full" ? quickSubsetOfFull : undefined,
      full_subset_of_source: name === "full" ? fullSubsetOfSource : undefined,
    };
    console.log(`[suite-baseline] ${JSON.stringify(summary)}`);
    if (!args.dryRun) {
      fs.mkdirSync(args.outDir, { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2) + "\n");
      console.log(`[suite-baseline] wrote ${path.relative(ROOT, outPath)}`);
    }
  }
  if (!quickSubsetOfFull) console.warn("[suite-baseline] 注意：quick 题集不是 full 题集的子集（应与设计不符，请检查题集）");
  if (aggSanity(records, source)) console.warn("[suite-baseline] 注意：源基线 evaluator_versions.refusal 不是 refusal-v2，请先重算基线并刷新 baseline.json");
}

function aggSanity(records, source) {
  return source.evaluator_versions && source.evaluator_versions.refusal !== "refusal-v2";
}

main();
