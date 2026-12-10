import { ConfirmForm } from "./confirm-form";

/** Page opened from an invite link. The token is only used when the user clicks the button (see confirmInvite). */
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string }>;
}) {
  const { token_hash, type } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-brand">Brand Compliance AI</h1>
        {token_hash && type ? (
          <>
            <p className="mt-2 text-sm text-slate-600">
              You have been invited to a campaign. Activate your account below, then choose a password.
            </p>
            <ConfirmForm tokenHash={token_hash} type={type} />
          </>
        ) : (
          <p role="alert" className="mt-2 text-sm text-fail">
            This invite link is incomplete. Open the exact link the admin sent you.
          </p>
        )}
      </div>
    </main>
  );
}
