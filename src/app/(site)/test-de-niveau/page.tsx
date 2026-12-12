import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { Clock, Headphones, MessagesSquare, SpellCheck } from "lucide-react";
import { FeatureGate } from "@/components/features/feature-gate";
import { Container, Pill } from "@/components/site/ui";
import { fr } from "@/lib/diagnostic/questions";
import { premiumOffer } from "@/lib/placement/premium";
import { StartLinks } from "./start-links";

export const metadata: Metadata = {
  title: "Test de niveau d'anglais professionnel gratuit",
  description: "Gratuit, en 25 minutes : votre niveau d'anglais professionnel (A1 à C1) en grammaire, vocabulaire et écoute. En Premium : une conversation avec Team Ish, une analyse détaillée et votre feuille de route sur 3 mois.",
  alternates: { canonical: "/test-de-niveau" },
};

const PROMISES = [
  { icon: SpellCheck, title: "Grammaire et vocabulaire", text: "30 questions du monde du travail, de A1 à C1." },
  { icon: Headphones, title: "Écoute et prononciation", text: "5 audios avec des accents variés (Ghana, Nigeria, international)." },
  { icon: MessagesSquare, title: "Premium : votre oral et votre plan", text: "Une conversation de 3 minutes avec Team Ish, vos phrases corrigées et une feuille de route sur 3 mois relue par un coach." },
];

async function Start() {
  await connection();
  const offer = await premiumOffer();
  return (
    <div className="grid gap-4 rounded-[2rem] border border-border bg-card p-6 sm:p-8">
      <StartLinks premiumLabel={`Premium · ${offer.priceFcfa > 0 ? `${offer.priceFcfa.toLocaleString("fr-FR")} FCFA` : "avec un code"}`} />
      <p className="text-sm text-muted-foreground">{fr("Gratuit : votre niveau et votre score. Premium : en plus, une conversation avec Team Ish, une analyse détaillée et votre feuille de route sur 3 mois. Le test s'ouvre en plein écran ; vous choisissez la version au début.")}</p>
    </div>
  );
}

/** Placement test (owner spec PLACEMENT_TEST_SPEC.md, decisions 2026-12-08): public, no account. */
export default function PlacementPage() {
  // Gated here, not in a layout: emailed result links (/test-de-niveau/resultat/…) keep working.
  return (
    <FeatureGate feature="placement" locale="fr">
      <section className="bg-[#F0F4FB] py-10 sm:py-16">
        <Container className="grid items-start gap-10 lg:grid-cols-[1fr_0.5fr]">
          <div className="grid gap-6">
            <div className="grid gap-3">
              <Pill>Test de niveau · gratuit ou Premium · 25 minutes</Pill>
              <h1 className="font-heading text-4xl leading-[1.05] font-extrabold text-brand-deep sm:text-5xl">
                {fr("Quel est votre niveau d'anglais")} <span className="text-coral">professionnel</span> ?
              </h1>
              <p className="max-w-2xl text-lg text-ink/75">{fr("Découvrez votre niveau (A1 à C1), vos points forts et vos priorités, avec le programme MaelEnglish fait pour vous.")}</p>
            </div>
            <Suspense fallback={<div className="h-40 animate-pulse rounded-[2rem] bg-white" />}>
              <Start />
            </Suspense>
          </div>
          <aside className="no-print grid gap-4 lg:sticky lg:top-24">
            {PROMISES.map((p) => (
              <div key={p.title} className="flex gap-4 rounded-3xl border border-[#E3E7F0] bg-white p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-coral bg-white text-coral shadow-[0_4px_0_0_var(--color-coral)]">
                  <p.icon className="size-5" aria-hidden />
                </span>
                <div>
                  <p className="font-bold text-brand-deep">{p.title}</p>
                  <p className="text-sm text-muted-foreground">{fr(p.text)}</p>
                </div>
              </div>
            ))}
            <p className="flex items-center gap-2 px-2 text-sm text-muted-foreground">
              <Clock className="size-4 text-primary" aria-hidden /> {fr("Résultat immédiat, envoyé aussi par email. Indicatif : ne remplace pas le TOEIC ou l'IELTS.")}
            </p>
          </aside>
        </Container>
      </section>
    </FeatureGate>
  );
}
