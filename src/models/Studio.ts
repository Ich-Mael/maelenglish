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
 * `book` (a step of a book chapter import: its plan, a lesson, an activity; not counted in the daily limit).
 * `calls` = each model call (step, model, tokens, cost); `day` (APP_TZ) for the daily limit.
 */
const studioRunSchema = new Schema(
  {
    kind: { type: String, enum: ["generate", "checks", "revise", "variant", "book"], required: true },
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
