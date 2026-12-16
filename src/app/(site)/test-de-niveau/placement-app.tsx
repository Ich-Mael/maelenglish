"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpenText, Bookmark, CheckCircle2, Clock, Crown, Ear, Headphones, KeyRound, Loader2, Mic, MessagesSquare, Play, RotateCcw, SpellCheck, Volume2, Wifi } from "lucide-react";
import { BUTTON } from "@/components/site/ui";
import { fr } from "@/lib/diagnostic/questions";
import { phraseAccuracy } from "@/lib/lab/speech";
import type { PublicBank, PublicItem, PublicPron, UnitId } from "@/lib/placement/bank";
import type { AttemptState } from "@/lib/placement/service";
import type { PlacementReportView } from "@/lib/placement/report";
import { PlacementReport } from "./report-view";
import {
  answerAction,
  callStatusAction,
  finalizeAction,
  finishCallAction,
  getReportAction,
  leadAction,
  loadPlacementAction,
  prefillAction,
  readAloudAction,
  repeatAction,
  selfAssessmentAction,
  startCallAction,
  startPlacementAction,
  startPremiumAction,
  startUnitAction,
  submitUnitAction,
  tabSwitchAction,
  unlockPremiumAction,
} from "./actions";
import { cn } from "cn";

/*
 * The placement test (PLACEMENT_TEST_SPEC.md §3, owner decisions 2026-12-08), one screen at a time:
 * welcome → sound check → self-assessment → grammar → vocabulary → 5 listening clips → pronunciation
 * (each part timed by the SERVER: the countdown follows `deadlineAt`, corrected for the device's
 * clock, and keeps running through a reload) → email → optional speaking part (read aloud with the
 * browser's speech recognition, then a 3-minute call with Team Ish) → the report. The browser keeps
 * only the token (localStorage, in try/catch); answers are saved on the server one by one.
 * Two versions (owner decision 2026-12-12), chosen on the welcome screen: Free (the written test →
 * the level and score) and Premium (details asked first, paid online or opened with an access code;
 * + the speaking part, the detailed feedback and a 3-month roadmap from a coach).
 * Level versions (owner decision 2026-12-16): the details form asks the person's level — general (A1 →
 * C1), intermediate, upper-intermediate — when more than one version is ready; « Écoutez et répétez »
 * follows the pronunciation part in every test (sentences heard, then repeated: speech recognition).
 */

const LiveCall = dynamic(() => import("@/components/conversation/live-call"), {
  ssr: false,
  loading: () => (
    <p className="flex items-center gap-2 text-brand-deep">
      <Loader2 className="size-5 animate-spin" aria-hidden /> Connexion…
    </p>
  ),
});

const KEY = "me-placement";
const UNITS: UnitId[] = ["grammar", "vocabulary", "L1", "L2", "L3", "L4", "L5", "pron"];
const CLIP_IDS = ["L1", "L2", "L3", "L4", "L5"];
const audioSrc = (key: string) => `/api/placement/audio/${key}`;
const PARTNER_AVATAR = "/images/anisha-512.webp";

type Section = "grammar" | "vocabulary" | "listening" | "pron";
type Phase =
  | { k: "intro" }
  | { k: "premium" }
  | { k: "premium-pending" }
  | { k: "check" }
  | { k: "self"; step: number }
  | { k: "transition"; section: Section }
  | { k: "unit"; unit: UnitId }
  | { k: "timeup"; next: Phase }
  | { k: "repeat" }
  | { k: "lead" }
  | { k: "speaking" }
  | { k: "read" }
  | { k: "call" }
  | { k: "finishing"; label: string }
  | { k: "report" };

type Saved = { token: string; plays?: Record<string, number>; done?: boolean; premium?: boolean };
export type PremiumOfferView = { priceFcfa: number; online: boolean };
/** A level version the person can choose (only the ready ones, from the server). */
export type FormOption = { id: string; label: string; hint: string };
const fcfa = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n).replace(/[  ]/g, " ")} FCFA`;
const load = (): Saved | null => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
};
const store = (s: Saved | null) => {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
};
const noSubscribe = () => () => {};

const SECTION_INFO: Record<Section, { n: number; title: string; icon: typeof SpellCheck; count: (b: PublicBank) => string; minutes: (b: PublicBank) => string; text: string }> = {
  grammar: { n: 1, title: "Grammaire", icon: SpellCheck, count: (b) => `${b.grammar.items.length} questions`, minutes: (b) => `${Math.round(b.grammar.seconds / 60)} min`, text: "Choisissez la réponse correcte pour compléter chaque phrase." },
  vocabulary: { n: 2, title: "Vocabulaire professionnel", icon: BookOpenText, count: (b) => `${b.vocabulary.items.length} questions`, minutes: (b) => `${Math.round(b.vocabulary.seconds / 60)} min`, text: "Choisissez le mot ou l'expression qui convient." },
  listening: { n: 3, title: "Compréhension orale", icon: Headphones, count: (b) => `${b.clips.length} audios · ${b.clips.reduce((n, c) => n + c.items.length, 0)} questions`, minutes: () => "Chronomètre par audio", text: "Écoutez l'audio et répondez aux questions. Vous pouvez l'écouter deux fois. Le chronomètre démarre quand vous êtes prêt(e)." },
  pron: { n: 3, title: "Prononciation", icon: Ear, count: (b) => `${b.pron.items.length} questions`, minutes: (b) => `${Math.max(1, Math.round(b.pron.seconds / 60))} min`, text: "Écoutez et choisissez ce que vous entendez." },
};
const STEPS = ["Grammaire", "Vocabulaire", "Écoute", "Oral"];
const FREE_STEPS = STEPS.slice(0, 3);

function nextAfter(unit: UnitId): Phase {
  if (unit === "grammar") return { k: "transition", section: "vocabulary" };
  if (unit === "vocabulary") return { k: "transition", section: "listening" };
  if (unit === "L5") return { k: "transition", section: "pron" };
  if (unit === "pron") return { k: "lead" };
  return { k: "unit", unit: CLIP_IDS[CLIP_IDS.indexOf(unit) + 1] as UnitId };
}

/** Where to resume from the server's state. */
function phaseFrom(st: AttemptState): Phase {
  if (st.completed) return { k: "report" };
  if (st.tier === "premium" && st.premium?.status !== "unlocked") return { k: "premium-pending" };
  if (st.written) return { k: "speaking" };
  if (!st.selfAssessment) return { k: "self", step: 0 };
  for (const u of UNITS) {
    const s = st.units[u];
    if (!s) return u === "grammar" ? { k: "transition", section: "grammar" } : u === "vocabulary" ? { k: "transition", section: "vocabulary" } : u === "L1" ? { k: "transition", section: "listening" } : u === "pron" ? { k: "transition", section: "pron" } : { k: "unit", unit: u };
    if (!s.submitted) return { k: "unit", unit: u };
  }
  if (st.bank.repeat.length && !st.repeatDone) return { k: "repeat" };
  return { k: "lead" };
}

const recognitionSupported = () => typeof window !== "undefined" && !!((window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition);

export function PlacementApp({ diagnosticOn, offer, staff, forms }: { diagnosticOn: boolean; offer: PremiumOfferView; staff: boolean; forms: FormOption[] }) {
  const [phase, setPhase] = useState<Phase>({ k: "intro" });
  const [token, setToken] = useState("");
  const [state, setState] = useState<AttemptState | null>(null);
  const [offset, setOffset] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [report, setReport] = useState<PlacementReportView | null>(null);
  const [call, setCall] = useState<{ available: boolean; reason: string; partnerName: string } | null>(null);
  const [emailedTo, setEmailedTo] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const top = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const savedRaw = useSyncExternalStore(
    noSubscribe,
    () => {
      try {
        return localStorage.getItem(KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const saved = useMemo<Saved | null>(() => {
    try {
      return savedRaw ? (JSON.parse(savedRaw) as Saved) : null;
    } catch {
      return null;
    }
  }, [savedRaw]);
  const [dismissed, setDismissed] = useState(false);

  const go = useCallback((p: Phase) => {
    setPhase(p);
    setError("");
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }, []);

  const applyState = (st: AttemptState) => {
    setState(st);
    setOffset(st.serverNow - Date.now());
    setAnswers(st.answers);
  };

  // Integrity (light): leaving the tab during a timed part is counted, shown to staff only.
  const running = phase.k === "unit";
  useEffect(() => {
    if (!running || !token) return;
    const on = () => document.visibilityState === "hidden" && void tabSwitchAction(token);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [running, token]);

  const showReport = async (t: string) => {
    const r = await getReportAction(t);
    if (r) {
      setReport(r);
      go({ k: "report" });
    } else go({ k: "speaking" });
  };

  const finalizeNow = (label = "Calcul de votre niveau…", t = token) => {
    go({ k: "finishing", label });
    start(async () => {
      const r = await finalizeAction(t);
      if (!r.ok) {
        setError(r.error);
        return go(state?.tier === "free" ? { k: "lead" } : { k: "speaking" });
      }
      store({ token: t, done: true });
      setReport(r.report);
      go({ k: "report" });
    });
  };

  const resume = (t: string) =>
    start(async () => {
      const r = await loadPlacementAction(t);
      if (!r.ok) {
        store(null);
        setDismissed(true);
        return setError(r.error);
      }
      setToken(t);
      applyState(r.state);
      setDismissed(true);
      const p = phaseFrom(r.state);
      if (p.k === "report") await showReport(t);
      // The free test has no speaking part: a result left before « Voir mon résultat » is shown now.
      else if (p.k === "speaking" && r.state.tier === "free") finalizeNow(undefined, t);
      else go(p);
    });

  // The free test was started from its details form (FreeStart).
  const freeOpened = (t: string, st: AttemptState, email: string) => {
    store({ token: t });
    setToken(t);
    applyState(st);
    setEmailedTo(email);
    setDismissed(true);
    go({ k: "check" });
  };

  // « ?reprendre=<token> » (emailed link: receipt) or « ?reprendre=1 » (back from the payment page): resume at once.
  const autoResumed = useRef(false);
  useEffect(() => {
    if (autoResumed.current) return;
    autoResumed.current = true;
    const v = new URLSearchParams(window.location.search).get("reprendre");
    // « ?offre=premium » (the presentation page's Premium card, the free result's Premium card): straight to Premium.
    // Anything else opens on the free test's details form (the welcome screen with the two offers is gone,
    // owner decision 2026-12-15); an unfinished test on this device is offered above it.
    if (!v && new URLSearchParams(window.location.search).get("offre") === "premium") {
      // Not cancelled on cleanup: the ref above makes the effect run once (dev Strict Mode runs it twice).
      requestAnimationFrame(() => go({ k: "premium" }));
      return;
    }
    if (!v) return;
    window.history.replaceState(null, "", window.location.pathname);
    const t = v.length >= 20 ? v : load()?.token;
    if (!t) return;
    if (t !== load()?.token) store({ token: t });
    resume(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const restart = () => {
    store(null);
    setDismissed(true);
    setToken("");
    setState(null);
    setReport(null);
    go({ k: "intro" });
  };

  const pick = (itemId: string, value: string, meta: { ms?: number; plays?: number } = {}) => {
    setAnswers((a) => ({ ...a, [itemId]: value }));
    void answerAction(token, itemId, value, meta).then((r) => {
      if (!r.ok && r.late) setError(r.error);
    });
  };

  const unitStarted = (unit: UnitId, deadlineAt: number, serverNow: number) => {
    setOffset(serverNow - Date.now());
    setState((s) => (s ? { ...s, units: { ...s.units, [unit]: { deadlineAt, submitted: false, timedOut: false } } } : s));
  };

  const finishUnit = (unit: UnitId, timedOut: boolean) =>
    start(async () => {
      await submitUnitAction(token, unit);
      setState((s) => (s ? { ...s, units: { ...s.units, [unit]: { ...s.units[unit]!, submitted: true, timedOut } } } : s));
      // After the pronunciation part: « Écoutez et répétez » when the version has sentences with audio.
      const next: Phase = unit === "pron" && state?.bank.repeat.length && !state.repeatDone ? { k: "repeat" } : nextAfter(unit);
      go(timedOut ? { k: "timeup", next } : next);
    });

  /** A Premium test still locked (a code was asked for): its waiting screen. */
  const premiumWaiting = (t: string, st: AttemptState) => {
    store({ token: t, premium: true });
    setToken(t);
    applyState(st);
    setDismissed(true);
    go({ k: "premium-pending" });
  };
  const premiumOpened = (t: string, st: AttemptState) => {
    store({ token: t, premium: true });
    setToken(t);
    applyState(st);
    setDismissed(true);
    go({ k: "check" });
  };

  const bank = state?.bank;
  const resumeSaved = !dismissed && saved?.token && phase.k === "intro" ? saved : null;

  if (phase.k === "report" && report) return <div ref={top} className="scroll-mt-24"><PlacementReport report={report} emailedTo={emailedTo} token={token} diagnosticOn={diagnosticOn} onRestart={restart} /></div>;

  if (phase.k === "finishing")
    return (
      <div ref={top} className="grid scroll-mt-24 place-items-center gap-4 rounded-[2rem] border border-border bg-card p-10 text-center" role="status" aria-live="polite">
        <Loader2 className="size-10 animate-spin text-primary" aria-hidden />
        <p className="font-heading text-2xl font-extrabold text-brand-deep">{fr(phase.label)}</p>
      </div>
    );

  if (phase.k === "intro")
    return (
      <div ref={top} className="grid scroll-mt-24 gap-5">
        {resumeSaved && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-primary/20 bg-white p-4">
            <p className="min-w-0 flex-1 text-ink">{resumeSaved.done ? fr("Vous avez déjà un résultat sur cet appareil.") : fr("Vous avez un test en cours sur cet appareil : le chronomètre a continué.")}</p>
            <button type="button" onClick={() => resume(resumeSaved.token)} disabled={pending} className={cn(BUTTON.blue, "h-11 px-5 text-base")}>
              {resumeSaved.done ? "Voir mon résultat" : "Reprendre"} <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>
        )}
        {error && <p className="font-semibold text-coral-dark">{error}</p>}
        <FreeStart forms={forms} onOpened={freeOpened} />
      </div>
    );

  if (phase.k === "premium")
    return (
      <div ref={top} className="scroll-mt-24">
        <PremiumStart
          forms={forms}
          offer={offer}
          staff={staff}
          pendingToken={saved?.premium && !saved.done ? saved.token : undefined}
          onBack={() => router.push("/test-de-niveau")}
          onOpened={premiumOpened}
          onRequested={premiumWaiting}
          onPay={(t, url) => {
            store({ token: t, premium: true });
            window.location.href = url;
          }}
        />
      </div>
    );

  if (phase.k === "premium-pending")
    return (
      <div ref={top} className="scroll-mt-24">
        <PremiumPending
          token={token}
          offer={offer}
          requested={!!state?.premium?.codeRequested}
          onOpened={(st) => premiumOpened(token, st)}
          onRequested={(st) => applyState(st)}
          onRestart={restart}
        />
      </div>
    );

  if (!bank || !state) return null;

  return (
    <div ref={top} className="grid scroll-mt-24 gap-5">
      <Steps phase={phase} steps={state.tier === "premium" ? STEPS : FREE_STEPS} />
      {error && (
        <p role="alert" className="rounded-2xl border-2 border-coral bg-white px-4 py-3 font-semibold text-coral-dark">
          {error}
        </p>
      )}
      {phase.k === "check" && <SoundCheck clips={bank.clips.map((c) => c.audio)} onOk={() => go({ k: "self", step: 0 })} />}
      {phase.k === "self" && (
        <SelfAssessment
          step={phase.step}
          onStep={(step) => go({ k: "self", step })}
          onDone={(sa) =>
            start(async () => {
              const r = await selfAssessmentAction(token, sa);
              if (!r.ok) return setError(r.error);
              setState((s) => (s ? { ...s, selfAssessment: sa } : s));
              go({ k: "transition", section: "grammar" });
            })
          }
        />
      )}
      {phase.k === "transition" && (
        <Transition
          section={phase.section}
          bank={bank}
          pending={pending}
          onReady={() =>
            // Audio parts start their timer once the audio is loaded (on their own screen).
            phase.section === "listening" || phase.section === "pron"
              ? go({ k: "unit", unit: phase.section === "listening" ? "L1" : "pron" })
              : start(async () => {
                  const unit = phase.section as UnitId;
                  const r = await startUnitAction(token, unit);
                  if (!r.ok) return setError(r.error);
                  unitStarted(unit, r.deadlineAt, r.serverNow);
                  go({ k: "unit", unit });
                })
          }
        />
      )}
      {phase.k === "timeup" && (
        <section className="grid gap-4 rounded-[2rem] border border-border bg-card p-6 text-center sm:p-8">
          <Clock className="mx-auto size-10 text-coral" aria-hidden />
          <h2 className="font-heading text-2xl font-extrabold text-brand-deep">{fr("Temps écoulé — vos réponses ont été enregistrées")}</h2>
          <button type="button" onClick={() => go(phase.next)} className={cn(BUTTON.blue, "mx-auto w-fit")}>
            Continuer <ArrowRight className="size-5" aria-hidden />
          </button>
        </section>
      )}
      {phase.k === "unit" && (phase.unit === "grammar" || phase.unit === "vocabulary") && (
        <McqUnit
          key={phase.unit}
          title={SECTION_INFO[phase.unit].title}
          items={bank[phase.unit].items}
          answers={answers}
          deadlineAt={state.units[phase.unit]?.deadlineAt ?? 0}
          offset={offset}
          onPick={pick}
          onFinish={(timedOut) => finishUnit(phase.unit, timedOut)}
          pending={pending}
        />
      )}
      {phase.k === "unit" && CLIP_IDS.includes(phase.unit) && (
        <ClipUnit
          key={phase.unit}
          token={token}
          clip={bank.clips.find((c) => c.id === phase.unit)!}
          index={CLIP_IDS.indexOf(phase.unit)}
          started={state.units[phase.unit]}
          offset={offset}
          answers={answers}
          onStarted={unitStarted}
          onPick={pick}
          onFinish={(timedOut) => finishUnit(phase.unit, timedOut)}
          onError={setError}
          pending={pending}
        />
      )}
      {phase.k === "unit" && phase.unit === "pron" && (
        <PronUnit token={token} items={bank.pron.items} started={state.units.pron} offset={offset} answers={answers} onStarted={unitStarted} onPick={pick} onFinish={(timedOut) => finishUnit("pron", timedOut)} onError={setError} pending={pending} />
      )}
      {phase.k === "repeat" && (
        <SpeakSentences
          key="repeat"
          title="Écoutez et répétez"
          intro="Écoutez chaque phrase, puis appuyez sur le micro et répétez-la. Vous pouvez la réécouter avant de parler."
          sentences={bank.repeat.map((r) => r.text)}
          audio={bank.repeat.map((r) => audioSrc(`R-${r.id}`))}
          submit={(heard) => repeatAction(token, heard)}
          onDone={() => {
            setState((s) => (s ? { ...s, repeatDone: true } : s));
            go({ k: "lead" });
          }}
          onSkip={() =>
            start(async () => {
              await repeatAction(token, []);
              setState((s) => (s ? { ...s, repeatDone: true } : s));
              go({ k: "lead" });
            })
          }
        />
      )}
      {phase.k === "lead" && state.tier === "premium" && (
        <WrittenDone
          token={token}
          firstName={state.lead?.firstName ?? ""}
          onDone={(r) => {
            setCall(r.call);
            setState((s) => (s ? { ...s, written: true } : s));
            go({ k: "speaking" });
          }}
        />
      )}
      {phase.k === "lead" && state.tier !== "premium" && state.lead && (
        <FreeDone
          token={token}
          onDone={() => {
            setState((s) => (s ? { ...s, written: true } : s));
            finalizeNow();
          }}
        />
      )}
      {phase.k === "lead" && state.tier !== "premium" && !state.lead && (
        <LeadForm
          token={token}
          onDone={(r, email) => {
            setEmailedTo(email);
            setState((s) => (s ? { ...s, written: true, lead: { firstName: r.firstName } } : s));
            // The free test ends here: the level and score.
            finalizeNow();
          }}
        />
      )}
      {phase.k === "speaking" && (
        <SpeakingIntro
          firstName={state.lead?.firstName ?? ""}
          call={call}
          token={token}
          readDone={state.readAloud !== null}
          onCall={(c) => setCall(c)}
          onRead={() => go({ k: "read" })}
          onCallStart={() => go({ k: "call" })}
          onSkip={() => finalizeNow()}
        />
      )}
      {phase.k === "read" && (
        <ReadAloud
          sentences={bank.readAloud}
          token={token}
          onDone={(percent) => {
            setState((s) => (s ? { ...s, readAloud: percent } : s));
            if (call?.available) go({ k: "call" });
            else finalizeNow();
          }}
          onSkip={() => (call?.available ? go({ k: "call" }) : finalizeNow())}
        />
      )}
      {phase.k === "call" && (
        <CallStage
          token={token}
          partnerName={call?.partnerName ?? "Anisha"}
          onFinished={() => finalizeNow("Analyse de votre conversation et calcul de votre niveau…")}
          onSkip={() => finalizeNow()}
        />
      )}
    </div>
  );
}

// ── Pieces ────────────────────────────────────────────────────────────────

function Steps({ phase, steps }: { phase: Phase; steps: string[] }) {
  const at =
    phase.k === "transition" ? ({ grammar: 0, vocabulary: 1, listening: 2, pron: 2 } as const)[phase.section] : phase.k === "unit" ? (phase.unit === "grammar" ? 0 : phase.unit === "vocabulary" ? 1 : 2) : phase.k === "repeat" ? 2 : ["lead", "speaking", "read", "call"].includes(phase.k) ? 3 : -1;
  return (
    <ol className="flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold" aria-label="Parties du test">
      {steps.map((s, i) => (
        <li key={s} className={cn("flex items-center gap-1.5", i === at ? "text-primary" : i < at ? "text-brand-deep/70" : "text-muted-foreground")} aria-current={i === at ? "step" : undefined}>
          <span className={cn("flex size-6 items-center justify-center rounded-full text-xs", i === at ? "bg-primary text-white" : i < at ? "bg-brand-soft text-primary" : "bg-muted")}>{i < at ? "✓" : i + 1}</span> {s}
        </li>
      ))}
    </ol>
  );
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** The countdown from the server's deadline (alerts at 2 min and 30 s; calls `onExpire` once at 0). */
function Timer({ deadlineAt, offset, onExpire }: { deadlineAt: number; offset: number; onExpire: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  const left = Math.max(0, Math.ceil((deadlineAt - (now + offset)) / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (left <= 0 && !fired.current) {
      fired.current = true;
      onExpire();
    }
  }, [left, onExpire]);
  const announce = left <= 30 ? "Plus que 30 secondes" : left <= 120 ? "Plus que 2 minutes" : "";
  return (
    <>
      <span className={cn("rounded-full px-3 py-1 font-mono text-base font-bold tabular-nums", left <= 30 ? "bg-coral text-white" : left <= 120 ? "border-2 border-coral bg-white text-coral-dark" : "bg-brand-soft text-brand-deep")} aria-label={`Temps restant ${fmt(left)}`}>
        <Clock className="mr-1 inline size-4 align-[-2px]" aria-hidden />
        {fmt(left)}
      </span>
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
    </>
  );
}

function SoundCheck({ clips, onOk }: { clips: string[]; onOk: () => void }) {
  const [help, setHelp] = useState(false);
  const [played, setPlayed] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  // Preload the listening clips in the background while the person reads on.
  useEffect(() => {
    const els = clips.map((key) => {
      const a = new Audio();
      a.preload = "auto";
      a.src = audioSrc(key);
      return a;
    });
    return () => els.forEach((a) => (a.src = ""));
  }, [clips]);
  const play = () => {
    audio.current ??= new Audio(audioSrc("check"));
    audio.current.currentTime = 0;
    void audio.current.play().then(() => setPlayed(true)).catch(() => setPlayed(true));
  };
  return (
    <section className="grid gap-5 rounded-[2rem] border border-border bg-card p-6 sm:p-8">
      <h2 className="font-heading text-2xl font-extrabold text-brand-deep">Vérification du son</h2>
      <ul className="grid gap-2 rounded-2xl bg-brand-soft p-4 text-sm text-brand-deep">
        {[
          { icon: Headphones, text: "Prenez des écouteurs et installez-vous dans un endroit calme." },
          { icon: Wifi, text: "Une connexion stable suffit : les audios sont légers." },
          { icon: Clock, text: "Chaque partie est chronométrée. Vous pouvez faire une pause entre les parties." },
        ].map((x) => (
          <li key={x.text} className="flex items-start gap-2">
            <x.icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {fr(x.text)}
          </li>
        ))}
      </ul>
      <p className="text-ink/80">{fr("Appuyez sur le bouton et écoutez. Entendez-vous bien la voix ?")}</p>
      <button type="button" onClick={play} className="mx-auto flex size-24 items-center justify-center rounded-full border-4 border-coral bg-white text-coral shadow-[0_6px_0_0_var(--color-coral)] active:translate-y-1 active:shadow-none" aria-label="Écouter le son de test">
        <Volume2 className="size-10" aria-hidden />
      </button>
      {played && (
        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={onOk} className={BUTTON.blue}>
            <CheckCircle2 className="size-5" aria-hidden /> J&apos;entends bien
          </button>
          <button type="button" onClick={() => setHelp(true)} className={BUTTON.outline}>
            Je n&apos;entends rien
          </button>
        </div>
      )}
      {help && (
        <div className="rounded-2xl bg-brand-soft p-4 text-sm text-brand-deep">
          {fr("Montez le volume de votre téléphone, vérifiez que le mode silencieux est désactivé, branchez vos écouteurs, puis réécoutez.")}
        </div>
      )}
    </section>
  );
}

const SA1 = [
  { value: "A1", label: "me présenter et dire des choses très simples" },
  { value: "A2", label: "gérer des échanges simples et courants au travail" },
  { value: "B1", label: "participer à une réunion sur un sujet que je connais, avec des hésitations" },
  { value: "B2", label: "défendre mon point de vue et négocier avec une certaine aisance" },
  { value: "C1", label: "m'exprimer avec aisance, même sur des sujets complexes" },
  { value: "none", label: "je ne parle pas encore anglais" },
];
const SCALE = ["Pas du tout d'accord", "Plutôt pas d'accord", "Moyennement", "Plutôt d'accord", "Tout à fait d'accord"];

function SelfAssessment({ step, onStep, onDone }: { step: number; onStep: (s: number) => void; onDone: (sa: { sa1?: string; sa2?: number; sa3?: number }) => void }) {
  const [sa, setSa] = useState<{ sa1?: string; sa2?: number; sa3?: number }>({});
  const questions = [
    { key: "sa1" as const, label: "À l'oral, en anglais, je peux…" },
    { key: "sa2" as const, label: "Quand je parle anglais, on me comprend facilement." },
    { key: "sa3" as const, label: "Je comprends un anglophone qui parle à vitesse normale." },
  ];
  const q = questions[step];
  const choose = (v: string | number) => {
    const next = { ...sa, [q.key]: v };
    setSa(next);
    setTimeout(() => (step < 2 ? onStep(step + 1) : onDone(next)), 200);
  };
  return (
    <section className="grid gap-5 rounded-[2rem] border border-border bg-card p-6 sm:p-8" aria-labelledby="sa-label">
      <p className="text-sm font-semibold text-primary">
        Avant de commencer · {step + 1} / 3 · non noté
      </p>
      <h2 id="sa-label" className="font-heading text-2xl font-extrabold text-brand-deep">
        {fr(q.label)}
      </h2>
      {q.key === "sa1" ? (
        <div className="grid gap-2" role="radiogroup" aria-labelledby="sa-label">
          {SA1.map((o) => (
            <button key={o.value} type="button" role="radio" aria-checked={sa.sa1 === o.value} onClick={() => choose(o.value)} className={cn("min-h-12 rounded-2xl border-2 px-4 py-3 text-left font-semibold transition", sa.sa1 === o.value ? "border-coral bg-coral-soft text-coral-dark" : "border-border bg-white text-brand-deep hover:border-coral/50")}>
              {fr(o.label)}
            </button>
          ))}
        </div>
      ) : (
        <div className="grid gap-2" role="radiogroup" aria-labelledby="sa-label">
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={sa[q.key] === n} aria-label={`${n} — ${SCALE[n - 1]}`} onClick={() => choose(n)} className={cn("h-14 rounded-2xl border-2 font-heading text-xl font-extrabold transition", sa[q.key] === n ? "border-coral bg-coral-soft text-coral-dark" : "border-border bg-white text-brand-deep hover:border-coral/50")}>
                {n}
              </button>
            ))}
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{fr(SCALE[0])}</span>
            <span>{fr(SCALE[4])}</span>
          </div>
        </div>
      )}
      {step > 0 && (
        <button type="button" onClick={() => onStep(step - 1)} className="flex w-fit items-center gap-1 text-sm font-semibold text-muted-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Retour
        </button>
      )}
    </section>
  );
}

function Transition({ section, bank, onReady, pending }: { section: Section; bank: PublicBank; onReady: () => void; pending: boolean }) {
  const s = SECTION_INFO[section];
  return (
    <section className="grid justify-items-center gap-4 rounded-[2rem] border border-border bg-card p-6 text-center sm:p-10">
      <span className="flex size-16 items-center justify-center rounded-full bg-brand-soft text-primary">
        <s.icon className="size-8" aria-hidden />
      </span>
      <p className="text-sm font-bold tracking-wide text-coral-dark uppercase">Partie {s.n}</p>
      <h2 className="font-heading text-3xl font-extrabold text-brand-deep">{s.title}</h2>
      <p className="font-heading text-4xl font-extrabold text-primary">{s.minutes(bank)}</p>
      <p className="text-muted-foreground">{s.count(bank)}</p>
      <p className="max-w-md text-ink">{fr(s.text)}</p>
      <p className="max-w-md rounded-2xl bg-brand-soft px-4 py-2 text-sm text-brand-deep">{fr("Ne restez pas bloqué(e) : utilisez « Je ne sais pas » et passez à la suite.")}</p>
      <button type="button" onClick={onReady} disabled={pending} className={cn(BUTTON.coral, "mt-2")}>
        {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null} Je suis prêt(e) <ArrowRight className="size-5" aria-hidden />
      </button>
    </section>
  );
}

/** Answer cards (keys 1–4 choose, « Je ne sais pas » apart, dashed). */
function Options({ item, value, onPick, keys = true }: { item: { id: string; options: { id: string; text: string }[]; dontKnow: boolean }; value?: string; onPick: (v: string) => void; keys?: boolean }) {
  useEffect(() => {
    if (!keys) return;
    const on = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= item.options.length) onPick(item.options[n - 1].id);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [item, onPick, keys]);
  return (
    <div className="grid gap-2" role="radiogroup">
      {item.options.map((o, i) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onPick(o.id)} className={cn("flex min-h-12 items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left font-semibold transition", value === o.id ? "border-coral bg-coral-soft text-coral-dark" : "border-border bg-white text-brand-deep hover:border-coral/50")}>
          <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border text-xs", value === o.id ? "border-coral text-coral-dark" : "border-border text-muted-foreground")} aria-hidden>
            {i + 1}
          </span>
          <span lang="en">{o.text}</span>
        </button>
      ))}
      {item.dontKnow && (
        <button type="button" role="radio" aria-checked={value === "dont_know"} onClick={() => onPick("dont_know")} className={cn("mt-1 min-h-12 rounded-2xl border-2 border-dashed px-4 py-3 text-left font-semibold transition", value === "dont_know" ? "border-coral bg-coral-soft text-coral-dark" : "border-border text-muted-foreground hover:border-coral/50")}>
          Je ne sais pas
        </button>
      )}
    </div>
  );
}

function ConfirmFinish({ missing, onConfirm, onCancel, pending }: { missing: number; onConfirm: () => void; onCancel: () => void; pending: boolean }) {
  return (
    <div role="alertdialog" aria-labelledby="confirm-finish" className="grid gap-3 rounded-2xl border-2 border-coral bg-white p-4">
      <p id="confirm-finish" className="font-semibold text-brand-deep">
        {fr(`${missing} question${missing > 1 ? "s" : ""} sans réponse. Terminer quand même ?`)}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onConfirm} disabled={pending} className={cn(BUTTON.blue, "h-11 px-5 text-base")}>
          Terminer
        </button>
        <button type="button" onClick={onCancel} className={cn(BUTTON.outline, "h-11 px-5 text-base")}>
          Revenir aux questions
        </button>
      </div>
    </div>
  );
}

function McqUnit({ title, items, answers, deadlineAt, offset, onPick, onFinish, pending }: { title: string; items: PublicItem[]; answers: Record<string, string>; deadlineAt: number; offset: number; onPick: (id: string, v: string, meta?: { ms?: number }) => void; onFinish: (timedOut: boolean) => void; pending: boolean }) {
  const [index, setIndex] = useState(() => Math.max(0, items.findIndex((i) => !answers[i.id])));
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, [index]);
  const item = items[index];
  const missing = items.filter((i) => !answers[i.id]).length;
  const last = index === items.length - 1;
  const expire = useCallback(() => onFinish(true), [onFinish]);
  const choose = useCallback((v: string) => onPick(item.id, v, { ms: Date.now() - shownAt.current }), [item.id, onPick]);
  const next = useCallback(() => (last ? (missing ? setConfirm(true) : onFinish(false)) : setIndex((i) => i + 1)), [last, missing, onFinish]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === "Enter" && !(e.target instanceof HTMLButtonElement) && answers[item.id] && next();
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [answers, item.id, next]);

  return (
    <section className="grid gap-5 rounded-[2rem] border border-border bg-card p-5 sm:p-8" aria-labelledby={`q-${item.id}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-primary">
          {title} · Question {index + 1} / {items.length}
        </p>
        <Timer deadlineAt={deadlineAt} offset={offset} onExpire={expire} />
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-coral transition-[width]" style={{ width: `${((items.length - missing) / items.length) * 100}%` }} />
      </div>
      <h2 id={`q-${item.id}`} lang="en" className="font-heading text-2xl leading-snug font-extrabold text-brand-deep select-none sm:text-[1.65rem]">
        {item.stem}
      </h2>
      <Options key={item.id} item={item} value={answers[item.id]} onPick={choose} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} className="flex items-center gap-1 text-sm font-semibold text-muted-foreground disabled:opacity-40">
          <ArrowLeft className="size-4" aria-hidden /> Précédente
        </button>
        <button
          type="button"
          aria-pressed={marked.has(item.id)}
          onClick={() =>
            setMarked((m) => {
              const n = new Set(m);
              if (n.has(item.id)) n.delete(item.id);
              else n.add(item.id);
              return n;
            })
          }
          className={cn("flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold", marked.has(item.id) ? "bg-coral-soft text-coral-dark" : "text-muted-foreground hover:bg-muted")}
        >
          <Bookmark className="size-4" aria-hidden /> Marquer pour revoir
        </button>
        <button type="button" onClick={next} disabled={pending} className={cn(BUTTON.blue, "h-11 px-5 text-base")}>
          {last ? "Terminer la section" : "Suivante"} <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
      {confirm && <ConfirmFinish missing={missing} pending={pending} onConfirm={() => onFinish(false)} onCancel={() => setConfirm(false)} />}
      <nav aria-label="Aller à une question" className="flex flex-wrap gap-1.5">
        {items.map((it, i) => (
          <button key={it.id} type="button" onClick={() => setIndex(i)} aria-current={i === index ? "true" : undefined} aria-label={`Question ${i + 1}${answers[it.id] ? ", répondue" : ""}${marked.has(it.id) ? ", à revoir" : ""}`} className={cn("relative size-9 rounded-xl border-2 text-sm font-bold", i === index ? "border-primary text-primary" : answers[it.id] ? "border-transparent bg-brand-soft text-brand-deep" : "border-border text-muted-foreground")}>
            {i + 1}
            {marked.has(it.id) && <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-coral" aria-hidden />}
          </button>
        ))}
      </nav>
    </section>
  );
}

/** Loads an audio file (≤ 20 s, else « Réessayer »); the part's timer only starts once it's loaded (§4.2). */
function useLoadedAudio(srcs: string[]) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const els = useRef<HTMLAudioElement[]>([]);
  const key = srcs.join("|");
  useEffect(() => {
    let left = srcs.length;
    let done = false;
    const list = srcs.map((src) => {
      const a = new Audio();
      a.preload = "auto";
      a.oncanplaythrough = () => {
        a.oncanplaythrough = null;
        if (--left === 0 && !done) {
          done = true;
          setState("ready");
        }
      };
      a.onerror = () => !done && ((done = true), setState("failed"));
      a.src = src;
      a.load();
      return a;
    });
    els.current = list;
    const t = setTimeout(() => !done && ((done = true), setState("failed")), 20_000);
    return () => {
      clearTimeout(t);
      list.forEach((a) => {
        a.pause();
        a.oncanplaythrough = null;
        a.onerror = null;
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  return {
    state,
    els,
    retry: () => {
      setState("loading");
      setAttempt((n) => n + 1);
    },
  };
}

const playsOf = (key: string) => load()?.plays?.[key] ?? 0;
const savePlays = (key: string, n: number) => {
  const s = load();
  if (s) store({ ...s, plays: { ...(s.plays ?? {}), [key]: n } });
};

/** Play only: no seeking, no pause, 2 listens at most (counter kept on the device). */
function PlayButton({ getAudio, playsKey, label, max = 2, onPlays }: { getAudio: () => HTMLAudioElement | undefined; playsKey: string; label: string; max?: number; onPlays?: (n: number) => void }) {
  const [plays, setPlays] = useState(() => playsOf(playsKey));
  const [playing, setPlaying] = useState(false);
  const left = max - plays;
  const play = () => {
    const audio = getAudio();
    if (!audio || playing || left <= 0) return;
    audio.currentTime = 0;
    audio.onended = () => setPlaying(false);
    void audio.play().then(
      () => {
        setPlaying(true);
        const n = plays + 1;
        setPlays(n);
        savePlays(playsKey, n);
        onPlays?.(n);
      },
      () => setPlaying(false),
    );
  };
  return (
    <div className="grid justify-items-center gap-2">
      <button type="button" onClick={play} disabled={playing || left <= 0} aria-label={label} className={cn("relative flex size-20 items-center justify-center rounded-full border-4 border-coral bg-white text-coral shadow-[0_6px_0_0_var(--color-coral)] transition active:translate-y-1 active:shadow-none disabled:opacity-60", playing && "animate-pulse motion-reduce:animate-none")}>
        {playing ? <Volume2 className="size-9" aria-hidden /> : <Play className="size-9 translate-x-0.5" aria-hidden />}
      </button>
      <p className="text-sm font-semibold text-muted-foreground" aria-live="polite">
        {playing ? "Écoute en cours…" : left > 0 ? `Écoutes restantes : ${left}` : "Plus d'écoute disponible"}
      </p>
    </div>
  );
}

type Started = { deadlineAt: number; submitted: boolean } | undefined;

function ClipUnit({ token, clip, index, started, offset, answers, onStarted, onPick, onFinish, onError, pending }: { token: string; clip: PublicBank["clips"][number]; index: number; started: Started; offset: number; answers: Record<string, string>; onStarted: (u: UnitId, d: number, n: number) => void; onPick: (id: string, v: string, meta?: { ms?: number; plays?: number }) => void; onFinish: (timedOut: boolean) => void; onError: (e: string) => void; pending: boolean }) {
  const audio = useLoadedAudio([audioSrc(clip.audio)]);
  const [busy, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [plays, setPlays] = useState(() => playsOf(clip.id));
  const expire = useCallback(() => onFinish(true), [onFinish]);
  const missing = clip.items.filter((i) => !answers[i.id]).length;
  const begin = () =>
    start(async () => {
      const r = await startUnitAction(token, clip.id);
      if (!r.ok) return onError(r.error);
      onStarted(clip.id as UnitId, r.deadlineAt, r.serverNow);
    });
  return (
    <section className="grid gap-5 rounded-[2rem] border border-border bg-card p-5 sm:p-8">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-primary">
          Audio {index + 1} / 5 · <span lang="en">{clip.title}</span>
        </p>
        {started && <Timer deadlineAt={started.deadlineAt} offset={offset} onExpire={expire} />}
      </div>
      {!started ? (
        <div className="grid justify-items-center gap-4 py-4 text-center">
          {audio.state === "loading" && (
            <p className="flex items-center gap-2 text-brand-deep" role="status">
              <Loader2 className="size-5 animate-spin" aria-hidden /> {fr("Chargement de l'audio…")}
            </p>
          )}
          {audio.state === "failed" && (
            <>
              <p className="font-semibold text-coral-dark">{fr("L'audio ne se charge pas. Vérifiez votre connexion.")}</p>
              <button type="button" onClick={audio.retry} className={BUTTON.outline}>
                <RotateCcw className="size-5" aria-hidden /> Réessayer
              </button>
            </>
          )}
          {audio.state === "ready" && (
            <>
              <p className="text-ink">{fr(`Audio prêt. ${clip.items.length} questions, vous pourrez écouter deux fois. Le chronomètre démarre maintenant.`)}</p>
              <button type="button" onClick={begin} disabled={busy} className={BUTTON.coral}>
                {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null} Je suis prêt(e) <ArrowRight className="size-5" aria-hidden />
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <PlayButton getAudio={() => audio.els.current[0]} playsKey={clip.id} label="Écouter l'audio" onPlays={setPlays} />
          {audio.state !== "ready" && (
            <p className="text-center text-sm text-muted-foreground">
              {audio.state === "failed" ? (
                <button type="button" onClick={audio.retry} className="font-semibold underline">
                  Recharger l&apos;audio
                </button>
              ) : (
                fr("Chargement de l'audio…")
              )}
            </p>
          )}
          <ol className="grid gap-5">
            {clip.items.map((it, i) => (
              <li key={it.id} className="grid gap-2">
                <h3 lang="en" className="font-heading text-lg font-extrabold text-brand-deep select-none">
                  {i + 1}. {it.stem}
                </h3>
                <Options item={it} value={answers[it.id]} onPick={(v) => onPick(it.id, v, { plays })} keys={false} />
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => (missing ? setConfirm(true) : onFinish(false))} disabled={pending} className={cn(BUTTON.blue, "w-full sm:w-fit sm:justify-self-end")}>
            {index < 4 ? "Audio suivant" : "Terminer l'écoute"} <ArrowRight className="size-5" aria-hidden />
          </button>
          {confirm && <ConfirmFinish missing={missing} pending={pending} onConfirm={() => onFinish(false)} onCancel={() => setConfirm(false)} />}
        </>
      )}
    </section>
  );
}

function PronUnit({ token, items, started, offset, answers, onStarted, onPick, onFinish, onError, pending }: { token: string; items: PublicPron[]; started: Started; offset: number; answers: Record<string, string>; onStarted: (u: UnitId, d: number, n: number) => void; onPick: (id: string, v: string, meta?: { plays?: number }) => void; onFinish: (timedOut: boolean) => void; onError: (e: string) => void; pending: boolean }) {
  const srcs = items.flatMap((p) => (p.kind === "ab" ? [audioSrc(`${p.id}-A`), audioSrc(`${p.id}-B`)] : [audioSrc(p.id)]));
  const audio = useLoadedAudio(srcs);
  const [busy, start] = useTransition();
  const [index, setIndex] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const expire = useCallback(() => onFinish(true), [onFinish]);
  const missing = items.filter((i) => !answers[i.id]).length;
  const item = items[index];
  const offsetOf = (i: number) => items.slice(0, i).reduce((n, p) => n + (p.kind === "ab" ? 2 : 1), 0);
  const begin = () =>
    start(async () => {
      const r = await startUnitAction(token, "pron");
      if (!r.ok) return onError(r.error);
      onStarted("pron", r.deadlineAt, r.serverNow);
    });
  const last = index === items.length - 1;
  return (
    <section className="grid gap-5 rounded-[2rem] border border-border bg-card p-5 sm:p-8">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-primary">
          Prononciation{started ? ` · Question ${index + 1} / ${items.length}` : ""}
        </p>
        {started && <Timer deadlineAt={started.deadlineAt} offset={offset} onExpire={expire} />}
      </div>
      {!started ? (
        <div className="grid justify-items-center gap-4 py-4 text-center">
          {audio.state === "loading" && (
            <p className="flex items-center gap-2 text-brand-deep" role="status">
              <Loader2 className="size-5 animate-spin" aria-hidden /> {fr("Chargement des audios…")}
            </p>
          )}
          {audio.state === "failed" && (
            <button type="button" onClick={audio.retry} className={BUTTON.outline}>
              <RotateCcw className="size-5" aria-hidden /> Réessayer
            </button>
          )}
          {audio.state === "ready" && (
            <button type="button" onClick={begin} disabled={busy} className={BUTTON.coral}>
              Je suis prêt(e) <ArrowRight className="size-5" aria-hidden />
            </button>
          )}
        </div>
      ) : (
        <>
          <h2 lang="en" className="font-heading text-2xl font-extrabold text-brand-deep">
            {item.question}
          </h2>
          {item.kind === "ab" ? (
            <div className="grid grid-cols-2 gap-4">
              {(["A", "B"] as const).map((x, j) => (
                <div key={x} className="grid justify-items-center gap-1">
                  <p className="font-heading font-extrabold text-brand-deep">Enregistrement {x}</p>
                  <PlayButton key={`${item.id}-${x}`} getAudio={() => audio.els.current[offsetOf(index) + j]} playsKey={`${item.id}-${x}`} label={`Écouter l'enregistrement ${x}`} />
                </div>
              ))}
            </div>
          ) : (
            <PlayButton key={`play-${item.id}`} getAudio={() => audio.els.current[offsetOf(index)]} playsKey={item.id} label="Écouter" />
          )}
          <Options key={`options-${item.id}`} item={item} value={answers[item.id]} onPick={(v) => onPick(item.id, v, { plays: playsOf(item.id) })} />
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} className="flex items-center gap-1 text-sm font-semibold text-muted-foreground disabled:opacity-40">
              <ArrowLeft className="size-4" aria-hidden /> Précédente
            </button>
            <button type="button" onClick={() => (last ? (missing ? setConfirm(true) : onFinish(false)) : setIndex((i) => i + 1))} disabled={pending} className={cn(BUTTON.blue, "h-11 px-5 text-base")}>
              {last ? "Terminer" : "Suivante"} <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>
          {confirm && <ConfirmFinish missing={missing} pending={pending} onConfirm={() => onFinish(false)} onCancel={() => setConfirm(false)} />}
        </>
      )}
    </section>
  );
}

const input = "h-12 w-full rounded-2xl border-2 border-border bg-background px-4 text-base outline-none focus:border-primary aria-[invalid=true]:border-coral";

type LeadValues = { firstName: string; lastName: string; field: string; email: string; phone: string; consentAnalysis: boolean; consentMarketing: boolean };
const EMPTY_LEAD: LeadValues = { firstName: "", lastName: "", field: "", email: "", phone: "", consentAnalysis: false, consentMarketing: false };

/** The lead's values, pre-filled from a diagnostic done on this device (spec §11); `diagToken` links it. */
function useLead() {
  const [v, setV] = useState<LeadValues>(EMPTY_LEAD);
  const diagToken = useRef("");
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem("me-diagnostic") ?? "null") as { token?: string } | null;
      if (!d?.token) return;
      diagToken.current = d.token;
      void prefillAction(d.token).then((l) => l && setV((x) => ({ ...x, ...Object.fromEntries(Object.entries(l).filter(([k, val]) => val && !x[k as keyof typeof x])) })));
    } catch {
      /* nothing */
    }
  }, []);
  return { v, setV, diagToken };
}

function LeadFields({ v, setV, bad }: { v: LeadValues; setV: React.Dispatch<React.SetStateAction<LeadValues>>; bad: (f: string) => boolean }) {
  const set = (k: keyof LeadValues) => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const field = (k: "firstName" | "lastName" | "field" | "email" | "phone", label: string, type = "text", hint?: string, auto?: string) => (
    <label className="grid content-start gap-1.5">
      <span className="font-semibold text-brand-deep">{label}</span>
      <input type={type} value={v[k]} onChange={set(k)} autoComplete={auto} aria-invalid={bad(k)} className={input} />
      {hint && <span className="text-xs text-muted-foreground">{fr(hint)}</span>}
    </label>
  );
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("firstName", "Prénom", "text", undefined, "given-name")}
        {field("lastName", "Nom", "text", undefined, "family-name")}
        {field("field", "Votre métier ou domaine d'études", "text", "Par exemple : comptable, chargée de projet, étudiant en droit.")}
        {field("email", "Email", "email", undefined, "email")}
        {field("phone", "WhatsApp (facultatif)", "tel", "Avec l'indicatif si vous n'êtes pas au Burkina Faso.", "tel")}
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={v.consentAnalysis} onChange={set("consentAnalysis")} aria-invalid={bad("consentAnalysis")} className="mt-1 size-5 accent-[var(--color-primary)]" />
        <span className="text-sm text-ink">{fr("J'accepte que MaelEnglish analyse mes réponses pour calculer mon niveau et me l'envoyer. (obligatoire)")}</span>
      </label>
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={v.consentMarketing} onChange={set("consentMarketing")} className="mt-1 size-5 accent-[var(--color-primary)]" />
        <span className="text-sm text-ink">{fr("J'accepte de recevoir des conseils et les nouveautés MaelEnglish par email.")}</span>
      </label>
    </>
  );
}

const Privacy = () => (
  <p className="text-xs text-muted-foreground">
    {fr("Vos données restent confidentielles. Voir notre")}{" "}
    <a href="/confidentialite" className="underline">
      politique de confidentialité
    </a>
    .
  </p>
);

/** The free test (owner decision 2026-12-15): the person's details first, then the test — nothing about Premium here. */
/**
 * « Quel est votre niveau aujourd'hui ? » (owner decision 2026-12-16): the version of the test, shown when
 * more than one is ready. « Débutant ou je ne sais pas » = the general test (A1 → C1).
 */
function LevelPicker({ forms, value, onChange, bad }: { forms: FormOption[]; value: string; onChange: (id: string) => void; bad: boolean }) {
  if (forms.length < 2) return null;
  return (
    <fieldset className="grid gap-2" aria-invalid={bad}>
      <legend className="mb-2 font-semibold text-brand-deep">{fr("Votre niveau d'anglais aujourd'hui")}</legend>
      <p className="-mt-1 mb-1 text-sm text-muted-foreground">{fr("Vous passerez le test qui correspond à votre niveau.")}</p>
      {forms.map((f) => (
        <label key={f.id} className={cn("flex cursor-pointer items-start gap-3 rounded-2xl border-2 bg-white p-4 transition-colors", value === f.id ? "border-primary bg-brand-soft/60" : bad ? "border-coral" : "border-border hover:border-primary/40")}>
          <input type="radio" name="level" value={f.id} checked={value === f.id} onChange={() => onChange(f.id)} className="mt-1 size-5 shrink-0 accent-[var(--color-primary)]" />
          <span>
            <strong className="block text-brand-deep">{fr(f.label)}</strong>
            <span className="text-sm text-muted-foreground">{fr(f.hint)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function FreeStart({ forms, onOpened }: { forms: FormOption[]; onOpened: (token: string, st: AttemptState, email: string) => void }) {
  const { v, setV, diagToken } = useLead();
  const [form, setForm] = useState(forms.length < 2 ? "general" : "");
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return setError({ text: "Choisissez votre niveau d'anglais.", field: "level" });
    start(async () => {
      setError(null);
      const q = new URLSearchParams(window.location.search);
      const r = await startPlacementAction({ source: q.get("utm_source") ?? "", medium: q.get("utm_medium") ?? "", campaign: q.get("utm_campaign") ?? "" }, v, diagToken.current || undefined, form);
      if (!r.ok) return setError({ text: r.error, field: r.field });
      if (q.get("offre")) window.history.replaceState(null, "", window.location.pathname);
      onOpened(r.token, r.state, v.email);
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-5 rounded-[2rem] border border-border bg-card p-6 sm:p-8" noValidate>
      <div className="grid gap-1">
        <p className="text-sm font-bold tracking-wide text-primary uppercase">Test gratuit · 25 minutes</p>
        <h2 className="font-heading text-2xl font-extrabold text-brand-deep">{fr("D'abord, faisons connaissance")}</h2>
        <p className="text-muted-foreground">{fr("Votre résultat s'affichera à la fin du test, et vous le recevrez aussi par email.")}</p>
      </div>
      <LeadFields v={v} setV={setV} bad={(f) => error?.field === f} />
      <LevelPicker forms={forms} value={form} onChange={setForm} bad={error?.field === "level"} />
      {error && (
        <p role="alert" className="font-semibold text-coral-dark">
          {error.text}
        </p>
      )}
      <button type="submit" disabled={pending} className={cn(BUTTON.coral, "w-full sm:w-fit")}>
        {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null} Commencer le test <ArrowRight className="size-5" aria-hidden />
      </button>
      <Privacy />
    </form>
  );
}

/** End of a free test whose details were given at the start: the result is computed at once (no form). */
function FreeDone({ token, onDone }: { token: string; onDone: () => void }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const sent = useRef(false);
  const send = useCallback(
    () =>
      start(async () => {
        const r = await leadAction(token, {});
        if (!r.ok) return setError(r.error);
        onDone();
      }),
    [token, onDone],
  );
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    send();
  }, [send]);
  return (
    <section className="grid place-items-center gap-4 rounded-[2rem] border border-border bg-card p-10 text-center" role="status" aria-live="polite">
      {error ? (
        <>
          <p className="font-semibold text-coral-dark">{error}</p>
          <button type="button" onClick={send} disabled={pending} className={BUTTON.coral}>
            Réessayer <ArrowRight className="size-5" aria-hidden />
          </button>
        </>
      ) : (
        <>
          <Loader2 className="size-10 animate-spin text-primary" aria-hidden />
          <p className="font-heading text-2xl font-extrabold text-brand-deep">{fr("Calcul de votre niveau…")}</p>
        </>
      )}
    </section>
  );
}

function LeadForm({ token, onDone }: { token: string; onDone: (r: { firstName: string; overall: string }, email: string) => void }) {
  const { v, setV, diagToken } = useLead();
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await leadAction(token, v, diagToken.current || undefined);
      if (!r.ok) return setError({ text: r.error, field: r.field });
      onDone(r, v.email);
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-5 rounded-[2rem] border border-border bg-card p-6 sm:p-8" noValidate>
      <div className="grid gap-1">
        <h2 className="font-heading text-2xl font-extrabold text-brand-deep">{fr("Votre résultat est prêt. Où devons-nous l'envoyer ?")}</h2>
        <p className="text-muted-foreground">{fr("Vous le verrez tout de suite à l'écran, et vous le recevrez aussi par email.")}</p>
      </div>
      <LeadFields v={v} setV={setV} bad={(f) => error?.field === f} />
      {error && (
        <p role="alert" className="font-semibold text-coral-dark">
          {error.text}
        </p>
      )}
      <button type="submit" disabled={pending} className={cn(BUTTON.coral, "w-full sm:w-fit")}>
        {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null} Voir mon résultat <ArrowRight className="size-5" aria-hidden />
      </button>
      <Privacy />
    </form>
  );
}

// ── Free or Premium ─────────────────────────────────────────────────────────

/** Premium: the details first (the result and the roadmap are emailed), then pay online or enter an access code. */
function PremiumStart({ forms, offer, staff, pendingToken, onBack, onOpened, onRequested, onPay }: { forms: FormOption[]; offer: PremiumOfferView; staff: boolean; pendingToken?: string; onBack: () => void; onOpened: (token: string, st: AttemptState) => void; onRequested: (token: string, st: AttemptState) => void; onPay: (token: string, url: string) => void }) {
  const { v, setV } = useLead();
  const [code, setCode] = useState("");
  // Without online payment (owner decision 2026-12-15) the person asks the team for a code by default.
  const [how, setHow] = useState<"pay" | "code" | "request">(offer.online ? "pay" : "request");
  const [form, setForm] = useState(forms.length < 2 ? "general" : "");
  const withCode = how === "code";
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [pending, start] = useTransition();
  const go = (mode: "pay" | "code" | "staff" | "request") => {
    if (!form) return setError({ text: "Choisissez votre niveau d'anglais.", field: "level" });
    start(async () => {
      setError(null);
      const q = new URLSearchParams(window.location.search);
      const r = await startPremiumAction(v, { mode, code, token: pendingToken, form, utm: { source: q.get("utm_source") ?? "", medium: q.get("utm_medium") ?? "", campaign: q.get("utm_campaign") ?? "" } });
      if (!r.ok) return setError({ text: r.error, field: r.field });
      if (r.payUrl) return onPay(r.token, r.payUrl);
      if (r.state?.premium?.status === "pending") return onRequested(r.token, r.state);
      if (r.state) onOpened(r.token, r.state);
    });
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        go(how);
      }}
      className="grid gap-5 rounded-[2rem] border border-border bg-card p-6 sm:p-8"
      noValidate
    >
      <div className="grid gap-1">
        <p className="flex items-center gap-2 text-sm font-bold tracking-wide text-coral-dark uppercase">
          <Crown className="size-4" aria-hidden /> Test de niveau Premium{offer.priceFcfa > 0 ? ` · ${fcfa(offer.priceFcfa)}` : ""}
        </p>
        <h2 className="font-heading text-2xl font-extrabold text-brand-deep">{fr("D'abord, faisons connaissance")}</h2>
        <p className="text-muted-foreground">{fr("Votre résultat détaillé et votre feuille de route sur 3 mois vous seront envoyés à cette adresse.")}</p>
      </div>
      <LeadFields v={v} setV={setV} bad={(f) => error?.field === f} />
      <LevelPicker forms={forms} value={form} onChange={setForm} bad={error?.field === "level"} />
      <fieldset className="grid gap-3 rounded-2xl bg-brand-soft/60 p-4">
        <legend className="sr-only">Mode de paiement</legend>
        {offer.online && (
          <label className="flex items-start gap-3">
            <input type="radio" name="how" checked={how === "pay"} onChange={() => setHow("pay")} className="mt-1 size-5 accent-[var(--color-primary)]" />
            <span>
              <strong className="text-brand-deep">{fr(`Payer ${fcfa(offer.priceFcfa)} en ligne`)}</strong>
              <span className="block text-sm text-muted-foreground">{fr("Orange Money, Moov Money, Wave ou carte bancaire. Le test s'ouvre dès que le paiement est confirmé.")}</span>
            </span>
          </label>
        )}
        {!offer.online && (
          <label className="flex items-start gap-3">
            <input type="radio" name="how" checked={how === "request"} onChange={() => setHow("request")} className="mt-1 size-5 accent-[var(--color-primary)]" />
            <span>
              <strong className="text-brand-deep">{fr("Je demande mon code d'accès")}</strong>
              <span className="block text-sm text-muted-foreground">
                {fr(`L'équipe MaelEnglish vous contacte pour le paiement${offer.priceFcfa > 0 ? ` (${fcfa(offer.priceFcfa)})` : ""}, puis vous envoie votre code par email.`)}
              </span>
            </span>
          </label>
        )}
        <label className="flex items-start gap-3">
          <input type="radio" name="how" checked={withCode} onChange={() => setHow("code")} className="mt-1 size-5 accent-[var(--color-primary)]" />
          <span className="grid gap-2">
            <strong className="text-brand-deep">{fr("J'ai un code d'accès")}</strong>
            {withCode && (
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD-EFGH" aria-label="Code d'accès" aria-invalid={error?.field === "code"} autoCapitalize="characters" className={cn(input, "max-w-xs font-mono tracking-widest")} />
            )}
          </span>
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="font-semibold text-coral-dark">
          {error.text}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={cn(BUTTON.coral, "w-full sm:w-fit")}>
          {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : withCode ? <KeyRound className="size-5" aria-hidden /> : null}
          {how === "code" ? "Valider mon code" : how === "request" ? "Demander mon code" : `Payer ${fcfa(offer.priceFcfa)}`} <ArrowRight className="size-5" aria-hidden />
        </button>
        <button type="button" onClick={onBack} className="font-semibold text-muted-foreground underline">
          Retour
        </button>
        {staff && (
          <button type="button" onClick={() => go("staff")} disabled={pending} className="text-sm font-semibold text-primary underline">
            Staff: try Premium without paying
          </button>
        )}
      </div>
      <Privacy />
    </form>
  );
}

/** A Premium test waiting for its payment (came back without paying, or the operator hasn't confirmed yet). */
function PremiumPending({ token, offer, requested, onOpened, onRequested, onRestart }: { token: string; offer: PremiumOfferView; requested: boolean; onOpened: (st: AttemptState) => void; onRequested: (st: AttemptState) => void; onRestart: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const check = () =>
    start(async () => {
      setError("");
      const r = await loadPlacementAction(token);
      if (!r.ok) return setError(r.error);
      if (r.state.premium?.status === "unlocked") return onOpened(r.state);
      setError("Le paiement n'est pas encore confirmé. Si vous l'avez validé sur votre téléphone, patientez une minute puis réessayez.");
    });
  const unlock = (mode: "pay" | "code" | "request") =>
    start(async () => {
      setError("");
      const r = await unlockPremiumAction(token, { mode, code });
      if (!r.ok) return setError(r.error);
      if (r.payUrl) window.location.href = r.payUrl;
      else if (r.state?.premium?.status === "pending") onRequested(r.state);
      else if (r.state) onOpened(r.state);
    });
  return (
    <section className="grid gap-5 rounded-[2rem] border border-border bg-card p-6 sm:p-8">
      <div className="grid gap-1">
        <p className="flex items-center gap-2 text-sm font-bold tracking-wide text-coral-dark uppercase">
          <Crown className="size-4" aria-hidden /> Test de niveau Premium
        </p>
        <h2 className="font-heading text-2xl font-extrabold text-brand-deep">{fr("Votre test vous attend")}</h2>
        <p className="text-muted-foreground">{fr(offer.online ? "Il s'ouvre dès que votre paiement est confirmé, ou avec un code d'accès." : "Il s'ouvre avec votre code d'accès.")}</p>
      </div>
      {requested && !offer.online && (
        <p className="flex gap-2 rounded-2xl bg-brand-soft p-4 text-brand-deep">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <span>{fr(`Votre demande est envoyée. L'équipe MaelEnglish vous contacte pour le paiement${offer.priceFcfa > 0 ? ` (${fcfa(offer.priceFcfa)})` : ""}, puis vous envoie votre code par email. Saisissez-le ici, ou ouvrez le lien de l'email.`)}</span>
        </p>
      )}
      {(offer.online || !requested) && (
        <div className="flex flex-wrap gap-3">
          {offer.online ? (
            <>
              <button type="button" onClick={check} disabled={pending} className={cn(BUTTON.blue, "h-12 px-5 text-base")}>
                {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RotateCcw className="size-4" aria-hidden />} {fr("J'ai payé : vérifier")}
              </button>
              <button type="button" onClick={() => unlock("pay")} disabled={pending} className={cn(BUTTON.coral, "h-12 px-5 text-base")}>
                {fr(`Payer ${fcfa(offer.priceFcfa)}`)}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => unlock("request")} disabled={pending} className={cn(BUTTON.coral, "h-12 px-5 text-base")}>
              {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} {fr("Demander mon code d'accès")}
            </button>
          )}
        </div>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          unlock("code");
        }}
      >
        <label className="grid gap-1.5">
          <span className="font-semibold text-brand-deep">{fr("Code d'accès")}</span>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD-EFGH" autoCapitalize="characters" className={cn(input, "w-56 font-mono tracking-widest")} />
        </label>
        <button type="submit" disabled={pending || code.length < 6} className={cn(BUTTON.blue, "h-12 px-5 text-base")}>
          <KeyRound className="size-4" aria-hidden /> Valider
        </button>
      </form>
      {error && (
        <p role="alert" className="font-semibold text-coral-dark">
          {error}
        </p>
      )}
      <button type="button" onClick={onRestart} className="w-fit text-sm font-semibold text-muted-foreground underline">
        {fr("Passer plutôt le test gratuit")}
      </button>
    </section>
  );
}

/** Premium: the written part is over (the details were given before paying) → the speaking part. */
function WrittenDone({ token, firstName, onDone }: { token: string; firstName: string; onDone: (r: { call: { available: boolean; reason: string; partnerName: string } }) => void }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const next = () =>
    start(async () => {
      setError("");
      const r = await leadAction(token, {});
      if (!r.ok) return setError(r.error);
      onDone(r);
    });
  return (
    <section className="grid gap-4 rounded-[2rem] border border-border bg-card p-6 text-center sm:p-8">
      <CheckCircle2 className="mx-auto size-10 text-primary" aria-hidden />
      <h2 className="font-heading text-2xl font-extrabold text-brand-deep">{fr(`Bravo ${firstName} : la partie écrite est terminée !`)}</h2>
      <p className="text-muted-foreground">{fr("Place maintenant à votre oral.")}</p>
      {error && <p className="font-semibold text-coral-dark">{error}</p>}
      <button type="button" onClick={next} disabled={pending} className={cn(BUTTON.coral, "mx-auto w-fit")}>
        {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : null} Continuer <ArrowRight className="size-5" aria-hidden />
      </button>
    </section>
  );
}

function SpeakingIntro({ firstName, call, token, readDone, onCall, onRead, onCallStart, onSkip }: { firstName: string; call: { available: boolean; reason: string; partnerName: string } | null; token: string; readDone: boolean; onCall: (c: { available: boolean; reason: string; partnerName: string }) => void; onRead: () => void; onCallStart: () => void; onSkip: () => void }) {
  const canRead = useSyncExternalStore(noSubscribe, recognitionSupported, () => false);
  // Resumed on this screen (page reloaded): ask whether the call is still possible (once).
  const asked = useRef(false);
  useEffect(() => {
    if (call || asked.current) return;
    asked.current = true;
    void callStatusAction(token).then((c) => onCall(c ?? { available: false, reason: "La conversation n'est pas disponible.", partnerName: "Anisha" }));
  }, [call, token, onCall]);
  const partner = call?.partnerName ?? "Anisha";
  const begin = () => (canRead && !readDone ? onRead() : call?.available ? onCallStart() : onSkip());
  const nothing = (!canRead || readDone) && call !== null && !call.available;
  return (
    <section className="grid gap-5 overflow-clip rounded-[2rem] bg-gradient-to-br from-primary to-brand-deep p-6 text-white sm:p-8">
      <p className="text-sm font-bold tracking-wide text-white/80 uppercase">{fr(`Bravo ${firstName} : la partie écrite est terminée !`)}</p>
      <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/anisha-card-480.webp" alt={`${partner}, de Team Ish`} width={160} height={160} className="size-32 rounded-3xl object-cover ring-4 ring-white/30 sm:size-40" />
        <div className="grid gap-2">
          <h2 className="font-heading text-3xl font-extrabold">{fr("Premium : place à votre oral")}</h2>
          <p className="text-white/90">{fr(`5 minutes. C'est la partie qui compte le plus au travail : votre niveau à l'oral, vos propres phrases corrigées, et la base de votre feuille de route sur 3 mois.`)}</p>
        </div>
      </div>
      <ol className="grid gap-3">
        <li className={cn("flex gap-3 rounded-2xl bg-white/10 p-4", (!canRead || readDone) && "opacity-70")}>
          <Mic className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>
            <strong>{fr("1. Lecture à voix haute (1 min)")}</strong> — {readDone ? "faite ✓" : canRead ? fr("lisez 5 phrases : nous vérifions que vos mots sont bien compris.") : fr("pas disponible sur ce navigateur (essayez Chrome).")}
          </span>
        </li>
        <li className={cn("flex gap-3 rounded-2xl bg-white/10 p-4", call && !call.available && "opacity-70")}>
          <MessagesSquare className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>
            <strong>{fr(`2. Conversation avec ${partner} de Team Ish (3 min)`)}</strong> — {call === null ? "…" : call.available ? fr("présentez-vous, parlez de votre travail : elle s'adapte à votre niveau.") : fr(call.reason)}
          </span>
        </li>
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        {!nothing && (
          <button type="button" onClick={begin} disabled={call === null} className="inline-flex h-14 items-center gap-2 rounded-2xl bg-white px-6 font-heading text-lg font-extrabold text-brand-deep shadow-[0_6px_0_0_rgb(0_0_0/0.25)] active:translate-y-1 active:shadow-none disabled:opacity-60">
            Commencer la partie orale <ArrowRight className="size-5" aria-hidden />
          </button>
        )}
        <button type="button" onClick={onSkip} className={cn("font-semibold underline", nothing ? "inline-flex h-14 items-center rounded-2xl bg-white px-6 font-heading text-lg font-extrabold text-brand-deep no-underline" : "text-white/85")}>
          Voir mon résultat {nothing ? "" : "maintenant"}
        </button>
      </div>
    </section>
  );
}

type SR = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function ReadAloud({ sentences, token, onDone, onSkip }: { sentences: string[]; token: string; onDone: (percent: number) => void; onSkip: () => void }) {
  return (
    <SpeakSentences
      title="Lecture à voix haute"
      intro="Appuyez sur le micro, lisez la phrase à voix haute, puis attendez un instant."
      sentences={sentences}
      submit={(heard) => readAloudAction(token, heard)}
      onDone={(percent) => onDone(percent ?? 0)}
      onSkip={onSkip}
    />
  );
}

const hasRecognition = () => {
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return !!(w.SpeechRecognition ?? w.webkitSpeechRecognition);
};

/**
 * Sentences said aloud, one at a time, heard by the browser's speech recognition (the server re-scores
 * them): the read-aloud (Premium) and « Écoutez et répétez » (`audio`: each sentence's model, heard
 * before the microphone opens). Browsers without recognition skip it.
 */
function SpeakSentences({ title, intro, sentences, audio, submit, onDone, onSkip }: { title: string; intro: string; sentences: string[]; audio?: string[]; submit: (heard: string[]) => Promise<{ ok: true; percent: number | null } | { ok: false; error: string }>; onDone: (percent: number | null) => void; onSkip: () => void }) {
  const [i, setI] = useState(0);
  const [heard, setHeard] = useState<string[]>([]);
  const [listened, setListened] = useState<boolean[]>([]);
  const [playing, setPlaying] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const rec = useRef<SR | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const supported = useSyncExternalStore(noSubscribe, hasRecognition, () => true);
  useEffect(
    () => () => {
      rec.current?.abort();
      player.current?.pause();
    },
    [],
  );
  const target = sentences[i];
  const said = heard[i];
  const acc = said ? phraseAccuracy(target, said) : null;
  const mustListen = !!audio && !listened[i];

  const play = () => {
    if (!audio) return;
    player.current?.pause();
    const a = new Audio(audio[i]);
    player.current = a;
    setPlaying(true);
    a.onended = () => {
      setPlaying(false);
      setListened((l) => Object.assign([...l], { [i]: true }));
    };
    a.onerror = () => {
      setPlaying(false);
      setListened((l) => Object.assign([...l], { [i]: true }));
    };
    void a.play().catch(() => setPlaying(false));
  };

  const listen = () => {
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return setError("La reconnaissance vocale n'est pas disponible sur ce navigateur.");
    player.current?.pause();
    setError("");
    const r = new Ctor();
    r.lang = "en-US";
    r.interimResults = true;
    r.maxAlternatives = 3;
    r.continuous = false;
    let best = "";
    r.onresult = (e) => {
      const res = e.results[e.results.length - 1];
      const alts = Array.from({ length: res.length }, (_, k) => res[k].transcript);
      if (res.isFinal) best = alts.sort((a, b) => phraseAccuracy(target, b).percent - phraseAccuracy(target, a).percent)[0] ?? "";
      else setInterim(alts[0] ?? "");
    };
    r.onerror = (e) => setError(e.error === "not-allowed" ? "Autorisez le micro pour cette page, puis réessayez." : e.error === "no-speech" ? "Nous n'avons rien entendu : réessayez en parlant près du micro." : "");
    r.onend = () => {
      setListening(false);
      setInterim("");
      if (best) setHeard((h) => Object.assign([...h], { [i]: best }));
    };
    rec.current = r;
    setListening(true);
    r.start();
  };

  const finish = (all: string[]) =>
    start(async () => {
      const r = await submit(all);
      if (!r.ok) return setError(r.error);
      setResult(r.percent ?? 0);
    });

  if (!supported)
    return (
      <section className="grid justify-items-center gap-4 rounded-[2rem] border border-border bg-card p-6 text-center sm:p-8">
        <p className="text-sm font-bold tracking-wide text-coral-dark uppercase">{title}</p>
        <p className="max-w-md text-ink">{fr("Votre navigateur ne permet pas cet exercice (reconnaissance vocale). Vous pouvez continuer : il ne compte pas dans votre résultat.")}</p>
        <button type="button" onClick={onSkip} disabled={pending} className={BUTTON.coral}>
          Continuer <ArrowRight className="size-5" aria-hidden />
        </button>
      </section>
    );

  if (result !== null)
    return (
      <section className="grid justify-items-center gap-4 rounded-[2rem] border border-border bg-card p-6 text-center sm:p-8">
        <p className="text-sm font-bold tracking-wide text-coral-dark uppercase">{title}</p>
        <p className="font-heading text-5xl font-extrabold text-primary">{result} %</p>
        <p className="max-w-md text-ink">{fr("des mots ont été compris. Ce n'est pas une note d'accent : c'est ce qu'un interlocuteur comprend.")}</p>
        <button type="button" onClick={() => onDone(result)} className={BUTTON.coral}>
          Continuer <ArrowRight className="size-5" aria-hidden />
        </button>
      </section>
    );

  return (
    <section className="grid gap-5 rounded-[2rem] border border-border bg-card p-5 sm:p-8">
      <p className="text-sm font-semibold text-primary">
        {title} · Phrase {i + 1} / {sentences.length}
      </p>
      <p className="text-ink/80">{fr(intro)}</p>
      {audio && (
        <div className="flex justify-center">
          <button type="button" onClick={play} disabled={playing || listening} className={cn(BUTTON.blue, "h-12 px-5 text-base")}>
            {playing ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Play className="size-5" aria-hidden />} {listened[i] ? "Réécouter" : "Écouter la phrase"}
          </button>
        </div>
      )}
      <p lang="en" data-no-lookup className={cn("rounded-2xl bg-brand-soft p-5 font-heading text-2xl leading-snug font-extrabold text-brand-deep select-none", mustListen && "opacity-40")}>
        {acc
          ? acc.words.map((w, k) => (
              <span key={k} className={w.heard ? "text-primary" : "text-coral-dark underline decoration-coral decoration-2"}>
                {w.word}{" "}
              </span>
            ))
          : target}
      </p>
      {listening && <p className="text-center text-sm text-muted-foreground" aria-live="polite">{interim || "Je vous écoute…"}</p>}
      {acc && <p className="text-center font-semibold text-brand-deep">{fr(`${acc.percent} % des mots compris`)}</p>}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={listening ? () => rec.current?.stop() : listen} disabled={mustListen || playing} aria-label={listening ? "Arrêter" : mustListen ? "Écoutez d'abord la phrase" : "Dire la phrase"} className={cn("flex size-20 items-center justify-center rounded-full border-4 disabled:opacity-40", listening ? "border-destructive bg-destructive text-white" : "border-coral bg-white text-coral shadow-[0_6px_0_0_var(--color-coral)]")}>
          <Mic className="size-9" aria-hidden />
        </button>
      </div>
      {mustListen && <p className="text-center text-sm text-muted-foreground">{fr("Écoutez d'abord la phrase, puis répétez-la.")}</p>}
      {error && <p className="text-center font-semibold text-coral-dark">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onSkip} disabled={pending} className="text-sm font-semibold text-muted-foreground underline">
          Passer cette étape
        </button>
        <button
          type="button"
          disabled={!said || listening || pending}
          onClick={() => (i < sentences.length - 1 ? setI(i + 1) : finish(sentences.map((_, k) => heard[k] ?? "")))}
          className={cn(BUTTON.blue, "h-11 px-5 text-base")}
        >
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {i < sentences.length - 1 ? "Phrase suivante" : "Terminer"} <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
    </section>
  );
}

const MISSION = ["Présentez-vous : votre nom, votre poste, votre organisation.", "Décrivez une journée type au travail.", "Racontez une difficulté récente au travail et ce que vous avez fait.", "Dites pourquoi vous voulez progresser en anglais."];

function CallStage({ token, partnerName, onFinished, onSkip }: { token: string; partnerName: string; onFinished: () => void; onSkip: () => void }) {
  const [live, setLive] = useState<{ signedUrl: string; limitS: number } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const begin = () =>
    start(async () => {
      setError("");
      try {
        // Ask for the microphone first: a refusal is explained before the call starts.
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach((t) => t.stop());
      } catch {
        return setError("Autorisez le micro pour cette page, puis réessayez.");
      }
      const r = await startCallAction(token);
      if (!r.ok) return setError(r.error);
      setLive({ signedUrl: r.signedUrl, limitS: r.limitS });
    });
  const ended = () => {
    setLive(null);
    start(async () => {
      // The provider may need a few seconds to save the call.
      for (let k = 0; k < 3; k++) {
        const r = await finishCallAction(token);
        if (r.ok) break;
        await new Promise((res) => setTimeout(res, 4000));
      }
      onFinished();
    });
  };
  if (live)
    return (
      <LiveCall sessionId="placement" signedUrl={live.signedUrl} limitS={live.limitS} aiName={`${partnerName} · Team Ish`} avatarSrc={PARTNER_AVATAR} onEnded={ended} onAttach={async () => ({ ok: true })} onHelp={null} locale="fr" />
    );
  if (pending && !live)
    return (
      <div className="grid place-items-center gap-3 rounded-[2rem] border border-border bg-card p-10 text-center" role="status">
        <Loader2 className="size-8 animate-spin text-primary" aria-hidden />
        <p className="font-semibold text-brand-deep">{fr("Un instant…")}</p>
      </div>
    );
  return (
    <section className="grid gap-5 rounded-[2rem] border border-border bg-card p-6 sm:p-8">
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/anisha-256.webp" alt="" width={80} height={80} className="size-20 rounded-full object-cover ring-4 ring-brand-soft" />
        <div>
          <p className="text-sm font-bold tracking-wide text-coral-dark uppercase">Conversation · 3 min</p>
          <h2 className="font-heading text-2xl font-extrabold text-brand-deep">{fr(`Parlez avec ${partnerName} de Team Ish`)}</h2>
        </div>
      </div>
      <p className="text-ink">{fr(`${partnerName} vous pose quelques questions, en anglais, à votre niveau. Parlez naturellement : il n'y a pas de bonne ou de mauvaise réponse, et elle ne vous corrige pas pendant l'appel.`)}</p>
      <div className="grid gap-2 rounded-2xl bg-brand-soft p-4">
        <p className="font-bold text-brand-deep">Votre mission</p>
        <ul className="grid gap-1.5 text-brand-deep">
          {MISSION.map((m) => (
            <li key={m} className="flex gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> {fr(m)}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">{fr("La conversation est enregistrée pour être analysée, et votre coach peut l'écouter. Elle s'arrête d'elle-même après 3 minutes.")}</p>
      {error && <p className="font-semibold text-coral-dark">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={begin} disabled={pending} className={BUTTON.coral}>
          <Mic className="size-5" aria-hidden /> Démarrer la conversation
        </button>
        <button type="button" onClick={onSkip} className="font-semibold text-muted-foreground underline">
          Voir mon résultat sans la conversation
        </button>
      </div>
    </section>
  );
}
