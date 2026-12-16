"use client";

import { useState } from "react";
import { Layers, Sparkles } from "lucide-react";
import { AdminForm, Submit } from "@/components/admin/forms";
import { Input, Select, TextArea } from "@/components/admin/ui";
import { ACTIVITY_INFO } from "@/lib/lab/types";
import { CEFR_LEVELS, THEMES } from "@/lib/lab/meta";
import { COUNTRY_NAME, SETTINGS, SETTING_LABEL, VARIETIES, VARIETY_LABEL } from "@/lib/studio/charter";
import { ITEM_COUNT, STUDIO_TYPES, type StudioType } from "@/lib/studio/types";
import { generateAction, seriesAction } from "@/app/admin/studio/actions";
import { cn } from "cn";

const SERIES_DEFAULT: StudioType[] = ["fill_gaps", "listen_choose", "match_pairs", "writing_task"];

/**
 * « New content » (spec §4.1): one page, then « Generate » writes a draft Lab activity and opens it;
 * « A series » writes several types on the same topic, level and context at once.
 */
export function GenerateForm({ disabled, seriesMax }: { disabled?: string; seriesMax: number }) {
  const [mode, setMode] = useState<"one" | "series">("one");
  const [type, setType] = useState<StudioType>("fill_gaps");
  const [parts, setParts] = useState<StudioType[]>(SERIES_DEFAULT);
  const count = ITEM_COUNT[type];
  const series = mode === "series";
  return (
    <AdminForm key={mode} action={series ? seriesAction : generateAction}>
      <div role="radiogroup" aria-label="What to write" className="flex gap-2">
        {(
          [
            ["one", "One activity"],
            ["series", "A series"],
          ] as const
        ).map(([m, label]) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={cn("rounded-full border-2 px-4 py-1.5 text-sm font-bold", mode === m ? "border-primary bg-brand-soft text-primary" : "border-border text-muted-foreground")}>
            {label}
          </button>
        ))}
      </div>
      {series ? (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-semibold">Types in the series (2 to {seriesMax})</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {STUDIO_TYPES.map((t) => {
              const on = parts.includes(t);
              const c = ITEM_COUNT[t];
              return (
                <div key={t} className={cn("flex items-center gap-3 rounded-xl border p-2", on ? "border-primary bg-brand-soft/50" : "border-border")}>
                  <label className="flex flex-1 items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" name="part" value={t} checked={on} disabled={!on && parts.length >= seriesMax} onChange={() => setParts(on ? parts.filter((x) => x !== t) : [...parts, t])} className="size-4 accent-primary" />
                    {ACTIVITY_INFO[t].label}
                  </label>
                  {c && on && <input type="number" name={`count_${t}`} aria-label={`${c.label} (${ACTIVITY_INFO[t].label})`} min={c.min} max={c.max} defaultValue={c.dflt} className="h-9 w-16 rounded-lg border border-border px-2 text-sm" />}
                </div>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <Select label="Type of activity" name="type" value={type} onChange={(e) => setType(e.target.value as StudioType)} options={STUDIO_TYPES.map((t) => ({ value: t, label: ACTIVITY_INFO[t].label }))} />
          {count ? <Input key={type} label={count.label} name="count" type="number" min={count.min} max={count.max} defaultValue={count.dflt} hint={`${count.min} to ${count.max}`} /> : <span />}
        </div>
      )}
      <TextArea
        label="Topic or situation"
        name="topic"
        rows={3}
        required
        placeholder="E.g. Aïcha prepares a video call with Mark Bell to present the quarter's results · since / for with durations · checking in at a hotel in London"
        hint="Any professional English topic: a situation, a language point, a skill. The more precise, the better."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Select label="CEFR level" name="level" defaultValue="B1" options={CEFR_LEVELS.map((l) => ({ value: l, label: l }))} />
        <Select
          label="Difficulty"
          name="difficulty"
          defaultValue="standard"
          options={[
            { value: "easier", label: "Easier (low end of the level)" },
            { value: "standard", label: "Standard" },
            { value: "harder", label: "Harder (top of the level)" },
          ]}
        />
        <Select label="Theme" name="theme" defaultValue="" options={[{ value: "", label: "—" }, ...THEMES.map((t) => ({ value: t.value, label: t.en }))]} />
      </div>
      <Input label="Job or sector (optional)" name="sector" placeholder="E.g. NGO project manager, microfinance, hotel reception" />
      <fieldset className="grid gap-4 rounded-2xl border border-border p-4">
        <legend className="px-1 text-sm font-bold text-brand-deep">Context (charter)</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Setting" name="setting" defaultValue="" options={[{ value: "", label: "Let the Studio choose (least used at this level)" }, ...SETTINGS.map((s) => ({ value: s, label: SETTING_LABEL[s] }))]} />
          <Select label="English variety" name="variety" defaultValue="" options={[{ value: "", label: "Let the AI choose" }, ...VARIETIES.map((v) => ({ value: v, label: VARIETY_LABEL[v] }))]} />
          <Select label="Country" name="country" defaultValue="" options={[{ value: "", label: "Let the AI choose (varied)" }, ...Object.entries(COUNTRY_NAME).map(([k, n]) => ({ value: k, label: n }))]} />
          <Input label="City (optional)" name="city" placeholder="E.g. Abidjan" />
        </div>
        <Input
          label="Characters (optional)"
          name="characters"
          placeholder="E.g. Aïcha Koné (project manager), Mark Bell (US donor)"
          hint={series ? "For one story across the series, give the country, city and characters." : undefined}
        />
      </fieldset>
      {disabled ? (
        <p className="rounded-xl border-2 border-coral bg-white p-3 text-sm font-semibold text-coral-dark">{disabled}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Submit>
            {series ? <Layers className="size-4" aria-hidden /> : <Sparkles className="size-4" aria-hidden />} {series ? `Generate ${parts.length} activities` : "Generate"}
          </Submit>
          <span className="text-sm text-muted-foreground">
            {series ? "One to two minutes: they're written at the same time, each one an AI run." : "About a minute: the AI writes the draft, then checks it."} Nothing reaches learners until you set it « Ready » in the Lab.
          </span>
        </div>
      )}
    </AdminForm>
  );
}
