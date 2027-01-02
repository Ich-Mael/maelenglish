import * as z from "zod/v4";
import { GENERATE_SYSTEM } from "./prompts";
import { ACCENTS } from "./types";

/*
 * Lab dialogues written by the AI (src/lib/studio/dialogues.ts): the Studio's usual rules (GENERATE_SYSTEM
 * + the context charter) and a dialogue-specific output. Pure: shared by the AI layer and the tests.
 */

export const DIALOGUE_SYSTEM = `${GENERATE_SYSTEM}

This time you write a DIALOGUE only (no exercise): a realistic spoken conversation that will be voiced with one ElevenLabs voice per character and then used in listening activities and lessons.
- 2 to 4 "speakers" (as asked), each with a first name (+ surname when natural), a short "role" (job, relation), the "accent" of their nationality (francophone_african for speakers from francophone West Africa) and a "gender".
- "lines": one turn each, in order, spoken by one of the speakers (exactly their name); what is said only — no stage directions, no sound effects, no narrator; natural spoken English at the level (contractions, short sentences, fillers used sparingly); the speakers alternate naturally.
- The conversation has a clear beginning and end and a purpose (a problem solved, a decision, an arrangement).
- "situationFr": two or three sentences in French describing who is talking, where and why (shown to the learner before listening).
- "title": a short English title.`;

export const DialogueSchema = z.object({
  title: z.string(),
  situationFr: z.string(),
  speakers: z.array(z.object({ name: z.string(), role: z.string(), accent: z.enum(ACCENTS), gender: z.enum(["female", "male"]) })),
  lines: z.array(z.object({ speaker: z.string(), text: z.string() })),
});
export type DialogueDraft = z.infer<typeof DialogueSchema>;

export type DialogueRequest = { topic: string; level: string; speakers: number; turns: number; setting: string; country: string; city: string; variety: string; characters: string };

export function dialogueRequest(r: DialogueRequest): string {
  return [
    `Topic / situation: ${r.topic}`,
    `CEFR level: ${r.level || "B1"}`,
    `Number of speakers: ${r.speakers}`,
    `Number of turns (lines): about ${r.turns}`,
    r.setting && `Setting: ${r.setting}`,
    r.country && `Country: ${r.country}`,
    r.city && `City: ${r.city}`,
    r.variety && `English variety: ${r.variety}`,
    r.characters && `Characters to use: ${r.characters}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Deterministic stand-in (tests, development without a key). */
export function fakeDialogue(r: DialogueRequest): DialogueDraft {
  const speakers = [
    { name: "Awa", role: "project manager", accent: "francophone_african" as const, gender: "female" as const },
    { name: "Mark", role: "partner", accent: "american" as const, gender: "male" as const },
    { name: "Grace", role: "accountant", accent: "ghanaian" as const, gender: "female" as const },
  ].slice(0, Math.max(2, Math.min(3, r.speakers)));
  return {
    title: `A call about ${r.topic}`.slice(0, 80),
    situationFr: "Awa appelle un partenaire pour organiser une réunion.",
    speakers,
    lines: Array.from({ length: r.turns }, (_, i) => ({ speaker: speakers[i % speakers.length].name, text: `Line ${i + 1} about ${r.topic}.` })),
  };
}
