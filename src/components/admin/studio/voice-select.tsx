"use client";

import { useEffect, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { inputCls } from "@/components/admin/ui";
import type { Voice } from "@/lib/ai/types";

/** Only one sample plays at a time on the page. */
let playingNow: { audio: HTMLAudioElement; stop: () => void } | null = null;

/**
 * A character's ElevenLabs voice (Audio scripts, Lab dialogues, the Studio panel) with ▶ to hear the
 * voice's sample (ElevenLabs' free preview clip). Sends `name` = « voiceId|voiceName », as before.
 */
export function VoiceSelect({ label, name, voices, defaultValue }: { label: string; name: string; voices: Pick<Voice, "id" | "name" | "accent" | "gender" | "previewUrl">[]; defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);
  const [playing, setPlaying] = useState(false);
  const mine = useRef<HTMLAudioElement | null>(null);
  const current = voices.find((v) => v.id === value.split("|")[0]);
  const known = !value || !!current;

  const stop = () => {
    mine.current?.pause();
    setPlaying(false);
  };
  useEffect(() => () => mine.current?.pause(), []);

  const toggle = () => {
    if (playing) return stop();
    if (!current?.previewUrl) return;
    playingNow?.stop();
    const a = new Audio(current.previewUrl);
    mine.current = a;
    playingNow = { audio: a, stop };
    a.onended = () => setPlaying(false);
    void a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  return (
    <label className="grid content-start gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <span className="flex gap-2">
        <select
          name={name}
          className={inputCls}
          value={value}
          onChange={(e) => {
            stop();
            setValue(e.target.value);
          }}
        >
          <option value="">— choose —</option>
          {!known && <option value={value}>{value.split("|")[1] || value}</option>}
          {voices.map((v) => (
            <option key={v.id} value={`${v.id}|${v.name}`}>
              {[v.name, v.accent, v.gender].filter(Boolean).join(" · ")}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={toggle}
          disabled={!current?.previewUrl}
          title={current?.previewUrl ? `Hear ${current.name}` : "No sample for this voice"}
          className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-input text-primary hover:bg-brand-soft disabled:opacity-40"
          aria-label={playing ? "Stop the sample" : "Hear a sample of this voice"}
        >
          {playing ? <Square className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
        </button>
      </span>
    </label>
  );
}
