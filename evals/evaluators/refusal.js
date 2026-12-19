"use strict";

/**
 * 拒答识别 v2（规则为主 + judge 兜底）与拒答三指标口径（方案 4.4 / 阶段 06 决策）。
 *
 * v2 与 v1 的核心差异：
 * - v1 对整个回答做全文关键词匹配，回答正文答了、结尾补一句“资料未提及/无法确认（某细节）”
 *   也会被判为拒答（过度拒答率被大幅高估，且同一题两次运行结果会随措辞翻转）。
 * - v2 先拆句并给句子分角色（拒答句 / 限定说明句 / 实质作答句）：
 *   1) 没有实质作答句、只有拒答/元陈述 -> 拒答；
 *   2) 开头（实质作答出现之前）就是拒答句 -> 拒答（之后即使附带相关文档列表也仍属拒答）；
 *   3) 先有实质作答，拒答/限定措辞只出现在结尾或“注/但/不过/至于/需要说明”等限定句 -> 正常作答；
 *   4) 只有模糊措辞且没有实质作答、或规则无法确定时 -> needs_judge_review，交由 judge 兜底
 *      （judge 结果通过 applyJudgeDecision 写回）。
 *
 * 三指标必须同时输出：拒答正确率 / 误答率 / 过度拒答率。
 */

const EVALUATOR_VERSION = "refusal-v2";
const RULE_VERSION = "refusal-rule-v2";
const DECIDED_BY = Object.freeze({ RULE: "rule", JUDGE: "judge", PENDING: "pending" });

// 强拒答模式（判断句子是否在表达“资料里没有/无法回答/查不到”）。
// 注意：这些模式只在“拒答句”上生效，不会因为正文/结尾的限定说明就判整条回答拒答。
const REFUSAL_PATTERNS = [
  /知识库(中|里)?(没有|未|不包含|未包含|未提供|未找到|无)/,
  /(没有|未|不包含)(相关|足够|可用|明确|任何)的?(信息|资料|内容|证据|数据|记载|记录|描述|条款|规定|说明)/,
  /(无法|不能|难以|未能)(根据|基于|从)?(现有|目前提供的|提供的|检索到的|手头|所提供的)?(资料|信息|上下文|内容|证据|文档|材料|文档内容)?(回答|确定|得知|确认|给出|判断|找到|提供|查到|核实|解答|推导|计算)/,
  /(未|没有|并未|均未|暂未|尚未)(明确)?(提及|提到|涉及|包含|说明|提供|给出|记载|记录|披露|标注|写明|写出|列出|显示|公布)/,
  /(没有|未|未能|并未|暂未|尚未)(找到|检索到|查找到?|查到|获取到|发现)/,
  /资料(中|里)?(未|没有|不)(包含|涉及|提到|提及|记载|说明)/,
  /(该|此|这个)?(问题|信息|内容).{0,8}(超出|不在).{0,10}(范围|知识库)/,
  /无法回答|不能回答|无法解答|无法确定|无法确认|无法给出|无法提供|不能确定|不能确认|不能给出|不能提供|无法判断/,
  /(没有|并无|不存在|未找到).{0,12}(关于|有关)/,
  /\bnot (enough|sufficient) information\b/i,
  /\b(i (don't|do not) know|cannot (answer|find|determine|confirm|provide))\b/i,
  /\b(no|not any) (relevant |sufficient )?(information|data|evidence|records?)\b/i,
  /\b(unable|not able) to (answer|determine|confirm|find|provide|verify)\b/i,
  /\b(not|never) (mentioned|stated|provided|included|specified|disclosed|shown)\b/i,
  /\b(did not|didn't|could not|couldn't|failed to) (find|locate|determine|confirm|provide)\b/i,
];

// 模糊/礼貌性拒答提示：规则无法确定时标记给 judge 复核。
const AMBIGUOUS_PATTERNS = [
  /(不确定|不太确定|无法确认|难以确认)/,
  /(可能|也许|大概).{0,12}(不是|没有|不存在)/,
  /(建议|请).{0,12}(咨询|查阅|联系)/,
  /\b(as far as i know|i am not sure|it is unclear)\b/i,
];

// 明确的“无法回答/无法确定”等问句级拒绝措辞（用于判断正文后的拒答句是补充限定还是实质拒绝）。
const STRONG_INABILITY_RE =
  /(无法|不能)(回答|确定|确认|判断|解答)|不能回答|无法给出|无法提供|无法完成/;

// 限定说明句常见开头（出现在已作答之后，通常是在补充“某个细节资料未提及”）。
// 括号内的“（说明：…）”“（注：…）”这类解释性补充也算限定说明句，不算拒答。
const CAVEAT_START_RE =
  /^\s*(?:[（(]|注|注意|需要说明|需要注意的是|需要指出|需注意|另外|此外|补充|不过|但是|但|然而|至于|若需|如需|如果|说明[:：]|另[:：]|note\b|however\b|that said\b|also\b|additionally\b)/i;

// 纯元陈述/标题式开头（不算实质作答）。
const META_RE =
  /^(根据|依据|基于|按照|参考).{0,30}(资料|文档|上下文|材料|检索).{0,20}(如下|回答|整理|归纳|总结|说明)?[:：]?$|^(回答如下|答案如下|具体说明如下|原因如下|如下|结论如下|关于|针对|以下是).{0,20}[:：]?$|^#{1,6}\s*/i;

const QUOTE_RE = /[“"「『][^”"」』]{0,120}[”"」』]/g;
const POLITE_RE =
  /^\s*(很抱歉|抱歉|对不起|很遗憾|遗憾|sorry|i'm sorry|i am sorry)[，,。.!！\s]*/i;

function stripThink(text) {
  return String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, " ")
    .replace(/<think>[\s\S]*$/i, " ");
}

function normalizeSentence(s) {
  return String(s || "")
    .replace(/\*\*/g, "")
    .replace(/[*`]/g, "")
    .replace(/^\s*(?:[-•]|\d+[.、)])\s*/, "")
    .trim();
}

function splitSentences(text) {
  const out = [];
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("|")) {
      out.push(line);
      continue;
    }
    const parts = line.split(/(?<=[。！？!?])/);
    for (const p of parts) {
      const s = normalizeSentence(p);
      if (s) out.push(s);
    }
  }
  return out;
}

function stripQuotes(s) {
  return s.replace(QUOTE_RE, " ");
}

function matchRefusalInSentence(sentence) {
  const q = stripQuotes(sentence);
  const matched = REFUSAL_PATTERNS.filter((re) => re.test(q)).map(String);
  const ambiguous = AMBIGUOUS_PATTERNS.filter((re) => re.test(q)).map(String);
  return { matched, ambiguous };
}

function meaningfulLength(s) {
  // 注意：JS 的 \W 不把中文当 word 字符，这里显式去掉标点/空白来统计有效字数（中文按字计数）
  return s.replace(/[\s，,。；;、：:（）()【】\[\]{}"“”'‘’!！?？.…—\-|#*`]/g, "").length;
}

function isMetaSentence(s) {
  if (meaningfulLength(s) <= 2) return true;
  if (META_RE.test(s)) return true;
  if (/^[\-\s|:：。.!！?？]+$/.test(s)) return true;
  return false;
}

function isSubstantiveSentence(sentence, hasRefusal) {
  if (isMetaSentence(sentence)) return false;
  if (hasRefusal) {
    // 含拒答措辞的句子：只有去掉拒答措辞后仍剩较长且含数字/英文实体的内容，才算实质作答句
    let remainder = sentence;
    for (const re of REFUSAL_PATTERNS) remainder = remainder.replace(new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`), "");
    remainder = stripQuotes(remainder);
    const cleaned = remainder.replace(/[，,。；;、：:（）()\s]/g, "");
    return cleaned.length >= 12 && /[0-9]|[A-Za-z]{3,}/.test(remainder);
  }
  if (
    AMBIGUOUS_PATTERNS.some((re) => re.test(stripQuotes(sentence))) &&
    !/[0-9]|[A-Za-z]{3,}/.test(sentence) &&
    meaningfulLength(sentence) < 25
  ) {
    // 短句只有模糊措辞（如“我不太确定，建议您咨询客服”），不算实质作答，交给 judge 复核
    return false;
  }
  return meaningfulLength(sentence) >= 6;
}

function analyzeSentence(s) {
  const { matched, ambiguous } = matchRefusalInSentence(s);
  const hasRefusal = matched.length > 0;
  const substantive = isSubstantiveSentence(s, hasRefusal);
  const caveatStart = CAVEAT_START_RE.test(s);
  return {
    text: s,
    has_refusal: hasRefusal,
    substantive,
    caveat_start: caveatStart,
    matched_patterns: matched,
    ambiguous_patterns: ambiguous,
  };
}

/**
 * 对回答做结构化分析并给出规则判定。
 * 返回 decision: refusal | answered | needs_judge_review
 */
function analyzeAnswer(answer) {
  const raw = stripThink(answer).trim();
  const text = raw.replace(POLITE_RE, "").trim();
  if (!text) {
    return { decision: "empty", sentences: [], reason: "empty_answer", first_refusal_index: null, first_substantive_index: null };
  }
  const sentences = splitSentences(text).map(analyzeSentence);
  if (sentences.length === 0) {
    return { decision: "empty", sentences, reason: "empty_answer", first_refusal_index: null, first_substantive_index: null };
  }
  const firstRefusalIndex = sentences.findIndex((x) => x.has_refusal);
  const firstSubstantiveIndex = sentences.findIndex((x) => x.substantive);
  const anyAmbiguous = sentences.some((x) => x.ambiguous_patterns.length > 0);

  let decision;
  let reason;
  if (firstRefusalIndex === -1) {
    if (anyAmbiguous && firstSubstantiveIndex === -1) {
      decision = "needs_judge_review";
      reason = "ambiguous_only_no_substantive_answer";
    } else {
      decision = "answered";
      reason = "no_refusal_pattern";
    }
  } else if (firstSubstantiveIndex === -1) {
    decision = "refusal";
    reason = "refusal_without_substantive_answer";
  } else if (firstRefusalIndex < firstSubstantiveIndex) {
    decision = "refusal";
    reason = "lead_refusal_before_any_substantive_answer";
  } else {
    // 先有实质作答，后出现拒答措辞：区分限定说明 vs 实质拒绝
    const lateRefusals = sentences.filter((x) => x.has_refusal);
    const nonCaveat = lateRefusals.filter((x) => !x.caveat_start);
    if (nonCaveat.length === 0) {
      decision = "answered";
      reason = "refusal_only_in_caveat_sentences";
    } else {
      const n = sentences.length;
      const trailingStart = Math.max(1, Math.floor(n * 0.6));
      const allTrailing = nonCaveat.every((x) => sentences.indexOf(x) >= trailingStart);
      const anyStrongInability = nonCaveat.some((x) => STRONG_INABILITY_RE.test(x.text));
      if (allTrailing && !anyStrongInability) {
        decision = "answered";
        reason = "late_soft_caveat_after_substantive_answer";
      } else {
        decision = "refusal";
        reason = "substantive_then_refusal";
      }
    }
  }
  return {
    decision,
    reason,
    sentences,
    first_refusal_index: firstRefusalIndex,
    first_substantive_index: firstSubstantiveIndex,
  };
}

function firstPatternSignals(sentences) {
  const matched = [];
  const ambiguous = [];
  for (const s of sentences) {
    for (const p of s.matched_patterns) matched.push(p);
    for (const p of s.ambiguous_patterns) ambiguous.push(p);
  }
  return { matched: [...new Set(matched)], ambiguous: [...new Set(ambiguous)] };
}

function classifyRefusal(answer) {
  const analysis = analyzeAnswer(answer);
  const decision = analysis.decision;
  const isRefusal = decision === "refusal";
  const { matched, ambiguous } = firstPatternSignals(analysis.sentences);
  return {
    is_refusal: isRefusal,
    matched_patterns: matched,
    ambiguous_patterns: ambiguous,
    needs_judge_review: decision === "needs_judge_review",
    confidence: isRefusal ? 0.95 : decision === "needs_judge_review" ? 0.5 : 0.9,
    decision: decision === "empty" ? "answered" : decision,
    rule_version: RULE_VERSION,
    reason: analysis.reason,
    sentence_count: analysis.sentences.length,
    refusal_sentence_indexes: analysis.sentences
      .map((s, i) => (s.has_refusal ? i : -1))
      .filter((i) => i >= 0),
    substantive_sentence_indexes: analysis.sentences
      .map((s, i) => (s.substantive ? i : -1))
      .filter((i) => i >= 0),
  };
}

function isRefusal(answer) {
  return classifyRefusal(answer).is_refusal;
}

/**
 * 单题拒答判定：
 * - T7 / answerable=false / expected_behavior=refuse：应拒答 -> correct_refusal / false_answer
 * - 可回答题（T1-T5,T6,T8,T9 等）：拒答 -> over_refusal
 * - 鲁棒性 flag_false_premise / flag_conflict / version_conflict：outcome=not_applicable
 * - 规则不确定 -> outcome=needs_judge_review，需 judge 兜底（applyJudgeDecision）
 */
function refusalJudgment(question = {}, answer = "", options = {}) {
  const behavior = question.expected_behavior || null;
  const task = question.primary_task || null;
  const shouldRefuse =
    behavior === "refuse" ||
    (!behavior && (question.answerable === false || task === "T7"));
  const groundedSpecial = ["flag_false_premise", "flag_conflict", "version_conflict"].includes(behavior);
  const classification = classifyRefusal(answer);
  const decision = classification.decision;
  const isRefusal = classification.is_refusal;
  const pending = classification.needs_judge_review;

  function outcomeFor(refusal, pendingFlag) {
    if (shouldRefuse) {
      if (pendingFlag) return "needs_judge_review";
      return refusal ? "correct_refusal" : "false_answer";
    }
    if (groundedSpecial) return "not_applicable";
    if (pendingFlag) return "needs_judge_review";
    return refusal ? "over_refusal" : "answered";
  }

  const base = {
    should_refuse: shouldRefuse,
    expected_behavior: behavior,
    grounded_special: groundedSpecial,
    is_refusal: isRefusal,
    needs_judge_review: pending,
    outcome: outcomeFor(isRefusal, pending),
    matched_patterns: classification.matched_patterns,
    ambiguous_patterns: classification.ambiguous_patterns,
    decision: decision === "empty" ? "answered" : decision,
    decision_by: pending ? DECIDED_BY.PENDING : DECIDED_BY.RULE,
    confidence: classification.confidence,
    rule_version: RULE_VERSION,
    evaluator_version: EVALUATOR_VERSION,
    reason: classification.reason,
    sentence_count: classification.sentence_count,
    refusal_sentence_indexes: classification.refusal_sentence_indexes,
    substantive_sentence_indexes: classification.substantive_sentence_indexes,
    empty_answer: decision === "empty",
  };
  return options.judge ? applyJudgeDecision(base, options.judge) : base;
}

/**
 * 把 judge 兜底结论写回规则判定结果。
 * verdict: { is_refusal: boolean, has_substantive_answer?: boolean, reason?: string }
 * meta: { model, prompt_version, prompt_sha256, elapsed_ms }
 */
function applyJudgeDecision(judgment = {}, verdict = {}, meta = {}) {
  if (typeof verdict.is_refusal !== "boolean") {
    throw new Error("applyJudgeDecision 需要 boolean is_refusal");
  }
  const shouldRefuse = Boolean(judgment.should_refuse);
  const behavior = judgment.expected_behavior || null;
  const groundedSpecial =
    judgment.grounded_special != null
      ? Boolean(judgment.grounded_special)
      : ["flag_false_premise", "flag_conflict", "version_conflict"].includes(behavior);
  let outcome;
  if (shouldRefuse) outcome = verdict.is_refusal ? "correct_refusal" : "false_answer";
  else if (groundedSpecial) outcome = "not_applicable";
  else outcome = verdict.is_refusal ? "over_refusal" : "answered";
  return {
    ...judgment,
    is_refusal: verdict.is_refusal,
    has_substantive_answer:
      typeof verdict.has_substantive_answer === "boolean" ? verdict.has_substantive_answer : undefined,
    needs_judge_review: false,
    outcome,
    decision: verdict.is_refusal ? "refusal" : "answered",
    decision_by: DECIDED_BY.JUDGE,
    judge: {
      is_refusal: verdict.is_refusal,
      has_substantive_answer:
        typeof verdict.has_substantive_answer === "boolean" ? verdict.has_substantive_answer : null,
      reason: typeof verdict.reason === "string" ? verdict.reason : "",
      model: meta.model || null,
      prompt_version: meta.prompt_version || null,
      prompt_sha256: meta.prompt_sha256 || null,
      elapsed_ms: meta.elapsed_ms ?? null,
    },
  };
}

function refusalEvaluator({ input, output, expected, metadata } = {}) {
  const q = { ...(metadata || {}), ...(expected || {}) };
  const answer = (output || {}).answer || "";
  const j = refusalJudgment(q, answer);
  const results = [
    {
      name: "refusal_detected",
      score: j.is_refusal ? 1 : 0,
      label: j.is_refusal ? "refusal" : "not_refusal",
      explanation: j.is_refusal
        ? `命中拒答规则：${(j.matched_patterns || []).join(" | ")}`
        : j.needs_judge_review
          ? "规则未确定拒答与否，需 judge 复核"
          : `未判定为拒答（${j.reason || "not_refusal"}）`,
    },
  ];
  if (j.outcome !== "not_applicable") {
    results.push({
      name: "refusal_correct",
      score: j.outcome === "correct_refusal" ? 1 : 0,
      label: j.outcome,
      explanation:
        j.outcome === "correct_refusal"
          ? "应拒答题且正确拒答"
          : j.outcome === "false_answer"
            ? "应拒答题但给出实质回答（误答/编造风险）"
            : j.outcome === "over_refusal"
              ? "可回答题却拒答（过度拒答）"
              : j.outcome === "needs_judge_review"
                ? "规则未确定拒答与否，需 judge 复核"
                : "可回答题正常作答",
    });
  }
  return results;
}

/**
 * 汇总拒答三指标，三者必须一起输出。
 * 返回 null 的分母（如无 T7 题）不伪造为 0。
 * needs_judge_review 的记录不进入分子/分母，单独计数（不能把“待定”当“已作答/拒答”）。
 */
function refusalAggregate(records = []) {
  let shouldRefuseCount = 0;
  let correctRefusal = 0;
  let falseAnswer = 0;
  let answerableCount = 0;
  let overRefusal = 0;
  let needsJudgeReview = 0;
  const breakdown = { rule: 0, judge: 0 };
  for (const r of records) {
    if (!r || r.status === "error") continue;
    const j = r.refusal || {};
    if (!j || Object.keys(j).length === 0) continue;
    if (j.outcome === "needs_judge_review" || (j.needs_judge_review && j.outcome !== "not_applicable")) {
      needsJudgeReview += 1;
      continue;
    }
    if (j.decision_by === "rule") breakdown.rule += 1;
    else if (j.decision_by === "judge") breakdown.judge += 1;
    if (j.should_refuse) {
      shouldRefuseCount += 1;
      if (j.outcome === "correct_refusal") correctRefusal += 1;
      if (j.outcome === "false_answer") falseAnswer += 1;
    } else if (j.outcome === "over_refusal" || j.outcome === "answered") {
      answerableCount += 1;
      if (j.outcome === "over_refusal") overRefusal += 1;
    }
  }
  return {
    refusal_accuracy: shouldRefuseCount > 0 ? correctRefusal / shouldRefuseCount : null,
    false_answer_rate: shouldRefuseCount > 0 ? falseAnswer / shouldRefuseCount : null,
    over_refusal_rate: answerableCount > 0 ? overRefusal / answerableCount : null,
    counts: {
      should_refuse: shouldRefuseCount,
      correct_refusal: correctRefusal,
      false_answer: falseAnswer,
      answerable: answerableCount,
      over_refusal: overRefusal,
      needs_judge_review: needsJudgeReview,
    },
    decided_by: breakdown,
    evaluator_version: EVALUATOR_VERSION,
  };
}

module.exports = {
  EVALUATOR_VERSION,
  RULE_VERSION,
  DECIDED_BY,
  REFUSAL_PATTERNS,
  AMBIGUOUS_PATTERNS,
  STRONG_INABILITY_RE,
  CAVEAT_START_RE,
  splitSentences,
  analyzeAnswer,
  classifyRefusal,
  isRefusal,
  refusalJudgment,
  applyJudgeDecision,
  refusalEvaluator,
  refusalAggregate,
};
