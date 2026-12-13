import Link from "next/link";
import { requireUser } from "@/lib/auth/permissions";
import { HttpError } from "@/lib/api/errors";
import { getVersion, type CheckResultView } from "@/lib/services/assets";
import { describe, listAudit } from "@/lib/services/audit";
import { CHECK_LABEL, VERDICT_LABEL } from "@/lib/scoring";
import { AppHeader, Flash, Forbidden, buttonClass, inputClass } from "@/app/components/ui";
import { ScoreBar, StatusBadge, VerdictBadge } from "@/app/components/status";
import { Artwork, type Marker } from "@/app/components/artwork";
import { AutoRefresh } from "@/app/components/auto-refresh";
import { overrideAction, releaseAction, rescoreAction, reviewAction } from "@/app/workflow-actions";
import { formatDateTime, formatTime } from "@/lib/format";

/**
 * Version page = the review screen (8.2): artwork on the left, the three checks on the right.
 * The same page holds the checker's decision (8.3), the admin's release (9.2), rescore (7.2) and history (10.1).
 */
// Uploads and Rescore start scoring after the response (lib/jobs/kick.ts); a live model needs up to a minute.
export const maxDuration = 60;

export default async function VersionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);

  let data: Awaited<ReturnType<typeof getVersion>>;
  let history: Awaited<ReturnType<typeof listAudit>>;
  try {
    [data, history] = await Promise.all([getVersion(id), listAudit({ versionId: id, limit: 100 })]);
  } catch (e) {
    if (e instanceof HttpError && e.status === 403) {
      return (
        <>
          <AppHeader email={user.email} />
          <main className="mx-auto max-w-6xl px-4 py-8">
            <Forbidden />
          </main>
        </>
      );
    }
    throw e;
  }

  const { version: v, asset, campaign, job, checks, ai_overall, effective_overall, decisions, release, my_roles, is_uploader, uploader } = data;
  const isChecker = my_roles.includes("checker");
  const canReview = isChecker && !is_uploader && v.status === "in_review";
  const canRelease = my_roles.includes("admin") && v.status === "approved";
  const canRescore = (my_roles.includes("maker") || my_roles.includes("admin")) && v.status === "scoring_failed";
  const fileSrc = `/api/versions/${v.id}/file?redirect=1`;

  const markers: Marker[] = checks
    .filter((c) => c.bbox && (c.override?.verdict ?? c.verdict) !== "pass")
    .map((c) => ({
      label: `${c.rule_id ?? c.check_type}${c.page ? ` · p.${c.page}` : ""}`,
      bbox: c.bbox!,
      tone: (c.override?.verdict ?? c.verdict) === "fail" ? "fail" : "review",
    }));

  return (
    <>
      <AppHeader email={user.email} />
      <AutoRefresh active={v.status === "scoring"} />
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm">
              <Link href={`/campaigns/${campaign.id}`} className="text-brand hover:underline">
                {campaign.code}
              </Link>{" "}
              /{" "}
              <Link href={`/assets/${asset.id}`} className="text-brand hover:underline">
                {asset.name}
              </Link>
            </p>
            <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold">
              Version {v.version_no} <StatusBadge status={v.status} />
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Uploaded by {uploader.email} on {formatDateTime(v.created_at)} · {v.file_name} · sha256{" "}
              <span className="font-mono">{v.sha256.slice(0, 16)}…</span>
            </p>
          </div>
          <div className="text-right text-sm">
            <p className="text-slate-500">AI overall suggestion</p>
            <VerdictBadge verdict={ai_overall} />
            {effective_overall !== ai_overall && (
              <p className="mt-1">
                <VerdictBadge verdict={effective_overall} prefix="After overrides: " />
              </p>
            )}
          </div>
        </div>

        <Flash error={sp.error} ok={sp.ok} />

        {v.status === "scoring" && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800" role="status">
            AI is scoring: check {Math.min((job?.progress ?? 0) + 1, 3)} of 3
            {job && job.attempts > 1 && ` · attempt ${job.attempts} of ${job.max_attempts}`}
            {job?.status === "pending" && job.attempts > 0 && ` · next try at ${formatTime(job.next_run_at)}`}. This page updates
            itself.
          </div>
        )}
        {v.status === "scoring_failed" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm">
            <div>
              <p className="font-medium text-fail">AI scoring failed after {job?.attempts ?? 4} attempts.</p>
              <p className="text-slate-600">The version is not stuck: rescore it once the AI service is available again.</p>
            </div>
            {canRescore && (
              <form action={rescoreAction.bind(null, v.id)}>
                <button className={buttonClass}>Rescore</button>
              </form>
            )}
          </div>
        )}
        {release && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand/30 bg-brand/5 p-4 text-sm">
            <p>
              Released on {formatDateTime(release.released_at)} by {(release.by as unknown as { email: string } | null)?.email}.
              This version is locked. File hash: <span className="font-mono">{release.file_sha256.slice(0, 16)}…</span>
            </p>
            <a href={`/api/versions/${v.id}/print-file`} className={buttonClass}>
              Download print file
            </a>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Artwork src={fileSrc} mime={v.mime_type} markers={markers} />

          <div className="space-y-4">
            <p className="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">
              The AI only advises; the reviewer decides. A check can only fail with a verbatim quote from the rule, and the
              system has verified that quote against the source document.
            </p>
            {checks.some((c) => c.model_version === "mock-deterministic") && (
              <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                Demo scoring mode: these scores come from a fixed table for the sample assets, not from a live model call. The
                pipeline around them (queue, retries, quote verification, injection cap, review, audit) is the real one.
              </p>
            )}
            {checks.length === 0 && v.status !== "scoring" && <p className="text-sm text-slate-500">No scores yet.</p>}
            {checks.map((c) => (
              <CheckCard key={c.id} c={c} versionId={v.id} canOverride={canReview} />
            ))}

            {is_uploader && isChecker && v.status === "in_review" && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-review">
                You uploaded this version, so you cannot review it (maker–checker separation).
              </p>
            )}

            {canReview && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                <h2 className="font-medium">Decision</h2>
                {ai_overall === "fail" && (
                  <p className="text-sm text-review">The AI suggests Fail. If you still approve, override the relevant check with a reason first.</p>
                )}
                <form action={reviewAction.bind(null, v.id, "approve")} className="flex gap-2">
                  <input name="comment" placeholder="Note (optional)" className={inputClass} />
                  <button className="mt-1 shrink-0 rounded-md bg-pass px-4 py-2 text-sm font-medium text-white">Approve</button>
                </form>
                <form action={reviewAction.bind(null, v.id, "reject")} className="space-y-2">
                  <textarea name="comment" required rows={2} placeholder="Reason for rejection, the maker will read it (required)" className={inputClass} />
                  <button className="rounded-md bg-fail px-4 py-2 text-sm font-medium text-white">Reject</button>
                </form>
              </div>
            )}

            {canRelease && (
              <form action={releaseAction.bind(null, v.id)} className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
                <h2 className="font-medium">Release for print</h2>
                <p className="text-sm text-slate-500">
                  After release this version is locked, and the print vendor downloads exactly the file with hash{" "}
                  <span className="font-mono">{v.sha256.slice(0, 12)}…</span>.
                </p>
                <input name="note" placeholder="Note (e.g. sent to ABC Printing)" className={inputClass} />
                <button className={buttonClass}>Confirm release</button>
              </form>
            )}
          </div>
        </div>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-2">
            <h2 className="font-medium">Reviewer decisions</h2>
            {decisions.length === 0 ? (
              <p className="text-sm text-slate-500">None yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {decisions.map((d) => (
                  <li key={d.id} className="rounded-md border border-slate-200 bg-white px-3 py-2">
                    <span className="font-medium">{d.action === "approve" ? "Approve" : d.action === "reject" ? "Reject" : "Override"}</span>
                    {d.override_verdict && <> → {VERDICT_LABEL[d.override_verdict]}</>} · {d.reviewer} · {formatDateTime(d.created_at)}
                    {d.comment && <p className="mt-1 text-slate-600">{d.comment}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-2">
            <h2 className="font-medium">Version history</h2>
            <ol className="space-y-1 border-l-2 border-slate-200 pl-4 text-sm">
              {[...history].reverse().map((h) => (
                <li key={h.id}>
                  <span className="text-slate-400">{formatDateTime(h.at)}</span> · <span className="font-medium">{h.actor}</span>: {describe(h)}
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
    </>
  );
}

function CheckCard({ c, versionId, canOverride }: { c: CheckResultView; versionId: string; canOverride: boolean }) {
  return (
    <article className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{CHECK_LABEL[c.check_type]}</h3>
        <VerdictBadge verdict={c.verdict} prefix="AI: " />
      </header>
      <ScoreBar score={c.score} />
      <p className="text-sm">{c.reason}</p>

      {c.rule_id && (
        <div className="rounded-md bg-slate-50 p-2 text-sm">
          <p className="text-xs font-medium text-slate-500">
            {c.rule_id}
            {c.page ? ` · page ${c.page}` : ""}
            {c.quote && (c.quote_verified ? " · quote verified ✓" : " · quote NOT verified")}
          </p>
          {c.quote && <blockquote className="mt-1 border-l-2 border-brand pl-2 italic">“{c.quote}”</blockquote>}
        </div>
      )}
      {c.logos_found && c.logos_found.length > 0 && <p className="text-xs text-slate-500">Logos seen: {c.logos_found.join(", ")}</p>}
      {c.other_findings && c.other_findings.length > 0 && (
        <ul className="list-disc pl-5 text-xs text-slate-600">
          {c.other_findings.map((f, i) => (
            <li key={i}>
              <span className="font-medium">{f.rule_id}</span>: {f.reason}
            </li>
          ))}
        </ul>
      )}
      {c.injection_detected && (
        <p className="rounded bg-red-50 px-2 py-1 text-xs text-fail">The artwork contains text aimed at the AI or the reviewer. Scores are capped at 70.</p>
      )}
      {c.downgraded_reason && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-review">Adjusted by the system: {c.downgraded_reason}</p>}
      <p className="text-[11px] text-slate-400">
        Confidence {c.confidence != null ? Math.round(c.confidence * 100) + "%" : "—"} · {c.model_version} · prompt {c.prompt_version}
      </p>

      {c.override && (
        <div className="rounded-md border border-brand/30 bg-brand/5 p-2 text-sm">
          <p>
            <span className="font-medium">Checker override → {VERDICT_LABEL[c.override.verdict]}</span>
            {c.override.score != null && ` (${c.override.score})`} · {c.override.by}
          </p>
          <p className="text-slate-600">{c.override.comment}</p>
        </div>
      )}

      {canOverride && (
        <details className="text-sm">
          <summary className="cursor-pointer text-brand">Override this check</summary>
          <form action={overrideAction.bind(null, versionId, c.id)} className="mt-2 space-y-2">
            <div className="flex gap-2">
              <select name="override_verdict" defaultValue={c.verdict === "pass" ? "needs_review" : "pass"} className={inputClass}>
                <option value="pass">Pass</option>
                <option value="needs_review">Needs review</option>
                <option value="fail">Fail</option>
              </select>
              <input name="override_score" type="number" min={0} max={100} placeholder="Score (optional)" className={inputClass} />
            </div>
            <textarea name="comment" required rows={2} placeholder="Reason for the override (required, stored)" className={inputClass} />
            <button className="rounded-md border border-brand px-3 py-1.5 text-brand">Save override</button>
          </form>
        </details>
      )}
    </article>
  );
}
