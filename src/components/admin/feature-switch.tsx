"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { setFeatureAction } from "@/app/admin/actions";
import { cn } from "cn";

/** Admin → Features: one launch switch (Not launched / Launched). */
export function FeatureSwitch({ feature, label, on }: { feature: string; label: string; on: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const flip = () =>
    start(async () => {
      setError("");
      if (on && !window.confirm(`Hide « ${label} » from learners again?`)) return;
      const r = await setFeatureAction(feature, !on);
      if (!r.ok) setError(r.error);
    });
  return (
    <div className="grid justify-items-end gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`${label}: ${on ? "launched" : "not launched"}`}
        disabled={pending}
        onClick={flip}
        className={cn(
          "inline-flex h-10 items-center gap-2 rounded-full border-2 pr-4 pl-1 text-sm font-bold transition-colors disabled:opacity-60",
          on ? "border-primary bg-primary text-white" : "border-border bg-white text-ink/70 hover:border-primary/40",
        )}
      >
        <span className={cn("flex size-7 items-center justify-center rounded-full transition-colors", on ? "bg-white text-primary" : "bg-muted")}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        </span>
        {on ? "Launched" : "Not launched"}
      </button>
      {error && <p className="max-w-64 text-right text-xs font-semibold text-coral-dark">{error}</p>}
    </div>
  );
}
