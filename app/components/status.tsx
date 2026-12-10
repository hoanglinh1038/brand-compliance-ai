import { STATUS_LABEL } from "./ui";
import { VERDICT_LABEL, type Verdict } from "@/lib/scoring";

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700",
  scoring: "bg-blue-50 text-blue-700",
  scoring_failed: "bg-red-50 text-fail",
  in_review: "bg-amber-50 text-review",
  approved: "bg-green-50 text-pass",
  rejected: "bg-red-50 text-fail",
  released: "bg-brand text-white",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status] ?? ""}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

const VERDICT_STYLE: Record<Verdict, string> = {
  pass: "bg-green-50 text-pass border-green-200",
  needs_review: "bg-amber-50 text-review border-amber-200",
  fail: "bg-red-50 text-fail border-red-200",
};

export function VerdictBadge({ verdict, prefix }: { verdict: Verdict | null; prefix?: string }) {
  if (!verdict) return <span className="text-xs text-slate-400">—</span>;
  return (
    <span className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${VERDICT_STYLE[verdict]}`}>
      {prefix}
      {VERDICT_LABEL[verdict]}
    </span>
  );
}

/** 0–100 score bar with ticks at 30 and 70, coloured by threshold: red, amber, green. */
export function ScoreBar({ score }: { score: number }) {
  const color = score >= 71 ? "bg-pass" : score >= 31 ? "bg-review" : "bg-fail";
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2 w-40 rounded bg-slate-100" aria-hidden>
        <div className={`h-2 rounded ${color}`} style={{ width: `${score}%` }} />
        <div className="absolute top-0 h-2 w-px bg-slate-400" style={{ left: "30%" }} />
        <div className="absolute top-0 h-2 w-px bg-slate-400" style={{ left: "70%" }} />
      </div>
      <span className="font-mono text-sm font-semibold">{score}</span>
      <span className="text-xs text-slate-400">/100</span>
    </div>
  );
}
