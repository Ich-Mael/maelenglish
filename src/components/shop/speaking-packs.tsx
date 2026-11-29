import Link from "next/link";
import { Clock } from "lucide-react";
import { BuyButton } from "@/components/shop/buy-button";
import type { MinutePack } from "@/lib/payments/service";
import { cn } from "cn";

const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n).replace(/[  ]/g, " ")} FCFA`;

/*
 * Speaking packs (AI minutes for Talk with Coach Ish) with a Buy button each, shown under the
 * conversation-time meter (owner request 2026-11-29). Packs come from Admin → Payments. Without an
 * online payment provider the Buy buttons become a link to the Shop (which offers WhatsApp).
 */
export function SpeakingPacks({ packs, available, className }: { packs: MinutePack[]; available: boolean; className?: string }) {
  if (!packs.length) return null;
  return (
    <section aria-label="Speaking packs" className={cn("grid gap-2", className)}>
      <p className="flex items-center gap-1.5 text-sm font-bold text-brand-deep">
        <Clock className="size-4 text-primary" aria-hidden /> Need more practice? Speaking packs
      </p>
      <ul className="grid gap-2 sm:grid-cols-3">
        {packs.map((p) => (
          <li key={p.id} className="grid gap-2 rounded-2xl bg-gradient-to-br from-primary to-brand-deep p-3 text-white">
            <p className="flex items-baseline justify-between gap-2">
              <span className="font-heading text-2xl font-extrabold">{p.minutes} min</span>
              <span className="text-sm font-bold whitespace-nowrap text-white/85">{fcfa(p.priceFcfa)}</span>
            </p>
            {available ? (
              <BuyButton kind="minutes" itemId={p.id} className="h-10 w-full" />
            ) : (
              <Link href="/boutique" className="inline-flex h-10 items-center justify-center rounded-2xl bg-white font-bold text-primary">
                See in the Shop
              </Link>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Used after your monthly minutes · valid 90 days · Orange Money, Moov Money or card.</p>
    </section>
  );
}
