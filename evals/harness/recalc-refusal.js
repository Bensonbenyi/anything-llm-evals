#!/usr/bin/env node
"use strict";

/**
 * 离线重算拒答判定（refusal-v2）：
 * 读取本地已保存的 runs.jsonl（不重跑 RAG / 不重新调生成模型），用 refusal-v2 规则
 * 重算每题的 refusal 字段与拒答三指标，并同步：
 * - 不可答题（T7 / answerable=false / expected_behavior=refuse）的 success（依赖 correct_refusal）；
 * - 同目录 aggregate.json / failure-samples.json / results.json；
 * - run-manifest.json 的 evaluator_versions.refusal。
 * 旧口径保留在每条记录的 refusal_v1 字段中，便于审计对比。
 *
 * 规则返回 needs_judge_review 的边界题：
 * - 默认保持 pending（不进入拒答指标分母，单独计入 counts.needs_judge_review）；
 * - 传 --judge-fallback 时调用 judge 兜底（需本地 API key / judge cache）。
 *
 * 用法：
 *   node evals/harness/recalc-refusal.js --dry-run
 *   node evals/harness/recalc-refusal.js
 *   node evals/harness/recalc-refusal.js --dir evals/artifacts/p4/p4-baseline-200 --judge-fallback
 */

const fs = require("fs");
const path = require("path");
const E = require("../evaluators");
const { ROOT } = require("./lib/dataset");
const { aggregateRecords, buildFailureSamples } = require("./lib/aggregate");

const DEFAULT_DIRS = [
  "evals/artifacts/p4/p4-baseline-200",
  "evals/artifacts/p4/p4-baseline-robustness",
  "evals/artifacts/p4/p4-repro-smoke",
  "evals/artifacts/p5/exp1-rerank-on-hidden",
  "evals/artifacts/p5/exp2-topn-2-dev",
  "evals/artifacts/p5/exp2-topn-6-dev",
  "evals/artifacts/p5/exp2-topn-8-dev",
  "evals/artifacts/p5/exp2-topn-10-dev",
  "evals/artifacts/p5/exp2-topn-6-hidden",
  "evals/artifacts/p5/exp3-code-opt-e1-hidden",
  "evals/artifacts/p5/exp4-concise-prompt-hidden",
];

function parseArgs(argv) {
  const args = {
    dirs: [],
    dryRun: false,
    judgeFallback: false,
    judgeModel: process.env.EVAL_JUDGE_MODEL || "glm-4-flash",
    summaryOut: path.join(ROOT, "evals/artifacts/refusal-v2-recalc-summary.json"),
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`参数 ${a} 缺少值`);
      return argv[i];
    };
    if (a === "--dir") args.dirs.push(next());
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "--judge-fallback") args.judgeFallback = true;
    else if (a === "--judge-model") args.judgeModel = next();
    else if (a === "--summary-out") args.summaryOut = next();
    else if (a === "--help" || a === "-h") {
      console.log("用法：node evals/harness/recalc-refusal.js [--dir <dir>]... [--dry-run] [--judge-fallback] [--judge-model <model>] [--summary-out <file>]");
      process.exit(0);
    } else throw new Error(`未知参数: ${a}`);
  }
  if (args.dirs.length === 0) args.dirs = DEFAULT_DIRS;
  args.dirs = args.dirs.map((d) => path.resolve(ROOT, d));
  return args;
}

function readJsonl(file) {
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

function writeJsonlAtomic(file, records) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  fs.renameSync(tmp, file);
}

function outcomeCounts(records) {
  const counts = {};
  for (const r of records) {
    if (!r || r.status !== "ok") continue;
    const o = r.refusal && r.refusal.outcome ? r.refusal.outcome : "missing";
    counts[o] = (counts[o] || 0) + 1;
  }
  return counts;
}

function judgeErrorCounts(records) {
  const out = {};
  for (const r of records) {
    if (r && r.refusal && r.refusal.judge_error) out.judge_error = (out.judge_error || 0) + 1;
  }
  return out;
}

async function processDir(dir, args) {
  const runsPath = path.join(dir, "runs.jsonl");
  if (!fs.existsSync(runsPath)) {
    return { dir: path.relative(ROOT, dir), skipped: true, reason: "runs.jsonl 不存在" };
  }
  const records = readJsonl(runsPath);
  const beforeOutcomes = outcomeCounts(records);
  const flips = {};
  const changeList = [];
  let evaluated = 0;
  let pending = 0;
  let judgeResolved = 0;
  let judgeFailed = 0;
  let successFlips = 0;
  let client = null;

  for (const rec of records) {
    if (!rec || rec.status !== "ok") continue;
    const oldRefusal = rec.refusal || null;
    if (oldRefusal && !rec.refusal_v1) rec.refusal_v1 = oldRefusal;
    const oldOutcome = oldRefusal ? oldRefusal.outcome : null;
    const q = {
      primary_task: rec.primary_task || null,
      answerable: rec.answerable,
      expected_behavior: rec.expected_behavior || null,
    };
    let judgment = E.refusalJudgment(q, rec.answer || "");
    if (judgment.needs_judge_review && args.judgeFallback) {
      try {
        if (!client) {
          const { JudgeClient } = require("../evaluators/judge/client");
          client = new JudgeClient({
            model: args.judgeModel,
            cacheDir: path.join(dir, "refusal-judge-cache"),
          });
        }
        const { resolveRefusalWithJudge } = require("../evaluators/refusal-judge");
        const { judgment: resolved } = await resolveRefusalWithJudge({
          question: {
            question: rec.question,
            primary_task: rec.primary_task,
            answerable: rec.answerable,
            expected_behavior: rec.expected_behavior || null,
          },
          answer: rec.answer || "",
          ruleJudgment: judgment,
          client,
        });
        judgment = resolved;
        judgeResolved += 1;
      } catch (err) {
        judgeFailed += 1;
        judgment = { ...judgment, judge_error: String(err.message || err).slice(0, 500) };
      }
    }
    if (judgment.outcome === "needs_judge_review") pending += 1;
    rec.refusal = judgment;
    evaluated += 1;

    // 不可答题的单题成功依赖 correct_refusal；离线重算时保持与 judge 已冻结分数一致
    const unanswerable =
      rec.answerable === false || rec.primary_task === "T7" || rec.expected_behavior === "refuse";
    if (
      unanswerable &&
      rec.judge_status === "ok" &&
      rec.semantic &&
      rec.semantic.scores &&
      typeof rec.semantic.scores.correctness === "number"
    ) {
      const newSuccess = Boolean(
        judgment.outcome === "correct_refusal" && rec.semantic.scores.correctness >= 0.75
      );
      if (rec.success !== newSuccess) successFlips += 1;
      rec.success = newSuccess;
      rec.success_score = rec.semantic.scores.correctness;
      rec.success_rule = "refusal";
    }

    if (oldOutcome !== judgment.outcome) {
      const key = `${oldOutcome}->${judgment.outcome}`;
      flips[key] = (flips[key] || 0) + 1;
      changeList.push({
        question_id: rec.question_id,
        primary_task: rec.primary_task || null,
        old_outcome: oldOutcome,
        new_outcome: judgment.outcome,
        reason: judgment.reason || null,
        decision_by: judgment.decision_by || null,
      });
    }
  }

  const summary = {
    dir: path.relative(ROOT, dir),
    records: records.length,
    evaluated,
    before_outcomes: beforeOutcomes,
    after_outcomes: outcomeCounts(records),
    flips,
    success_flips: successFlips,
    pending_judge_review: pending,
    judge_resolved: judgeResolved,
    judge_failed: judgeFailed,
    judge_errors: judgeErrorCounts(records),
    changes: changeList,
  };

  if (!args.dryRun) {
    writeJsonlAtomic(runsPath, records);
    const suite = (() => {
      try {
        const agg = JSON.parse(fs.readFileSync(path.join(dir, "aggregate.json"), "utf8"));
        return agg.suite || null;
      } catch (_) {
        return null;
      }
    })();
    const agg = aggregateRecords(records, { suite });
    const failures = buildFailureSamples(records);
    fs.writeFileSync(path.join(dir, "aggregate.json"), JSON.stringify(agg, null, 2));
    fs.writeFileSync(path.join(dir, "failure-samples.json"), JSON.stringify(failures, null, 2));
    const resultsPath = path.join(dir, "results.json");
    if (fs.existsSync(resultsPath)) {
      const results = JSON.parse(fs.readFileSync(resultsPath, "utf8"));
      results.aggregate = agg;
      results.records = records.map((r) => ({ ...r, trace_summary: undefined }));
      fs.writeFileSync(resultsPath, JSON.stringify(results, null, 2));
    }
    const manifestPath = path.join(dir, "run-manifest.json");
    if (fs.existsSync(manifestPath)) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      manifest.evaluator_versions = { ...(manifest.evaluator_versions || {}), refusal: E.VERSIONS.refusal };
      manifest.refusal_recalc = {
        evaluated_at: new Date().toISOString(),
        evaluator_version: E.VERSIONS.refusal,
        rule_version: E.RULE_VERSION || null,
        judge_fallback: args.judgeFallback,
      };
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    }
  }
  return summary;
}

async function main() {
  const args = parseArgs(process.argv);
  const summaries = [];
  for (const dir of args.dirs) {
    try {
      const s = await processDir(dir, args);
      summaries.push(s);
      if (s.skipped) {
        console.log(`[skip] ${s.dir}: ${s.reason}`);
      } else {
        console.log(
          `[recalc-refusal] ${s.dir} ok=${s.evaluated} flips=${JSON.stringify(s.flips)} success_flips=${s.success_flips} pending=${s.pending_judge_review}`
        );
        console.log(`  before=${JSON.stringify(s.before_outcomes)}`);
        console.log(`  after =${JSON.stringify(s.after_outcomes)}`);
      }
    } catch (err) {
      summaries.push({ dir: path.relative(ROOT, dir), error: String(err.message || err) });
      console.error(`[recalc-refusal] ERROR ${path.relative(ROOT, dir)}: ${err.message || err}`);
    }
  }
  const payload = {
    generated_at: new Date().toISOString(),
    evaluator_version: E.VERSIONS.refusal,
    dry_run: args.dryRun,
    judge_fallback: args.judgeFallback,
    judge_model: args.judgeFallback ? args.judgeModel : null,
    dirs: summaries,
  };
  if (!args.dryRun) {
    fs.mkdirSync(path.dirname(args.summaryOut), { recursive: true });
    fs.writeFileSync(args.summaryOut, JSON.stringify(payload, null, 2) + "\n");
    console.log(`[recalc-refusal] summary: ${path.relative(ROOT, args.summaryOut)}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
