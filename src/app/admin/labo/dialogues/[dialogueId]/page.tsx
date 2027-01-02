import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Headphones, Trash2, Wand2 } from "lucide-react";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { conversationEngine } from "@/lib/ai";
import { CEFR_LEVELS } from "@/lib/lab/meta";
import { audioFresh, getDialogue, linesText, listeningsFor } from "@/lib/studio/dialogues";
import { suggestVoices } from "@/lib/studio/service";
import { ACCENTS, ACCENT_LABEL, type StudioSpeaker } from "@/lib/studio/types";
import { contentMediaUrl } from "@/lib/media";
import { AdminForm, Submit } from "@/components/admin/forms";
import { Card, Input, PageHeader, Pill, Select, TextArea } from "@/components/admin/ui";
import { VoiceSelect } from "@/components/admin/studio/voice-select";
import { PageSkeleton } from "@/components/learn/ui";
import { usd } from "@/app/admin/studio/livre/status";
import { deleteDialogueAction, generateDialogueAction, newListeningAction, saveDialogueAction, saveSpeakersAction, useDialogueAction } from "../actions";

export const metadata: Metadata = { title: "Dialogue · Lab" };

const fmtS = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

async function DialoguePage({ params }: { params: Promise<{ dialogueId: string }> }) {
  await connection();
  const { dialogueId } = await params;
  const me = await requireStaff(`/admin/labo/dialogues/${dialogueId}`);
  if (!can.useLab(actorOf(me))) redirect("/admin");
  const d = await getDialogue(dialogueId);
  if (!d) notFound();
  const [voices, uses, audioUrl] = await Promise.all([
    (conversationEngine()?.listVoices() ?? Promise.resolve([])).catch(() => []),
    listeningsFor(d),
    d.mediaId ? contentMediaUrl(String(d.mediaId)) : Promise.resolve(null),
  ]);
  const speakers = suggestVoices(d.speakers as StudioSpeaker[], voices);
  const fresh = audioFresh(d);
  const choices = voices.map((v) => ({ id: v.id, name: v.name, accent: v.accent, gender: v.gender, previewUrl: v.previewUrl }));
  const hidden = <input type="hidden" name="dialogueId" value={String(d._id)} />;
  const colour = (name: string) => ["text-primary", "text-coral-dark", "text-success", "text-brand-deep"][Math.max(0, speakers.findIndex((x) => x.name === name)) % 4];

  return (
    <div className="grid max-w-5xl gap-5">
      <PageHeader
        back={{ href: "/admin/labo/dialogues", label: "Dialogues" }}
        title={d.title}
        subtitle={`${d.lines.length} lines · ${speakers.map((x) => x.name).join(", ") || "no speakers yet"}${d.level ? ` · ${d.level}` : ""} · cost so far ${usd(d.costMicros ?? 0)}`}
      />

      <Card title="Audio" actions={fresh ? <Pill tone="green">Ready · {fmtS(d.durationS)}</Pill> : d.mediaId ? <Pill tone="amber">Out of date</Pill> : <Pill tone="grey">No audio yet</Pill>}>
        {audioUrl && <audio controls preload="none" src={audioUrl} className="mb-4 w-full" />}
        {d.mediaId && !fresh && <p className="mb-3 text-sm font-semibold text-[#7a4d00]">The script or a voice changed since this audio was made: generate it again.</p>}
        <ol className="mb-4 grid gap-1.5 text-sm">
          {d.lines.map((l, k) => (
            <li key={k} className="grid grid-cols-[2.5rem_7rem_1fr] gap-2">
              <span className="text-xs text-muted-foreground tabular-nums">{fresh && d.lineTimes[k] !== undefined ? fmtS(d.lineTimes[k]) : ""}</span>
              <strong className={colour(l.speaker ?? "")}>{l.speaker}</strong>
              <span lang="en">{l.text}</span>
            </li>
          ))}
        </ol>
        <AdminForm action={generateDialogueAction}>
          {hidden}
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr] sm:items-end">
            <Select
              label="How"
              name="engine"
              defaultValue={d.engine || "dialogue"}
              options={[
                { value: "dialogue", label: "As a dialogue (ElevenLabs Text to Dialogue)" },
                { value: "lines", label: "Line by line (plain voices, exact timings)" },
              ]}
            />
            <Submit variant={fresh ? "secondary" : "primary"}>
              <Wand2 className="size-4" aria-hidden /> {d.mediaId ? "Generate again" : "Generate the audio"}
            </Submit>
          </div>
        </AdminForm>
      </Card>

      <Card title="Voices" description="One ElevenLabs voice per character. A voice of the character's accent is suggested when there is one (saved once you press « Save the voices »).">
        {speakers.length ? (
          <AdminForm action={saveSpeakersAction}>
            {hidden}
            {voices.length === 0 && <p className="text-sm font-semibold text-coral-dark">No ElevenLabs voices available (ELEVENLABS_API_KEY).</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {speakers.map((x) => (
                <div key={x.name} className="grid gap-2 rounded-xl border border-border p-3">
                  <input type="hidden" name="speaker" value={x.name} />
                  <p className="text-sm">
                    <strong className={colour(x.name)}>{x.name}</strong>
                    {x.role && <span className="text-muted-foreground"> · {x.role}</span>}
                    {x.match === "accent" && <span className="ml-2 text-xs font-semibold text-primary">suggested</span>}
                    {x.match === "none" && x.accent !== "other" && <span className="ml-2 text-xs font-semibold text-coral-dark">no {ACCENT_LABEL[x.accent]} voice</span>}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-[1fr_2fr]">
                    <Select label="Accent" name={`accent_${x.name}`} defaultValue={x.accent} options={ACCENTS.map((a) => ({ value: a, label: ACCENT_LABEL[a] }))} />
                    <VoiceSelect label="Voice" name={`voice_${x.name}`} defaultValue={x.voiceId ? `${x.voiceId}|${x.voiceName}` : ""} voices={choices} />
                  </div>
                </div>
              ))}
            </div>
            <div>
              <Submit variant="secondary">Save the voices</Submit>
            </div>
          </AdminForm>
        ) : (
          <p className="text-sm text-muted-foreground">Write the script first: its speakers appear here.</p>
        )}
      </Card>

      <Card title="Use it" description="In a Content Studio listening activity (drafts only): the dialogue's script, voices, audio and timed transcript go into it.">
        {fresh ? (
          <div className="grid gap-4">
            <AdminForm action={newListeningAction}>
              {hidden}
              <div className="flex flex-wrap items-center gap-3">
                <Submit>
                  <Headphones className="size-4" aria-hidden /> New listening activity from this dialogue
                </Submit>
                <span className="text-sm text-muted-foreground">A draft with the audio and transcript; add the questions in the Lab (or ask « Edit with the AI » to write them).</span>
              </div>
            </AdminForm>
            <AdminForm action={useDialogueAction}>
              {hidden}
              <div className="grid gap-3 sm:grid-cols-[2fr_1fr] sm:items-end">
                <Select
                  label="Or put it into an existing listening activity (Studio activities whose script looks like this dialogue)"
                  name="activityId"
                  defaultValue={uses.find((m) => !m.used)?.id ?? ""}
                  options={[{ value: "", label: uses.length ? "— choose —" : "No matching listening activity yet" }, ...uses.map((m) => ({ value: m.id, label: `${m.title} · ${Math.round(m.score * 100)} % same words${m.status === "ready" ? " · Ready (set it back to draft first)" : ""}${m.used ? " · uses this dialogue" : ""}` }))]}
                />
                <Submit variant="secondary" confirm="Replace this activity's script, voices and audio with this dialogue?">
                  Use this dialogue
                </Submit>
              </div>
            </AdminForm>
            {uses.some((m) => m.used) && (
              <p className="text-sm">
                Used by{" "}
                {uses
                  .filter((m) => m.used)
                  .map((m, i) => (
                    <span key={m.id}>
                      {i > 0 && ", "}
                      <Link href={`/admin/labo/${m.id}`} className="font-semibold text-primary underline">
                        {m.title}
                      </Link>
                    </span>
                  ))}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Generate the audio (up to date) first.</p>
        )}
      </Card>

      <Card title="Details and script">
        <AdminForm action={saveDialogueAction}>
          {hidden}
          <div className="grid gap-3 sm:grid-cols-[3fr_1fr]">
            <Input label="Title" name="title" defaultValue={d.title} required />
            <Select label="Level" name="level" defaultValue={d.level} options={[{ value: "", label: "—" }, ...CEFR_LEVELS.map((l) => ({ value: l, label: l }))]} />
          </div>
          <TextArea label="Situation (French)" name="situation" rows={2} defaultValue={d.situation} hint="Used as the « mise en situation » of a listening activity made from this dialogue." />
          <TextArea label="Script" name="lines" rows={Math.min(20, Math.max(6, d.lines.length + 2))} defaultValue={linesText(d.lines.map((l) => ({ speaker: l.speaker ?? "", text: l.text ?? "" })))} hint="One line per turn: « Name: what they say ». Spelt letters (« F-A-D-I ») are read one by one. A new name starts without a voice." />
          <div>
            <Submit variant="secondary">Save</Submit>
          </div>
        </AdminForm>
      </Card>

      <AdminForm action={deleteDialogueAction}>
        {hidden}
        <Submit variant="danger" confirm="Delete this dialogue? Activities already using its audio keep it.">
          <Trash2 className="size-4" aria-hidden /> Delete the dialogue
        </Submit>
      </AdminForm>
    </div>
  );
}

export default function Page(props: { params: Promise<{ dialogueId: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DialoguePage params={props.params} />
    </Suspense>
  );
}
