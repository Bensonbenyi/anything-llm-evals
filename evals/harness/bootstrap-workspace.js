#!/usr/bin/env node
"use strict";

/**
 * 阶段 06：为 CI（或全新本地环境）准备评测 workspace。
 *
 * 幂等：
 * - workspace 已存在且 chunk 数、基线配置都正确 → 直接退出（命中缓存时秒级返回）；
 * - 否则创建 workspace / API key，并通过真实上传链路灌入 corpus-full-v2 全量 400 篇（5378 chunk）。
 *
 * 用法：
 *   node evals/harness/bootstrap-workspace.js \
 *     --base-url http://localhost:3002 --workspace rag-eval-corpus-full-v2
 */

const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { execFileSync } = require("child_process");
const { ROOT, ping, httpJson } = require("./lib/anythingllm");

const BASELINE_CONFIG = {
  topN: 4,
  similarityThreshold: 0.25,
  vectorSearchMode: "default",
  chatMode: "query",
};

function parseArgs(argv) {
  const args = {
    baseUrl: "http://localhost:3002",
    workspace: "rag-eval-corpus-full-v2",
    manifest: "evals/corpus-full/manifest.json",
    corpusDir: "evals/corpus-full",
    db: "server/storage/anythingllm.db",
    log: "evals/artifacts/ci/ingest-log.json",
    expectedChunks: 5378,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`参数 ${a} 缺少值`);
      return argv[i];
    };
    if (a === "--base-url") args.baseUrl = next();
    else if (a === "--workspace") args.workspace = next();
    else if (a === "--manifest") args.manifest = next();
    else if (a === "--corpus-dir") args.corpusDir = next();
    else if (a === "--db") args.db = next();
    else if (a === "--log") args.log = next();
    else if (a === "--expected-chunks") args.expectedChunks = Number(next());
    else if (a === "--help" || a === "-h") {
      console.log(
        "用法：node evals/harness/bootstrap-workspace.js [--base-url <url>] [--workspace <slug>] [--expected-chunks <n>] [--log <file>]"
      );
      process.exit(0);
    } else throw new Error(`未知参数: ${a}`);
  }
  return args;
}

function readDbState(dbPath, slug, expectedChunks) {
  if (!fs.existsSync(dbPath)) return { exists: false, ready: false };
  const db = new DatabaseSync(dbPath);
  try {
    const ws = db.prepare("SELECT * FROM workspaces WHERE slug = ?").get(slug);
    if (!ws) return { exists: false, ready: false };
    const chunks = Number(
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM document_vectors v
           JOIN workspace_documents d ON v.docId = d.docId
           WHERE d.workspaceId = ?`
        )
        .get(ws.id).c
    );
    const docs = Number(
      db.prepare("SELECT COUNT(*) AS c FROM workspace_documents WHERE workspaceId = ?").get(ws.id).c
    );
    const configOk =
      Number(ws.topN) === BASELINE_CONFIG.topN &&
      Number(ws.similarityThreshold) === BASELINE_CONFIG.similarityThreshold &&
      ws.vectorSearchMode === BASELINE_CONFIG.vectorSearchMode;
    const ready = chunks === expectedChunks && configOk;
    const apiKeyRow = db.prepare("SELECT secret FROM api_keys ORDER BY id ASC LIMIT 1").get();
    return {
      exists: true,
      ready,
      workspaceId: Number(ws.id),
      chunks,
      docs,
      configOk,
      config: {
        topN: ws.topN,
        similarityThreshold: ws.similarityThreshold,
        vectorSearchMode: ws.vectorSearchMode,
        chatMode: ws.chatMode,
        openAiTemp: ws.openAiTemp,
      },
      apiKey: apiKeyRow?.secret || null,
    };
  } finally {
    db.close();
  }
}

async function ensureWorkspace(args) {
  const res = await httpJson("POST", `${args.baseUrl}/api/workspace/new`, {
    name: args.workspace,
  });
  const ws = res.workspace;
  if (!ws || !ws.slug) throw new Error(`创建 workspace 失败: ${JSON.stringify(res).slice(0, 300)}`);
  if (ws.slug !== args.workspace) {
    throw new Error(`workspace slug 与预期不符: got=${ws.slug} expected=${args.workspace}`);
  }
  return ws;
}

async function ensureBaselineConfig(args) {
  const res = await httpJson("POST", `${args.baseUrl}/api/workspace/${args.workspace}/update`, BASELINE_CONFIG);
  const ws = res.workspace || {};
  if (
    Number(ws.topN) !== BASELINE_CONFIG.topN ||
    Number(ws.similarityThreshold) !== BASELINE_CONFIG.similarityThreshold ||
    ws.vectorSearchMode !== BASELINE_CONFIG.vectorSearchMode
  ) {
    throw new Error(`设置 workspace 基线配置失败: ${JSON.stringify(res).slice(0, 300)}`);
  }
}

async function ensureApiKey(args, currentKey) {
  if (currentKey) return currentKey;
  const res = await httpJson("POST", `${args.baseUrl}/api/system/generate-api-key`, {
    name: "rag-eval-ci",
  });
  const secret = res.apiKey?.secret;
  if (!secret) throw new Error(`生成 API key 失败: ${JSON.stringify(res).slice(0, 300)}`);
  return secret;
}

async function main() {
  const args = parseArgs(process.argv);
  const dbPath = path.resolve(ROOT, args.db);
  const manifestPath = path.resolve(ROOT, args.manifest);
  const corpusDir = path.resolve(ROOT, args.corpusDir);
  const logPath = path.resolve(ROOT, args.log);
  if (!fs.existsSync(manifestPath)) throw new Error(`manifest 不存在: ${manifestPath}`);
  const online = await ping(args.baseUrl);
  if (!online) throw new Error(`AnythingLLM 服务不可用: ${args.baseUrl}/api/ping`);

  let state = readDbState(dbPath, args.workspace, args.expectedChunks);
  if (state.ready) {
    console.log(
      `[bootstrap] workspace ready: slug=${args.workspace} chunks=${state.chunks} docs=${state.docs} config=${JSON.stringify(state.config)}`
    );
    return;
  }
  if (!state.exists) {
    console.log(`[bootstrap] creating workspace ${args.workspace} ...`);
    await ensureWorkspace(args);
    await ensureBaselineConfig(args);
    state = readDbState(dbPath, args.workspace, args.expectedChunks);
  } else {
    console.log(
      `[bootstrap] workspace exists but not ready: chunks=${state.chunks}/${args.expectedChunks} configOk=${state.configOk}; ensuring baseline config`
    );
    await ensureBaselineConfig(args);
  }
  const apiKey = await ensureApiKey(args, state.apiKey);
  console.log(`[bootstrap] API key ready; ingesting corpus (${path.relative(ROOT, manifestPath)}) ...`);
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  execFileSync(
    process.execPath,
    [
      path.resolve(ROOT, "evals/corpus-full/tools/ingest_corpus.mjs"),
      "--base-url",
      args.baseUrl,
      "--workspace",
      args.workspace,
      "--manifest",
      args.manifest,
      "--corpus-dir",
      args.corpusDir,
      "--log",
      args.log,
      "--db",
      args.db,
    ],
    {
      cwd: ROOT,
      env: { ...process.env, EVAL_API_KEY: apiKey },
      stdio: "inherit",
    }
  );
  let after = readDbState(dbPath, args.workspace, args.expectedChunks);
  if (!after.ready && !after.configOk) {
    // 灌库不会改 workspace 配置；仅当配置确实不对时才再走一次 API 修正
    await ensureBaselineConfig(args);
    after = readDbState(dbPath, args.workspace, args.expectedChunks);
  }
  if (!after.ready) {
    throw new Error(
      `[bootstrap] 灌库后校验失败: chunks=${after.chunks}/${args.expectedChunks} docs=${after.docs} configOk=${after.configOk}`
    );
  }
  console.log(
    `[bootstrap] done: workspace=${args.workspace} chunks=${after.chunks} docs=${after.docs} config=${JSON.stringify(after.config)}`
  );
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
