import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { HttpError } from "@/lib/api/errors";

export type AppRole = "maker" | "checker" | "admin";

/** Pages (Server Components): redirect to /login when signed out. */
export async function requireUser(): Promise<User> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return data.user;
}

/** API: 401 when signed out. */
export async function requireApiUser(): Promise<User> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new HttpError(401, "unauthenticated");
  return data.user;
}

/** The current user's roles in a campaign (empty if not a member). */
export async function getRoles(campaignId: string): Promise<AppRole[]> {
  const user = await requireApiUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("campaign_members")
    .select("role")
    .eq("campaign_id", campaignId)
    .eq("user_id", user.id);
  if (error) throw error;
  return (data ?? []).map((r) => r.role as AppRole);
}

/**
 * Every role the signed-in user holds in any campaign (deduplicated, admin → checker → maker).
 * Decides which menu and home page they see; it is not a permission check (requireRole is).
 * cache(): one query per request even though the header and the page both ask.
 */
export const myRoles = cache(async (): Promise<AppRole[]> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];
  const { data, error } = await supabase.from("campaign_members").select("role").eq("user_id", auth.user.id);
  if (error) throw error;
  const held = new Set((data ?? []).map((r) => r.role as AppRole));
  return (["admin", "checker", "maker"] as const).filter((r) => held.has(r));
});

/**
 * Called at the start of EVERY API route that touches a campaign (task 4.4).
 * Not a member or wrong role → 403. This is layer 2; the database (RLS, RPCs, triggers) is layer 3.
 * Pass roles = [] to require membership only.
 */
export async function requireRole(campaignId: string, roles: AppRole[] = []): Promise<{ user: User; roles: AppRole[] }> {
  const user = await requireApiUser();
  const mine = await getRoles(campaignId);
  if (mine.length === 0) {
    throw new HttpError(403, "forbidden: not a member of this campaign");
  }
  if (roles.length > 0 && !roles.some((r) => mine.includes(r))) {
    throw new HttpError(403, `forbidden: requires one of [${roles.join(", ")}]`);
  }
  return { user, roles: mine };
}

/** Looks up a version's campaign_id, used before requireRole in /api/versions/:id/* routes. */
export async function campaignOfVersion(versionId: string): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("asset_versions")
    .select("campaign_id")
    .eq("id", versionId)
    .maybeSingle();
  if (error) throw error;
  // RLS hides versions of other campaigns → treat as 403 without revealing whether the version exists.
  if (!data) throw new HttpError(403, "forbidden");
  return data.campaign_id as string;
}
