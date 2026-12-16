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
 * `revise` (an AI edit of a draft + its checks) or `variant` (a new draft made from another activity).
 * `calls` = each model call (step, model, tokens, cost); `day` (APP_TZ) for the daily limit.
 */
const studioRunSchema = new Schema(
  {
    kind: { type: String, enum: ["generate", "checks", "revise", "variant"], required: true },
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
