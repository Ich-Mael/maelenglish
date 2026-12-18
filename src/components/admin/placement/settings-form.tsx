"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AudioLines, CheckCircle2, ChevronDown, CircleAlert, CircleDashed, Loader2, Mic, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { createPlacementRolePlayAction, generateMissingAudioAction, generatePlacementAudioAction, removePlacementAudioAction, savePlacementSettingsAction, setPlacementUploadAction } from "@/app/admin/test-de-niveau/actions";
import { VoiceSelect } from "@/components/admin/story/fields";
import { uploadMedia } from "@/components/audio/upload";
import { btn, inputCls, Pill } from "@/components/admin/ui";
import type { Voice } from "@/lib/ai/types";
import { cn } from "cn";

type RolePlay = { id: string; title: string; status: string; placement: boolean };

/** The Team Ish call of the Premium test: a Lab role-play, the partner's name, the booking link. */
export function CallSettings({ initial, rolePlays, engine }: { initial: { activityId: string; partnerName: string; bookingUrl: string }; rolePlays: RolePlay[]; engine: boolean }) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const current = rolePlays.find((r) => r.id === v.activityId);
  const save = () =>
    start(async () => {
      const r = await savePlacementSettingsAction(v);
      setMsg(r.ok ? "Saved." : r.error);
    });
  const create = () =>
    start(async () => {
      const r = await createPlacementRolePlayAction();
      if (!r.ok) return setMsg(r.error);
      router.push(`/admin/labo/${r.id}`);
    });
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Premium only. A Lab AI role-play (3 minutes, 4 goals) played at the difficulty of the person&apos;s written level (Pré-A1/A1 → 1 … C1 → 5). Only « ready » role-plays are used.
        {engine ? "" : " ElevenLabs isn't configured: the call is hidden."}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-64 flex-1 gap-1 text-sm">
          <span className="font-medium">Role-play</span>
          <select value={v.activityId} onChange={(e) => setV((x) => ({ ...x, activityId: e.target.value }))} className={inputCls}>
            <option value="">None (no call)</option>
            {rolePlays.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} · {r.status}
                {r.placement ? " · placement" : ""}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={create} disabled={pending} className={btn.secondary}>
          <Plus className="size-4" aria-hidden /> Create the default conversation
        </button>
      </div>
      {current && (
        <p className="text-sm">
          {current.status !== "ready" && <span className="font-semibold text-coral-dark">This role-play is a draft: the call stays hidden until it&apos;s ready. </span>}
          <Link href={`/admin/labo/${current.id}`} className="font-semibold text-primary underline">
            Open it in the Lab
          </Link>{" "}
          (voice, opening line, goals).
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Partner name shown to the person</span>
          <input value={v.partnerName} onChange={(e) => setV((x) => ({ ...x, partnerName: e.target.value }))} className={inputCls} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">« Book an advice call » link (empty = WhatsApp)</span>
          <input value={v.bookingUrl} onChange={(e) => setV((x) => ({ ...x, bookingUrl: e.target.value }))} placeholder="https://…" className={inputCls} />
        </label>
      </div>
      <SaveRow pending={pending} msg={msg} onSave={save} label="Save the call settings" />
    </div>
  );
}

function SaveRow({ pending, msg, onSave, label }: { pending: boolean; msg: string; onSave: () => void; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={onSave} disabled={pending} className={btn.primary}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} {label}
      </button>
      {msg && (
        <p className="text-sm font-semibold text-brand-deep" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}

type Speaker = { id: string; name: string; gender: string; accent: string; reads: number; changed: number };

/** Step 1 of the audio: the ElevenLabs voice of each speaker. */
export function VoiceSettings({ initial, speakers, voices }: { initial: Record<string, { id: string; name: string }>; speakers: Speaker[]; voices: Voice[] }) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const r = await savePlacementSettingsAction({ voices: v });
      setMsg(r.ok ? "Voices saved. Regenerate the audio marked « voice changed »." : r.error);
    });
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {speakers.map((s) => (
          <div key={s.id} className="grid gap-1.5 rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <p className="text-sm font-semibold text-brand-deep">
                {s.name} <span className="font-normal text-muted-foreground">· {s.gender}, {s.accent}</span>
              </p>
              <span className="text-xs text-muted-foreground">
                reads {s.reads} audio{s.reads === 1 ? "" : "s"}
                {s.changed > 0 && <span className="font-semibold text-coral-dark"> · {s.changed} to regenerate</span>}
              </span>
            </div>
            <VoiceSelect voices={voices} value={v[s.id]?.id ?? ""} name={v[s.id]?.name ?? ""} onChange={(id, name) => setV((x) => ({ ...x, [s.id]: { id, name } }))} />
          </div>
        ))}
      </div>
      <SaveRow pending={pending} msg={msg} onSave={save} label="Save the voices" />
    </div>
  );
}

type AudioRow = { key: string; title: string; human: boolean; group: string; part: string; durationS: number; source: string | null; url: string | null; stale: boolean; speakers: string[] };
type Block = { id: string; title: string; hint: string; parts: { part: string; title: string; hint: string; required: boolean }[] };

const durationOf = (file: Blob) =>
  new Promise<number>((resolve) => {
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => resolve(Number.isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => resolve(0);
    a.src = URL.createObjectURL(file);
  });

/** What can be generated again: missing, or read by a voice that changed since (recordings by a person excepted). */
const todoOf = (rows: AudioRow[]) => rows.filter((r) => !r.human && (!r.durationS || r.stale)).map((r) => r.key);
/** Generation runs a few files per server call, so the progress shows and no call runs too long. */
const CHUNK = 4;

/**
 * Step 2 of the audio: the test's files, grouped — what every version shares, then each version
 * (listening clips required, « listen and repeat » optional). Generate one, a block, or everything missing.
 */
export function AudioBoard({ rows, blocks }: { rows: AudioRow[]; blocks: Block[] }) {
  const [busy, setBusy] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [msg, setMsg] = useState("");
  const [, start] = useTransition();
  // The spinner is set outside the transition: React holds back updates made inside one until it ends,
  // and a generation takes several seconds.
  const act = (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key);
    setMsg("");
    start(async () => {
      const r = await fn().catch(() => ({ ok: false, error: "Something went wrong: try again." }));
      setBusy("");
      setMsg(r.ok ? "" : (r.error ?? ""));
    });
  };
  const generate = (id: string, keys: string[]) => {
    setBusy(id);
    setMsg("");
    setProgress({ done: 0, total: keys.length });
    start(async () => {
      for (let i = 0; i < keys.length; i += CHUNK) {
        const r = await generateMissingAudioAction(keys.slice(i, i + CHUNK)).catch(() => ({ ok: false, error: "Something went wrong: try again." }));
        if (!r.ok) {
          setMsg(r.error ?? "");
          break;
        }
        setProgress({ done: Math.min(keys.length, i + CHUNK), total: keys.length });
      }
      setBusy("");
      setProgress(null);
    });
  };
  const upload = (key: string, file: File) =>
    act(key, async () => {
      const d = await durationOf(file);
      const id = await uploadMedia(file, { kind: "model-audio", durationS: d });
      return setPlacementUploadAction(key, id, d);
    });

  const allTodo = todoOf(rows);
  const generateButton = (id: string, keys: string[], label: string) =>
    keys.length > 0 && (
      <button type="button" disabled={!!busy} onClick={() => generate(id, keys)} className={id === "all" ? btn.primary : btn.secondary}>
        {busy === id ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <AudioLines className="size-4" aria-hidden />}
        {busy === id && progress ? `Generating ${progress.done} / ${progress.total}…` : label}
      </button>
    );

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-soft/60 p-3">
        <p className="text-sm text-brand-deep">
          {allTodo.length ? (
            <>
              <strong>{allTodo.length}</strong> audio file{allTodo.length === 1 ? "" : "s"} to generate (missing or voice changed).
            </>
          ) : (
            "Every audio that can be generated is up to date."
          )}
        </p>
        {generateButton("all", allTodo, `Generate all ${allTodo.length}`)}
      </div>
      {msg && (
        <p className="text-sm font-semibold text-coral-dark" role="alert">
          {msg}
        </p>
      )}

      {blocks.map((b) => {
        const mine = rows.filter((r) => r.group === b.id);
        const todo = todoOf(mine);
        const requiredMissing = mine.filter((r) => !r.durationS && b.parts.find((p) => p.part === r.part)?.required).length;
        const done = mine.filter((r) => r.durationS > 0).length;
        return (
          <details key={b.id} open={requiredMissing > 0 || todo.length > 0} className="group rounded-xl border border-border">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 p-3 [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-brand-deep">{b.title}</p>
                <p className="text-xs text-muted-foreground">{b.hint}</p>
              </div>
              <span className="flex flex-wrap gap-1.5">
                <Pill tone={done === mine.length ? "green" : "grey"}>
                  {done} / {mine.length} ready
                </Pill>
                {requiredMissing > 0 && <Pill tone="red">{requiredMissing} required missing</Pill>}
                {mine.some((r) => r.stale) && <Pill tone="amber">{mine.filter((r) => r.stale).length} voice changed</Pill>}
              </span>
            </summary>
            <div className="grid gap-4 border-t border-border p-3">
              {todo.length > 0 && <div>{generateButton(b.id, todo, `Generate the ${todo.length} in this block`)}</div>}
              {b.parts.map((p) => {
                const list = mine.filter((r) => r.part === p.part);
                if (!list.length) return null;
                return (
                  <div key={p.part} className="grid gap-2">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-brand-deep">
                        {p.title} {p.required ? <Pill tone="blue">required</Pill> : <Pill>optional</Pill>}
                      </p>
                      <p className="text-xs text-muted-foreground">{p.hint}</p>
                    </div>
                    <ul className="grid gap-1.5">
                      {list.map((r) => (
                        <AudioItem key={r.key} r={r} busy={busy} onGenerate={() => act(r.key, () => generatePlacementAudioAction(r.key))} onUpload={(f) => upload(r.key, f)} onRemove={() => act(r.key, () => removePlacementAudioAction(r.key))} />
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}
    </div>
  );
}

function AudioItem({ r, busy, onGenerate, onUpload, onRemove }: { r: AudioRow; busy: string; onGenerate: () => void; onUpload: (f: File) => void; onRemove: () => void }) {
  const Icon = !r.durationS ? (r.human ? Mic : CircleDashed) : r.stale ? CircleAlert : CheckCircle2;
  const tone = !r.durationS ? "text-muted-foreground" : r.stale ? "text-[#7a4d00]" : "text-success";
  return (
    <li className={cn("grid gap-2 rounded-lg border p-2.5 sm:grid-cols-[1fr_auto] sm:items-center", r.stale ? "border-xp/50" : "border-border")}>
      <div className="grid min-w-0 gap-1">
        <p className="flex items-start gap-2 text-sm">
          <Icon className={cn("mt-0.5 size-4 shrink-0", tone)} aria-hidden />
          <span className="min-w-0">
            <span className="font-semibold text-brand-deep">{r.title}</span>
            <span className="block text-xs text-muted-foreground">
              {r.durationS ? `${r.durationS} s · ${r.source === "upload" ? "uploaded" : "generated"}` : r.human ? "To record and upload" : "Missing"}
              {r.stale ? " · voice changed: regenerate" : ""}
              {r.speakers.length > 0 && ` · ${r.speakers.join(", ")}`}
            </span>
          </span>
        </p>
        {r.url && <audio controls preload="none" src={r.url} className="ml-6 h-8 w-full max-w-sm" />}
      </div>
      <div className="flex flex-wrap gap-2">
        {busy === r.key ? (
          <Loader2 className="size-5 animate-spin text-primary" aria-label="Working" />
        ) : (
          <>
            {!r.human && (
              <button type="button" disabled={!!busy} onClick={onGenerate} className={cn(btn.secondary, "h-8 px-3")}>
                <RefreshCw className="size-3.5" aria-hidden /> {r.durationS ? "Regenerate" : "Generate"}
              </button>
            )}
            <label className={cn(btn.secondary, "h-8 cursor-pointer px-3", busy && "pointer-events-none opacity-50")}>
              <Upload className="size-3.5" aria-hidden /> Upload
              <input type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/x-wav,audio/ogg,audio/webm" className="sr-only" disabled={!!busy} onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])} />
            </label>
            {r.durationS > 0 && (
              <button type="button" disabled={!!busy} onClick={onRemove} className={btn.icon} aria-label={`Remove ${r.title}`}>
                <Trash2 className="size-4" aria-hidden />
              </button>
            )}
          </>
        )}
      </div>
    </li>
  );
}
