import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { campaignOfVersion, requireApiUser, requireRole } from "@/lib/auth/permissions";
import { aggregate, type Verdict } from "@/lib/scoring";

// ───────────────────────── 8.3 Checker actions ─────────────────────────

export const ReviewInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), comment: z.string().trim().max(2000).optional() }),
  z.object({ action: z.literal("reject"), comment: z.string().trim().min(1, "A rejection needs a comment for the maker").max(2000) }),
  z.object({
    action: z.literal("override"),
    check_result_id: z.string().uuid(),
    override_verdict: z.enum(["pass", "needs_review", "fail"]),
    override_score: z.coerce.number().int().min(0).max(100).optional(),
    comment: z.string().trim().min(1, "An override needs a reason").max(2000),
  }),
]);

/**
 * Three guards: requireRole (API) → the submit_review RPC checks the role → the guard_review trigger blocks
 * self-review and versions not in in_review. An override only adds a record; the AI score is never changed.
 */
export async function submitReview(versionId: string, raw: unknown) {
  const campaignId = await campaignOfVersion(versionId);
  await requireRole(campaignId, ["checker"]);
  const input = ReviewInput.parse(raw);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_review", {
    p_version: versionId,
    p_action: input.action,
    p_comment: input.comment || null,
    p_check_result: input.action === "override" ? input.check_result_id : null,
    p_override_verdict: input.action === "override" ? input.override_verdict : null,
    p_override_score: input.action === "override" ? (input.override_score ?? null) : null,
  });
  if (error) throw error; // 42501 → 403 (wrong role / self-review), 22023 → 409 (not in in_review)

  const { data: v } = await supabase.from("asset_versions").select("status").eq("id", versionId).single();
  return { decision_id: (data as { id: string }).id, version_status: v?.status as string };
}

// ───────────────────────── 8.1 Review queue ─────────────────────────

export type QueueItem = {
  version_id: string;
  version_no: number;
  asset_name: string;
  campaign: { id: string; code: string; name: string; deadline: string | null };
  uploaded_by: string;
  created_at: string;
  ai_overall: Verdict | null;
  has_needs_review: boolean;
};

/**
 * Versions in review in campaigns where the user is a checker, excluding their own uploads.
 * Nearest deadline first; within a deadline, versions with a "Needs review" check come first.
 */
export async function listReviewQueue(): Promise<QueueItem[]> {
  const user = await requireApiUser();
  const supabase = await createClient();

  const { data: mem, error: mErr } = await supabase
    .from("campaign_members")
    .select("campaign_id")
    .eq("user_id", user.id)
    .eq("role", "checker");
  if (mErr) throw mErr;
  const campaignIds = (mem ?? []).map((m) => m.campaign_id as string);
  if (campaignIds.length === 0) return [];

  const { data, error } = await supabase
    .from("asset_versions")
    .select(
      `id, version_no, created_at, uploaded_by,
       uploader:users!asset_versions_uploaded_by_fkey ( email ),
       asset:assets ( name ),
       campaign:campaigns ( id, code, name, deadline ),
       check_results ( verdict, job_id, created_at )`,
    )
    .eq("status", "in_review")
    .in("campaign_id", campaignIds)
    .neq("uploaded_by", user.id);
  if (error) throw error;

  const items = (data ?? []).map((v) => {
    const results = (v.check_results ?? []) as { verdict: Verdict; job_id: string; created_at: string }[];
    const lastJob = [...results].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.job_id;
    const latest = results.filter((r) => r.job_id === lastJob).map((r) => r.verdict);
    return {
      version_id: v.id,
      version_no: v.version_no,
      asset_name: (v.asset as unknown as { name: string }).name,
      campaign: v.campaign as unknown as QueueItem["campaign"],
      uploaded_by: (v.uploader as unknown as { email: string }).email,
      created_at: v.created_at,
      ai_overall: aggregate(latest),
      has_needs_review: latest.includes("needs_review"),
    };
  });

  return items.sort((a, b) => {
    const da = a.campaign.deadline ?? "9999-12-31";
    const db = b.campaign.deadline ?? "9999-12-31";
    if (da !== db) return da.localeCompare(db);
    if (a.has_needs_review !== b.has_needs_review) return a.has_needs_review ? -1 : 1;
    return a.created_at.localeCompare(b.created_at);
  });
}

// ───────────────────────── 8.6 Override rate ─────────────────────────

/** Share of reviewed checks that a checker overrode, per check type. */
export async function overrideRates(campaignId: string) {
  await requireRole(campaignId);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("check_results")
    .select("id, check_type, version:asset_versions!inner ( campaign_id, status ), review_decisions ( action )")
    .eq("version.campaign_id", campaignId);
  if (error) throw error;

  const stats: Record<string, { reviewed: number; overridden: number }> = {
    logo: { reviewed: 0, overridden: 0 },
    brand: { reviewed: 0, overridden: 0 },
    mas: { reviewed: 0, overridden: 0 },
  };
  for (const r of data ?? []) {
    const status = (r.version as unknown as { status: string }).status;
    if (!["approved", "rejected", "released"].includes(status)) continue;
    const s = stats[r.check_type as string];
    s.reviewed++;
    if (((r.review_decisions ?? []) as { action: string }[]).some((d) => d.action === "override")) s.overridden++;
  }
  return stats;
}
