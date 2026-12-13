import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { requestRescore } from "@/lib/services/assets";

/** POST /api/versions/:id/rescore — maker, admin (P8). 409 if the version is not in scoring_failed. */
// Uploads and Rescore start scoring after the response (lib/jobs/kick.ts); a live model needs up to a minute.
export const maxDuration = 60;

export const POST = route<{ id: string }>(async (_req, { params }) => {
  const { id } = await params;
  await requestRescore(id);
  return NextResponse.json({ status: "scoring" }, { status: 202 });
});
