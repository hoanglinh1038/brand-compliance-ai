import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { drainQueue } from "@/lib/jobs/queue";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/cron/scoring — called every minute by Supabase pg_cron (migration 0004).
 * Runs retries that are due, returns stuck jobs to the queue, and scores anything left over.
 *
 * Auth: the caller sends `Authorization: Bearer <token>`. The token is generated inside the database by the
 * migration and checked with an RPC only the service role can call, so no human ever handles it.
 */
export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const db = createAdminClient();

  const { data: ok, error } = await db.rpc("check_cron_token", { p_token: token });
  if (error || ok !== true) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const result = await drainQueue(db, `cron-${process.pid}`, { deadlineMs: 45_000 });
  return NextResponse.json(result);
}
