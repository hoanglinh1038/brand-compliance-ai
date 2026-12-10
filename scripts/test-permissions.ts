/**
 * Thử phân quyền trên Supabase thật (công việc 11.2, kịch bản #9–#12, #14), sau khi đã chạy `npm run seed`.
 * Đăng nhập bằng từng tài khoản demo rồi gọi thẳng database bằng JWT của người đó (bỏ qua giao diện và API),
 * để chứng minh quyền được chặn ở tầng dưới cùng chứ không chỉ ẩn nút.
 *
 * Chạy:  npm run test:permissions
 * Không thay đổi dữ liệu: mọi lời gọi ở đây đều phải bị từ chối.
 */
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

config({ path: ".env.local" });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const password = process.env.SEED_PASSWORD!;
if (!url || !anon || !password) {
  console.error("Cần NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SEED_PASSWORD trong .env.local");
  process.exit(1);
}

let passed = 0;
let failed = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  cond ? passed++ : failed++;
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${name} ${cond ? "" : detail}`);
};

async function login(email: string): Promise<SupabaseClient> {
  const c = createClient(url, anon, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`không đăng nhập được ${email}: ${error.message}. Đã chạy npm run seed chưa?`);
  return c;
}

const maker = await login("maker@demo.local");
const checker = await login("checker@demo.local");
const outsider = await login("outsider@demo.local");

const { data: inReview } = await checker.from("asset_versions").select("id, uploaded_by").eq("status", "in_review").limit(1);
const { data: released } = await checker.from("asset_versions").select("id").eq("status", "released").limit(1);
const target = inReview?.[0]?.id;
if (!target || !released?.[0]) {
  console.error("Cần dữ liệu seed: một version in_review và một version released. Chạy npm run seed.");
  process.exit(1);
}

console.log("\nPhân quyền trên Supabase thật");
let r = await maker.rpc("submit_review", { p_version: target, p_action: "approve" });
ok("#9 maker gọi approve → bị từ chối (42501)", r.error?.code === "42501", JSON.stringify(r.error));

r = await checker.rpc("release_version", { p_version: target });
ok("#11 checker gọi release → bị từ chối (42501)", r.error?.code === "42501", JSON.stringify(r.error));

r = await outsider.rpc("submit_review", { p_version: target, p_action: "approve" });
ok("#12 người ngoài campaign gọi approve → bị từ chối", Boolean(r.error), JSON.stringify(r.error));

const seen = await outsider.from("asset_versions").select("id");
ok("#12 người ngoài không đọc được version nào", (seen.data ?? []).length === 0);

const files = await outsider.storage.from("assets").list();
ok("#12 người ngoài không liệt kê được file trong bucket", (files.data ?? []).length === 0);

r = await checker.rpc("submit_review", { p_version: released[0].id, p_action: "reject", p_comment: "x" });
ok("#5 review lại version đã release → bị từ chối", Boolean(r.error), JSON.stringify(r.error));

const upd = await checker.from("asset_versions").update({ status: "approved" }).eq("id", target).select();
ok("đổi trạng thái thẳng qua bảng (không qua RPC) → không dòng nào bị sửa", (upd.data ?? []).length === 0);

const before = await checker.from("audit_logs").select("id", { count: "exact", head: true });
await checker.from("audit_logs").delete().gte("id", 0);
await checker.from("audit_logs").update({ action: "tampered" }).gte("id", 0);
const after = await checker.from("audit_logs").select("id", { count: "exact", head: true });
const tampered = await checker.from("audit_logs").select("id").eq("action", "tampered");
ok("#14 người dùng không xoá hay sửa được audit log", before.count === after.count && (tampered.data ?? []).length === 0);

const claim = await maker.rpc("claim_scoring_job", { p_worker: "hacker" });
ok("người dùng không gọi được hàm của worker", Boolean(claim.error));

console.log(`\n${passed} PASS, ${failed} FAIL`);
process.exit(failed === 0 ? 0 : 1);
