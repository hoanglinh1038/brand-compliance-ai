import Link from "next/link";
import { requireUser } from "@/lib/auth/permissions";
import { listReleaseQueue } from "@/lib/services/release";
import { AppHeader } from "@/app/components/ui";
import { formatDate, formatDateTime } from "@/lib/format";

/** 9.1 The admin's release queue. */
export default async function ReleaseQueuePage() {
  const user = await requireUser();
  const items = await listReleaseQueue();

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-8">
        <div>
          <h1 className="text-xl font-semibold">Release queue</h1>
          <p className="text-sm text-slate-500">Versions a checker has approved, in campaigns where you are an Admin.</p>
        </div>
        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">Nothing is waiting for release.</p>
        ) : (
          <table className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
            <thead className="bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Asset</th>
                <th className="px-4 py-2 font-medium">Campaign</th>
                <th className="px-4 py-2 font-medium">Deadline</th>
                <th className="px-4 py-2 font-medium">Approved by</th>
                <th className="px-4 py-2 font-medium">Approved on</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i) => (
                <tr key={i.version_id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <Link href={`/versions/${i.version_id}`} className="font-medium text-brand hover:underline">
                      {i.asset_name} · v{i.version_no}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{i.campaign.code}</td>
                  <td className="px-4 py-2">{formatDate(i.campaign.deadline)}</td>
                  <td className="px-4 py-2">{i.approved_by}</td>
                  <td className="px-4 py-2">{formatDateTime(i.approved_at, "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
    </>
  );
}
