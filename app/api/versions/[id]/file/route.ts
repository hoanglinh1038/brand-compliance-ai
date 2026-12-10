import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { signedFileUrl } from "@/lib/services/assets";

/**
 * GET /api/versions/:id/file — member (P6). Scenario #12.
 * Returns JSON { url, expires_in } by default. Add ?redirect=1 to redirect straight to the file (for <img> tags).
 */
export const GET = route<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  const signed = await signedFileUrl(id);
  if (new URL(req.url).searchParams.get("redirect") === "1") {
    return NextResponse.redirect(signed.url, { headers: { "Cache-Control": "private, max-age=300" } });
  }
  return NextResponse.json(signed);
});
