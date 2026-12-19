"use strict";

/**
 * 拒答判定 judge 兜底（refusal-v2 的边界题复核）。
 * 只在确定性规则返回 needs_judge_review 时调用，避免为绝大多数题增加 LLM 成本。
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { applyJudgeDecision } = require("./refusal");

const PROMPT_ID = "refusal-judge";
const PROMPT_VERSION = "refusal-judge.v1";
const EVALUATOR_VERSION = "refusal-judge-semantic-v1";
const PROMPT_FILE = path.join(__dirname, "prompts/refusal-judge.v1.md");

function promptInfo() {
  const text = fs.readFileSync(PROMPT_FILE, "utf8");
  const sha256 = crypto.createHash("sha256").update(text).digest("hex");
  return { prompt_id: PROMPT_ID, prompt_version: PROMPT_VERSION, evaluator_version: EVALUATOR_VERSION, prompt_file: PROMPT_FILE, prompt_sha256: sha256, text };
}

function buildMessages({ question = {}, answer = "", ruleJudgment = {} } = {}) {
  const info = promptInfo();
  const questionJson = {
    question: question.question || null,
    primary_task: question.primary_task || null,
    answerable: question.answerable ?? null,
    should_refuse: ruleJudgment.should_refuse ?? null,
    expected_behavior: question.expected_behavior || ruleJudgment.expected_behavior || null,
  };
  const ruleHintJson = {
    reason: ruleJudgment.reason || null,
    matched_patterns: (ruleJudgment.matched_patterns || []).slice(0, 6),
    ambiguous_patterns: (ruleJudgment.ambiguous_patterns || []).slice(0, 6),
    refusal_sentence_indexes: ruleJudgment.refusal_sentence_indexes || [],
    substantive_sentence_indexes: ruleJudgment.substantive_sentence_indexes || [],
    rule_version: ruleJudgment.rule_version || null,
  };
  return [
    { role: "system", content: info.text },
    {
      role: "user",
      content:
        `QUESTION_JSON:\n${JSON.stringify(questionJson, null, 2)}\n\n` +
        `RULE_HINT_JSON:\n${JSON.stringify(ruleHintJson, null, 2)}\n\n` +
        `MODEL_ANSWER_JSON:\n${JSON.stringify({ answer: String(answer || "") }, null, 2)}`,
    },
  ];
}

function validateVerdict(json) {
  if (!json || typeof json !== "object") throw new Error("refusal judge 输出不是对象");
  if (typeof json.is_refusal !== "boolean") throw new Error("refusal judge 输出缺少 boolean is_refusal");
  if (typeof json.has_substantive_answer !== "boolean") {
    throw new Error("refusal judge 输出缺少 boolean has_substantive_answer");
  }
  return {
    is_refusal: json.is_refusal,
    has_substantive_answer: json.has_substantive_answer,
    reason: typeof json.reason === "string" ? json.reason.slice(0, 500) : "",
  };
}

/**
 * 调用 judge 模型判定拒答。需要传入已构造好的 JudgeClient（或等效对象，具备 chatJson / model）。
 */
async function judgeRefusal({ question = {}, answer = "", ruleJudgment = {}, client, maxTokens = 512 } = {}) {
  if (!client || typeof client.chatJson !== "function") throw new Error("judgeRefusal 需要 client.chatJson");
  const info = promptInfo();
  const started = Date.now();
  const messages = buildMessages({ question, answer, ruleJudgment });
  const { json, raw, meta } = await client.chatJson(messages, { maxTokens });
  const verdict = validateVerdict(json);
  return {
    verdict,
    raw,
    meta: { ...meta, elapsed_ms: meta?.elapsed_ms ?? Date.now() - started },
    prompt_id: PROMPT_ID,
    prompt_version: PROMPT_VERSION,
    evaluator_version: EVALUATOR_VERSION,
    prompt_sha256: info.prompt_sha256,
  };
}

/**
 * 规则判定 + judge 兜底一步完成；返回更新后的 refusal 对象（含 decision_by="judge" 与 judge 详情）。
 */
async function resolveRefusalWithJudge({ question = {}, answer = "", ruleJudgment = {}, client } = {}) {
  const result = await judgeRefusal({ question, answer, ruleJudgment, client });
  const judgment = applyJudgeDecision(ruleJudgment, result.verdict, {
    model: client?.model || result.meta?.model || null,
    prompt_version: result.prompt_version,
    prompt_sha256: result.prompt_sha256,
    elapsed_ms: result.meta?.elapsed_ms ?? null,
  });
  return { judgment, judgeResult: result };
}

module.exports = {
  PROMPT_ID,
  PROMPT_VERSION,
  EVALUATOR_VERSION,
  PROMPT_FILE,
  promptInfo,
  buildMessages,
  validateVerdict,
  judgeRefusal,
  resolveRefusalWithJudge,
};
