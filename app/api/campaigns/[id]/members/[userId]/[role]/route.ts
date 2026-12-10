import { route } from "@/lib/api/errors";
import type { AppRole } from "@/lib/auth/permissions";
import { removeMember } from "@/lib/services/members";

type Params = { id: string; userId: string; role: string };

/** DELETE /api/campaigns/:id/members/:userId/:role — admin (P4) */
export const DELETE = route<Params>(async (_req, { params }) => {
  const { id, userId, role } = await params;
  await removeMember(id, userId, role as AppRole);
  return new Response(null, { status: 204 });
});
