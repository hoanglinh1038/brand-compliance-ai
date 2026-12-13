"use client";

import { useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { finishUploadAction, prepareUploadAction, type UploadTarget } from "@/app/workflow-actions";
import { buttonClass, inputClass } from "./styles";

const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Upload form that sends the file straight to Supabase Storage through a one-time signed URL,
 * so files up to 20 MB work on hosts that cap request bodies (Vercel: about 4.5 MB).
 * The server checks permission before issuing the URL and checks the stored bytes afterwards.
 */
export function DirectUploadForm({ target, withName, label, button }: { target: UploadTarget; withName?: boolean; label: string; button: string }) {
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get("file");
    const name = withName ? String(form.get("name") ?? "").trim() : undefined;
    if (!(file instanceof File) || file.size === 0) return setError("Choose a file first.");
    if (file.size > MAX_BYTES) return setError("The file is larger than 20 MB.");
    if (withName && !name) return setError("Enter an asset name");

    setError(null);
    setStep("Uploading…");
    try {
      const prep = await prepareUploadAction(target, file.name, file.size);
      if ("error" in prep) throw new Error(prep.error);

      const storage = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false },
      }).storage;
      const { error: upErr } = await storage
        .from("assets")
        .uploadToSignedUrl(prep.path, prep.token, file, { contentType: file.type || "application/octet-stream" });
      if (upErr) throw new Error("The upload failed. Check your connection and try again.");

      setStep("Checking the file…");
      const res = await finishUploadAction(target, { path: prep.path, fileName: file.name, name });
      // On success the action redirects to the new version, so we only get here on an error.
      if (res?.error) throw new Error(res.error);
    } catch (err) {
      unstable_rethrow(err); // let Next.js handle the redirect to the new version
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setStep(null);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-end gap-3">
        {withName && (
          <label className="min-w-56 flex-1 text-sm font-medium">
            Asset name
            <input name="name" required maxLength={200} placeholder="Q4 savings banner" className={inputClass} />
          </label>
        )}
        <label className="text-sm font-medium">
          {label}
          <input name="file" type="file" accept="image/png,image/jpeg,application/pdf" required className="mt-1 block text-sm" />
        </label>
        <button className={buttonClass} disabled={step !== null}>
          {step ?? button}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-fail">
          {error}
        </p>
      )}
    </form>
  );
}
