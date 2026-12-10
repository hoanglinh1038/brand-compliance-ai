import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireApiUser, requireRole, type AppRole } from "@/lib/auth/permissions";
import { logEvent } from "@/lib/audit";

/** Shared by API routes and Server Actions, so validation rules are written once. */

export const CreateCampaignInput = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,20}$/, "Campaign code: 2–20 upper-case letters, digits or hyphens"),
  name: z.string().trim().min(1, "Enter a campaign name").max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  deadline: z
    .string()
    .date("Invalid deadline")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
});

export const UpdateCampaignInput = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    deadline: z.string().date().nullable().optional(),
    allowed_logos: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
  })
  .strict();

export type CampaignListItem = {
  id: string;
  code: string;
  name: string;
  deadline: string | null;
  my_roles: AppRole[];
};

/** Campaigns the user belongs to, nearest deadline first (no deadline last). */
export async function listMyCampaigns(): Promise<CampaignListItem[]> {
  const user = await requireApiUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("campaign_members")
    .select("role, campaigns ( id, code, name, deadline )")
    .eq("user_id", user.id);
  if (error) throw error;

  const byId = new Map<string, CampaignListItem>();
  for (const row of data ?? []) {
    const c = row.campaigns as unknown as { id: string; code: string; name: string; deadline: string | null };
    const item = byId.get(c.id) ?? { ...c, my_roles: [] };
    item.my_roles.push(row.role as AppRole);
    byId.set(c.id, item);
  }
  return [...byId.values()].sort((a, b) => {
    if (a.deadline === b.deadline) return a.code.localeCompare(b.code);
    if (!a.deadline) return 1;
    if (!b.deadline) return -1;
    return a.deadline.localeCompare(b.deadline);
  });
}

export async function isOrgAdmin(): Promise<boolean> {
  const user = await requireApiUser();
  const supabase = await createClient();
  const { data } = await supabase.from("users").select("is_org_admin").eq("id", user.id).maybeSingle();
  return Boolean(data?.is_org_admin);
}

export async function createCampaign(raw: unknown) {
  await requireApiUser();
  const input = CreateCampaignInput.parse(raw);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_campaign", {
    p_code: input.code,
    p_name: input.name,
    p_description: input.description ?? null,
    p_deadline: input.deadline ?? null,
  });
  if (error) throw error; // 42501 if not an org admin, 23505 if the code is taken
  return data as { id: string; code: string };
}

export async function getCampaign(id: string) {
  const { roles } = await requireRole(id);
  const supabase = await createClient();
  const { data: campaign, error } = await supabase.from("campaigns").select("*").eq("id", id).single();
  if (error) throw error;

  const { data: versions, error: vErr } = await supabase.from("asset_versions").select("status").eq("campaign_id", id);
  if (vErr) throw vErr;
  const counts: Record<string, number> = {};
  for (const v of versions ?? []) counts[v.status] = (counts[v.status] ?? 0) + 1;

  return { campaign, my_roles: roles, counts_by_status: counts };
}

export async function updateCampaign(id: string, raw: unknown) {
  await requireRole(id, ["admin"]);
  const input = UpdateCampaignInput.parse(raw);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("campaigns")
    .update({ ...input, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  await logEvent({ action: "campaign.updated", entityType: "campaign", entityId: id, campaignId: id, details: input });
  return data;
}
