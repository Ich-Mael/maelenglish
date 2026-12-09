"use client";

import { useState, useTransition } from "react";
import { Loader2, Send } from "lucide-react";
import { reviewSpeakingAction } from "@/app/admin/test-de-niveau/actions";
import { btn, inputCls } from "@/components/admin/ui";
import { cn } from "cn";

const CRITERIA = [
  { key: "pronunciation", label: "Pronunciation" },
  { key: "fluency", label: "Fluency" },
  { key: "grammar", label: "Grammatical accuracy" },
  { key: "vocabulary", label: "Vocabulary range" },
];
const PROGRAMMES = [
  { value: "", label: "Keep the computed programme" },
  { value: "beginner", label: "MaelEnglish Essentials Beginner" },
  { value: "intermediate", label: "MaelEnglish Essentials Intermediate" },
  { value: "advanced", label: "MaelEnglish Essentials Advanced" },
];

/** Coach review of the placement test's speaking part (spec §9.3): 1–4 per criterion, comment (shown, French), private note, programme override. */
export function ReviewForm({ id, computed, initial, publishedAt }: { id: string; computed: string; initial: { scores: Record<string, number | undefined>; comment: string; privateNote: string; programme: string }; publishedAt: string | null }) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const save = (publish: boolean) =>
    start(async () => {
      setMsg("");
      const r = await reviewSpeakingAction(id, { scores: v.scores as Record<string, number>, comment: v.comment, privateNote: v.privateNote, programme: v.programme }, publish);
      setMsg(r.ok ? (publish ? "Published: the result page is updated and the person is emailed." : "Saved (not published).") : r.error);
    });
  return (
    <div className="grid gap-4 rounded-2xl border-2 border-primary/20 p-4">
      <p className="font-bold text-brand-deep">
        Your review {publishedAt ? <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs text-primary">published {new Date(publishedAt).toLocaleDateString("en-GB")}</span> : null}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {CRITERIA.map((c) => (
          <fieldset key={c.key} className="grid gap-1">
            <legend className="text-sm font-medium">{c.label}</legend>
            <div className="flex gap-1.5">
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={v.scores[c.key] === n}
                  onClick={() => setV((x) => ({ ...x, scores: { ...x.scores, [c.key]: x.scores[c.key] === n ? undefined : n } }))}
                  className={cn("size-10 rounded-xl border-2 font-bold", v.scores[c.key] === n ? "border-primary bg-primary text-white" : "border-border bg-white text-brand-deep hover:border-primary/40")}
                >
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Comment for the person (French, shown on their result)</span>
        <textarea rows={4} value={v.comment} onChange={(e) => setV((x) => ({ ...x, comment: e.target.value }))} className={cn(inputCls, "h-auto py-2")} />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Private note (staff only)</span>
        <textarea rows={2} value={v.privateNote} onChange={(e) => setV((x) => ({ ...x, privateNote: e.target.value }))} className={cn(inputCls, "h-auto py-2")} />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Programme recommended by the coach</span>
        <select value={v.programme} onChange={(e) => setV((x) => ({ ...x, programme: e.target.value }))} className={inputCls}>
          {PROGRAMMES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.value ? p.label : `${p.label} (${computed})`}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending} onClick={() => save(true)} className={btn.primary}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />} Publish
        </button>
        <button type="button" disabled={pending} onClick={() => save(false)} className={btn.secondary}>
          Save without publishing
        </button>
        {msg && <p className="text-sm font-semibold text-brand-deep" role="status">{msg}</p>}
      </div>
    </div>
  );
}
