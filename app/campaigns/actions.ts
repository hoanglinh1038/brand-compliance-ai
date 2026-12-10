"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { errorMessage } from "@/lib/api/errors";
import { createCampaign, updateCampaign } from "@/lib/services/campaigns";
import { addMember, removeMember, resendInvite } from "@/lib/services/members";
import { addGuideline } from "@/lib/services/documents";
import type { AppRole } from "@/lib/auth/permissions";
import { formatNumber } from "@/lib/format";

/**
 * Server Actions for campaigns and members. Each action calls the same service as the API route, so requireRole and
 * the database RPCs still check permissions whether or not the UI hides a button.
 * Error → back to the page with ?error=..., success → ?ok=...
 * (redirect() throws a special Next.js error, so it must be called OUTSIDE the try block.)
 */
function back(path: string, key: "error" | "ok", message: string): never {
  redirect(`${path}?${key}=${encodeURIComponent(message)}`);
}

export async function createCampaignAction(form: FormData) {
  let id: string;
  try {
    const c = await createCampaign({
      code: form.get("code"),
      name: form.get("name"),
      description: form.get("description"),
      deadline: form.get("deadline"),
    });
    id = c.id;
  } catch (e) {
    back("/campaigns/new", "error", errorMessage(e));
  }
  revalidatePath("/campaigns");
  back(`/campaigns/${id}`, "ok", "Campaign created. You are its admin.");
}

export async function updateCampaignAction(campaignId: string, form: FormData) {
  const path = `/campaigns/${campaignId}`;
  try {
    const logos = String(form.get("allowed_logos") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const deadline = String(form.get("deadline") ?? "");
    await updateCampaign(campaignId, {
      name: form.get("name"),
      description: String(form.get("description") ?? "") || null,
      deadline: deadline || null,
      allowed_logos: logos,
    });
  } catch (e) {
    back(path, "error", errorMessage(e));
  }
  revalidatePath(path);
  back(path, "ok", "Changes saved.");
}

export async function uploadGuidelineAction(campaignId: string, form: FormData) {
  const path = `/campaigns/${campaignId}`;
  let msg: string;
  try {
    const r = await addGuideline(campaignId, form);
    msg = `Document attached: ${r.pages} pages, ${formatNumber(r.chars)} characters of text extracted.`;
  } catch (e) {
    back(path, "error", errorMessage(e));
  }
  revalidatePath(path);
  back(path, "ok", msg);
}

/** The app's base URL for invite links. SITE_URL (set when deployed) wins over request headers. */
async function siteOrigin(): Promise<string> {
  if (process.env.SITE_URL) return process.env.SITE_URL;
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export type MemberFormState = { error?: string; ok?: string; inviteLink?: string; inviteEmail?: string };

/**
 * Adds a member, or invites them if the email has no account yet. The invite link goes back to the form
 * (useActionState) instead of the URL, so the one-time link never lands in browser history or server logs.
 */
export async function addMemberAction(campaignId: string, _prev: MemberFormState, form: FormData): Promise<MemberFormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  try {
    const r = await addMember(campaignId, { email, role: form.get("role") }, await siteOrigin());
    revalidatePath(`/campaigns/${campaignId}/members`);
    return r.invited
      ? { ok: `${email} had no account, so an invite was created.`, inviteLink: r.inviteLink, inviteEmail: email }
      : { ok: "Member added." };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function resendInviteAction(
  campaignId: string,
  userId: string,
  email: string,
  _prev: MemberFormState,
  _form: FormData,
): Promise<MemberFormState> {
  try {
    const link = await resendInvite(campaignId, userId, await siteOrigin());
    return { ok: `New invite link created for ${email}. The previous link no longer works.`, inviteLink: link, inviteEmail: email };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function removeMemberAction(campaignId: string, userId: string, role: AppRole) {
  const path = `/campaigns/${campaignId}/members`;
  try {
    await removeMember(campaignId, userId, role);
  } catch (e) {
    back(path, "error", errorMessage(e));
  }
  revalidatePath(path);
  back(path, "ok", "Role removed.");
}
