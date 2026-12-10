import Link from "next/link";
import { requireUser } from "@/lib/auth/permissions";
import { HttpError } from "@/lib/api/errors";
import { getCampaign } from "@/lib/services/campaigns";
import { listDocuments } from "@/lib/services/documents";
import { AppHeader, Flash, Forbidden, RoleBadges, STATUS_LABEL, buttonClass, inputClass } from "@/app/components/ui";
import { updateCampaignAction, uploadGuidelineAction } from "../actions";
import { uploadAssetAction } from "@/app/workflow-actions";
import { listAssets } from "@/lib/services/assets";
import { overrideRates } from "@/lib/services/review";
import { StatusBadge } from "@/app/components/status";
import { CHECK_LABEL, type CheckType } from "@/lib/scoring";
import { formatDate, formatNumber } from "@/lib/format";

const KIND_LABEL: Record<string, string> = { brand_guideline: "Brand guideline", regulation: "Regulation", other: "Other" };
const STATUS_ORDER = ["scoring", "scoring_failed", "in_review", "approved", "rejected", "released"];

export default async function CampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);

  let data: Awaited<ReturnType<typeof getCampaign>>;
  let docs: Awaited<ReturnType<typeof listDocuments>>;
  let assets: Awaited<ReturnType<typeof listAssets>>;
  let rates: Awaited<ReturnType<typeof overrideRates>>;
  try {
    [data, docs, assets, rates] = await Promise.all([getCampaign(id), listDocuments(id), listAssets(id), overrideRates(id)]);
  } catch (e) {
    if (e instanceof HttpError && e.status === 403) {
      return (
        <>
          <AppHeader email={user.email} />
          <main className="mx-auto max-w-5xl px-4 py-8">
            <Forbidden message="You are not a member of this campaign." />
          </main>
        </>
      );
    }
    throw e;
  }

  const { campaign: c, my_roles, counts_by_status } = data;
  const isAdmin = my_roles.includes("admin");
  const isMaker = my_roles.includes("maker");
  const uploadAsset = uploadAssetAction.bind(null, id);
  const update = updateCampaignAction.bind(null, id);
  const upload = uploadGuidelineAction.bind(null, id);

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-sm text-slate-500">{c.code}</p>
            <h1 className="text-2xl font-semibold">{c.name}</h1>
            <p className="mt-1 text-sm text-slate-500">Deadline: {formatDate(c.deadline, "not set")}</p>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-slate-500">Your roles:</span>
            <RoleBadges roles={my_roles} />
            <Link href={`/campaigns/${id}/members`} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50">
              Members
            </Link>
          </div>
        </div>

        <Flash error={sp.error} ok={sp.ok} />

        {/* Progress at a glance: versions by status */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {STATUS_ORDER.map((s) => (
            <div key={s} className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">{STATUS_LABEL[s]}</p>
              <p className="text-2xl font-semibold">{counts_by_status[s] ?? 0}</p>
            </div>
          ))}
        </section>

        {c.description && <p className="text-sm text-slate-700">{c.description}</p>}

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Assets</h2>
            <Link href={`/audit?campaign_id=${id}`} className="text-sm text-brand hover:underline">
              Campaign decision history
            </Link>
          </div>
          {assets.length === 0 ? (
            <p className="text-sm text-slate-500">No assets yet.</p>
          ) : (
            <table className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
              <thead className="bg-slate-50 text-left text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Latest version</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Versions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assets.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2">
                      <Link href={`/assets/${a.id}`} className="font-medium text-brand hover:underline">
                        {a.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2">
                      {a.latest ? (
                        <Link href={`/versions/${a.latest.id}`} className="hover:underline">
                          v{a.latest.version_no}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-2">{a.latest && <StatusBadge status={a.latest.status} />}</td>
                    <td className="px-4 py-2">{a.version_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {isMaker && (
            <form action={uploadAsset} className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
              <label className="min-w-56 flex-1 text-sm font-medium">
                Asset name
                <input name="name" required maxLength={200} placeholder="Q4 savings banner" className={inputClass} />
              </label>
              <label className="text-sm font-medium">
                PNG, JPG or PDF file (max 20 MB)
                <input name="file" type="file" accept="image/png,image/jpeg,application/pdf" required className="mt-1 block text-sm" />
              </label>
              <button className={buttonClass}>Upload</button>
            </form>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="font-medium">Checker override rate</h2>
          <p className="text-sm text-slate-500">
            Share of checks on fully reviewed versions where the checker overrode the AI. A rate near zero can mean checkers
            trust the AI too much.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(rates) as CheckType[]).map((k) => (
              <div key={k} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                <p className="text-slate-500">{CHECK_LABEL[k]}</p>
                <p className="text-xl font-semibold">
                  {rates[k].reviewed ? `${Math.round((rates[k].overridden / rates[k].reviewed) * 100)}%` : "—"}
                </p>
                <p className="text-xs text-slate-400">
                  {rates[k].overridden}/{rates[k].reviewed} checks
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="font-medium">Guideline documents</h2>
          <p className="text-sm text-slate-500">Check 02 reads the brand rules from these documents.</p>
          {docs.length === 0 ? (
            <p className="text-sm text-slate-500">No documents yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
              {docs.map((d) => (
                <li key={d.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
                  <span>
                    <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs">{KIND_LABEL[d.kind]}</span>
                    {d.file_name}
                  </span>
                  <span className="text-slate-500">
                    {formatNumber(d.chars)} characters · sha256 {d.sha256.slice(0, 10)}… · {formatDate(d.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {isAdmin && (
            <form action={upload} className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
              <label className="text-sm font-medium">
                PDF file (max 20 MB)
                <input name="file" type="file" accept="application/pdf" required className="mt-1 block text-sm" />
              </label>
              <label className="text-sm font-medium">
                Type
                <select name="kind" defaultValue="brand_guideline" className={inputClass}>
                  <option value="brand_guideline">Brand guideline</option>
                  <option value="regulation">Regulation</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <button className={buttonClass}>Attach document</button>
            </form>
          )}
        </section>

        {isAdmin && (
          <section className="space-y-3">
            <h2 className="font-medium">Edit campaign</h2>
            <form action={update} className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Name
                <input name="name" defaultValue={c.name} required className={inputClass} />
              </label>
              <label className="text-sm font-medium">
                Deadline
                <input name="deadline" type="date" defaultValue={c.deadline ?? ""} className={inputClass} />
              </label>
              <label className="text-sm font-medium sm:col-span-2">
                Description
                <textarea name="description" rows={2} defaultValue={c.description ?? ""} className={inputClass} />
              </label>
              <label className="text-sm font-medium sm:col-span-2">
                Partner logos allowed in this campaign (comma separated)
                <input
                  name="allowed_logos"
                  defaultValue={(c.allowed_logos as string[]).join(", ")}
                  placeholder="Visa, Melbourne Food and Wine Festival"
                  className={inputClass}
                />
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  Check 01 treats these logos as allowed for this campaign (see rules/logo_rules.json).
                </span>
              </label>
              <div className="sm:col-span-2">
                <button className={buttonClass}>Save</button>
              </div>
            </form>
          </section>
        )}
      </main>
    </>
  );
}
