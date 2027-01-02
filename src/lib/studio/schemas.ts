import * as z from "zod/v4";
import { docSentences, parseGaps, sentenceTiles, sentenceText, type SentenceContent, type SentenceItem, type ActivityContent, type DictationItem, type GapsContent, type ListeningContent, type MatchContent, type MatchPair, type McqContent, type ErrorContent, parseErrorItem, type TfngContent, TFNG_LABEL } from "@/lib/lab/types";
import { plainText } from "@/lib/rich-text";
import { VARIETIES } from "./charter";
import { ACCENTS, type ScriptLine, type StudioSpeaker, type StudioType } from "./types";

/*
 * Content Studio — what the AI returns for each type (structured output, Zod), how it becomes Lab
 * content, and the readable / blind renderings used by the checks. Server only (rich-text).
 */

const fr = z.string().describe("French");
const accent = z.enum(ACCENTS);
const gender = z.enum(["female", "male"]);
const Common = {
  title: z.string().describe("Short activity title in French (learners see it), e.g. « Préparer la visio avec Mark Bell »"),
  instructions: fr.describe("One-sentence instruction for the learner, in French"),
  maelTip: fr.describe("« Le conseil de Coach Ish »: one practical tip in French, shown after the exercise"),
  durationMin: z.number().int().describe("Estimated minutes, 3 to 12"),
  country: z.string().describe("ISO code of the country where the scene happens"),
  city: z.string(),
  variety: z.enum(VARIETIES).describe("The English variety of the English speakers (the one requested, or the one you chose)"),
};

export const OUTPUT: Record<StudioType, z.ZodObject> = {
  fill_gaps: z.object({
    ...Common,
    lines: z.array(z.string()).describe("The text, one sentence or short paragraph per entry, each answer in [square brackets], alternatives separated by |"),
    explanations: z.array(fr).describe("One short French explanation per blank, in reading order"),
    distractors: z.array(z.string()).describe("2 to 6 wrong words for the word bank (plausible, same category)"),
  }),
  error_correction: z.object({
    ...Common,
    items: z.array(
      z.object({
        sentence: z.string().describe("The English sentence WITH its one mistake"),
        error: z.string().describe("The exact wrong words as written in the sentence"),
        corrections: z.array(z.string()).describe("What replaces the wrong words, most natural first"),
        explanation: fr,
      }),
    ),
  }),
  mcq: z.object({
    ...Common,
    questions: z.array(
      z.object({
        text: z.string().describe("Question in English; « ___ » for a blank"),
        options: z.array(z.string()).describe("3 or 4 answers in English, the right one first"),
        explanation: fr,
      }),
    ),
  }),
  listen_choose: z.object({
    ...Common,
    situationFr: fr.describe("2-3 French sentences setting the scene before listening"),
    speakers: z.array(z.object({ name: z.string(), role: z.string(), accent, gender })),
    script: z.array(z.object({ speaker: z.string().describe("A speaker's name"), text: z.string() })),
    questions: z.array(
      z.object({
        text: z.string().describe("Question in English"),
        options: z.array(z.string()).describe("3 or 4 answers in English, the right one first"),
        explanation: fr,
        line: z.number().int().describe("0-based index of the script line where the answer is heard"),
      }),
    ),
  }),
  true_false_ng: z.object({
    ...Common,
    docTitle: fr.describe("What the document is, in French, e.g. « E-mail de Mark Bell »"),
    sentences: z.array(z.string()).describe("The English work document (email, memo, notice…), one sentence per entry"),
    statements: z.array(
      z.object({
        text: z.string(),
        answer: z.enum(["true", "false", "not_given"]),
        evidence: z.number().int().describe("0-based index of the sentence that proves it; -1 for not_given"),
        explanation: fr,
      }),
    ),
  }),
  match_pairs: z.object({
    ...Common,
    pairs: z.array(z.object({ left: z.string().describe("English word, phrase or situation"), right: z.string().describe("Its translation, definition or reply"), explanation: fr })),
  }),
  sentence_builder: z.object({
    ...Common,
    items: z.array(
      z.object({
        tiles: z.array(z.string()).describe("The sentence's tiles in the right order"),
        alternatives: z.array(z.string()).describe("Other correct word orders, as plain sentences"),
        translation: fr,
        explanation: fr,
      }),
    ),
  }),
  dictation: z.object({
    ...Common,
    speaker: z.object({ name: z.string(), accent, gender }),
    items: z.array(z.object({ text: z.string().describe("English sentence to type"), translation: fr })),
  }),
  writing_task: z.object({
    ...Common,
    promptFr: fr.describe("The task in French: who writes to whom, why, what to include (2-5 sentences)"),
    checklist: z.array(fr).describe("2 to 5 points the text must cover, in French"),
    minWords: z.number().int(),
    maxWords: z.number().int(),
    modelAnswer: z.string().describe("A model answer in English"),
  }),
  role_play: z.object({
    ...Common,
    situationFr: fr.describe("2-4 French sentences the learner reads first"),
    aiRole: z.string().describe("Who the AI plays, in English (name, job, personality, nationality)"),
    learnerRole: z.string(),
    setting: z.string(),
    goals: z.array(z.string()).describe("The learner's mission, short English sentences"),
    targetPhrases: z.array(z.string()),
    twists: z.array(z.string()).describe("1-2 surprises the AI brings up, hidden from the learner"),
    openingLine: z.string(),
    difficulty: z.number().int().describe("1 to 5"),
    maxMinutes: z.number().int().describe("3, 5, 8 or 10"),
    aiAccent: accent,
    aiGender: gender,
  }),
};

export type Draft = Record<string, unknown> & { title: string; instructions: string; maelTip: string; durationMin: number; country: string; city: string; variety?: string };

const letters = "abcdef";
const paragraphs = (s: string) => `<p>${s.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`;
const arr = <T>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);

/** The AI's draft → Lab content (before `cleanContent`), plus the listening script / voices kept in `Activity.studio`. */
export function toLab(type: StudioType, d: Draft): { content: Record<string, unknown>; speakers: StudioSpeaker[]; script: ScriptLine[]; questionLines?: number[] } {
  const none = { speakers: [] as StudioSpeaker[], script: [] as ScriptLine[] };
  switch (type) {
    case "fill_gaps": {
      const lines = arr<string>(d.lines).map((l) => l.replace(/[@\r\n]/g, " ").trim()).filter(Boolean);
      return { content: { text: lines.join("\n"), explanations: arr<string>(d.explanations), distractors: arr<string>(d.distractors), wordBank: arr(d.distractors).length > 0, hint: "letters", typos: true } satisfies Partial<GapsContent>, ...none };
    }
    case "error_correction":
      return { content: { items: arr<{ sentence: string; error: string; corrections: string[]; explanation: string }>(d.items).flatMap((it, i) => errorItem(it, i)) } satisfies ErrorContent, ...none };
    case "mcq":
      return { content: { questions: arr<{ text: string; options: string[]; explanation: string }>(d.questions).map((q, i) => ({ id: `m${i + 1}`, text: q.text, ...shuffled(q.options), explanation: q.explanation })) } satisfies McqContent, ...none };
    case "listen_choose": {
      const speakers = arr<{ name: string; role: string; accent: StudioSpeaker["accent"]; gender: StudioSpeaker["gender"] }>(d.speakers).map((s) => ({ ...s, voiceId: "", voiceName: "" }));
      const script = arr<ScriptLine>(d.script).filter((l) => l.text?.trim());
      const questions = arr<{ text: string; options: string[]; explanation: string; line: number }>(d.questions).map((q, i) => {
        // The AI writes the right answer first: shuffle so it isn't always A.
        const texts = q.options.slice(0, 4);
        const order = texts.map((_, k) => k).sort(() => Math.random() - 0.5);
        const options = order.map((k, pos) => ({ id: letters[pos], text: texts[k] }));
        return { id: `q${i + 1}`, text: q.text, options, correctOptionId: letters[order.indexOf(0)], explanation: q.explanation, startS: null };
      });
      const questionLines = arr<{ line: number }>(d.questions).map((q) => Math.max(0, Math.min(script.length - 1, Number(q.line) || 0)));
      return { content: { context: paragraphs(String(d.situationFr ?? "")), transcript: transcriptOf(script), maxPlays: 0, questions } satisfies Partial<ListeningContent>, speakers, script, questionLines };
    }
    case "true_false_ng": {
      const sentences = arr<string>(d.sentences).map((s) => s.replace(/\n/g, " ").trim()).filter(Boolean);
      const statements = arr<{ text: string; answer: "true" | "false" | "not_given"; evidence: number; explanation: string }>(d.statements).map((s, i) => ({
        id: `t${i + 1}`,
        text: s.text,
        answer: s.answer,
        evidence: s.answer === "not_given" || s.evidence < 0 ? null : s.evidence,
        explanation: s.explanation,
      }));
      return { content: { docTitle: String(d.docTitle ?? ""), text: sentences.join("\n"), statements } satisfies Partial<TfngContent>, ...none };
    }
    case "match_pairs":
      return { content: { pairs: arr<{ left: string; right: string; explanation: string }>(d.pairs).map((p, i) => ({ id: `p${i + 1}`, ...p, audioMediaId: "" })), perScreen: 5 } satisfies Partial<MatchContent>, ...none };
    case "sentence_builder": {
      const tile = (t: string) => String(t ?? "").replace(/\//g, " ").replace(/\s+/g, " ").trim();
      const items = arr<{ tiles: string[]; alternatives: string[]; translation: string; explanation: string }>(d.items).map((it, i) => ({
        id: `s${i + 1}`,
        sentence: arr<string>(it.tiles).map(tile).filter(Boolean).join(" / "),
        translation: String(it.translation ?? ""),
        distractors: [],
        alternatives: arr<string>(it.alternatives),
        explanation: String(it.explanation ?? ""),
        audioMediaId: "",
      }));
      return { content: { items, audioWhen: "after" } satisfies SentenceContent, ...none };
    }
    case "dictation": {
      const sp = (d.speaker ?? {}) as { name?: string; accent?: StudioSpeaker["accent"]; gender?: StudioSpeaker["gender"] };
      const speakers: StudioSpeaker[] = [{ name: sp.name || "Speaker", role: "", accent: sp.accent ?? "american", gender: sp.gender ?? "", voiceId: "", voiceName: "" }];
      return { content: { items: arr<{ text: string; translation: string }>(d.items).map((it, i) => ({ id: `d${i + 1}`, ...it, audioMediaId: "" })), maxPlays: 0 }, speakers, script: [] };
    }
    case "writing_task":
      return { content: { prompt: paragraphs(String(d.promptFr ?? "")), checklist: arr<string>(d.checklist), minWords: d.minWords, maxWords: d.maxWords, modelAnswer: String(d.modelAnswer ?? "") }, ...none };
    case "role_play": {
      const speakers: StudioSpeaker[] = [{ name: String(d.aiRole ?? "").split(",")[0].slice(0, 60) || "AI", role: "AI partner", accent: (d.aiAccent as StudioSpeaker["accent"]) ?? "american", gender: (d.aiGender as StudioSpeaker["gender"]) ?? "", voiceId: "", voiceName: "" }];
      return {
        content: {
          situation: paragraphs(String(d.situationFr ?? "")),
          aiRole: d.aiRole,
          learnerRole: d.learnerRole,
          setting: d.setting,
          goals: d.goals,
          targetPhrases: d.targetPhrases,
          twists: d.twists,
          openingLine: d.openingLine,
          difficulty: d.difficulty,
          maxMinutes: d.maxMinutes,
        },
        speakers,
        script: [],
      };
    }
  }
}

/** The AI's sentence + wrong words + corrections → the Lab's `before [wrong => right | right2] after`; dropped when the wrong words aren't in the sentence. */
function errorItem(it: { sentence: string; error: string; corrections: string[]; explanation: string }, i: number): ErrorContent["items"] {
  const clean = (x: string) => String(x ?? "").replace(/[[\]|]|=>/g, " ").replace(/\s+/g, " ").trim();
  const sentence = clean(it.sentence);
  const wrong = clean(it.error);
  const rights = [...new Set(arr<string>(it.corrections).map(clean))].filter((r) => r !== wrong);
  const at = wrong ? sentence.indexOf(wrong) : -1;
  if (at < 0 || !rights.length) return [];
  const text = `${sentence.slice(0, at)}[${wrong} => ${rights.join(" | ")}]${sentence.slice(at + wrong.length)}`;
  return parseErrorItem(text) ? [{ id: `e${i + 1}`, text, explanation: String(it.explanation ?? "") }] : [];
}

/** The AI writes the right answer first: shuffled so it isn't always A (`correctOptionId` follows it). */
function shuffled(options: string[]) {
  const texts = options.slice(0, 5);
  const order = texts.map((_, k) => k).sort(() => Math.random() - 0.5);
  return { options: order.map((k, pos) => ({ id: letters[pos], text: texts[k] })), correctOptionId: letters[order.indexOf(0)] };
}

/** « Mark Bell: Good morning… » lines; with `times` (seconds per line) « [0:12] Mark Bell: … ». */
export function transcriptOf(script: ScriptLine[], times?: number[]): string {
  const ts = (s: number) => `[${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}] `;
  return script.map((l, i) => `${times ? ts(times[i] ?? 0) : ""}${l.speaker}: ${l.text}`).join("\n");
}

/** The activity as readable text, for the context / level review and the charter-word scan. */
export function readable(type: StudioType, content: unknown, title: string, script: ScriptLine[]): string {
  const c = content as Record<string, unknown>;
  const out: string[] = [`Title: ${title}`];
  switch (type) {
    case "fill_gaps": {
      const g = c as unknown as GapsContent;
      out.push(`Text (answers in brackets):\n${g.text}`);
      if (g.distractors?.length) out.push(`Word bank distractors: ${g.distractors.join(", ")}`);
      break;
    }
    case "error_correction":
      (c as unknown as ErrorContent).items.forEach((it, i) => {
        const p = parseErrorItem(it.text);
        if (p) out.push(`Sentence ${i + 1}: ${p.shown}\nMistake: « ${p.wrong || "(missing word)"} » → « ${p.rights.join(" » or « ")} » · right sentence: ${p.corrects[0]}`);
      });
      break;
    case "mcq":
      (c as unknown as McqContent).questions.forEach((q, i) => out.push(`Question ${i + 1}: ${q.text}\n${q.options.map((o) => `${o.id === q.correctOptionId ? "*" : "-"} ${o.text}`).join("\n")}`));
      break;
    case "listen_choose": {
      const l = c as unknown as ListeningContent;
      out.push(`Situation: ${plainText(l.context)}`, `Script:\n${script.length ? transcriptOf(script) : l.transcript}`);
      l.questions.forEach((q, i) => out.push(`Question ${i + 1}: ${q.text}\n${q.options.map((o) => `${o.id === q.correctOptionId ? "*" : "-"} ${o.text}`).join("\n")}`));
      break;
    }
    case "true_false_ng": {
      const t = c as unknown as TfngContent;
      out.push(`Document (${t.docTitle}):\n${t.text}`);
      t.statements.forEach((s, i) => out.push(`Statement ${i + 1}: ${s.text} → ${TFNG_LABEL[s.answer]}`));
      break;
    }
    case "match_pairs":
      (c as unknown as MatchContent).pairs.forEach((p, i) => out.push(`Pair ${i + 1}: ${p.left} = ${p.right}`));
      break;
    case "dictation":
      (c.items as { text: string; translation: string }[]).forEach((it, i) => out.push(`Sentence ${i + 1}: ${it.text}`));
      break;
    case "sentence_builder":
      (c as unknown as SentenceContent).items.forEach((it, i) => out.push(`Sentence ${i + 1}: ${sentenceText(it.sentence)}${it.alternatives.length ? ` (also: ${it.alternatives.join(" / ")})` : ""} · French: ${it.translation}`));
      break;
    case "writing_task":
      out.push(`Task (French): ${plainText(String(c.prompt ?? ""))}`, `Checklist: ${(c.checklist as string[]).join(" | ")}`, `Model answer:\n${c.modelAnswer}`);
      break;
    case "role_play":
      out.push(
        `Situation (French): ${plainText(String(c.situation ?? ""))}`,
        `AI plays: ${c.aiRole}`,
        `Learner plays: ${c.learnerRole}`,
        `Setting: ${c.setting}`,
        `Goals: ${(c.goals as string[]).join(" | ")}`,
        `Useful phrases: ${(c.targetPhrases as string[]).join(" | ")}`,
        `Twists: ${(c.twists as string[]).join(" | ")}`,
        `Opening line: ${c.openingLine}`,
      );
      break;
  }
  return out.join("\n\n");
}

/** A blind version of the exercise for the answer-key check, and the key to compare with. null = no key to check. */
export function blindView(type: StudioType, content: unknown, script: ScriptLine[]): { view: string; key: { item: string; answers: string[] }[] } | null {
  const c = content as Record<string, unknown>;
  switch (type) {
    case "fill_gaps": {
      const g = c as unknown as GapsContent;
      const { gaps } = parseGaps(g);
      let n = 0;
      const text = g.text.replace(/\[[^\[\]]*\]/g, () => `(${++n}) ______`);
      const bank = g.wordBank ? `\nWord bank: ${[...gaps.map((x) => x.answers[0]), ...(g.distractors ?? [])].sort().join(", ")}` : "";
      return { view: `Fill each numbered blank. Item n = blank (n).\n\n${text}${bank}`, key: gaps.map((x, i) => ({ item: `Blank ${i + 1}`, answers: x.answers })) };
    }
    case "error_correction": {
      const items = (c as unknown as ErrorContent).items.flatMap((it) => parseErrorItem(it.text) ?? []);
      return {
        view: `Each sentence has exactly one mistake. Answer with the whole corrected sentence. Item n = sentence n.\n\n${items.map((p, i) => `${i + 1}. ${p.shown}`).join("\n")}`,
        key: items.map((p, i) => ({ item: `Sentence ${i + 1}`, answers: p.corrects })),
      };
    }
    case "mcq": {
      const qs = (c as unknown as McqContent).questions;
      return {
        view: `Answer each question with the letter of the answer. Item n = question n.\n\n${qs.map((q, i) => `${i + 1}. ${q.text}\n${q.options.map((o) => `${o.id.toUpperCase()}) ${o.text}`).join("\n")}`).join("\n\n")}`,
        key: qs.map((q, i) => ({ item: `Question ${i + 1}`, answers: [q.correctOptionId.toUpperCase()] })),
      };
    }
    case "listen_choose": {
      const l = c as unknown as ListeningContent;
      const transcript = script.length ? transcriptOf(script) : l.transcript;
      return {
        view: `Transcript of the recording:\n${transcript}\n\nAnswer each question with the letter of the answer. Item n = question n.\n\n${l.questions.map((q, i) => `${i + 1}. ${q.text}\n${q.options.map((o) => `${o.id.toUpperCase()}) ${o.text}`).join("\n")}`).join("\n\n")}`,
        key: l.questions.map((q, i) => ({ item: `Question ${i + 1}`, answers: [q.correctOptionId.toUpperCase()] })),
      };
    }
    case "true_false_ng": {
      const t = c as unknown as TfngContent;
      return {
        view: `Document:\n${docSentences(t.text).join("\n")}\n\nFor each statement answer exactly true, false or not_given (not_given = the document doesn't say). Item n = statement n.\n\n${t.statements.map((s, i) => `${i + 1}. ${s.text}`).join("\n")}`,
        key: t.statements.map((s, i) => ({ item: `Statement ${i + 1}`, answers: [s.answer] })),
      };
    }
    case "match_pairs": {
      const pairs = (c as unknown as MatchContent).pairs;
      // Right side in a fixed shuffled order (reversed then rotated) so the order gives nothing away.
      const order = pairs.map((_, i) => i).reverse();
      order.push(...order.splice(0, Math.floor(order.length / 2)));
      const label = (k: number) => (k < 26 ? String.fromCharCode(65 + k) : `Z${k}`);
      return {
        view: `Match each numbered item with its lettered partner. Answer with the letter. Item n = item n.\n\n${pairs.map((p, i) => `${i + 1}. ${p.left}`).join("\n")}\n\n${order.map((pi, k) => `${label(k)}) ${pairs[pi].right}`).join("\n")}`,
        key: pairs.map((_, i) => ({ item: `Pair ${i + 1}`, answers: [label(order.indexOf(i))] })),
      };
    }
    case "sentence_builder": {
      const items = (c as unknown as SentenceContent).items;
      // Tiles in alphabetical order, so their order gives nothing away.
      return {
        view: `Put the words of each item in order to make a correct sentence. Answer with the whole sentence. Item n = item n.\n\n${items.map((it, i) => `${i + 1}. ${[...sentenceTiles(it.sentence)].sort((x, y) => x.localeCompare(y)).join(" / ")}`).join("\n")}`,
        key: items.map((it, i) => ({ item: `Sentence ${i + 1}`, answers: [sentenceText(it.sentence), ...it.alternatives] })),
      };
    }
    default:
      return null;
  }
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?;:"«»()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^not given$/, "not_given");

/** Compares the blind answers with the key: one issue per disagreement or other defensible answer. */
export function compareAnswers(
  key: { item: string; answers: string[] }[],
  got: { item: number; answer: string; alsoDefensible: string[]; note: string }[],
): { item: string; quote: string; problem: string; suggestion: string }[] {
  const out: { item: string; quote: string; problem: string; suggestion: string }[] = [];
  key.forEach((k, i) => {
    const g = got.find((x) => x.item === i + 1);
    if (!g || !g.answer.trim()) return; // the checker didn't answer: nothing to compare
    const ok = k.answers.map(norm);
    if (!ok.includes(norm(g.answer)))
      out.push({ item: k.item, quote: k.answers[0], problem: `An independent check answered « ${g.answer} », the key says « ${k.answers.join(" / ")} ».${g.note ? ` ${g.note}` : ""}`, suggestion: "" });
    const other = (g.alsoDefensible ?? []).filter((a) => a.trim() && !ok.includes(norm(a)));
    if (other.length) out.push({ item: k.item, quote: k.answers[0], problem: `Another answer could also be defended: « ${other.join(" », « ")} ».${g.note ? ` ${g.note}` : ""}`, suggestion: "" });
  });
  return out;
}

/** Labels of what `contentProblem` says about missing audio (reported apart: audio comes after the text). */
export const isAudioProblem = (p: string | null) => !!p && /audio/i.test(p);

export type LabContentOf<T extends StudioType> = ActivityContent[T];

// ── AI edits and variants: Lab activity → the AI's format, and back without losing media ──

type Activityish = { title: string; instructions?: string | null; maelTip?: string | null; durationMin?: number | null; content: unknown; context?: { country?: string | null; city?: string | null; variety?: string | null } | null; studio?: unknown };

/** A listening's script: the Studio's, else read back from the transcript (« [0:12] Name: text » lines). */
export function scriptOf(type: string, content: unknown, studio: Partial<StudioInfoLike> | null): ScriptLine[] {
  if (studio?.script?.length) return studio.script;
  if (type !== "listen_choose") return [];
  return String((content as ListeningContent).transcript ?? "")
    .split("\n")
    .map((l) => l.replace(/^\s*\[\d+:\d{2}\]\s*/, "").trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^([^:]{1,40}):\s*(.+)$/);
      return m ? { speaker: m[1].trim(), text: m[2].trim() } : { speaker: "Speaker", text: l };
    });
}
type StudioInfoLike = { script: ScriptLine[]; speakers: StudioSpeaker[]; questionLines: number[]; lineTimes?: number[]; audioHash: string };

/** The activity in the same shape the AI returns (so it can edit it and send it back). */
export function labToDraft(type: StudioType, a: Activityish): Draft {
  const c = a.content as Record<string, unknown>;
  const st = (a.studio ?? null) as Partial<StudioInfoLike> | null;
  const script = scriptOf(type, c, st);
  const speakers = st?.speakers?.length ? st.speakers : [...new Set(script.map((l) => l.speaker))].map((name) => ({ name, role: "", accent: "other" as const, gender: "" as const, voiceId: "", voiceName: "" }));
  const sp = (s: StudioSpeaker) => ({ name: s.name, role: s.role, accent: s.accent, gender: s.gender || "female" });
  const common = {
    title: a.title,
    instructions: a.instructions ?? "",
    maelTip: a.maelTip ?? "",
    durationMin: a.durationMin ?? 5,
    country: a.context?.country ?? "",
    city: a.context?.city ?? "",
    variety: (VARIETIES as readonly string[]).includes(a.context?.variety ?? "") ? a.context!.variety! : "international",
  };
  switch (type) {
    case "fill_gaps": {
      const g = c as unknown as GapsContent;
      return { ...common, lines: g.text.split("\n").map((l) => l.trim()).filter(Boolean), explanations: g.explanations ?? [], distractors: g.distractors ?? [] };
    }
    case "listen_choose": {
      const l = c as unknown as ListeningContent;
      return {
        ...common,
        situationFr: plainText(l.context ?? ""),
        speakers: speakers.map(sp),
        script,
        questions: l.questions.map((q, i) => {
          const right = q.options.find((o) => o.id === q.correctOptionId);
          return { text: q.text, options: [right, ...q.options.filter((o) => o !== right)].filter(Boolean).map((o) => o!.text), explanation: q.explanation ?? "", line: st?.questionLines?.[i] ?? 0 };
        }),
      };
    }
    case "error_correction":
      return {
        ...common,
        items: (c as unknown as ErrorContent).items.flatMap((it) => {
          const p = parseErrorItem(it.text);
          if (!p) return [];
          if (p.wrong) return [{ sentence: p.shown, error: p.wrong, corrections: p.rights, explanation: it.explanation ?? "" }];
          // A missing word: the AI's format needs wrong words, so take the word after the gap (or before it, at the end).
          const k = p.wrongFrom < p.words.length ? p.wrongFrom : p.wrongFrom - 1;
          const w = p.words[k] ?? "";
          return [{ sentence: p.shown, error: w, corrections: p.rights.map((r) => (k === p.wrongFrom ? `${r} ${w}` : `${w} ${r}`)), explanation: it.explanation ?? "" }];
        }),
      };
    case "mcq":
      return {
        ...common,
        questions: (c as unknown as McqContent).questions.map((q) => {
          const right = q.options.find((o) => o.id === q.correctOptionId);
          return { text: q.text, options: [right, ...q.options.filter((o) => o !== right)].filter(Boolean).map((o) => o!.text), explanation: q.explanation ?? "" };
        }),
      };
    case "true_false_ng": {
      const t = c as unknown as TfngContent;
      return { ...common, docTitle: t.docTitle, sentences: docSentences(t.text), statements: t.statements.map((s) => ({ text: s.text, answer: s.answer, evidence: s.evidence ?? -1, explanation: s.explanation ?? "" })) };
    }
    case "match_pairs":
      return { ...common, pairs: (c as unknown as MatchContent).pairs.map((p) => ({ left: p.left, right: p.right, explanation: p.explanation ?? "" })) };
    case "sentence_builder":
      return {
        ...common,
        items: (c as unknown as SentenceContent).items.map((it) => ({ tiles: sentenceTiles(it.sentence), alternatives: it.alternatives ?? [], translation: it.translation ?? "", explanation: it.explanation ?? "" })),
      };
    case "dictation": {
      const s = speakers[0];
      return { ...common, speaker: { name: s?.name ?? "Speaker", accent: s?.accent ?? "american", gender: s?.gender || "female" }, items: (c.items as { text: string; translation: string }[]).map((i) => ({ text: i.text, translation: i.translation ?? "" })) };
    }
    case "writing_task":
      return { ...common, promptFr: plainText(String(c.prompt ?? "")), checklist: arr<string>(c.checklist), minWords: Number(c.minWords) || 60, maxWords: Number(c.maxWords) || 120, modelAnswer: String(c.modelAnswer ?? "") };
    case "role_play": {
      const s = speakers[0];
      return {
        ...common,
        situationFr: plainText(String(c.situation ?? "")),
        aiRole: c.aiRole,
        learnerRole: c.learnerRole,
        setting: c.setting,
        goals: arr<string>(c.goals),
        targetPhrases: arr<string>(c.targetPhrases),
        twists: arr<string>(c.twists),
        openingLine: c.openingLine,
        difficulty: c.difficulty,
        maxMinutes: c.maxMinutes,
        aiAccent: s?.accent ?? "american",
        aiGender: s?.gender || "female",
      } as Draft;
    }
  }
}

/** The items an AI edit can target, in order (« Question 3 », « Blank 5 »…), with a short preview. */
export function draftItems(type: StudioType, d: Draft): { label: string; preview: string }[] {
  const cut = (s: string) => (s.length > 70 ? `${s.slice(0, 67)}…` : s);
  switch (type) {
    case "fill_gaps":
      return [...arr<string>(d.lines).join("\n").matchAll(/\[([^\]]*)\]/g)].map((m, i) => ({ label: `Blank ${i + 1}`, preview: `[${m[1].split("|")[0]}]` }));
    case "error_correction":
      return arr<{ sentence: string }>(d.items).map((it, i) => ({ label: `Sentence ${i + 1}`, preview: cut(it.sentence) }));
    case "mcq":
    case "listen_choose":
      return arr<{ text: string }>(d.questions).map((q, i) => ({ label: `Question ${i + 1}`, preview: cut(q.text) }));
    case "true_false_ng":
      return arr<{ text: string }>(d.statements).map((s, i) => ({ label: `Statement ${i + 1}`, preview: cut(s.text) }));
    case "match_pairs":
      return arr<{ left: string; right: string }>(d.pairs).map((p, i) => ({ label: `Pair ${i + 1}`, preview: cut(`${p.left} = ${p.right}`) }));
    case "dictation":
      return arr<{ text: string }>(d.items).map((s, i) => ({ label: `Sentence ${i + 1}`, preview: cut(s.text) }));
    case "sentence_builder":
      return arr<{ tiles: string[] }>(d.items).map((s, i) => ({ label: `Sentence ${i + 1}`, preview: cut(arr<string>(s.tiles).join(" ")) }));
    case "role_play":
      return arr<string>(d.goals).map((g, i) => ({ label: `Goal ${i + 1}`, preview: cut(g) }));
    case "writing_task":
      return [];
  }
}

/** Number of items of a draft (for the AI's « Number of items »). */
export const draftCount = (type: StudioType, d: Draft) => (type === "writing_task" ? 1 : draftItems(type, d).length);

const sameText = (x: string, y: string) => x.trim() === y.trim();

/**
 * The AI's edited activity merged over the previous content: settings the AI doesn't see (word bank,
 * plays, pairs per screen, pictures, the role-play's voice…) and every audio that still matches its
 * text are kept; audio that no longer matches is dropped (the checks then ask for it again).
 */
export function mergeLab(type: StudioType, old: { content: unknown; studio: Partial<StudioInfoLike> | null }, lab: ReturnType<typeof toLab>): { content: Record<string, unknown>; speakers: StudioSpeaker[]; script: ScriptLine[]; questionLines: number[]; lineTimes: number[]; audioHash: string } {
  const o = (old.content ?? {}) as Record<string, unknown>;
  const st = old.studio;
  const c = { ...lab.content };
  const speakers = lab.speakers.map((s) => {
    const was = st?.speakers?.find((x) => x.name === s.name);
    return was ? { ...s, voiceId: was.voiceId, voiceName: was.voiceName } : s;
  });
  const keepRich = (field: string) => {
    if (typeof o[field] === "string" && sameText(plainText(String(o[field])), plainText(String(c[field] ?? "")))) c[field] = o[field];
  };
  let lineTimes: number[] = [];
  let audioHash = st?.audioHash ?? "";
  switch (type) {
    case "fill_gaps":
      Object.assign(c, { hint: o.hint ?? c.hint, typos: o.typos ?? c.typos, wordBank: (o.wordBank ?? c.wordBank) && arr(c.distractors).length > 0 });
      break;
    case "listen_choose": {
      const ol = o as unknown as ListeningContent;
      keepRich("context");
      const oldScript = scriptOf(type, o, st ?? null);
      const scriptSame = JSON.stringify(oldScript) === JSON.stringify(lab.script);
      lineTimes = scriptSame ? (st?.lineTimes ?? []) : [];
      if (scriptSame && ol.audioMediaId) Object.assign(c, { audioMediaId: ol.audioMediaId, audioDurationS: ol.audioDurationS, transcript: ol.transcript });
      else audioHash = "";
      c.maxPlays = ol.maxPlays ?? 0;
      const lines = lab.questionLines ?? [];
      c.questions = (c.questions as ListeningContent["questions"]).map((q, i) => {
        const was = ol.questions?.find((x) => sameText(x.text, q.text) && x.options.length === q.options.length && x.options.every((xo) => q.options.some((qo) => sameText(qo.text, xo.text))));
        const startS = scriptSame ? (was?.startS ?? lineTimes[lines[i]] ?? null) : null;
        return was ? { ...was, id: q.id, explanation: q.explanation, startS } : { ...q, startS };
      });
      break;
    }
    case "mcq": {
      // A question that didn't change keeps its answers' order.
      const was = arr<McqContent["questions"][number]>(o.questions);
      c.questions = arr<McqContent["questions"][number]>(c.questions).map((q) => {
        const same = was.find((x) => sameText(x.text, q.text) && x.options.length === q.options.length && x.options.every((xo) => q.options.some((qo) => sameText(qo.text, xo.text))));
        return same ? { ...same, id: q.id, explanation: q.explanation } : q;
      });
      break;
    }
    case "true_false_ng":
      Object.assign(c, { imageMediaId: o.imageMediaId ?? "", imageAlt: o.imageAlt ?? "" });
      break;
    case "match_pairs": {
      const was = arr<MatchPair>(o.pairs);
      c.pairs = arr<MatchPair>(c.pairs).map((p) => ({ ...p, audioMediaId: was.find((w) => sameText(w.left, p.left))?.audioMediaId ?? "" }));
      c.perScreen = o.perScreen ?? c.perScreen;
      break;
    }
    case "dictation": {
      const was = arr<DictationItem>(o.items);
      const sameVoice = speakers[0]?.voiceId && speakers[0].voiceId === st?.speakers?.[0]?.voiceId;
      c.items = arr<DictationItem>(c.items).map((it) => ({ ...it, audioMediaId: sameVoice ? (was.find((w) => sameText(w.text, it.text))?.audioMediaId ?? "") : "" }));
      c.maxPlays = o.maxPlays ?? 0;
      break;
    }
    case "sentence_builder": {
      // A sentence that didn't change keeps its audio and distractors.
      const was = arr<SentenceItem>(o.items);
      c.items = arr<SentenceItem>(c.items).map((it) => {
        const same = was.find((w) => sameText(sentenceText(w.sentence), sentenceText(it.sentence)));
        return same ? { ...it, audioMediaId: same.audioMediaId, distractors: same.distractors } : it;
      });
      c.audioWhen = o.audioWhen ?? c.audioWhen;
      break;
    }
    case "writing_task":
      keepRich("prompt");
      c.imageMediaId = o.imageMediaId ?? "";
      break;
    case "role_play":
      keepRich("situation");
      Object.assign(c, { voiceId: o.voiceId ?? "", voiceName: o.voiceName ?? "", briefAudioMediaId: o.briefAudioMediaId ?? "", images: o.images ?? [], partnerPhotoMediaId: o.partnerPhotoMediaId ?? "", ambientMediaId: o.ambientMediaId ?? "", ambientPrompt: o.ambientPrompt ?? "", ambientLevel: o.ambientLevel ?? 2 });
      break;
  }
  return { content: c, speakers, script: lab.script, questionLines: lab.questionLines ?? [], lineTimes, audioHash };
}
