import Link from "next/link";
import { requireUser } from "@/lib/auth/permissions";
import { listNotifications } from "@/lib/services/notifications";
import { AppHeader } from "@/app/components/ui";
import { markAllReadAction } from "@/app/workflow-actions";
import { formatDateTime } from "@/lib/format";

/** 9.4 In-app notifications (no email). */
export default async function NotificationsPage() {
  const user = await requireUser();
  const items = await listNotifications({ limit: 100 });
  const unread = items.filter((n) => !n.read_at).length;

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">Notifications</h1>
          {unread > 0 && (
            <form action={markAllReadAction}>
              <button className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Mark all as read ({unread})</button>
            </form>
          )}
        </div>
        {items.length === 0 ? (
          <p className="text-sm text-slate-500">No notifications yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
            {items.map((n) => (
              <li key={n.id} className={`px-4 py-3 ${n.read_at ? "" : "bg-brand/5"}`}>
                <p className={n.read_at ? "" : "font-medium"}>{n.message}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatDateTime(n.created_at)}
                  {n.version_id && (
                    <>
                      {" · "}
                      <Link href={`/versions/${n.version_id}`} className="text-brand hover:underline">
                        Open version
                      </Link>
                    </>
                  )}
                  {!n.version_id && n.campaign_id && (
                    <>
                      {" · "}
                      <Link href={`/campaigns/${n.campaign_id}`} className="text-brand hover:underline">
                        Open campaign
                      </Link>
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
