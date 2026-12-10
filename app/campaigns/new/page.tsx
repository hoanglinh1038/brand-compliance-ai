import { requireUser } from "@/lib/auth/permissions";
import { isOrgAdmin } from "@/lib/services/campaigns";
import { AppHeader, Flash, Forbidden, buttonClass, inputClass } from "@/app/components/ui";
import { createCampaignAction } from "../actions";

export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  const [canCreate, sp] = await Promise.all([isOrgAdmin(), searchParams]);

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-xl space-y-4 px-4 py-8">
        <h1 className="text-xl font-semibold">New campaign</h1>
        {!canCreate ? (
          <Forbidden message="Only an organisation admin can create campaigns." />
        ) : (
          <form action={createCampaignAction} className="space-y-4 rounded-lg border border-slate-200 bg-white p-6">
            <Flash error={sp.error} />
            <label className="block text-sm font-medium">
              Campaign code
              <input name="code" required maxLength={20} placeholder="SAVE-2026" className={`${inputClass} font-mono uppercase`} />
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Upper-case letters, digits and hyphens. Used in the print file name.
              </span>
            </label>
            <label className="block text-sm font-medium">
              Name
              <input name="name" required maxLength={200} className={inputClass} />
            </label>
            <label className="block text-sm font-medium">
              Description
              <textarea name="description" rows={3} maxLength={2000} className={inputClass} />
            </label>
            <label className="block text-sm font-medium">
              Deadline
              <input name="deadline" type="date" className={inputClass} />
            </label>
            <button className={buttonClass}>Create campaign</button>
          </form>
        )}
      </main>
    </>
  );
}
