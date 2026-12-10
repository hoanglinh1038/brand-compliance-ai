import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { listNotifications } from "@/lib/services/notifications";

/** GET /api/notifications?unread=1 — only your own notifications (P16) */
export const GET = route(async (req) => {
  const unread = new URL(req.url).searchParams.get("unread") === "1";
  return NextResponse.json(await listNotifications({ unreadOnly: unread }));
});
