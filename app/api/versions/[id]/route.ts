import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { getVersion } from "@/lib/services/assets";

/** GET /api/versions/:id — member (P5): version, scoring progress, the 3 check results, decisions */
export const GET = route<{ id: string }>(async (_req, { params }) => {
  const { id } = await params;
  return NextResponse.json(await getVersion(id));
});
