"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ArrowRight, Crown } from "lucide-react";
import { BUTTON } from "@/components/site/ui";

const noSubscribe = () => () => {};

/** The two buttons of the presentation page; they keep the page's utm_* tags for the test. */
export function StartLinks({ premiumLabel }: { premiumLabel: string }) {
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
  const href = (extra?: string) => `/test-de-niveau/passer${[extra, utm].filter(Boolean).length ? `?${[extra, utm].filter(Boolean).join("&")}` : ""}`;
  return (
    <div className="flex flex-wrap gap-3">
      <Link href={href()} className={BUTTON.coral}>
        Commencer le test <ArrowRight className="size-5" aria-hidden />
      </Link>
      <Link href={href("offre=premium")} className={BUTTON.outline}>
        <Crown className="size-5" aria-hidden /> {premiumLabel}
      </Link>
    </div>
  );
}
