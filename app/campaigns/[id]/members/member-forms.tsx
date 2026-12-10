"use client";

import { useActionState, useState } from "react";
import { addMemberAction, resendInviteAction, type MemberFormState } from "../../actions";
import { buttonClass, inputClass } from "@/app/components/styles";

function InviteLink({ link, email }: { link: string; email?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="w-full space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
      <p>
        Send this link to <b>{email}</b> through an internal channel. It works once and expires; it will not be shown
        again after you leave this page.
      </p>
      <div className="flex gap-2">
        <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className={`${inputClass} mt-0 font-mono text-xs`} aria-label="Invite link" />
        <button
          type="button"
          className={buttonClass}
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function Result({ state }: { state: MemberFormState }) {
  return (
    <>
      {state.error && (
        <p role="alert" className="w-full text-sm text-fail">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="w-full text-sm text-pass">
          {state.ok}
        </p>
      )}
      {state.inviteLink && <InviteLink link={state.inviteLink} email={state.inviteEmail} />}
    </>
  );
}

export function AddMemberForm({ campaignId }: { campaignId: string }) {
  const [state, formAction, pending] = useActionState<MemberFormState, FormData>(
    addMemberAction.bind(null, campaignId),
    {},
  );

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
      <label className="min-w-64 flex-1 text-sm font-medium">
        Email
        <input name="email" type="email" required placeholder="name@company.com" className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Role
        <select name="role" defaultValue="maker" className={inputClass}>
          <option value="maker">Maker</option>
          <option value="checker">Checker</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      <button className={buttonClass} disabled={pending}>
        {pending ? "Adding…" : "Add / Invite"}
      </button>
      <p className="w-full text-xs text-slate-500">
        An existing account is added straight away. An email without an account gets an invite, and you receive a one-time
        activation link to send them. To give the same person a second role, add them again with that role.
      </p>
      <Result state={state} />
    </form>
  );
}

export function ResendInviteButton({ campaignId, userId, email }: { campaignId: string; userId: string; email: string }) {
  const [state, formAction, pending] = useActionState<MemberFormState, FormData>(
    resendInviteAction.bind(null, campaignId, userId, email),
    {},
  );

  return (
    <form action={formAction} className="mt-1 space-y-2">
      <button className="text-xs text-brand hover:underline disabled:opacity-60" disabled={pending}>
        {pending ? "Creating…" : "New invite link"}
      </button>
      <Result state={state} />
    </form>
  );
}
