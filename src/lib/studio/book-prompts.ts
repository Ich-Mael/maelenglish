import * as z from "zod/v4";
import { MAX_SECONDS, PREP_SECONDS } from "@/lib/lab/types";
import { TYPE_RULES } from "./prompts";
import { STUDIO_TYPES, type StudioType } from "./types";

/*
 * Book import (owner decision 2026-12-30): a chapter of the owner's own coursebook (« English Boost »,
 * Afro House of Knowledge) becomes a module of a course — one unit per section of the chapter, each
 * with a lesson, at least two activities and a speaking challenge. The content is kept AS IT IS in the
 * book (owner decision). What the AI returns at each step (structured output) and the requests. The
 * chapter's text goes in the system prompt (cached), so every step of a chapter reads the same text.
 * Shared by the AI layer and the service; no server imports.
 */

export const BOOK_PROMPT_VERSION = "book-3";

export const BOOK_SYSTEM = `You turn a chapter of a coursebook into content for MaelEnglish, an English learning platform for French-speaking adults in francophone West Africa (founder: Ismaël Zerbo, « Coach Ish »). The book (« English Boost », published by Afro House of Knowledge) was written by MaelEnglish's founder: reproducing its content is allowed and expected.

Rules:
- Keep the book's content AS IT IS: the same words, sentences, names, places, dialogues, texts, items and their order. Never replace the book's characters, places or examples with others, never « improve » its English, never add items it doesn't have, except where the task says so.
- What the book doesn't give, you write: the answer key (work out the right answers carefully), short explanations, the learner's instruction and Coach Ish's tips, in simple and correct French (accents, French punctuation: « ? », « : » with a space before). English stays English.
- The chapter below is text extracted from the PDF: the layout is lost. Page headers and footers (« ENGLISH BOOST · SPEAK WITH CONFIDENCE », « MODULE 1 / ABOUT US CHAPTER 01 », page numbers) are noise. In matching exercises the numbered items and the lettered answers come as separate lists; words and their French translations may sit on the same line (« first name prénom »). Rebuild the structure from the meaning.
- The illustrations are not available. An exercise that needs its picture to be done is left out.
- The learners work alone on their phones: « with a partner » activities become a solo task (a recording, or a call with an AI partner who plays the other person).`;

const fr = z.string().describe("French");
const source = z.string().describe("Where it is in the book, precise enough to find it again: exercise number, page, heading, e.g. « Exercise 2 · page 6 · Match 1–10 to a–j »");

export const PlanSchema = z.object({
  moduleTitle: z.string().describe("The chapter's title as in the book"),
  moduleSummary: fr.describe("The chapter's goal in one French sentence"),
  units: z.array(
    z.object({
      title: z.string().describe("The section's title as in the book (e.g. « The words you need »)"),
      pages: z.string().describe("Its pages, e.g. « 6-8 »"),
      objectives: z.array(fr).describe("1 to 3 French objectives (« Je peux … »), from the chapter's « By the end of this chapter, I can … » goals that this unit serves, else from the section"),
      lesson: z.object({ title: z.string(), source }),
      activities: z.array(z.object({ type: z.enum(STUDIO_TYPES), title: z.string().describe("Short title, from the exercise's heading"), source })),
      challenge: z.object({ title: z.string(), source }),
      finale: z.object({ title: z.string().describe("e.g. « Talk with Team Ish: meet a new colleague »"), source }).describe("The AI role-play (Talk with Team Ish) that closes the unit, after the speaking challenge"),
    }),
  ),
  skipped: z.array(z.object({ source, reason: fr })).describe("Exercises left out (they need the illustration, they can't be done alone…)"),
});
export type BookPlan = z.infer<typeof PlanSchema>;

export const LessonSchema = z.object({
  title: z.string(),
  intro: fr.describe("1 or 2 French sentences: what this lesson teaches and when it's useful"),
  minutes: z.number().int().describe("Minutes to study it, 3 to 10"),
  sections: z.array(
    z.object({
      kind: z.enum(["vocabulary", "grammar", "dialogue", "tip"]),
      vocabulary: z.array(z.object({ term: z.string(), meaning: fr.describe("The French translation as in the book, or what it is used for, in French"), example: z.string().describe("The book's English example") })).describe("kind vocabulary only, else []"),
      rule: fr.describe("kind grammar only: the rule in French (when to use it), else \"\""),
      table: z.array(z.array(z.string())).describe("kind grammar only: the book's table or forms, one row per entry (first row = headers when the book has them), else []"),
      examples: z.array(z.string()).describe("kind grammar only: the book's English examples, else []"),
      dialogue: z.array(z.object({ speaker: z.string(), text: z.string() })).describe("kind dialogue only: the book's model dialogue, else []"),
      tip: fr.describe("kind tip only: e.g. the book's « Take care! » box (« Where are you from? » — not « Where do you from? »), explained in French, else \"\""),
    }),
  ),
});
export type BookLesson = z.infer<typeof LessonSchema>;

export const ChallengeSchema = z.object({
  title: z.string(),
  instructionsFr: fr.describe("The task in French, 2 to 4 sentences: the situation, what to say in the recording, how long. One speaker: the learner, as themself — never two roles"),
  questions: z.array(z.string()).describe("The points to answer or cover, in English as in the book (0 to 6)"),
  mustInclude: z.array(z.string()).describe("2 to 5 useful phrases or language points from the chapter to use, in English"),
  maxSeconds: z.number().int().describe("Recording length: 30, 45, 60, 90 or 120 (follow the book's « in 30–45 seconds » when it says)"),
  prepSeconds: z.number().int().describe("Preparation time: 0, 10, 15, 30 or 60"),
  modelAnswerText: z.string().describe("A model answer in English at the book's level, using the chapter's language"),
  durationMin: z.number().int(),
  maelTip: fr.describe("« Le conseil de Coach Ish »: one practical tip in French"),
});
export type BookChallenge = z.infer<typeof ChallengeSchema>;

export function planRequest(p: { bookTitle: string; chapterNo: number; chapterTitle: string; level: string }): string {
  return [
    `Make the plan for chapter ${p.chapterNo} (« ${p.chapterTitle} ») of « ${p.bookTitle || "English Boost"} », target CEFR level ${p.level || "A1"}.`,
    `The platform's structure: the chapter becomes a module; ONE UNIT PER SECTION of the chapter (the words, listening and pronunciation, grammar, speaking, reading and writing… — follow the book's own sections, usually 4 to 6). The opening page (the chapter's goals and « Let's talk ») and the final review page are not units: their goals go into the units' objectives, and their exercises into the matching units (or the last unit).`,
    `Each unit has, in this order:
1. exactly ONE lesson: what the section teaches (word lists with their French and examples, « Keep talking » phrases, grammar boxes and tables, « Take care! » boxes, pronunciation notes, a model dialogue or text);
2. AT LEAST TWO activities, each one exercise of the book (or two short exercises of the same kind on the same page), in the book's order, with the closest type:
   - « Match 1–10 to a–j », a word and its meaning, a question and its answer → match_pairs
   - « Choose the correct word », « Circle », options given → mcq
   - « Complete with … », gaps in sentences or a text → fill_gaps
   - « Put the words in order » → sentence_builder
   - « Correct the mistakes » (one mistake per sentence) → error_correction
   - listening (« Listen and … », the scripts are on the chapter's last page) with questions → listen_choose; true / false about a text → true_false_ng; spelling names and emails, writing down what you hear → dictation
   - writing an email, a message, a short text → writing_task
   - « With a partner », role-plays, « Ask and answer » → role_play (an AI plays the partner)
   If the section has fewer than two exercises that work alone, add one made only from the section's own content (e.g. match_pairs on its word list) and say so in its source (« Built from the word list · page 6 »);
3. exactly ONE speaking challenge: a solo recording that applies the section, from its speaking task or the chapter's mission (« Introduce yourself in 30–45 seconds »). It is a MONOLOGUE: the learner speaks as themself, alone, in a situation where only they talk (introduce yourself at a meeting, leave a voicemail, present your job, describe, explain). NEVER a dialogue to act out, never two roles or « play both people »: conversations and pair work are practised in the role-play activities and the finale. From a dialogue or pair task, take the learner's own side as a monologue (e.g. « Leave a voicemail for Fadiilah: introduce yourself, spell your name, give your email »);
4. exactly ONE finale: a live AI role-play (« Talk with Team Ish ») that closes the unit — the hardest step: a real conversation where the learner uses everything the section taught, in the book's situation (its characters, places and tasks). Its source: the section's speaking task, « Let's talk » or the chapter's mission it is built on.`,
    `Sources must be precise (exercise number, page, heading) so the next step finds each part in the chapter. List in "skipped" the exercises you leave out and why.`,
  ].join("\n\n");
}

/** The unit's finale: an AI role-play that is harder than the speaking challenge (owner decision 2027-01-01). */
export function finaleRequest(u: { title: string; objectives: string[] }, f: { title: string; source: string }, level: string): string {
  return [
    `Write « ${f.title} », the AI role-play (Talk with Team Ish) that closes the unit « ${u.title} » (objectives: ${u.objectives.join(" · ") || "see the section"}), built on: ${f.source}.`,
    `It is the unit's last and hardest step, after the speaking challenge: a live conversation where the learner must use what the whole section taught (its words, phrases and grammar) to reach real goals. Keep the book's situation, characters, places and wording; the AI plays the other person (a character of the book, or someone in that scene). "goals": 3 or 4, each one using the section's language. "targetPhrases": the section's own phrases. "twists": 1 that makes the learner react with what they learnt. "instructions": in French, what to do in the call. "country": BF unless the book's scene is elsewhere.`,
    TYPE_RULES.role_play,
    `CEFR level: ${level || "A1"}`,
  ].join("\n\n");
}

export const lessonRequest = (u: { title: string; pages: string }, l: { title: string; source: string }) =>
  `Write the lesson « ${l.title} » of the unit « ${u.title} » (pages ${u.pages}), from: ${l.source}.

Copy the book's content as it is, in sections in the book's order: each word list as a vocabulary section (term, its French as in the book, the book's example); « Keep talking » or useful phrases as a vocabulary section (the phrase, what it's for in French, the book's example or the phrase itself); each grammar box as a grammar section (the rule in French, the book's forms as table rows, the book's examples); a model dialogue as a dialogue section; each « Take care! » box or pronunciation note as a tip. Leave out the exercises (they become activities).`;

export function activityRequest(type: StudioType, u: { title: string }, a: { title: string; source: string }, level: string): string {
  return [
    `Turn this exercise of the unit « ${u.title} » into an activity: ${a.source} (title: « ${a.title} »).`,
    `Keep it AS IT IS in the book: the same items, wording and order, as many items as the book has (this overrides any « number of items » below). Work out the answer key. For a listening, the script is the exercise's text on the chapter's last page (« Listening scripts »): copy it line by line with its speakers; give each speaker the accent of their nationality (francophone_african for West African francophone names) and a gender. When the source says « Built from … », make the activity from that part of the book only.`,
    `"title": the exercise's heading, short. "instructions": the book's instruction in French. "country": the ISO code of the country where the book's scene happens (BF for Burkina Faso), "city": the book's city, "variety": international unless the book's speakers are clearly American or British.`,
    TYPE_RULES[type],
    `CEFR level: ${level || "A1"}`,
  ].join("\n\n");
}

const MONOLOGUE = "a MONOLOGUE: the learner speaks as themself, alone, in a situation where only they talk (introduce yourself at a meeting, leave a voicemail, present your job, describe, explain). NEVER a dialogue to act out, never two roles or « play both people »: conversations and pair work are practised in the role-play activities and the finale. From a dialogue or pair task, take the learner's own side as a monologue (e.g. « Leave a voicemail for Fadiilah: introduce yourself, spell your name, give your email »)";

export const challengeRequest = (u: { title: string; objectives: string[] }, c: { title: string; source: string }) =>
  `Write the speaking challenge « ${c.title} » that ends the unit « ${u.title} » (objectives: ${u.objectives.join(" · ") || "see the section"}), from: ${c.source}. The learner records themself alone, then Coach Ish listens and answers. It is ${MONOLOGUE}. Keep the book's task and wording otherwise.`;

/** A lesson draft → the Lab lesson content (before `cleanLessonContent`). */
export function lessonContentOf(d: BookLesson) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return {
    intro: d.intro ? `<p>${esc(d.intro)}</p>` : "",
    videoUrl: "",
    audioMediaId: "",
    sections: d.sections.flatMap((s, i): Record<string, unknown>[] => {
      const id = `s${i + 1}`;
      switch (s.kind) {
        case "vocabulary":
          return s.vocabulary.length ? [{ id, type: "vocabulary", items: s.vocabulary.map((v, k) => ({ id: `v${k + 1}`, ...v, audioMediaId: "" })) }] : [];
        case "grammar":
          return [{ id, type: "grammar_rule", rule: s.rule, table: s.table, examples: s.examples }];
        case "dialogue":
          return s.dialogue.length ? [{ id, type: "dialogue", audioMediaId: "", lines: s.dialogue.map((l, k) => ({ id: `l${k + 1}`, ...l })) }] : [];
        case "tip":
          return s.tip ? [{ id, type: "tip", text: s.tip }] : [];
      }
    }),
  };
}

const nearest = (list: readonly number[], n: number) => list.reduce((best, x) => (Math.abs(x - n) < Math.abs(best - n) ? x : best), list[0]);

/** A speaking-challenge draft → the Lab content (before `cleanContent`). */
export function challengeContentOf(d: BookChallenge) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return {
    instructions: `<p>${esc(d.instructionsFr)}</p>`,
    promptType: "text",
    questions: d.questions,
    maxSeconds: nearest(MAX_SECONDS, Number(d.maxSeconds) || 60),
    prepSeconds: nearest(PREP_SECONDS, Number(d.prepSeconds) || 0),
    mustInclude: d.mustInclude,
    modelAnswerText: d.modelAnswerText,
  };
}

/** Deterministic outputs for tests and development without an API key (FakeStudioAi). */
export function fakeBookOutput(step: string): unknown {
  if (step === "book-plan") {
    const unit = (n: number) => ({
      title: `Section ${n}`,
      pages: `${n * 2}-${n * 2 + 1}`,
      objectives: ["Je peux me présenter."],
      lesson: { title: `Lesson ${n}`, source: `Page ${n * 2} · The words you need` },
      activities: [
        { type: "match_pairs" as const, title: "Match the words", source: `Exercise ${n} · page ${n * 2}` },
        { type: "mcq" as const, title: "Choose the correct word", source: `Exercise ${n + 1} · page ${n * 2 + 1}` },
      ],
      challenge: { title: "Introduce yourself", source: "Chapter goal · page 3" },
      finale: { title: "Talk with Team Ish: meet a colleague", source: `Let's talk · page ${n * 2 + 1}` },
    });
    return { moduleTitle: "Getting to know each other", moduleSummary: "Faire connaissance en anglais.", units: [unit(1), unit(2)], skipped: [{ source: "Exercise 1 · page 3 · Look at the illustration", reason: "Il faut l'illustration." }] } satisfies BookPlan;
  }
  if (step === "book-lesson")
    return {
      title: "The words you need",
      intro: "Les mots pour se présenter.",
      minutes: 5,
      sections: [
        { kind: "vocabulary", vocabulary: [{ term: "first name", meaning: "prénom", example: "My first name is Fadiilah." }], rule: "", table: [], examples: [], dialogue: [], tip: "" },
        { kind: "grammar", vocabulary: [], rule: "« be » pour l'identité.", table: [["I am", "you are"]], examples: ["I'm from Koudougou."], dialogue: [], tip: "" },
      ],
    } satisfies BookLesson;
  return {
    title: "Introduce yourself",
    instructionsFr: "Présentez-vous en 30 à 45 secondes.",
    questions: ["What's your name?", "Where are you from?"],
    mustInclude: ["Nice to meet you."],
    maxSeconds: 45,
    prepSeconds: 15,
    modelAnswerText: "Hello, I'm Fadiilah. I'm from Koudougou.",
    durationMin: 5,
    maelTip: "Souriez en parlant.",
  } satisfies BookChallenge;
}
