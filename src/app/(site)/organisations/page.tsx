import type { Metadata } from "next";
import { BarChart3, Briefcase, FileText, Gauge, Handshake, Landmark, Layers, MessagesSquare, Plane, Users } from "lucide-react";
import { FOUNDER } from "@/lib/content";
import { LANDING } from "@/lib/landing";
import { waLink } from "@/lib/site";
import { Container, IconCard, Pill, SectionHead, WhatsAppButton } from "@/components/site/ui";
import { FounderCard } from "@/components/site/founder";
import { OrganizationLogos, ResultCard } from "@/components/site/testimonials";
import { OrgForm } from "./org-form";

/* For organisations (owner spec LANDING_PAGE_REWRITE_SPEC.md §6): team training, and a proposal request form. */

export const metadata: Metadata = {
  title: "Formation d'anglais professionnel pour les organisations",
  description: "ONG, entreprises minières, banques, institutions : formez vos équipes à l'anglais de leur métier, avec un suivi des progrès et un rapport pour l'organisation.",
  alternates: { canonical: "/organisations" },
};

const ORG_WA = waLink(`Bonjour ${FOUNDER.nickname}, je souhaite former une équipe de mon organisation à l'anglais professionnel.`);

const SITUATIONS = [
  { icon: Landmark, text: "Réunions avec les bailleurs et le siège" },
  { icon: FileText, text: "Rapports et présentations" },
  { icon: Plane, text: "Missions de partenaires" },
  { icon: Handshake, text: "Négociation avec les fournisseurs" },
  { icon: Briefcase, text: "Recrutement international" },
];

const STEPS = [
  { icon: Gauge, title: "Test de niveau", text: "Chaque collaborateur passe le test de niveau." },
  { icon: Layers, title: "Groupes de niveau", text: "Un programme par groupe de niveau, autour de vos situations réelles." },
  { icon: MessagesSquare, title: "Séances et pratique", text: `Des séances avec ${FOUNDER.nickname} et de la pratique sur la plateforme.` },
  { icon: BarChart3, title: "Rapport de progression", text: "Un rapport pour l’organisation, pour suivre les progrès de chacun." },
];

const RECEIVES = ["Les niveaux de départ et d’arrivée (CECRL)", "Le taux de participation", "Un rapport final"];

export default function OrganisationsPage() {
  return (
    <>
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -top-48 -right-40 size-[34rem] bg-[radial-gradient(closest-side,var(--color-coral-soft),transparent)]" />
        <Container className="relative grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.3fr_1fr] lg:py-20">
          <div>
            <Pill>Organisations</Pill>
            <h1 className="mt-4 text-4xl leading-[1.05] font-extrabold text-brand-deep text-balance sm:text-5xl">
              Formez vos équipes à <span className="text-coral">l’anglais de leur métier</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground text-pretty">
              ONG, entreprises minières, banques, institutions : vos équipes travaillent avec des partenaires anglophones. Nous les préparons à leurs situations réelles.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#proposition" className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border-2 border-coral bg-white px-6 text-[19px] font-bold text-coral shadow-[0_6px_0_0_var(--color-coral)] transition hover:bg-coral-soft active:translate-y-1 active:shadow-[0_2px_0_0_var(--color-coral)]">
                Demander une proposition
              </a>
              <WhatsAppButton href={ORG_WA} variant="outline" cta="whatsapp-organisations" className="[&>svg]:text-[#25D366]">
                En parler sur WhatsApp
              </WhatsAppButton>
            </div>
            <div className="mt-8">
              <p className="mb-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">Votre formateur</p>
              <FounderCard className="w-fit" />
            </div>
          </div>
          <IconCard icon={<Briefcase aria-hidden />} title="Situations couvertes" titleAs="h2">
            <ul className="grid gap-3">
              {SITUATIONS.map((s) => (
                <li key={s.text} className="flex items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-primary">
                    <s.icon className="size-5" aria-hidden />
                  </span>
                  <span className="font-semibold text-ink/85">{s.text}</span>
                </li>
              ))}
            </ul>
          </IconCard>
        </Container>
      </section>

      <section className="bg-brand-soft/60 py-16 sm:py-20">
        <Container>
          <SectionHead pill="Comment ça marche" title="Un parcours pour chaque collaborateur" />
          <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="reveal flex">
                <IconCard icon={<s.icon aria-hidden />} title={`${i + 1}. ${s.title}`} className="w-full">
                  <p>{s.text}</p>
                </IconCard>
              </li>
            ))}
          </ol>
          <IconCard icon={<Users aria-hidden />} title="Ce que l’organisation reçoit" className="reveal mx-auto mt-10 max-w-3xl">
            <ul className="grid gap-2 sm:grid-cols-3">
              {RECEIVES.map((r) => (
                <li key={r} className="rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-brand-deep">
                  {r}
                </li>
              ))}
            </ul>
          </IconCard>
        </Container>
      </section>

      {(LANDING.organizations.length > 0 || LANDING.organizationTestimonials.length > 0) && (
        <section className="py-16 sm:py-20">
          <Container>
            <SectionHead pill="Références" title="Ils nous font confiance" />
            {LANDING.organizationTestimonials.length > 0 && (
              <div className="grid gap-5 md:grid-cols-3">
                {LANDING.organizationTestimonials.map((t, i) => (
                  <ResultCard key={t.name} t={t} i={i} />
                ))}
              </div>
            )}
            <OrganizationLogos title="Ils ont formé leurs équipes avec MaelEnglish" />
          </Container>
        </section>
      )}

      <section id="proposition" className="scroll-mt-20 py-16 sm:py-20">
        <Container className="max-w-3xl">
          <SectionHead pill="Proposition" title="Demander une proposition" text="Quelques informations, et nous revenons vers vous avec une proposition adaptée à votre équipe." />
          <div className="relative rounded-3xl border-2 border-border bg-card p-5 sm:p-8">
            <OrgForm />
          </div>
          <p className="mt-6 text-center text-muted-foreground">
            Vous préférez en parler directement ?{" "}
            <a href={ORG_WA} target="_blank" rel="noopener" data-cta="whatsapp-organisations-form" className="font-semibold text-primary underline">
              Écrivez-nous sur WhatsApp
            </a>
          </p>
        </Container>
      </section>
    </>
  );
}
