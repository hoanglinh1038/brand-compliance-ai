import "server-only";
import { extractText, getDocumentProxy } from "unpdf";

/** Cap on stored text; guidelines are usually under 200k characters. */
const MAX_CHARS = 500_000;

/**
 * Extracts the text of each PDF page (task 5.2).
 * Each page is marked "=== Page N ===" so check 02 can cite page numbers and verifyQuote (7.7) can match quotes.
 * A scanned, image-only PDF yields no text: returns `empty: true` so the UI can warn.
 */
export async function extractPdfText(bytes: Uint8Array): Promise<{ text: string; pages: number; empty: boolean }> {
  // pdf.js may take ownership of the buffer, so pass a copy.
  const pdf = await getDocumentProxy(bytes.slice());
  const { totalPages, text } = await extractText(pdf, { mergePages: false });

  const parts = text.map((t, i) => `=== Page ${i + 1} ===\n${t.replace(/[ \t]+/g, " ").trim()}`);
  const joined = parts.join("\n\n").slice(0, MAX_CHARS);
  const empty = text.every((t) => t.trim().length === 0);
  return { text: joined, pages: totalPages, empty };
}
