import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { drainQueue } from "./queue";

/**
 * Score queued jobs right after the response is sent, so the upload request never waits on the model.
 * Anything that does not finish here (retries with backoff, a cut-off function) is picked up by
 * /api/cron/scoring, which Supabase calls every minute.
 * Set INLINE_SCORING=0 to turn this off when a separate worker process is running.
 */
export function scheduleScoring(): void {
  if (process.env.INLINE_SCORING === "0") return;
  after(async () => {
    try {
      await drainQueue(createAdminClient(), `web-${process.pid}`, { deadlineMs: 20_000, maxJobs: 3 });
    } catch (e) {
      console.error("[scoring] inline run failed; cron will retry", e);
    }
  });
}
