/**
 * Hàng đợi chấm điểm (7.1, 7.2), dùng chung cho:
 *  - worker/index.ts: tiến trình chạy liên tục (khi chạy trên máy, hoặc khi dùng AI thật mất nhiều thời gian);
 *  - web app trên Vercel: chấm ngay sau upload (after()) và endpoint /api/cron/scoring mà Supabase gọi mỗi phút.
 *
 * Mỗi job: nhận bằng FOR UPDATE SKIP LOCKED → tải file → chấm 3 check → ghi check_results, version sang in_review.
 * Lỗi thì thử lại sau 10s, 30s, 90s; hết lượt thì version sang scoring_failed (có nút Rescore) và báo cho maker.
 * Không import "server-only" để worker (chạy bằng tsx) dùng được.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { scoreArtwork } from "@/lib/ai/scorer";
import { FatalScoringError, type ArtworkFile } from "@/lib/ai/provider";
import { PROMPT_VERSION } from "@/lib/ai/prompts";

const BACKOFF_SECONDS = [10, 30, 90];

export type Job = { id: string; version_id: string; attempts: number; max_attempts: number };
export type JobOutcome = "succeeded" | "retry" | "failed";

export async function processJob(db: SupabaseClient, job: Job): Promise<JobOutcome> {
  const started = Date.now();
  const { data: v, error } = await db
    .from("asset_versions")
    .select("id, campaign_id, file_path, file_name, mime_type, uploaded_by, version_no, status, asset:assets ( name )")
    .eq("id", job.version_id)
    .single();
  if (error) throw error;
  const assetName = (v.asset as unknown as { name: string }).name;

  try {
    if (v.status !== "scoring") throw new FatalScoringError(`version is ${v.status}, not scoring`);

    const [{ data: campaign }, { data: docs }, file] = await Promise.all([
      db.from("campaigns").select("allowed_logos").eq("id", v.campaign_id).single(),
      db
        .from("campaign_documents")
        .select("file_name, extracted_text")
        .eq("campaign_id", v.campaign_id)
        .eq("kind", "brand_guideline")
        .order("created_at"),
      db.storage.from("assets").download(v.file_path),
    ]);
    if (file.error) throw new Error(`could not download file: ${file.error.message}`);

    const artwork: ArtworkFile = {
      bytes: new Uint8Array(await file.data.arrayBuffer()),
      mime: v.mime_type as ArtworkFile["mime"],
      name: v.file_name,
    };
    const guidelineText = (docs ?? []).map((d) => `### ${d.file_name}\n${d.extracted_text ?? ""}`).join("\n\n") || null;

    const { results, overall } = await scoreArtwork(
      artwork,
      { allowedLogos: (campaign?.allowed_logos as string[]) ?? [], guidelineText },
      async (done) => {
        await db.from("scoring_jobs").update({ progress: done }).eq("id", job.id);
      },
    );

    const { error: insErr } = await db.from("check_results").insert(
      results.map((r) => ({
        version_id: v.id,
        job_id: job.id,
        check_type: r.check_type,
        score: r.score,
        verdict: r.verdict,
        reason: r.reason,
        rule_id: r.rule_id,
        quote: r.quote,
        quote_verified: r.quote_verified,
        page: r.page,
        bbox: r.bbox,
        confidence: r.confidence,
        logos_found: r.logos_found,
        other_findings: r.other_findings,
        injection_detected: r.injection_detected,
        downgraded_reason: r.downgraded_reason,
        model_version: r.model_version,
        prompt_version: r.prompt_version,
        input_tokens: r.input_tokens,
        output_tokens: r.output_tokens,
        latency_ms: r.latency_ms,
        raw_response: r.raw_response,
      })),
    );
    if (insErr) throw insErr;

    await db
      .from("scoring_jobs")
      .update({ status: "succeeded", progress: 3, finished_at: new Date().toISOString(), last_error: null })
      .eq("id", job.id);
    const { error: stErr } = await db.from("asset_versions").update({ status: "in_review" }).eq("id", v.id);
    if (stErr) throw stErr;
    await db.from("audit_logs").insert({
      action: "ai.scored",
      entity_type: "scoring_job",
      entity_id: job.id,
      campaign_id: v.campaign_id,
      version_id: v.id,
      details: {
        scores: Object.fromEntries(results.map((r) => [r.check_type, r.score])),
        verdicts: Object.fromEntries(results.map((r) => [r.check_type, r.verdict])),
        overall,
        model_version: results[0]?.model_version,
        prompt_version: PROMPT_VERSION,
        attempt: job.attempts,
        duration_ms: Date.now() - started,
      },
    });
    console.log(`[scoring] ✔ ${assetName} v${v.version_no}: ${results.map((r) => `${r.check_type}=${r.score}`).join(" ")} → ${overall}`);
    return "succeeded";
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    const fatal = e instanceof FatalScoringError;
    const canRetry = !fatal && job.attempts < job.max_attempts;

    if (canRetry) {
      const wait = BACKOFF_SECONDS[Math.min(job.attempts - 1, BACKOFF_SECONDS.length - 1)];
      await db
        .from("scoring_jobs")
        .update({
          status: "pending",
          locked_at: null,
          locked_by: null,
          last_error: msg,
          next_run_at: new Date(Date.now() + wait * 1000).toISOString(),
        })
        .eq("id", job.id);
      await db.from("audit_logs").insert({
        action: "ai.attempt_failed",
        entity_type: "scoring_job",
        entity_id: job.id,
        campaign_id: v.campaign_id,
        version_id: v.id,
        details: { attempt: job.attempts, max_attempts: job.max_attempts, error: msg, retry_in_seconds: wait },
      });
      console.warn(`[scoring] ⚠ attempt ${job.attempts}/${job.max_attempts} failed: ${msg}. Retrying in ${wait}s`);
      return "retry";
    }

    await db
      .from("scoring_jobs")
      .update({ status: "failed", last_error: msg, finished_at: new Date().toISOString() })
      .eq("id", job.id);
    if (v.status === "scoring") {
      await db.from("asset_versions").update({ status: "scoring_failed" }).eq("id", v.id);
      await db.from("notifications").insert({
        user_id: v.uploaded_by,
        campaign_id: v.campaign_id,
        version_id: v.id,
        type: "scoring_failed",
        message: `AI could not score version ${v.version_no} of "${assetName}". Use Rescore once the service is back.`,
      });
    }
    await db.from("audit_logs").insert({
      action: "ai.failed",
      entity_type: "scoring_job",
      entity_id: job.id,
      campaign_id: v.campaign_id,
      version_id: v.id,
      details: { attempts: job.attempts, error: msg, fatal },
    });
    console.error(`[scoring] ✖ failed after ${job.attempts} attempts: ${msg}`);
    return "failed";
  }
}

/**
 * Dọn job treo rồi xử lý các job đến hạn cho tới khi hết job hoặc hết thời gian.
 * Dừng sớm trước deadline để hàm serverless không bị cắt giữa chừng (nếu bị cắt, reap_stuck_jobs vẫn cứu được).
 */
export async function drainQueue(
  db: SupabaseClient,
  workerId: string,
  opts: { deadlineMs: number; maxJobs?: number },
): Promise<{ reaped: number; processed: number }> {
  const stopAt = Date.now() + opts.deadlineMs;
  const { data: reaped } = await db.rpc("reap_stuck_jobs");
  let processed = 0;

  while (Date.now() < stopAt && processed < (opts.maxJobs ?? Infinity)) {
    const { data: jobs, error } = await db.rpc("claim_scoring_job", { p_worker: workerId });
    if (error) throw error;
    const job = (jobs as Job[] | null)?.[0];
    if (!job) break;
    await processJob(db, job);
    processed++;
  }
  return { reaped: (reaped as number | null) ?? 0, processed };
}
