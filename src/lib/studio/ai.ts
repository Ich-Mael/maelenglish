import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { AiNotConfiguredError } from "@/lib/ai/types";
import { CEFR_LEVELS } from "@/lib/lab/meta";
import { GENERATE_SYSTEM, REVIEW_SYSTEM, SOLVE_SYSTEM } from "./prompts";
import { BOOK_SYSTEM, fakeBookOutput } from "./book-prompts";
import { DIALOGUE_SYSTEM, DialogueSchema, fakeDialogue, type DialogueDraft, type DialogueRequest } from "./dialogue-prompts";
import { OUTPUT, type Draft } from "./schemas";
import type { StudioType } from "./types";

/*
 * Content Studio AI (CONTENT_STUDIO_SPEC.md §5): generation, the context + level review and the blind
 * answer-key check, as structured output. Claude Opus 5.5 for all three (content quality matters
 * more than cost here; every run is logged and capped per day). Server-side fallbacks on: if a call
 * is declined, the API retries it on another model. Tests and development without
 * ANTHROPIC_API_KEY use `FakeStudioAi`; production without a key refuses.
 */

export const STUDIO_MODEL = "claude-opus-5-5";
/** Claude Opus 5.5 prices: $4 in / $20 out per million tokens → micro-USD. */
const opusCost = (inTok: number, outTok: number) => Math.round(inTok * 4 + outTok * 20);

export type StudioCall = { step: string; model: string; inputTokens: number; outputTokens: number; costMicros: number };

const ReviewSchema = z.object({
  estimatedLevel: z.enum(CEFR_LEVELS),
  levelNote: z.string(),
  issues: z.array(z.object({ item: z.string(), quote: z.string(), problem: z.string(), suggestion: z.string() })),
});
export type Review = z.infer<typeof ReviewSchema>;

const SolveSchema = z.object({ answers: z.array(z.object({ item: z.number().int(), answer: z.string(), alsoDefensible: z.array(z.string()), note: z.string() })) });
export type Solved = z.infer<typeof SolveSchema>;

export interface StudioAi {
  generate(input: { type: StudioType; charter: string; request: string }): Promise<{ draft: Draft; call: StudioCall }>;
  /** An AI edit or a variant of an existing activity (same output format as `generate`). */
  revise(input: { type: StudioType; charter: string; request: string; step: "revise" | "variant" }): Promise<{ draft: Draft; call: StudioCall }>;
  review(input: { charter: string; activity: string; setting: string; variety: string; level: string }): Promise<{ review: Review; call: StudioCall }>;
  solve(input: { view: string }): Promise<{ solved: Solved; call: StudioCall }>;
  /**
   * A step of a book chapter import (src/lib/studio/book.ts): `step` = book-plan, book-lesson,
   * book-challenge or book-activity:<type>; the chapter's text is sent with every step (cached).
   */
  book<S extends z.ZodType>(input: { step: string; schema: S; chapter: string; request: string }): Promise<{ out: z.infer<S>; call: StudioCall }>;
  /** A standalone Lab dialogue (src/lib/studio/dialogues.ts), following the charter. */
  dialogue(input: { charter: string; request: string; params: DialogueRequest }): Promise<{ out: DialogueDraft; call: StudioCall }>;
}

export class StudioAiError extends Error {}

export class ClaudeStudioAi implements StudioAi {
  private client = new Anthropic();

  private async parse<S extends z.ZodType>(step: string, schema: S, system: string, charter: string, user: string, effort: "medium" | "high"): Promise<{ out: z.infer<S>; call: StudioCall }> {
    // System prompt + charter first and frozen (cached across calls with the same charter version).
    return this.call(step, schema, [{ type: "text", text: system }, { type: "text", text: `# Context charter\n\n${charter}`, cache_control: { type: "ephemeral" } }], user, effort);
  }

  private async call<S extends z.ZodType>(step: string, schema: S, system: Anthropic.Beta.BetaTextBlockParam[], user: string, effort: "medium" | "high"): Promise<{ out: z.infer<S>; call: StudioCall }> {
    const r = await this.client.beta.messages.parse({
      model: STUDIO_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort, format: betaZodOutputFormat(schema) },
      system,
      messages: [{ role: "user", content: user }],
    });
    if (r.stop_reason === "refusal") throw new StudioAiError("The AI declined this request: rephrase the topic and try again.");
    if (r.stop_reason === "max_tokens" || !r.parsed_output) throw new StudioAiError("The AI's answer was incomplete: try again, or ask for fewer items.");
    const inTok = r.usage.input_tokens + (r.usage.cache_creation_input_tokens ?? 0) * 1.25 + (r.usage.cache_read_input_tokens ?? 0) * 0.1;
    return { out: r.parsed_output as z.infer<S>, call: { step, model: r.model, inputTokens: Math.round(inTok), outputTokens: r.usage.output_tokens, costMicros: opusCost(inTok, r.usage.output_tokens) } };
  }

  async generate(input: { type: StudioType; charter: string; request: string }) {
    const { out, call } = await this.parse("generate", OUTPUT[input.type], GENERATE_SYSTEM, input.charter, input.request, "high");
    return { draft: out as Draft, call };
  }

  async revise(input: { type: StudioType; charter: string; request: string; step: "revise" | "variant" }) {
    const { out, call } = await this.parse(input.step, OUTPUT[input.type], GENERATE_SYSTEM, input.charter, input.request, "high");
    return { draft: out as Draft, call };
  }

  async review(input: { charter: string; activity: string; setting: string; variety: string; level: string }) {
    const user = `Setting: ${input.setting || "not tagged"} · English variety: ${input.variety || "not tagged"} · target level: ${input.level || "not set"}\n\n<activity>\n${input.activity}\n</activity>`;
    const { out, call } = await this.parse("review", ReviewSchema, REVIEW_SYSTEM, input.charter, user, "medium");
    return { review: out, call };
  }

  async solve(input: { view: string }) {
    const { out, call } = await this.parse("solve", SolveSchema, SOLVE_SYSTEM, "(not needed for this task)", input.view, "medium");
    return { solved: out, call };
  }

  async book<S extends z.ZodType>(input: { step: string; schema: S; chapter: string; request: string }) {
    // The book rules + the chapter first and frozen: every step of a chapter reads the same cached text.
    const system: Anthropic.Beta.BetaTextBlockParam[] = [
      { type: "text", text: BOOK_SYSTEM },
      { type: "text", text: `# The chapter (text extracted from the PDF)\n\n${input.chapter}`, cache_control: { type: "ephemeral" } },
    ];
    return this.call(input.step, input.schema, system, input.request, input.step === "book-plan" ? "high" : "medium");
  }

  async dialogue(input: { charter: string; request: string }) {
    return this.parse("dialogue", DialogueSchema, DIALOGUE_SYSTEM, input.charter, input.request, "medium");
  }
}

const zero = (step: string): StudioCall => ({ step, model: "fake", inputTokens: 0, outputTokens: 0, costMicros: 0 });

/** Deterministic stand-in (tests, development without a key): a small valid draft of each type, no review issues, no answers. */
export class FakeStudioAi implements StudioAi {
  async generate({ type, request }: { type: StudioType; request: string }) {
    const n = Number(request.match(/Number of items: (\d+)/)?.[1] ?? 4);
    const common = { title: "Activité d'essai", instructions: "Faites l'exercice.", maelTip: "Relisez avant d'envoyer.", durationMin: 5, country: "BF", city: "Ouagadougou", variety: "us" };
    const range = Array.from({ length: n }, (_, i) => i);
    const drafts: Record<StudioType, Record<string, unknown>> = {
      fill_gaps: { lines: range.map((i) => `Item ${i + 1}: we [meet] at the office.`), explanations: range.map(() => "Présent simple."), distractors: ["met"] },
      error_correction: { items: range.map((i) => ({ sentence: `I am agree with point ${i + 1}.`, error: "am agree", corrections: ["agree"], explanation: "« agree » est un verbe." })) },
      mcq: { questions: range.map((i) => ({ text: `She has worked here ___ ${2010 + i}.`, options: ["since", "for", "during"], explanation: "« since » + un point de départ." })) },
      listen_choose: {
        situationFr: "Un appel.",
        speakers: [
          { name: "Awa", role: "manager", accent: "francophone_african", gender: "female" },
          { name: "Mark", role: "partner", accent: "american", gender: "male" },
        ],
        script: range.map((i) => ({ speaker: i % 2 ? "Mark" : "Awa", text: `Line ${i + 1} about the meeting.` })),
        questions: range.map((i) => ({ text: `Question ${i + 1}?`, options: ["Right", "Wrong", "Other"], explanation: "Parce que.", line: i })),
      },
      true_false_ng: { docTitle: "E-mail", sentences: range.map((i) => `Sentence ${i + 1}.`), statements: range.map((i) => ({ text: `Statement ${i + 1}`, answer: "true", evidence: i, explanation: "Voir la phrase." })) },
      match_pairs: { pairs: range.map((i) => ({ left: `word ${i + 1}`, right: `mot ${i + 1}`, explanation: "" })) },
      sentence_builder: { items: range.map((i) => ({ tiles: ["Where", "do", "you", `work ${i + 1}?`], alternatives: [], translation: "Où travaillez-vous ?", explanation: "Question : do + sujet + verbe." })) },
      dictation: { speaker: { name: "Mark", accent: "american", gender: "male" }, items: range.map((i) => ({ text: `Please send the report number ${i + 1}.`, translation: "Envoyez le rapport." })) },
      writing_task: { promptFr: "Écrivez un e-mail.", checklist: ["Saluer", "Conclure"], minWords: 60, maxWords: 120, modelAnswer: "Dear Mark, …" },
      role_play: { situationFr: "Un appel.", aiRole: "Mark Bell, a US donor", learnerRole: "a project manager", setting: "a video call", goals: range.map((i) => `Goal ${i + 1}`), targetPhrases: ["Could you…"], twists: ["Asks for a delay"], openingLine: "Hi there!", difficulty: 2, maxMinutes: 5, aiAccent: "american", aiGender: "male" },
    };
    return { draft: { ...common, ...drafts[type] } as Draft, call: zero("generate") };
  }
  /** Sends the activity back unchanged, with « (v2) » added to the title. */
  async revise({ request, step }: { request: string; step: "revise" | "variant" }) {
    const json = request.match(/<activity>\n([\s\S]*)\n<\/activity>/)?.[1] ?? "{}";
    const d = JSON.parse(json) as Draft;
    return { draft: { ...d, title: `${d.title} (v2)` }, call: zero(step) };
  }
  async review(): Promise<{ review: Review; call: StudioCall }> {
    return { review: { estimatedLevel: "B1", levelNote: "Fake review.", issues: [] }, call: zero("review") };
  }
  async solve(): Promise<{ solved: Solved; call: StudioCall }> {
    return { solved: { answers: [] }, call: zero("solve") };
  }
  async book<S extends z.ZodType>({ step }: { step: string; schema: S; chapter: string; request: string }) {
    const type = step.startsWith("book-activity:") ? (step.slice(14) as StudioType) : null;
    const out = type ? (await this.generate({ type, request: "Number of items: 4" })).draft : fakeBookOutput(step);
    return { out: out as z.infer<S>, call: zero(step) };
  }
  async dialogue({ params }: { params: DialogueRequest }) {
    return { out: fakeDialogue(params), call: zero("dialogue") };
  }
}

let override: StudioAi | null = null;
export const setStudioAiForTests = (ai: StudioAi | null) => {
  override = ai;
};

export function studioAi(): StudioAi {
  if (override) return override;
  if (process.env.ANTHROPIC_API_KEY) return new ClaudeStudioAi();
  if (process.env.NODE_ENV === "production") throw new AiNotConfiguredError("Content Studio");
  return new FakeStudioAi();
}
