import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { AudioLines, Wand2 } from "lucide-react";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { conversationEngine } from "@/lib/ai";
import { characters, getScript, matchesFor, trackHash } from "@/lib/studio/audio-scripts";
import { contentMediaUrl } from "@/lib/media";
import { AdminForm, Submit } from "@/components/admin/forms";
import { Card, PageHeader, Pill, Select, TextArea } from "@/components/admin/ui";
import { PageSkeleton } from "@/components/learn/ui";
import { AutoRefresh } from "@/components/admin/studio/book-import-form";
import { ScriptsImportForm } from "@/components/admin/studio/scripts-import-form";
import { generateAllAction, generateTrackAction, saveTrackAction, saveVoicesAction, useTrackAction } from "../actions";
import { usd } from "../../livre/status";

export const metadata: Metadata = { title: "Audio scripts" };

const fmtS = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function EngineChoice() {
  return (
    <Select
      label="How"
      name="engine"
      defaultValue="dialogue"
      options={[
        { value: "dialogue", label: "As a dialogue (ElevenLabs Text to Dialogue)" },
        { value: "lines", label: "Line by line (plain voices, exact timings)" },
      ]}
    />
  );
}

async function ScriptPage({ params }: { params: Promise<{ scriptId: string }> }) {
  await connection();
  const { scriptId } = await params;
  const me = await requireStaff(`/admin/studio/audio/${scriptId}`);
  if (!can.useStudio(actorOf(me))) redirect("/admin");
  const d = await getScript(scriptId);
  if (!d) notFound();
  const [voices, matches, urls] = await Promise.all([
    (conversationEngine()?.listVoices() ?? Promise.resolve([])).catch(() => []),
    matchesFor(d),
    Promise.all(d.tracks.map((t) => (t.mediaId ? contentMediaUrl(String(t.mediaId)) : Promise.resolve(null)))),
  ]);
  const people = characters(d);
  const voiceOf = (n: string) => d.voices.find((v) => v.name === n);
  const queued = d.tracks.some((t) => t.status === "queued");
  const done = d.tracks.filter((t) => t.mediaId && t.audioHash === trackHash(t, d.voices)).length;
  const hidden = <input type="hidden" name="scriptId" value={String(d._id)} />;
  const chapters = [...new Set(d.tracks.map((t) => t.chapterNo))];

  return (
    <div className="grid max-w-5xl gap-5">
      {queued && <AutoRefresh />}
      <PageHeader back={{ href: "/admin/studio/audio", label: "Audio scripts" }} title={d.bookTitle} subtitle={`${d.tracks.length} tracks · ${done} with up-to-date audio · ElevenLabs cost so far ${usd(d.costMicros ?? 0)}`} />

      <Card title="Add a track" description="One track PDF at a time: a new track is added in its place; a track already here is updated (its audio kept if the script didn't change).">
        <ScriptsImportForm book={d.bookTitle} />
      </Card>

      <Card title="Voices" description="One ElevenLabs voice per character, kept for the whole book. Changing a voice makes the tracks where that character speaks out of date.">
        <AdminForm action={saveVoicesAction}>
          {hidden}
          {voices.length === 0 && <p className="text-sm font-semibold text-coral-dark">No ElevenLabs voices available (ELEVENLABS_API_KEY).</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {people.map((n) => {
              const v = voiceOf(n);
              return (
                <div key={n} className="grid gap-1 rounded-xl border border-border p-3">
                  <input type="hidden" name="character" value={n} />
                  <Select
                    label={`${n} · ${d.tracks.filter((t) => t.lines.some((l) => l.speaker === n)).length} track(s)`}
                    name={`voice_${n}`}
                    defaultValue={v?.voiceId ? `${v.voiceId}|${v.voiceName}` : ""}
                    options={[{ value: "", label: "— choose —" }, ...voices.map((x) => ({ value: `${x.id}|${x.name}`, label: `${x.name}${x.accent ? ` · ${x.accent}` : ""}${x.gender ? ` · ${x.gender}` : ""}` }))]}
                  />
                </div>
              );
            })}
          </div>
          <div>
            <Submit variant="secondary">Save the voices</Submit>
          </div>
        </AdminForm>
      </Card>

      <Card title="Generate" description="A dialogue sounds like a real conversation (turn-taking, intonation); the line times used for « Listen to this part again » are then measured on the audio. « Line by line » is the plain way: each line read on its own, exact timings. Spelt letters (« F-A-D-I… ») are read one by one.">
        <AdminForm action={generateAllAction}>
          {hidden}
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr] sm:items-end">
            <EngineChoice />
            <Submit>
              <Wand2 className="size-4" aria-hidden /> Generate every track without audio ({d.tracks.length - done})
            </Submit>
          </div>
        </AdminForm>
      </Card>

      {chapters.map((ch) => (
        <Card key={ch} title={`Chapter ${ch} · ${d.tracks.find((t) => t.chapterNo === ch)?.chapterTitle ?? ""}`}>
          <ul className="grid gap-4">
            {d.tracks
              .filter((t) => t.chapterNo === ch)
              .map((t) => {
                const i = d.tracks.indexOf(t);
                const fresh = !!t.mediaId && t.audioHash === trackHash(t, d.voices);
                const match = matches.get(t.no) ?? [];
                const trackHidden = (
                  <>
                    {hidden}
                    <input type="hidden" name="no" value={t.no} />
                  </>
                );
                return (
                  <li key={t.no} className="grid gap-3 rounded-2xl border border-border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <AudioLines className="size-4 text-primary" aria-hidden />
                      <p className="font-heading font-extrabold text-brand-deep">
                        Track {t.no} · {t.title}
                      </p>
                      <span className="text-xs text-muted-foreground">Student&apos;s Book page {t.page || "—"}</span>
                      <span className="ml-auto">
                        {t.status === "queued" ? <Pill tone="blue">Generating…</Pill> : t.status === "failed" ? <Pill tone="red">Failed</Pill> : fresh ? <Pill tone="green">Audio ready · {fmtS(t.durationS)}</Pill> : t.mediaId ? <Pill tone="amber">Out of date</Pill> : <Pill tone="grey">No audio</Pill>}
                      </span>
                    </div>
                    {t.error && <p className="text-sm font-semibold text-destructive">{t.error}</p>}
                    {urls[i] && <audio controls preload="none" src={urls[i]!} className="w-full" />}
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold text-primary">
                        Script · {t.lines.length} lines{t.lineTimes.length ? " · timed" : ""}
                      </summary>
                      <ol className="mt-2 grid gap-1 text-sm">
                        {t.lines.map((l, k) => (
                          <li key={k} className="grid grid-cols-[3rem_7rem_1fr] gap-2">
                            <span className="text-xs text-muted-foreground tabular-nums">{t.lineTimes[k] !== undefined ? fmtS(t.lineTimes[k]) : ""}</span>
                            <strong className="text-brand-deep">{l.speaker}</strong>
                            <span lang="en">{l.text}</span>
                          </li>
                        ))}
                      </ol>
                      <AdminForm action={saveTrackAction} className="mt-3">
                        {trackHidden}
                        <TextArea label="Edit the script" name="lines" rows={Math.min(14, t.lines.length + 2)} defaultValue={t.lines.map((l) => `${l.speaker}: ${l.text}`).join("\n")} hint="One line per turn: « Name: what they say »." />
                        <div>
                          <Submit variant="secondary">Save the script</Submit>
                        </div>
                      </AdminForm>
                    </details>
                    <AdminForm action={generateTrackAction}>
                      {trackHidden}
                      <div className="grid gap-3 sm:grid-cols-[2fr_1fr] sm:items-end">
                        <EngineChoice />
                        <Submit variant={fresh ? "secondary" : "primary"}>{t.mediaId ? "Generate again" : "Generate this track"}</Submit>
                      </div>
                    </AdminForm>
                    {t.mediaId && (
                      <AdminForm action={useTrackAction}>
                        {trackHidden}
                        <div className="grid gap-3 sm:grid-cols-[2fr_1fr] sm:items-end">
                          <Select
                            label="Use in a listening activity (Studio drafts whose script looks like this track)"
                            name="activityId"
                            defaultValue={match[0]?.id ?? ""}
                            options={[{ value: "", label: match.length ? "— choose —" : "No matching listening activity yet" }, ...match.map((m) => ({ value: m.id, label: `${m.title} · ${Math.round(m.score * 100)} % same words${m.status === "ready" ? " · Ready (set it back to draft first)" : ""}${m.used ? " · uses this track" : ""}` }))]}
                          />
                          <Submit variant="secondary" confirm="Replace this activity's script, voices and audio with this track?">
                            Use this track
                          </Submit>
                        </div>
                        {match.filter((m) => m.used).map((m) => (
                          <p key={m.id} className="text-sm">
                            Used by{" "}
                            <Link href={`/admin/labo/${m.id}#studio`} className="font-semibold text-primary underline">
                              {m.title}
                            </Link>
                          </p>
                        ))}
                      </AdminForm>
                    )}
                  </li>
                );
              })}
          </ul>
        </Card>
      ))}
    </div>
  );
}

export default function Page(props: { params: Promise<{ scriptId: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ScriptPage params={props.params} />
    </Suspense>
  );
}
