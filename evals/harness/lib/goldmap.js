"use strict";

/**
 * 阶段 06：workspace vectorId 重映射。
 *
 * 背景：AnythingLLM 每次灌库都会为每个 chunk 生成新的随机 uuidv4 作为 vectorId，
 * 而冻结题集的 gold_chunk_ids 记的是首次灌库时的 vectorId（即 chunks.jsonl 的 chunk_id）。
 * 一旦重灌（缓存未命中 / 改了分块或 embedding 代码），两者就对不上。
 *
 * 做法：不绕过系统写库，只读本地 SQLite + vector-cache（灌库时 server 自动写的 chunk 缓存）：
 *   1) 用 workspace_documents 的 docpath 定位文档对应的语料 corpus_doc_id（按 manifest 文件名匹配）；
 *   2) document_vectors 按自增 id 顺序给出该文档当前的 vectorId 序列；
 *   3) vector-cache 文件（key = uuidv5(docpath, URL)）里按同一顺序存着 chunk 文本；
 *   4) 对每个语料文档，把旧 chunk 文本 → 当前 vectorId 一一配对，得到 旧 chunk_id → 新 vectorId。
 *
 * 若当前 chunk 文本与冻结 chunks.jsonl 无法一一匹配（例如 TextSplitter/embedding 改动导致分块变化），
 * 说明冻结数据集已经和当前系统不一致，必须重建数据集与基线，而不是静默继续。
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");

const ROOT = path.resolve(__dirname, "../../..");
const UUID_NAMESPACE_URL = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";

function uuidv5Url(name) {
  const ns = Buffer.from(UUID_NAMESPACE_URL.replace(/-/g, ""), "hex");
  const hash = crypto
    .createHash("sha1")
    .update(Buffer.concat([ns, Buffer.from(String(name), "utf8")]))
    .digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function deriveCorpusDocId(docPath, manifestDocs) {
  const p = String(docPath || "");
  let best = null;
  for (const doc of manifestDocs) {
    const base = path.basename(doc.output || "");
    if (!base) continue;
    if (p.includes(base) && (!best || base.length > best.base.length)) {
      best = { base, id: doc.id };
    }
  }
  return best ? best.id : null;
}

function readJsonl(file) {
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

/**
 * 灌库时 TextSplitter 会把 collection 阶段的 <document_metadata> 头（含上传/解析时间戳等）
 * 拼进每个 chunk；冻结 chunks.jsonl 与重灌后的文本只有这个头可能不同。匹配时剥离它。
 */
function normalizeChunkTextForMatch(text) {
  return String(text ?? "")
    .replace(/<document_metadata>[\s\S]*?<\/document_metadata>/g, "")
    .trim();
}

function readManifestDocs(manifestPath) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (!Array.isArray(manifest.docs)) throw new Error(`manifest 缺少 docs: ${manifestPath}`);
  return manifest.docs;
}

/**
 * 只读 SQLite + vector-cache，返回当前 workspace 中每个语料文档的 {vectorId, text} 列表。
 */
function collectWorkspaceChunks({
  dbPath = path.join(ROOT, "server/storage/anythingllm.db"),
  vectorCacheDir = path.join(ROOT, "server/storage/vector-cache"),
  workspaceSlug,
  manifestPath = path.join(ROOT, "evals/corpus-full/manifest.json"),
}) {
  const manifestDocs = readManifestDocs(manifestPath);
  const db = new DatabaseSync(dbPath);
  try {
    const ws = db.prepare("SELECT id, slug FROM workspaces WHERE slug = ?").get(workspaceSlug);
    if (!ws) throw new Error(`workspace 不存在: ${workspaceSlug}`);
    const docs = db
      .prepare("SELECT docId, docpath FROM workspace_documents WHERE workspaceId = ? ORDER BY id ASC")
      .all(ws.id);
    const vectorStmt = db.prepare(
      "SELECT vectorId FROM document_vectors WHERE docId = ? ORDER BY id ASC"
    );
    const byCorpus = new Map();
    const unknownDocs = [];
    for (const doc of docs) {
      const corpusDocId = deriveCorpusDocId(doc.docpath, manifestDocs);
      if (!corpusDocId) {
        unknownDocs.push(doc.docpath);
        continue;
      }
      const cacheFile = path.join(vectorCacheDir, `${uuidv5Url(doc.docpath)}.json`);
      if (!fs.existsSync(cacheFile)) {
        throw new Error(
          `缺少 vector-cache 文件，无法重映射 chunk 顺序: ${doc.docpath}（期望 ${cacheFile}）`
        );
      }
      const batches = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
      const texts = [];
      for (const batch of Array.isArray(batches) ? batches : []) {
        for (const chunk of Array.isArray(batch) ? batch : []) {
          const text = chunk && chunk.metadata ? chunk.metadata.text : chunk?.text;
          if (typeof text === "string") texts.push(text);
        }
      }
      const vectorIds = vectorStmt.all(doc.docId).map((r) => r.vectorId);
      if (vectorIds.length !== texts.length) {
        throw new Error(
          `vector-cache 与 document_vectors 数量不一致: ${doc.docpath} cache=${texts.length} db=${vectorIds.length}`
        );
      }
      if (!byCorpus.has(corpusDocId)) byCorpus.set(corpusDocId, []);
      for (let i = 0; i < vectorIds.length; i += 1) {
        byCorpus.get(corpusDocId).push({ vectorId: vectorIds[i], text: texts[i] });
      }
    }
    return { byCorpus, unknownDocs, workspaceId: Number(ws.id) };
  } finally {
    db.close();
  }
}

function workspaceVectorIdSet({
  dbPath = path.join(ROOT, "server/storage/anythingllm.db"),
  workspaceSlug,
}) {
  const db = new DatabaseSync(dbPath);
  try {
    const ws = db.prepare("SELECT id FROM workspaces WHERE slug = ?").get(workspaceSlug);
    if (!ws) throw new Error(`workspace 不存在: ${workspaceSlug}`);
    const rows = db
      .prepare(
        `SELECT v.vectorId AS id FROM document_vectors v
         JOIN workspace_documents d ON v.docId = d.docId
         WHERE d.workspaceId = ?`
      )
      .all(ws.id);
    return new Set(rows.map((r) => r.id));
  } finally {
    db.close();
  }
}

/**
 * 构建旧 chunk_id → 当前 workspace vectorId 的映射。
 * 若冻结 chunk_id 已全部存在于当前 workspace（缓存自原始灌库）则返回 identity 映射（applied=false）。
 */
function buildGoldRemap({
  chunksPath = path.join(ROOT, "evals/datasets/corpus-full-v2-0dea63bde9bc/chunks.jsonl"),
  manifestPath = path.join(ROOT, "evals/corpus-full/manifest.json"),
  dbPath = path.join(ROOT, "server/storage/anythingllm.db"),
  vectorCacheDir = path.join(ROOT, "server/storage/vector-cache"),
  workspaceSlug,
  expectedChunks = null,
}) {
  const frozen = readJsonl(chunksPath);
  const existingIds = workspaceVectorIdSet({ dbPath, workspaceSlug });
  if (expectedChunks != null && existingIds.size !== expectedChunks) {
    throw new Error(
      `workspace ${workspaceSlug} 向量数=${existingIds.size} != 期望 ${expectedChunks}，无法构建重映射`
    );
  }
  const allOldPresent = frozen.every((c) => existingIds.has(c.chunk_id));
  if (allOldPresent) {
    const identity = new Map(frozen.map((c) => [c.chunk_id, c.chunk_id]));
    return {
      applied: false,
      reason: "frozen_chunk_ids_present_in_workspace",
      mapping: identity,
      reverse: new Map(frozen.map((c) => [c.chunk_id, c.chunk_id])),
      frozenById: new Map(frozen.map((c) => [c.chunk_id, c])),
      stats: {
        frozen_chunks: frozen.length,
        workspace_vectors: existingIds.size,
        mapped: frozen.length,
        unmapped: 0,
        extra_new_chunks: 0,
      },
    };
  }

  const { byCorpus, unknownDocs } = collectWorkspaceChunks({
    dbPath,
    vectorCacheDir,
    workspaceSlug,
    manifestPath,
  });
  if (unknownDocs.length > 0) {
    throw new Error(
      `workspace 中有 ${unknownDocs.length} 个文档无法归属到语料 manifest（如 ${unknownDocs.slice(0, 3).join(", ")}）`
    );
  }

  const oldByCorpus = new Map();
  for (const rec of frozen) {
    if (!oldByCorpus.has(rec.corpus_doc_id)) oldByCorpus.set(rec.corpus_doc_id, []);
    oldByCorpus.get(rec.corpus_doc_id).push(rec);
  }

  const mapping = new Map();
  const reverse = new Map();
  const unmapped = [];
  let extraNew = 0;
  for (const [corpusDocId, oldList] of oldByCorpus.entries()) {
    const newList = byCorpus.get(corpusDocId) || [];
    const buckets = new Map();
    for (const item of newList) {
      const key = normalizeChunkTextForMatch(item.text);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(item.vectorId);
    }
    const consumed = new Set();
    for (const oldRec of oldList) {
      const queue = buckets.get(normalizeChunkTextForMatch(oldRec.text));
      let newId = null;
      while (queue && queue.length > 0) {
        const candidate = queue.shift();
        if (!consumed.has(candidate)) {
          newId = candidate;
          break;
        }
      }
      if (!newId) {
        unmapped.push({ chunk_id: oldRec.chunk_id, corpus_doc_id: corpusDocId, chunk_index: oldRec.chunk_index });
        continue;
      }
      consumed.add(newId);
      mapping.set(oldRec.chunk_id, newId);
      reverse.set(newId, oldRec.chunk_id);
    }
    extraNew += newList.length - consumed.size;
  }

  if (unmapped.length > 0) {
    throw new Error(
      `gold 重映射失败：冻结 chunks.jsonl 中有 ${unmapped.length} 个 chunk 在当前 workspace 中找不到相同文本的 chunk` +
        `（例如 ${unmapped.slice(0, 3).map((u) => `${u.corpus_doc_id}#${u.chunk_index}`).join(", ")}）。` +
        `这通常意味着 TextSplitter/embedding 等灌库相关代码已变化，冻结数据集/基线需要重建。`
    );
  }

  return {
    applied: true,
    reason: "remapped_by_corpus_doc_and_chunk_text",
    mapping,
    reverse,
    frozenById: new Map(frozen.map((c) => [c.chunk_id, c])),
    stats: {
      frozen_chunks: frozen.length,
      workspace_vectors: existingIds.size,
      mapped: mapping.size,
      unmapped: 0,
      extra_new_chunks: extraNew,
    },
  };
}

/**
 * 把题集 gold_chunk_ids 替换为当前 workspace vectorId，同时保留冻结 id 在 _frozen_gold_chunk_ids。
 * 返回新题集对象数组（不修改入参）。
 */
function remapQuestions(questions, remap) {
  if (!remap || !remap.applied) return questions;
  return questions.map((q) => {
    const frozen = q.gold_chunk_ids || [];
    const mapped = frozen.map((id) => remap.mapping.get(id)).filter(Boolean);
    if (mapped.length !== frozen.length) {
      const missing = frozen.filter((id) => !remap.mapping.has(id));
      throw new Error(`题 ${q.id} 的 gold_chunk_ids 有 ${missing.length} 个无法重映射: ${missing.slice(0, 3).join(", ")}`);
    }
    return { ...q, _frozen_gold_chunk_ids: frozen, gold_chunk_ids: mapped };
  });
}

/**
 * 把当前 workspace 的 vectorId 回填进 chunkMap（key 用新 id，内容复用冻结 chunk 信息）。
 */
function augmentChunkMapWithRemap(chunkMap, remap) {
  if (!remap || !remap.applied) return chunkMap;
  for (const [oldId, newId] of remap.mapping.entries()) {
    if (oldId === newId) continue;
    const info = chunkMap.get(oldId);
    if (info) chunkMap.set(newId, { ...info, chunk_id: newId, frozen_chunk_id: oldId });
  }
  return chunkMap;
}

module.exports = {
  UUID_NAMESPACE_URL,
  uuidv5Url,
  normalizeChunkTextForMatch,
  deriveCorpusDocId,
  collectWorkspaceChunks,
  workspaceVectorIdSet,
  buildGoldRemap,
  remapQuestions,
  augmentChunkMapWithRemap,
};
