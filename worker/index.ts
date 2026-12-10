/**
 * Long-running scoring worker (7.1, 7.2).
 *
 * Use it when running locally, or when a real model makes each scoring call slow. On Vercel the web app scores
 * right after upload and Supabase cron calls /api/cron/scoring every minute (lib/jobs/queue.ts), so no worker
 * server is needed for the deployed demo.
 *
 * Run:  npm run worker      (AI_PROVIDER=mock works without an API key)
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { getProvider } from "@/lib/ai/provider";
import { PROMPT_VERSION } from "@/lib/ai/prompts";
import { drainQueue } from "@/lib/jobs/queue";

config({ path: ".env.local" });

function env(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name} in .env.local`);
    process.exit(1);
  }
  return v;
}

async function main() {
  const db = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const workerId = process.env.WORKER_ID ?? `worker-${process.pid}`;
  const pollMs = Number(process.env.WORKER_POLL_MS ?? 5000);
  const provider = getProvider(); // fail fast on bad configuration
  console.log(`[worker] ${workerId} using provider "${provider.name}", prompt ${PROMPT_VERSION}, polling every ${pollMs}ms`);

  let stopping = false;
  process.on("SIGINT", () => (stopping = true));
  process.on("SIGTERM", () => (stopping = true));

  while (!stopping) {
    try {
      const { reaped, processed } = await drainQueue(db, workerId, { deadlineMs: 60_000 });
      if (reaped) console.log(`[worker] returned ${reaped} stuck job(s) to pending`);
      if (processed) continue; // there may be more work
    } catch (e) {
      console.error("[worker] loop error", e);
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
  console.log("[worker] stopped");
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("worker/index.ts")) void main();
