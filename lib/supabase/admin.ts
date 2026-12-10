import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Service-role client: BYPASSES RLS. Only for things users may not do directly: writing files to private buckets,
 * signing URLs (after the permission check), creating invites, and the scoring queue.
 * Database triggers still run, so invalid status changes are still blocked.
 */
export function createAdminClient() {
  return createClient(env.supabaseUrl, env.supabaseServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
