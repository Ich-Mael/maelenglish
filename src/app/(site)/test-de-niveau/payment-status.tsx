"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { BUTTON } from "@/components/site/ui";
import { fr } from "@/lib/diagnostic/questions";
import { placementPaymentStatusAction, simulatePlacementPaymentAction } from "./actions";
import { cn } from "cn";

/** Waits for the operator's confirmation of a Premium test payment (checks every 4 s, up to 3 minutes). French. */
export function PlacementPaymentStatus({ tx, initial }: { tx: string; initial: string }) {
  const [status, setStatus] = useState(initial);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (status !== "pending" || tries > 45) return;
    const t = setTimeout(async () => {
      const r = await placementPaymentStatusAction(tx);
      if (r) setStatus(r.status);
      setTries((n) => n + 1);
    }, 4000);
    return () => clearTimeout(t);
  }, [status, tries, tx]);

  if (status === "paid")
    return (
      <div className="grid justify-items-center gap-3 text-center">
        <CheckCircle2 className="size-16 text-primary" aria-hidden />
        <h1 className="font-heading text-3xl font-extrabold text-brand-deep">{fr("Paiement confirmé !")}</h1>
        <p className="text-ink/80">{fr("Votre test de niveau Premium est ouvert. Un reçu vous a été envoyé par email, avec un lien pour reprendre le test depuis un autre appareil.")}</p>
        <a href="/test-de-niveau/passer?reprendre=1" className={BUTTON.coral}>
          Commencer mon test <ArrowRight className="size-5" aria-hidden />
        </a>
      </div>
    );
  if (status === "failed" || status === "cancelled")
    return (
      <div className="grid justify-items-center gap-3 text-center">
        <XCircle className="size-16 text-coral" aria-hidden />
        <h1 className="font-heading text-3xl font-extrabold text-brand-deep">{fr("Le paiement n'a pas abouti")}</h1>
        <p className="text-ink/80">{fr("Rien n'a été débité pour cette tentative. Vous pouvez réessayer, avec un autre moyen de paiement ou un code d'accès.")}</p>
        <a href="/test-de-niveau/passer?reprendre=1" className={cn(BUTTON.blue, "h-12 px-5 text-base")}>
          Revenir au test
        </a>
      </div>
    );
  return (
    <div className="grid justify-items-center gap-3 text-center" role="status" aria-live="polite">
      <Loader2 className="size-14 animate-spin text-primary" aria-hidden />
      <h1 className="font-heading text-3xl font-extrabold text-brand-deep">{fr("En attente de la confirmation…")}</h1>
      <p className="max-w-md text-ink/80">
        {tries > 45
          ? fr("C'est plus long que d'habitude. Si vous avez validé le paiement sur votre téléphone, votre test s'ouvrira dès que l'opérateur l'aura confirmé : vous recevrez un email.")
          : fr("Validez le paiement sur votre téléphone si on vous le demande (Orange Money, Moov Money). Cette page se met à jour toute seule.")}
      </p>
    </div>
  );
}

/** Development only: stands in for CinetPay's page. */
export function PlacementSimulatedCheckout({ tx }: { tx: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (o: "paid" | "failed") =>
    start(async () => {
      await simulatePlacementPaymentAction(tx, o);
      router.push(`/api/payments/return?tx=${tx}`);
    });
  return (
    <div className="flex flex-wrap justify-center gap-3">
      <button type="button" disabled={pending} onClick={() => go("paid")} className="h-11 rounded-2xl bg-primary px-5 font-semibold text-white disabled:opacity-60">
        Pay (simulated)
      </button>
      <button type="button" disabled={pending} onClick={() => go("failed")} className="h-11 rounded-2xl border-2 border-coral bg-white px-5 font-bold text-coral-dark disabled:opacity-60">
        Refuse
      </button>
    </div>
  );
}
