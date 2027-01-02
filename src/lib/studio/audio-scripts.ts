import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { Activity, AudioScript, type ActivityDoc, type AudioScriptDoc, type ScriptTrack } from "@/models";
import { recordUsage } from "@/lib/ai/metering";
import { ElevenLabsSpeechService, elevenDialogue, elevenTts, isElevenLabsConfigured } from "@/lib/ai/elevenlabs";
import { cleanContent } from "@/lib/lab/content";
import type { ListeningContent } from "@/lib/lab/types";
import { normalizeEnglish } from "@/lib/ai/text";
import { byTrackNo, spokenText, type ParsedTrack } from "./script-pages";
import { transcriptOf } from "./schemas";
import { StudioError, audioSource, join, snapshotActivity, storeMp3 } from "./service";
import type { ScriptLine, StudioInfo, StudioSpeaker } from "./types";

/*
 * A book's listening scripts → audio (owner request 2027-01-01). Staff drop the scripts PDF (read in
 * the browser, `parseScripts`), give each character an ElevenLabs voice once for the whole book, then
 * generate each track: ElevenLabs Text to Dialogue (natural turn-taking, in calls of ≤ 1 800
 * characters joined together) or line by line (plain text-to-speech, the Studio's usual way). Line
 * start times are measured on the audio with ElevenLabs speech-to-text (for « Listen to this part
 * again »). « Use in an activity » puts a track's exact script, voices and audio into a Studio
 * listening activity (e.g. one the book import wrote).
 */

const hash = (x: unknown) => createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 16);
const oid = (id: string, what = "Scripts") => {
  if (!Types.ObjectId.isValid(id)) throw new StudioError(`${what} not found.`);
  return new Types.ObjectId(id);
};

export type Engine = "dialogue" | "lines";
/** Rough ElevenLabs costs (µ$): v3 dialogue characters, Flash TTS characters, speech-to-text seconds. */
const MICROS = { dialogue: 60, lines: 30, sttSecond: 111 };
const CHUNK_CHARS = 1800;

const cleanLines = (lines: unknown): ScriptLine[] =>
  (Array.isArray(lines) ? lines : [])
    .map((l) => ({ speaker: String((l as ScriptLine)?.speaker ?? "").trim().slice(0, 40), text: String((l as ScriptLine)?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 800) }))
    .filter((l) => l.speaker && l.text)
    .slice(0, 80);

/** What a track's audio is made from: its lines and its speakers' voices. */
export function trackHash(t: Pick<ScriptTrack, "lines">, voices: AudioScriptDoc["voices"]): string {
  const names = [...new Set(t.lines.map((l) => l.speaker))];
  return hash([t.lines.map((l) => [l.speaker, l.text]), names.map((n) => voices.find((v) => v.name === n)?.voiceId ?? "")]);
}
export const characters = (d: Pick<AudioScriptDoc, "tracks">) => [...new Set(d.tracks.flatMap((t) => t.lines.map((l) => l.speaker!)))];

/**
 * Saves the tracks read from a PDF. The same book again (same title) updates it: voices kept, and
 * each track's audio kept while its lines are unchanged.
 */
export async function importScripts(input: { bookTitle: string; tracks: ParsedTrack[] }, actorId: string): Promise<string> {
  const bookTitle = String(input.bookTitle ?? "").trim().slice(0, 140);
  if (!bookTitle) throw new StudioError("Give the book's title.");
  const tracks = (Array.isArray(input.tracks) ? input.tracks : [])
    .slice(0, 200)
    .map((t) => ({ no: String(t.no ?? "").slice(0, 12), chapterNo: Math.max(0, Math.round(Number(t.chapterNo) || 0)), chapterTitle: String(t.chapterTitle ?? "").slice(0, 140), page: String(t.page ?? "").slice(0, 12), title: String(t.title ?? "").slice(0, 200), lines: cleanLines(t.lines) }))
    .filter((t) => t.no && t.lines.length);
  if (!tracks.length) throw new StudioError("No track found in this PDF: each one should start with « Track 1.1 · title ».");
  if (new Set(tracks.map((t) => t.no)).size !== tracks.length) throw new StudioError("Two tracks have the same number in this PDF.");
  const old = await AudioScript.findOne({ bookTitle: new RegExp(`^${bookTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") });
  if (!old) {
    const d = await AudioScript.create({ bookTitle, tracks, voices: [], createdBy: new Types.ObjectId(actorId) });
    return String(d._id);
  }
  const keep = (t: (typeof tracks)[number]) => {
    const was = old.tracks.find((x) => x.no === t.no);
    const same = was && hash(was.lines.map((l) => [l.speaker, l.text])) === hash(t.lines.map((l) => [l.speaker, l.text]));
    return same ? { ...t, mediaId: was.mediaId, durationS: was.durationS, lineTimes: was.lineTimes, audioHash: was.audioHash, engine: was.engine, generatedAt: was.generatedAt } : t;
  };
  // Merge (tracks may come one PDF at a time): the tracks sent are added or updated, the others stay.
  const others = old.tracks.filter((x) => !tracks.some((t) => t.no === x.no)).map((x) => x.toObject());
  old.set("tracks", [...others, ...tracks.map(keep)].sort(byTrackNo));
  await old.save();
  return String(old._id);
}

export async function saveVoices(scriptId: string, raw: { name: string; voiceId: string; voiceName: string }[]) {
  const d = await AudioScript.findById(oid(scriptId));
  if (!d) throw new StudioError("Scripts not found.");
  const names = characters(d);
  d.set(
    "voices",
    names.map((name) => {
      const r = raw.find((x) => x.name === name);
      return { name, voiceId: String(r?.voiceId ?? "").replace(/[^\w-]/g, "").slice(0, 64), voiceName: String(r?.voiceName ?? "").slice(0, 100) };
    }),
  );
  await d.save();
}

/** A track's script typed as « Name: text » lines (fixes before generating). */
export async function saveTrackLines(scriptId: string, no: string, text: string) {
  const lines = cleanLines(
    String(text ?? "")
      .split(/\r?\n/)
      .map((l) => l.trim().match(/^([^:]{1,40}):\s*(.+)$/))
      .filter(Boolean)
      .map((m) => ({ speaker: m![1], text: m![2] })),
  );
  if (!lines.length) throw new StudioError("Write the script: one « Name: what they say » line each.");
  const r = await AudioScript.updateOne({ _id: oid(scriptId), "tracks.no": no }, { $set: { "tracks.$.lines": lines } });
  if (!r.matchedCount) throw new StudioError("Track not found.");
}

export type AudioDeps = {
  dialogue?: (inputs: { text: string; voiceId: string }[]) => Promise<Uint8Array>;
  tts?: (voiceId: string, text: string) => Promise<Uint8Array>;
  /** Word start times of an MP3 (speech-to-text); null when unavailable. */
  words?: (mp3: Uint8Array, durationS: number) => Promise<{ text: string; start: number }[] | null>;
};

const realWords: NonNullable<AudioDeps["words"]> = async (data, durationS) => {
  const t = await new ElevenLabsSpeechService().transcribe({ data, mime: "audio/mpeg", durationS });
  return t.words.map((w) => ({ text: w.text, start: w.start }));
};

/** Groups lines into calls of at most `max` characters (a line is never cut). */
export function chunks<T extends { text: string }>(lines: T[], max = CHUNK_CHARS): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let n = 0;
  for (const l of lines) {
    if (cur.length && n + l.text.length > max) {
      out.push(cur);
      cur = [];
      n = 0;
    }
    cur.push(l);
    n += l.text.length;
  }
  if (cur.length) out.push(cur);
  return out;
}

/**
 * Each line's start (seconds) from the words heard: the script's words and the words heard are
 * walked together (same word → matched), so a line starts at its first matched word; lines nothing
 * matched take the previous line's start. Null when too little matched to trust.
 */
export function alignLines(lines: { text: string }[], heard: { text: string; start: number }[]): number[] | null {
  const norm = (s: string) => normalizeEnglish(s).split(" ").filter(Boolean);
  const h = heard.flatMap((w) => norm(w.text).map((t) => ({ t, start: w.start })));
  if (!h.length) return null;
  let at = 0;
  let matched = 0;
  let total = 0;
  const times: number[] = [];
  for (const l of lines) {
    let first: number | null = null;
    for (const word of norm(l.text)) {
      total++;
      // Look a little ahead for the same word (the recogniser drops or merges some).
      const k = h.slice(at, at + 8).findIndex((x) => x.t === word);
      if (k < 0) continue;
      first ??= h[at + k].start;
      at += k + 1;
      matched++;
    }
    times.push(first ?? times.at(-1) ?? 0);
  }
  for (let i = 1; i < times.length; i++) times[i] = Math.max(times[i], times[i - 1]);
  return total && matched / total >= 0.5 ? times.map((t) => Math.round(t * 10) / 10) : null;
}

/**
 * Makes the audio of a script with each speaker's voice (shared by book tracks and Lab dialogues):
 * ElevenLabs Text to Dialogue (calls of ≤ 1 800 characters joined, line starts measured with
 * speech-to-text) or line by line (exact starts from the bytes). Stored as a Media « model-audio ».
 */
export async function renderScript(lines: ScriptLine[], voiceOf: (name: string) => string, actorId: string, engine: Engine = "dialogue", deps: AudioDeps = {}) {
  const missing = [...new Set(lines.map((l) => l.speaker))].filter((n) => !voiceOf(n));
  if (missing.length) throw new StudioError(`Choose a voice for ${missing.join(", ")} first.`);
  if (!lines.length) throw new StudioError("Write the script first.");
  if (!deps.dialogue && !deps.tts && !isElevenLabsConfigured()) throw new StudioError("ElevenLabs isn't configured (ELEVENLABS_API_KEY).");
  const dialogue = deps.dialogue ?? elevenDialogue;
  const tts = deps.tts ?? (async (v: string, text: string) => (await elevenTts(v, text)).data);
  const inputs = lines.map((l) => ({ text: spokenText(l.text), voiceId: voiceOf(l.speaker) }));
  const chars = inputs.reduce((n, i) => n + i.text.length, 0);
  let data: Uint8Array;
  let lineTimes: number[] = [];
  try {
    if (engine === "dialogue") {
      const parts: Uint8Array[] = [];
      for (const c of chunks(inputs)) parts.push(await dialogue(c));
      data = join(parts);
    } else {
      // Line by line: each start is known from the bytes (64 kbit/s = 8 000 bytes a second).
      const parts: Uint8Array[] = [];
      let bytes = 0;
      for (const i of inputs) {
        lineTimes.push(Math.round((bytes / 8000) * 10) / 10);
        const p = await tts(i.voiceId, i.text);
        parts.push(p);
        bytes += p.length;
      }
      data = join(parts);
    }
  } catch (e) {
    console.error("[scripts] audio", e);
    throw new AudioFailed(engine === "dialogue" ? "ElevenLabs didn't make the dialogue (your plan may not include Text to Dialogue): try again, or « Line by line »." : "ElevenLabs didn't answer: try again in a moment.");
  }
  const { mediaId, durationS } = await storeMp3(actorId, data);
  let sttSeconds = 0;
  if (engine === "dialogue") {
    const heard = await (deps.words ?? (deps.dialogue ? async () => null : realWords))(data, durationS).catch((e) => (console.error("[scripts] timings", e), null));
    if (heard) sttSeconds = durationS;
    lineTimes = (heard && alignLines(inputs, heard)) ?? [];
  }
  const costMicros = Math.round(chars * MICROS[engine] + sttSeconds * MICROS.sttSecond);
  await recordUsage(actorId, { kind: "tts", feature: "studio_audio", provider: engine === "dialogue" ? "elevenlabs:dialogue" : "elevenlabs", costMicros }).catch(() => {});
  return { mediaId, durationS, lineTimes, costMicros };
}
/** The provider failed (the caller may mark its item « failed »). */
export class AudioFailed extends StudioError {}

/** Generates one track's audio with its characters' voices. */
export async function generateTrack(scriptId: string, no: string, actorId: string, engine: Engine = "dialogue", deps: AudioDeps = {}) {
  const d = await AudioScript.findById(oid(scriptId)).lean<AudioScriptDoc>();
  const t = d?.tracks.find((x) => x.no === no);
  if (!d || !t) throw new StudioError("Track not found.");
  const voiceOf = (name: string) => d.voices.find((v) => v.name === name)?.voiceId ?? "";
  let r: Awaited<ReturnType<typeof renderScript>>;
  try {
    r = await renderScript(t.lines.map((l) => ({ speaker: l.speaker!, text: l.text! })), voiceOf, actorId, engine, deps);
  } catch (e) {
    if (e instanceof AudioFailed) await AudioScript.updateOne({ _id: d._id, "tracks.no": no }, { $set: { "tracks.$.status": "failed", "tracks.$.error": "ElevenLabs didn't make the audio: try again, or line by line." } });
    throw e;
  }
  await AudioScript.updateOne(
    { _id: d._id, "tracks.no": no },
    { $set: { "tracks.$.mediaId": new Types.ObjectId(r.mediaId), "tracks.$.durationS": r.durationS, "tracks.$.lineTimes": r.lineTimes, "tracks.$.audioHash": trackHash(t, d.voices), "tracks.$.engine": engine, "tracks.$.status": "idle", "tracks.$.error": "", "tracks.$.generatedAt": new Date() } },
  );
  await AudioScript.updateOne({ _id: d._id }, { $inc: { costMicros: r.costMicros } });
  return { mediaId: r.mediaId, durationS: r.durationS };
}

/** Marks the tracks to generate (all without up-to-date audio, or the given ones); `generateQueued` does them. */
export async function queueTracks(scriptId: string, only?: string[]): Promise<number> {
  const d = await AudioScript.findById(oid(scriptId)).lean<AudioScriptDoc>();
  if (!d) throw new StudioError("Scripts not found.");
  const todo = d.tracks.filter((t) => (only ? only.includes(t.no) : !t.mediaId || t.audioHash !== trackHash(t, d.voices)));
  const missing = [...new Set(todo.flatMap((t) => t.lines.map((l) => l.speaker!)))].filter((n) => !d.voices.find((v) => v.name === n)?.voiceId);
  if (missing.length) throw new StudioError(`Choose a voice for ${missing.join(", ")} first.`);
  for (const t of todo) await AudioScript.updateOne({ _id: d._id, "tracks.no": t.no }, { $set: { "tracks.$.status": "queued", "tracks.$.error": "" } });
  return todo.length;
}

/** Generates the queued tracks one after another (run in the background). */
export async function generateQueued(scriptId: string, actorId: string, engine: Engine, deps: AudioDeps = {}) {
  for (;;) {
    const d = await AudioScript.findById(oid(scriptId)).lean<AudioScriptDoc>();
    const t = d?.tracks.find((x) => x.status === "queued");
    if (!t) return;
    await generateTrack(scriptId, t.no, actorId, engine, deps).catch(() => {});
    // A failure leaves the track « failed »: never loop on it.
    await AudioScript.updateOne({ _id: oid(scriptId), tracks: { $elemMatch: { no: t.no, status: "queued" } } }, { $set: { "tracks.$.status": "failed" } });
  }
}

// ── Use in a listening activity ────────────────────────────────────────────

type Listening = Pick<ActivityDoc, "_id" | "title" | "status" | "tags" | "studio" | "content">;
const words = (s: string) => new Set(normalizeEnglish(s).split(" ").filter((w) => w.length > 2));

/** Share of the track's words found in the activity's script or transcript (0–1). */
export function overlap(track: Pick<ScriptTrack, "lines">, a: Pick<Listening, "studio" | "content">): number {
  const mine = words(track.lines.map((l) => l.text).join(" "));
  const st = a.studio as StudioInfo | null;
  const theirs = words(st?.script?.length ? st.script.map((l) => l.text).join(" ") : ((a.content as ListeningContent)?.transcript ?? ""));
  if (!mine.size) return 0;
  let n = 0;
  for (const w of mine) if (theirs.has(w)) n++;
  return n / mine.size;
}

/** Studio listening activities, best match first for each track (≥ 40 % of its words). */
export async function matchesFor(d: Pick<AudioScriptDoc, "tracks">) {
  const acts = await Activity.find({ type: "listen_choose", studio: { $ne: null } }).sort({ updatedAt: -1 }).limit(500).select("title status tags studio content").lean<Listening[]>();
  return new Map(
    d.tracks.map((t) => [
      t.no,
      acts
        .map((a) => ({ id: String(a._id), title: a.title, status: a.status, used: (a.studio as StudioInfo | null)?.audioTrack === `${t.no}`, score: overlap(t, a) }))
        .filter((m) => m.score >= 0.4)
        .sort((x, y) => y.score - x.score)
        .slice(0, 5),
    ]),
  );
}

/**
 * Puts a script with its audio into a Studio listening activity (book tracks and Lab dialogues): the
 * exact script, its voices, the audio, the timed transcript; each question keeps its replay time when
 * the script has as many lines as before (else staff set them). Drafts only (a « Ready » activity is live).
 */
export async function applyScript(activityId: string, src: { script: ScriptLine[]; voiceOf: (name: string) => { voiceId: string; voiceName: string } | undefined; mediaId: string; durationS: number; lineTimes: number[]; tag: string; label: string }, actorId: string) {
  const a = await Activity.findById(oid(activityId, "Activity"));
  if (!a || a.type !== "listen_choose") throw new StudioError("Choose a listening activity.");
  if (a.status === "ready") throw new StudioError("This activity is « Ready » (live): set it back to draft in the Lab first.");
  const st = (a.get("studio") ?? null) as StudioInfo | null;
  if (!st) throw new StudioError("Only Content Studio listening activities can take this audio.");
  await snapshotActivity(a.toObject() as ActivityDoc, src.label, actorId);
  const script = src.script;
  const speakers: StudioSpeaker[] = [...new Set(script.map((l) => l.speaker))].map((name) => {
    const was = st.speakers.find((s) => s.name === name);
    const v = src.voiceOf(name);
    return { name, role: was?.role ?? "", accent: was?.accent ?? "other", gender: was?.gender ?? "", voiceId: v?.voiceId ?? "", voiceName: v?.voiceName ?? "" };
  });
  const times = src.lineTimes.length === script.length ? src.lineTimes : undefined;
  const sameShape = st.script.length === script.length;
  const c = a.content as ListeningContent;
  a.content = cleanContent("listen_choose", {
    ...c,
    audioMediaId: src.mediaId,
    audioDurationS: src.durationS,
    transcript: transcriptOf(script, times),
    questions: c.questions.map((q, i) => ({ ...q, startS: times && sameShape && st.questionLines[i] !== undefined ? (times[st.questionLines[i]] ?? null) : null })),
  });
  const next: StudioInfo = { ...st, script, speakers, questionLines: sameShape ? st.questionLines : [], lineTimes: times ?? [], audioTrack: src.tag };
  a.set("studio", { ...next, audioHash: audioSource("listen_choose", a.content, next) });
  a.markModified("content");
  a.markModified("studio");
  a.updatedBy = new Types.ObjectId(actorId);
  await a.save();
}

/** « Use this track »: a book track into a Studio listening activity (see `applyScript`). */
export async function useTrack(scriptId: string, no: string, activityId: string, actorId: string) {
  const d = await AudioScript.findById(oid(scriptId)).lean<AudioScriptDoc>();
  const t = d?.tracks.find((x) => x.no === no);
  if (!d || !t) throw new StudioError("Track not found.");
  if (!t.mediaId) throw new StudioError("Generate the track's audio first.");
  const script: ScriptLine[] = t.lines.map((l) => ({ speaker: l.speaker!, text: l.text! }));
  await applyScript(activityId, { script, voiceOf: (n) => d.voices.find((x) => x.name === n) as { voiceId: string; voiceName: string } | undefined, mediaId: String(t.mediaId), durationS: t.durationS, lineTimes: t.lineTimes, tag: `${no}`, label: `Before using track ${no}` }, actorId);
}

export const listScripts = () => AudioScript.find().sort({ updatedAt: -1 }).select("bookTitle tracks.no tracks.mediaId costMicros updatedAt").lean();
export const getScript = (id: string) => (Types.ObjectId.isValid(id) ? AudioScript.findById(id).lean<AudioScriptDoc>() : Promise.resolve(null));
