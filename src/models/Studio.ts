import { Schema, type InferSchemaType, type Model, type Types } from "mongoose";
import { defineModel } from "./define";

/*
 * Content Studio (CONTENT_STUDIO_SPEC.md §8, adapted to MongoDB): the context charter's versions and
 * the log of AI runs (generations and checks). Generated content itself is a Lab `Activity` (draft),
 * tagged with its context (`Activity.context`) and its Studio details (`Activity.studio`).
 */

/** One version of the context charter (src/lib/studio/charter.ts); the highest `version` is current. */
const studioCharterSchema = new Schema(
  {
    version: { type: Number, required: true, unique: true },
    data: { type: Schema.Types.Mixed, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);
export type StudioCharterDoc = InferSchemaType<typeof studioCharterSchema> & { _id: Types.ObjectId };
export const StudioCharter: Model<StudioCharterDoc> = defineModel<StudioCharterDoc>("StudioCharter", studioCharterSchema);

/**
 * One AI run of the Studio: `generate` (a draft + its checks), `checks` (the checks run again),
 * `revise` (an AI edit of a draft + its checks), `variant` (a new draft made from another activity) or
 * `book` (a step of a book chapter import: its plan, a lesson, an activity; not counted in the daily limit) or
 * `dialogue` (a Lab dialogue written by the AI).
 * `calls` = each model call (step, model, tokens, cost); `day` (APP_TZ) for the daily limit.
 */
const studioRunSchema = new Schema(
  {
    kind: { type: String, enum: ["generate", "checks", "revise", "variant", "book", "dialogue"], required: true },
    activityId: { type: Schema.Types.ObjectId, ref: "Activity", default: null },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    promptVersion: { type: String, default: "" },
    charterVersion: { type: Number, default: 0 },
    input: { type: Schema.Types.Mixed, default: null },
    calls: { type: [{ step: String, model: String, inputTokens: Number, outputTokens: Number, costMicros: Number, _id: false }], default: [] },
    costMicros: { type: Number, default: 0 },
    ok: { type: Boolean, default: true },
    error: { type: String, default: "" },
    day: { type: String, required: true },
    month: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);
studioRunSchema.index({ day: 1, kind: 1 });
studioRunSchema.index({ month: 1 });
studioRunSchema.index({ activityId: 1, createdAt: -1 });
export type StudioRunDoc = InferSchemaType<typeof studioRunSchema> & { _id: Types.ObjectId };
export const StudioRun: Model<StudioRunDoc> = defineModel<StudioRunDoc>("StudioRun", studioRunSchema);

/**
 * Draft history (spec §4.2): the activity as it was before a change (AI edit, suggestion applied,
 * script, audio, a save in the Lab, a restore). The 30 latest per activity are kept.
 */
const studioSnapshotSchema = new Schema(
  {
    activityId: { type: Schema.Types.ObjectId, ref: "Activity", required: true },
    label: { type: String, default: "" },
    by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    hash: { type: String, default: "" },
    data: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);
studioSnapshotSchema.index({ activityId: 1, createdAt: -1 });
export type StudioSnapshotDoc = InferSchemaType<typeof studioSnapshotSchema> & { _id: Types.ObjectId; createdAt: Date };
export const StudioSnapshot: Model<StudioSnapshotDoc> = defineModel<StudioSnapshotDoc>("StudioSnapshot", studioSnapshotSchema);

/**
 * A chapter of one of the owner's books (« English Boost ») turned into course content (owner decision
 * 2026-12-30, src/lib/studio/book.ts): the chapter's pages as text (extracted in the browser), the AI's
 * plan (`plan`: units, their lesson, activities and speaking challenge, each pointing at the book),
 * then one `items` entry per thing to write (status, the Lab activity or the lesson made). `status`:
 * planning → planned (staff review the plan) → building → done | failed. Resumable: a build only
 * writes the items not done yet.
 */
const bookImportSchema = new Schema(
  {
    courseId: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    moduleId: { type: Schema.Types.ObjectId, ref: "Module", default: null },
    bookTitle: { type: String, default: "" },
    chapterNo: { type: Number, required: true },
    chapterTitle: { type: String, default: "" },
    level: { type: String, default: "" },
    pages: { type: [{ n: Number, text: String, _id: false }], default: [] },
    status: { type: String, enum: ["planning", "planned", "building", "done", "failed"], default: "planning" },
    plan: { type: Schema.Types.Mixed, default: null },
    items: { type: [Schema.Types.Mixed], default: [] },
    error: { type: String, default: "" },
    costMicros: { type: Number, default: 0 },
    /** Last sign of life of a running plan / build (a build left « building » for long was interrupted: resume it). */
    heartbeatAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, minimize: false },
);
bookImportSchema.index({ createdAt: -1 });
export type BookImportDoc = InferSchemaType<typeof bookImportSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const BookImport: Model<BookImportDoc> = defineModel<BookImportDoc>("BookImport", bookImportSchema);

/**
 * A book's listening scripts (owner request 2027-01-01, src/lib/studio/audio-scripts.ts): the tracks read
 * from the scripts PDF in the browser (« Track 1.1 · Later at the forum » + « Name  text » turns), one
 * ElevenLabs voice per character for the whole book, and each track's audio once generated (Text to
 * Dialogue, or line by line). A track's audio can then be used by a Studio listening activity.
 */
const scriptTrackSchema = new Schema(
  {
    no: { type: String, required: true },
    chapterNo: { type: Number, default: 0 },
    chapterTitle: { type: String, default: "" },
    page: { type: String, default: "" },
    title: { type: String, default: "" },
    lines: { type: [{ speaker: String, text: String, _id: false }], default: [] },
    mediaId: { type: Schema.Types.ObjectId, ref: "Media", default: null },
    durationS: { type: Number, default: 0 },
    /** Seconds at which each line starts (measured on the audio; empty when unknown). */
    lineTimes: { type: [Number], default: [] },
    /** Hash of the lines + voices the audio was made from (changed since = outdated). */
    audioHash: { type: String, default: "" },
    engine: { type: String, enum: ["", "dialogue", "lines"], default: "" },
    status: { type: String, enum: ["idle", "queued", "failed"], default: "idle" },
    error: { type: String, default: "" },
    generatedAt: { type: Date, default: null },
  },
  { _id: false },
);
const audioScriptSchema = new Schema(
  {
    bookTitle: { type: String, required: true },
    voices: { type: [{ name: String, voiceId: String, voiceName: String, _id: false }], default: [] },
    tracks: { type: [scriptTrackSchema], default: [] },
    costMicros: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, minimize: false },
);
audioScriptSchema.index({ bookTitle: 1 });
export type AudioScriptDoc = InferSchemaType<typeof audioScriptSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export type ScriptTrack = InferSchemaType<typeof scriptTrackSchema>;
export const AudioScript: Model<AudioScriptDoc> = defineModel<AudioScriptDoc>("AudioScript", audioScriptSchema);

/**
 * A standalone dialogue of the Lab (owner request 2027-01-01, src/lib/studio/dialogues.ts): staff write
 * it (or the AI writes it from a topic and a level), give each character an ElevenLabs voice, generate
 * the audio as a real conversation, then use it in listening activities. Not tied to a book.
 */
const dialogueSchema = new Schema(
  {
    title: { type: String, required: true },
    level: { type: String, default: "" },
    /** The situation, in French, for staff (and to reuse as a listening's « mise en situation »). */
    situation: { type: String, default: "" },
    topic: { type: String, default: "" },
    speakers: { type: [{ name: String, role: String, accent: String, gender: String, voiceId: String, voiceName: String, _id: false }], default: [] },
    lines: { type: [{ speaker: String, text: String, _id: false }], default: [] },
    mediaId: { type: Schema.Types.ObjectId, ref: "Media", default: null },
    durationS: { type: Number, default: 0 },
    lineTimes: { type: [Number], default: [] },
    audioHash: { type: String, default: "" },
    engine: { type: String, enum: ["", "dialogue", "lines"], default: "" },
    generatedAt: { type: Date, default: null },
    /** AI writing + ElevenLabs, µ$. */
    costMicros: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, minimize: false },
);
dialogueSchema.index({ updatedAt: -1 });
export type DialogueDoc = InferSchemaType<typeof dialogueSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const Dialogue: Model<DialogueDoc> = defineModel<DialogueDoc>("Dialogue", dialogueSchema);
