/**
 * Score thresholds and the aggregation rule (task 0.2, rules/rubric.md). Pure functions, shared by web, worker and tests.
 */
export type Verdict = "pass" | "needs_review" | "fail";
export type CheckType = "logo" | "brand" | "mas";
export const CHECKS: CheckType[] = ["logo", "brand", "mas"];

export const CHECK_LABEL: Record<CheckType, string> = {
  logo: "Check 01 · Foreign logos",
  brand: "Check 02 · Brand guidelines",
  mas: "Check 03 · MAS advertising rules",
};

export const VERDICT_LABEL: Record<Verdict, string> = {
  pass: "Pass",
  needs_review: "Needs review",
  fail: "Fail",
};

export function verdictFromScore(score: number): Verdict {
  if (score >= 71) return "pass";
  if (score >= 31) return "needs_review";
  return "fail";
}

/** Any Fail → Fail; any Needs review → Needs review; otherwise Pass. The worst check decides. */
export function aggregate(verdicts: Verdict[]): Verdict | null {
  if (verdicts.length === 0) return null;
  if (verdicts.includes("fail")) return "fail";
  if (verdicts.includes("needs_review")) return "needs_review";
  return "pass";
}
