import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { campaignOfVersion, requireApiUser, requireRole } from "@/lib/auth/permissions";
import { HttpError } from "@/lib/api/errors";
import { signedFileUrl } from "@/lib/services/assets";

// ───────────────────────── 9.2 Release and lock ─────────────────────────

const ReleaseInput = z.object({ note: z.string().trim().max(2000).optional() });

export async function releaseVersion(versionId: string, raw: unknown) {
  const campaignId = await campaignOfVersion(versionId);
  await requireRole(campaignId, ["admin"]);
  const input = ReleaseInput.parse(raw ?? {});
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("release_version", { p_version: versionId, p_note: input.note || null });
  if (error) throw error; // 22023 → 409 if not approved; 42501 if already locked
  return data as { id: string; file_sha256: string; released_at: string };
}

// ───────────────────────── 9.1 Release queue ─────────────────────────

export type ReleaseQueueItem = {
  version_id: string;
  version_no: number;
  asset_name: string;
  campaign: { id: string; code: string; name: string; deadline: string | null };
  approved_by: string;
  approved_at: string;
};

export async function listReleaseQueue(): Promise<ReleaseQueueItem[]> {
  const user = await requireApiUser();
  const supabase = await createClient();
  const { data: mem, error: mErr } = await supabase
    .from("campaign_members")
    .select("campaign_id")
    .eq("user_id", user.id)
    .eq("role", "admin");
  if (mErr) throw mErr;
  const ids = (mem ?? []).map((m) => m.campaign_id as string);
  if (ids.length === 0) return [];

  const { data, error } = await supabase
    .from("asset_versions")
    .select(
      `id, version_no, asset:assets ( name ), campaign:campaigns ( id, code, name, deadline ),
       review_decisions ( action, created_at, reviewer:users ( email ) )`,
    )
    .eq("status", "approved")
    .in("campaign_id", ids);
  if (error) throw error;

  return (data ?? [])
    .map((v) => {
      const approve = ((v.review_decisions ?? []) as unknown as { action: string; created_at: string; reviewer: { email: string } | null }[])
        .filter((d) => d.action === "approve")
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      return {
        version_id: v.id,
        version_no: v.version_no,
        asset_name: (v.asset as unknown as { name: string }).name,
        campaign: v.campaign as unknown as ReleaseQueueItem["campaign"],
        approved_by: approve?.reviewer?.email ?? "?",
        approved_at: approve?.created_at ?? "",
      };
    })
    .sort((a, b) => (a.campaign.deadline ?? "9999").localeCompare(b.campaign.deadline ?? "9999"));
}

// ───────────────────────── 9.3 Print file download ─────────────────────────

/** Released versions only; the file name carries the campaign code and version number so the vendor cannot mix them up. */
export async function printFileUrl(versionId: string) {
  const campaignId = await campaignOfVersion(versionId);
  await requireRole(campaignId);
  const supabase = await createClient();
  const { data: v, error } = await supabase
    .from("asset_versions")
    .select("status, version_no, file_name, asset:assets ( name ), campaign:campaigns ( code )")
    .eq("id", versionId)
    .single();
  if (error) throw error;
  if (v.status !== "released") throw new HttpError(409, "Only a released version has a print file.");

  const ext = (v.file_name as string).split(".").pop()?.toLowerCase() ?? "bin";
  const assetSlug = (v.asset as unknown as { name: string }).name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d") // Vietnamese "đ" has no NFKD decomposition
    .replace(/[^\w]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  const code = (v.campaign as unknown as { code: string }).code;
  const fileName = `${code}_${assetSlug}_v${v.version_no}.${ext}`;
  return { ...(await signedFileUrl(versionId, { download: fileName })), file_name: fileName };
}
