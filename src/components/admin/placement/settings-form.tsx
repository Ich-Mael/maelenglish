"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AudioLines, Loader2, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { createPlacementRolePlayAction, generateMissingAudioAction, generatePlacementAudioAction, removePlacementAudioAction, savePlacementSettingsAction, setPlacementUploadAction } from "@/app/admin/test-de-niveau/actions";
import { VoiceSelect } from "@/components/admin/story/fields";
import { uploadMedia } from "@/components/audio/upload";
import { btn, inputCls } from "@/components/admin/ui";
import type { Voice } from "@/lib/ai/types";
import { cn } from "cn";

type Speaker = { id: string; name: string; gender: string; accent: string };
type RolePlay = { id: string; title: string; status: string; placement: boolean };

/** Placement test settings: the Team Ish conversation (a Lab role-play), partner name, booking link, voices. */
export function SettingsForm({ initial, speakers, voices, rolePlays, engine }: { initial: { activityId: string; partnerName: string; bookingUrl: string; voices: Record<string, { id: string; name: string }> }; speakers: Speaker[]; voices: Voice[]; rolePlays: RolePlay[]; engine: boolean }) {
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
    <div className="grid gap-5">
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4">
        <h2 className="font-heading text-lg font-extrabold text-brand-deep">The Team Ish conversation</h2>
        <p className="text-sm text-muted-foreground">
          A Lab AI role-play (3 minutes, 4 goals) played at the difficulty of the person&apos;s written level (Pré-A1/A1 → 1 … C1 → 5). Only « ready » role-plays are used. {engine ? "" : "ElevenLabs isn't configured: the call is hidden."}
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
      </section>

      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4">
        <h2 className="font-heading text-lg font-extrabold text-brand-deep">Voices of the listening clips</h2>
        <p className="text-sm text-muted-foreground">After changing a voice, regenerate the audio it reads (marked « voice changed » below).</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {speakers.map((s) => (
            <div key={s.id} className="grid gap-1">
              <p className="text-sm font-semibold text-brand-deep">
                {s.name} <span className="font-normal text-muted-foreground">· {s.gender}, {s.accent}</span>
              </p>
              <VoiceSelect voices={voices} value={v.voices[s.id]?.id ?? ""} name={v.voices[s.id]?.name ?? ""} onChange={(id, name) => setV((x) => ({ ...x, voices: { ...x.voices, [s.id]: { id, name } } }))} />
            </div>
          ))}
        </div>
      </section>

      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={pending} className={btn.primary}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Save settings
        </button>
        {msg && <p className="text-sm font-semibold text-brand-deep" role="status">{msg}</p>}
      </div>
    </div>
  );
}

type AudioRow = { key: string; label: string; human: boolean; durationS: number; source: string | null; url: string | null; stale: boolean };

const durationOf = (file: Blob) =>
  new Promise<number>((resolve) => {
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => resolve(Number.isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => resolve(0);
    a.src = URL.createObjectURL(file);
  });

/** The test's audio files: generate with the voices above, or upload (P05 / P06 are recorded by a person). */
export function AudioList({ rows }: { rows: AudioRow[] }) {
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [, start] = useTransition();
  const todo = rows.filter((r) => !r.human && (!r.durationS || r.stale)).map((r) => r.key);
  // The spinner is set outside the transition: React holds back updates made inside one until it ends,
  // and a generation takes several seconds (all of them: a minute or two).
  const act = (key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key);
    setMsg("");
    start(async () => {
      const r = await fn().catch(() => ({ ok: false, error: "Something went wrong: try again." }));
      setBusy("");
      setMsg(r.ok ? "" : (r.error ?? ""));
    });
  };
  const upload = (key: string, file: File) =>
    act(key, async () => {
      const d = await durationOf(file);
      const id = await uploadMedia(file, { kind: "model-audio", durationS: d });
      return setPlacementUploadAction(key, id, d);
    });
  return (
    <section className="grid gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-lg font-extrabold text-brand-deep">Audio</h2>
        {todo.length > 0 && (
          <button type="button" disabled={!!busy} onClick={() => act("all", () => generateMissingAudioAction(todo))} className={btn.primary}>
            {busy === "all" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <AudioLines className="size-4" aria-hidden />} {busy === "all" ? "Generating… (a minute or two)" : `Generate the ${todo.length} missing / outdated`}
          </button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">The test opens once the sound check, the 5 clips and P01–P04 exist. P05 / P06 (a correct and a wrong pronunciation) must be recorded by a person: until both recordings exist, they are left out and pronunciation is scored on 4 items.</p>
      {msg && <p className="text-sm font-semibold text-coral-dark" role="alert">{msg}</p>}
      <ul className="grid gap-2">
        {rows.map((r) => (
          <li key={r.key} className={cn("grid gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_auto] sm:items-center", !r.durationS ? "border-coral/40" : "border-border")}>
            <div className="grid gap-1">
              <p className="text-sm font-semibold text-brand-deep">
                {r.label}
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {r.durationS ? `${r.durationS} s · ${r.source === "upload" ? "uploaded" : "generated"}` : r.human ? "to record and upload" : "missing"}
                  {r.stale ? " · voice changed" : ""}
                </span>
              </p>
              {r.url && <audio controls preload="none" src={r.url} className="h-9 w-full max-w-md" />}
            </div>
            <div className="flex flex-wrap gap-2">
              {busy === r.key ? (
                <Loader2 className="size-5 animate-spin text-primary" aria-label="Working" />
              ) : (
                <>
                  {!r.human && (
                    <button type="button" disabled={!!busy} onClick={() => act(r.key, () => generatePlacementAudioAction(r.key))} className={btn.secondary}>
                      <RefreshCw className="size-4" aria-hidden /> {r.durationS ? "Regenerate" : "Generate"}
                    </button>
                  )}
                  <label className={cn(btn.secondary, "cursor-pointer")}>
                    <Upload className="size-4" aria-hidden /> Upload
                    <input type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/x-wav,audio/ogg,audio/webm" className="sr-only" disabled={!!busy} onChange={(e) => e.target.files?.[0] && upload(r.key, e.target.files[0])} />
                  </label>
                  {r.durationS > 0 && (
                    <button type="button" disabled={!!busy} onClick={() => act(r.key, () => removePlacementAudioAction(r.key))} className={btn.icon} aria-label={`Remove ${r.label}`}>
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
