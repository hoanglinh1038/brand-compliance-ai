"use client";

import { useActionState } from "react";
import { confirmInvite, type FormState } from "../actions";

export function ConfirmForm({ tokenHash, type }: { tokenHash: string; type: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(confirmInvite, {});

  return (
    <form action={formAction} className="mt-6 space-y-4">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />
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
        {pending ? "Activating…" : "Activate account"}
      </button>
    </form>
  );
}
