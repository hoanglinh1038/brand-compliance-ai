import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { listReviewQueue } from "@/lib/services/review";

/** GET /api/review — the checker's queue (8.1). Excludes versions the caller uploaded. */
export const GET = route(async (req) => {
  const campaignId = new URL(req.url).searchParams.get("campaign_id");
  const items = await listReviewQueue();
  return NextResponse.json(campaignId ? items.filter((i) => i.campaign.id === campaignId) : items);
});
