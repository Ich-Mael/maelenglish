"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, CalendarCheck, CheckCircle2, Crown, Heart, Hourglass, Loader2, Mail, Map as MapIcon, MessagesSquare, Printer, RotateCcw, Share2, Sparkles, Target, Volume2 } from "lucide-react";
import { BUTTON, WhatsAppButton } from "@/components/site/ui";
import { fr } from "@/lib/diagnostic/questions";
import { COUNTRIES } from "@/lib/countries";
import { WHATSAPP_NUMBER } from "@/lib/catalog";
import type { PlacementReportView } from "@/lib/placement/report";
import type { RoadmapPlan } from "@/lib/placement/roadmap-types";
import { requestAccessAction } from "./actions";
import { cn } from "cn";

/*
 * The placement test report (PLACEMENT_TEST_SPEC.md §8 + owner decisions 2026-12-08): level badge
 * and score, skill bars Pré-A1 → C1 (labels always written, not colour only), the Team Ish call
 * (speaking level, the person's own sentences corrected), strengths, priorities, perception, the
 * recommended Essentials programme, today's words for their job, « Demander mon accès » (a sign-up
 * request with the result), share, print. French (public site). The free test (owner decision
 * 2026-12-12) shows the level, score and bars with the Premium offer; Premium adds the rest and the
 * 3-month roadmap once a coach has published it.
 */
const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n).replace(/[  ]/g, " ")} FCFA`;

const SCALE = ["Pré-A1", "A1", "A2", "B1", "B2", "C1"];
const WHATSAPP = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Bonjour Coach Ish, je viens de passer le test de niveau MaelEnglish et j'aimerais en parler.")}`;
const Badge = ({ n }: { n: number }) => <span className="flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-coral bg-white font-heading text-lg font-extrabold text-coral shadow-[0_4px_0_0_var(--color-coral)]">{n}</span>;

function Bar({ label, level, num }: { label: string; level: string; num: number }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold text-brand-deep">{label}</span>
        <span className="font-heading text-lg font-extrabold text-primary">{level}</span>
      </div>
      <div className="grid grid-cols-6 gap-1" role="img" aria-label={`${label} : niveau ${level}`}>
        {SCALE.map((s, i) => (
          <span key={s} className={cn("h-3 rounded-full", i <= num ? "bg-gradient-to-r from-primary to-brand-deep" : "bg-muted")} />
        ))}
      </div>
      <div className="grid grid-cols-6 gap-1 text-[11px] text-muted-foreground" aria-hidden>
        {SCALE.map((s) => (
          <span key={s} className="text-center">
            {s}
          </span>
        ))}
      </div>
    </div>
  );
}

function Listen({ src, label }: { src: string | null; label: string }) {
  const a = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  if (!src) return null;
  return (
    <button
      type="button"
      onClick={() => {
        a.current ??= new Audio(src);
        a.current.onended = () => setPlaying(false);
        a.current.currentTime = 0;
        void a.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
      }}
      aria-label={label}
      className={cn("no-print inline-flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-primary/30 text-primary hover:bg-brand-soft", playing && "bg-brand-soft")}
    >
      <Volume2 className="size-4" aria-hidden />
    </button>
  );
}

export function PlacementReport({ report: r, emailedTo, token, diagnosticOn, onRestart }: { report: PlacementReportView; emailedTo?: string; token?: string; diagnosticOn: boolean; onRestart?: () => void }) {
  const sp = r.speaking;
  const share = async () => {
    const url = `${window.location.origin}/test-de-niveau`;
    const text = `J'ai obtenu le niveau ${r.level} (${r.levelLabel}) au test d'anglais professionnel MaelEnglish. Et vous ? Faites le test gratuit :`;
    try {
      if (navigator.share) return await navigator.share({ title: "Test de niveau MaelEnglish", text, url });
    } catch {
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
  };

  return (
    <article id="placement-report" className="grid gap-5">
      <header className="grid gap-2">
        <p className="text-sm font-bold tracking-wide text-coral-dark uppercase">{fr(`${r.firstName}, voici votre résultat`)}</p>
        {emailedTo && (
          <p className="no-print flex items-center gap-2 text-sm text-muted-foreground">
            <Mail className="size-4 text-primary" aria-hidden /> {fr(`Nous vous l'envoyons aussi par email (${emailedTo}).`)}
          </p>
        )}
      </header>

      <section className="relative overflow-clip rounded-[2rem] bg-gradient-to-br from-primary to-brand-deep p-6 text-white sm:p-8">
        <span aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full bg-[radial-gradient(circle,rgb(255_87_87/0.3),transparent_70%)]" />
        <p className="relative text-xs font-bold tracking-wide text-white/75 uppercase">Votre niveau</p>
        <div className="relative mt-2 flex flex-wrap items-end gap-x-5 gap-y-2">
          <p className="font-heading text-6xl leading-none font-extrabold">{r.level}</p>
          <p className="pb-1 font-heading text-2xl font-extrabold">{r.levelLabel}</p>
          <p className="ml-auto rounded-full bg-white/15 px-3 py-1 text-sm font-bold">{r.score} / 100</p>
        </div>
        <p className="relative mt-4 text-white/90">{fr(r.description)}</p>
      </section>

      <section className="grid gap-5 rounded-[2rem] border border-border bg-card p-6 sm:p-8">
        <h2 className="font-heading text-xl font-extrabold text-brand-deep">Détail par compétence</h2>
        {r.sections.map((s) => (
          <Bar key={s.key} label={s.label} level={s.level} num={s.num} />
        ))}
        {sp.state === "auto" && sp.level && sp.num !== null && <Bar label={`Expression orale (conversation avec ${sp.partnerName})`} level={sp.level} num={sp.num} />}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          <span className="font-semibold text-brand-deep">Prononciation</span>
          {r.pronunciation.label ? (
            <span className={cn("rounded-full px-3 py-1 text-sm font-bold", r.pronunciation.indicator === "good" ? "bg-brand-soft text-primary" : "border-2 border-coral bg-white text-coral-dark")}>
              {r.pronunciation.label}
              {r.pronunciation.readAloud !== null ? ` · lecture : ${r.pronunciation.readAloud} % des mots compris` : ""}
            </span>
          ) : (
            <span className="text-sm text-muted-foreground">Non mesurée</span>
          )}
        </div>
        {sp.state !== "auto" && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-brand-deep">Expression orale</span>
            <span className="text-sm text-muted-foreground">{r.tier === "free" ? fr("Mesurée dans le test Premium") : sp.state === "too_short" ? fr("Conversation trop courte pour être analysée") : "Non passée"}</span>
          </div>
        )}
        {sp.coach && (
          <div className="grid gap-2 rounded-2xl bg-brand-soft p-4">
            <p className="font-bold text-brand-deep">{fr("L'avis de votre coach sur votre oral")}</p>
            <ul className="grid gap-1 text-sm sm:grid-cols-2">
              {sp.coach.scores.map((x) => (
                <li key={x.label} className="flex justify-between gap-2 text-brand-deep">
                  {x.label} <strong>{x.value} / 4</strong>
                </li>
              ))}
            </ul>
            {sp.coach.comment && <p className="text-sm whitespace-pre-line text-ink">{sp.coach.comment}</p>}
          </div>
        )}
      </section>

      {sp.state === "auto" && (sp.corrections.length > 0 || sp.betterWays.length > 0) && (
        <section className="grid gap-4 rounded-[2rem] border border-border bg-card p-6 sm:p-8">
          <h2 className="flex items-center gap-2 font-heading text-xl font-extrabold text-brand-deep">
            <MessagesSquare className="size-5 text-coral" aria-hidden /> {fr(`Ce que vous avez dit à ${sp.partnerName}`)}
          </h2>
          {sp.summary && <p className="text-ink/80">{sp.summary}</p>}
          <ul className="grid gap-3">
            {sp.corrections.map((c, i) => (
              <li key={`c${i}`} className="grid gap-1.5 rounded-2xl bg-muted/50 p-4">
                <p lang="en" className="text-coral-dark line-through decoration-coral/60">
                  {c.original}
                </p>
                <p lang="en" className="font-semibold text-primary">
                  → {c.corrected}
                </p>
                {c.explanation && <p className="text-sm text-muted-foreground">{c.explanation}</p>}
              </li>
            ))}
            {sp.betterWays.map((b, i) => (
              <li key={`b${i}`} className="grid gap-1.5 rounded-2xl bg-brand-soft/60 p-4">
                <p lang="en" className="text-ink/80">
                  « {b.original} »
                </p>
                <p lang="en" className="font-semibold text-primary">
                  Plus naturel : « {b.improved} »
                </p>
                {b.why && <p className="text-sm text-muted-foreground">{b.why}</p>}
              </li>
            ))}
          </ul>
          {sp.tip && <p className="rounded-2xl border-2 border-coral/40 bg-white p-4 text-sm text-ink"><strong className="text-coral-dark">Le conseil de Coach Ish : </strong>{sp.tip}</p>}
        </section>
      )}

      {r.tier === "free" && r.premiumPrice !== null && <PremiumUpsell price={r.premiumPrice} />}

      {r.roadmap && <Roadmap plan={r.roadmap} />}
      {r.roadmapPending && (
        <section className="flex gap-4 rounded-[2rem] border-2 border-coral bg-white p-6 sm:p-8">
          <Hourglass className="mt-1 size-6 shrink-0 text-coral" aria-hidden />
          <div className="grid gap-1">
            <h2 className="font-heading text-xl font-extrabold text-brand-deep">{fr("Votre feuille de route sur 3 mois est en préparation")}</h2>
            <p className="text-ink/80">{fr("Votre coach la prépare à partir de vos résultats et de votre conversation, puis vous l'envoie par email (sous 48 h ouvrées). Elle apparaîtra aussi sur cette page.")}</p>
          </div>
        </section>
      )}

      {r.strengths.length > 0 && (
      <section className="grid gap-3 rounded-[2rem] border border-border bg-card p-6 sm:p-8">
        <h2 className="flex items-center gap-2 font-heading text-xl font-extrabold text-brand-deep">
          <Heart className="size-5 text-coral" aria-hidden /> Vos points forts
        </h2>
        <ul className="grid gap-2">
          {r.strengths.map((s) => (
            <li key={s} className="flex gap-2 text-ink">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden /> {fr(s)}
            </li>
          ))}
        </ul>
      </section>
      )}

      {r.priorities.length > 0 && (
      <section className="grid gap-4 rounded-[2rem] border border-border bg-card p-6 sm:p-8">
        <h2 className="flex items-center gap-2 font-heading text-xl font-extrabold text-brand-deep">
          <Target className="size-5 text-coral" aria-hidden /> Vos priorités
        </h2>
        <ol className="grid gap-4">
          {r.priorities.map((p, i) => (
            <li key={p.id} className="flex gap-4">
              <Badge n={i + 1} />
              <div className="grid gap-1">
                <p className="font-heading text-lg font-extrabold text-brand-deep">{fr(p.title)}</p>
                <p className="text-ink/80">{fr(p.why)}</p>
                <p className="text-sm text-primary">
                  <strong>Ce que nous ferons : </strong>
                  {fr(p.what)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      )}

      {r.perception && <p className="rounded-[2rem] border-2 border-primary/20 bg-white p-6 text-ink">{fr(r.perception)}</p>}

      <section className="grid gap-3 rounded-[2rem] border-2 border-coral bg-white p-6 sm:p-8">
        <p className="text-xs font-bold tracking-wide text-coral-dark uppercase">Programme recommandé</p>
        <h2 className="font-heading text-2xl font-extrabold text-brand-deep sm:text-3xl">{r.programme.name}</h2>
        <ul className="flex flex-wrap gap-2 text-sm font-semibold">
          {[`Objectif ${r.programme.goal}`, r.programme.length, "100 % en ligne"].map((t) => (
            <li key={t} className="rounded-full bg-brand-soft px-3 py-1 text-brand-deep">
              {t}
            </li>
          ))}
        </ul>
        {r.programme.adjusted && <p className="text-sm font-semibold text-primary">{fr("Ajusté par votre coach après écoute de votre oral.")}</p>}
        {r.programme.note && (
          <p className="text-ink/80">
            {fr(r.programme.note)}{" "}
            {r.programme.coachingHref && (
              <Link href={r.programme.coachingHref} className="font-semibold text-primary underline">
                Découvrir le coaching
              </Link>
            )}
          </p>
        )}
        {r.coachingHint && <p className="rounded-2xl bg-brand-soft p-3 text-sm text-brand-deep">{fr(r.coachingHint)}</p>}
      </section>

      {r.jobWords.length > 0 && (
        <section className="grid gap-4 rounded-[2rem] border border-border bg-card p-6 sm:p-8">
          <h2 className="flex items-center gap-2 font-heading text-xl font-extrabold text-brand-deep">
            <BriefcaseBusiness className="size-5 text-coral" aria-hidden /> {fr(`Vos 2 mots du jour pour votre métier${r.field ? ` (${r.field})` : ""}`)}
          </h2>
          <p className="text-sm text-muted-foreground">{fr("Avec MaelEnglish, vous en recevez chaque jour, choisis pour votre métier.")}</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {r.jobWords.map((w) => (
              <li key={w.word} className="grid content-start gap-2 rounded-2xl bg-brand-soft/60 p-4">
                <p className="flex items-center gap-2">
                  <span lang="en" className="font-heading text-xl font-extrabold text-brand-deep">
                    {w.word}
                  </span>
                  <Listen src={w.audio} label={`Écouter « ${w.word} »`} />
                </p>
                <p className="font-semibold text-coral-dark">{w.translation}</p>
                {w.frNote && <p className="text-sm text-ink/80">{w.frNote}</p>}
                {w.example && (
                  <p className="flex items-start gap-2 text-sm">
                    <span className="grid gap-0.5">
                      <span lang="en" className="text-brand-deep italic">
                        {w.example}
                      </span>
                      {w.exampleFr && <span className="text-muted-foreground">{w.exampleFr}</span>}
                    </span>
                    <Listen src={w.exampleAudio} label="Écouter l'exemple" />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="no-print grid gap-4 rounded-[2rem] bg-brand-deep p-6 text-white sm:p-8">
        <h2 className="flex items-center gap-2 font-heading text-2xl font-extrabold">
          <Sparkles className="size-6 text-coral" aria-hidden /> {fr("Prêt(e) à progresser ?")}
        </h2>
        {token ? <RequestAccess token={token} sent={r.requestSent} /> : null}
        <div className="flex flex-wrap gap-3">
          <Link href={r.programme.href} className={cn(BUTTON.ghost, "h-12 px-5 text-base")}>
            Découvrir le programme <ArrowRight className="size-4" aria-hidden />
          </Link>
          {r.bookingUrl ? (
            <a href={r.bookingUrl} target="_blank" rel="noopener" className={cn(BUTTON.ghost, "h-12 px-5 text-base")}>
              <CalendarCheck className="size-4" aria-hidden /> Réserver un appel conseil
            </a>
          ) : (
            <WhatsAppButton href={WHATSAPP} variant="ghost" className="h-12 px-5 text-base">
              Réserver un appel conseil
            </WhatsAppButton>
          )}
          <button type="button" onClick={() => void share()} className={cn(BUTTON.ghost, "h-12 px-5 text-base")}>
            <Share2 className="size-4" aria-hidden /> Partager mon résultat
          </button>
        </div>
        {diagnosticOn && !r.diagnosticDone && (
          <Link href="/diagnostic" className="text-sm font-semibold text-white/85 underline">
            {fr("Faire aussi le diagnostic de parcours (8 min) : ce qui freine vraiment votre anglais")}
          </Link>
        )}
      </section>

      <p className="text-sm text-muted-foreground">{fr(r.disclaimer)}</p>
      <div className="no-print flex flex-wrap gap-4">
        <button type="button" onClick={() => window.print()} className="flex items-center gap-2 text-sm font-semibold text-primary">
          <Printer className="size-4" aria-hidden /> Télécharger en PDF
        </button>
        {onRestart && (
          <button type="button" onClick={onRestart} className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <RotateCcw className="size-4" aria-hidden /> Refaire le test
          </button>
        )}
      </div>
    </article>
  );
}

/** Free result: what the Premium test adds, and its link (a new test, chosen at the start). */
function PremiumUpsell({ price }: { price: number }) {
  return (
    <section className="no-print relative grid gap-4 overflow-clip rounded-[2rem] bg-gradient-to-br from-primary to-brand-deep p-6 text-white sm:p-8">
      <span aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full bg-[radial-gradient(circle,rgb(255_87_87/0.3),transparent_70%)]" />
      <p className="relative flex items-center gap-2 text-sm font-bold tracking-wide text-white/85 uppercase">
        <Crown className="size-4" aria-hidden /> Test de niveau Premium{price > 0 ? ` · ${fcfa(price)}` : ""}
      </p>
      <h2 className="relative font-heading text-2xl font-extrabold">{fr("Allez plus loin : votre oral et votre plan sur 3 mois")}</h2>
      <ul className="relative grid gap-2">
        {["Une conversation de 3 minutes avec Anisha de Team Ish, et vos phrases corrigées", "Une analyse détaillée : points forts, priorités, mots de votre métier", "Votre feuille de route personnelle sur 3 mois, relue par un coach"].map((x) => (
          <li key={x} className="flex gap-2">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden /> {fr(x)}
          </li>
        ))}
      </ul>
      <Link href="/test-de-niveau/passer?offre=premium" className="relative inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white px-6 font-heading text-lg font-extrabold text-brand-deep shadow-[0_6px_0_0_rgb(0_0_0/0.25)] active:translate-y-1 active:shadow-none sm:w-fit">
        Passer le test Premium <ArrowRight className="size-5" aria-hidden />
      </Link>
    </section>
  );
}

/** The 3-month roadmap (Premium, published by a coach): one card per month, its 4 weeks, habits and checks. */
function Roadmap({ plan }: { plan: RoadmapPlan }) {
  return (
    <section className="grid gap-5 rounded-[2rem] border-2 border-coral bg-white p-6 sm:p-8">
      <div className="grid gap-2">
        <p className="flex items-center gap-2 text-xs font-bold tracking-wide text-coral-dark uppercase">
          <MapIcon className="size-4" aria-hidden /> Votre feuille de route · 3 mois
        </p>
        {plan.summary && <p className="text-lg text-ink">{fr(plan.summary)}</p>}
      </div>
      <ol className="grid gap-4">
        {plan.months.map((m, i) => (
          <li key={i} className="grid gap-3 rounded-2xl bg-brand-soft/60 p-4 sm:p-5">
            <div className="flex gap-3">
              <Badge n={i + 1} />
              <div className="grid gap-0.5">
                <h3 className="font-heading text-lg font-extrabold text-brand-deep">{fr(m.title)}</h3>
                {m.goal && <p className="text-sm text-primary">{fr(m.goal)}</p>}
              </div>
            </div>
            <ol className="grid gap-2 sm:grid-cols-2">
              {m.weeks.map((w, k) => (
                <li key={k} className="grid content-start gap-1 rounded-xl bg-white p-3">
                  <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    Semaine {i * 4 + k + 1}
                  </p>
                  {w.focus && <p className="font-semibold text-brand-deep">{fr(w.focus)}</p>}
                  <ul className="grid gap-1 text-sm text-ink/85">
                    {w.tasks.map((t, j) => (
                      <li key={j} className="flex gap-1.5">
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {fr(t)}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
      {plan.dailyHabits.length > 0 && (
        <div className="grid gap-2">
          <h3 className="font-heading text-lg font-extrabold text-brand-deep">{fr("Vos habitudes de chaque jour")}</h3>
          <ul className="grid gap-1.5">
            {plan.dailyHabits.map((h, i) => (
              <li key={i} className="flex gap-2 text-ink">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden /> {fr(h)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {plan.checkpoints.length > 0 && (
        <div className="grid gap-2">
          <h3 className="font-heading text-lg font-extrabold text-brand-deep">{fr("Comment savoir que vous progressez")}</h3>
          <ul className="grid gap-1.5">
            {plan.checkpoints.map((c, i) => (
              <li key={i} className="flex gap-2 text-ink">
                <Target className="mt-0.5 size-5 shrink-0 text-coral" aria-hidden /> {fr(c)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {plan.coachNote && (
        <p className="rounded-2xl border-2 border-coral/40 bg-white p-4 text-ink">
          <strong className="text-coral-dark">{fr("Le mot de votre coach : ")}</strong>
          {fr(plan.coachNote)}
        </p>
      )}
    </section>
  );
}

/** « Demander mon accès »: a sign-up request (Admin → Requests) with the result; WhatsApp + country needed. */
function RequestAccess({ token, sent: initial }: { token: string; sent: boolean }) {
  const [sent, setSent] = useState(initial);
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("BF");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (sent) return <p className="flex items-center gap-2 rounded-2xl bg-white/10 p-4 font-semibold"><CheckCircle2 className="size-5 text-white" aria-hidden /> {fr("Demande envoyée : un conseiller vous écrit très vite sur WhatsApp.")}</p>;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white px-6 font-heading text-lg font-extrabold text-brand-deep shadow-[0_6px_0_0_rgb(0_0_0/0.25)] active:translate-y-1 active:shadow-none sm:w-fit">
        Demander mon accès <ArrowRight className="size-5" aria-hidden />
      </button>
    );
  return (
    <form
      className="grid gap-3 rounded-2xl bg-white p-4 text-ink sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await requestAccessAction(token, { phone, country });
          if (!r.ok) return setError(r.error);
          setSent(true);
        });
      }}
    >
      <label className="grid gap-1 text-sm font-semibold text-brand-deep">
        Pays
        <select value={country} onChange={(e) => setCountry(e.target.value)} className="h-12 rounded-xl border-2 border-border bg-white px-3 text-base">
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
          <option value="OTHER">Autre pays</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold text-brand-deep">
        Numéro WhatsApp
        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" required className="h-12 rounded-xl border-2 border-border px-3 text-base" />
      </label>
      <button type="submit" disabled={pending} className={cn(BUTTON.coral, "h-12")}>
        {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null} Envoyer
      </button>
      {error && <p className="font-semibold text-coral-dark sm:col-span-3">{error}</p>}
      <p className="text-xs text-muted-foreground sm:col-span-3">{fr("Nous vous recontactons sur WhatsApp avec votre résultat pour choisir votre date de démarrage.")}</p>
    </form>
  );
}
