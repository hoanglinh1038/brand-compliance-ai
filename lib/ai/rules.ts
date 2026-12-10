/**
 * Đọc bộ quy tắc ở thư mục rules/ (giai đoạn 1). Dùng được ở worker (Node thuần) và test.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CheckType } from "@/lib/scoring";

export type Rule = {
  id: string;
  title: string;
  quote: string;
  section?: string;
  page?: number;
  source?: string;
  applies_to?: string;
  violation_signals?: string[];
  default_severity?: string;
};

const RULES_DIR = join(process.cwd(), "rules");
const cache = new Map<string, unknown>();

function readJson<T>(file: string): T {
  if (!cache.has(file)) cache.set(file, JSON.parse(readFileSync(join(RULES_DIR, file), "utf8")));
  return cache.get(file) as T;
}

export function masRules(): Rule[] {
  return readJson<{ rules: Rule[] }>("mas_rules.json").rules;
}

export function brandRules(): Rule[] {
  return readJson<{ rules: Rule[] }>("brand_rules.json").rules;
}

export type LogoRules = {
  allowed_logos: { id: string; name: string }[];
  partner_logo_rule: { quote: string; page: number };
  foreign_logo_categories: { id: string; name: string; examples: string[]; note?: string; default_severity: string }[];
};

export function logoRules(): LogoRules {
  return readJson<LogoRules>("logo_rules.json");
}

/** Toàn bộ file JSON quy tắc của một check, để đưa vào prompt. */
export function rulesJsonFor(check: CheckType): string {
  const file = check === "mas" ? "mas_rules.json" : check === "brand" ? "brand_rules.json" : "logo_rules.json";
  return readFileSync(join(RULES_DIR, file), "utf8");
}

/** Phần rubric tiếng Anh giữa hai mốc PROMPT START/END trong rules/rubric.md. */
export function rubricPrompt(): string {
  const md = readFileSync(join(RULES_DIR, "rubric.md"), "utf8");
  const m = md.match(/<!-- PROMPT START -->([\s\S]*?)<!-- PROMPT END -->/);
  if (!m) throw new Error("rules/rubric.md thiếu mốc PROMPT START/END");
  return m[1].trim();
}

/** Câu gốc dùng để xác minh trích dẫn, theo mã quy tắc. LG-* dùng câu về logo đối tác. */
export function ruleQuote(ruleId: string): string | null {
  const all = [...masRules(), ...brandRules()];
  const r = all.find((x) => x.id === ruleId);
  if (r) return r.quote;
  if (/^LG-0[1-5]$/.test(ruleId)) return logoRules().partner_logo_rule.quote;
  return null;
}
