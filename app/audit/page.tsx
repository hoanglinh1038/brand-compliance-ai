import Link from "next/link";
import { requireUser } from "@/lib/auth/permissions";
import { HttpError } from "@/lib/api/errors";
import { describe, listAudit } from "@/lib/services/audit";
import { listMyCampaigns } from "@/lib/services/campaigns";
import { AppHeader, Forbidden } from "@/app/components/ui";
import { formatDateTime } from "@/lib/format";

const ICON: Record<string, string> = {
  "version.uploaded": "⬆",
  "ai.scored": "🤖",
  "ai.attempt_failed": "⚠",
  "ai.failed": "✖",
  "review.approve": "✔",
  "review.reject": "✖",
  "review.override": "✎",
  "version.released": "🚀",
  "member.invited": "✉",
};

/** 10.1 Decision history. Append-only (enforced by a database trigger). Filter by campaign. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<{ campaign_id?: string; before?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const campaigns = await listMyCampaigns();

  let rows: Awaited<ReturnType<typeof listAudit>>;
  try {
    rows = await listAudit({ campaignId: sp.campaign_id || undefined, before: sp.before ? Number(sp.before) : undefined, limit: 100 });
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

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Decision history</h1>
            <p className="text-sm text-slate-500">Entries can only be added. No one can edit or delete them, admins included.</p>
          </div>
          <form className="flex items-end gap-2 text-sm">
            <select name="campaign_id" defaultValue={sp.campaign_id ?? ""} className="rounded-md border border-slate-300 px-2 py-1.5">
              <option value="">All my campaigns</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
            <button className="rounded-md border border-slate-300 px-3 py-1.5">Filter</button>
          </form>
        </div>

        {rows.length === 0 ? (
          <p className="text-sm text-slate-500">No events yet.</p>
        ) : (
          <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
            {rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[9rem_1.5rem_1fr] gap-2 px-4 py-2 sm:grid-cols-[11rem_1.5rem_12rem_1fr]">
                <time className="text-slate-500">{formatDateTime(r.at)}</time>
                <span aria-hidden>{ICON[r.action] ?? "•"}</span>
                <span className="hidden truncate font-medium sm:block">{r.actor}</span>
                <span>
                  <span className="sm:hidden font-medium">{r.actor}: </span>
                  {describe(r)}
                  {r.version && (
                    <>
                      {" · "}
                      <Link href={`/versions/${r.version.id}`} className="text-brand hover:underline">
                        {r.version.asset} v{r.version.version_no}
                      </Link>
                    </>
                  )}
                  {!sp.campaign_id && r.campaign && <span className="text-slate-400"> · {r.campaign.code}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}

        {rows.length === 100 && (
          <Link
            href={`/audit?${new URLSearchParams({ ...(sp.campaign_id ? { campaign_id: sp.campaign_id } : {}), before: String(rows.at(-1)!.id) })}`}
            className="text-sm text-brand hover:underline"
          >
            Older entries →
          </Link>
        )}
      </main>
    </>
  );
}
