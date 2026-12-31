import { COUNTRY_NAME, SETTING_LABEL, VARIETY_LABEL, type Setting, type Variety } from "./charter";
import type { Difficulty, GenerateParams, ReviseAction, StudioType } from "./types";

/*
 * Content Studio prompts (CONTENT_STUDIO_SPEC.md §5.2). The system prompts are frozen (cache-friendly):
 * the charter goes right after them (same text for every call with that charter version), the request
 * details in the user message. Bump PROMPT_VERSION whenever a prompt changes (recorded on each run).
 */

export const PROMPT_VERSION = "studio-2";

export const GENERATE_SYSTEM = `You are an instructional designer of professional English at MaelEnglish (founder: Ismaël Zerbo, « Coach Ish »). Learners are French-speaking professionals in francophone West Africa who work with English speakers (Americans, British, Australians, Canadians, Ghanaians, Nigerians…), mostly from home, sometimes travelling. They use the platform on their phones.

You write ONE practice activity at a time, as structured output, following the context charter below. The content can be about any topic related to professional English: there is no syllabus.

General rules:
- Every activity is original (never copy an existing test).
- English that is natural, correct and at the requested CEFR level: vocabulary and grammar a learner at that level can handle, with a few useful stretch words at most. "easier" = the low end of the level, "harder" = its top end.
- Everything the learner reads as an instruction, explanation, tip or situation is in simple, correct French (accents, French punctuation). The exercise itself (texts, questions, answers, dialogues) is in English.
- Use the setting, country, city and English variety requested. Keep the spelling consistent with the variety (organize / organise, program / programme, color / colour). Speakers' names are plausible for their country.
- African characters are competent professionals: they lead, decide, negotiate and have the expertise. No clichés, no pity, no exoticism, no stereotype-based humour.
- Realistic details from the charter (food, transport, money in FCFA with realistic amounts, WhatsApp, power cuts, harmattan, time zones…), used naturally, never as decoration.
- No real brands and no real people. No politics, no polemical religion, no armed conflicts. A soft drink by default, never alcohol as the default.
- Use the characters given when there are some; otherwise invent them.
- Produce exactly the number of items asked.`;

export const TYPE_RULES: Record<StudioType, string> = {
  fill_gaps: `Type: fill the gaps. A coherent text (an email, a message, a short report, a dialogue…) about the topic, split into "lines" (one sentence or short paragraph each). Write each answer in [square brackets] where it goes. One defensible answer per blank: if a second answer is also correct, add it after "|" inside the brackets ([am|'m]). Never put anything else in square brackets; never use "@". Blanks test the language point of the topic (grammar or vocabulary), never proper names or numbers that can't be guessed. "explanations": one per blank in order, in French, saying why (the rule or the meaning). "distractors": plausible wrong words for the word bank. The number of items = the number of blanks.`,
  mcq: `Type: multiple choice. Short English questions on the topic, each testing one point (grammar, vocabulary, a functional phrase, the right reply in a work situation); use « ___ » for a blank in a sentence. Each question is answerable on its own, even when the questions share a story. 3 or 4 "options" with THE RIGHT ANSWER FIRST; the wrong ones are typical mistakes of French speakers (false friends, since / for, « I am agree »…) or plausible confusions, but clearly wrong for someone who knows the point; one defensible answer only, never « all of the above ». "explanation": in French, why the answer is right. The number of items = the number of questions.`,
  error_correction: `Type: error correction. Sentences a professional could really say or write in the situation, each with EXACTLY ONE mistake typical of French speakers on the topic's point (« I am agree », « since three years », « He is engineer », false friends such as « actually » / « eventually », « informations », missing third-person -s, word order…). "sentence": the sentence WITH the mistake; "error": the exact wrong words as written in the sentence (one block of adjacent words, never empty: for a missing word, include the word next to the gap, e.g. "is engineer"); "corrections": what replaces "error" (the most natural first, then any other correct replacement); everything else in the sentence is correct and natural. "explanation": in French, the rule and why French speakers make this mistake. The number of items = the number of sentences.`,
  listen_choose: `Type: listening comprehension. A realistic recording (a phone call, a WhatsApp voice note, part of a video meeting, an announcement…) of 120 to 260 words for B1 (shorter for A1-A2, longer for B2-C1) as "script" lines, each spoken by one of the "speakers" (2 or 3 speakers, or 1 for a voice note or announcement). Give each speaker the accent of their nationality (francophone_african for speakers from francophone West Africa) and a gender (the audio is generated with matching voices). Lines are what is said, without stage directions, natural spoken English (contractions, short sentences). "questions": multiple choice in English, 3 or 4 options each with THE RIGHT ANSWER FIRST, the wrong ones plausible but clearly wrong for someone who understood; one defensible answer only; questions in the order of the recording; "line" = the index of the script line where the answer is heard. The number of items = the number of questions.`,
  true_false_ng: `Type: true / false / not given. A short English work document (an email, a memo, a notice, a WhatsApp message from a partner, minutes…) of 80 to 200 words as "sentences" (one sentence each). "statements": each one true, false or not_given against the document; for true and false, "evidence" = the index of the sentence that proves it; not_given statements are plausible but the document really says nothing about them. Mix the three answers. The number of items = the number of statements.`,
  match_pairs: `Type: matching pairs. Pairs that make sense together: an English expression and its French translation, a word and its English definition, a question and its reply, a situation and the right phrase… (choose what fits the topic best; the same kind for every pair). Every left side unique, every right side unique, and each right side matches only its own left side. "explanation": a short French note. The number of items = the number of pairs.`,
  sentence_builder: `Type: sentence builder (put the words in order). Useful English sentences on the topic, 4 to 12 words each. "tiles": the sentence cut into tiles IN THE RIGHT ORDER (usually one word per tile; keep a fixed phrase or a name together, and put the final punctuation on the last tile), at least 3 and at most 12 tiles; capitals as in the right sentence. "alternatives": other word orders that are also correct and natural, as plain sentences (empty when there is none). "translation": the French translation (shown as the prompt). "explanation": in French, the word-order rule. The number of items = the number of sentences.`,
  dictation: `Type: dictation. Sentences one person says in the situation (a voice note, instructions on the phone…), 6 to 16 words each, that a learner at the level can write from hearing; useful professional phrases; spelling of the variety. "speaker": who says them (name, accent of their nationality, gender). "translation": the French translation of each sentence. The number of items = the number of sentences.`,
  writing_task: `Type: writing task. The learner writes a short professional text (an email, a WhatsApp message, a summary, a short report) in English, which a coach corrects. "promptFr": the situation and the task, in French, with who writes to whom and why. "checklist": the points the text must cover, in French. "minWords" / "maxWords": realistic for the level (A2: 40-80, B1: 60-120, B2: 100-180, C1: 150-250). "modelAnswer": a model answer in English at the level.`,
  role_play: `Type: AI role-play (a spoken call with an AI playing a counterpart). "situationFr": what the learner reads first, in French. "aiRole": who the AI plays (name, job, nationality, personality, what they want). "learnerRole": who the learner is (a competent professional). "setting": where and when, the channel (phone, video call, visit). "goals": what the learner must achieve in the call (short, checkable). "targetPhrases": 4 to 6 useful English phrases. "twists": 1 or 2 surprises the AI brings up. "openingLine": the AI's first words. "difficulty": 1 (very patient) to 5 (tough), matching the level and difficulty. "maxMinutes": 3 or 5 for A1-B1, 5 or 8 above. "aiAccent" / "aiGender": the AI's voice. The number of items = the number of goals.`,
};

const settingText = (s: Setting | "") => (s ? `${s} (${SETTING_LABEL[s]})` : "");

type Place = { setting: Setting; country: string; city: string; variety: Variety | "" };
const placeLines = (p: Place) => [
  `Setting: ${settingText(p.setting)}`,
  p.country ? `Country: ${COUNTRY_NAME[p.country] ?? p.country} (${p.country})` : "Country: choose one from the charter for this setting, varying from one activity to the next.",
  p.city ? `City: ${p.city}` : "City: choose one that fits the country and setting.",
  p.variety ? `English variety of the English speakers: ${p.variety} (${VARIETY_LABEL[p.variety as Variety]})` : "English variety: choose the one that fits the situation.",
];

/** The request (user message) for a generation. */
export function generateRequest(p: GenerateParams & { setting: Setting; examples: string[] }): string {
  return [
    TYPE_RULES[p.type],
    `Number of items: ${p.count}`,
    `CEFR level: ${p.level || "B1"} · difficulty: ${p.difficulty}`,
    p.theme ? `Theme: ${p.theme}` : "",
    `Topic / situation: ${p.topic}`,
    p.sector ? `Job or sector: ${p.sector}` : "",
    ...placeLines(p),
    p.characters ? `Characters: ${p.characters}` : "",
    p.examples.length ? `Activities of this type already published by Coach Ish (match their style and length, don't reuse their content):\n${p.examples.map((e, i) => `<example ${i + 1}>\n${e}\n</example ${i + 1}>`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const ITEM_NOTE: Partial<Record<StudioType, string>> = {
  fill_gaps: "A blank is an answer in [square brackets], counted in reading order; you may rewrite the sentence that holds it (keep the explanations in the same order as the blanks).",
  listen_choose: "If a new or changed question needs it, you may change or add a script line (and update the questions' \"line\").",
  true_false_ng: "If a new statement needs it, you may change one document sentence (and update the evidence indexes).",
};

/** An AI edit of an existing activity (spec §4.2): one item or the whole activity. */
export function reviseRequest(p: { type: StudioType; draft: unknown; count: number; level: string; setting: string; action: ReviseAction; target: string | null; text: string }): string {
  const t = p.target ? `${p.target}` : "the whole activity";
  const extra = p.text && p.action !== "instruction" ? ` Also: « ${p.text} ».` : "";
  const task: Record<ReviseAction, string> = {
    regenerate: p.target
      ? `Replace ${t} with a new one: it tests the same kind of point and fits the same situation, but differs from the current one and from the other items. Keep every other item exactly as it is.`
      : "Write a new version of the whole activity: same topic, type, level, setting and number of items, with new content.",
    easier: `Make ${t} easier, at the low end of ${p.level || "the level"} (simpler words and grammar, shorter sentences, clearer wrong answers), without changing what it tests.`,
    harder: `Make ${t} harder, at the top end of ${p.level || "the level"} (richer language, closer wrong answers), without changing what it tests.`,
    context: `Change the context of ${t}: a different place, names and local details that fit the charter and the activity's setting (${p.setting || "not tagged"}). Keep the language point and the difficulty.`,
    instruction: `Apply this instruction to ${t}: « ${p.text} ».`,
  };
  return [
    "You are editing an existing activity, given below as JSON in the exact format you return. Return the COMPLETE activity in that format.",
    `Task: ${task[p.action]}${extra}`,
    "Change only what the task needs. Copy everything else exactly as it is: same wording, same order, same number of items (unless the task says otherwise). Keep the charter, the type rules below and the language level. If you change the place, update country / city / variety and the title.",
    p.target && ITEM_NOTE[p.type] ? ITEM_NOTE[p.type]! : "",
    TYPE_RULES[p.type],
    `Number of items: ${p.count}`,
    `CEFR level: ${p.level || "B1"}`,
    `<activity>\n${JSON.stringify(p.draft, null, 1)}\n</activity>`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** « Create a variant » (spec §4.1): the same activity in another context and / or at another level. */
export function variantRequest(p: Place & { type: StudioType; draft: unknown; count: number; level: string; difficulty: Difficulty; text: string }): string {
  return [
    "Write a VARIANT of the activity below (given as JSON in the exact format you return): same type, same language point, same structure and number of items, but a new situation in the context given here, with new names, places and details. Rewrite the wording where the new context or level needs it. It must not read like a copy with names swapped.",
    p.text ? `Also: « ${p.text} »` : "",
    TYPE_RULES[p.type],
    `Number of items: ${p.count}`,
    `CEFR level: ${p.level || "B1"} · difficulty: ${p.difficulty}`,
    ...placeLines(p),
    `<activity>\n${JSON.stringify(p.draft, null, 1)}\n</activity>`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const REVIEW_SYSTEM = `You review a professional English practice activity written for French-speaking professionals in francophone West Africa, against the context charter below. You did not write it. Be precise and useful: report real problems only, never matters of taste.

1. Context: anything against the charter for the activity's setting: infrastructure that doesn't exist there (tram, subway, snow… in the local setting), inconsistent money (dollars in a maquis), weather, a city that isn't in the country, Western references presented as the norm, alcohol as the default, clichés, pity, exoticism, stereotypes, real brands or people, divisive topics, African characters shown as needing help.
2. English variety: spelling not consistent with the variety (mixing organize / organise…), vocabulary of another variety without reason.
3. Language: English mistakes, unnatural English, French mistakes in the French parts.
4. Level: estimate the CEFR level of the vocabulary and grammar used (A1, A2, B1, B2, C1) and say why in one English sentence.

For each problem: "item" = where it is (e.g. "Question 3", "Blank 5", "Line 2", "Title"); "quote" = the exact words as written in the activity (copied character for character, short, so they can be found and replaced; "" if the problem is an absence); "problem" = what's wrong, one short English sentence; "suggestion" = the replacement text for the quote (same scope, ready to paste; "" if there is no simple replacement). Write the issues in English.`;

export const SOLVE_SYSTEM = `You are an expert English teacher taking an exercise as a learner would, to check its answer key. You don't see the key. For each item, give the answer you think is right ("answer", exactly in the format asked), and in "alsoDefensible" any OTHER answer that a careful teacher would also have to accept (empty when there is none). "note": one short English sentence only when the item is ambiguous, impossible or has a problem; otherwise "". Item numbers start at 1.`;
