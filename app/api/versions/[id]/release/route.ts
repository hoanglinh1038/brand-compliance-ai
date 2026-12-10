import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { releaseVersion } from "@/lib/services/release";

/** POST /api/versions/:id/release — admin (P12). Scenarios #4, #11. Optional body: { note } */
export const POST = route<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const r = await releaseVersion(id, body);
  return NextResponse.json({ release_id: r.id, sha256: r.file_sha256, released_at: r.released_at });
});
