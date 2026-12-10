/** Trích text PDF trong script Node (không dùng lib/pdf.ts vì file đó chỉ chạy được trong Next.js server). */
import { extractText, getDocumentProxy } from "unpdf";

export async function extractPdfTextNode(buf: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: false });
  return text.map((t, i) => `=== Page ${i + 1} ===\n${t.replace(/[ \t]+/g, " ").trim()}`).join("\n\n");
}
