import Link from "next/link";
import { requireUser } from "@/lib/auth/permissions";
import { listReviewQueue } from "@/lib/services/review";
import { AppHeader } from "@/app/components/ui";
import { VerdictBadge } from "@/app/components/status";
import { formatDate } from "@/lib/format";

/** 8.1 The checker's review queue. */
export default async function ReviewQueuePage() {
  const user = await requireUser();
  const items = await listReviewQueue();

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-8">
        <div>
          <h1 className="text-xl font-semibold">Review queue</h1>
          <p className="text-sm text-slate-500">
            Versions in campaigns where you are a Checker. Nearest deadline first; versions with a “Needs review” check are
            flagged. Versions you uploaded yourself are not listed.
          </p>
        </div>
        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">Nothing is waiting for your review.</p>
        ) : (
          <table className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
            <thead className="bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Asset</th>
                <th className="px-4 py-2 font-medium">Campaign</th>
                <th className="px-4 py-2 font-medium">Deadline</th>
                <th className="px-4 py-2 font-medium">AI suggestion</th>
                <th className="px-4 py-2 font-medium">Maker</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i) => (
                <tr key={i.version_id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <Link href={`/versions/${i.version_id}`} className="font-medium text-brand hover:underline">
                      {i.asset_name} · v{i.version_no}
                    </Link>
                    {i.has_needs_review && <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-review">needs review</span>}
                  </td>
                  <td className="px-4 py-2">{i.campaign.code}</td>
                  <td className="px-4 py-2">{formatDate(i.campaign.deadline)}</td>
                  <td className="px-4 py-2">
                    <VerdictBadge verdict={i.ai_overall} />
                  </td>
                  <td className="px-4 py-2">{i.uploaded_by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
    </>
  );
}
