// Shown instantly while a page's server data loads, so a click never looks ignored.
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-0 top-0 z-50">
      <div className="h-1 w-full overflow-hidden bg-slate-100">
        <div className="h-full w-1/3 animate-[loadbar_1s_ease-in-out_infinite] bg-brand" />
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
