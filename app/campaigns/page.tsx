import Link from "next/link";
import { requireUser } from "@/lib/auth/permissions";
import { isOrgAdmin, listMyCampaigns } from "@/lib/services/campaigns";
import { AppHeader, Flash, RoleBadges, buttonClass } from "@/app/components/ui";
import { formatDate } from "@/lib/format";

export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const [campaigns, canCreate, sp] = await Promise.all([listMyCampaigns(), isOrgAdmin(), searchParams]);

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-8">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">Your campaigns</h1>
          {canCreate && (
            <Link href="/campaigns/new" className={buttonClass}>
              New campaign
            </Link>
          )}
        </div>
        <Flash error={sp.error} ok={sp.ok} />

        {campaigns.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
            You are not in any campaign yet. Ask a campaign admin to add you.
          </p>
        ) : (
          <table className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
            <thead className="bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Code</th>
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-4 py-2 font-medium">Deadline</th>
                <th className="px-4 py-2 font-medium">Your roles</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {campaigns.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-mono">{c.code}</td>
                  <td className="px-4 py-2">
                    <Link href={`/campaigns/${c.id}`} className="font-medium text-brand hover:underline">
                      {c.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{formatDate(c.deadline)}</td>
                  <td className="px-4 py-2">
                    <RoleBadges roles={c.my_roles} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
    </>
  );
}
