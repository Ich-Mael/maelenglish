import type { Metadata } from "next";
import Link from "next/link";
import { preload } from "react-dom";
import { WhenLaunched } from "@/components/features/feature-gate";
import { ArrowRight, BadgeCheck, Briefcase, Building2, ChevronDown, Clock, Crown, Gauge, Headphones, Laptop, MessagesSquare, Mic, Plus, Presentation, Smartphone, Sparkles, Stethoscope, UserRound, Users, Video } from "lucide-react";
import { fr } from "@/lib/diagnostic/questions";
import { findProgram, shortProgramName, type Program } from "@/lib/catalog";
import { FOUNDER, METHOD_STEPS } from "@/lib/content";
import { LANDING, priceLabel } from "@/lib/landing";
import { signupHref, waLink } from "@/lib/site";
import { ICONS } from "@/components/site/icons";
import { Photo } from "@/components/site/photo";
import { BUTTON, Container, IconCard, WhatsAppButton } from "@/components/site/ui";
import { JsonLd, organizationJsonLd, personJsonLd } from "@/components/site/json-ld";
import { COACH_WA, FounderSection } from "@/components/site/founder";
import { HeroVideo } from "@/components/site/hero-video";
import { OrganizationLogos, TestimonialList } from "@/components/site/testimonials";
import { cn } from "cn";

/*
 * Home page (owner spec LANDING_PAGE_REWRITE_SPEC.md, 2026-12-18): Ismaël at the centre, one free way in
 * (the placement test) and one human one (WhatsApp). Owner decisions on top of the spec: the preloader
 * stays, and the free diagnostic stays on the home page, just below the programmes.
 * Variable content (prices, testimonials, logos, FAQ answers, video) lives in src/lib/landing.ts.
 */

export const metadata: Metadata = {
  title: { absolute: "MaelEnglish — Anglais professionnel avec Coach Ish, contrôleur aérien et formateur TEFL" },
  description: "Parlez l'anglais de votre métier : réunions, rapports, entretiens. Programmes en ligne et coaching avec Ismaël Zerbo, contrôleur aérien certifié TEFL. Test de niveau gratuit.",
  alternates: { canonical: "/" },
};

export default function HomePage() {
  return (
    <>
      <JsonLd data={organizationJsonLd()} />
      <JsonLd data={personJsonLd()} />
      <Hero />
      <Problem />
      <FounderSection />
      <Method />
      <Programmes />
      <WhenLaunched feature="diagnostic">
        <DiagnosticBand />
      </WhenLaunched>
      <Proofs />
      <Pricing />
      <WhenLaunched feature="placement">
        <PlacementBand />
      </WhenLaunched>
      <Faq />
      <FinalCta />
    </>
  );
}

/** The main free action, in blue: the placement test once launched, else the sign-up form. */
function TestButton({ className, where, label = "Tester mon niveau d'anglais" }: { className?: string; where: string; label?: string }) {
  const cls = cn(BUTTON.blue, "hero-shine relative overflow-hidden text-lg font-bold", className);
  return (
    <WhenLaunched
      feature="placement"
      fallback={
        <Link href={signupHref()} className={cls} data-cta={`signup-${where}`}>
          Demander mon inscription <ArrowRight className="size-5" aria-hidden />
        </Link>
      }
    >
      <Link href="/test-de-niveau" className={cn(cls, "group")} data-cta={`test-${where}`}>
        <Gauge className="size-5 shrink-0" aria-hidden /> {label}
        <ArrowRight className="size-5 shrink-0 transition group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden />
      </Link>
    </WhenLaunched>
  );
}

const HERO_FACTS = [
  { icon: Users, text: "+100 professionnels à l’aise en anglais" },
  { icon: Building2, text: "ONG, secteur minier, aviation" },
  { icon: BadgeCheck, text: "Coach certifié TEFL" },
  { icon: Smartphone, text: "100 % en ligne, sur téléphone" },
];

/** The banner's scenes (owner request 2026-12-18): one profession each, its photo, where the phrase is said. */
/** `photo` = public/images/hero/<photo>-{960,1600,2400}.webp + -1600.jpg, made with sharp from Pexels originals (free
 *  licence; owner choices 2026-12-18): health 19131214 and finance 6693667 (both mirrored so the person stands on the
 *  right, away from the text), business 9301156, aviation 3140204, logistics 14020705. 5 scenes × 6 s = 30 s
 *  (`.hero-scenes` in globals.css: change the timings there if the number of scenes changes). */
const HERO_SCENES = [
  { slug: "health", where: "Avec un patient", photo: "health", pos: "70% 20%" },
  { slug: "business", where: "En réunion", photo: "business", pos: "65% center" },
  { slug: "aviation", where: "En cabine", photo: "aviation", pos: "center 45%" },
  { slug: "finance", where: "Avec la direction", photo: "finance", pos: "70% 40%" },
  { slug: "logistics", where: "À la douane", photo: "logistics", pos: "center 60%" },
] as const;

/**
 * Section heading of the home page (redesign 2026-12-18): left-aligned, with a big outlined number.
 * `dark` = on the navy background.
 */
function Head({ n, kicker, title, text, dark, id, className }: { n: string; kicker: string; title: React.ReactNode; text?: string; dark?: boolean; id?: string; className?: string }) {
  return (
    <div className={cn("reveal mb-10 flex items-start gap-4 sm:gap-6", className)}>
      <span aria-hidden className={cn("mt-1 hidden font-heading text-7xl leading-[0.8] font-extrabold text-transparent sm:block lg:text-8xl", dark ? "[-webkit-text-stroke:1.5px_rgb(255_255_255/0.35)]" : "[-webkit-text-stroke:1.5px_rgb(54_79_171/0.45)]")}>
        {n}
      </span>
      <div className="min-w-0 max-w-2xl">
        <p className={cn("flex items-center gap-2 text-xs font-bold tracking-[0.14em] uppercase", dark ? "text-[#ffb4b4]" : "text-coral-dark")}>
          <span aria-hidden className="h-0.5 w-6 rounded-full bg-coral" /> {kicker}
        </p>
        <h2 id={id} className={cn("mt-2 text-3xl leading-[1.05] font-extrabold text-balance sm:text-4xl lg:text-[2.75rem]", dark ? "text-white" : "text-brand-deep")}>
          {title}
        </h2>
        {text && <p className={cn("mt-3 text-lg text-pretty", dark ? "text-white/75" : "text-muted-foreground")}>{text}</p>}
      </div>
    </div>
  );
}

/*
 * Banner (owner requests 2026-12-18): the scene photo takes the full width as the background, under a navy veil
 * (darkest behind the text) so the white slogan stays readable. Four professions take turns (CSS only:
 * `.hero-scenes` in globals.css, 24 s, 6 s a scene; reduced motion = the first one): photo + a dialogue box
 * with a real phrase of the job. No founder photo (he has his own section), no « Anglais professionnel » label.
 * The veils are inline styles so they never depend on a stylesheet rebuild.
 */
const VEIL_WIDE = "linear-gradient(to right, rgb(20 31 77 / 0.94) 0%, rgb(20 31 77 / 0.86) 30%, rgb(20 31 77 / 0.5) 58%, rgb(20 31 77 / 0.15) 100%)";
const VEIL_TALL = "linear-gradient(to bottom, rgb(20 31 77 / 0.9) 0%, rgb(20 31 77 / 0.78) 45%, rgb(20 31 77 / 0.55) 70%, rgb(20 31 77 / 0.85) 100%)";

function Hero() {
  const scenes = HERO_SCENES.flatMap((sc) => {
    const p = findProgram(sc.slug);
    const ph = p?.phrases[0];
    return p && ph ? [{ ...sc, p, ph }] : [];
  });
  return (
    // Fills the first screen under the 72 px header (owner request: no empty band below the banner).
    <section className="relative isolate flex flex-col overflow-clip bg-brand-deep" style={{ minHeight: "calc(100svh - 72px)" }}>
      {/* The scenes: full-width photo + veil + dialogue box. */}
      <div className="hero-scenes absolute inset-0 -z-10 grid">
        {scenes.map((sc, i) => (
          <div key={sc.slug} className="relative col-start-1 row-start-1 overflow-hidden" aria-hidden={i > 0 || undefined} style={{ "--d": i * 6 - 1 } as React.CSSProperties}>
            <div className="absolute inset-0">
              <SceneImage name={sc.photo} position={sc.pos} eager={i === 0} />
            </div>
            <div aria-hidden className="absolute inset-0 lg:hidden" style={{ background: VEIL_TALL }} />
            <div aria-hidden className="absolute inset-0 hidden lg:block" style={{ background: VEIL_WIDE }} />
            <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/3" style={{ background: "linear-gradient(to top, rgb(20 31 77 / 0.55), transparent)" }} />
          </div>
        ))}
      </div>

      {/* The text, on the darkest part of the veil. Bottom padding on phones leaves room for the dialogue box. */}
      <div className="relative flex flex-1 flex-col justify-center">
      <Container className="relative grid items-center gap-x-10 pt-12 pb-14 sm:pt-16 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_25rem] lg:pt-16 lg:pb-8">
        <div className="hero-in max-w-xl text-white lg:flex lg:flex-col lg:self-stretch">
          {/* The slogan builds word by word, then a coral stroke draws under « Your Profession ». */}
          <h1 lang="en" aria-label="Speak the Language of Your Profession" className="hero-words lg:my-auto text-[2.8rem] leading-[1] font-extrabold tracking-tight text-white [text-shadow:0_2px_24px_rgb(0_0_0/0.25)] sm:text-6xl lg:text-[4.6rem] lg:leading-[0.98]">
            <span aria-hidden className="block">
              {["Speak", "the"].map((w, i) => (
                <span key={w} className="hero-word" style={{ "--i": i } as React.CSSProperties}>
                  {w}{" "}
                </span>
              ))}
            </span>
            <span aria-hidden className="block">
              {["Language", "of"].map((w, i) => (
                <span key={w} className="hero-word" style={{ "--i": i + 2 } as React.CSSProperties}>
                  {w}{" "}
                </span>
              ))}
            </span>
            <span aria-hidden className="hero-profession relative mt-1 inline-block whitespace-nowrap text-coral">
              {["Your", "Profession"].map((w, i) => (
                <span key={w} className="hero-word" style={{ "--i": i + 4 } as React.CSSProperties}>
                  {w}
                  {i === 0 ? " " : ""}
                </span>
              ))}
              <svg viewBox="0 0 300 16" preserveAspectRatio="none" className="hero-stroke pointer-events-none absolute -bottom-2 left-0 h-3 w-full text-coral sm:-bottom-3 sm:h-4" aria-hidden>
                <path d="M3 11 C 60 3, 140 3, 200 7 S 280 12, 297 5" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" pathLength={1} />
              </svg>
            </span>
          </h1>
          {/* One action, right under the slogan (owner requests 2026-12-18): the free test, no WhatsApp button here. */}
          <div className="mt-9 grid w-full gap-2.5 sm:w-fit">
            <TestButton where="hero" label="Découvrir mon niveau en anglais professionnel" className="h-auto min-h-14 px-4 py-3 text-base leading-tight ring-2 ring-white/40 sm:px-7 sm:text-lg" />
          </div>
          {/* Which profession is showing: a bar fills under each one in turn. */}
          <ol aria-hidden className="mt-10 grid max-w-lg grid-cols-5 gap-2">
            {scenes.map((sc, i) => (
              <li key={sc.slug}>
                <span className="block h-1 overflow-hidden rounded-full bg-white/25">
                  <span className="hero-scene-bar block h-full origin-left rounded-full bg-coral" style={{ "--i": i } as React.CSSProperties} />
                </span>
                <span lang="en" className="mt-1.5 block text-[11px] font-bold tracking-wide text-white/85 uppercase">
                  {shortProgramName(sc.p)}
                </span>
              </li>
            ))}
          </ol>
        </div>
          {/* The scene cards, at the bottom right of the banner (owner request 2026-12-18); one per scene, in turn,
              in step with the photos (`.hero-cards` in globals.css). Below the text on phones. */}
          <div className="hero-cards mt-12 grid w-full max-w-[25rem] lg:mt-0 lg:self-end lg:justify-self-end">
            {scenes.map((sc, i) => (
            <Link
              key={sc.slug}
              href={`/programmes/${sc.slug}`}
              tabIndex={i > 0 ? -1 : undefined}
              aria-hidden={i > 0 || undefined}
              style={{ "--d": i * 6 - 1 } as React.CSSProperties}
              className="hero-card group relative col-start-1 row-start-1 block"
            >
              {/* A « suspended » card: layered shadows and a soft shadow on the ground below (owner request 2026-12-18). */}
              <span aria-hidden className="absolute inset-x-8 -bottom-5 h-6 rounded-[50%]" style={{ background: "radial-gradient(closest-side, rgb(5 10 35 / 0.55), transparent)" }} />
              <span className="relative block overflow-hidden rounded-3xl bg-white ring-1 ring-white/60 shadow-[0_1px_0_0_rgb(255_255_255/0.9)_inset,0_2px_4px_rgb(10_20_60/0.12),0_12px_24px_-6px_rgb(10_20_60/0.3),0_40px_80px_-20px_rgb(5_10_35/0.65)] transition-transform duration-300 group-hover:-translate-y-1 motion-reduce:transition-none">
                <span className="flex items-center gap-2.5 border-b-4 border-coral bg-primary px-4 py-3 text-white">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-sm">
                    <Icon name={sc.p.icon} />
                  </span>
                  <span lang="en" className="font-heading text-sm leading-tight font-extrabold">
                    {sc.p.name}
                  </span>
                  <span className="ml-auto shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-coral-dark">{sc.where}</span>
                </span>
                <span className="block bg-white p-4 sm:p-5">
                  <span className="relative block rounded-2xl rounded-tl-sm bg-brand-soft px-4 py-3">
                    <span lang="en" className="block font-heading text-base leading-snug font-bold text-brand-deep sm:text-lg">
                      “{sc.ph.en}”
                    </span>
                    <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">{sc.ph.fr}</span>
                  </span>
                  <span className="mt-3 hidden text-[13px] leading-snug text-ink/75 sm:block">{sc.p.summary}</span>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-primary">
                    Voir le programme
                    <ArrowRight className="size-4 transition group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden />
                  </span>
                </span>
              </span>
            </Link>
            ))}
          </div>
        {LANDING.heroVideoUrl && (
          <div className="mt-10 aspect-video max-w-xl overflow-hidden rounded-[2rem] border-4 border-white bg-[#070b1d]">
            <HeroVideo url={LANDING.heroVideoUrl}>
              <Photo name="team" alt="Des professionnels africains travaillent ensemble sur un dossier en réunion" sizes="(max-width: 767px) 92vw, 560px" position="80% center" />
            </HeroVideo>
          </div>
        )}
      </Container>
      </div>
      {/* Key facts: one line along the bottom of the banner, right below the profession bars (owner request
          2026-12-18; two columns on phones). */}
      <div className="relative border-t border-white/15" style={{ background: "rgb(20 31 77 / 0.55)" }}>
        <Container>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2 py-4 text-xs font-semibold text-white sm:text-[13px] lg:flex lg:items-center lg:justify-between lg:gap-6">
            {HERO_FACTS.map((f, i) => (
              <li key={f.text} className="hero-chip flex items-center gap-2 lg:whitespace-nowrap" style={{ "--i": i } as React.CSSProperties}>
                <f.icon className="size-4 shrink-0 text-[#ffb4b4]" aria-hidden />
                {f.text}
              </li>
            ))}
          </ul>
        </Container>
      </div>
    </section>
  );
}

/** A banner photo in three sizes (sharp on Retina screens, light on phones). The first one is preloaded. */
function SceneImage({ name, position, eager }: { name: string; position: string; eager?: boolean }) {
  const base = `/images/hero/${name}`;
  const srcSet = `${base}-960.webp 960w, ${base}-1600.webp 1600w, ${base}-2400.webp 2400w`;
  const sizes = "100vw";
  if (eager) preload(`${base}-1600.webp`, { as: "image", fetchPriority: "high", imageSrcSet: srcSet, imageSizes: sizes, type: "image/webp" });
  return (
    <picture>
      <source type="image/webp" srcSet={srcSet} sizes={sizes} />
      <img src={`${base}-1600.jpg`} alt="" width={1600} height={1067} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" className="size-full object-cover" style={{ objectPosition: position }} />
    </picture>
  );
}

function Icon({ name }: { name: Program["icon"] }) {
  const I = ICONS[name];
  return <I className="size-4" aria-hidden />;
}

function Problem() {
  const cases = [
    { icon: Video, title: "La visio avec le siège", text: "Vous comprenez presque tout, mais quand vient votre tour, les mots ne sortent pas." },
    { icon: Presentation, title: "Le rapport au partenaire", text: "Vous écrivez correctement, mais présenter vos résultats à l’oral vous fait peur." },
    { icon: Briefcase, title: "L’entretien décisif", text: "Embauche, bourse, visa : une seule chance, et vous voulez être prêt." },
  ];
  return (
    <section aria-labelledby="probleme-title" className="bg-brand-soft/60 py-16 sm:py-24">
      <Container className="grid gap-10 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Head n="01" kicker="Vous vous reconnaissez ?" id="probleme-title" title="Des années d’anglais. Et pourtant, au moment de parler…" className="mb-6" />
          {/* Owner's text (2026-12-18). */}
          <p className="reveal max-w-xl border-l-4 border-coral pl-5 text-lg leading-relaxed text-ink/80 text-pretty">
            {fr("Vous avez pris des cours d'anglais. Vous connaissez la grammaire, vous avez du vocabulaire. Pourtant, quand il faut présenter un projet, répondre à un client ou suivre une réunion en anglais, les mots ne viennent pas. Le problème n'est pas votre niveau : on ne vous a jamais fait pratiquer l'anglais de votre métier.")}{" "}
            <strong className="mt-3 block font-heading text-[15px] font-extrabold whitespace-nowrap text-primary min-[400px]:text-lg">C&apos;est exactement ce que nous faisons.</strong>
          </p>
        </div>
        {/* The three situations, stepped like a staircase on large screens. */}
        <ul className="grid gap-5">
          {cases.map((c, i) => (
            <li key={c.title} className={cn("reveal flex", i === 1 && "lg:ml-10", i === 2 && "lg:ml-20")}>
              <IconCard icon={<c.icon aria-hidden />} title={c.title} className="w-full">
                <p>{c.text}</p>
              </IconCard>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function Method() {
  return (
    <section id="methode" className="scroll-mt-20 bg-brand-soft/60 py-16 sm:py-24">
      <Container>
        <Head n="02" kicker="La méthode" title="Parler d'abord. La grammaire au service de la parole." />
        {/* Two clearly distinct roles: the human coach corrects, the AI makes you practise. */}
        <div className="reveal relative grid gap-4 sm:grid-cols-2 sm:gap-10">
          <IconCard
            icon={<Mic aria-hidden />}
            title={
              <>
                <span lang="en">Speaking Challenge</span> — corrigé par {FOUNDER.nickname}
              </>
            }
            aside={
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold text-coral-dark">
                <UserRound className="size-3.5" aria-hidden /> Humain
              </span>
            }
          >
            <p className="text-sm">
              À la fin de chaque unité, vous vous enregistrez dans une situation de votre métier. Ismaël écoute et vous répond personnellement, par écrit ou en message vocal.
            </p>
          </IconCard>
          <IconCard
            icon={<MessagesSquare aria-hidden />}
            title={
              <>
                <span lang="en">Talk with Team Ish</span> — notre IA de conversation
              </>
            }
            aside={
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-extrabold text-primary">
                <Sparkles className="size-3.5" aria-hidden /> IA · 24 h/24
              </span>
            }
          >
            <p className="text-sm">
              Entre deux corrections, entraînez-vous quand vous voulez : Team Ish joue votre interlocuteur (client, partenaire, recruteur) à voix haute, puis vous donne un bilan de vos erreurs. Sans jugement, à toute heure.
            </p>
          </IconCard>
          <p className="text-center font-heading text-xl font-bold text-brand-deep sm:col-span-2 sm:text-2xl">
            L’IA vous fait pratiquer. <span className="text-coral-dark">Votre coach vous fait progresser.</span>
          </p>
        </div>
        <ol className="relative mt-12 grid gap-5 md:grid-cols-3 md:gap-10 md:before:absolute md:before:inset-x-8 md:before:top-8 md:before:border-t-2 md:before:border-dashed md:before:border-primary/40">
          {METHOD_STEPS.map((s, i) => (
            <li key={s.title} className="reveal relative flex">
              <IconCard icon={i + 1} title={s.title} className="w-full">
                <p>{s.text}</p>
              </IconCard>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

function FeaturedCard({ p, badge, text, big }: { p: Program; badge: string | null; text: string; big?: boolean }) {
  const Icon = ICONS[p.icon];
  const rest = p.name.replace(/^MaelEnglish\s*/, "");
  return (
    <Link
      href={`/programmes/${p.slug}`}
      className={cn(
        "group flex h-full flex-col overflow-hidden rounded-[2rem] border border-primary/15 bg-brand-soft shadow-[0_24px_60px_-30px_rgb(54_79_171/0.5)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_32px_70px_-30px_rgb(54_79_171/0.55)] motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        !big && "sm:flex-row",
      )}
    >
      <div className={cn("relative overflow-hidden bg-[#070b1d]", big ? "aspect-[16/10] lg:aspect-auto lg:min-h-72 lg:flex-1" : "aspect-[16/10] sm:aspect-auto sm:w-2/5 sm:shrink-0")}>
        <div className="absolute inset-0">
          <Photo name={p.photo} alt="" sizes={big ? "(max-width: 1023px) 90vw, 620px" : "(max-width: 639px) 90vw, 220px"} position={p.photoPos} className="transition duration-700 group-hover:scale-[1.04] motion-reduce:transition-none" />
        </div>
        {badge && <span className="absolute top-3 left-3 rounded-full border-2 border-coral bg-white px-3 py-1 text-xs font-extrabold text-coral-dark shadow">{badge}</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b-4 border-coral bg-primary px-4 py-3 text-white">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-primary">
            <Icon className="size-5" aria-hidden />
          </span>
          <h3 className={cn("font-heading leading-tight font-extrabold", big ? "text-2xl" : "text-xl")}>
            MaelEnglish <span className="text-[#ffd5d5]">{rest}</span>
          </h3>
        </div>
        <div className={cn("flex flex-1 flex-col bg-brand-soft", big ? "p-6" : "p-5")}>
          <p className={cn("flex-1 text-ink/80", !big && "text-[15px]")}>{text}</p>
          <span className="mt-4 inline-flex items-center gap-1.5 font-bold text-primary">
            Voir le programme <ArrowRight className="size-4 transition group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden />
          </span>
        </div>
      </div>
    </Link>
  );
}

function Programmes() {
  const featured = LANDING.featured.map((f) => ({ ...f, p: findProgram(f.slug)! }));
  const others = LANDING.otherSectors.map((s) => findProgram(s)!);
  return (
    <section id="programmes" className="relative scroll-mt-20 py-16 sm:py-24">
      <Container>
        <Head
          n="03"
          kicker="Nos programmes"
          title={
            <>
              L&apos;anglais de <span className="text-coral">votre métier</span>
            </>
          }
          text="Commencez par les bases ou allez directement à l'anglais de votre secteur."
        />
        {/* One large card and two stacked ones. */}
        <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
          {featured.map((f, i) => (
            <div key={f.slug} className={cn("reveal", i === 0 && "lg:row-span-2")}>
              <FeaturedCard p={f.p} badge={f.badge} text={f.text ?? f.p.summary} big={i === 0} />
            </div>
          ))}
        </div>
        {/* Other sectors (owner request 2026-12-18): the text on the left, one tile per sector on the right, and a last
            tile for a sector that isn't listed (sign-up form). */}
        <div className="reveal mt-10 overflow-clip rounded-[2rem] border border-primary/15 bg-white shadow-[0_24px_60px_-34px_rgb(54_79_171/0.45)] lg:grid lg:grid-cols-[21rem_minmax(0,1fr)]">
          <div className="relative border-b-4 border-coral bg-primary p-6 text-white sm:p-8 lg:border-r-4 lg:border-b-0">
            <div className="flex items-center gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white text-primary">
                <Briefcase className="size-6" aria-hidden />
              </span>
              <h3 className="font-heading text-2xl leading-tight font-extrabold whitespace-nowrap">Autres secteurs</h3>
            </div>
            <p className="mt-2 text-white/90">Nous adaptons aussi le programme à votre secteur :</p>
            <p className="mt-4 border-t border-white/20 pt-4 text-sm text-white/75">Programme adapté à votre secteur, construit avec vous lors du bilan de départ.</p>
          </div>
          <ul className="grid grid-cols-2 gap-3 bg-brand-soft/60 p-4 sm:grid-cols-3 sm:p-6 xl:grid-cols-4">
            {others.map((p) => {
              const Icon = ICONS[p.icon];
              return (
                <li key={p.slug}>
                  <Link href={`/programmes/${p.slug}`} className="group flex h-full items-center gap-3 rounded-2xl border border-primary/10 bg-white p-3 shadow-[0_2px_0_0_rgb(54_79_171/0.12)] transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_10px_24px_-14px_rgb(54_79_171/0.6)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-primary transition group-hover:bg-primary group-hover:text-white">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span lang="en" className="min-w-0 flex-1 text-sm leading-tight font-bold text-brand-deep sm:text-[15px]">{shortProgramName(p)}</span>
                    <ArrowRight className="size-4 shrink-0 text-primary/40 transition group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transition-none" aria-hidden />
                  </Link>
                </li>
              );
            })}
            <li className="col-span-2 sm:col-span-1">
              <Link href={signupHref()} data-cta="signup-other-sector" className="group flex h-full items-center gap-3 rounded-2xl border-2 border-coral bg-white p-3 shadow-[0_4px_0_0_var(--color-coral)] transition hover:bg-coral-soft active:translate-y-1 active:shadow-none motion-reduce:transition-none">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-coral-soft text-coral-dark transition group-hover:bg-white">
                  <Plus className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-sm font-extrabold text-coral-dark sm:text-[15px]">Votre secteur ?</span>
                  <span className="mt-0.5 block text-xs font-semibold text-ink/70">S&apos;inscrire</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-coral-dark transition group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
              </Link>
            </li>
          </ul>
        </div>
      </Container>
    </section>
  );
}

/** The free learning-path diagnostic, just below the programmes (owner decision 2026-12-18). */
function DiagnosticBand() {
  return (
    <section aria-labelledby="diagnostic-title" className="pb-16 sm:pb-20">
      <Container>
        <Link href="/diagnostic" className="reveal group flex flex-col items-start gap-4 rounded-3xl border-2 border-coral bg-white p-6 shadow-[0_6px_0_0_var(--color-coral)] transition hover:bg-coral-soft/40 sm:flex-row sm:items-center sm:p-8">
          <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-coral-soft text-coral">
            <Stethoscope className="size-7" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold tracking-wide text-coral-dark uppercase">Diagnostic gratuit</span>
            <span id="diagnostic-title" className="mt-1 block font-heading text-2xl font-extrabold text-brand-deep">
              {fr("Vous ne savez pas par où commencer ?")}
            </span>
            <span className="mt-1 block text-ink/75">{fr("Répondez à quelques questions sur votre parcours : découvrez ce qui freine votre anglais, et comment avancer.")}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 font-heading text-lg font-extrabold text-coral-dark">
            Faire mon diagnostic <ArrowRight className="size-5 transition group-hover:translate-x-1 motion-reduce:transition-none" aria-hidden />
          </span>
        </Link>
      </Container>
    </section>
  );
}

function Proofs() {
  return (
    <section id="temoignages" className="relative overflow-clip bg-brand-deep py-16 sm:py-24">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.07)_1px,transparent_1px)] bg-[size:22px_22px]" />
      <div aria-hidden className="pointer-events-none absolute -top-40 -right-32 size-[30rem] bg-[radial-gradient(closest-side,rgb(255_87_87/0.28),transparent)]" />
      <Container className="relative">
        <Head n="04" kicker="Témoignages" title="Ils parlent l'anglais de leur métier" dark />
        <TestimonialList />
        <OrganizationLogos />
      </Container>
    </section>
  );
}

function Pricing() {
  const formulas = [
    { icon: Laptop, title: "Programme en ligne", text: "Leçons, exercices, Talk with Team Ish et Speaking Challenges corrigés par votre coach.", price: priceLabel(LANDING.prices.online), href: null, recommended: false },
    { icon: Users, title: "Programme + coach", text: "Tout le programme en ligne, plus des séances individuelles régulières avec votre coach.", price: priceLabel(LANDING.prices.onlineCoaching), href: null, recommended: true },
    { icon: Crown, title: "Coaching premium", text: "Préparation intensive pour une échéance : entretien, présentation, négociation, examen.", price: LANDING.prices.premium ? priceLabel(LANDING.prices.premium) : "Sur devis", href: "/coaching", recommended: false },
    { icon: Building2, title: "Organisations", text: "Formation d’équipes, suivi des progrès, rapport pour le service RH ou le bailleur.", price: "Sur devis", href: "/organisations", recommended: false },
  ];
  return (
    <section id="tarifs" className="scroll-mt-20 py-16 sm:py-24">
      <Container>
        <Head n="05" kicker="Formules et tarifs" title="Choisissez votre formule" text="Chaque parcours commence par un bilan gratuit." />
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {formulas.map((f) => (
            <li key={f.title} className="reveal relative flex pt-3">
              {f.recommended && <span className="absolute top-0 right-5 z-10 rounded-full border-2 border-coral bg-white px-3 py-0.5 text-xs font-extrabold text-coral-dark">Recommandé</span>}
              <IconCard icon={<f.icon aria-hidden />} title={f.title} className={cn("w-full", f.recommended && "ring-4 ring-primary/25")}>
              <p className="flex-1 text-sm">{f.text}</p>
              <p className="mt-4 font-heading text-lg font-extrabold text-primary">{f.price}</p>
              <div className="mt-4 grid gap-2">
                <a
                  href={waLink(`Bonjour ${FOUNDER.nickname}, je souhaite en savoir plus sur la formule « ${f.title} ».`)}
                  target="_blank"
                  rel="noopener"
                  data-cta="whatsapp-pricing"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border-2 border-primary/20 bg-white px-3 text-sm font-bold text-brand-deep transition hover:border-primary/40 hover:bg-brand-soft"
                >
                  En parler sur WhatsApp
                </a>
                {/* Every card keeps the « En savoir plus » line (empty when there's no page), so prices and buttons line up. */}
                {f.href ? (
                  <Link href={f.href} className="flex h-5 items-center justify-center text-sm font-semibold text-primary hover:underline">
                    En savoir plus
                  </Link>
                ) : (
                  <span aria-hidden className="h-5" />
                )}
              </div>
              </IconCard>
            </li>
          ))}
        </ul>
        {LANDING.paymentNote && <p className="mt-6 text-center text-sm text-muted-foreground">{LANDING.paymentNote}</p>}
      </Container>
    </section>
  );
}

/** The placement test (/test-de-niveau). */
function PlacementBand() {
  return (
    <section aria-labelledby="test-niveau-title" className="pb-16 sm:pb-20">
      <Container>
        <div className="reveal relative grid items-center gap-8 overflow-clip rounded-[2rem] bg-brand-deep p-6 text-white shadow-[0_30px_70px_-30px_rgb(20_31_77/0.6)] sm:p-10 lg:grid-cols-[1.3fr_1fr]">
          <div aria-hidden className="pointer-events-none absolute -top-32 -right-24 size-80 bg-[radial-gradient(closest-side,rgb(255_87_87/0.35),transparent)]" />
          <div className="relative grid gap-4">
            <p className="text-xs font-bold tracking-wide text-coral uppercase">Test de niveau</p>
            <h2 id="test-niveau-title" className="text-3xl leading-tight font-extrabold text-balance sm:text-4xl">
              {fr("Quel est votre niveau d'anglais")} <span className="text-coral">professionnel</span> ?
            </h2>
            <p className="max-w-xl text-white/80 text-pretty">
              {fr("Grammaire, vocabulaire, écoute et prononciation : découvrez votre niveau (A1 à C1) et le programme MaelEnglish Essentials fait pour vous. En Premium : une conversation avec Team Ish, notre IA, et votre feuille de route sur 3 mois.")}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link href="/test-de-niveau" data-cta="test-band" className="group inline-flex h-14 items-center gap-2 rounded-2xl bg-white px-6 font-heading text-lg font-extrabold text-brand-deep shadow-[0_6px_0_0_rgb(0_0_0/0.25)] transition hover:bg-brand-soft active:translate-y-1 active:shadow-none">
                Tester mon niveau gratuitement <ArrowRight className="size-5 transition group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
              </Link>
            </div>
          </div>
          <ul className="relative grid gap-3">
            {[
              { icon: Clock, title: "25 minutes", text: "Sans compte, sur téléphone ou ordinateur" },
              { icon: Gauge, title: "Résultat immédiat", text: "Votre niveau et votre score, envoyés par e-mail" },
              { icon: Headphones, title: "Des situations de travail", text: "Réunions, e-mails, appels, clients" },
            ].map((x) => (
              <li key={x.title} className="flex items-start gap-3 rounded-2xl border border-white/15 bg-white/5 p-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border-2 border-coral bg-white text-coral">
                  <x.icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-heading font-extrabold">{x.title}</span>
                  <span className="block text-sm text-white/75">{fr(x.text)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}

function Faq() {
  const items = LANDING.faq.filter((f): f is typeof f & { a: string } => !!f.a);
  if (!items.length) return null;
  return (
    <section id="faq" className="scroll-mt-20 bg-brand-soft/60 py-16 sm:py-20">
      <Container className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Head n="06" kicker="Questions fréquentes" title="Tout ce qu’il faut savoir" className="mb-6" />
          <WhatsAppButton href={COACH_WA} variant="outline" cta="whatsapp-faq" className="reveal">
            Écrivez-moi sur WhatsApp
          </WhatsAppButton>
        </div>
        <div className="grid content-start gap-3">
          {items.map((f, i) => (
            <details key={f.q} open={i === 0} className="group rounded-2xl border-2 border-border bg-card open:border-primary/30">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 font-bold text-brand-deep [&::-webkit-details-marker]:hidden">
                {f.q}
                <ChevronDown className="size-5 shrink-0 text-primary transition group-open:rotate-180" aria-hidden />
              </summary>
              <div className="px-5 pb-5 text-muted-foreground">
                <p>{f.a}</p>
                {f.link && (
                  <Link href={f.link.href} className="mt-2 inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                    {f.link.label} <ArrowRight className="size-4" aria-hidden />
                  </Link>
                )}
              </div>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="py-16 sm:py-20">
      <Container>
        <div className="reveal relative overflow-hidden rounded-[2.5rem] bg-brand-deep p-8 text-white sm:p-12">
          <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-80 bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--color-primary)_50%,transparent),transparent)]" />
          <p lang="en" aria-hidden className="pointer-events-none absolute -bottom-5 left-6 font-heading text-[5.5rem] leading-none font-extrabold whitespace-nowrap text-transparent [-webkit-text-stroke:1.5px_rgb(255_255_255/0.12)] sm:text-[8rem]">
            Your Profession
          </p>
          <div className="relative grid items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <h2 className="text-3xl leading-[1.05] font-extrabold text-balance sm:text-5xl">Prêt à parler l&apos;anglais de votre métier ?</h2>
              <p className="mt-3 text-white/80">
                Commencez par le test gratuit, ou écrivez-moi directement : je vous réponds personnellement sur WhatsApp.
              </p>
              <p className="mt-4 flex items-center gap-3 font-heading font-bold">
                <span className="size-10 overflow-hidden rounded-full ring-2 ring-coral">
                  <Photo name={FOUNDER.photo} alt="" sizes="40px" position="center 25%" />
                </span>
                — {FOUNDER.firstName}
              </p>
            </div>
            <div className="flex flex-col gap-3">
              <TestButton where="final" className="h-auto min-h-12 py-2.5 leading-tight" />
              <WhatsAppButton href={COACH_WA} variant="ghost" cta="whatsapp-final">
                Écrire à {FOUNDER.nickname} sur WhatsApp
              </WhatsAppButton>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
