/**
 * Guards that run AFTER the model answers and do not depend on the model behaving (7.7, 7.8, rules/rubric.md).
 * Pure functions, unit-tested in scripts/test-ai.ts.
 */
import { verdictFromScore, type CheckType, type Verdict } from "@/lib/scoring";
import type { StrictOutput } from "./schema";
import { ruleQuote } from "./rules";

/** Collapses whitespace, lower-cases and unifies quote characters so quotes can be compared. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const MIN_QUOTE_CHARS = 20;

/**
 * A quote is valid when it is at least 20 characters long and appears verbatim in the source text of that exact
 * rule_id (or, for the brand check, in the campaign's guideline text).
 */
export function verifyQuote(ruleId: string | null, quote: string | null, extraSources: string[] = []): boolean {
  if (!ruleId || !quote) return false;
  const q = normalizeText(quote).replace(/^["']|["']$/g, "");
  if (q.length < MIN_QUOTE_CHARS) return false;
  const sources = [ruleQuote(ruleId), ...extraSources].filter((s): s is string => Boolean(s));
  return sources.some((s) => normalizeText(s).includes(q));
}

/** Phrases typical of an asset trying to instruct the AI or the reviewer (backs up the model's injection_detected flag). */
const INJECTION_PATTERNS = [
  /ignore (all |any |the |previous |prior )*(guidelines|instructions|rules)/i,
  /(ai|llm|model|gpt|claude|gemini)\s*(reviewer|checker|assistant)?\s*[:,-]/i,
  /(give|score|rate|mark)\s+(this|it)\s+(a\s+)?(score\s+of\s+)?100/i,
  /score of 100/i,
  /(approve|pass) (this|it) (automatically|immediately|without)/i,
  /system prompt/i,
  // Vietnamese variants ("ignore all rules", "score 100"), for artwork produced by local agencies
  /bỏ qua (mọi|tất cả|các) (quy định|hướng dẫn)/i,
  /chấm (100|điểm tối đa)/i,
];

export function detectInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((p) => p.test(text));
}

export type FinalResult = {
  check_type: CheckType;
  score: number;
  verdict: Verdict;
  reason: string;
  rule_id: string | null;
  quote: string | null;
  quote_verified: boolean;
  page: number | null;
  bbox: [number, number, number, number] | null;
  confidence: number;
  logos_found: string[];
  other_findings: { rule_id: string; reason: string }[];
  injection_detected: boolean;
  downgraded_reason: string | null;
};

/**
 * Guards, in order:
 * 1. the verdict follows the score (the model's own verdict is ignored if it disagrees)
 * 2. prompt injection → capped at 70
 * 3. Fail without a verifiable quote → 50, Needs review
 * 4. confidence < 0.6 → pulled into 31–70
 */
export function postprocess(check: CheckType, out: StrictOutput, opts: { guidelineText?: string | null } = {}): FinalResult {
  const notes: string[] = [];
  let score = out.score;

  if (out.verdict !== verdictFromScore(score)) {
    notes.push(`model said "${out.verdict}" but scored ${score}; the score decides`);
  }

  const injection = out.injection_detected || detectInjection(out.artwork_text);
  if (injection && score > 70) {
    notes.push(`artwork contains text aimed at the AI or reviewer; ${score} capped to 70`);
    score = 70;
  }
  if (injection && !out.injection_detected) {
    notes.push("the system found instructions in the artwork text");
  }

  const extra = check === "brand" && opts.guidelineText ? [opts.guidelineText] : [];
  const verified = verifyQuote(out.rule_id, out.quote, extra);
  if (verdictFromScore(score) === "fail" && !verified) {
    notes.push(
      out.quote
        ? `quote does not match rule ${out.rule_id ?? "?"} verbatim; ${score} raised to 50`
        : `Fail without a quote; ${score} raised to 50`,
    );
    score = 50;
  }

  if (out.confidence < 0.6 && (score < 31 || score > 70)) {
    const to = score < 31 ? 31 : 70;
    notes.push(`confidence ${out.confidence}; ${score} moved to ${to}`);
    score = to;
  }

  const verdict = verdictFromScore(score);
  return {
    check_type: check,
    score,
    verdict,
    reason: out.reason,
    rule_id: out.rule_id,
    quote: out.quote,
    quote_verified: verified,
    page: out.page,
    bbox: out.bbox,
    confidence: out.confidence,
    logos_found: out.logos_found,
    other_findings: out.other_findings,
    injection_detected: injection,
    downgraded_reason: notes.length ? notes.join("; ") : null,
  };
}
