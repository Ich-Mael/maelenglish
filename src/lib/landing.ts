import * as z from "zod/v4";
import { PROGRAM_SLUGS } from "./catalog";

/*
 * Variable content of the home page, /coaching and /organisations (owner spec LANDING_PAGE_REWRITE_SPEC.md §0.4):
 * prices, results-based testimonials, client organisations, the hero video, FAQ answers. Edit THIS file
 * only — the components read it. Never put an example value here: a missing value (null / empty list)
 * hides its block, or shows « Tarif sur demande » for a price. Checked with Zod when the module loads,
 * so a typo breaks the build instead of the page.
 */

const slug = z.string().refine((s) => PROGRAM_SLUGS.includes(s), "unknown programme slug");
const fcfa = z.number().int().positive().nullable();

/** A results-based testimonial (spec §4.6). Only with the learner's written consent. */
const Testimonial = z.object({
  /** Full name, with written consent. */
  name: z.string().min(2),
  /** `public/images/…` path of a real photo, with consent; else initials. */
  photo: z.string().startsWith("/images/").optional(),
  role: z.string().min(2),
  /** Only with consent. */
  organization: z.string().optional(),
  country: z.string().min(2),
  /** Catalogue slug or « coaching ». */
  program: z.string(),
  /** The challenge at the start, one sentence. */
  situation: z.string().min(5),
  /** The concrete result, one sentence: the card's title. */
  result: z.string().min(5),
  /** The learner's exact words. */
  quote: z.string().min(5),
  /** `public/…` audio paths (with consent): « Semaine 1 » / « Semaine 12 », shown only when both exist. */
  audioBefore: z.string().startsWith("/").optional(),
  audioAfter: z.string().startsWith("/").optional(),
  /** Date of the written consent (not shown). */
  consentDate: z.iso.date(),
});
export type ResultTestimonial = z.infer<typeof Testimonial>;

const Landing = z.object({
  /** v2 of the hero: a 1-minute video of Ismaël (YouTube / Vimeo link or an .mp4 under /public), French subtitles required. null = his portrait. */
  heroVideoUrl: z.string().nullable(),
  /** The 3 featured programmes, in this order (spec §4.5). `badge` null = no badge; `text` null = the catalogue summary. */
  featured: z.array(z.object({ slug, badge: z.string().nullable(), text: z.string().nullable() })).length(3),
  /** « Autres secteurs » chips. */
  otherSectors: z.array(slug),
  /** « À partir de » prices in FCFA (spec §4.7); null = « Tarif sur demande ». */
  prices: z.object({ online: fcfa, onlineCoaching: fcfa, premium: fcfa }),
  /** Line under the price cards, once the payment methods are confirmed; null = hidden. */
  paymentNote: z.string().nullable(),
  /** New-format testimonials (home). Shown once there are at least 2; until then the existing ones (content.ts) are shown unchanged. */
  testimonials: z.array(Testimonial),
  /** Coaching testimonials (/coaching), hidden while empty. */
  coachingTestimonials: z.array(Testimonial),
  /**
   * The existing testimonials (content.ts) call the AI « Coach Ish ». false = the quotes stay as written,
   * with « [Team Ish] » after the mention; true (learners agreed to the edit) = « Coach Ish » replaced by « Team Ish ».
   */
  legacyConsentToEdit: z.boolean(),
  /** Client organisations — only with written permission. `logo` = a `public/images/…` path. Hidden while empty. */
  organizations: z.array(z.object({ name: z.string().min(2), logo: z.string().startsWith("/images/") })),
  /** Responsables' testimonials on /organisations (same format), hidden while empty. */
  organizationTestimonials: z.array(Testimonial),
  /** Home FAQ (spec §4.9): a question without a validated answer (null) isn't shown. */
  faq: z.array(z.object({ q: z.string(), a: z.string().nullable(), link: z.object({ href: z.string(), label: z.string() }).optional() })),
});
export type LandingContent = z.infer<typeof Landing>;

export const LANDING: LandingContent = Landing.parse({
  heroVideoUrl: null,
  featured: [
    // « Le plus demandé » is waiting for the owner's confirmation (spec §4.5): null until then.
    { slug: "business", badge: null, text: "ONG, banques, entreprises, entrepreneurs : réunions, rapports, présentations, négociations avec vos partenaires internationaux." },
    { slug: "essentials", badge: "Pour commencer", text: null },
    { slug: "aviation", badge: "Expertise du fondateur", text: "Créé par un contrôleur aérien en activité : phraséologie, sécurité, passagers, opérations." },
  ],
  otherSectors: ["health", "tech", "finance", "lawyers", "civil-engineering", "logistics", "fitness"],
  prices: { online: null, onlineCoaching: null, premium: null },
  paymentNote: null,
  testimonials: [],
  coachingTestimonials: [],
  legacyConsentToEdit: false,
  organizations: [],
  organizationTestimonials: [],
  faq: [
    {
      q: "Quel niveau faut-il pour commencer ?",
      a: "Aucun niveau minimum. Le bilan de départ sert justement à construire un parcours adapté, du débutant qui veut oser parler au cadre qui veut perfectionner son anglais professionnel.",
    },
    { q: "Les cours sont-ils en direct ou en autonomie ?", a: null },
    { q: "Combien de temps faut-il par semaine ?", a: null },
    { q: "Qui corrige mes enregistrements ?", a: "Ismaël lui-même. Team Ish, notre IA, vous aide à pratiquer entre deux corrections, mais ne remplace jamais votre coach." },
    {
      q: "Mon employeur peut-il payer ma formation ?",
      a: "Oui. Nous établissons un devis et un programme pour l’organisation, pour un collaborateur ou pour une équipe.",
      link: { href: "/organisations", label: "Formations pour les organisations" },
    },
    { q: "Comment se passe le paiement ?", a: null },
  ],
});

/** « 30000 » → « 30 000 » (French thousands, narrow no-break space). */
export const formatFcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`;

/** « À partir de 30 000 FCFA », or « Tarif sur demande » — never an example price. */
export const priceLabel = (n: number | null) => (n ? `À partir de ${formatFcfa(n)}` : "Tarif sur demande");
