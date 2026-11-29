import Link from "next/link";
import { Mic, ShieldCheck, Sparkles } from "lucide-react";
import { BuyButton } from "@/components/shop/buy-button";
import type { MinutePack } from "@/lib/payments/service";
import { cn } from "cn";

const num = (n: number) => new Intl.NumberFormat("fr-FR").format(n).replace(/[  ]/g, " ");

/** « 30 min », « 1 h », « 1 h 30 », « 2 h ». */
const duration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ""}`);

/*
 * Speaking packs (AI minutes for Talk with Coach Ish) with a Buy button each, shown under the
 * conversation-time meter (owner request 2026-11-29). Packs come from Admin → Payments. The middle
 * pack is highlighted (« Most popular »), the bigger ones show what they save per minute against the
 * smallest. Without an online payment provider the buttons become a link to the Shop (WhatsApp).
 */
export function SpeakingPacks({ packs, available, className }: { packs: MinutePack[]; available: boolean; className?: string }) {
  if (!packs.length) return null;
  const sorted = [...packs].sort((a, b) => a.minutes - b.minutes);
  const basePerMin = sorted[0].priceFcfa / sorted[0].minutes;
  const featured = sorted.length >= 2 ? sorted[Math.floor((sorted.length - 1) / 2) + (sorted.length % 2 === 0 ? 1 : 0)].id : null;
  return (
    <section aria-labelledby="speaking-packs" className={cn("grid gap-3 rounded-3xl border border-primary/10 bg-brand-soft/60 p-3 sm:p-4", className)}>
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl border-2 border-coral bg-white text-coral">
          <Mic className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="speaking-packs" className="font-heading text-lg leading-tight font-extrabold text-brand-deep">
            Need more practice?
          </h2>
          <p className="text-sm text-ink/70">Add speaking time with Coach Ish — one payment, no subscription.</p>
        </div>
      </div>

      <ul className="grid gap-2.5 pt-2 sm:grid-cols-3">
        {sorted.map((p) => {
          const perMin = Math.round(p.priceFcfa / p.minutes);
          const save = Math.round((1 - p.priceFcfa / p.minutes / basePerMin) * 100);
          const hot = p.id === featured;
          return (
            <li
              key={p.id}
              className={cn(
                "relative grid content-between gap-3 rounded-2xl p-3.5 pt-4 transition-transform",
                hot
                  ? "bg-gradient-to-br from-primary to-brand-deep text-white shadow-[0_12px_24px_-10px_rgb(20_31_77/0.55)] sm:-translate-y-1.5"
                  : "border-2 border-border bg-white text-brand-deep",
              )}
            >
              {hot && (
                <span className="absolute -top-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border-2 border-coral bg-white px-2.5 py-0.5 text-xs font-extrabold whitespace-nowrap text-coral-dark shadow-sm">
                  <Sparkles className="size-3" aria-hidden /> Most popular
                </span>
              )}
              <div className="grid gap-1">
                <p className="flex items-baseline gap-1">
                  <span className="font-heading text-4xl leading-none font-extrabold tabular-nums">{p.minutes}</span>
                  <span className={cn("text-sm font-bold", hot ? "text-white/80" : "text-ink/60")}>min</span>
                </p>
                <p className={cn("text-xs", hot ? "text-white/75" : "text-muted-foreground")}>
                  {p.minutes >= 60 ? `${duration(p.minutes)} of conversation` : "A few calls"}
                </p>
              </div>
              <div className="grid gap-1">
                <p className="font-heading text-xl font-extrabold tabular-nums">
                  {num(p.priceFcfa)} <span className="text-sm font-bold">FCFA</span>
                </p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className={cn("tabular-nums", hot ? "text-white/75" : "text-muted-foreground")}>{num(perMin)} FCFA / min</span>
                  {save >= 5 && (
                    <span className={cn("rounded-full px-2 py-0.5 font-extrabold", hot ? "bg-white text-primary" : "bg-brand-soft text-primary")}>Save {save}%</span>
                  )}
                </p>
              </div>
              {available ? (
                <BuyButton kind="minutes" itemId={p.id} className="h-11 w-full" />
              ) : (
                <Link href="/boutique" className={cn("inline-flex h-11 items-center justify-center rounded-2xl font-bold", hot ? "bg-white text-primary" : "bg-brand-soft text-primary")}>
                  See in the Shop
                </Link>
              )}
            </li>
          );
        })}
      </ul>

      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink/65">
        <ShieldCheck className="size-4 text-primary" aria-hidden />
        <span>Secure payment: Orange Money, Moov Money or card.</span>
        <span>Used after your monthly minutes · valid 90 days.</span>
      </p>
    </section>
  );
}
