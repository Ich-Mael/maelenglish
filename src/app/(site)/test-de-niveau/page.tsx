import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowRight, Check, Clock, Crown, Headphones, MessagesSquare, SpellCheck } from "lucide-react";
import { FeatureGate } from "@/components/features/feature-gate";
import { BUTTON, Container, Pill } from "@/components/site/ui";
import { cn } from "@/lib/utils";
import { fr } from "@/lib/diagnostic/questions";
import { premiumOffer } from "@/lib/placement/premium";
import { StartLink } from "./start-links";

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
  const price = offer.priceFcfa > 0 ? `${offer.priceFcfa.toLocaleString("fr-FR")} FCFA` : "Avec un code";
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Version
        title="Test gratuit"
        price="0 FCFA"
        items={["Votre niveau (A1 à C1)", "Votre score"]}
        cta={
          <StartLink className={cn(BUTTON.coral, "w-full")}>
            Commencer <ArrowRight className="size-5" aria-hidden />
          </StartLink>
        }
      />
      <Version
        premium
        title="Test Premium"
        price={price}
        items={["Tout le test gratuit", "Une conversation avec Team Ish", "Une analyse détaillée", "Votre feuille de route sur 3 mois"]}
        cta={
          <StartLink premium className={cn(BUTTON.blue, "w-full")}>
            <Crown className="size-5" aria-hidden /> Choisir Premium
          </StartLink>
        }
      />
    </div>
  );
}

/** A version of the test (free / Premium): what it gives, its price and its start button, pinned to the bottom so both cards' buttons line up. */
function Version({ title, price, items, cta, premium }: { title: string; price: string; items: string[]; cta: React.ReactNode; premium?: boolean }) {
  return (
    <div
      className={cn(
        "relative flex flex-col gap-5 rounded-3xl border-2 bg-white p-6",
        premium ? "border-primary shadow-[0_8px_0_0_var(--color-primary)]" : "border-[#E3E7F0]",
      )}
    >
      {premium && (
        <span className="absolute -top-3 right-5 rounded-full bg-primary px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">Le plus complet</span>
      )}
      <div className="grid gap-1">
        <p className="flex items-center gap-2 font-heading text-xl font-extrabold text-brand-deep">
          {premium && <Crown className="size-5 text-primary" aria-hidden />}
          {title}
        </p>
        <p className="font-heading text-2xl font-extrabold text-primary">{price}</p>
      </div>
      <ul className="grid gap-2.5 border-t border-[#E3E7F0] pt-4">
        {items.map((t) => (
          <li key={t} className="flex items-start gap-2 text-ink/80">
            <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden /> {t}
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-1">{cta}</div>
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
            <Suspense fallback={<div className="h-80 animate-pulse rounded-3xl bg-white" />}>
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
