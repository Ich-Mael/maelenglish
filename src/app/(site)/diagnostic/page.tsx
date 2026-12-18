import { FeatureGate } from "@/components/features/feature-gate";
import type { Metadata } from "next";
import { HeartHandshake, ListChecks, Sparkles } from "lucide-react";
import { Container, IconCard, Pill } from "@/components/site/ui";
import { FounderCard } from "@/components/site/founder";
import { fr } from "@/lib/diagnostic/questions";
import { DiagnosticApp } from "./diagnostic-app";

export const metadata: Metadata = {
  title: "Diagnostic gratuit : qu'est-ce qui freine votre anglais ?",
  description: "En 8 minutes, découvrez ce qui freine vraiment votre anglais professionnel et recevez un rapport personnalisé avec la méthode adaptée à votre profil.",
  alternates: { canonical: "/diagnostic" },
};

const PROMISES = [
  { icon: ListChecks, title: "6 courtes parties", text: "Votre parcours scolaire, vos essais, ce que vous ressentez, votre travail, vos objectifs." },
  { icon: Sparkles, title: "Un rapport personnalisé", text: "Votre profil d'apprenant, ce qui vous freine vraiment, vos atouts et la méthode adaptée." },
  { icon: HeartHandshake, title: "Sans jugement", text: "Le problème vient le plus souvent de la méthode, pas de vous. On commence par comprendre." },
];

/** Learning-path diagnostic (owner spec DIAGNOSTIC_SPEC.md, 2026-11-23): public, no account. */
export default function DiagnosticPage() {
  // Gated here, not in a layout: emailed report links (/diagnostic/rapport/…) keep working.
  return (
    <FeatureGate feature="diagnostic" locale="fr">
    <section className="bg-[#F0F4FB] py-10 sm:py-16">
      <Container className="grid items-start gap-10 lg:grid-cols-[1fr_0.55fr]">
        <div className="grid gap-6">
          <div className="grid gap-3">
            <Pill>Diagnostic gratuit · 8 minutes</Pill>
            <h1 className="font-heading text-4xl leading-[1.05] font-extrabold text-brand-deep sm:text-5xl">{fr("Qu'est-ce qui freine")} <span className="text-coral">votre anglais</span> ?</h1>
            <p className="max-w-2xl text-lg text-ink/75">{fr("Répondez à quelques questions sur votre parcours : votre rapport vous explique ce qui vous bloque vraiment, et comment avancer.")}</p>
          </div>
          <DiagnosticApp />
        </div>
        <aside className="no-print grid gap-4 lg:sticky lg:top-24">
          {PROMISES.map((p, i) => (
            <IconCard key={p.title} icon={<p.icon aria-hidden />} title={`${i + 1}. ${p.title}`} titleAs="p" bodyClassName="text-sm">
              <p>{fr(p.text)}</p>
            </IconCard>
          ))}
          <FounderCard className="w-fit" />
        </aside>
      </Container>
    </section>
    </FeatureGate>
  );
}
