/*
 * Content Studio — shared types and labels (browser and server, no server imports). The Studio
 * writes Lab activities (drafts) with the AI; see src/lib/studio/service.ts.
 */
import type { ActivityType } from "@/lib/lab/types";
import type { Setting, Variety } from "./charter";

/** Lab types the Studio can generate (phase 1). */
export const STUDIO_TYPES = ["fill_gaps", "mcq", "error_correction", "listen_choose", "true_false_ng", "match_pairs", "sentence_builder", "dictation", "writing_task", "role_play"] as const satisfies readonly ActivityType[];
export type StudioType = (typeof STUDIO_TYPES)[number];
export const isStudioType = (t: unknown): t is StudioType => STUDIO_TYPES.includes(t as StudioType);

/** What « number of items » means for each type, its default and its range. */
export const ITEM_COUNT: Record<StudioType, { label: string; dflt: number; min: number; max: number } | null> = {
  fill_gaps: { label: "Blanks", dflt: 10, min: 3, max: 25 },
  mcq: { label: "Questions", dflt: 8, min: 3, max: 20 },
  error_correction: { label: "Sentences", dflt: 8, min: 3, max: 20 },
  listen_choose: { label: "Questions", dflt: 5, min: 2, max: 10 },
  true_false_ng: { label: "Statements", dflt: 6, min: 3, max: 12 },
  match_pairs: { label: "Pairs", dflt: 8, min: 4, max: 16 },
  sentence_builder: { label: "Sentences", dflt: 6, min: 3, max: 15 },
  dictation: { label: "Sentences", dflt: 6, min: 3, max: 12 },
  writing_task: null,
  role_play: { label: "Goals", dflt: 4, min: 2, max: 6 },
};

export const DIFFICULTIES = ["easier", "standard", "harder"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Accents a speaker can have (matched against the ElevenLabs voices' « accent » label). */
export const ACCENTS = ["american", "british", "australian", "canadian", "ghanaian", "nigerian", "francophone_african", "other"] as const;
export type SpeakerAccent = (typeof ACCENTS)[number];
export const ACCENT_LABEL: Record<SpeakerAccent, string> = {
  american: "American",
  british: "British",
  australian: "Australian",
  canadian: "Canadian",
  ghanaian: "Ghanaian",
  nigerian: "Nigerian",
  francophone_african: "Francophone West African",
  other: "Other",
};
/** Words looked for in a voice's accent label (lowercase). */
export const ACCENT_KEYWORDS: Record<SpeakerAccent, string[]> = {
  american: ["american", "us"],
  british: ["british", "english", "uk"],
  australian: ["australian"],
  canadian: ["canadian"],
  ghanaian: ["ghanaian", "ghana"],
  nigerian: ["nigerian", "nigeria"],
  francophone_african: ["ivorian", "senegalese", "burkinabe", "african french", "west african", "francophone"],
  other: [],
};

/** The « New content » form. */
export type GenerateParams = {
  type: StudioType;
  count: number;
  level: string;
  theme: string;
  /** Free topic / situation (any professional English topic: no syllabus). */
  topic: string;
  /** Job or sector (optional). */
  sector: string;
  /** "" = let the Studio choose (the setting least used at this level). */
  setting: Setting | "";
  country: string;
  city: string;
  variety: Variety | "";
  characters: string;
  difficulty: Difficulty;
};

/** A speaker of a listening script (or the dictation voice). `voiceId` "" = not picked yet. */
export type StudioSpeaker = { name: string; role: string; accent: SpeakerAccent; gender: "female" | "male" | ""; voiceId: string; voiceName: string };
export type ScriptLine = { speaker: string; text: string };

export type CheckStep = "schema" | "forbidden" | "context" | "answers" | "level" | "audio";
export type CheckIssue = { id: string; step: CheckStep; item: string; quote: string; problem: string; suggestion: string };
export type StudioChecks = {
  at: string;
  /** Hash of the content checked: the checks are out of date once it changes. */
  hash: string;
  schema: string | null;
  audio: string | null;
  issues: CheckIssue[];
  level: { target: string; estimated: string; note: string; warn: boolean } | null;
  /** Steps that couldn't run (AI error), with why. */
  failed: { step: CheckStep; error: string }[];
  /** Steps that don't apply to this type (no answer key…). */
  skipped: CheckStep[];
};

export type StudioInfo = {
  charterVersion: number;
  promptVersion: string;
  generatedAt: string;
  generatedBy: string;
  params: GenerateParams | null;
  speakers: StudioSpeaker[];
  script: ScriptLine[];
  /** Listening: the script line where each question's answer is heard (→ its replay time once the audio exists). */
  questionLines: number[];
  /** Hash of the script + voices the audio was made from ("" = no audio from the Studio yet). */
  audioHash: string;
  checks: StudioChecks | null;
  ignored: { id: string; by: string; at: string; issue: CheckIssue }[];
  /** Listening: when each script line starts in the generated audio (seconds), for replay times of rewritten questions. */
  lineTimes?: number[];
  /** Made from another activity (« Create a variant »). */
  variantOf?: string;
  /** Generated with others in one go (« Series »). */
  seriesId?: string;
  /** Written from a chapter of a book (src/lib/studio/book.ts): the import and the exercise it comes from. */
  book?: { importId: string; source: string };
  /** The book track (« 1.1 ») whose audio and script this listening uses (Audio scripts). */
  audioTrack?: string;
};

/** AI edits on a draft (spec §4.2): on one item or the whole activity. */
export const REVISE_ACTIONS = ["regenerate", "easier", "harder", "context", "instruction"] as const;
export type ReviseAction = (typeof REVISE_ACTIONS)[number];
export const REVISE_LABEL: Record<ReviseAction, string> = {
  regenerate: "Write it again",
  easier: "Make it easier",
  harder: "Make it harder",
  context: "Change the context",
  instruction: "Follow my instruction",
};

export const STEP_LABEL: Record<CheckStep, string> = {
  schema: "Structure",
  forbidden: "Charter words",
  context: "Context",
  answers: "Answer key",
  level: "Level",
  audio: "Audio",
};
