import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { addVersion } from "@/lib/services/assets";

/** POST /api/assets/:id/versions — maker (P7). multipart: file. Creates version n+1, never overwrites. */
// Uploads and Rescore start scoring after the response (lib/jobs/kick.ts); a live model needs up to a minute.
export const maxDuration = 60;

export const POST = route<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  const v = await addVersion(id, await req.formData());
  return NextResponse.json({ version_id: v.id, version_no: v.version_no, status: v.status }, { status: 202 });
});
