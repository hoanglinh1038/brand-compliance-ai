import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AuditEvent = {
  /** Shaped "object.action", e.g. "campaign.updated", "member.added". */
  action: string;
  entityType: string;
  entityId: string | null;
  campaignId?: string | null;
  versionId?: string | null;
  details?: Record<string, unknown>;
};

/**
 * Writes one audit log entry (task 4.5).
 *
 * Calls the `log_event` RPC with the user's JWT: the database sets actor = auth.uid(), so the API cannot forge
 * who did it. audit_logs is append-only; UPDATE/DELETE/TRUNCATE are blocked by a trigger.
 *
 * Actions that go through an RPC (create_version, submit_review, release_version, request_rescore) and every
 * version status change are ALREADY logged inside the database. Only call this for other actions
 * (creating/editing a campaign, adding members, attaching documents...).
 */
export async function logEvent(e: AuditEvent): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("log_event", {
    p_action: e.action,
    p_entity_type: e.entityType,
    p_entity_id: e.entityId,
    p_campaign: e.campaignId ?? null,
    p_version: e.versionId ?? null,
    p_details: e.details ?? {},
  });
  if (error) throw error; // never swallow: an action that cannot be logged counts as failed
}
