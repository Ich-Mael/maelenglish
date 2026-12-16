import { Types } from "mongoose";
import { Activity, AppSettings, Media, PlacementAudio } from "@/models";
import { elevenTts, isElevenLabsConfigured } from "@/lib/ai/elevenlabs";
import { recordUsage } from "@/lib/ai/metering";
import { storageKey, visibilityFor } from "@/lib/media-rules";
import { deleteObject, putObject, signedReadUrl } from "@/lib/storage";
import { BANK_VERSION, FORMS, FORM_IDS, PRON, SOUND_CHECK, SPEAKERS, audioKeys, clipAudioKey, formOf, missingAudio, repeatKey, type AudioInfo, type FormId, type SpeakerId } from "./bank";

/*
 * Placement test settings and audio (Admin → Placement test). The listening clips and the
 * pronunciation items are read by ElevenLabs voices chosen per speaker (Team Ish: Stacy, Anisha,
 * Maël; guests), generated once by staff and stored as ordinary Media « model-audio »; P05 / P06
 * (a correct and a wrong pronunciation) are recorded by a person and uploaded. Framework-free.
 */

export class PlacementAdminError extends Error {}

export type Voice = { id: string; name: string };
/** Premade ElevenLabs voices, changed in Admin → Placement test → Audio. */
export const DEFAULT_VOICES: Record<SpeakerId, Voice> = {
  narrator: { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica" },
  stacy: { id: "EXAVITQu4vr4xnAvoFlv", name: "Sarah" },
  anisha: { id: "XrExE9yKIg1WjnnlVkGX", name: "Matilda" },
  mael: { id: "nPczCjzI2devNBz1zQrb", name: "Brian" },
  boateng: { id: "pFZP5JQG7iQjIQuC4Bku", name: "Lily" },
  mariam: { id: "Xb7hH8MSUJpSbSDYk0k2", name: "Alice" },
  mark: { id: "JBFqnCBsd6RMkjVDRZzb", name: "George" },
};

export type PlacementSettings = { activityId: string | null; partnerName: string; voices: Record<SpeakerId, Voice>; bookingUrl: string };

export async function placementSettings(): Promise<PlacementSettings> {
  const s = await AppSettings.findOne({ key: "global" }).select("placement").lean();
  const p = s?.placement;
  const saved = (p?.voices ?? {}) as Record<string, Partial<Voice>>;
  const voices = Object.fromEntries(
    (Object.keys(SPEAKERS) as SpeakerId[]).map((k) => [k, saved[k]?.id ? { id: String(saved[k]!.id), name: String(saved[k]!.name ?? "") } : DEFAULT_VOICES[k]]),
  ) as Record<SpeakerId, Voice>;
  return { activityId: p?.activityId ? String(p.activityId) : null, partnerName: p?.partnerName || "Anisha", voices, bookingUrl: p?.bookingUrl ?? "" };
}

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export async function savePlacementSettings(raw: { activityId?: unknown; partnerName?: unknown; voices?: unknown; bookingUrl?: unknown }) {
  const set: Record<string, unknown> = {};
  if (raw.activityId !== undefined) {
    const id = clip(raw.activityId, 40);
    if (id) {
      if (!Types.ObjectId.isValid(id)) throw new PlacementAdminError("Pick a role-play.");
      const a = await Activity.findById(id).select("type").lean();
      if (a?.type !== "role_play") throw new PlacementAdminError("Pick an AI role-play from the Lab.");
    }
    set["placement.activityId"] = id ? new Types.ObjectId(id) : null;
  }
  if (raw.partnerName !== undefined) set["placement.partnerName"] = clip(raw.partnerName, 40) || "Anisha";
  if (raw.bookingUrl !== undefined) {
    const url = clip(raw.bookingUrl, 300);
    if (url && !/^https:\/\/\S+$/.test(url)) throw new PlacementAdminError("The booking link must start with https://");
    set["placement.bookingUrl"] = url;
  }
  if (raw.voices !== undefined) {
    const v = (raw.voices && typeof raw.voices === "object" ? raw.voices : {}) as Record<string, { id?: unknown; name?: unknown }>;
    set["placement.voices"] = Object.fromEntries(
      (Object.keys(SPEAKERS) as SpeakerId[]).filter((k) => clip(v[k]?.id, 64)).map((k) => [k, { id: clip(v[k]?.id, 64), name: clip(v[k]?.name, 60) }]),
    );
  }
  await AppSettings.updateOne({ key: "global" }, { $set: set }, { upsert: true });
}

/** Durations of the current bank's audio files (key → seconds). */
export async function audioInfo(): Promise<AudioInfo> {
  const rows = await PlacementAudio.find({ bankVersion: BANK_VERSION }).select("key durationS").lean();
  return Object.fromEntries(rows.map((r) => [r.key, r.durationS]));
}

/**
 * The test can run: every required audio of the general version exists (sound check, clips, P01–P04).
 * `forms`: the level versions people can choose (each needs its own clips; the general one first).
 */
export async function placementReady(): Promise<{ ready: boolean; missing: string[]; forms: FormId[]; missingByForm: Record<FormId, string[]> }> {
  const audio = await audioInfo();
  const missingByForm = Object.fromEntries(FORM_IDS.map((f) => [f, missingAudio(audio, formOf(f))])) as Record<FormId, string[]>;
  const missing = missingByForm.general;
  return { ready: !missing.length, missing, forms: missing.length ? [] : FORM_IDS.filter((f) => !missingByForm[f].length), missingByForm };
}

/** Public URL of one audio (the route redirects to a fresh signed URL). */
export const audioPath = (key: string) => `/api/placement/audio/${encodeURIComponent(key)}`;

export async function audioSignedUrl(key: string): Promise<string | null> {
  if (!audioKeys().some((k) => k.key === key)) return null;
  const row = await PlacementAudio.findOne({ key, bankVersion: BANK_VERSION }).select("storageKey").lean();
  return row ? signedReadUrl(row.storageKey) : null;
}

/** What a key's audio says (speaker by speaker), for generation. */
function scriptOf(key: string): { speaker: SpeakerId; text: string; speed: number }[] | null {
  if (key === SOUND_CHECK.key) return [{ speaker: SOUND_CHECK.speaker, text: SOUND_CHECK.text, speed: 1 }];
  const c = Object.values(FORMS()).flatMap((f) => f.clips).find((x) => clipAudioKey(x) === key);
  if (c) return c.lines.map((l) => ({ ...l, speed: c.speed }));
  // Listen and repeat: Anisha of Team Ish, a little slower than natural speech.
  const r = Object.values(FORMS()).flatMap((f) => f.repeat).find((x) => repeatKey(x.id) === key);
  if (r) return [{ speaker: "anisha", text: r.text, speed: 0.9 }];
  const p = PRON.find((x) => x.id === key && x.kind === "single");
  if (p) return [{ speaker: "narrator", text: p.script, speed: 0.95 }];
  return null;
}

/** ElevenLabs Flash ≈ $0.00003 a character. */
const MICROS_PER_CHAR = 30;

async function store(staffId: string, key: string, data: Uint8Array, mime: string, durationS: number, source: "tts" | "upload", voices: Record<string, string> | null, mediaId?: Types.ObjectId, existingKey?: string) {
  let _id = mediaId;
  let sKey = existingKey;
  if (!_id) {
    _id = new Types.ObjectId();
    sKey = storageKey("model-audio", String(_id), mime === "audio/mpeg" ? "mp3" : "bin");
    await putObject(sKey, data, mime);
    await Media.create({ _id, ownerId: new Types.ObjectId(staffId), kind: "model-audio", key: sKey, mime, size: data.length, durationS, status: "ready", visibility: visibilityFor("model-audio") });
  }
  const old = await PlacementAudio.findOneAndUpdate(
    { key },
    { $set: { key, bankVersion: BANK_VERSION, mediaId: _id, storageKey: sKey, durationS, source, voices } },
    { upsert: true, new: false },
  ).lean();
  // The previous file is no longer used (attempts already started keep their timer, not the file).
  if (old && String(old.mediaId) !== String(_id)) {
    await Media.deleteOne({ _id: old.mediaId }).catch(() => {});
    await deleteObject(old.storageKey).catch(() => {});
  }
}

/** Generates one audio with the speakers' voices (dialogues: one take per line, joined). */
export async function generateAudio(staffId: string, key: string): Promise<{ durationS: number }> {
  const script = scriptOf(key);
  if (!script) throw new PlacementAdminError("This audio is recorded by a person: upload it.");
  if (!isElevenLabsConfigured()) throw new PlacementAdminError("ElevenLabs isn't configured (ELEVENLABS_API_KEY).");
  const { voices } = await placementSettings();
  const parts: Uint8Array[] = [];
  try {
    for (const line of script) parts.push((await elevenTts(voices[line.speaker].id, line.text, { speed: line.speed })).data);
  } catch (e) {
    console.error("[placement] tts", e);
    throw new PlacementAdminError("ElevenLabs didn't answer: try again in a moment.");
  }
  // MP3 frames from the same encoder (44.1 kHz, 64 kbit/s) can be joined as they are.
  const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    data.set(p, at);
    at += p.length;
  }
  const durationS = Math.round((data.length / 8000) * 10) / 10;
  const used = Object.fromEntries(script.map((l) => [l.speaker, voices[l.speaker].id]));
  await store(staffId, key, data, "audio/mpeg", durationS, "tts", used);
  const chars = script.reduce((n, l) => n + l.text.length, 0);
  await recordUsage(staffId, { kind: "tts", feature: "placement_audio", provider: "elevenlabs", costMicros: chars * MICROS_PER_CHAR }).catch(() => {});
  return { durationS };
}

/** A staff upload (any key; P05 / P06 must be uploaded): the Media already exists, its duration measured in the browser. */
export async function applyUploadedAudio(staffId: string, key: string, mediaId: string, durationS: number) {
  if (!audioKeys().some((k) => k.key === key)) throw new PlacementAdminError("Unknown audio.");
  if (!Types.ObjectId.isValid(mediaId)) throw new PlacementAdminError("Upload the file first.");
  const m = await Media.findOne({ _id: mediaId, ownerId: staffId, kind: "model-audio", status: "ready" }).lean();
  if (!m) throw new PlacementAdminError("Upload the file first.");
  const d = Math.round(Number(durationS) * 10) / 10;
  if (!(d > 0.3 && d < 300)) throw new PlacementAdminError("The audio's length couldn't be read: try another file (MP3 or M4A).");
  await Media.updateOne({ _id: m._id }, { $set: { durationS: d } });
  await store(staffId, key, new Uint8Array(), m.mime, d, "upload", null, m._id, m.key);
}

export async function removeAudio(key: string) {
  const row = await PlacementAudio.findOneAndDelete({ key }).lean();
  if (row) {
    await Media.deleteOne({ _id: row.mediaId }).catch(() => {});
    await deleteObject(row.storageKey).catch(() => {});
  }
}

/** Admin list: every audio the test needs, with what exists and whether the voices changed since. */
export async function audioOverview() {
  const [rows, { voices }] = await Promise.all([PlacementAudio.find({ bankVersion: BANK_VERSION }).lean(), placementSettings()]);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return Promise.all(
    audioKeys().map(async (k) => {
      const r = byKey.get(k.key);
      const script = scriptOf(k.key);
      const used = (r?.voices ?? null) as Record<string, string> | null;
      const stale = !!(r && r.source === "tts" && used && script?.some((l) => used[l.speaker] && used[l.speaker] !== voices[l.speaker].id));
      return { ...k, durationS: r?.durationS ?? 0, source: r?.source ?? null, url: r ? await signedReadUrl(r.storageKey) : null, stale, speakers: [...new Set((script ?? []).map((l) => l.speaker))] };
    }),
  );
}
