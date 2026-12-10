"use client";

import { useActionState } from "react";
import { setPassword, type FormState } from "../actions";

const input = "mt-1 w-full rounded-md border border-slate-300 px-3 py-2 focus:border-brand focus:outline-none";

export function SetPasswordForm() {
  const [state, formAction, pending] = useActionState<FormState, FormData>(setPassword, {});

  return (
    <form action={formAction} className="mt-6 space-y-4">
      <label className="block">
        <span className="text-sm font-medium">Full name</span>
        <input name="full_name" autoComplete="name" required className={input} />
      </label>
      <label className="block">
        <span className="text-sm font-medium">New password</span>
        <input name="password" type="password" autoComplete="new-password" minLength={8} required className={input} />
      </label>
      <label className="block">
        <span className="text-sm font-medium">Repeat password</span>
        <input name="confirm" type="password" autoComplete="new-password" minLength={8} required className={input} />
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-fail">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-brand px-4 py-2 font-medium text-white disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save and continue"}
      </button>
    </form>
  );
}
