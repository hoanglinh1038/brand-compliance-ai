import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { submitReview } from "@/lib/services/review";

/**
 * POST /api/versions/:id/review — checker who is not the uploader (P9, P10, P11). Scenarios #9, #10.
 * Body: { action: "approve" | "reject" | "override", comment?, check_result_id?, override_verdict?, override_score? }
 */
export const POST = route<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  return NextResponse.json(await submitReview(id, await req.json()));
});
