"use client";

import { useState, useTransition } from "react";
import { Loader2, RefreshCw, Send } from "lucide-react";
import { redraftRoadmapAction, saveRoadmapAction } from "@/app/admin/test-de-niveau/actions";
import { btn, inputCls } from "@/components/admin/ui";
import type { RoadmapPlan } from "@/lib/placement/roadmap-types";
import { cn } from "cn";

type Editable = { summary: string; months: { title: string; goal: string; weeks: { focus: string; tasks: string }[] }[]; dailyHabits: string; checkpoints: string; coachNote: string };
const toEditable = (p: RoadmapPlan): Editable => ({
  summary: p.summary,
  months: p.months.map((m) => ({ title: m.title, goal: m.goal, weeks: Array.from({ length: 4 }, (_, k) => ({ focus: m.weeks[k]?.focus ?? "", tasks: (m.weeks[k]?.tasks ?? []).join("\n") })) })),
  dailyHabits: p.dailyHabits.join("\n"),
  checkpoints: p.checkpoints.join("\n"),
  coachNote: p.coachNote,
});
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
const toPlan = (e: Editable) => ({
  summary: e.summary,
  months: e.months.map((m) => ({ title: m.title, goal: m.goal, weeks: m.weeks.map((w) => ({ focus: w.focus, tasks: lines(w.tasks) })) })),
  dailyHabits: lines(e.dailyHabits),
  checkpoints: lines(e.checkpoints),
  coachNote: e.coachNote,
});
const area = cn(inputCls, "h-auto py-2");

/**
 * The Premium test's 3-month roadmap (owner decision 2026-12-12): the AI's draft (or the template when
 * the AI was down), edited by the coach in French, then published (shown on the result + emailed).
 */
export function RoadmapForm({ id, plan, source, publishedAt, editedAt }: { id: string; plan: RoadmapPlan; source: string; publishedAt: string | null; editedAt: string | null }) {
  const [v, setV] = useState(() => toEditable(plan));
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const save = (publish: boolean) =>
    start(async () => {
      setMsg("");
      const r = await saveRoadmapAction(id, toPlan(v), publish);
      setMsg(r.ok ? (publish ? "Published: the result page shows it and the person is emailed." : "Saved (not published).") : r.error);
    });
  const redraft = () => {
    if (!confirm("Replace this roadmap with a new AI draft? Your edits will be lost.")) return;
    start(async () => {
      const r = await redraftRoadmapAction(id);
      setMsg(r.ok ? "New draft ready: reload the page to see it." : r.error);
    });
  };
  const month = (i: number, patch: Partial<Editable["months"][number]>) => setV((x) => ({ ...x, months: x.months.map((m, k) => (k === i ? { ...m, ...patch } : m)) }));
  const week = (i: number, w: number, patch: Partial<{ focus: string; tasks: string }>) => setV((x) => ({ ...x, months: x.months.map((m, k) => (k === i ? { ...m, weeks: m.weeks.map((y, j) => (j === w ? { ...y, ...patch } : y)) } : m)) }));

  return (
    <div className="grid gap-4">
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-brand-deep">{source === "template" ? "Template (the AI was unavailable)" : "AI draft"}</span>
        {editedAt && <span>edited {new Date(editedAt).toLocaleDateString("en-GB")}</span>}
        {publishedAt ? <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-primary">published {new Date(publishedAt).toLocaleDateString("en-GB")}</span> : <span className="font-semibold text-coral-dark">Not published: the person is waiting for it.</span>}
      </p>
      <p className="text-sm text-muted-foreground">Everything is shown to the person in French. Check it against the results, the call and the person&apos;s job, then publish.</p>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Summary</span>
        <textarea rows={3} value={v.summary} onChange={(e) => setV((x) => ({ ...x, summary: e.target.value }))} className={area} />
      </label>
      {v.months.map((m, i) => (
        <fieldset key={i} className="grid gap-3 rounded-xl border border-border p-3">
          <legend className="px-1 font-bold text-brand-deep">Month {i + 1}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Title</span>
              <input value={m.title} onChange={(e) => month(i, { title: e.target.value })} className={inputCls} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Goal for the month</span>
              <input value={m.goal} onChange={(e) => month(i, { goal: e.target.value })} className={inputCls} />
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {m.weeks.map((w, k) => (
              <div key={k} className="grid content-start gap-1 rounded-lg bg-muted/40 p-2">
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">Week {i * 4 + k + 1} · focus</span>
                  <input value={w.focus} onChange={(e) => week(i, k, { focus: e.target.value })} className={inputCls} />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="text-xs text-muted-foreground">Tasks, one per line (up to 4)</span>
                  <textarea rows={3} value={w.tasks} onChange={(e) => week(i, k, { tasks: e.target.value })} className={area} />
                </label>
              </div>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Daily habits, one per line</span>
          <textarea rows={4} value={v.dailyHabits} onChange={(e) => setV((x) => ({ ...x, dailyHabits: e.target.value }))} className={area} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Checks, one per month (one per line)</span>
          <textarea rows={4} value={v.checkpoints} onChange={(e) => setV((x) => ({ ...x, checkpoints: e.target.value }))} className={area} />
        </label>
      </div>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Your word to the person</span>
        <textarea rows={3} value={v.coachNote} onChange={(e) => setV((x) => ({ ...x, coachNote: e.target.value }))} className={area} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending} onClick={() => save(true)} className={btn.primary}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />} {publishedAt ? "Publish the update" : "Publish"}
        </button>
        <button type="button" disabled={pending} onClick={() => save(false)} className={btn.secondary}>
          Save without publishing
        </button>
        {!publishedAt && (
          <button type="button" disabled={pending} onClick={redraft} className={btn.secondary}>
            <RefreshCw className="size-4" aria-hidden /> New AI draft
          </button>
        )}
        {msg && (
          <p className="text-sm font-semibold text-brand-deep" role="status">
            {msg}
          </p>
        )}
      </div>
    </div>
  );
}
