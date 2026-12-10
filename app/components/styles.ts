// Shared Tailwind classes. Kept apart from ui.tsx (which imports server-only code) so client components can use them.
export const inputClass =
  "mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none";
export const buttonClass =
  "rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60";
