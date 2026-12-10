import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole, type AppRole } from "@/lib/auth/permissions";
import { HttpError } from "@/lib/api/errors";
import { logEvent } from "@/lib/audit";

export const ROLES = ["maker", "checker", "admin"] as const satisfies readonly AppRole[];

export const AddMemberInput = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  role: z.enum(ROLES, { message: "Choose a role" }),
});

export type Member = {
  user_id: string;
  email: string;
  full_name: string | null;
  roles: AppRole[];
  /** Invited but has not used the invite link to set a password yet. */
  pending: boolean;
};

export type AddMemberResult = {
  userId: string;
  /** true if the email had no account and an invite was just created. */
  invited: boolean;
  /** One-time activation link. Returned only to the inviting admin; not stored anywhere else. */
  inviteLink?: string;
};

export async function listMembers(campaignId: string): Promise<Member[]> {
  await requireRole(campaignId);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_members", { p_campaign: campaignId });
  if (error) throw error;

  const byUser = new Map<string, Member>();
  for (const r of (data ?? []) as { user_id: string; email: string; full_name: string | null; role: AppRole }[]) {
    const m = byUser.get(r.user_id) ?? { user_id: r.user_id, email: r.email, full_name: r.full_name, roles: [], pending: false };
    m.roles.push(r.role);
    byUser.set(r.user_id, m);
  }

  // Activation state lives in auth.users, readable only by the service role. The list is already scoped to the campaign.
  const admin = createAdminClient();
  await Promise.all(
    [...byUser.values()].map(async (m) => {
      const { data: u } = await admin.auth.admin.getUserById(m.user_id);
      // Only accounts created by an invite (invited_at set) that have not set a password at /auth/set-password.
      m.pending = !!u.user?.invited_at && u.user.user_metadata?.password_set !== true;
    }),
  );
  return [...byUser.values()];
}

/** The activation link points at this app's /auth/confirm page; the token works once. */
function activationLink(origin: string, tokenHash: string, type: "invite" | "magiclink"): string {
  const url = new URL("/auth/confirm", origin);
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", type);
  return url.toString();
}

/**
 * Creates an activation link for an email without sending any email: Supabase Free sends very few emails,
 * so the admin passes the link on. Tries "invite" first; if the account already exists (pending activation),
 * falls back to "magiclink".
 */
async function generateActivationLink(email: string, origin: string): Promise<{ userId: string; link: string }> {
  const admin = createAdminClient();
  const invite = await admin.auth.admin.generateLink({ type: "invite", email });
  if (!invite.error) {
    return { userId: invite.data.user.id, link: activationLink(origin, invite.data.properties.hashed_token, "invite") };
  }
  const magic = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (magic.error) throw magic.error;
  return { userId: magic.data.user.id, link: activationLink(origin, magic.data.properties.hashed_token, "magiclink") };
}

/**
 * A campaign admin gives someone a role (5.3, module 06 "Invite a member").
 * - Existing account: the role is added.
 * - No account yet: a pending account is created, the role is added, and an invite link is returned.
 * The admin role is checked BEFORE the service role is used; the add_member RPC checks it again in the database.
 */
export async function addMember(campaignId: string, raw: unknown, origin: string): Promise<AddMemberResult> {
  await requireRole(campaignId, ["admin"]);
  const input = AddMemberInput.parse(raw);
  const supabase = await createClient();

  const rpc = () => supabase.rpc("add_member", { p_campaign: campaignId, p_email: input.email, p_role: input.role });

  const first = await rpc();
  if (!first.error) return { userId: first.data as string, invited: false };
  if (first.error.code !== "P0002") throw first.error;

  // No account → create an invite. The on_auth_user_created trigger adds the matching public.users row.
  const { userId, link } = await generateActivationLink(input.email, origin);
  const second = await rpc();
  if (second.error) throw second.error;

  await logEvent({
    action: "member.invited",
    entityType: "user",
    entityId: userId,
    campaignId,
    details: { email: input.email, role: input.role },
  });
  return { userId, invited: true, inviteLink: link };
}

/** Creates a new invite link for a member who has not activated yet (old link expired or lost). */
export async function resendInvite(campaignId: string, userId: string, origin: string): Promise<string> {
  await requireRole(campaignId, ["admin"]);
  z.string().uuid().parse(userId);

  const member = (await listMembers(campaignId)).find((m) => m.user_id === userId);
  if (!member) throw new HttpError(404, "This person is not a member of the campaign.");
  if (!member.pending) throw new HttpError(409, "This person has already activated their account.");

  const { link } = await generateActivationLink(member.email, origin);
  await logEvent({
    action: "member.invite_link_created",
    entityType: "user",
    entityId: userId,
    campaignId,
    details: { email: member.email },
  });
  return link;
}

export async function removeMember(campaignId: string, userId: string, role: AppRole): Promise<void> {
  await requireRole(campaignId, ["admin"]);
  z.string().uuid().parse(userId);
  z.enum(ROLES).parse(role);
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_member", { p_campaign: campaignId, p_user: userId, p_role: role });
  if (error) throw error; // 22023 if this is the last admin
}
