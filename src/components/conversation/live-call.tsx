"use client";

import { useEffect, useRef, useState } from "react";
import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { Captions, CaptionsOff, ChevronLeft, ChevronRight, Expand, LifeBuoy, Loader2, Mic, MicOff, PhoneOff, Shrink, Volume2, VolumeX, X } from "lucide-react";
import { attachRolePlayAction, rolePlayHelpAction } from "@/app/(app)/conversation-actions";
import type { HelpSuggestion } from "@/lib/ai/types";
import { cn } from "cn";

/*
 * The live call (ElevenLabs Agents over a WebSocket, signed URL from our server). Loaded with
 * next/dynamic only when the learner presses « Start », so the SDK never weighs on other pages.
 * Hands-free turn-taking (ElevenLabs has no push-to-talk: « Mute » pauses the microphone), live
 * transcript (can be hidden for a harder challenge), « Help » (2–3 things to say, AIC-01), a
 * countdown that ends the call at the session limit. `onEnded` fires once, however the call ends.
 *
 * With a `scene` (role-plays, owner request 2027-01-02) the call is immersive: it fills the screen
 * under the app's top bar, the scenario's picture as the background (several pictures: arrows, and
 * « See the whole picture »), the headshots of the person the AI plays and of the learner, the
 * transcript floating over the picture, and the place's background sound looped quietly (the
 * learner can turn it off — remembered on the device). Without one (placement test) the classic card.
 */

export type LiveLine = { role: "agent" | "user"; text: string };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

type Props = {
  sessionId: string;
  signedUrl: string;
  limitS: number;
  aiName: string;
  avatarSrc: string;
  monthLeftS?: number | null;
  onEnded: (reason: "user" | "time" | "agent" | "error", error?: string) => void;
  /** Placement test (public, French, no account): its own attach step, no « Help » (null), French labels. */
  onAttach?: (conversationId: string) => Promise<{ ok: boolean; error?: string }>;
  onHelp?: ((lines: LiveLine[]) => Promise<{ ok: true; suggestions: HelpSuggestion[] } | { ok: false; error: string }>) | null;
  locale?: "en" | "fr";
  /** Immersive role-play screen. */
  scene?: Scene;
};

export type Scene = {
  title: string;
  images: { url: string; caption: string }[];
  ambient: { url: string; volume: number } | null;
  learnerPhotoUrl: string | null;
};

const AMBIENT_KEY = "me-call-ambient";

const LABELS = {
  en: { lost: "The connection was lost. Your conversation so far is saved.", timeLeft: "Time left in this call", connecting: "Connecting…", paused: "Microphone paused", speaking: "Speaking…", yourTurn: "Your turn: speak", dismiss: "Dismiss", couldSay: "You could say…", closeHelp: "Close the suggestions", mute: "Mute", unmute: "Unmute", help: "Help", hide: "Hide text", show: "Show text", end: "End", transcript: "Live transcript", empty: "The conversation will appear here.", you: "You: ", hidden: "Text hidden: listen carefully. You'll get the full transcript in your debrief." },
  fr: { lost: "La connexion a été perdue. Le début de votre conversation est enregistré.", timeLeft: "Temps restant", connecting: "Connexion…", paused: "Micro en pause", speaking: "Parle…", yourTurn: "À vous : parlez", dismiss: "Fermer", couldSay: "Vous pourriez dire…", closeHelp: "Fermer les suggestions", mute: "Couper", unmute: "Réactiver", help: "Aide", hide: "Masquer le texte", show: "Voir le texte", end: "Terminer", transcript: "Transcription en direct", empty: "La conversation s'affichera ici.", you: "Vous : ", hidden: "Texte masqué : écoutez bien." },
};

export default function LiveCall(props: Props) {
  return (
    <ConversationProvider>
      <Call {...props} />
    </ConversationProvider>
  );
}

function Call({ sessionId, signedUrl, limitS, aiName, avatarSrc, monthLeftS = null, onEnded, onAttach, onHelp, locale = "en", scene }: Props) {
  const L = LABELS[locale];
  const [lines, setLines] = useState<LiveLine[]>([]);
  const [showText, setShowText] = useState(true);
  const [left, setLeft] = useState(limitS);
  const [help, setHelp] = useState<HelpSuggestion[] | null>(null);
  const [helpBusy, setHelpBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const ended = useRef(false);
  const linesRef = useRef<LiveLine[]>([]);
  const scroller = useRef<HTMLOListElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const ambientEl = useRef<HTMLAudioElement>(null);
  // Loaded with ssr: false, so the device's choice can be read at once.
  const [ambientOn, setAmbientOn] = useState(() => {
    try {
      return localStorage.getItem(AMBIENT_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const screen = useRef<HTMLElement>(null);
  const [pic, setPic] = useState(0);
  const [wholePic, setWholePic] = useState(false);

  const finish = (reason: "user" | "time" | "agent" | "error", error?: string) => {
    if (ended.current) return;
    ended.current = true;
    onEnded(reason, error);
  };

  const conv = useConversation({
    onConnect: ({ conversationId }) => {
      void (onAttach ? onAttach(conversationId) : attachRolePlayAction(sessionId, conversationId)).then((r) => !r.ok && setNotice(r.error ?? ""));
    },
    onMessage: ({ message, role }) => {
      // Audio tags (« [friendly] ») are for the voice, not for reading.
      const text = (role === "agent" ? message?.replace(/\[[a-z][a-z ,'-]{0,30}\]\s*/gi, "") : message)?.replace(/\s{2,}/g, " ").trim();
      if (!text) return;
      const next = [...linesRef.current, { role, text }];
      linesRef.current = next;
      setLines(next);
      if (role === "agent") setHelp(null);
    },
    onDisconnect: () => finish("agent"),
    onError: (message) => {
      console.error("[roleplay] call error", message);
      finish("error", L.lost);
    },
  });
  const { startSession, endSession, status, isSpeaking, isMuted, setMuted, getOutputVolume, getInputVolume } = conv;

  // Avatar animation: the real audio levels → CSS variables, every frame (smoothed). No re-render.
  useEffect(() => {
    if (status !== "connected") return;
    let raf = 0;
    let out = 0;
    let inp = 0;
    const tick = () => {
      const o = Math.min(1, (getOutputVolume?.() ?? 0) * 1.6);
      const i = Math.min(1, (getInputVolume?.() ?? 0) * 2);
      out += (o - out) * (o > out ? 0.5 : 0.15);
      inp += (i - inp) * (i > inp ? 0.5 : 0.15);
      stage.current?.style.setProperty("--out", out.toFixed(3));
      stage.current?.style.setProperty("--in", inp.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [status, getOutputVolume, getInputVolume]);

  // The place's background sound: on once connected (the learner's choice kept on the device).
  useEffect(() => {
    const el = ambientEl.current;
    if (!el || !scene?.ambient) return;
    el.volume = scene.ambient.volume;
    if (status === "connected" && ambientOn) void el.play().catch(() => {});
    else el.pause();
  }, [status, ambientOn, scene?.ambient]);
  const toggleAmbient = () =>
    setAmbientOn((on) => {
      try {
        localStorage.setItem(AMBIENT_KEY, on ? "off" : "on");
      } catch {}
      return !on;
    });

  // Immersive screen: starts under the app's top bar (kept visible), the page behind doesn't scroll.
  useEffect(() => {
    if (!scene) return;
    const bar = document.querySelector<HTMLElement>("header.sticky, header");
    const b = bar?.getBoundingClientRect().bottom ?? 0;
    if (screen.current) screen.current.style.top = `${b > 0 && b < 160 ? Math.round(b) : 0}px`;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prev;
    };
  }, [scene]);

  // Start once (the component is mounted for one call).
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    startSession({ signedUrl, connectionType: "websocket" });
  }, [startSession, signedUrl]);

  // Countdown (from when the call is connected).
  useEffect(() => {
    if (status !== "connected") return;
    const t0 = performance.now();
    const id = setInterval(() => {
      const remaining = limitS - (performance.now() - t0) / 1000;
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) {
        clearInterval(id);
        endSession();
        finish("time");
      }
    }, 500);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // Hidden by <Activity> or unmounted: hang up.
  useEffect(
    () => () => {
      if (!ended.current) {
        endSession();
        finish("user");
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    scroller.current?.lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [lines, showText]);

  const askHelp = async () => {
    setHelpBusy(true);
    const r = onHelp ? await onHelp(linesRef.current) : await rolePlayHelpAction(sessionId, linesRef.current);
    setHelpBusy(false);
    if (r.ok) setHelp(r.suggestions);
    else setNotice(r.error);
  };

  const hangUp = () => {
    endSession();
    finish("user");
  };

  const connecting = status !== "connected";
  const statusText = connecting ? (
    <>
      <Loader2 className="size-4 animate-spin" aria-hidden /> {L.connecting}
    </>
  ) : isMuted ? (
    L.paused
  ) : isSpeaking ? (
    L.speaking
  ) : (
    <>
      <span className="size-2 animate-pulse rounded-full bg-coral motion-reduce:animate-none" aria-hidden /> {L.yourTurn}
    </>
  );

  if (scene) {
    const images = scene.images;
    const bg = images[pic] ?? null;
    const glass = "border-white/25 bg-black/35 text-white hover:bg-black/50";
    return (
      <section aria-label={`${scene.title}: call with ${aiName}`} ref={screen} className="fixed inset-x-0 top-0 bottom-0 z-40 overflow-hidden bg-brand-deep text-white">
        {scene.ambient && <audio ref={ambientEl} src={scene.ambient.url} loop preload="auto" />}
        {/* The scene: the scenario's picture covers the whole background. */}
        {bg ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed storage URL, resized when uploaded
          <img key={bg.url} src={bg.url} alt={bg.caption} className={cn("absolute inset-0 size-full", wholePic ? "bg-black object-contain" : "call-bg object-cover")} />
        ) : (
          <span aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgb(54_79_171/0.9),transparent_60%)]" />
        )}
        {!wholePic && <span aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgb(12_20_52/0.75)_0%,rgb(12_20_52/0.15)_30%,rgb(12_20_52/0.2)_55%,rgb(12_20_52/0.88)_100%)]" />}

        <div ref={stage} className={cn("partner-stage relative mx-auto flex h-full max-w-3xl flex-col gap-3 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-4", !isSpeaking && "partner-idle", wholePic && "pointer-events-none [&>*]:pointer-events-auto")}>
          {/* Top: title, time, sound. */}
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate font-heading text-sm font-bold text-white/90 drop-shadow">{scene.title}</p>
            {monthLeftS !== null && <span className="hidden rounded-full bg-black/35 px-2.5 py-1 text-xs font-semibold tabular-nums sm:inline">{Math.max(0, Math.floor((monthLeftS - (limitS - left)) / 60))} min left this month</span>}
            {scene.ambient && (
              <button type="button" onClick={toggleAmbient} aria-pressed={!ambientOn} className={cn("flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold", glass)} title={ambientOn ? "Turn the background sound off" : "Turn the background sound on"}>
                {ambientOn ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
                <span className="hidden sm:inline">{ambientOn ? "Background on" : "Background off"}</span>
              </button>
            )}
            <span className="rounded-full bg-white/20 px-2.5 py-1 font-mono text-sm font-bold tabular-nums" aria-label={`${L.timeLeft} ${fmt(left)}`}>
              {fmt(left)}
            </span>
          </div>

          {/* The people on the call. */}
          {!wholePic && (
            <div className="flex items-end justify-center gap-5 pt-2 sm:pt-6">
              <div className="grid justify-items-center gap-2">
                <span className="relative flex size-28 items-center justify-center sm:size-36">
                  <span aria-hidden className="partner-ring-2 absolute inset-0 rounded-full border-2 border-white/70" />
                  <span aria-hidden className="partner-ring absolute inset-0 rounded-full bg-white/20" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={avatarSrc} alt="" width={256} height={256} className={cn("partner-face relative size-24 rounded-full object-cover shadow-xl ring-4 sm:size-32", isSpeaking ? "ring-white" : "ring-white/50")} />
                </span>
                <p className="rounded-full bg-black/40 px-3 py-1 font-heading text-sm font-extrabold sm:text-base">{aiName}</p>
              </div>
              <div className="grid justify-items-center gap-2 pb-0.5">
                <span className="relative flex size-16 items-center justify-center sm:size-20">
                  {!connecting && !isSpeaking && !isMuted && <span aria-hidden className="partner-mic absolute inset-0 rounded-full bg-coral/50" />}
                  {scene.learnerPhotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={scene.learnerPhotoUrl} alt="" width={160} height={160} className="relative size-14 rounded-full object-cover shadow-lg ring-4 ring-white/70 sm:size-[4.5rem]" />
                  ) : (
                    <span className="relative flex size-14 items-center justify-center rounded-full bg-white shadow-lg ring-4 ring-white/70 sm:size-[4.5rem]">
                      {isMuted ? <MicOff className="size-6 text-coral" aria-hidden /> : <Mic className="size-6 text-coral" aria-hidden />}
                    </span>
                  )}
                </span>
                <p className="rounded-full bg-black/40 px-3 py-1 text-xs font-bold sm:text-sm">You</p>
              </div>
            </div>
          )}
          <p className="flex items-center justify-center gap-2 self-center rounded-full bg-black/40 px-3 py-1 text-sm font-semibold" aria-live="polite">
            {statusText}
          </p>

          {/* Picture controls. */}
          {bg && (
            <div className="flex items-center justify-center gap-2">
              {images.length > 1 && (
                <button type="button" onClick={() => setPic((i) => (i - 1 + images.length) % images.length)} className={cn("flex size-9 items-center justify-center rounded-full border", glass)} aria-label="Previous picture">
                  <ChevronLeft className="size-5" aria-hidden />
                </button>
              )}
              <button type="button" onClick={() => setWholePic((v) => !v)} className={cn("flex h-9 max-w-[70%] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold", glass)}>
                {wholePic ? <Shrink className="size-4 shrink-0" aria-hidden /> : <Expand className="size-4 shrink-0" aria-hidden />}
                <span className="truncate" lang="fr">
                  {wholePic ? "Back to the call" : bg.caption || "See the whole picture"}
                </span>
                {images.length > 1 && <span className="tabular-nums opacity-80">· {pic + 1}/{images.length}</span>}
              </button>
              {images.length > 1 && (
                <button type="button" onClick={() => setPic((i) => (i + 1) % images.length)} className={cn("flex size-9 items-center justify-center rounded-full border", glass)} aria-label="Next picture">
                  <ChevronRight className="size-5" aria-hidden />
                </button>
              )}
            </div>
          )}

          <div className="min-h-0 flex-1" />

          {notice && (
            <p role="alert" className="flex items-start gap-2 rounded-2xl border-2 border-coral bg-white px-3 py-2 text-sm font-semibold text-coral-dark">
              <span className="flex-1">{notice}</span>
              <button type="button" onClick={() => setNotice("")} aria-label={L.dismiss}>
                <X className="size-4" aria-hidden />
              </button>
            </p>
          )}

          {help && (
            <div className="grid gap-2 rounded-2xl bg-white/95 p-3 text-ink shadow-xl" role="status">
              <p className="flex items-center justify-between text-sm font-bold text-primary">
                {L.couldSay}
                <button type="button" onClick={() => setHelp(null)} aria-label={L.closeHelp} className="rounded-lg p-1 hover:bg-brand-soft">
                  <X className="size-4" aria-hidden />
                </button>
              </p>
              <ul className="grid gap-1.5">
                {help.map((s, i) => (
                  <li key={i} className="rounded-xl bg-brand-soft px-3 py-2">
                    <p lang="en" className="font-semibold text-brand-deep">
                      {s.en}
                    </p>
                    <p lang="fr" className="text-xs text-muted-foreground">
                      {s.fr}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* The transcript floats over the picture. */}
          {!wholePic &&
            (showText ? (
              <ol ref={scroller} className="grid max-h-[32vh] gap-2 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_1.5rem)] pt-4" aria-label={L.transcript} aria-live="polite">
                {lines.length === 0 && <li className="text-center text-sm text-white/80">{L.empty}</li>}
                {lines.map((l, i) => (
                  <li key={i} lang="en" className={cn("max-w-[88%] rounded-2xl px-3.5 py-2 text-[15px] leading-snug shadow-md", l.role === "user" ? "justify-self-end rounded-tr-sm bg-primary text-white" : "justify-self-start rounded-tl-sm bg-white/95 text-ink")}>
                    <span className="sr-only">{l.role === "user" ? L.you : `${aiName}: `}</span>
                    {l.text}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="rounded-2xl bg-black/40 p-3 text-center text-sm text-white/85">{L.hidden}</p>
            ))}

          <div className={cn("grid gap-2", onHelp === null ? "grid-cols-3" : "grid-cols-4")}>
            <GlassButton onClick={() => setMuted(!isMuted)} disabled={connecting} active={isMuted} label={isMuted ? L.unmute : L.mute} icon={isMuted ? MicOff : Mic} />
            {onHelp !== null && <GlassButton onClick={() => void askHelp()} disabled={connecting || helpBusy} label={L.help} icon={helpBusy ? Loader2 : LifeBuoy} spin={helpBusy} />}
            <GlassButton onClick={() => setShowText((v) => !v)} label={showText ? L.hide : L.show} icon={showText ? CaptionsOff : Captions} />
            <button type="button" onClick={hangUp} className="grid h-16 place-items-center gap-0.5 rounded-2xl bg-destructive px-2 text-xs font-bold text-white shadow-[0_4px_0_0_#991b1b] active:translate-y-1 active:shadow-none">
              <PhoneOff className="size-5" aria-hidden /> {L.end}
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="grid gap-4">
      <div ref={stage} className={cn("partner-stage relative grid place-items-center gap-4 overflow-clip rounded-[2rem] bg-gradient-to-b from-brand-deep via-brand-deep to-brand-dark px-4 pt-10 pb-7 text-white", !isSpeaking && "partner-idle")}>
        <span aria-hidden className="pointer-events-none absolute -top-20 left-1/2 size-80 -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgb(54_79_171/0.9),transparent_70%)]" />
        <p className="absolute top-3 right-4 rounded-full bg-white/15 px-2.5 py-1 font-mono text-sm font-bold tabular-nums" aria-label={`${L.timeLeft} ${fmt(left)}`}>
          {fmt(left)}
        </p>
        {monthLeftS !== null && (
          // This month's conversation time, going down while the learner talks.
          <p className="absolute top-3 left-4 rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-white/85 tabular-nums">
            {Math.max(0, Math.floor((monthLeftS - (limitS - left)) / 60))} min left this month
          </p>
        )}
        <span className="relative flex size-44 items-center justify-center sm:size-52">
          {/* Rings driven by the partner's voice level. */}
          <span aria-hidden className="partner-ring-2 absolute inset-0 rounded-full border-2 border-white/60" />
          <span aria-hidden className="partner-ring absolute inset-0 rounded-full bg-white/15" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={avatarSrc} alt="" width={256} height={256} className={cn("partner-face relative size-40 rounded-full object-cover ring-4 sm:size-48", isSpeaking ? "ring-white" : "ring-white/40")} />
          {/* The learner's own voice: the red mic pulses with it. */}
          {!connecting && !isSpeaking && !isMuted && (
            <span className="absolute -right-1 -bottom-1 flex size-12 items-center justify-center rounded-full border-4 border-brand-deep bg-white">
              <span aria-hidden className="partner-mic absolute inset-0 rounded-full bg-coral/40" />
              <Mic className="relative size-5 text-coral" aria-hidden />
            </span>
          )}
        </span>
        <div className="relative grid gap-1 text-center">
          <p className="font-heading text-xl font-extrabold">{aiName}</p>
          <p className="flex items-center justify-center gap-2 text-sm text-white/80" aria-live="polite">
            {connecting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden /> {L.connecting}
              </>
            ) : isMuted ? (
              L.paused
            ) : isSpeaking ? (
              L.speaking
            ) : (
              <>
                <span className="size-2 animate-pulse rounded-full bg-coral motion-reduce:animate-none" aria-hidden /> {L.yourTurn}
              </>
            )}
          </p>
        </div>
      </div>

      {notice && (
        <p role="alert" className="flex items-start gap-2 rounded-2xl border-2 border-coral bg-white px-3 py-2 text-sm font-semibold text-coral-dark">
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label={L.dismiss}>
            <X className="size-4" aria-hidden />
          </button>
        </p>
      )}

      {help && (
        <div className="grid gap-2 rounded-2xl border-2 border-primary/30 bg-brand-soft p-3" role="status">
          <p className="flex items-center justify-between text-sm font-bold text-primary">
            {L.couldSay}
            <button type="button" onClick={() => setHelp(null)} aria-label={L.closeHelp} className="rounded-lg p-1 hover:bg-white">
              <X className="size-4" aria-hidden />
            </button>
          </p>
          <ul className="grid gap-1.5">
            {help.map((s, i) => (
              <li key={i} className="rounded-xl bg-white px-3 py-2">
                <p lang="en" className="font-semibold text-brand-deep">
                  {s.en}
                </p>
                <p lang="fr" className="text-xs text-muted-foreground">
                  {s.fr}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={cn("grid gap-2", onHelp === null ? "grid-cols-3" : "grid-cols-4")}>
        <CallButton onClick={() => setMuted(!isMuted)} disabled={connecting} active={isMuted} label={isMuted ? L.unmute : L.mute} icon={isMuted ? MicOff : Mic} />
        {onHelp !== null && <CallButton onClick={() => void askHelp()} disabled={connecting || helpBusy} label={L.help} icon={helpBusy ? Loader2 : LifeBuoy} spin={helpBusy} />}
        <CallButton onClick={() => setShowText((v) => !v)} label={showText ? L.hide : L.show} icon={showText ? CaptionsOff : Captions} />
        <button type="button" onClick={hangUp} className="grid h-16 place-items-center gap-0.5 rounded-2xl bg-destructive px-2 text-xs font-bold text-white shadow-[0_4px_0_0_#991b1b] active:translate-y-1 active:shadow-none">
          <PhoneOff className="size-5" aria-hidden /> {L.end}
        </button>
      </div>

      {showText ? (
        <ol ref={scroller} className="grid max-h-[45vh] gap-2 overflow-y-auto rounded-3xl border border-border bg-card p-3" aria-label={L.transcript} aria-live="polite">
          {lines.length === 0 && <li className="text-center text-sm text-muted-foreground">{L.empty}</li>}
          {lines.map((l, i) => (
            <li key={i} lang="en" className={cn("max-w-[88%] rounded-2xl px-3.5 py-2 text-[15px] leading-snug", l.role === "user" ? "justify-self-end rounded-tr-sm bg-brand-soft text-brand-deep" : "justify-self-start rounded-tl-sm bg-muted text-ink")}>
              <span className="sr-only">{l.role === "user" ? L.you : `${aiName}: `}</span>
              {l.text}
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-3xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">{L.hidden}</p>
      )}
    </div>
  );
}

function CallButton({ onClick, disabled, active, label, icon: Icon, spin }: { onClick: () => void; disabled?: boolean; active?: boolean; label: string; icon: React.ComponentType<{ className?: string }>; spin?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn("grid h-16 place-items-center gap-0.5 rounded-2xl border-2 px-2 text-xs font-bold disabled:opacity-50", active ? "border-coral bg-coral-soft text-coral-dark" : "border-border bg-card text-brand-deep hover:bg-brand-soft")}
    >
      <Icon className={cn("size-5", spin && "animate-spin")} aria-hidden /> {label}
    </button>
  );
}

function GlassButton({ onClick, disabled, active, label, icon: Icon, spin }: { onClick: () => void; disabled?: boolean; active?: boolean; label: string; icon: React.ComponentType<{ className?: string }>; spin?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn("grid h-16 place-items-center gap-0.5 rounded-2xl border-2 px-2 text-xs font-bold disabled:opacity-50", active ? "border-coral bg-white text-coral-dark" : "border-white/30 bg-black/40 text-white hover:bg-black/55")}
    >
      <Icon className={cn("size-5", spin && "animate-spin")} aria-hidden /> {label}
    </button>
  );
}
