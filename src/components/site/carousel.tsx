"use client";

import { Children, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";

/**
 * Horizontal carousel on native scroll-snap: swipe on phones, arrows + progress
 * bar below the cards, keyboard scrolling on the focusable track. Works without
 * JavaScript (it's just a scrollable row); JS drives the arrows, the progress
 * bar and the optional auto-play. No edge fades (owner 2026-12-03: they made the
 * cards hard to read).
 *
 * `autoPlay` (ms): moves one card at a time and starts over at the end; pauses
 * while hovered, focused or touched, off screen, in a hidden tab, with the pause
 * button, and never runs with reduced motion.
 */
export function Carousel({
  label,
  heading,
  children,
  prevLabel = "Précédent",
  nextLabel = "Suivant",
  autoPlay,
}: {
  label: string;
  heading?: React.ReactNode;
  children: React.ReactNode;
  prevLabel?: string;
  nextLabel?: string;
  autoPlay?: number;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [state, setState] = useState({ start: true, end: false, thumb: 1, offset: 0 });
  const [stopped, setStopped] = useState(false); // pause button
  const held = useRef(false); // hovered, focused or touched
  const visible = useRef(false);
  const slides = Children.toArray(children);

  const update = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const x = el.scrollLeft;
    const thumb = el.scrollWidth ? el.clientWidth / el.scrollWidth : 1;
    setState({ start: x < 8, end: x > max - 8, thumb, offset: max > 0 ? (x / max) * (1 - thumb) : 0 });
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    // ResizeObserver fires once on observe (initial measure) and on every resize.
    const ro = new ResizeObserver(update);
    ro.observe(el);
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [update]);

  /** One card's width + the gap (a full card per step). */
  const step = () => {
    const el = track.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return 0;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    return first.offsetWidth + gap;
  };

  function go(dir: -1 | 1) {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: reduce() ? "auto" : "smooth" });
  }

  // false on the server and with reduced motion
  const motionOk = useSyncExternalStore(subscribeMotion, () => !reduce(), () => false);
  const canAuto = !!autoPlay && motionOk;

  useEffect(() => {
    const el = track.current;
    if (!autoPlay || !canAuto || stopped || !el) return;
    const io = new IntersectionObserver(([e]) => (visible.current = e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    const timer = window.setInterval(() => {
      if (held.current || !visible.current || document.hidden) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      if (el.scrollLeft > max - 8) el.scrollTo({ left: 0, behavior: "smooth" });
      else el.scrollBy({ left: step(), behavior: "smooth" });
    }, autoPlay);
    return () => {
      io.disconnect();
      window.clearInterval(timer);
    };
  }, [autoPlay, canAuto, stopped]);

  const setHeld = (on: boolean) => {
    held.current = on;
  };

  const arrow =
    "flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-border bg-card text-brand-deep shadow-sm transition hover:border-primary hover:text-primary disabled:pointer-events-none disabled:opacity-35";

  return (
    <section
      aria-roledescription="carrousel"
      aria-label={label}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      onTouchStart={() => setHeld(true)}
      onTouchEnd={() => setHeld(false)}
    >
      {heading && <div className="mb-5 min-w-0">{heading}</div>}

      <div
        ref={track}
        tabIndex={0}
        aria-label={`${label} — faites défiler`}
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-5 overflow-x-auto overscroll-x-contain px-4 pt-2 pb-6 outline-none [scrollbar-width:none] focus-visible:ring-4 focus-visible:ring-ring/40 sm:mx-0 sm:scroll-px-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((slide, i) => (
          <div
            key={i}
            role="group"
            aria-roledescription="diapositive"
            aria-label={`${i + 1} sur ${slides.length}`}
            className="flex shrink-0 basis-[84%] snap-start sm:basis-[46%] lg:basis-[31.5%]"
          >
            {slide}
          </div>
        ))}
      </div>

      <div className="mt-1 flex items-center justify-center gap-4">
        <button type="button" className={arrow} onClick={() => go(-1)} disabled={state.start} aria-label={prevLabel}>
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <div className="h-1.5 w-32 overflow-hidden rounded-full bg-border sm:w-40" aria-hidden>
          <div
            className="h-full rounded-full bg-primary transition-[margin] duration-150"
            style={{ width: `${Math.max(state.thumb * 100, 12)}%`, marginLeft: `${state.offset * 100}%` }}
          />
        </div>
        <button type="button" className={arrow} onClick={() => go(1)} disabled={state.end} aria-label={nextLabel}>
          <ArrowRight className="size-5" aria-hidden />
        </button>
        {autoPlay && canAuto && (
          <button
            type="button"
            className={arrow}
            onClick={() => setStopped((s) => !s)}
            aria-label={stopped ? "Reprendre le défilement automatique" : "Mettre en pause le défilement automatique"}
          >
            {stopped ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
          </button>
        )}
      </div>
    </section>
  );
}

const MOTION = "(prefers-reduced-motion: reduce)";
const reduce = () => window.matchMedia(MOTION).matches;
function subscribeMotion(cb: () => void) {
  const mq = window.matchMedia(MOTION);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
