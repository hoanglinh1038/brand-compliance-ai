/**
 * Tells Supabase pg_cron where the deployed app lives, so it can call /api/cron/scoring every minute.
 * Run:  npm run db:set-cron-url -- https://<app>.vercel.app
 */
import { config } from "dotenv";
import pg from "pg";

config({ path: ".env.local" });

async function main() {
  const url = process.argv[2];
  if (!url || !/^https:\/\/[\w.-]+$/.test(url.replace(/\/$/, ""))) {
    console.error("Usage: npm run db:set-cron-url -- https://<app>.vercel.app");
    process.exit(1);
  }
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  await client.query("update private.cron_config set app_url = $1", [url.replace(/\/$/, "")]);
  const { rows } = await client.query("select app_url from private.cron_config");
  const { rows: jobs } = await client.query("select jobname, schedule, active from cron.job where jobname = 'scoring-queue'");
  console.log("app_url:", rows[0]?.app_url, "| cron:", JSON.stringify(jobs));
  await client.end();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
