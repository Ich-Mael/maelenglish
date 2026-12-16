"use client";

import { useState, useTransition } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { sendRequestedCodeAction } from "@/app/admin/test-de-niveau/actions";

/**
 * Answers a Premium code request (no online payment yet): creates the person's one-use code, emails
 * it with the link to their test, then shows the code and a WhatsApp button with a ready message.
 */
export function SendCodeButton({ attemptId, sentCode }: { attemptId: string; sentCode?: string }) {
  const [res, setRes] = useState<{ code: string; emailed: boolean; whatsapp: string } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const send = () => {
    if (sentCode && !confirm(`A code (${sentCode}) was already sent. Create and send a new one?`)) return;
    start(async () => {
      setError("");
      const r = await sendRequestedCodeAction(attemptId);
      if (!r.ok) return setError(r.error);
      setRes(r);
    });
  };
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={send} disabled={pending} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-sm font-bold text-white hover:bg-brand-dark disabled:opacity-60">
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <KeyRound className="size-4" aria-hidden />}
          {sentCode ? "Send a new code" : "Send the code"}
        </button>
        {sentCode && !res && <span className="text-sm text-muted-foreground">Sent: <span className="font-mono font-bold text-brand-deep">{sentCode}</span></span>}
      </div>
      {res && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-lg bg-brand-soft px-2 py-1 font-mono font-bold tracking-widest text-brand-deep">{res.code}</span>
          <span className="text-muted-foreground">{res.emailed ? "Emailed with the link to their test." : "Email not sent (email isn't configured): send it on WhatsApp."}</span>
          {res.whatsapp && (
            <a href={res.whatsapp} target="_blank" rel="noopener" className="inline-flex h-8 items-center rounded-xl border-2 border-border px-3 font-semibold text-brand-deep hover:border-primary/40">
              Send on WhatsApp
            </a>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-coral-dark">{error}</p>}
    </div>
  );
}
