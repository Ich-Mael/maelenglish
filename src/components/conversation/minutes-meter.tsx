import Link from "next/link";
import { Clock, ShoppingBag } from "lucide-react";
import { cn } from "cn";

/*
 * « Talk with Coach Ish » time left: the learner's monthly AI minutes (bar + « 12 of 20 min left
 * this month ») and, apart, the minutes they bought (« + 30 bought min · expire 12 Feb ») — used
 * once the monthly ones are spent. Red when little is left. Always a « Buy minutes » link to the
 * Shop (owner decision 2026-11-29). No hooks: server or client.
 *
 * `left` = everything left (monthly + bought), `bought` = the bought part.
 */
export function MinutesMeter({
  left,
  cap,
  bought = 0,
  boughtExpiresAt = null,
  tone = "light",
  className,
}: {
  left: number;
  cap: number;
  bought?: number;
  boughtExpiresAt?: string | null;
  tone?: "light" | "dark";
  className?: string;
}) {
  const b = Math.max(0, Math.floor(bought));
  const monthly = Math.max(0, Math.floor(left - bought));
  const c = Math.max(monthly, Math.round(cap));
  const total = monthly + b;
  const pct = c ? Math.min(100, (monthly / c) * 100) : 0;
  const low = total < 3 || (b === 0 && pct < 20);
  const dark = tone === "dark";
  const expires = boughtExpiresAt ? new Date(boughtExpiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : null;
  return (
    <div
      className={cn("grid gap-1.5", className)}
      role="group"
      aria-label={`Conversation time: ${monthly} of ${c} minutes left this month${b ? `, plus ${b} bought minutes` : ""}`}
    >
      <p className={cn("flex items-center justify-between gap-2 text-sm", dark ? "text-white/85" : "text-ink/80")}>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Clock className={cn("size-4", low ? "text-coral" : dark ? "text-white" : "text-primary")} aria-hidden /> Conversation time
        </span>
        <span className={cn("font-bold tabular-nums", low ? (dark ? "text-coral" : "text-coral-dark") : dark ? "text-white" : "text-primary")}>
          {monthly} of {c} min left this month
        </span>
      </p>
      <span className={cn("h-2 overflow-hidden rounded-full", dark ? "bg-white/15" : "bg-muted")} aria-hidden>
        <span
          className={cn("block h-full rounded-full", low ? "bg-coral" : dark ? "bg-white" : "bg-gradient-to-r from-primary to-brand-deep")}
          style={{ width: `${pct}%` }}
        />
      </span>
      <p className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs", dark ? "text-white/70" : "text-muted-foreground")}>
        <span>
          {b > 0 ? (
            <>
              <span className={cn("font-bold tabular-nums", dark ? "text-white" : "text-primary")}>+ {b} bought min</span>
              {expires ? ` · ${monthly === 0 ? "in use" : "used after the monthly ones"} · first ones expire ${expires}` : null}
            </>
          ) : total === 0 ? (
            "Your monthly minutes come back on the 1st."
          ) : low ? (
            "Almost used up for this month: they come back on the 1st."
          ) : null}
        </span>
        <Link href="/boutique" className={cn("inline-flex items-center gap-1 font-bold underline", dark ? "text-white" : "text-primary")}>
          <ShoppingBag className="size-3.5" aria-hidden /> Buy minutes
        </Link>
      </p>
    </div>
  );
}
