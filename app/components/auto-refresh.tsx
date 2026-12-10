"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Refreshes the page data every `ms` milliseconds while `active` (e.g. a version is being scored). Task 10.3. */
export function AutoRefresh({ active, ms = 3000 }: { active: boolean; ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), ms);
    return () => clearInterval(t);
  }, [active, ms, router]);
  return null;
}
