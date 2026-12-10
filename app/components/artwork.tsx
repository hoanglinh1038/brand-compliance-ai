"use client";

import { useState } from "react";

export type Marker = { label: string; bbox: [number, number, number, number]; tone: "fail" | "review" };

/**
 * Artwork viewer (8.2): zoomable image with boxes over the areas the AI flagged; PDFs open in an embedded viewer.
 * src is /api/versions/:id/file?redirect=1, which checks access before redirecting to a short-lived signed URL.
 */
export function Artwork({ src, mime, markers = [] }: { src: string; mime: string; markers?: Marker[] }) {
  const [zoom, setZoom] = useState(1);
  const [showMarkers, setShowMarkers] = useState(true);

  if (mime === "application/pdf") {
    return (
      <div className="space-y-2">
        <iframe src={src} title="Artwork PDF" className="h-[75vh] w-full rounded-lg border border-slate-200 bg-white" />
        <a href={src} target="_blank" rel="noreferrer" className="text-sm text-brand hover:underline">
          Open PDF in a new tab
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} className="rounded border px-2 py-0.5" aria-label="Zoom out">
          −
        </button>
        <span className="w-12 text-center font-mono">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} className="rounded border px-2 py-0.5" aria-label="Zoom in">
          +
        </button>
        <button type="button" onClick={() => setZoom(1)} className="rounded border px-2 py-0.5">
          Fit
        </button>
        {markers.length > 0 && (
          <label className="ml-auto flex items-center gap-1">
            <input type="checkbox" checked={showMarkers} onChange={(e) => setShowMarkers(e.target.checked)} />
            Highlights ({markers.length})
          </label>
        )}
      </div>
      <div className="max-h-[75vh] overflow-auto rounded-lg border border-slate-200 bg-[repeating-conic-gradient(#f1f5f9_0_25%,white_0_50%)] bg-[length:16px_16px]">
        <div className="relative origin-top-left" style={{ width: `${zoom * 100}%` }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- dynamic signed URL, next/image not suitable */}
          <img src={src} alt="Artwork" className="block w-full" />
          {showMarkers &&
            markers.map((m, i) => (
              <div
                key={i}
                className={`absolute border-2 ${m.tone === "fail" ? "border-fail bg-red-500/10" : "border-review bg-amber-500/10"}`}
                style={{
                  left: `${m.bbox[0] * 100}%`,
                  top: `${m.bbox[1] * 100}%`,
                  width: `${m.bbox[2] * 100}%`,
                  height: `${m.bbox[3] * 100}%`,
                }}
              >
                <span
                  className={`absolute -top-5 left-0 whitespace-nowrap rounded px-1 text-[11px] font-medium text-white ${m.tone === "fail" ? "bg-fail" : "bg-review"}`}
                >
                  {m.label}
                </span>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
