import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { campaignOfVersion, requireRole, type AppRole } from "@/lib/auth/permissions";
import { HttpError } from "@/lib/api/errors";
import { checkBytes, MAX_FILE_BYTES, readUpload, safeFileName, type AllowedMime, type CheckedFile } from "@/lib/files";
import { aggregate, type CheckType, type Verdict } from "@/lib/scoring";
import { scheduleScoring } from "@/lib/jobs/kick";

export const ASSET_BUCKET = "assets";
const SIGNED_URL_TTL = 600; // 10 minutes (task 6.3)

const AssetName = z.string().trim().min(1, "Enter an asset name").max(200);

export type VersionStatus = "draft" | "scoring" | "scoring_failed" | "in_review" | "approved" | "rejected" | "released";

// ───────────────────────── 6.1 Upload ─────────────────────────

const ASSET_TYPES: AllowedMime[] = ["image/png", "image/jpeg", "application/pdf"];

/**
 * Puts the file at its final storage path, then calls the create_version RPC. If the RPC fails, the stored file
 * is removed. `incomingPath`: the browser already uploaded the bytes there (direct upload), so they are moved, not re-sent.
 */
async function storeAndCreateVersion(campaignId: string, assetId: string, file: CheckedFile, incomingPath?: string) {
  const path = `${campaignId}/${assetId}/${randomUUID()}-${safeFileName(file.name)}`;

  const admin = createAdminClient();
  const { error: upErr } = incomingPath
    ? await admin.storage.from(ASSET_BUCKET).move(incomingPath, path)
    : await admin.storage.from(ASSET_BUCKET).upload(path, file.bytes, { contentType: file.mime, upsert: false });
  if (upErr) throw upErr;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_version", {
    p_asset: assetId,
    p_file_path: path,
    p_file_name: file.name,
    p_mime: file.mime,
    p_size: file.size,
    p_sha256: file.sha256,
  });
  if (error) {
    await admin.storage.from(ASSET_BUCKET).remove([path]);
    throw error;
  }
  // Return now; scoring runs after the response (7.1) and never blocks the upload.
  scheduleScoring();
  return data as { id: string; version_no: number; status: VersionStatus };
}

/** Creates the asset row, then version 1; an asset is never left without a version. */
async function newAssetWithVersion(campaignId: string, userId: string, rawName: unknown, file: CheckedFile, incomingPath?: string) {
  const name = AssetName.parse(rawName);
  const supabase = await createClient();
  const { data: asset, error } = await supabase
    .from("assets")
    .insert({ campaign_id: campaignId, name, created_by: userId })
    .select("id")
    .single();
  if (error) throw error;

  try {
    const v = await storeAndCreateVersion(campaignId, asset.id, file, incomingPath);
    return { asset_id: asset.id as string, version: v };
  } catch (e) {
    await createAdminClient().from("assets").delete().eq("id", asset.id);
    throw e;
  }
}

/** The maker creates a new asset with version 1 (file sent through the server: API and small files). */
export async function createAssetWithFile(campaignId: string, form: FormData) {
  const { user } = await requireRole(campaignId, ["maker"]);
  AssetName.parse(form.get("name"));
  const file = await readUpload(form.get("file"), ASSET_TYPES);
  return newAssetWithVersion(campaignId, user.id, form.get("name"), file);
}

/** The maker uploads version n+1 of an existing asset (e.g. after a rejection). Earlier versions are never overwritten. */
export async function addVersion(assetId: string, form: FormData) {
  const campaignId = await campaignOfAsset(assetId);
  await requireRole(campaignId, ["maker"]);
  const file = await readUpload(form.get("file"), ASSET_TYPES);
  return storeAndCreateVersion(campaignId, assetId, file);
}

// ── Direct upload: the browser sends the bytes straight to storage, so large files never pass through
// the web server (Vercel caps request bodies at about 4.5 MB). The server still checks everything afterwards.

const UploadTarget = z.object({ campaignId: z.string().uuid().optional(), assetId: z.string().uuid().optional() });

async function campaignOfTarget(raw: unknown) {
  const t = UploadTarget.parse(raw);
  if (t.assetId) return { campaignId: await campaignOfAsset(t.assetId), assetId: t.assetId };
  if (t.campaignId) return { campaignId: t.campaignId, assetId: undefined };
  throw new HttpError(400, "Missing campaign or asset.");
}

/** Step 1: a maker of the campaign gets a one-time signed URL to upload one file into a holding folder. */
export async function prepareDirectUpload(target: unknown, fileName: unknown, size: unknown) {
  const { campaignId } = await campaignOfTarget(target);
  await requireRole(campaignId, ["maker"]);
  const bytes = z.number().int().parse(size);
  if (bytes <= 0) throw new HttpError(400, "Choose a file first.");
  if (bytes > MAX_FILE_BYTES) throw new HttpError(413, "The file is larger than 20 MB.");

  const path = `${campaignId}/incoming/${randomUUID()}-${safeFileName(z.string().max(300).parse(fileName))}`;
  const { data, error } = await createAdminClient().storage.from(ASSET_BUCKET).createSignedUploadUrl(path);
  if (error) throw error;
  return { path: data.path, token: data.token };
}

/** Step 2: read the uploaded bytes back, check size, real type and sha256, then create the asset/version as usual. */
export async function finishDirectUpload(target: unknown, input: { path: unknown; fileName: unknown; name?: unknown }) {
  const { campaignId, assetId } = await campaignOfTarget(target);
  const { user } = await requireRole(campaignId, ["maker"]);
  const path = z.string().parse(input.path);
  if (!path.startsWith(`${campaignId}/incoming/`) || path.includes("..")) throw new HttpError(400, "Invalid upload.");

  const admin = createAdminClient();
  const { data: blob, error } = await admin.storage.from(ASSET_BUCKET).download(path);
  if (error || !blob) throw new HttpError(400, "The uploaded file was not found. Please upload it again.");

  let file: CheckedFile;
  try {
    file = checkBytes(new Uint8Array(await blob.arrayBuffer()), z.string().max(300).parse(input.fileName), ASSET_TYPES);
  } catch (e) {
    await admin.storage.from(ASSET_BUCKET).remove([path]);
    throw e;
  }

  try {
    return assetId
      ? { asset_id: assetId, version: await storeAndCreateVersion(campaignId, assetId, file, path) }
      : await newAssetWithVersion(campaignId, user.id, input.name, file, path);
  } catch (e) {
    await admin.storage.from(ASSET_BUCKET).remove([path]); // no-op if it was already moved
    throw e;
  }
}

async function campaignOfAsset(assetId: string): Promise<string> {
  z.string().uuid().parse(assetId);
  const supabase = await createClient();
  const { data, error } = await supabase.from("assets").select("campaign_id").eq("id", assetId).maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(403, "forbidden");
  return data.campaign_id as string;
}

// ───────────────────────── Reads ─────────────────────────

export type AssetRow = {
  id: string;
  name: string;
  created_at: string;
  latest: { id: string; version_no: number; status: VersionStatus; created_at: string } | null;
  version_count: number;
};

export async function listAssets(campaignId: string): Promise<AssetRow[]> {
  await requireRole(campaignId);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("assets")
    .select("id, name, created_at, asset_versions ( id, version_no, status, created_at )")
    .eq("campaign_id", campaignId)
    .order("created_at", { ascending: false });
  if (error) throw error;

  return (data ?? []).map((a) => {
    const versions = ((a.asset_versions ?? []) as AssetRow["latest"][]).filter(Boolean) as NonNullable<AssetRow["latest"]>[];
    versions.sort((x, y) => y.version_no - x.version_no);
    return { id: a.id, name: a.name, created_at: a.created_at, latest: versions[0] ?? null, version_count: versions.length };
  });
}

export type VersionSummary = {
  id: string;
  version_no: number;
  status: VersionStatus;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
  uploaded_by: { id: string; email: string };
  reject_comment: string | null;
  overall: Verdict | null;
};

export async function getAsset(assetId: string) {
  const campaignId = await campaignOfAsset(assetId);
  const { user, roles } = await requireRole(campaignId);
  const supabase = await createClient();

  const [{ data: asset, error }, { data: campaign }] = await Promise.all([
    supabase.from("assets").select("id, name, created_at").eq("id", assetId).single(),
    supabase.from("campaigns").select("id, code, name, deadline").eq("id", campaignId).single(),
  ]);
  if (error) throw error;

  const { data: versions, error: vErr } = await supabase
    .from("asset_versions")
    .select(
      `id, version_no, status, file_name, mime_type, size_bytes, sha256, created_at,
       uploader:users!asset_versions_uploaded_by_fkey ( id, email ),
       review_decisions ( action, comment, created_at ),
       check_results ( verdict, job_id, created_at )`,
    )
    .eq("asset_id", assetId)
    .order("version_no", { ascending: false });
  if (vErr) throw vErr;

  const list: VersionSummary[] = (versions ?? []).map((v) => {
    const decisions = (v.review_decisions ?? []) as { action: string; comment: string | null; created_at: string }[];
    const reject = decisions.filter((d) => d.action === "reject").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const results = (v.check_results ?? []) as { verdict: Verdict; job_id: string; created_at: string }[];
    const lastJob = results.sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.job_id;
    return {
      id: v.id,
      version_no: v.version_no,
      status: v.status,
      file_name: v.file_name,
      mime_type: v.mime_type,
      size_bytes: v.size_bytes,
      sha256: v.sha256,
      created_at: v.created_at,
      uploaded_by: v.uploader as unknown as { id: string; email: string },
      reject_comment: reject?.comment ?? null,
      overall: aggregate(results.filter((r) => r.job_id === lastJob).map((r) => r.verdict)),
    };
  });

  return { asset, campaign: campaign!, versions: list, my_roles: roles as AppRole[], user_id: user.id };
}

export type CheckResultView = {
  id: string;
  check_type: CheckType;
  score: number;
  verdict: Verdict;
  reason: string;
  rule_id: string | null;
  quote: string | null;
  quote_verified: boolean;
  page: number | null;
  bbox: [number, number, number, number] | null;
  confidence: number | null;
  logos_found: string[] | null;
  other_findings: { rule_id: string; reason: string }[] | null;
  injection_detected: boolean;
  downgraded_reason: string | null;
  model_version: string;
  prompt_version: string;
  created_at: string;
  override: { verdict: Verdict; score: number | null; comment: string; by: string; at: string } | null;
};

export type DecisionView = {
  id: string;
  action: "approve" | "reject" | "override";
  comment: string | null;
  check_result_id: string | null;
  override_verdict: Verdict | null;
  reviewer: string;
  created_at: string;
};

/** Everything the version/review page needs (6.4, 8.2). */
export async function getVersion(versionId: string) {
  const campaignId = await campaignOfVersion(versionId);
  const { user, roles } = await requireRole(campaignId);
  const supabase = await createClient();

  const { data: v, error } = await supabase
    .from("asset_versions")
    .select(
      `id, asset_id, campaign_id, version_no, status, file_name, mime_type, size_bytes, sha256, created_at, locked_at,
       uploader:users!asset_versions_uploaded_by_fkey ( id, email ),
       asset:assets ( id, name ),
       campaign:campaigns ( id, code, name, deadline )`,
    )
    .eq("id", versionId)
    .single();
  if (error) throw error;

  const [{ data: jobs }, { data: results }, { data: decisions }, { data: release }] = await Promise.all([
    supabase
      .from("scoring_jobs")
      .select("id, status, attempts, max_attempts, progress, last_error, next_run_at, created_at, finished_at")
      .eq("version_id", versionId)
      .order("created_at", { ascending: false }),
    supabase.from("check_results").select("*").eq("version_id", versionId).order("created_at", { ascending: false }),
    supabase
      .from("review_decisions")
      .select("id, action, comment, check_result_id, override_verdict, override_score, created_at, reviewer:users ( email )")
      .eq("version_id", versionId)
      .order("created_at", { ascending: true }),
    supabase.from("releases").select("id, released_at, file_sha256, note, by:users ( email )").eq("version_id", versionId).maybeSingle(),
  ]);

  const decisionViews: DecisionView[] = (decisions ?? []).map((d) => ({
    id: d.id,
    action: d.action,
    comment: d.comment,
    check_result_id: d.check_result_id,
    override_verdict: d.override_verdict,
    reviewer: (d.reviewer as unknown as { email: string } | null)?.email ?? "?",
    created_at: d.created_at,
  }));

  // Only show the results of the latest successful scoring run.
  const latestJobId = (results ?? [])[0]?.job_id as string | undefined;
  const checks: CheckResultView[] = (results ?? [])
    .filter((r) => r.job_id === latestJobId)
    .map((r) => {
      const ov = (decisions ?? []).filter((d) => d.action === "override" && d.check_result_id === r.id).at(-1);
      return {
        ...(r as Omit<CheckResultView, "override">),
        confidence: r.confidence === null ? null : Number(r.confidence),
        override: ov
          ? {
              verdict: ov.override_verdict as Verdict,
              score: ov.override_score,
              comment: ov.comment ?? "",
              by: (ov.reviewer as unknown as { email: string } | null)?.email ?? "?",
              at: ov.created_at,
            }
          : null,
      };
    })
    .sort((a, b) => ["logo", "brand", "mas"].indexOf(a.check_type) - ["logo", "brand", "mas"].indexOf(b.check_type));

  const uploader = v.uploader as unknown as { id: string; email: string };
  return {
    version: {
      id: v.id,
      asset_id: v.asset_id,
      campaign_id: v.campaign_id,
      version_no: v.version_no,
      status: v.status as VersionStatus,
      file_name: v.file_name,
      mime_type: v.mime_type,
      size_bytes: v.size_bytes,
      sha256: v.sha256,
      created_at: v.created_at,
      locked_at: v.locked_at,
    },
    uploader,
    asset: v.asset as unknown as { id: string; name: string },
    campaign: v.campaign as unknown as { id: string; code: string; name: string; deadline: string | null },
    job: (jobs ?? [])[0] ?? null,
    checks,
    ai_overall: aggregate(checks.map((c) => c.verdict)),
    effective_overall: aggregate(checks.map((c) => c.override?.verdict ?? c.verdict)),
    decisions: decisionViews,
    release: release ?? null,
    my_roles: roles as AppRole[],
    is_uploader: uploader.id === user.id,
  };
}

// ───────────────────────── 6.3 Serving files safely ─────────────────────────

/** 10-minute signed URL, issued only after confirming the caller is a campaign member. */
export async function signedFileUrl(versionId: string, opts: { download?: string } = {}) {
  const campaignId = await campaignOfVersion(versionId); // RLS: non-members → 403
  await requireRole(campaignId);
  const supabase = await createClient();
  const { data: v, error } = await supabase.from("asset_versions").select("file_path").eq("id", versionId).single();
  if (error) throw error;

  const { data, error: sErr } = await createAdminClient()
    .storage.from(ASSET_BUCKET)
    .createSignedUrl(v.file_path, SIGNED_URL_TTL, opts.download ? { download: opts.download } : undefined);
  if (sErr) throw sErr;
  return { url: data.signedUrl, expires_in: SIGNED_URL_TTL };
}

// ───────────────────────── 7.2 Rescore ─────────────────────────

export async function requestRescore(versionId: string) {
  const campaignId = await campaignOfVersion(versionId);
  await requireRole(campaignId, ["maker", "admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_rescore", { p_version: versionId });
  if (error) throw error; // 22023 if the version is not in scoring_failed
  scheduleScoring();
}
