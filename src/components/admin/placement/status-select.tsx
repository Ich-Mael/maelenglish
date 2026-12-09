"use client";

import { useState, useTransition } from "react";
import { setPlacementStatusAction } from "@/app/admin/test-de-niveau/actions";
import { cn } from "cn";

/** Follow-up status of a placement test lead (To contact / Contacted / Closed). */
export function StatusSelect({ id, status }: { id: string; status: string }) {
  const [value, setValue] = useState(status);
  const [pending, start] = useTransition();
  return (
    <select
      aria-label="Follow-up status"
      value={value}
      disabled={pending}
      onChange={(e) => {
        const s = e.target.value;
        setValue(s);
        start(() => void setPlacementStatusAction(id, s));
      }}
      className={cn("h-9 rounded-xl border-2 bg-white px-2 text-sm font-semibold", value === "new" ? "border-coral text-coral-dark" : "border-border text-brand-deep")}
    >
      <option value="new">To contact</option>
      <option value="contacted">Contacted</option>
      <option value="closed">Closed</option>
    </select>
  );
}
