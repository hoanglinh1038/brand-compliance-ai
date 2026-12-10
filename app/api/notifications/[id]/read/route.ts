import { route } from "@/lib/api/errors";
import { markRead } from "@/lib/services/notifications";

/** POST /api/notifications/:id/read — use "all" as the id to mark everything read (P16) */
export const POST = route<{ id: string }>(async (_req, { params }) => {
  const { id } = await params;
  await markRead(id === "all" ? "all" : id);
  return new Response(null, { status: 204 });
});
