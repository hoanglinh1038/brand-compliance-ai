import Link from "next/link";
import { redirect } from "next/navigation";
import { myRoles, requireUser, type AppRole } from "@/lib/auth/permissions";
import { adminOverview, listMyWork } from "@/lib/services/home";
import { listReviewQueue } from "@/lib/services/review";
import { listReleaseQueue } from "@/lib/services/release";
import { AppHeader, ROLE_THEME } from "@/app/components/ui";
import { StatusBadge, VerdictBadge } from "@/app/components/status";
import { formatDate, formatDateTime } from "@/lib/format";

/**
 * Home page, one per role: Maker → "My work", Checker → "Review overview", Admin → "Dashboard".
 * Someone with several roles (e.g. Maker + Checker) sees each of their sections on one page.
 */
export default async function HomePage() {
  const user = await requireUser();
  const roles = await myRoles();
  if (roles.length === 0) redirect("/campaigns"); // not in any campaign yet

  const title = roles.length === 1 ? ROLE_THEME[roles[0]].workspace : "Your workspace";
  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8">
        <div>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-sm text-slate-500">{intro(roles)}</p>
        </div>
        {roles.includes("admin") && <AdminHome />}
        {roles.includes("checker") && <CheckerHome />}
        {roles.includes("maker") && <MakerHome />}
      </main>
    </>
  );
}

function intro(roles: AppRole[]): string {
  const parts: Record<AppRole, string> = {
    admin: "release approved versions and manage campaigns and members",
    checker: "review the AI's assessment and decide",
    maker: "upload assets and answer rejections with a new version",
  };
  const list = roles.map((r) => parts[r]);
  return `Here you ${list.join("; ")}.`;
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`text-3xl font-semibold ${tone ?? ""}`}>{value}</p>
    </div>
  );
}

function SectionTitle({ role, children }: { role: AppRole; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`h-5 w-1.5 rounded ${ROLE_THEME[role].bar}`} />
      <h2 className="text-lg font-semibold">{children}</h2>
    </div>
  );
}

const empty = "rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500";
const table = "w-full overflow-hidden rounded-lg border border-slate-200 bg-white text-sm";
const th = "px-4 py-2 font-medium";
const td = "px-4 py-2";

// ───────────────────────── Maker ─────────────────────────

async function MakerHome() {
  const { campaigns, items } = await listMyWork();
  const todo = items.filter((i) => i.status === "rejected" || i.status === "scoring_failed");
  const waiting = items.filter((i) => ["scoring", "in_review", "approved", "draft"].includes(i.status));
  const released = items.filter((i) => i.status === "released");

  return (
    <section className="space-y-4">
      <SectionTitle role="maker">My work</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Needs your action" value={todo.length} tone={todo.length ? "text-fail" : ""} />
        <Stat label="Waiting for review or release" value={waiting.length} />
        <Stat label="Released for print" value={released.length} tone="text-pass" />
      </div>

      <h3 className="font-medium">Needs your action</h3>
      {todo.length === 0 ? (
        <p className={empty}>Nothing to fix. Rejected versions and failed scoring show up here.</p>
      ) : (
        <ul className="space-y-2">
          {todo.map((i) => (
            <li key={i.version_id} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-red-200 bg-white p-4 text-sm">
              <div className="space-y-1">
                <p>
                  <Link href={`/versions/${i.version_id}`} className="font-medium text-brand hover:underline">
                    {i.asset_name} · v{i.version_no}
                  </Link>{" "}
                  <StatusBadge status={i.status} /> <span className="text-slate-500">{i.campaign.code}</span>
                </p>
                {i.status === "rejected" ? (
                  <p className="text-slate-600">Checker&apos;s comment: “{i.reject_comment ?? "—"}”</p>
                ) : (
                  <p className="text-slate-600">The AI could not score this version. Open it and press Rescore.</p>
                )}
              </div>
              <Link
                href={i.status === "rejected" ? `/assets/${i.asset_id}` : `/versions/${i.version_id}`}
                className="rounded-md bg-brand px-3 py-1.5 text-white hover:opacity-90"
              >
                {i.status === "rejected" ? `Upload v${i.version_no + 1}` : "Open and rescore"}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h3 className="font-medium">My assets</h3>
      {items.length === 0 ? (
        <p className={empty}>You have not uploaded anything yet.</p>
      ) : (
        <div className="overflow-x-auto"><table className={table}>
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className={th}>Asset</th>
              <th className={th}>Campaign</th>
              <th className={th}>Latest version</th>
              <th className={th}>Status</th>
              <th className={th}>Uploaded</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((i) => (
              <tr key={i.version_id} className="hover:bg-slate-50">
                <td className={td}>
                  <Link href={`/assets/${i.asset_id}`} className="font-medium text-brand hover:underline">
                    {i.asset_name}
                  </Link>
                </td>
                <td className={td}>{i.campaign.code}</td>
                <td className={td}>
                  <Link href={`/versions/${i.version_id}`} className="hover:underline">
                    v{i.version_no}
                  </Link>
                </td>
                <td className={td}>
                  <StatusBadge status={i.status} />
                </td>
                <td className={td}>{formatDateTime(i.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}

      <h3 className="font-medium">Upload a new asset</h3>
      <div className="flex flex-wrap gap-2">
        {campaigns.map((c) => (
          <Link key={c.id} href={`/campaigns/${c.id}`} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">
            {c.code} · {c.name} <span className="text-slate-500">(deadline {formatDate(c.deadline)})</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

// ───────────────────────── Checker ─────────────────────────

async function CheckerHome() {
  const queue = await listReviewQueue();
  const flagged = queue.filter((q) => q.has_needs_review).length;
  const nearest = queue[0]?.campaign.deadline ?? null;

  return (
    <section className="space-y-4">
      <SectionTitle role="checker">Review overview</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Waiting for your decision" value={queue.length} tone={queue.length ? "text-review" : ""} />
        <Stat label="With a “Needs review” check" value={flagged} />
        <Stat label="Nearest deadline" value={nearest ? formatDate(nearest) : "—"} />
      </div>
      {queue.length === 0 ? (
        <p className={empty}>Nothing is waiting for your review. Versions you uploaded yourself never appear here.</p>
      ) : (
        <div className="overflow-x-auto"><table className={table}>
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className={th}>Next up</th>
              <th className={th}>Campaign</th>
              <th className={th}>Deadline</th>
              <th className={th}>AI suggestion</th>
              <th className={th}>Maker</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {queue.slice(0, 5).map((i) => (
              <tr key={i.version_id} className="hover:bg-slate-50">
                <td className={td}>
                  <Link href={`/versions/${i.version_id}`} className="font-medium text-brand hover:underline">
                    {i.asset_name} · v{i.version_no}
                  </Link>
                  {i.has_needs_review && <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-review">needs review</span>}
                </td>
                <td className={td}>{i.campaign.code}</td>
                <td className={td}>{formatDate(i.campaign.deadline)}</td>
                <td className={td}>
                  <VerdictBadge verdict={i.ai_overall} />
                </td>
                <td className={td}>{i.uploaded_by}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {queue.length > 0 && (
        <Link href="/review" className="inline-block text-sm text-brand hover:underline">
          Open the full review queue ({queue.length}) →
        </Link>
      )}
    </section>
  );
}

// ───────────────────────── Admin ─────────────────────────

async function AdminHome() {
  const [releases, campaigns] = await Promise.all([listReleaseQueue(), adminOverview()]);
  const pending = campaigns.reduce((n, c) => n + c.pending_members, 0);
  const inReview = campaigns.reduce((n, c) => n + (c.counts.in_review ?? 0), 0);

  return (
    <section className="space-y-4">
      <SectionTitle role="admin">Dashboard</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Approved, ready to release" value={releases.length} tone={releases.length ? "text-brand" : ""} />
        <Stat label="Still in review" value={inReview} />
        <Stat label="Invites not yet activated" value={pending} tone={pending ? "text-review" : ""} />
        <Stat label="Campaigns you manage" value={campaigns.length} />
      </div>

      <h3 className="font-medium">Ready to release</h3>
      {releases.length === 0 ? (
        <p className={empty}>No approved versions are waiting for release.</p>
      ) : (
        <ul className="space-y-2">
          {releases.slice(0, 5).map((r) => (
            <li key={r.version_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
              <span>
                <span className="font-medium">
                  {r.asset_name} · v{r.version_no}
                </span>{" "}
                <span className="text-slate-500">
                  {r.campaign.code} · approved by {r.approved_by}
                  {r.approved_at && ` on ${formatDateTime(r.approved_at)}`}
                </span>
              </span>
              <Link href={`/versions/${r.version_id}`} className="rounded-md bg-brand px-3 py-1.5 text-white hover:opacity-90">
                Review and release
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h3 className="font-medium">Campaign progress</h3>
      <div className="overflow-x-auto"><table className={table}>
        <thead className="bg-slate-50 text-left text-slate-500">
          <tr>
            <th className={th}>Campaign</th>
            <th className={th}>Deadline</th>
            <th className={th}>Scoring</th>
            <th className={th}>In review</th>
            <th className={th}>Rejected</th>
            <th className={th}>Approved</th>
            <th className={th}>Released</th>
            <th className={th}>Members</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {campaigns.map((c) => (
            <tr key={c.id} className="hover:bg-slate-50">
              <td className={td}>
                <Link href={`/campaigns/${c.id}`} className="font-medium text-brand hover:underline">
                  {c.code}
                </Link>{" "}
                <span className="text-slate-500">{c.name}</span>
              </td>
              <td className={td}>{formatDate(c.deadline)}</td>
              <td className={td}>{(c.counts.scoring ?? 0) + (c.counts.scoring_failed ?? 0)}</td>
              <td className={td}>{c.counts.in_review ?? 0}</td>
              <td className={td}>{c.counts.rejected ?? 0}</td>
              <td className={td}>{c.counts.approved ?? 0}</td>
              <td className={td}>{c.counts.released ?? 0}</td>
              <td className={td}>
                <Link href={`/campaigns/${c.id}/members`} className="hover:underline">
                  {c.members}
                  {c.pending_members > 0 && <span className="ml-1 text-review">({c.pending_members} pending)</span>}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </section>
  );
}
