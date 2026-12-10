import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { printFileUrl } from "@/lib/services/release";

/** GET /api/versions/:id/print-file — member (P13). Released versions only; 409 otherwise. */
export const GET = route<{ id: string }>(async (_req, { params }) => {
  const { id } = await params;
  const { url } = await printFileUrl(id);
  return NextResponse.redirect(url);
});
