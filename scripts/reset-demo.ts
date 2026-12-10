/**
 * Wipes ALL application data so the demo can be seeded again from scratch:
 * every row in the app tables (audit log included), the demo/test accounts, and all stored files.
 * The schema, functions, triggers and the cron job are kept.
 *
 * The audit log is append-only for every role; this script is the operator's escape hatch and needs the
 * database owner connection (DATABASE_URL), which the web app never has.
 *
 * Run:  npm run db:reset-demo -- --yes
 * Then: npm run seed -- --allow-remote
 */
import { config } from "dotenv";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

const dbUrl = process.env.DATABASE_URL;
const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!dbUrl || !supaUrl || !serviceKey) {
  console.error("Set DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}
if (!process.argv.includes("--yes")) {
  console.error("This deletes every campaign, asset, decision, audit entry, file and user. Re-run with --yes to confirm.");
  process.exit(1);
}

const TABLES = [
  "notifications",
  "releases",
  "review_decisions",
  "check_results",
  "scoring_jobs",
  "asset_versions",
  "assets",
  "campaign_documents",
  "campaign_members",
  "campaigns",
  "audit_logs",
  "users",
];

async function emptyBucket(bucket: string) {
  const storage = createClient(supaUrl!, serviceKey!, { auth: { persistSession: false } }).storage.from(bucket);
  let removed = 0;
  // Files live under <campaign>/<asset>/<file> or <campaign>/<file>; walk folders breadth-first.
  const queue = [""];
  while (queue.length) {
    const prefix = queue.shift()!;
    const { data, error } = await storage.list(prefix, { limit: 1000 });
    if (error) throw error;
    const files: string[] = [];
    for (const item of data ?? []) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id) files.push(path);
      else queue.push(path); // folders have no id
    }
    if (files.length) {
      const { error: rmErr } = await storage.remove(files);
      if (rmErr) throw rmErr;
      removed += files.length;
    }
  }
  return removed;
}

async function main() {
  for (const b of ["assets", "guidelines"]) console.log(`Removed ${await emptyBucket(b)} file(s) from bucket "${b}"`);

  const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query("begin");
    // Triggers block deleting audit rows; session_replication_role=replica skips user triggers for the truncate.
    await client.query("set local session_replication_role = replica");
    await client.query(`truncate ${TABLES.map((t) => `public.${t}`).join(", ")} restart identity cascade`);
    // Back to normal BEFORE touching auth: replica mode also skips foreign-key cascades, which would leave
    // auth.identities / sessions / tokens behind and break creating the same emails again.
    await client.query("set local session_replication_role = origin");
    const { rowCount } = await client.query("delete from auth.users");
    // Clean up rows orphaned by an older version of this script (the postgres role cannot see auth's constraints
    // through information_schema, so the tables are listed explicitly).
    let orphans = 0;
    for (const t of ["identities", "sessions", "mfa_factors", "one_time_tokens", "refresh_tokens"]) {
      const exists = (await client.query<{ ok: boolean }>("select to_regclass($1) is not null as ok", [`auth.${t}`])).rows[0].ok;
      if (!exists) continue;
      const r = await client.query(`delete from auth.${t} t where t.user_id is not null and not exists (select 1 from auth.users u where u.id::text = t.user_id::text)`);
      orphans += r.rowCount ?? 0;
    }
    await client.query("commit");
    console.log(`Emptied ${TABLES.length} tables, removed ${rowCount} account(s)${orphans ? ` and ${orphans} orphaned auth row(s)` : ""}.`);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    await client.end();
  }
  console.log("Now run: npm run seed -- --allow-remote");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
