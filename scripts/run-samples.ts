/**
 * Chạy bộ asset mẫu qua AI và so với kết quả mong đợi (công việc 7.10, kịch bản #21).
 * Ghi kết quả vào sample-assets/results-<model>-<prompt_version>.csv để dán vào cột "Đề xuất tổng của AI" ở tab Asset mẫu.
 *
 * Chạy:  npm run eval:samples                 (dùng AI_PROVIDER, AI_MODEL trong .env.local)
 *        npm run eval:samples -- A04 A08      (chỉ chạy vài asset)
 * Mỗi asset gọi model 3 lần (3 check): với Claude là có tốn tiền thật.
 */
import { config } from "dotenv";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scoreArtwork } from "@/lib/ai/scorer";
import { getProvider, type ArtworkFile } from "@/lib/ai/provider";
import { PROMPT_VERSION } from "@/lib/ai/prompts";
import { extractPdfTextNode } from "./pdf-node";

config({ path: ".env.local" });

const DIR = join(process.cwd(), "sample-assets");

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const csvCell = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;

const expected = parseCsv(readFileSync(join(DIR, "expected-verdicts.csv"), "utf8"));
const only = process.argv.slice(2).map((s) => s.toUpperCase());
const provider = getProvider();

// Text guideline cho check 02: lấy từ PDF guideline nếu có ở sample-assets/guideline.pdf
let guidelineText: string | null = null;
try {
  guidelineText = await extractPdfTextNode(readFileSync(join(DIR, "guideline.pdf")));
  console.log(`Đã nạp guideline.pdf (${guidelineText.length} ký tự)`);
} catch {
  console.log("Không có sample-assets/guideline.pdf: check 02 chỉ dùng rules/brand_rules.json");
}

console.log(`Provider: ${provider.name}, model: ${process.env.AI_MODEL || "(mặc định)"}, prompt: ${PROMPT_VERSION}\n`);
const out: string[] = [
  ["code", "expected_overall", "ai_overall", "match", "logo", "brand", "mas", "rule_ids", "pages", "downgrades", "model", "prompt_version", "seconds"].join(","),
];
let match = 0;
let total = 0;

for (const e of expected) {
  if (only.length && !only.includes(e.code.toUpperCase())) continue;
  const file = e.file;
  const mime = file.endsWith(".pdf") ? "application/pdf" : "image/png";
  const art: ArtworkFile = { bytes: new Uint8Array(readFileSync(join(DIR, file))), mime, name: file };
  const t0 = Date.now();
  try {
    const { results, overall } = await scoreArtwork(art, { allowedLogos: [], guidelineText }, undefined, provider);
    const byCheck = Object.fromEntries(results.map((r) => [r.check_type, r]));
    const ok = overall === e.overall;
    total++;
    if (ok) match++;
    console.log(
      `${ok ? "✔" : "✖"} ${e.code.padEnd(7)} mong đợi ${e.overall.padEnd(12)} AI ${String(overall).padEnd(12)} ` +
        results.map((r) => `${r.check_type}=${r.score}${r.rule_id ? `(${r.rule_id})` : ""}`).join(" "),
    );
    out.push(
      [
        e.code,
        e.overall,
        overall,
        ok ? "yes" : "no",
        `${byCheck.logo.verdict} ${byCheck.logo.score}`,
        `${byCheck.brand.verdict} ${byCheck.brand.score}`,
        `${byCheck.mas.verdict} ${byCheck.mas.score}`,
        results.map((r) => r.rule_id).filter(Boolean).join("; "),
        results.map((r) => r.page).filter(Boolean).join("; "),
        results.map((r) => r.downgraded_reason).filter(Boolean).join(" | "),
        results[0]?.model_version,
        PROMPT_VERSION,
        ((Date.now() - t0) / 1000).toFixed(1),
      ]
        .map(csvCell)
        .join(","),
    );
  } catch (err) {
    total++;
    console.log(`✖ ${e.code}: lỗi ${(err as Error).message}`);
    out.push([e.code, e.overall, "error", "no", "", "", "", "", "", (err as Error).message, "", PROMPT_VERSION, ""].map(csvCell).join(","));
  }
}

const model = (process.env.AI_PROVIDER === "mock" ? "mock" : process.env.AI_MODEL || "claude-opus-5-5").replace(/[^\w.-]/g, "_");
const outFile = join(DIR, `results-${model}-${PROMPT_VERSION}.csv`);
writeFileSync(outFile, "﻿" + out.join("\n") + "\n");
console.log(`\nKhớp ${match}/${total}. Mục tiêu: ít nhất 8/9. Kết quả: ${outFile}`);
process.exit(total > 0 && match / total >= 8 / 9 ? 0 : 1);
