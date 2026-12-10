import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { getAsset } from "@/lib/services/assets";

/** GET /api/assets/:id — member (P5): asset and its version history */
export const GET = route<{ id: string }>(async (_req, { params }) => {
  const { id } = await params;
  const { asset, campaign, versions } = await getAsset(id);
  return NextResponse.json({ asset, campaign, versions });
});
