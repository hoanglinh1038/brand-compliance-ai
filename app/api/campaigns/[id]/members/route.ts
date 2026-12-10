import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { addMember, listMembers } from "@/lib/services/members";

type Params = { id: string };

/** GET /api/campaigns/:id/members — member (P5) */
export const GET = route<Params>(async (_req, { params }) => {
  const { id } = await params;
  return NextResponse.json(await listMembers(id));
});

/**
 * POST /api/campaigns/:id/members — admin (P4). Body: { email, role }
 * An email without an account gets an invite; the response has invited: true and a one-time invite_link.
 */
export const POST = route<Params>(async (req, { params }) => {
  const { id } = await params;
  const body = (await req.json()) as { role?: string };
  const origin = process.env.SITE_URL ?? new URL(req.url).origin;
  const r = await addMember(id, body, origin);
  return NextResponse.json(
    { user_id: r.userId, role: body.role, invited: r.invited, invite_link: r.inviteLink ?? null },
    { status: 201 },
  );
});
