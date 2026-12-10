import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireApiUser } from "@/lib/auth/permissions";

export type NotificationRow = {
  id: string;
  type: string;
  message: string;
  campaign_id: string | null;
  version_id: string | null;
  created_at: string;
  read_at: string | null;
};

/** 9.4 In-app notifications. RLS only returns the user's own. */
export async function listNotifications(opts: { unreadOnly?: boolean; limit?: number } = {}): Promise<NotificationRow[]> {
  await requireApiUser();
  const supabase = await createClient();
  let q = supabase
    .from("notifications")
    .select("id, type, message, campaign_id, version_id, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 50);
  if (opts.unreadOnly) q = q.is("read_at", null);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function unreadCount(): Promise<number> {
  await requireApiUser();
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

export async function markRead(id: string | "all") {
  await requireApiUser();
  const supabase = await createClient();
  let q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (id !== "all") q = q.eq("id", z.string().uuid().parse(id));
  const { error } = await q;
  if (error) throw error;
}
