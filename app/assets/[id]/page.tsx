import Link from "next/link";
import { requireUser } from "@/lib/auth/permissions";
import { HttpError } from "@/lib/api/errors";
import { getAsset } from "@/lib/services/assets";
import { AppHeader, Flash, Forbidden, buttonClass } from "@/app/components/ui";
import { StatusBadge, VerdictBadge } from "@/app/components/status";
import { uploadVersionAction } from "@/app/workflow-actions";
import { formatDateTime } from "@/lib/format";

/** 6.4 Version history and side-by-side compare; 8.5 the maker sees the rejection comment and uploads a fix. */
export default async function AssetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string; a?: string; b?: string }>;
}) {
  const user = await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);

  let data: Awaited<ReturnType<typeof getAsset>>;
  try {
    data = await getAsset(id);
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

  const { asset, campaign, versions, my_roles } = data;
  const latest = versions[0];
  const canUpload = my_roles.includes("maker") && latest?.status !== "released";
  const upload = uploadVersionAction.bind(null, id);

  // Compare: the two latest versions by default
  const a = versions.find((v) => v.id === sp.a) ?? versions[1];
  const b = versions.find((v) => v.id === sp.b) ?? versions[0];

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div>
          <Link href={`/campaigns/${campaign.id}`} className="text-sm text-brand hover:underline">
            ← {campaign.code} · {campaign.name}
          </Link>
          <h1 className="mt-1 text-2xl font-semibold">{asset.name}</h1>
        </div>
        <Flash error={sp.error} ok={sp.ok} />

        {latest?.status === "rejected" && latest.reject_comment && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm">
            <p className="font-medium text-fail">Version {latest.version_no} was rejected</p>
            <p className="mt-1 whitespace-pre-wrap">{latest.reject_comment}</p>
            {my_roles.includes("maker") && (
              <p className="mt-2 text-slate-600">Fix the artwork and upload a new version below. The rejected version is kept as it is.</p>
            )}
          </div>
        )}

        <section className="space-y-3">
          <h2 className="font-medium">Versions</h2>
          <table className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
            <thead className="bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Version</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">AI suggestion</th>
                <th className="px-4 py-2 font-medium">Uploaded by</th>
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="px-4 py-2 font-medium">File</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {versions.map((v) => (
                <tr key={v.id} className="align-top hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <Link href={`/versions/${v.id}`} className="font-medium text-brand hover:underline">
                      v{v.version_no}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    <StatusBadge status={v.status} />
                    {v.reject_comment && <p className="mt-1 max-w-xs text-xs text-slate-500">“{v.reject_comment}”</p>}
                  </td>
                  <td className="px-4 py-2">
                    <VerdictBadge verdict={v.overall} />
                  </td>
                  <td className="px-4 py-2">{v.uploaded_by.email}</td>
                  <td className="px-4 py-2">{formatDateTime(v.created_at)}</td>
                  <td className="px-4 py-2 text-xs text-slate-500">
                    {v.file_name}
                    <br />
                    {(v.size_bytes / 1024).toFixed(0)} KB · {v.sha256.slice(0, 10)}…
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {canUpload && (
          <form action={upload} className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
            <label className="text-sm font-medium">
              Upload version {(latest?.version_no ?? 0) + 1}
              <input name="file" type="file" accept="image/png,image/jpeg,application/pdf" required className="mt-1 block text-sm" />
            </label>
            <button className={buttonClass}>Upload new version</button>
          </form>
        )}

        {versions.length >= 2 && a && b && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="font-medium">Compare two versions</h2>
              <form className="flex items-end gap-2 text-sm">
                <select name="a" defaultValue={a.id} className="rounded-md border border-slate-300 px-2 py-1">
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.version_no}
                    </option>
                  ))}
                </select>
                <span>and</span>
                <select name="b" defaultValue={b.id} className="rounded-md border border-slate-300 px-2 py-1">
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.version_no}
                    </option>
                  ))}
                </select>
                <button className="rounded-md border border-slate-300 px-3 py-1">Show</button>
              </form>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {[a, b].map((v) => (
                <figure key={v.id} className="space-y-2">
                  <figcaption className="flex items-center gap-2 text-sm">
                    <span className="font-medium">v{v.version_no}</span>
                    <StatusBadge status={v.status} />
                  </figcaption>
                  {v.mime_type === "application/pdf" ? (
                    <iframe src={`/api/versions/${v.id}/file?redirect=1`} title={`v${v.version_no}`} className="h-[60vh] w-full rounded-lg border" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/versions/${v.id}/file?redirect=1`} alt={`Version ${v.version_no}`} className="w-full rounded-lg border bg-white" />
                  )}
                </figure>
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  );
}
