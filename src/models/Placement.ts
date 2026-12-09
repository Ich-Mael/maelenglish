import { Schema, type InferSchemaType, type Model, type Types } from "mongoose";
import { defineModel } from "./define";

/*
 * Placement test (PLACEMENT_TEST_SPEC.md §10, adapted to MongoDB): one document per attempt. The
 * browser holds a random token; only its sha256 is stored. Responses are embedded (one entry per
 * item, the last answer wins); each unit (grammar, vocabulary, L1…L5, pron) has its own server timer
 * in `units`. After the written part, the optional speaking part: the read-aloud check (browser
 * speech recognition, re-scored on the server) and a 3-minute call with Team Ish (ElevenLabs, the
 * transcript read from the provider, debriefed by Claude) — `call`.
 */
const leadShape = new Schema(
  {
    firstName: { type: String, required: true, trim: true, maxlength: 60 },
    lastName: { type: String, default: "", trim: true, maxlength: 60 },
    field: { type: String, default: "", trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, default: "" },
    consentAnalysis: { type: Boolean, required: true },
    consentMarketing: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const turnShape = new Schema({ role: { type: String, enum: ["agent", "user"], required: true }, text: { type: String, default: "" }, t: { type: Number, default: 0 } }, { _id: false });

const callShape = new Schema(
  {
    status: { type: String, enum: ["started", "ended", "debriefed", "failed"], default: "started" },
    activityId: { type: Schema.Types.ObjectId, ref: "Activity", default: null },
    difficulty: { type: Number, default: 2 },
    provider: { type: String, default: "" },
    agentId: { type: String, default: "" },
    providerConversationId: { type: String, default: "" },
    limitS: { type: Number, default: 0 },
    transcript: { type: [turnShape], default: [] },
    durationS: { type: Number, default: 0 },
    costMicros: { type: Number, default: 0 },
    debrief: { type: Schema.Types.Mixed, default: null },
    score: { type: Number, default: null },
    note: { type: String, default: "" },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date, default: null },
  },
  { _id: false },
);

const placementAttemptSchema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    /** Extra access tokens (sha256) given in later emails (the coach's review), the browser's own stays valid. */
    altTokenHashes: { type: [String], default: [] },
    bankVersion: { type: String, required: true },
    seed: { type: Number, required: true },
    /** { sa1: "B1" | "none" …, sa2: 1–5, sa3: 1–5 } */
    selfAssessment: { type: Schema.Types.Mixed, default: null },
    /** { grammar: { startedAt, deadlineAt, submittedAt, timedOut }, L1: {…}, … } */
    units: { type: Schema.Types.Mixed, default: () => ({}) },
    /** { G01: { answer, correct, at, ms, plays } … } (answer « dont_know » = « Je ne sais pas »). */
    responses: { type: Schema.Types.Mixed, default: () => ({}) },
    /** Answers received after the deadline + 10 s: ignored in the score, kept for staff. */
    lateResponses: { type: [{ itemId: String, answer: String, at: Date, _id: false }], default: [] },
    tabSwitches: { type: Number, default: 0 },
    /** Audio durations the attempt was timed with (key → seconds), frozen at start. */
    audio: { type: Schema.Types.Mixed, default: () => ({}) },
    lead: { type: leadShape, default: null },
    diagnosticId: { type: Schema.Types.ObjectId, ref: "Diagnostic", default: null },
    isRetake: { type: Boolean, default: false },
    /** Written part finished (lead captured, written result computed). */
    writtenAt: { type: Date, default: null },
    /** Read-aloud check: what the browser heard per sentence, the accuracy re-computed here (0–100). */
    readAloud: { type: { sentences: [{ text: String, heard: String, percent: Number, _id: false }], percent: Number, at: Date }, default: null, _id: false },
    call: { type: callShape, default: null },
    /** Full result (src/lib/placement/scoring.ts PlacementResult), recomputed when the speaking part changes. */
    result: { type: Schema.Types.Mixed, default: null },
    overallLevel: { type: String, default: "" },
    overallScore: { type: Number, default: null },
    recommendedProgramme: { type: String, default: "" },
    /** Today's words for the person's job (The Vocabulary I Need), shown on the report. */
    jobWords: { type: Schema.Types.Mixed, default: null },
    completedAt: { type: Date, default: null },
    reportEmailedAt: { type: Date, default: null },
    speakingStatus: { type: String, enum: ["not_taken", "pending_review", "reviewed"], default: "not_taken" },
    /** Coach review of the speaking part: 1–4 per criterion, comment (learner), private note, programme override. */
    coachReview: { type: Schema.Types.Mixed, default: null },
    /** Sign-up request made from the report (« Demander mon accès »). */
    requestId: { type: Schema.Types.ObjectId, ref: "EnrollmentRequest", default: null },
    /** Staff follow-up (Admin → Placement tests). */
    status: { type: String, enum: ["new", "contacted", "closed"], default: "new" },
    utmSource: { type: String, default: "" },
    utmMedium: { type: String, default: "" },
    utmCampaign: { type: String, default: "" },
  },
  { timestamps: true, minimize: false },
);
placementAttemptSchema.index({ createdAt: -1 });
placementAttemptSchema.index({ altTokenHashes: 1 });
placementAttemptSchema.index({ completedAt: -1 });
placementAttemptSchema.index({ "lead.email": 1, completedAt: -1 });
placementAttemptSchema.index({ "call.status": 1, "call.startedAt": 1 });

export type PlacementAttemptDoc = InferSchemaType<typeof placementAttemptSchema> & { _id: Types.ObjectId };
export const PlacementAttempt: Model<PlacementAttemptDoc> = defineModel<PlacementAttemptDoc>("PlacementAttempt", placementAttemptSchema);

/** The test's audio files (key « check », « L1 »…, « P05-A »): generated with ElevenLabs or uploaded (P05 / P06), stored as Media. */
const placementAudioSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    bankVersion: { type: String, required: true },
    mediaId: { type: Schema.Types.ObjectId, ref: "Media", required: true },
    storageKey: { type: String, required: true },
    durationS: { type: Number, required: true },
    source: { type: String, enum: ["tts", "upload"], default: "tts" },
    /** The voices used (speaker → voice id), to know when a voice change needs a new audio. */
    voices: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);
export type PlacementAudioDoc = InferSchemaType<typeof placementAudioSchema> & { _id: Types.ObjectId };
export const PlacementAudio: Model<PlacementAudioDoc> = defineModel<PlacementAudioDoc>("PlacementAudio", placementAudioSchema);
