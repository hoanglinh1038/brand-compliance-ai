import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { createCampaign, listMyCampaigns } from "@/lib/services/campaigns";

/** GET /api/campaigns — my campaigns, by deadline (P5) */
export const GET = route(async () => NextResponse.json(await listMyCampaigns()));

/** POST /api/campaigns — org admin (P1) */
export const POST = route(async (req) => {
  const c = await createCampaign(await req.json());
  return NextResponse.json({ id: c.id, code: c.code }, { status: 201 });
});
