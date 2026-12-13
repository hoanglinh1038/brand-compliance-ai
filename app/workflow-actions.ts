"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { errorMessage } from "@/lib/api/errors";
import {
  addVersion,
  createAssetWithFile,
  finishDirectUpload,
  prepareDirectUpload,
  requestRescore,
} from "@/lib/services/assets";
import { submitReview } from "@/lib/services/review";
import { releaseVersion } from "@/lib/services/release";
import { markRead } from "@/lib/services/notifications";

/**
 * Server Actions for the upload → review → release flow. Each action calls the same service as the API,
 * so permissions are still checked in the service (requireRole) and in the database (RPCs, triggers).
 * redirect() must stay outside try because it throws a special Next.js error.
 */
function go(path: string, key: "error" | "ok", message: string): never {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}${key}=${encodeURIComponent(message)}`);
}

export async function uploadAssetAction(campaignId: string, form: FormData) {
  let versionId: string;
  try {
    const r = await createAssetWithFile(campaignId, form);
    versionId = r.version.id;
  } catch (e) {
    go(`/campaigns/${campaignId}`, "error", errorMessage(e));
  }
  revalidatePath(`/campaigns/${campaignId}`);
  go(`/versions/${versionId}`, "ok", "Uploaded. The AI is scoring in the background; this page updates itself.");
}

export async function uploadVersionAction(assetId: string, form: FormData) {
  let versionId: string;
  try {
    versionId = (await addVersion(assetId, form)).id;
  } catch (e) {
    go(`/assets/${assetId}`, "error", errorMessage(e));
  }
  revalidatePath(`/assets/${assetId}`);
  go(`/versions/${versionId}`, "ok", "New version uploaded. The AI is scoring it.");
}

export type UploadTarget = { campaignId?: string; assetId?: string };

/** Direct upload, step 1 (called from the browser): permission and size check, then a one-time upload URL. */
export async function prepareUploadAction(
  target: UploadTarget,
  fileName: string,
  size: number,
): Promise<{ path: string; token: string } | { error: string }> {
  try {
    return await prepareDirectUpload(target, fileName, size);
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** Direct upload, step 2: the server checks the stored bytes and creates the version, then opens it. */
export async function finishUploadAction(
  target: UploadTarget,
  input: { path: string; fileName: string; name?: string },
): Promise<{ error: string }> {
  let versionId: string;
  try {
    versionId = (await finishDirectUpload(target, input)).version.id;
  } catch (e) {
    return { error: errorMessage(e) };
  }
  if (target.assetId) revalidatePath(`/assets/${target.assetId}`);
  if (target.campaignId) revalidatePath(`/campaigns/${target.campaignId}`);
  go(`/versions/${versionId}`, "ok", "Uploaded. The AI is scoring in the background; this page updates itself.");
}

export async function rescoreAction(versionId: string) {
  try {
    await requestRescore(versionId);
  } catch (e) {
    go(`/versions/${versionId}`, "error", errorMessage(e));
  }
  go(`/versions/${versionId}`, "ok", "Queued for rescoring.");
}

export async function reviewAction(versionId: string, action: "approve" | "reject", form: FormData) {
  try {
    await submitReview(versionId, { action, comment: String(form.get("comment") ?? "") || undefined });
  } catch (e) {
    go(`/versions/${versionId}`, "error", errorMessage(e));
  }
  revalidatePath("/review");
  go(
    `/versions/${versionId}`,
    "ok",
    action === "approve" ? "Approved. The version is waiting for an admin to release it." : "Rejected. The maker has been notified.",
  );
}

export async function overrideAction(versionId: string, checkResultId: string, form: FormData) {
  try {
    await submitReview(versionId, {
      action: "override",
      check_result_id: checkResultId,
      override_verdict: form.get("override_verdict"),
      override_score: form.get("override_score") || undefined,
      comment: form.get("comment"),
    });
  } catch (e) {
    go(`/versions/${versionId}`, "error", errorMessage(e));
  }
  go(`/versions/${versionId}`, "ok", "Override saved. The original AI score is kept.");
}

export async function releaseAction(versionId: string, form: FormData) {
  try {
    await releaseVersion(versionId, { note: String(form.get("note") ?? "") || undefined });
  } catch (e) {
    go(`/versions/${versionId}`, "error", errorMessage(e));
  }
  revalidatePath("/release");
  go(`/versions/${versionId}`, "ok", "Released. This version is now locked and cannot be edited or reviewed again.");
}

export async function markAllReadAction() {
  await markRead("all");
  revalidatePath("/notifications");
  redirect("/notifications");
}
