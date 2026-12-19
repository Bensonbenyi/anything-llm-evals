#!/usr/bin/env node
"use strict";

/**
 * 阶段 06：本地发版全量回归流程（full）。
 *
 * 口径（2026-12-19 决策）：full 不在云端 CI 跑，发版前在本地执行本脚本：
 *   1. 校验 git 工作区干净（绑定即将发布的 commit）；
 *   2. 本地跑 full 套件（hidden 40 + regression-full 120，全量 judge，需本地 AnythingLLM + Phoenix trace）；
 *   3. 跑 gate.js（full：确定性 + 语义 + 拒答为硬门槛，性能/token 仅 WARN）；
 *   4. gate PASS 后把报告/门禁结论写入 evals/reports/releases/<version>/ 并更新 releases/index.md 留档；
 *      gate FAIL 时非零退出，不写留档。
 *
 * 用法：
 *   node evals/harness/release.js --version v0.2.0
 *   node evals/harness/release.js --version v0.2.0 --sync-phoenix   # 同时写回本地 Phoenix Experiment
 */

const fs = require("fs");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");
const { ROOT } = require("./lib/dataset");

function parseArgs(argv) {
  const args = {
    version: null,
    baseUrl: "http://localhost:3002",
    phoenixUrl: "http://localhost:6006",
    judgeModel: process.env.EVAL_JUDGE_MODEL || "glm-4-flash",
    judgeConcurrency: 6,
    syncPhoenix: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`参数 ${a} 缺少值`);
      return argv[i];
    };
    if (a === "--version") args.version = next();
    else if (a === "--base-url") args.baseUrl = next();
    else if (a === "--phoenix-url") args.phoenixUrl = next();
    else if (a === "--judge-model") args.judgeModel = next();
    else if (a === "--judge-concurrency") args.judgeConcurrency = Number(next());
    else if (a === "--sync-phoenix") args.syncPhoenix = true;
    else if (a === "--help" || a === "-h") {
      console.log(
        "用法：node evals/harness/release.js --version <vX.Y.Z> [--base-url <url>] [--phoenix-url <url>] " +
          "[--judge-model glm-4-flash] [--judge-concurrency 6] [--sync-phoenix]"
      );
      process.exit(0);
    } else throw new Error(`未知参数: ${a}`);
  }
  if (!args.version) throw new Error("必须指定 --version（例如 --version v0.2.0）");
  if (!/^[A-Za-z0-9._-]+$/.test(args.version)) throw new Error(`version 含非法字符: ${args.version}`);
  return args;
}

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
}

function ensureCleanWorktree() {
  const dirty = git(["status", "--porcelain", "--untracked-files=no"]);
  if (dirty) {
    console.error("[release] git 工作区不干净（已跟踪文件有改动），请先提交后再发版：");
    console.error(dirty);
    process.exit(2);
  }
  const untracked = git(["ls-files", "--others", "--exclude-standard"])
    .split(/\r?\n/)
    .filter(Boolean);
  if (untracked.length > 0) {
    console.warn(`[release] 注意：工作区存在未跟踪文件（不阻断，但请确认与本次发布无关）：${untracked.slice(0, 5).join(", ")}${untracked.length > 5 ? " ..." : ""}`);
  }
}

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function rebuildIndex(releasesRoot) {
  const rows = [];
  for (const entry of fs.readdirSync(releasesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const metaPath = path.join(releasesRoot, entry.name, "release.json");
    if (!fs.existsSync(metaPath)) continue;
    rows.push(JSON.parse(fs.readFileSync(metaPath, "utf8")));
  }
  rows.sort((a, b) => String(b.released_at || "").localeCompare(String(a.released_at || "")));
  const lines = [];
  lines.push("# 发版全量回归留档（full）");
  lines.push("");
  lines.push("> 由 `node evals/harness/release.js --version <version>` 在本地生成；每次发版一行，作为质量趋势记录。");
  lines.push("");
  lines.push("| 发版 | 时间 | commit | gate | success_rate | correctness | faithfulness | recall@k | ndcg@k | 报告 |");
  lines.push("|---|---|---|---|---:|---:|---:|---:|---:|---|");
  for (const r of rows) {
    const m = r.metrics || {};
    const fmt = (v) => (typeof v === "number" ? Number(v.toFixed(4)).toString() : "—");
    lines.push(
      `| ${r.version} | ${r.released_at} | \`${String(r.commit || "").slice(0, 8)}\` | ${r.gate_pass ? "PASS" : "FAIL"} | ${fmt(m.success_rate)} | ${fmt(m.correctness)} | ${fmt(m.faithfulness)} | ${fmt(m.retrieval_recall_at_k)} | ${fmt(m.retrieval_ndcg_at_k)} | [report.md](${r.version}/report.md) ｜ [gate.md](${r.version}/gate.md) |`
    );
  }
  lines.push("");
  fs.writeFileSync(path.join(releasesRoot, "index.md"), lines.join("\n"));
}

function main() {
  const args = parseArgs(process.argv);
  ensureCleanWorktree();
  const commit = git(["rev-parse", "HEAD"]);
  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
  const baselinePath = path.join(ROOT, "evals/baselines/baseline-full.json");
  const perQuestionPath = path.join(ROOT, "evals/baselines/per-question-full.json");
  const envFile = path.join(ROOT, "server/.env.development");
  for (const [label, p] of [
    ["baseline-full", baselinePath],
    ["per-question-full", perQuestionPath],
    ["server/.env.development", envFile],
  ]) {
    if (!fs.existsSync(p)) throw new Error(`缺少 ${label}: ${path.relative(ROOT, p)}`);
  }

  const version = args.version;
  const outDir = path.join(ROOT, "evals/artifacts/releases", version);
  fs.mkdirSync(outDir, { recursive: true });
  const runId = `release-${version}-${commit.slice(0, 7)}`;
  console.log(`[release] version=${version} commit=${commit.slice(0, 12)} branch=${branch}`);
  console.log(`[release] full 全量回归开始（约 1 小时级）；产物目录 ${path.relative(ROOT, outDir)}`);

  const runArgs = [
    path.join(ROOT, "evals/harness/run.js"),
    "--suite", "full",
    "--variant", "baseline",
    "--run-id", runId,
    "--out-dir", outDir,
    "--report-out", path.join(outDir, "report.md"),
    "--base-url", args.baseUrl,
    "--phoenix-url", args.phoenixUrl,
    "--judge-model", args.judgeModel,
    "--judge-concurrency", String(args.judgeConcurrency),
  ];
  if (!args.syncPhoenix) runArgs.push("--skip-phoenix-sync");
  const runRes = spawnSync(process.execPath, runArgs, { cwd: ROOT, stdio: "inherit" });
  if (runRes.status !== 0) {
    console.error(`[release] full 评测执行失败（exit=${runRes.status}），未进入门禁与留档。`);
    process.exit(runRes.status || 1);
  }

  const gateOut = path.join(outDir, "gate.json");
  const gateMd = path.join(outDir, "gate.md");
  const gateArgs = [
    path.join(ROOT, "evals/harness/gate.js"),
    "--suite", "full",
    "--baseline", baselinePath,
    "--per-question-baseline", perQuestionPath,
    "--current", path.join(outDir, "results.json"),
    "--out", gateOut,
    "--markdown", gateMd,
  ];
  const gateRes = spawnSync(process.execPath, gateArgs, { cwd: ROOT, stdio: "inherit" });
  const gate = fs.existsSync(gateOut) ? JSON.parse(fs.readFileSync(gateOut, "utf8")) : null;
  if (gateRes.status !== 0 || !gate || !gate.pass) {
    console.error(`[release] 门禁未通过（exit=${gateRes.status}），已终止发布流程；详细结论见 ${path.relative(ROOT, gateMd)}`);
    process.exit(1);
  }

  const archiveDir = path.join(ROOT, "evals/reports/releases", version);
  fs.mkdirSync(archiveDir, { recursive: true });
  for (const name of ["report.md", "gate.md", "gate.json", "aggregate.json", "run-manifest.json"]) {
    const src = path.join(outDir, name);
    if (fs.existsSync(src)) copyFile(src, path.join(archiveDir, name));
  }
  const aggregate = JSON.parse(fs.readFileSync(path.join(outDir, "aggregate.json"), "utf8"));
  const metricMean = (k) => aggregate.metrics?.[k]?.mean ?? null;
  const releaseMeta = {
    version,
    released_at: new Date().toISOString(),
    commit,
    branch,
    run_id: runId,
    suite: "full",
    gate_pass: true,
    baseline_snapshot_id: gate.baseline_snapshot_id,
    failed_count: gate.failed.length,
    warning_count: gate.warnings.length,
    question_count: aggregate.total_questions,
    ok_count: aggregate.ok_count,
    error_count: aggregate.error_count,
    judge_error_count: aggregate.judge_error_count,
    metrics: {
      success_rate: metricMean("success_rate"),
      correctness: metricMean("correctness"),
      faithfulness: metricMean("faithfulness"),
      answer_relevance: metricMean("answer_relevance"),
      context_recall: metricMean("context_recall"),
      retrieval_recall_at_k: metricMean("retrieval_recall_at_k"),
      retrieval_ndcg_at_k: metricMean("retrieval_ndcg_at_k"),
    },
    refusal: aggregate.refusal
      ? {
          refusal_accuracy: aggregate.refusal.refusal_accuracy,
          false_answer_rate: aggregate.refusal.false_answer_rate,
          over_refusal_rate: aggregate.refusal.over_refusal_rate,
        }
      : null,
    artifacts: {
      archive: path.relative(ROOT, archiveDir),
      run_dir: path.relative(ROOT, outDir),
    },
  };
  fs.writeFileSync(path.join(archiveDir, "release.json"), JSON.stringify(releaseMeta, null, 2) + "\n");
  rebuildIndex(path.join(ROOT, "evals/reports/releases"));
  console.log(`[release] gate PASS；留档已写入 ${path.relative(ROOT, archiveDir)}`);
  console.log(`[release] 下一步：提交 evals/reports/releases/${version}/ 与 evals/reports/releases/index.md，然后再打发布 tag。`);
}

try {
  main();
} catch (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
}
