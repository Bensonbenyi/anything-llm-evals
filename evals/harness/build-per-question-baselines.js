#!/usr/bin/env node
"use strict";

/**
 * 从冻结 200 题基线的逐题 runs.jsonl 抽取 quick / full 两套门禁的逐题基线指标，
 * 供 gate.js 做配对显著性检验（容差 + 配对 bootstrap 双判据）。
 *
 * 输出：evals/baselines/per-question-quick.json / per-question-full.json
 *
 * 用法：
 *   node evals/harness/build-per-question-baselines.js
 *   node evals/harness/build-per-question-baselines.js --dry-run
 */

const fs = require("fs");
const path = require("path");
const { ROOT } = require("./lib/dataset");
const { SCALAR_METRICS } = require("./lib/aggregate");

function parseArgs(argv) {
  const args = {
    runs: path.join(ROOT, "evals/artifacts/p4/p4-baseline-200/runs.jsonl"),
    baselinesDir: path.join(ROOT, "evals/baselines"),
    outDir: path.join(ROOT, "evals/baselines"),
    dryRun: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--runs") args.runs = path.resolve(ROOT, argv[++i]);
    else if (a === "--baselines-dir") args.baselinesDir = path.resolve(ROOT, argv[++i]);
    else if (a === "--out-dir") args.outDir = path.resolve(ROOT, argv[++i]);
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "--help" || a === "-h") {
      console.log("用法：node evals/harness/build-per-question-baselines.js [--runs <runs.jsonl>] [--baselines-dir <dir>] [--out-dir <dir>] [--dry-run]");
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

function metricMapForRecord(record) {
  const out = {};
  for (const [name, getter] of Object.entries(SCALAR_METRICS)) {
    let v;
    try {
      v = getter(record);
    } catch (_) {
      v = null;
    }
    if (typeof v === "boolean") v = v ? 1 : 0;
    if (typeof v === "number" && Number.isFinite(v)) out[name] = v;
  }
  return out;
}

function refusalSummary(record) {
  const r = record.refusal || {};
  return {
    should_refuse: r.should_refuse === true,
    outcome: r.outcome || null,
    needs_judge_review: r.needs_judge_review === true || r.outcome === "needs_judge_review",
  };
}

function main() {
  const args = parseArgs(process.argv);
  if (!fs.existsSync(args.runs)) throw new Error(`基线 runs.jsonl 不存在: ${args.runs}`);
  const records = readJsonl(args.runs);
  const byId = new Map(records.map((r) => [r.question_id, r]));

  for (const suite of ["quick", "full"]) {
    const baselineFile = path.join(args.baselinesDir, `baseline-${suite}.json`);
    if (!fs.existsSync(baselineFile)) throw new Error(`基线不存在: ${baselineFile}`);
    const baseline = JSON.parse(fs.readFileSync(baselineFile, "utf8"));
    const ids = baseline.gate_suite?.question_ids || [];
    const questions = {};
    for (const qid of ids) {
      const rec = byId.get(qid);
      if (!rec) throw new Error(`suite ${suite} 的题 ${qid} 不在基线 runs.jsonl 中`);
      questions[qid] = {
        status: rec.status,
        primary_task: rec.primary_task || null,
        domain: rec.domain || null,
        difficulty: rec.difficulty || null,
        format: rec.format || null,
        chat_mode: rec.chat_mode || null,
        metrics: metricMapForRecord(rec),
        refusal: refusalSummary(rec),
      };
    }
    const payload = {
      suite,
      snapshot_id: baseline.snapshot_id,
      source_run_id: baseline.run_id || baseline.gate_suite?.source_run_id || null,
      generated_at: new Date().toISOString(),
      note: "从冻结 200 题基线的逐题 runs.jsonl 抽取，用于 gate.js 配对显著性检验；不含答案原文。",
      question_count: ids.length,
      questions,
    };
    const outPath = path.join(args.outDir, `per-question-${suite}.json`);
    console.log(`[per-question-baseline] ${suite}: questions=${ids.length} -> ${path.relative(ROOT, outPath)}`);
    if (!args.dryRun) {
      fs.mkdirSync(args.outDir, { recursive: true });
      fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n");
    }
  }
}

main();
