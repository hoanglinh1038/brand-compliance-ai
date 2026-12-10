import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { getCampaign, updateCampaign } from "@/lib/services/campaigns";

type Params = { id: string };

/** GET /api/campaigns/:id — member (P5) */
export const GET = route<Params>(async (_req, { params }) => {
  const { id } = await params;
  return NextResponse.json(await getCampaign(id));
});

/** PATCH /api/campaigns/:id — admin (P2) */
export const PATCH = route<Params>(async (req, { params }) => {
  const { id } = await params;
  return NextResponse.json({ campaign: await updateCampaign(id, await req.json()) });
});
