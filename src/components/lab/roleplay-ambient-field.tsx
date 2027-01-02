"use client";

import { useRef, useState } from "react";
import { Loader2, Sparkles, Wand2 } from "lucide-react";
import { btn, inputCls } from "@/components/admin/ui";
import { AudioField } from "@/components/admin/audio-field";
import { generateAmbientAction } from "@/app/admin/labo/actions";
import { AMBIENT_LABEL, AMBIENT_LEVELS, ambientPromptFor } from "@/lib/lab/types";

/**
 * A role-play's background sound (owner request 2027-01-02): the noise of the place looped quietly
 * under the call — a market, a restaurant, a busy forum. Described in English and made by
 * ElevenLabs sound effects (« Suggest from the setting » writes a first description), or uploaded.
 * Sends `c_ambientMediaId`, `c_ambientPrompt`, `c_ambientLevel`.
 */
export function RolePlayAmbientField({ initialId, initialUrl, initialPrompt, initialLevel }: { initialId: string; initialUrl: string | null; initialPrompt: string; initialLevel: number }) {
  const [audio, setAudio] = useState({ id: initialId, url: initialUrl });
  const [prompt, setPrompt] = useState(initialPrompt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLFieldSetElement>(null);

  const suggest = () => {
    const setting = box.current?.form?.querySelector<HTMLInputElement>('[name="c_setting"]')?.value ?? "";
    setPrompt(ambientPromptFor(setting));
  };
  const generate = async () => {
    setError("");
    setBusy(true);
    const r = await generateAmbientAction(prompt).catch(() => ({ ok: false as const, error: "Something went wrong: try again." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setAudio({ id: r.mediaId, url: r.url });
  };

  return (
    <fieldset ref={box} className="grid gap-3 rounded-2xl border border-border p-4">
      <legend className="px-1 text-sm font-medium">Background sound (optional)</legend>
      <p className="-mt-1 text-xs text-muted-foreground">The noise of the place, looped quietly under the voices during the call: the market, a restaurant (forks, glasses, chatter), a business forum. Learners can turn it off.</p>
      <input type="hidden" name="c_ambientMediaId" value={audio.id} />
      <label className="grid gap-1.5 text-sm font-medium">
        What the place sounds like (English)
        <textarea name="c_ambientPrompt" rows={2} maxLength={450} value={prompt} onChange={(e) => setPrompt(e.target.value)} className={`${inputCls} h-auto py-2`} placeholder="Busy hotel lobby during a business forum: many people chatting, cups and glasses clinking, footsteps, no music" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn.secondary} onClick={suggest}>
          <Wand2 className="size-4" aria-hidden /> Suggest from the setting
        </button>
        <button type="button" className={btn.primary} onClick={() => void generate()} disabled={busy || prompt.trim().length < 8}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {busy ? "Making the sound… (up to a minute)" : audio.id ? "Make it again with ElevenLabs" : "Make it with ElevenLabs"}
        </button>
      </div>
      {error && <p className="text-sm font-semibold text-destructive">{error}</p>}
      <AudioField label="The sound (30 s loop) — or upload your own" value={audio.id} url={audio.url} onChange={(id, url) => setAudio({ id, url })} />
      <label className="grid max-w-xs gap-1.5 text-sm font-medium">
        Volume under the voices
        <select name="c_ambientLevel" defaultValue={String(initialLevel)} className={inputCls}>
          {AMBIENT_LEVELS.map((l) => (
            <option key={l} value={l}>
              {AMBIENT_LABEL[l]}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}
