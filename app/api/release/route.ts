import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { listReleaseQueue } from "@/lib/services/release";

/** GET /api/release — approved versions waiting for an admin to release (9.1). */
export const GET = route(async (req) => {
  const campaignId = new URL(req.url).searchParams.get("campaign_id");
  const items = await listReleaseQueue();
  return NextResponse.json(campaignId ? items.filter((i) => i.campaign.id === campaignId) : items);
});
