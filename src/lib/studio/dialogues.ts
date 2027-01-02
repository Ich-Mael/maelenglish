import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { Activity, Dialogue, type DialogueDoc } from "@/models";
import { cleanContent } from "@/lib/lab/content";
import { CEFR_LEVELS, cleanMeta } from "@/lib/lab/meta";
import { COUNTRY_NAME, SETTINGS, SETTING_LABEL, VARIETIES, VARIETY_LABEL, charterText, type Setting } from "./charter";
import { studioAi } from "./ai";
import { dialogueRequest, type DialogueRequest } from "./dialogue-prompts";
import { PROMPT_VERSION } from "./prompts";
import { transcriptOf } from "./schemas";
import { StudioError, assertUnderLimit, audioSource, chooseSetting, currentCharter, logRun } from "./service";
import { applyScript, overlap, renderScript, type AudioDeps, type Engine } from "./audio-scripts";
import { ACCENTS, type ScriptLine, type SpeakerAccent, type StudioInfo, type StudioSpeaker } from "./types";

/*
 * Lab dialogues (owner request 2027-01-01): a standalone dialogue, not tied to a book. Staff write it
 * (« Name: what they say » lines) or the AI writes it from a topic and a level (the Studio's rules and
 * context charter, counted in the Studio's daily limit), give each character an ElevenLabs voice,
 * generate the audio as a real conversation (same engine as Audio scripts: Text to Dialogue or line
 * by line, line starts measured), then use it in a Studio listening activity — an existing draft or a
 * new one made from it. Framework-free (tests/studio-dialogues.test.ts); permissions in the actions.
 */

const hash = (x: unknown) => createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 16);
const oid = (id: string) => {
  if (!Types.ObjectId.isValid(id)) throw new StudioError("Dialogue not found.");
  return new Types.ObjectId(id);
};
const s = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const levelOf = (v: unknown) => {
  const l = s(v, 4).toUpperCase();
  return (CEFR_LEVELS as readonly string[]).includes(l) ? l : "";
};
const accentOf = (v: unknown): SpeakerAccent => (ACCENTS.includes(v as SpeakerAccent) ? (v as SpeakerAccent) : "other");
const genderOf = (v: unknown): StudioSpeaker["gender"] => (v === "female" || v === "male" ? v : "");

export const MAX_LINES = 60;

/** « Name: what they say », one turn a line (blank lines and lines without « : » ignored). */
export function parseLines(text: string): ScriptLine[] {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim().match(/^([^:]{1,40}):\s*(.+)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ speaker: s(m[1], 40), text: s(m[2], 800) }))
    .filter((l) => l.speaker && l.text)
    .slice(0, MAX_LINES);
}
export const linesText = (lines: ScriptLine[]) => lines.map((l) => `${l.speaker}: ${l.text}`).join("\n");

/** The speakers of these lines, in order of appearance, keeping what was known about each (voice, accent…). */
function speakersFor(lines: ScriptLine[], known: Partial<StudioSpeaker>[]): StudioSpeaker[] {
  return [...new Set(lines.map((l) => l.speaker))].map((name) => {
    const k = known.find((x) => x.name === name);
    return { name, role: s(k?.role, 80), accent: accentOf(k?.accent), gender: genderOf(k?.gender), voiceId: s(k?.voiceId, 64).replace(/[^\w-]/g, ""), voiceName: s(k?.voiceName, 100) };
  });
}

type D = Pick<DialogueDoc, "lines" | "speakers">;
const linesOf = (d: D): ScriptLine[] => d.lines.map((l) => ({ speaker: l.speaker ?? "", text: l.text ?? "" }));
/** What the audio is made from: the lines and each speaker's voice (changed since = out of date). */
export const dialogueHash = (d: D) => hash([linesOf(d).map((l) => [l.speaker, l.text]), d.speakers.map((x) => [x.name, x.voiceId])]);
export const audioFresh = (d: D & Pick<DialogueDoc, "mediaId" | "audioHash">) => !!d.mediaId && d.audioHash === dialogueHash(d);

export const listDialogues = () => Dialogue.find().sort({ updatedAt: -1 }).limit(300).select("title level lines speakers mediaId audioHash durationS updatedAt").lean<DialogueDoc[]>();
export const getDialogue = (id: string) => (Types.ObjectId.isValid(id) ? Dialogue.findById(id).lean<DialogueDoc>() : Promise.resolve(null));

/** « Write it myself »: a title and the lines (the lines may come later). */
export async function createDialogue(raw: { title?: unknown; level?: unknown; situation?: unknown; lines?: unknown }, actorId: string): Promise<string> {
  const title = s(raw.title, 140);
  if (!title) throw new StudioError("Give the dialogue a title.");
  const lines = parseLines(String(raw.lines ?? ""));
  const d = await Dialogue.create({ title, level: levelOf(raw.level), situation: s(raw.situation, 1000), lines, speakers: speakersFor(lines, []), createdBy: actorId, updatedBy: actorId });
  return String(d._id);
}

export function cleanRequest(raw: Partial<Record<keyof DialogueRequest, unknown>>): DialogueRequest {
  const topic = s(raw.topic, 400);
  if (!topic) throw new StudioError("Say what the dialogue is about.");
  const n = (v: unknown, min: number, max: number, dflt: number) => Math.min(max, Math.max(min, Math.round(Number(v)) || dflt));
  return {
    topic,
    level: levelOf(raw.level) || "B1",
    speakers: n(raw.speakers, 2, 4, 2),
    turns: n(raw.turns, 4, 30, 10),
    setting: SETTINGS.includes(raw.setting as Setting) ? String(raw.setting) : "",
    country: COUNTRY_NAME[s(raw.country, 4).toUpperCase()] ? s(raw.country, 4).toUpperCase() : "",
    city: s(raw.city, 60),
    variety: VARIETIES.includes(raw.variety as (typeof VARIETIES)[number]) ? String(raw.variety) : "",
    characters: s(raw.characters, 300),
  };
}

/** « Write it with the AI »: the Studio writes it from a topic, a level and the charter (one Studio AI run). */
export async function writeDialogue(raw: Partial<Record<keyof DialogueRequest, unknown>>, actorId: string, now = new Date()): Promise<string> {
  const p = cleanRequest(raw);
  await assertUnderLimit(now);
  const { version, charter } = await currentCharter();
  const setting = (p.setting as Setting) || (await chooseSetting(p.level, charter));
  const request = dialogueRequest({
    ...p,
    setting: `${setting} (${SETTING_LABEL[setting]})`,
    country: p.country ? COUNTRY_NAME[p.country] : "",
    variety: p.variety ? VARIETY_LABEL[p.variety as (typeof VARIETIES)[number]] : "",
  });
  let out;
  try {
    const r = await studioAi().dialogue({ charter: charterText(charter), request, params: p });
    out = r.out;
    await logRun({ kind: "dialogue", activityId: null, userId: actorId, charterVersion: version, input: p, calls: [r.call] }, now);
    const lines = out.lines.map((l) => ({ speaker: s(l.speaker, 40), text: s(l.text, 800) })).filter((l) => l.speaker && l.text).slice(0, MAX_LINES);
    if (!lines.length) throw new StudioError("The AI's dialogue was empty: try again.");
    const d = await Dialogue.create({
      title: s(out.title, 140) || p.topic.slice(0, 140),
      level: p.level,
      situation: s(out.situationFr, 1000),
      topic: p.topic,
      lines,
      speakers: speakersFor(lines, out.speakers),
      costMicros: r.call.costMicros,
      createdBy: actorId,
      updatedBy: actorId,
    });
    return String(d._id);
  } catch (e) {
    if (!out) await logRun({ kind: "dialogue", activityId: null, userId: actorId, charterVersion: version, input: p, calls: [], ok: false, error: (e as Error).message }, now).catch(() => {});
    throw e instanceof StudioError ? e : new StudioError((e as Error).message || "The AI couldn't write the dialogue: try again.");
  }
}

/** Title, level, situation and the script (a speaker renamed or added starts without a voice). */
export async function saveDialogue(id: string, raw: { title?: unknown; level?: unknown; situation?: unknown; lines?: unknown }, actorId: string) {
  const d = await Dialogue.findById(oid(id));
  if (!d) throw new StudioError("Dialogue not found.");
  const title = s(raw.title, 140);
  if (!title) throw new StudioError("Give the dialogue a title.");
  const lines = parseLines(String(raw.lines ?? ""));
  if (!lines.length) throw new StudioError("Write the script: one « Name: what they say » line each.");
  d.set({ title, level: levelOf(raw.level), situation: s(raw.situation, 1000), lines, speakers: speakersFor(lines, d.toObject().speakers as StudioSpeaker[]), updatedBy: actorId });
  await d.save();
}

export async function saveSpeakers(id: string, raw: { name: string; accent?: string; voiceId?: string; voiceName?: string }[]) {
  const d = await Dialogue.findById(oid(id));
  if (!d) throw new StudioError("Dialogue not found.");
  const speakers = (d.toObject().speakers as StudioSpeaker[]).map((x) => {
    const r = raw.find((y) => y.name === x.name);
    return r ? { ...x, accent: r.accent ? accentOf(r.accent) : x.accent, voiceId: s(r.voiceId, 64).replace(/[^\w-]/g, ""), voiceName: s(r.voiceName, 100) } : x;
  });
  d.set("speakers", speakers);
  await d.save();
}

/** The audio, with each speaker's voice (ElevenLabs: as a dialogue, or line by line). */
export async function generateDialogueAudio(id: string, actorId: string, engine: Engine = "dialogue", deps: AudioDeps = {}) {
  const d = await Dialogue.findById(oid(id)).lean<DialogueDoc>();
  if (!d) throw new StudioError("Dialogue not found.");
  const voiceOf = (name: string) => d.speakers.find((x) => x.name === name)?.voiceId ?? "";
  const r = await renderScript(linesOf(d), voiceOf, actorId, engine, deps);
  await Dialogue.updateOne({ _id: d._id }, { $set: { mediaId: new Types.ObjectId(r.mediaId), durationS: r.durationS, lineTimes: r.lineTimes, audioHash: dialogueHash(d), engine, generatedAt: new Date() }, $inc: { costMicros: r.costMicros } });
  return r;
}

const tagOf = (id: unknown) => `dialogue:${id}`;

/** Studio listening activities that use this dialogue, or whose script looks like it (≥ 40 % same words). */
export async function listeningsFor(d: Pick<DialogueDoc, "_id" | "lines">) {
  const acts = await Activity.find({ type: "listen_choose", studio: { $ne: null } }).sort({ updatedAt: -1 }).limit(500).select("title status studio content").lean();
  const track = { lines: d.lines };
  return acts
    .map((a) => ({ id: String(a._id), title: a.title, status: a.status, used: (a.studio as StudioInfo | null)?.audioTrack === tagOf(d._id), score: overlap(track, a) }))
    .filter((m) => m.used || m.score >= 0.4)
    .sort((x, y) => Number(y.used) - Number(x.used) || y.score - x.score)
    .slice(0, 8);
}

async function withAudio(id: string) {
  const d = await Dialogue.findById(oid(id)).lean<DialogueDoc>();
  if (!d) throw new StudioError("Dialogue not found.");
  if (!d.mediaId) throw new StudioError("Generate the dialogue's audio first.");
  if (!audioFresh(d)) throw new StudioError("The audio is out of date (the script or a voice changed): generate it again first.");
  return d;
}

/** Puts the dialogue (script, voices, audio, timed transcript) into an existing Studio listening draft. */
export async function useInListening(id: string, activityId: string, actorId: string) {
  const d = await withAudio(id);
  await applyScript(
    activityId,
    { script: linesOf(d), voiceOf: (n) => d.speakers.find((x) => x.name === n) as { voiceId: string; voiceName: string } | undefined, mediaId: String(d.mediaId), durationS: d.durationS, lineTimes: d.lineTimes, tag: tagOf(d._id), label: `Before using the dialogue « ${d.title} »` },
    actorId,
  );
}

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * A new Studio listening draft made from the dialogue: its audio, situation and timed transcript, no
 * questions yet (staff write them in the Lab, or ask « Edit with the AI » to write them).
 */
export async function newListening(id: string, actorId: string): Promise<string> {
  const d = await withAudio(id);
  const script = linesOf(d);
  const times = d.lineTimes.length === script.length ? d.lineTimes : undefined;
  const content = cleanContent("listen_choose", {
    audioMediaId: String(d.mediaId),
    audioDurationS: d.durationS,
    context: d.situation ? `<p>${escapeHtml(d.situation)}</p>` : "",
    transcript: transcriptOf(script, times),
    maxPlays: 0,
    questions: [],
  });
  const speakers = d.speakers as StudioSpeaker[];
  const studio: StudioInfo = {
    charterVersion: 0,
    promptVersion: PROMPT_VERSION,
    generatedAt: new Date().toISOString(),
    generatedBy: actorId,
    params: null,
    speakers,
    script,
    questionLines: [],
    lineTimes: times ?? [],
    audioHash: "",
    checks: null,
    ignored: [],
    audioTrack: tagOf(d._id),
  };
  studio.audioHash = audioSource("listen_choose", content, studio);
  const a = await Activity.create({
    type: "listen_choose",
    title: d.title,
    ...cleanMeta({ level: d.level, skills: ["listening"], durationMin: Math.max(3, Math.ceil(d.durationS / 60) + 3) }),
    tags: ["studio", "dialogue"],
    status: "draft",
    content,
    context: { setting: "", country: "", city: "", variety: "", topic: d.topic || d.title },
    studio,
    createdBy: actorId,
    updatedBy: actorId,
  });
  return String(a._id);
}

/** Deleted with nothing else: activities already using its audio keep it. */
export async function deleteDialogue(id: string) {
  await Dialogue.deleteOne({ _id: oid(id) });
}
