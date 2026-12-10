/**
 * Chạy thử toàn bộ migration và các luật phân quyền trên Postgres chạy trong Node (PGlite), không cần Docker hay Supabase.
 * Giả lập phần Supabase cần thiết: schema auth (auth.users, auth.uid()), schema storage, các role anon/authenticated/service_role.
 *
 * Chạy:  npm run test:db
 * Kiểm tra: kịch bản #2, #3, #4, #5, #9, #10, #11, #12, #13, #14 trong tab Checklist, ở tầng database.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key, email text, instance_id uuid, aud text, role text,
  raw_user_meta_data jsonb not null default '{}'
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);

-- pg_cron, pg_net và schema extensions của Supabase (migration 0004)
create extension if not exists pgcrypto;
create schema extensions;
create function extensions.gen_random_bytes(int) returns bytea language sql as $$ select public.gen_random_bytes($1) $$;
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text, schedule text, command text);
create function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (p_name, p_schedule, p_command) returning jobid $$;
create function cron.unschedule(p_id bigint) returns boolean language sql as $$
  delete from cron.job where jobid = p_id returning true $$;
create schema net;
create table net.calls (url text, headers jsonb);
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns bigint language sql as $$
  insert into net.calls values (url, headers) returning 1::bigint $$;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

const U = {
  admin: "11111111-0000-0000-0000-000000000001",
  maker: "11111111-0000-0000-0000-000000000002",
  checker: "11111111-0000-0000-0000-000000000003",
  both: "11111111-0000-0000-0000-000000000004",
  outsider: "11111111-0000-0000-0000-000000000005",
} as const;
type Who = keyof typeof U | "system";

let passed = 0;
let failed = 0;
const db = await PGlite.create({ extensions: { pgcrypto } });

async function as<T = Record<string, unknown>>(who: Who, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec("reset role");
  if (who === "system") {
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  } else {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [U[who]]);
    await db.exec("set role authenticated");
  }
  try {
    const r = await db.query<T>(sql, params);
    return r.rows;
  } finally {
    await db.exec("reset role");
  }
}

function ok(name: string, cond: boolean, detail = "") {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name} ${detail}`);
  }
}

async function expectCode(name: string, code: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    ok(name, false, `(mong đợi lỗi ${code} nhưng không lỗi)`);
  } catch (e) {
    const got = (e as { code?: string }).code;
    ok(name, got === code, `(mong đợi ${code}, nhận ${got}: ${(e as Error).message})`);
  }
}

async function expectOk<T>(name: string, fn: () => Promise<T>): Promise<T | undefined> {
  try {
    const r = await fn();
    ok(name, true);
    return r;
  } catch (e) {
    ok(name, false, `(${(e as { code?: string }).code}: ${(e as Error).message})`);
    return undefined;
  }
}

// ───────── 1. Migration ─────────
console.log("\n1. Chạy migration");
await db.exec(SUPABASE_STUB);
const migDir = join(process.cwd(), "supabase", "migrations");
for (const f of readdirSync(migDir).filter((f) => f.endsWith(".sql")).sort()) {
  // PGlite không có pg_cron/pg_net: bỏ lệnh create extension, phần giả lập nằm trong SUPABASE_STUB.
  const sql = readFileSync(join(migDir, f), "utf8").replace(/^create extension if not exists pg_(cron|net).*$/gim, "");
  await expectOk(`migration ${f}`, () => db.exec(sql));
}

// ───────── 2. Người dùng ─────────
console.log("\n2. Tạo người dùng (trigger tạo public.users)");
for (const [k, id] of Object.entries(U)) {
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [
    id,
    `${k}@demo.local`,
    JSON.stringify({ full_name: k }),
  ]);
}
const profiles = await as("system", "select count(*)::int as n from public.users");
ok("có 5 dòng public.users", (profiles[0] as { n: number }).n === 5);
await as("system", "update public.users set is_org_admin = true where id = $1", [U.admin]);

// ───────── 3. Campaign và thành viên (giai đoạn 5) ─────────
console.log("\n3. Campaign và thành viên");
await expectCode("maker không tạo được campaign", "42501", () => as("maker", "select * from create_campaign('X-1', 'x')"));
const [camp] = (await expectOk("org admin tạo campaign", () =>
  as<{ id: string; code: string }>("admin", "select id, code from create_campaign('save-2026', 'Tiết kiệm', null, '2026-12-31')"),
)) ?? [{ id: "", code: "" }];
ok("mã campaign được viết hoa", camp.code === "SAVE-2026");
await expectCode("trùng mã campaign", "23505", () => as("admin", "select * from create_campaign('SAVE-2026', 'y')"));

for (const [who, role] of [
  ["maker", "maker"],
  ["checker", "checker"],
  ["both", "maker"],
  ["both", "checker"],
] as const) {
  await expectOk(`admin thêm ${who} (${role})`, () =>
    as("admin", "select add_member($1, $2, $3)", [camp.id, `${who}@demo.local`, role]),
  );
}
await expectCode("maker không thêm được thành viên", "42501", () =>
  as("maker", "select add_member($1, 'outsider@demo.local', 'maker')", [camp.id]),
);
await expectCode("email chưa có tài khoản", "P0002", () =>
  as("admin", "select add_member($1, 'nobody@demo.local', 'maker')", [camp.id]),
);
const outsiderSees = await as("outsider", "select * from campaigns");
ok("#12 người ngoài không thấy campaign", outsiderSees.length === 0);
await expectCode("#12 người ngoài không xem được thành viên", "42501", () =>
  as("outsider", "select * from list_members($1)", [camp.id]),
);
const members = await as("checker", "select * from list_members($1)", [camp.id]);
ok("checker xem được danh sách thành viên (5 dòng role)", members.length === 5);
await expectCode("không bỏ được admin cuối cùng", "22023", () =>
  as("admin", "select remove_member($1, $2, 'admin')", [camp.id, U.admin]),
);
const notif = await as("maker", "select type from notifications");
ok("maker nhận thông báo được thêm vào campaign", notif.some((n) => (n as { type: string }).type === "member_added"));

// ───────── 4. Upload và versioning ─────────
console.log("\n4. Upload và version");
await expectCode("checker không tạo được asset (RLS)", "42501", () =>
  as("checker", "insert into assets (campaign_id, name, created_by) values ($1, 'A', $2)", [camp.id, U.checker]),
);
const [asset] = await as<{ id: string }>(
  "maker",
  "insert into assets (campaign_id, name, created_by) values ($1, 'A04 Banner đầu tư', $2) returning id",
  [camp.id, U.maker],
);
const sha = "a".repeat(64);
const createV = (who: Who, assetId: string) =>
  as<{ id: string; version_no: number; status: string }>(
    who,
    "select id, version_no, status from create_version($1, 'p/a04.png', 'a04.png', 'image/png', 1000, $2)",
    [assetId, sha],
  );
await expectCode("checker không upload được version", "42501", () => createV("checker", asset.id));
const [v1] = await createV("maker", asset.id);
ok("version 1 tạo ra ở trạng thái scoring", v1.version_no === 1 && v1.status === "scoring");
const jobs = await as("maker", "select status from scoring_jobs where version_id = $1", [v1.id]);
ok("có 1 job chấm điểm pending", jobs.length === 1 && (jobs[0] as { status: string }).status === "pending");
await expectCode("không tạo được job thứ 2 khi job đầu còn chờ", "23505", () =>
  as("system", "insert into scoring_jobs (version_id) values ($1)", [v1.id]),
);

// worker
await expectCode("người dùng không gọi được claim_scoring_job", "42501", () => as("maker", "select * from claim_scoring_job('x')"));
const claimed = await as<{ version_id: string; attempts: number }>("system", "select * from claim_scoring_job('test-worker')");
ok("worker nhận job, attempts = 1", claimed.length === 1 && claimed[0].attempts === 1);
await as("system", "update scoring_jobs set status = 'succeeded', finished_at = now() where version_id = $1", [v1.id]);
await as("system", "update asset_versions set status = 'in_review' where id = $1", [v1.id]);

// ───────── 5. Review ─────────
console.log("\n5. Review");
await expectCode("#9 maker gọi approve bị chặn", "42501", () =>
  as("maker", "select * from submit_review($1, 'approve')", [v1.id]),
);
await expectCode("reject không có comment bị chặn", "23514", () =>
  as("checker", "select * from submit_review($1, 'reject')", [v1.id]),
);
await expectOk("checker reject kèm comment", () =>
  as("checker", "select * from submit_review($1, 'reject', 'Hứa lợi nhuận, vi phạm MAS-01')", [v1.id]),
);
const [v1s] = await as<{ status: string }>("maker", "select status from asset_versions where id = $1", [v1.id]);
ok("v1 chuyển sang rejected", v1s.status === "rejected");
const rejNotif = await as<{ message: string }>("maker", "select message from notifications where type = 'rejected'");
ok("maker thấy comment khi bị reject", rejNotif.some((n) => n.message.includes("MAS-01")));
await expectCode("#3 approve version đã rejected bị chặn", "22023", () =>
  as("checker", "select * from submit_review($1, 'approve')", [v1.id]),
);
await expectCode("#3 chuyển thẳng rejected → approved bị chặn (kể cả hệ thống)", "22023", () =>
  as("system", "update asset_versions set status = 'approved' where id = $1", [v1.id]),
);

const [v2] = await createV("maker", asset.id);
ok("#1 #2 upload lại tạo version 2", v2.version_no === 2);
const [v1again] = await as<{ status: string; file_path: string }>("maker", "select status, file_path from asset_versions where id = $1", [v1.id]);
ok("#2 v1 vẫn còn nguyên (rejected, file cũ)", v1again.status === "rejected" && v1again.file_path === "p/a04.png");
await expectCode("đổi file của version bị chặn", "42501", () =>
  as("system", "update asset_versions set file_path = 'x' where id = $1", [v2.id]),
);
await expectCode("xoá version bị chặn", "42501", () => as("system", "delete from asset_versions where id = $1", [v2.id]));

// check_results: Trượt cần trích dẫn đã xác minh
const [job2] = await as<{ id: string }>("system", "select id from scoring_jobs where version_id = $1", [v2.id]);
await expectCode("#7 kết quả Trượt không có trích dẫn đã xác minh bị chặn", "23514", () =>
  as(
    "system",
    `insert into check_results (version_id, job_id, check_type, score, verdict, reason, model_version, prompt_version, raw_response)
     values ($1, $2, 'mas', 10, 'fail', 'x', 'm', 'v1', '{}')`,
    [v2.id, job2.id],
  ),
);
const [cr] = await as<{ id: string }>(
  "system",
  `insert into check_results (version_id, job_id, check_type, score, verdict, reason, model_version, prompt_version, raw_response)
   values ($1, $2, 'mas', 85, 'pass', 'Không thấy vi phạm', 'm', 'v1', '{}') returning id`,
  [v2.id, job2.id],
);
await expectCode("sửa kết quả AI bị chặn", "42501", () =>
  as("system", "update check_results set score = 0 where id = $1", [cr.id]),
);
await as("system", "update asset_versions set status = 'in_review' where id = $1", [v2.id]);

await expectCode("override không có lý do bị chặn", "23514", () =>
  as("checker", "select * from submit_review($1, 'override', null, $2, 'needs_review', 50)", [v2.id, cr.id]),
);
await expectOk("#8 checker override check kèm lý do", () =>
  as("checker", "select * from submit_review($1, 'override', 'Chữ cảnh báo hơi nhỏ', $2, 'needs_review', 60)", [v2.id, cr.id]),
);
const [crAfter] = await as<{ score: number }>("checker", "select score from check_results where id = $1", [cr.id]);
ok("#8 điểm AI gốc vẫn giữ nguyên sau override", crAfter.score === 85);

// Tự duyệt
const [assetB] = await as<{ id: string }>(
  "both",
  "insert into assets (campaign_id, name, created_by) values ($1, 'A01', $2) returning id",
  [camp.id, U.both],
);
const [vb] = await createV("both", assetB.id);
await as("system", "update asset_versions set status = 'in_review' where id = $1", [vb.id]);
await expectCode("#10 người upload có role checker tự duyệt bị chặn", "42501", () =>
  as("both", "select * from submit_review($1, 'approve')", [vb.id]),
);
await expectOk("checker khác duyệt bản của người đó", () => as("checker", "select * from submit_review($1, 'approve')", [vb.id]));

// ───────── 6. Release ─────────
console.log("\n6. Release");
await expectCode("#4 release version đang in_review bị chặn", "22023", () =>
  as("admin", "select * from release_version($1)", [v2.id]),
);
await expectOk("checker approve v2", () => as("checker", "select * from submit_review($1, 'approve')", [v2.id]));
await expectCode("#11 checker gọi release bị chặn", "42501", () => as("checker", "select * from release_version($1)", [v2.id]));
const rel = await expectOk("admin release v2", () =>
  as<{ file_sha256: string }>("admin", "select * from release_version($1, 'Gửi nhà in')", [v2.id]),
);
ok("bản release lưu sha256 của file", rel?.[0]?.file_sha256 === sha);
const [v2s] = await as<{ status: string; locked_at: string | null }>("admin", "select status, locked_at from asset_versions where id = $1", [v2.id]);
ok("v2 released và bị khoá", v2s.status === "released" && v2s.locked_at !== null);
await expectCode("#5 review lại version đã release bị chặn", "22023", () =>
  as("checker", "select * from submit_review($1, 'reject', 'x')", [v2.id]),
);
await expectCode("#5 sửa version đã release bị chặn (kể cả hệ thống)", "42501", () =>
  as("system", "update asset_versions set status = 'rejected' where id = $1", [v2.id]),
);
const ownerNotif = await as<{ type: string }>("admin", "select type from notifications where type = 'released'");
ok("owner nhận thông báo release", ownerNotif.length === 1);

// Chấm lại
const [v3] = await createV("maker", asset.id);
await as("system", "update scoring_jobs set status = 'failed' where version_id = $1", [v3.id]);
await as("system", "update asset_versions set status = 'scoring_failed' where id = $1", [v3.id]);
await expectCode("checker không yêu cầu chấm lại được", "42501", () => as("checker", "select request_rescore($1)", [v3.id]));
await expectOk("maker yêu cầu chấm lại version scoring_failed", () => as("maker", "select request_rescore($1)", [v3.id]));
const [v3s] = await as<{ status: string }>("maker", "select status from asset_versions where id = $1", [v3.id]);
ok("version quay lại scoring và có job mới", v3s.status === "scoring");

// ───────── 7. Audit log ─────────
console.log("\n7. Audit log");
const log = await as<{ action: string; actor_id: string | null }>(
  "maker",
  "select action, actor_id from audit_logs where version_id = $1 order by id",
  [v1.id],
);
const actions = log.map((l) => l.action);
ok(
  "#13 lịch sử v1 có upload, đổi trạng thái, reject",
  ["version.uploaded", "version.status_changed", "review.reject"].every((a) => actions.includes(a)),
  JSON.stringify(actions),
);
const logV2 = await as<{ action: string }>("maker", "select action from audit_logs where version_id = $1", [v2.id]);
ok(
  "#13 lịch sử v2 có override, approve, release",
  ["review.override", "review.approve", "version.released"].every((a) => logV2.some((l) => l.action === a)),
);
ok("audit ghi đúng người reject", log.some((l) => l.action === "review.reject" && l.actor_id === U.checker));
const before = await as<{ n: number }>("system", "select count(*)::int as n from audit_logs");
await expectCode("#14 UPDATE audit log bị chặn (cả superuser)", "42501", () => as("system", "update audit_logs set action = 'x'"));
await expectCode("#14 DELETE audit log bị chặn (cả superuser)", "42501", () => as("system", "delete from audit_logs"));
await expectCode("#14 TRUNCATE audit log bị chặn", "42501", () => as("system", "truncate audit_logs"));
await as("admin", "update audit_logs set action = 'x'"); // không có policy → 0 dòng, không lỗi
await as("admin", "insert into audit_logs (action, entity_type) values ('fake', 'x')").catch(() => undefined);
const after = await as<{ n: number }>("system", "select count(*)::int as n from audit_logs");
ok("người dùng không sửa và không chèn thẳng được audit log", before[0].n === after[0].n);
const outsiderLog = await as("outsider", "select * from audit_logs");
ok("#12 người ngoài không đọc được audit log", outsiderLog.length === 0);

// ───────── 8. Cron chấm điểm (migration 0004) ─────────
console.log("\n8. Cron chấm điểm");
const jobsScheduled = await as<{ n: number }>("system", "select count(*)::int as n from cron.job where jobname = 'scoring-queue'");
ok("có đúng 1 lịch 'scoring-queue' mỗi phút", jobsScheduled[0].n === 1);
const tokenRow = await as<{ token: string }>("system", "select token from private.cron_config");
const cronToken = tokenRow[0]?.token ?? "";
ok("token cron sinh sẵn trong database, dài 64 ký tự", cronToken.length === 64);
await expectCode("người dùng đăng nhập không gọi được check_cron_token", "42501", () =>
  as("admin", "select public.check_cron_token($1)", [cronToken]),
);
await expectCode("người dùng không đọc được private.cron_config", "42501", () => as("admin", "select * from private.cron_config"));
async function asService<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec("set role service_role");
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}
const good = await asService<{ ok: boolean }>("select public.check_cron_token($1) as ok", [cronToken]);
const bad = await asService<{ ok: boolean }>("select public.check_cron_token($1) as ok", ["x".repeat(64)]);
ok("service role: token đúng → true, token sai → false", good[0].ok === true && bad[0].ok === false);
await as("system", "select private.trigger_scoring_cron()");
const noCall = await as<{ n: number }>("system", "select count(*)::int as n from net.calls");
ok("chưa đặt app_url thì cron không gọi đi đâu", noCall[0].n === 0);
await as("system", "update private.cron_config set app_url = 'https://demo.example.app/'");
await as("system", "select private.trigger_scoring_cron()");
const calls = await as<{ url: string; auth: string }>("system", "select url, headers->>'Authorization' as auth from net.calls");
ok(
  "có app_url thì cron gọi /api/cron/scoring kèm Bearer token",
  calls.length === 1 && calls[0].url === "https://demo.example.app/api/cron/scoring" && calls[0].auth === `Bearer ${cronToken}`,
);

// ───────── 9. File SQL kiểm tra dùng cho Supabase thật ─────────
console.log("\n9. supabase/tests/db_guards.sql");
await expectOk("db_guards.sql chạy hết không có dòng FAIL", () =>
  db.exec(readFileSync(join(process.cwd(), "supabase", "tests", "db_guards.sql"), "utf8")),
);

console.log(`\n${passed} PASS, ${failed} FAIL`);
process.exit(failed === 0 ? 0 : 1);
