"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { videoSource } from "@/lib/learn/media";

/**
 * Hero v2 (spec §4.1): a still with « Ismaël se présente (1 min) »; nothing of the video is loaded before
 * the click (mobile data). YouTube asks for French subtitles; a file under /public plays as is.
 */
export function HeroVideo({ url, children }: { url: string; children: React.ReactNode }) {
  const [on, setOn] = useState(false);
  const src = url.startsWith("/") ? { kind: "file" as const, src: url } : videoSource(url);
  if (!src) return <>{children}</>;
  if (on) {
    return src.kind === "iframe" ? (
      <iframe
        src={`${src.src}${src.src.includes("?") ? "&" : "?"}autoplay=1&cc_load_policy=1&cc_lang_pref=fr&hl=fr&texttrack=fr`}
        title="Ismaël se présente"
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
        className="absolute inset-0 size-full"
      />
    ) : (
      <video src={src.src} controls autoPlay playsInline className="absolute inset-0 size-full bg-black object-contain" />
    );
  }
  return (
    <button type="button" onClick={() => setOn(true)} className="group/play absolute inset-0 block size-full text-left">
      {children}
      <span className="absolute inset-0 flex items-center justify-center bg-brand-deep/25">
        <span className="flex items-center gap-3 rounded-full bg-white py-2 pr-5 pl-2 font-heading font-extrabold text-brand-deep shadow-xl transition group-hover/play:scale-105 motion-reduce:transition-none">
          <span className="flex size-11 items-center justify-center rounded-full border-2 border-coral text-coral">
            <Play className="size-5 fill-current" aria-hidden />
          </span>
          Ismaël se présente (1 min)
        </span>
      </span>
    </button>
  );
}
