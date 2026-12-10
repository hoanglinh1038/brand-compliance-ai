import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireApiUser, requireRole } from "@/lib/auth/permissions";

export type AuditRow = {
  id: number;
  at: string;
  actor: string;
  action: string;
  entity_type: string;
  campaign: { id: string; code: string } | null;
  version: { id: string; version_no: number; asset: string } | null;
  details: Record<string, unknown>;
};

/**
 * 10.1 Decision history. RLS only returns entries for campaigns the user belongs to.
 * Filter by campaign or version; paginate by descending id.
 */
export async function listAudit(opts: { campaignId?: string; versionId?: string; before?: number; limit?: number }) {
  if (opts.campaignId) await requireRole(opts.campaignId);
  else await requireApiUser();
  const supabase = await createClient();

  let q = supabase
    .from("audit_logs")
    .select(
      `id, action, entity_type, details, created_at,
       actor:users ( email ),
       campaign:campaigns ( id, code ),
       version:asset_versions ( id, version_no, asset:assets ( name ) )`,
    )
    .order("id", { ascending: false })
    .limit(Math.min(opts.limit ?? 100, 200));
  if (opts.campaignId) q = q.eq("campaign_id", z.string().uuid().parse(opts.campaignId));
  if (opts.versionId) q = q.eq("version_id", z.string().uuid().parse(opts.versionId));
  if (opts.before) q = q.lt("id", opts.before);

  const { data, error } = await q;
  if (error) throw error;

  return (data ?? []).map(
    (r): AuditRow => {
      const v = r.version as unknown as { id: string; version_no: number; asset: { name: string } } | null;
      return {
        id: r.id,
        at: r.created_at,
        actor: (r.actor as unknown as { email: string } | null)?.email ?? "System",
        action: r.action,
        entity_type: r.entity_type,
        campaign: r.campaign as unknown as AuditRow["campaign"],
        version: v ? { id: v.id, version_no: v.version_no, asset: v.asset?.name ?? "" } : null,
        details: (r.details ?? {}) as Record<string, unknown>,
      };
    },
  );
}

const STATUS_TEXT: Record<string, string> = {
  draft: "draft",
  scoring: "scoring",
  scoring_failed: "scoring failed",
  in_review: "in review",
  approved: "approved",
  rejected: "rejected",
  released: "released",
};

const VERDICT_TEXT: Record<string, string> = { pass: "Pass", needs_review: "Needs review", fail: "Fail" };
const verdict = (v: unknown) => VERDICT_TEXT[String(v)] ?? String(v);

/** Readable sentence for each event type. */
export function describe(r: AuditRow): string {
  const d = r.details;
  switch (r.action) {
    case "campaign.created":
      return `Created campaign ${d.code ?? ""}`;
    case "campaign.updated":
      return "Edited campaign details";
    case "member.added":
      return `Added ${d.email} as ${d.role}`;
    case "member.invited":
      return `Invited ${d.email} (no account yet) as ${d.role}`;
    case "member.invite_link_created":
      return `Created a new invite link for ${d.email}`;
    case "user.activated":
      return "Activated account from invite link";
    case "member.removed":
      return `Removed role ${d.role}`;
    case "document.added":
      return `Attached document ${d.file_name} (${d.pages} pages)`;
    case "version.uploaded":
      return `Uploaded version ${d.version_no}`;
    case "version.status_changed":
      return `Status: ${STATUS_TEXT[String(d.from)] ?? d.from} → ${STATUS_TEXT[String(d.to)] ?? d.to}`;
    case "version.rescore_requested":
      return "Requested rescore";
    case "ai.scored": {
      const s = d.scores as Record<string, number> | undefined;
      const parts = s ? Object.entries(s).map(([k, v]) => `${k} ${v}`).join(", ") : "";
      return `AI scored: ${parts}${d.overall ? ` → suggests ${verdict(d.overall)}` : ""}`;
    }
    case "ai.attempt_failed":
      return `AI attempt ${d.attempt}/${d.max_attempts} failed: ${d.error}`;
    case "ai.failed":
      return `AI scoring failed after ${d.attempts} attempts`;
    case "review.approve":
      return `Approve${d.comment ? `: ${d.comment}` : ""}`;
    case "review.reject":
      return `Reject: ${d.comment}`;
    case "review.override":
      return `Override check → ${verdict(d.override_verdict)}${d.override_score != null ? ` (${d.override_score})` : ""}: ${d.comment}`;
    case "version.released":
      return `Released, sha256 ${String(d.sha256).slice(0, 12)}…${d.note ? ` (${d.note})` : ""}`;
    default:
      return r.action;
  }
}
