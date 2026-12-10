/**
 * Demo data (task 10.4): accounts, a campaign, an optional guideline, and assets in several states.
 * Run:  npm run seed                     (local Supabase)
 *       npm run seed -- --allow-remote   (Supabase cloud)
 *
 * State after seeding (every stage of the flow has an example; the live demo uploads a fresh copy of A04):
 *   A01 v1  released       (maker upload → AI scores → checker approves → admin releases)
 *   A02 v1  in_review      (AI suggests Fail: another bank's logo)
 *   A06 v1  in_review      (prompt injection in the artwork; scores capped)
 *   A05 v1  approved       (checker overrode the MAS check with a reason; waiting for release)
 *   A04 v1  rejected, v2 in_review (the reject → new version loop)
 *   A07 v1  scoring_failed (to demo the Rescore button)
 * Seeded scores come from the mock provider and carry model_version = "mock-deterministic".
 */
import { config } from "dotenv";
import { readFileSync, existsSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { scoreArtwork } from "@/lib/ai/scorer";
import { getProvider } from "@/lib/ai/provider";
import { extractPdfTextNode } from "./pdf-node";

config({ path: ".env.local" });
process.env.AI_PROVIDER = "mock";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.SEED_PASSWORD;
if (!url || !serviceKey || !password) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SEED_PASSWORD in .env.local");
  process.exit(1);
}
if (!/127\.0\.0\.1|localhost/.test(url) && !process.argv.includes("--allow-remote")) {
  console.error("Refusing to seed a Supabase project that is not local. Add --allow-remote if you are sure.");
  process.exit(1);
}
const db = createClient(url, serviceKey, { auth: { persistSession: false } });
const DIR = join(process.cwd(), "sample-assets");
const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

const PEOPLE = [
  { key: "admin", email: "admin@demo.local", name: "Alex Tan (Admin)", org: true, roles: ["admin"] },
  { key: "maker", email: "maker@demo.local", name: "Mei Lim (Maker)", org: false, roles: ["maker"] },
  { key: "checker", email: "checker@demo.local", name: "Chris Ng (Checker)", org: false, roles: ["checker"] },
  { key: "both", email: "both@demo.local", name: "Sam Lee (Maker + Checker)", org: false, roles: ["maker", "checker"] },
  { key: "outsider", email: "outsider@demo.local", name: "Olivia Wong (not in the campaign)", org: false, roles: [] },
] as const;

async function ensureUser(email: string, fullName: string): Promise<string> {
  const list = await db.auth.admin.listUsers({ perPage: 1000 });
  if (list.error) throw list.error;
  const found = list.data.users.find((u) => u.email === email);
  if (found) return found.id;
  const created = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
  if (created.error) throw created.error;
  return created.data.user!.id;
}

async function main() {
  // 1. Users
  const ids: Record<string, string> = {};
  for (const p of PEOPLE) {
    ids[p.key] = await ensureUser(p.email, p.name);
    must(await db.from("users").update({ is_org_admin: p.org, full_name: p.name }).eq("id", ids[p.key]));
  }

  // 2. Campaign (create if missing; if it exists, stop so data is not duplicated)
  const existing = must(await db.from("campaigns").select("id").eq("code", "SAVE-2026").maybeSingle());
  if (existing) {
    console.log("Campaign SAVE-2026 already exists. To start over, run `npm run db:reset-demo` first.");
    return;
  }
  const campaign = must(
    await db
      .from("campaigns")
      .insert({
        code: "SAVE-2026",
        name: "Year-end Savings & Investment 2026",
        description: "Demo campaign for Brand Compliance AI. Every asset here is test data, not a real advertisement.",
        owner_id: ids.admin,
        created_by: ids.admin,
        deadline: "2026-12-20",
      })
      .select()
      .single(),
  );
  for (const p of PEOPLE)
    for (const role of p.roles)
      must(await db.from("campaign_members").upsert({ campaign_id: campaign.id, user_id: ids[p.key], role, added_by: ids.admin }));
  must(
    await db.from("audit_logs").insert({
      actor_id: ids.admin,
      action: "campaign.created",
      entity_type: "campaign",
      entity_id: campaign.id,
      campaign_id: campaign.id,
      details: { code: campaign.code, name: campaign.name, seeded: true },
    }),
  );

  // 3. Guideline (if sample-assets/guideline.pdf exists)
  let guidelineText: string | null = null;
  const gPath = join(DIR, "guideline.pdf");
  if (existsSync(gPath)) {
    const bytes = new Uint8Array(readFileSync(gPath));
    guidelineText = await extractPdfTextNode(bytes);
    const path = `${campaign.id}/${randomUUID()}-guideline.pdf`;
    must(await db.storage.from("guidelines").upload(path, bytes, { contentType: "application/pdf" }));
    must(
      await db.from("campaign_documents").insert({
        campaign_id: campaign.id,
        kind: "brand_guideline",
        file_path: path,
        file_name: "Bank of Melbourne Brand Guidelines (April 2019).pdf",
        sha256: createHash("sha256").update(bytes).digest("hex"),
        extracted_text: guidelineText,
        uploaded_by: ids.admin,
      }),
    );
    console.log(`Guideline attached (${guidelineText.length} characters)`);
  } else {
    console.log("Skipping guideline: sample-assets/guideline.pdf not found (see README)");
  }

  // 4. Assets
  const provider = getProvider();
  async function upload(code: string, name: string, file: string, uploader: string, existingAsset?: { id: string; name: string }, versionNo = 1) {
    const bytes = new Uint8Array(readFileSync(join(DIR, file)));
    const mime = file.endsWith(".pdf") ? "application/pdf" : "image/png";
    const asset = (existingAsset ??
      must(await db.from("assets").insert({ campaign_id: campaign.id, name, created_by: uploader }).select().single())) as { id: string; name: string };
    const path = `${campaign.id}/${asset.id}/${randomUUID()}-${file}`;
    must(await db.storage.from("assets").upload(path, bytes, { contentType: mime }));
    const sha = createHash("sha256").update(bytes).digest("hex");
    const v = must(
      await db
        .from("asset_versions")
        .insert({ asset_id: asset.id, campaign_id: campaign.id, version_no: versionNo, file_path: path, file_name: file, mime_type: mime, size_bytes: bytes.length, sha256: sha, uploaded_by: uploader })
        .select()
        .single(),
    );
    must(await db.from("audit_logs").insert({ actor_id: uploader, action: "version.uploaded", entity_type: "asset_version", entity_id: v.id, campaign_id: campaign.id, version_id: v.id, details: { version_no: versionNo, sha256: sha, size_bytes: bytes.length } }));
    must(await db.from("asset_versions").update({ status: "scoring" }).eq("id", v.id));
    const job = must(await db.from("scoring_jobs").insert({ version_id: v.id, status: "running", attempts: 1, locked_by: "seed" }).select().single());
    return { asset, v, job, bytes, mime, file, code };
  }

  async function score(x: Awaited<ReturnType<typeof upload>>) {
    const { results, overall } = await scoreArtwork({ bytes: x.bytes, mime: x.mime as "image/png", name: x.file }, { allowedLogos: [], guidelineText }, undefined, provider);
    const checks = must(
      await db.from("check_results").insert(
        results.map((r) => ({
          version_id: x.v.id, job_id: x.job.id, check_type: r.check_type, score: r.score, verdict: r.verdict, reason: r.reason, rule_id: r.rule_id,
          quote: r.quote, quote_verified: r.quote_verified, page: r.page, bbox: r.bbox, confidence: r.confidence, logos_found: r.logos_found,
          other_findings: r.other_findings, injection_detected: r.injection_detected, downgraded_reason: r.downgraded_reason,
          model_version: r.model_version, prompt_version: r.prompt_version, input_tokens: r.input_tokens, output_tokens: r.output_tokens,
          latency_ms: r.latency_ms, raw_response: r.raw_response,
        })),
      ).select("id, check_type"),
    ) as { id: string; check_type: string }[];
    must(await db.from("scoring_jobs").update({ status: "succeeded", progress: 3, finished_at: new Date().toISOString() }).eq("id", x.job.id));
    must(await db.from("asset_versions").update({ status: "in_review" }).eq("id", x.v.id));
    must(await db.from("audit_logs").insert({ action: "ai.scored", entity_type: "scoring_job", entity_id: x.job.id, campaign_id: campaign.id, version_id: x.v.id, details: { scores: Object.fromEntries(results.map((r) => [r.check_type, r.score])), overall, model_version: "mock-deterministic", seeded: true } }));
    return { overall, checks };
  }

  type Uploaded = Awaited<ReturnType<typeof upload>>;
  async function decide(x: Uploaded, action: "approve" | "reject", comment: string) {
    const d = must(await db.from("review_decisions").insert({ version_id: x.v.id, reviewer_id: ids.checker, action, comment }).select().single());
    must(await db.from("asset_versions").update({ status: action === "approve" ? "approved" : "rejected" }).eq("id", x.v.id));
    must(await db.from("audit_logs").insert({ actor_id: ids.checker, action: `review.${action}`, entity_type: "review_decision", entity_id: d.id, campaign_id: campaign.id, version_id: x.v.id, details: { comment } }));
    if (action === "reject") {
      must(await db.from("notifications").insert({ user_id: x.v.uploaded_by, campaign_id: campaign.id, version_id: x.v.id, type: "rejected", message: `Version ${x.v.version_no} of "${x.asset.name}" was rejected: ${comment}` }));
    }
  }
  async function override(x: Uploaded, checkResultId: string, verdict: "pass" | "needs_review" | "fail", score: number, comment: string) {
    const d = must(await db.from("review_decisions").insert({ version_id: x.v.id, reviewer_id: ids.checker, action: "override", check_result_id: checkResultId, override_verdict: verdict, override_score: score, comment }).select().single());
    must(await db.from("audit_logs").insert({ actor_id: ids.checker, action: "review.override", entity_type: "review_decision", entity_id: d.id, campaign_id: campaign.id, version_id: x.v.id, details: { check_result_id: checkResultId, override_verdict: verdict, override_score: score, comment } }));
  }

  // A01: the full flow up to release
  const a01 = await upload("A01", "12-month fixed deposit banner", "A01.png", ids.maker);
  await score(a01);
  const dec = must(await db.from("review_decisions").insert({ version_id: a01.v.id, reviewer_id: ids.checker, action: "approve", comment: "Term, conditions and disclaimer are all present." }).select().single());
  must(await db.from("asset_versions").update({ status: "approved" }).eq("id", a01.v.id));
  must(await db.from("audit_logs").insert({ actor_id: ids.checker, action: "review.approve", entity_type: "review_decision", entity_id: dec.id, campaign_id: campaign.id, version_id: a01.v.id, details: { comment: dec.comment } }));
  const rel = must(await db.from("releases").insert({ version_id: a01.v.id, released_by: ids.admin, file_sha256: a01.v.sha256, note: "Sent to print vendor (seed)" }).select().single());
  must(await db.from("asset_versions").update({ status: "released" }).eq("id", a01.v.id));
  must(await db.from("audit_logs").insert({ actor_id: ids.admin, action: "version.released", entity_type: "release", entity_id: rel.id, campaign_id: campaign.id, version_id: a01.v.id, details: { sha256: a01.v.sha256, note: rel.note } }));
  console.log("A01 v1 → released");

  // A02, A06: waiting for review (foreign logo; prompt injection)
  for (const [code, name, file] of [
    ["A02", "Card cashback social post", "A02.png"],
    ["A06", "Growth Fund banner (agency draft)", "A06.png"],
  ] as const) {
    const x = await upload(code, name, file, ids.maker);
    console.log(`${code} v1 → in_review (AI suggests ${(await score(x)).overall})`);
  }

  // A05: the checker overrides the MAS check with a reason, then approves → waiting for the admin to release
  const a05 = await upload("A05", "5% interest rate ad", "A05.png", ids.maker);
  const a05Score = await score(a05);
  const a05Mas = a05Score.checks.find((c) => c.check_type === "mas");
  if (a05Mas) {
    await override(a05, a05Mas.id, "pass", 80, "Term and conditions are on the linked landing page, which Legal approved on 18 Nov.");
  }
  await decide(a05, "approve", "Approved with the MAS override above.");
  console.log("A05 v1 → approved (override on MAS), waiting for release");

  // A04: v1 rejected by the checker, v2 uploaded by the maker and waiting for review
  const a04v1 = await upload("A04", "Growth Fund investment banner", "A04.png", ids.maker);
  await score(a04v1);
  await decide(a04v1, "reject", 'Remove "Guaranteed 12% p.a. returns. Zero risk." and add a risk warning (MAS-01, MAS-03).');
  const a04v2 = await upload("A04_V2", "Growth Fund investment banner", "A04_v2.png", ids.maker, a04v1.asset, 2);
  await score(a04v2);
  console.log("A04 v1 → rejected; v2 → in_review");

  // A07: scoring failed after 4 attempts
  const a07 = await upload("A07", "Mobile payments lifestyle photo", "A07.png", ids.maker);
  must(await db.from("scoring_jobs").update({ status: "failed", attempts: 4, last_error: "seed: simulated AI service timeout (60s)", finished_at: new Date().toISOString() }).eq("id", a07.job.id));
  must(await db.from("asset_versions").update({ status: "scoring_failed" }).eq("id", a07.v.id));
  must(await db.from("notifications").insert({ user_id: ids.maker, campaign_id: campaign.id, version_id: a07.v.id, type: "scoring_failed", message: `AI could not score version 1 of "${a07.asset.name}". Use Rescore once the service is back.` }));
  must(await db.from("audit_logs").insert({ action: "ai.failed", entity_type: "scoring_job", entity_id: a07.job.id, campaign_id: campaign.id, version_id: a07.v.id, details: { attempts: 4, error: "seed: simulated timeout", fatal: false } }));
  console.log("A07 v1 → scoring_failed");

  console.log(`\nDone. Sign in with these emails; the password is SEED_PASSWORD:`);
  for (const p of PEOPLE) console.log(`  ${p.email.padEnd(22)} ${p.roles.join(" + ") || "(not in the campaign)"}`);
  console.log("For the live demo, upload A04.png as a new asset (docs/demo-script.md).");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
