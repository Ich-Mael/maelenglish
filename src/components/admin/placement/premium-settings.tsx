"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound, Loader2 } from "lucide-react";
import { createCodesAction, savePremiumPriceAction, setCodeActiveAction } from "@/app/admin/test-de-niveau/actions";
import { btn, inputCls } from "@/components/admin/ui";
import { cn } from "cn";

type CodeRow = { id: string; code: string; label: string; uses: number; maxUses: number; expiresAt: string | null; active: boolean; createdAt: string };

/**
 * The Premium placement test (owner decision 2026-12-12): its price (paid online by visitors through
 * CinetPay) and the access codes the team hands out (Mobile Money / WhatsApp payments, partners, gifts).
 */
export function PremiumSettings({ price, online, codes }: { price: number; online: boolean; codes: CodeRow[] }) {
  const [value, setValue] = useState(String(price));
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ count: 1, label: "", maxUses: 1, expiresAt: "" });
  const [created, setCreated] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const fmt = (c: string) => c.replace(/^(.{4})(.+)$/, "$1-$2");
  const savePrice = () =>
    start(async () => {
      const r = await savePremiumPriceAction(value);
      setMsg(r.ok ? "Price saved." : r.error);
    });
  const create = () =>
    start(async () => {
      setMsg("");
      const r = await createCodesAction(form);
      if (!r.ok) return setMsg(r.error);
      setCreated(r.codes);
    });
  const toggle = (id: string, active: boolean) =>
    start(async () => {
      const r = await setCodeActiveAction(id, active);
      if (!r.ok) setMsg(r.error);
    });
  return (
    <section className="grid gap-4 rounded-2xl border border-border bg-card p-4">
      <div className="grid gap-1">
        <h2 className="font-heading text-lg font-extrabold text-brand-deep">Premium test</h2>
        <p className="text-sm text-muted-foreground">
          The free test gives the level and score. Premium adds the read-aloud check, the Team Ish call, the detailed feedback and the 3-month roadmap you review. Visitors pay online (no account) or enter an access code.
          {online ? "" : " Online payment is off (no CinetPay keys, or price 0): codes only."}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Price (FCFA, 0 = codes only)</span>
          <input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} className={cn(inputCls, "w-40")} />
        </label>
        <button type="button" onClick={savePrice} disabled={pending} className={btn.primary}>
          Save the price
        </button>
      </div>

      <div className="grid gap-3 rounded-xl border border-border p-3">
        <p className="flex items-center gap-2 font-bold text-brand-deep">
          <KeyRound className="size-4" aria-hidden /> New access codes
        </p>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto_auto] sm:items-end">
          <label className="grid gap-1 text-sm">
            <span className="font-medium">For (staff note)</span>
            <input value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} placeholder="e.g. Awa T. — paid by Orange Money" className={inputCls} />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Codes</span>
            <input type="number" min={1} max={50} value={form.count} onChange={(e) => setForm((f) => ({ ...f, count: Number(e.target.value) }))} className={cn(inputCls, "w-20")} />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Uses each</span>
            <input type="number" min={1} max={500} value={form.maxUses} onChange={(e) => setForm((f) => ({ ...f, maxUses: Number(e.target.value) }))} className={cn(inputCls, "w-20")} />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Expires (optional)</span>
            <input type="date" value={form.expiresAt} onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))} className={cn(inputCls, "w-auto")} />
          </label>
          <button type="button" onClick={create} disabled={pending} className={btn.primary}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Create
          </button>
        </div>
        {created.length > 0 && (
          <div className="grid gap-2 rounded-xl bg-brand-soft p-3">
            <p className="text-sm font-semibold text-brand-deep">New codes — send them to the person (they enter it on « Choisir Premium »):</p>
            <p className="font-mono text-lg font-bold tracking-widest text-primary">{created.map(fmt).join("  ")}</p>
            <button type="button" onClick={() => void navigator.clipboard?.writeText(created.map(fmt).join("\n"))} className={cn(btn.secondary, "w-fit")}>
              <Copy className="size-4" aria-hidden /> Copy
            </button>
          </div>
        )}
      </div>

      {msg && (
        <p className="text-sm font-semibold text-brand-deep" role="status">
          {msg}
        </p>
      )}

      {codes.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-2">Code</th>
                <th className="py-1 pr-2">For</th>
                <th className="py-1 pr-2">Used</th>
                <th className="py-1 pr-2">Expires</th>
                <th className="py-1" />
              </tr>
            </thead>
            <tbody>
              {codes.map((c) => {
                const expired = !!c.expiresAt && new Date(c.expiresAt) < new Date();
                return (
                  <tr key={c.id} className={cn("border-t border-border", (!c.active || expired || c.uses >= c.maxUses) && "text-muted-foreground")}>
                    <td className="py-1.5 pr-2 font-mono font-bold tracking-wider">{fmt(c.code)}</td>
                    <td className="py-1.5 pr-2">{c.label || "—"}</td>
                    <td className="py-1.5 pr-2 tabular-nums">
                      {c.uses} / {c.maxUses}
                    </td>
                    <td className="py-1.5 pr-2">{c.expiresAt ? new Date(c.expiresAt).toLocaleDateString("en-GB") : "—"}{expired ? " (expired)" : ""}</td>
                    <td className="py-1.5 text-right">
                      <button type="button" disabled={pending} onClick={() => toggle(c.id, !c.active)} className="text-xs font-semibold text-primary underline">
                        {c.active ? "Turn off" : "Turn on"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
