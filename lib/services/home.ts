import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireApiUser } from "@/lib/auth/permissions";
import { listMembers } from "@/lib/services/members";
import type { VersionStatus } from "@/lib/services/assets";

/** Data for the role home pages. Every query runs with the user's own JWT, so RLS still applies. */

type CampaignRef = { id: string; code: string; name: string; deadline: string | null };

async function myCampaignIds(role: "maker" | "admin"): Promise<string[]> {
  const user = await requireApiUser();
  const supabase = await createClient();
  const { data, error } = await supabase.from("campaign_members").select("campaign_id").eq("user_id", user.id).eq("role", role);
  if (error) throw error;
  return (data ?? []).map((m) => m.campaign_id as string);
}

// ───────────────────────── Maker: "My work" ─────────────────────────

export type MyWorkItem = {
  asset_id: string;
  asset_name: string;
  campaign: CampaignRef;
  version_id: string;
  version_no: number;
  status: VersionStatus;
  created_at: string;
  reject_comment: string | null;
};

/** The latest version of every asset the maker created, plus the campaigns they can upload to. */
export async function listMyWork(): Promise<{ campaigns: CampaignRef[]; items: MyWorkItem[] }> {
  const user = await requireApiUser();
  const ids = await myCampaignIds("maker");
  if (ids.length === 0) return { campaigns: [], items: [] };

  const supabase = await createClient();
  const [{ data: campaigns, error: cErr }, { data: assets, error }] = await Promise.all([
    supabase.from("campaigns").select("id, code, name, deadline").in("id", ids).order("deadline", { ascending: true }),
    supabase
      .from("assets")
      .select(
        `id, name, campaign:campaigns ( id, code, name, deadline ),
         asset_versions ( id, version_no, status, created_at, review_decisions ( action, comment, created_at ) )`,
      )
      .in("campaign_id", ids)
      .eq("created_by", user.id),
  ]);
  if (cErr) throw cErr;
  if (error) throw error;

  const items: MyWorkItem[] = [];
  for (const a of assets ?? []) {
    type V = { id: string; version_no: number; status: VersionStatus; created_at: string; review_decisions: { action: string; comment: string | null; created_at: string }[] };
    const latest = [...((a.asset_versions ?? []) as V[])].sort((x, y) => y.version_no - x.version_no)[0];
    if (!latest) continue;
    const reject = latest.review_decisions
      .filter((d) => d.action === "reject")
      .sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
    items.push({
      asset_id: a.id,
      asset_name: a.name,
      campaign: a.campaign as unknown as CampaignRef,
      version_id: latest.id,
      version_no: latest.version_no,
      status: latest.status,
      created_at: latest.created_at,
      reject_comment: reject?.comment ?? null,
    });
  }
  items.sort((x, y) => y.created_at.localeCompare(x.created_at));
  return { campaigns: (campaigns ?? []) as CampaignRef[], items };
}

// ───────────────────────── Admin: "Dashboard" ─────────────────────────

export type CampaignProgress = CampaignRef & { counts: Partial<Record<VersionStatus, number>>; pending_members: number; members: number };

/** Version counts per status and members still to activate, for each campaign the user administers. */
export async function adminOverview(): Promise<CampaignProgress[]> {
  const ids = await myCampaignIds("admin");
  if (ids.length === 0) return [];

  const supabase = await createClient();
  const [{ data: campaigns, error: cErr }, { data: versions, error: vErr }] = await Promise.all([
    supabase.from("campaigns").select("id, code, name, deadline").in("id", ids),
    supabase.from("asset_versions").select("campaign_id, status").in("campaign_id", ids),
  ]);
  if (cErr) throw cErr;
  if (vErr) throw vErr;

  const rows = await Promise.all(
    ((campaigns ?? []) as CampaignRef[]).map(async (c) => {
      const counts: Partial<Record<VersionStatus, number>> = {};
      for (const v of versions ?? []) {
        if (v.campaign_id === c.id) counts[v.status as VersionStatus] = (counts[v.status as VersionStatus] ?? 0) + 1;
      }
      const members = await listMembers(c.id);
      return { ...c, counts, members: members.length, pending_members: members.filter((m) => m.pending).length };
    }),
  );
  return rows.sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
}
