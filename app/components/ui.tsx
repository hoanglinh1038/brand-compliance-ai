import Link from "next/link";
import { myRoles, type AppRole } from "@/lib/auth/permissions";
import { logout } from "@/app/login/actions";
import { unreadCount } from "@/lib/services/notifications";

export const ROLE_LABEL: Record<AppRole, string> = { maker: "Maker", checker: "Checker", admin: "Admin" };

export const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  scoring: "Scoring",
  scoring_failed: "Scoring failed",
  in_review: "In review",
  approved: "Approved",
  rejected: "Rejected",
  released: "Released",
};

/** Each role gets its own colour, so the three interfaces are told apart at a glance. */
export const ROLE_THEME: Record<AppRole, { chip: string; bar: string; workspace: string; home: string }> = {
  maker: { chip: "bg-sky-100 text-sky-800", bar: "bg-sky-600", workspace: "Maker workspace", home: "My work" },
  checker: { chip: "bg-amber-100 text-amber-900", bar: "bg-amber-500", workspace: "Checker workspace", home: "Review overview" },
  admin: { chip: "bg-violet-100 text-violet-900", bar: "bg-brand", workspace: "Admin workspace", home: "Dashboard" },
};

/** Menu items; `roles` = shown only to users holding one of them (permissions are still enforced on the server). */
const NAV: { href: string; label: string; roles?: AppRole[] }[] = [
  { href: "/campaigns", label: "Campaigns" },
  { href: "/review", label: "Review queue", roles: ["checker"] },
  { href: "/release", label: "Release queue", roles: ["admin"] },
  { href: "/audit", label: "History" },
];

export async function AppHeader({ email }: { email?: string | null }) {
  const [unread, roles] = await Promise.all([unreadCount().catch(() => 0), myRoles().catch(() => [] as AppRole[])]);
  const primary = roles[0];
  const home = roles.length === 1 ? ROLE_THEME[roles[0]].home : "Home";
  const items = NAV.filter((n) => !n.roles || n.roles.some((r) => roles.includes(r)));
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className={`h-1 ${primary ? ROLE_THEME[primary].bar : "bg-slate-300"}`} />
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <nav className="flex flex-wrap items-center gap-5">
          <Link href="/" className="font-semibold text-brand">
            Brand Compliance AI
          </Link>
          <Link href="/" className="text-sm text-slate-600 hover:text-slate-900">
            {home}
          </Link>
          {items.map((n) => (
            <Link key={n.href} href={n.href} className="text-sm text-slate-600 hover:text-slate-900">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3 text-sm">
          <Link href="/notifications" className="relative rounded-md px-2 py-1 hover:bg-slate-50" aria-label={`Notifications, ${unread} unread`}>
            🔔
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-fail px-1.5 text-[10px] font-semibold text-white">{unread}</span>
            )}
          </Link>
          {roles.map((r) => (
            <span key={r} className={`rounded px-2 py-0.5 text-xs font-semibold ${ROLE_THEME[r].chip}`}>
              {ROLE_LABEL[r]}
            </span>
          ))}
          {email && <span className="text-slate-500">{email}</span>}
          <form action={logout}>
            <button className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-50">Sign out</button>
          </form>
        </div>
      </div>
    </header>
  );
}

/** Shows the ?error= or ?ok= message a Server Action redirected back with. */
export function Flash({ error, ok }: { error?: string; ok?: string }) {
  if (error) {
    return (
      <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-fail">
        {error}
      </p>
    );
  }
  if (ok) {
    return <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-pass">{ok}</p>;
  }
  return null;
}

export function RoleBadges({ roles }: { roles: AppRole[] }) {
  return (
    <span className="flex gap-1">
      {roles.map((r) => (
        <span key={r} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
          {ROLE_LABEL[r]}
        </span>
      ))}
    </span>
  );
}

export function Forbidden({ message = "You do not have access to this page." }: { message?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm">
      <p>{message}</p>
      <Link href="/campaigns" className="mt-2 inline-block text-brand hover:underline">
        Back to campaigns
      </Link>
    </div>
  );
}

export { inputClass, buttonClass } from "./styles";
