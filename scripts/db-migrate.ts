/**
 * Applies supabase/migrations/*.sql in order to the database in DATABASE_URL, once each.
 * Applied files are recorded in private.schema_migrations.
 *
 * If the database already has the schema from running 0001–0003 by hand in the SQL Editor (no tracking table yet),
 * those three are recorded as applied instead of being run again.
 *
 * Run:  npm run db:migrate
 * DATABASE_URL: Supabase → Connect → "Session pooler" URI (port 5432), with your database password.
 */
import { config } from "dotenv";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

config({ path: ".env.local" });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL in .env.local (Supabase → Connect → Session pooler URI).");
  process.exit(1);
}

async function main() {
  const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query(`
      create schema if not exists private;
      create table if not exists private.schema_migrations (name text primary key, applied_at timestamptz not null default now());
    `);

    const applied = new Set((await client.query<{ name: string }>("select name from private.schema_migrations")).rows.map((r) => r.name));
    if (applied.size === 0) {
      const { rows } = await client.query<{ exists: boolean }>("select to_regclass('public.campaigns') is not null as exists");
      if (rows[0].exists) {
        for (const name of ["0001_init.sql", "0002_auth_profile.sql", "0003_campaign_rpcs.sql"]) {
          await client.query("insert into private.schema_migrations (name) values ($1) on conflict do nothing", [name]);
          applied.add(name);
        }
        console.log("Existing schema found: recorded 0001–0003 as already applied.");
      }
    }

    const dir = join(process.cwd(), "supabase", "migrations");
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    let ran = 0;
    for (const f of files) {
      if (applied.has(f)) continue;
      process.stdout.write(`Applying ${f} … `);
      await client.query("begin");
      try {
        await client.query(readFileSync(join(dir, f), "utf8"));
        await client.query("insert into private.schema_migrations (name) values ($1)", [f]);
        await client.query("commit");
        console.log("done");
        ran++;
      } catch (e) {
        await client.query("rollback");
        console.log("FAILED");
        throw e;
      }
    }
    console.log(ran ? `${ran} migration(s) applied.` : "Database is up to date.");
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
