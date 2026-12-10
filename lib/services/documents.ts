import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth/permissions";
import { HttpError } from "@/lib/api/errors";
import { readUpload, safeFileName } from "@/lib/files";
import { extractPdfText } from "@/lib/pdf";

const GUIDELINE_BUCKET = "guidelines";
export const DOCUMENT_KINDS = ["brand_guideline", "regulation", "other"] as const;
const Kind = z.enum(DOCUMENT_KINDS, { message: "Choose a document type" });

export type CampaignDocument = {
  id: string;
  kind: (typeof DOCUMENT_KINDS)[number];
  file_name: string;
  sha256: string;
  chars: number;
  created_at: string;
};

export async function listDocuments(campaignId: string): Promise<CampaignDocument[]> {
  await requireRole(campaignId);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("campaign_documents")
    .select("id, kind, file_name, sha256, extracted_text, created_at")
    .eq("campaign_id", campaignId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((d) => ({
    id: d.id,
    kind: d.kind,
    file_name: d.file_name,
    sha256: d.sha256,
    chars: (d.extracted_text as string | null)?.length ?? 0,
    created_at: d.created_at,
  }));
}

/**
 * The admin attaches a guideline PDF to the campaign (5.2):
 * check role → check file → extract text → store in a private bucket → record via RPC (which writes the audit log).
 * If the database step fails, the stored file is removed so nothing is orphaned.
 */
export async function addGuideline(campaignId: string, form: FormData) {
  await requireRole(campaignId, ["admin"]);
  const kind = Kind.parse(form.get("kind") ?? "brand_guideline");
  const file = await readUpload(form.get("file"), ["application/pdf"]);

  let extracted: Awaited<ReturnType<typeof extractPdfText>>;
  try {
    extracted = await extractPdfText(file.bytes);
  } catch {
    throw new HttpError(400, "Could not read the PDF (it may be damaged or password-protected).");
  }
  if (extracted.empty) {
    throw new HttpError(400, "The PDF has no text layer (it may be a scan). Upload a PDF with selectable text.");
  }

  const path = `${campaignId}/${randomUUID()}-${safeFileName(file.name)}`;
  const admin = createAdminClient();
  const { error: upErr } = await admin.storage
    .from(GUIDELINE_BUCKET)
    .upload(path, file.bytes, { contentType: file.mime, upsert: false });
  if (upErr) throw upErr;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("add_campaign_document", {
    p_campaign: campaignId,
    p_kind: kind,
    p_file_path: path,
    p_file_name: file.name,
    p_sha256: file.sha256,
    p_extracted_text: extracted.text,
    p_page_count: extracted.pages,
  });
  if (error) {
    await admin.storage.from(GUIDELINE_BUCKET).remove([path]);
    throw error;
  }
  return { id: (data as { id: string }).id, pages: extracted.pages, chars: extracted.text.length };
}
