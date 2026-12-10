import Link from "next/link";
import { requireUser, requireRole, type AppRole } from "@/lib/auth/permissions";
import { HttpError } from "@/lib/api/errors";
import { listMembers } from "@/lib/services/members";
import { AppHeader, Flash, Forbidden, ROLE_LABEL } from "@/app/components/ui";
import { removeMemberAction } from "../../actions";
import { AddMemberForm, ResendInviteButton } from "./member-forms";

export default async function MembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const user = await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);

  let myRoles: AppRole[];
  let members: Awaited<ReturnType<typeof listMembers>>;
  try {
    [{ roles: myRoles }, members] = await Promise.all([requireRole(id), listMembers(id)]);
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

  // The UI only hides buttons; the add_member/remove_member RPCs check the admin role again in the database.
  const isAdmin = myRoles.includes("admin");

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <div>
          <Link href={`/campaigns/${id}`} className="text-sm text-brand hover:underline">
            ← Back to campaign
          </Link>
          <h1 className="mt-1 text-xl font-semibold">Members</h1>
          <p className="text-sm text-slate-500">
            Roles are per campaign. One person can be both Maker and Checker, but can never review a version they uploaded.
          </p>
        </div>

        <Flash error={sp.error} ok={sp.ok} />

        <table className="w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">User</th>
              <th className="px-4 py-2 font-medium">Roles</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.map((m) => (
              <tr key={m.user_id}>
                <td className="px-4 py-2">
                  <p className="font-medium">
                    {m.full_name ?? m.email}
                    {m.pending && (
                      <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-800">
                        Invite pending
                      </span>
                    )}
                  </p>
                  {m.full_name && <p className="text-xs text-slate-500">{m.email}</p>}
                  {isAdmin && m.pending && <ResendInviteButton campaignId={id} userId={m.user_id} email={m.email} />}
                </td>
                <td className="px-4 py-2">
                  <div className="flex flex-wrap gap-2">
                    {m.roles.map((r) => (
                      <span key={r} className="flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-xs">
                        {ROLE_LABEL[r]}
                        {isAdmin && (
                          <form action={removeMemberAction.bind(null, id, m.user_id, r)}>
                            <button
                              title={`Remove ${ROLE_LABEL[r]} role`}
                              aria-label={`Remove ${ROLE_LABEL[r]} role from ${m.email}`}
                              className="text-slate-400 hover:text-fail"
                            >
                              ×
                            </button>
                          </form>
                        )}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {isAdmin && <AddMemberForm campaignId={id} />}
      </main>
    </>
  );
}
