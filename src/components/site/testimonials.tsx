import Image from "next/image";
import Link from "next/link";
import { Quote } from "lucide-react";
import { findProgram } from "@/lib/catalog";
import { TESTIMONIALS, type Testimonial } from "@/lib/content";
import { LANDING, type ResultTestimonial } from "@/lib/landing";
import { Carousel } from "./carousel";

/*
 * Testimonials (spec LANDING_PAGE_REWRITE_SPEC.md §4.6): the results-based format from src/lib/landing.ts,
 * and until there are at least 2 of them, the existing quotes (content.ts) left as written.
 */

// Brand rule: no solid red backgrounds — blue gradients, or white with a red ring.
const AVATAR_TONES = ["bg-gradient-to-br from-primary to-brand-deep text-white", "border-2 border-coral bg-white text-coral-dark", "bg-gradient-to-br from-brand-deep to-primary text-white"];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join("");

const programLabel = (slug: string) => (slug === "coaching" ? "MaelEnglish Coaching" : (findProgram(slug)?.name ?? ""));
const programHref = (slug: string) => (slug === "coaching" ? "/coaching" : findProgram(slug) ? `/programmes/${slug}` : null);

function ProgramChip({ slug, label }: { slug: string | null; label: string }) {
  const href = slug ? programHref(slug) : null;
  if (!label) return null;
  return href ? (
    <Link href={href} className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-primary hover:bg-primary hover:text-white">
      {label}
    </Link>
  ) : (
    <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-primary">{label}</span>
  );
}

function Person({ name, photo, line, i }: { name: string; photo?: string; line: React.ReactNode; i: number }) {
  return (
    <figcaption className="mt-6 flex items-center gap-3 border-t border-border pt-4">
      {photo ? (
        <Image src={photo} alt="" width={44} height={44} className="size-11 shrink-0 rounded-full object-cover" />
      ) : (
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${AVATAR_TONES[i % AVATAR_TONES.length]} font-heading text-base font-bold`} aria-hidden>
          {initials(name)}
        </span>
      )}
      <span className="min-w-0">
        <span className="block font-bold text-brand-deep">{name}</span>
        <span className="block text-sm text-muted-foreground">{line}</span>
      </span>
    </figcaption>
  );
}

const card = "relative flex w-full flex-col overflow-clip rounded-3xl border-2 border-border bg-card shadow-[0_1px_2px_rgb(20_31_77/0.05),0_18px_36px_-24px_rgb(20_31_77/0.35)]";

/** Results-based card: the result is the title, then the situation and the learner's exact words. */
export function ResultCard({ t, i }: { t: ResultTestimonial; i: number }) {
  return (
    <figure className={card}>
      <span aria-hidden className="h-1.5 bg-gradient-to-r from-primary via-primary to-coral" />
      <div className="flex flex-1 flex-col p-6">
        <div className="mb-4 flex flex-wrap gap-2">
          <ProgramChip slug={t.program} label={programLabel(t.program)} />
        </div>
        <h3 className="font-heading text-xl leading-snug font-extrabold text-balance text-brand-deep">{t.result}</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          <strong className="font-semibold text-ink/80">Au départ :</strong> {t.situation}
        </p>
        <blockquote className="mt-4 flex gap-2 text-[15px] leading-relaxed text-ink/80">
          <Quote className="size-5 shrink-0 fill-coral/15 text-coral" aria-hidden />
          <p>« {t.quote} »</p>
        </blockquote>
        {t.audioBefore && t.audioAfter && <BeforeAfter before={t.audioBefore} after={t.audioAfter} />}
        <Person name={t.name} photo={t.photo} i={i} line={[t.role, t.organization, t.country].filter(Boolean).join(" · ")} />
      </div>
    </figure>
  );
}

/** « Avant / Après »: the same learner, week 1 and week 12. Audio loads only when played. */
export function BeforeAfter({ before, after }: { before: string; after: string }) {
  return (
    <div className="mt-5 grid gap-3 rounded-2xl bg-brand-soft/60 p-3 sm:grid-cols-2">
      {[
        { label: "Semaine 1", src: before },
        { label: "Semaine 12", src: after },
      ].map((a) => (
        <div key={a.label} className="grid gap-1.5">
          <p className="text-xs font-bold tracking-wide text-brand-deep uppercase">{a.label}</p>
          <audio controls preload="none" src={a.src} className="h-9 w-full" />
        </div>
      ))}
    </div>
  );
}

/** The AI was called « Coach Ish » in the older quotes: « [Team Ish] » after the mention, or replaced with consent. */
function legacyText(text: string) {
  return LANDING.legacyConsentToEdit ? text.replace(/Coach Ish/g, "Team Ish") : text.replace(/Coach Ish/g, "Coach Ish [Team Ish]");
}

/** « Team Ish » and « Shadowing » stand out in the quotes (what learners name most). */
function Highlight({ text }: { text: string }) {
  return (
    <>
      {text.split(/(Coach Ish \[Team Ish\]|Team Ish|Shadowing)/g).map((part, i) =>
        /^(Coach Ish \[Team Ish\]|Team Ish|Shadowing)$/.test(part) ? (
          <strong key={i} className="font-semibold text-primary">
            {part}
          </strong>
        ) : (
          part
        ),
      )}
    </>
  );
}

function LegacyCard({ t, i }: { t: Testimonial; i: number }) {
  return (
    <figure className={card}>
      <span aria-hidden className="h-1.5 bg-gradient-to-r from-primary via-primary to-coral" />
      <div className="flex flex-1 flex-col p-6">
        <div className="mb-4 flex flex-wrap gap-2">
          <ProgramChip slug={t.program} label={t.programLabel} />
        </div>
        <Quote className="mb-2 size-8 shrink-0 fill-coral/15 text-coral" aria-hidden />
        <blockquote className="flex flex-1 flex-col gap-3">
          <p className="font-heading text-xl leading-snug font-extrabold text-balance text-brand-deep">« {legacyText(t.headline)} »</p>
          <p className="text-[15px] leading-relaxed text-ink/75">
            <Highlight text={legacyText(t.text)} />
          </p>
        </blockquote>
        <Person
          name={t.name}
          i={i}
          line={
            <>
              {t.role} ·{" "}
              <span className="whitespace-nowrap">
                <span aria-hidden>{t.flag}</span> {t.country}
              </span>
            </>
          }
        />
      </div>
    </figure>
  );
}

/** Home testimonials: up to 3 results-based cards (+ the others in a carousel), else the existing quotes. */
export function TestimonialList({ items = LANDING.testimonials }: { items?: ResultTestimonial[] }) {
  if (items.length >= 2) {
    const [top, rest] = [items.slice(0, 3), items.slice(3)];
    return (
      <div className="grid gap-6">
        <div className="grid gap-5 md:grid-cols-3">
          {top.map((t, i) => (
            <ResultCard key={t.name} t={t} i={i} />
          ))}
        </div>
        {rest.length > 0 && (
          <Carousel label="Autres témoignages" prevLabel="Témoignages précédents" nextLabel="Témoignages suivants">
            {rest.map((t, i) => (
              <ResultCard key={t.name} t={t} i={i + 3} />
            ))}
          </Carousel>
        )}
      </div>
    );
  }
  // No .reveal inside the carousel: it would follow the horizontal scroller.
  return (
    <Carousel label="Témoignages" prevLabel="Témoignages précédents" nextLabel="Témoignages suivants">
      {TESTIMONIALS.map((t, i) => (
        <LegacyCard key={t.name} t={t} i={i} />
      ))}
    </Carousel>
  );
}

/** « Ils ont formé leurs équipes avec MaelEnglish »: logos shown only with written permission; nothing while the list is empty. */
export function OrganizationLogos({ title = "Ils ont formé leurs équipes avec MaelEnglish" }: { title?: string }) {
  if (!LANDING.organizations.length) return null;
  return (
    <div className="reveal mt-12 text-center">
      <p className="text-sm font-bold tracking-wide text-muted-foreground uppercase">{title}</p>
      <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-10 gap-y-6">
        {LANDING.organizations.map((o) => (
          <li key={o.name}>
            <Image src={o.logo} alt={o.name} width={160} height={64} className="h-12 w-auto object-contain grayscale transition hover:grayscale-0" />
          </li>
        ))}
      </ul>
    </div>
  );
}
