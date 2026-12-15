"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/** A start button of the presentation page (`?offre=gratuit` starts the free test at once, `?offre=premium` opens the Premium step); keeps the page's utm_* tags for the test. */
export function StartLink({ premium, className, children }: { premium?: boolean; className?: string; children: React.ReactNode }) {
  const utm = useSyncExternalStore(
    noSubscribe,
    () => {
      const q = new URLSearchParams(window.location.search);
      const keep = new URLSearchParams();
      for (const k of ["utm_source", "utm_medium", "utm_campaign"]) if (q.get(k)) keep.set(k, q.get(k)!);
      return keep.toString();
    },
    () => "",
  );
  const query = [premium ? "offre=premium" : "offre=gratuit", utm].filter(Boolean).join("&");
  return (
    <Link href={`/test-de-niveau/passer${query ? `?${query}` : ""}`} className={className}>
      {children}
    </Link>
  );
}
