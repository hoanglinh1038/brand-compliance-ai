import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { createAssetWithFile, listAssets } from "@/lib/services/assets";

type Params = { id: string };

/** GET /api/campaigns/:id/assets — member (P5) */
// Uploads and Rescore start scoring after the response (lib/jobs/kick.ts); a live model needs up to a minute.
export const maxDuration = 60;

export const GET = route<Params>(async (_req, { params }) => {
  const { id } = await params;
  return NextResponse.json(await listAssets(id));
});

/** POST /api/campaigns/:id/assets — maker (P7). multipart: name, file. Returns 202 without waiting for scoring. */
export const POST = route<Params>(async (req, { params }) => {
  const { id } = await params;
  const r = await createAssetWithFile(id, await req.formData());
  return NextResponse.json(
    { asset_id: r.asset_id, version_id: r.version.id, version_no: r.version.version_no, status: r.version.status },
    { status: 202 },
  );
});
