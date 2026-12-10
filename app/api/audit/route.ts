import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { describe, listAudit } from "@/lib/services/audit";

/** GET /api/audit?campaign_id=&version_id=&before= — member (P14), 10.1 */
export const GET = route(async (req) => {
  const sp = new URL(req.url).searchParams;
  const rows = await listAudit({
    campaignId: sp.get("campaign_id") ?? undefined,
    versionId: sp.get("version_id") ?? undefined,
    before: sp.get("before") ? Number(sp.get("before")) : undefined,
  });
  return NextResponse.json(rows.map((r) => ({ ...r, summary: describe(r) })));
});
