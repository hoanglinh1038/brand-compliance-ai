"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logEvent } from "@/lib/audit";

export type FormState = { error?: string };

const ConfirmInput = z.object({
  token_hash: z.string().min(10).max(200),
  type: z.enum(["invite", "magiclink"]),
});

/**
 * Exchanges the invite token for a session. Runs when the user CLICKS the button (POST), not when the link is
 * opened (GET), so link scanners in email or chat cannot use up the one-time token.
 */
export async function confirmInvite(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = ConfirmInput.safeParse({ token_hash: form.get("token_hash"), type: form.get("type") });
  if (!parsed.success) return { error: "This invite link is not valid." };

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: parsed.data.token_hash, type: parsed.data.type });
  if (error) {
    return { error: "This invite link has expired or was already used. Ask the campaign admin for a new one." };
  }
  redirect("/auth/set-password");
}

const PasswordInput = z
  .object({
    full_name: z.string().trim().min(1, "Enter your name").max(120),
    password: z.string().min(8, "Use at least 8 characters").max(72),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "The two passwords do not match", path: ["confirm"] });

export async function setPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = PasswordInput.safeParse({
    full_name: form.get("full_name"),
    password: form.get("password"),
    confirm: form.get("confirm"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Your session has expired. Open the invite link again." };

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
    data: { full_name: parsed.data.full_name, password_set: true },
  });
  if (error) {
    return {
      error: error.message.toLowerCase().includes("weak")
        ? "That password is too weak. Use a longer one with upper case, lower case and digits."
        : "Could not set the password. Please try again.",
    };
  }

  // public.users.full_name is only synced when the account is created; update it for the signed-in user.
  await createAdminClient().from("users").update({ full_name: parsed.data.full_name }).eq("id", user.id);
  await logEvent({ action: "user.activated", entityType: "user", entityId: user.id });

  redirect("/campaigns?ok=" + encodeURIComponent("Your account is active."));
}
