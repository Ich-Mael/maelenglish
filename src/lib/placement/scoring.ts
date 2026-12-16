import { CEFR, FORMS, GRAMMAR_GROUPS, LISTENING_GROUPS, PRON, VOCABULARY_GROUPS, activePron, formOf, type AudioInfo, type Cefr, type FormId, type Mcq } from "./bank";

/*
 * Placement test results (PLACEMENT_TEST_SPEC.md §7, adapted 2026-12-08 to 3 questions per level and
 * the speaking part with Team Ish). Deterministic, no AI, pure — tested in tests/placement.test.ts.
 * Levels are numbered Pré-A1 = 0, A1 = 1 … C1 = 5.
 */

export const LEVELS = ["Pré-A1", "A1", "A2", "B1", "B2", "C1"] as const;
export const levelName = (num: number, plus = false) => `${LEVELS[Math.max(0, Math.min(5, num))]}${plus && num >= 1 && num < 5 ? "+" : ""}`;
const cefrNum = (c: Cefr) => CEFR.indexOf(c) + 1;

export type Answers = Record<string, string | undefined>;
export type Count = { correct: number; total: number };
export type SectionResult = Count & { byLevel: Record<Cefr, Count>; num: number; plus: boolean; level: string };
export type SpeakingInput = { difficulty: number; scores: { grammar: number; vocabulary: number; fluency: number; goalCompletion: number } };
export type SelfAssessment = { sa1?: string; sa2?: number; sa3?: number };

export const PRIORITY_IDS = [
  "grammar_foundations",
  "verb_tenses",
  "complex_structures",
  "core_vocabulary",
  "advanced_vocabulary",
  "listening_details",
  "listening_gist_inference",
  "listening_gap",
  "speaking_practice",
  "pronunciation_sounds",
  "pronunciation_stress",
  "speaking_confidence",
] as const;
export type PriorityId = (typeof PRIORITY_IDS)[number] | "next_level";

export type ProgrammeId = "beginner" | "intermediate" | "advanced";
export type ProgrammeNote = "basics" | "near_intermediate" | "near_advanced" | "coaching" | null;

export type PlacementResult = {
  /** The level version taken (older results: none = the general test). */
  form?: FormId;
  /** The version looked too hard (« easier ») or too easy (« harder ») for the person. */
  formHint?: "easier" | "harder" | null;
  score: number;
  points: { grammar: number; vocabulary: number; listening: number; pronunciation: number };
  grammar: SectionResult;
  vocabulary: SectionResult;
  listening: SectionResult;
  groups: Record<string, Count>;
  pronunciation: { correct: number; total: number; readAloud: number | null; repeat?: number | null; combined: number | null; indicator: "good" | "to_work" | "priority" | null };
  overall: { m: number; num: number; plus: boolean; level: string };
  speaking: { num: number; plus: boolean; level: string; average: number; difficulty: number } | null;
  priorities: PriorityId[];
  strengths: string[];
  programme: ProgrammeId;
  programmeNote: ProgrammeNote;
  /** « Le coaching individuel est particulièrement utile… » under the programme. */
  coachingHint: boolean;
  perception: "under" | "over" | null;
  dontKnow: number;
};

const isRight = (items: { id: string; answer: string }[], a: Answers, id: string) => {
  const it = items.find((x) => x.id === id);
  return !!it && a[id] === it.answer;
};

function count(items: { id: string; answer: string }[], a: Answers, filter: (id: string) => boolean = () => true): Count {
  const xs = items.filter((i) => filter(i.id));
  return { correct: xs.filter((i) => a[i.id] === i.answer).length, total: xs.length };
}
const acc = (c: Count) => (c.total ? c.correct / c.total : 0);

/**
 * Level of one section (spec §7.2): a level is validated at ≥ 60 % (2 of 3, 3 of 5); the section's level
 * is the highest validated level with at most ONE lower level not validated; « + » when that level is
 * answered (nearly) without a mistake — ≥ 80 %: 3 of 3, 4 of 5 — and at least one question of the next
 * level is right. A level version (`levels`, 2026-12-16) only asks some levels: those below count as
 * validated, those above as not.
 */
export function sectionLevel(byLevel: Record<Cefr, Count>, levels: readonly Cefr[] = CEFR): { num: number; plus: boolean } {
  const lo = cefrNum(levels[0]);
  const hi = cefrNum(levels[levels.length - 1]);
  const ok = (n: number) => (n < lo ? true : n > hi ? false : acc(byLevel[CEFR[n - 1]]) >= 0.6);
  let num = 0;
  for (let n = 5; n >= 1; n--) {
    if (!ok(n)) continue;
    let misses = 0;
    for (let k = 1; k < n; k++) if (!ok(k)) misses++;
    if (misses <= 1) {
      num = n;
      break;
    }
  }
  const here = num ? byLevel[CEFR[num - 1]] : null;
  const next = num && num < 5 ? byLevel[CEFR[num]] : null;
  const plus = !!here && !!next && here.total > 0 && acc(here) >= 0.8 && next.correct >= 1;
  return { num, plus };
}

function section(items: Mcq[], a: Answers, levels: readonly Cefr[]): SectionResult {
  const byLevel = Object.fromEntries(CEFR.map((c) => [c, count(items, a, (id) => items.find((i) => i.id === id)!.cefr === c)])) as Record<Cefr, Count>;
  const { num, plus } = sectionLevel(byLevel, levels);
  return { ...count(items, a), byLevel, num, plus, level: levelName(num, plus) };
}

/** Overall level (spec §7.4): m = 0.35 × grammar + 0.25 × vocabulary + 0.40 × listening; floor(m + 0.2); « + » when m's decimal part is in [0.5, 0.8). */
export function overallLevel(g: number, v: number, l: number) {
  const m = Math.round((0.35 * g + 0.25 * v + 0.4 * l) * 1000) / 1000;
  const num = Math.min(5, Math.floor(m + 0.2));
  const frac = Math.round((m - Math.floor(m)) * 1000) / 1000;
  const plus = num >= 1 && num < 5 && frac >= 0.5 && frac < 0.8;
  return { m, num, plus, level: levelName(num, plus) };
}

/** The call's difficulty from the written level: Pré-A1 / A1 → 1, A2 → 2, B1 → 3, B2 → 4, C1 → 5. */
export const callDifficulty = (overallNum: number) => Math.max(1, Math.min(5, overallNum));

/**
 * Speaking level from the Team Ish call (indicative): the call's level d (= CEFR number) moved by the
 * debrief's mean of grammar, vocabulary, fluency and goals (0–10): ≥ 8 → d+ ; 6–7.9 → d ; 4–5.9 → d − 1 ; < 4 → d − 2.
 */
export function speakingLevel(s: SpeakingInput) {
  const xs = [s.scores.grammar, s.scores.vocabulary, s.scores.fluency, s.scores.goalCompletion].map((x) => Math.max(0, Math.min(10, Number(x) || 0)));
  const average = Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
  const d = Math.max(1, Math.min(5, Math.round(s.difficulty)));
  const num = Math.max(0, average >= 6 ? d : average >= 4 ? d - 1 : d - 2);
  const plus = average >= 8 && num < 5;
  return { num, plus, level: levelName(num, plus), average, difficulty: d };
}

const pronIndicator = (x: number | null) => (x === null ? null : x >= 0.8 ? "good" : x >= 0.5 ? "to_work" : "priority");

export function programmeFor(num: number, plus: boolean): { programme: ProgrammeId; note: ProgrammeNote } {
  if (num === 0) return { programme: "beginner", note: "basics" };
  if (num === 1 || (num === 2 && !plus)) return { programme: "beginner", note: null };
  if (num === 2) return { programme: "beginner", note: "near_intermediate" };
  if (num === 3) return { programme: "intermediate", note: plus ? "near_advanced" : null };
  if (num === 4) return { programme: "advanced", note: null };
  return { programme: "advanced", note: "coaching" };
}

const sa1Num = (v?: string) => (v === "none" ? 0 : v && (CEFR as readonly string[]).includes(v) ? cefrNum(v as Cefr) : null);

export function computeResult(input: { answers: Answers; audio: AudioInfo; form?: FormId; selfAssessment?: SelfAssessment; readAloud?: number | null; repeat?: number | null; speaking?: SpeakingInput | null }): PlacementResult {
  const a = input.answers;
  const form = formOf(input.form);
  const { grammar: GRAMMAR, vocabulary: VOCABULARY, levels } = form;
  const listeningItems = form.clips.flatMap((c) => c.items);
  const pron = activePron(input.audio);

  const grammar = section(GRAMMAR, a, levels);
  const vocabulary = section(VOCABULARY, a, levels);
  const listening = section(listeningItems, a, levels);

  const tagged = (items: Mcq[], tags: string[]) => count(items, a, (id) => items.find((i) => i.id === id)!.tags.some((t) => tags.includes(t)));
  const groups: Record<string, Count> = {
    ...Object.fromEntries(Object.entries(GRAMMAR_GROUPS).map(([k, tags]) => [k, tagged(GRAMMAR, tags)])),
    ...Object.fromEntries(Object.entries(VOCABULARY_GROUPS).map(([k, tags]) => [k, tagged(VOCABULARY, tags)])),
    ...Object.fromEntries(Object.entries(LISTENING_GROUPS).map(([k, tags]) => [`listening_${k}`, tagged(listeningItems, tags)])),
  };

  const pc = count(pron, a);
  const sounds = count(pron, a, (id) => ["P01", "P02", "P03"].includes(id));
  const stress = count(pron, a, (id) => ["P04", "P05", "P06"].includes(id));
  const pct = (x: number | null | undefined) => (x === null || x === undefined ? null : Math.max(0, Math.min(100, x)));
  const ra = pct(input.readAloud);
  const rep = pct(input.repeat);
  const pAcc = pc.total ? acc(pc) : null;
  // Pronunciation: the mean of what was measured — the listening items, « listen and repeat », the read-aloud (Premium).
  const parts = [pAcc, rep === null ? null : rep / 100, ra === null ? null : ra / 100].filter((x): x is number => x !== null);
  const combined = parts.length ? Math.round((parts.reduce((x, y) => x + y, 0) / parts.length) * 1000) / 1000 : null;
  const pronPoints = [pAcc, rep === null ? null : rep / 100].filter((x): x is number => x !== null);

  const points = {
    grammar: (grammar.correct / GRAMMAR.length) * 35,
    vocabulary: (vocabulary.correct / VOCABULARY.length) * 25,
    listening: (listening.correct / listeningItems.length) * 30,
    pronunciation: pronPoints.length ? (pronPoints.reduce((x, y) => x + y, 0) / pronPoints.length) * 10 : 0,
  };
  const score = Math.round(points.grammar + points.vocabulary + points.listening + points.pronunciation);

  const overall = overallLevel(grammar.num, vocabulary.num, listening.num);
  const speaking = input.speaking ? speakingLevel(input.speaking) : null;

  // Priorities (spec §7.5): each rule fired gives a gap (threshold − accuracy); top 3, ties in table order.
  const fired: { id: PriorityId; gap: number }[] = [];
  const rule = (id: PriorityId, relevant: boolean, c: Count | null, threshold: number) => {
    if (!relevant || !c || !c.total) return;
    const x = acc(c);
    if (x < threshold) fired.push({ id, gap: threshold - x });
  };
  rule("grammar_foundations", true, groups.foundations, 0.7);
  rule("verb_tenses", true, groups.verb_tenses, 0.6);
  rule("complex_structures", overall.num >= 3, groups.complex_structures, 0.5);
  rule("core_vocabulary", true, groups.core_business, 0.7);
  rule("advanced_vocabulary", overall.num >= 3, groups.advanced_business, 0.5);
  rule("listening_details", true, groups.listening_details, 0.6);
  rule("listening_gist_inference", overall.num >= 2, groups.listening_gist_inference, 0.5);
  if (listening.num <= (grammar.num + vocabulary.num) / 2 - 1) fired.push({ id: "listening_gap", gap: 0.5 });
  if (speaking && speaking.num <= overall.num - 1) fired.push({ id: "speaking_practice", gap: 0.5 });
  rule("pronunciation_sounds", true, sounds, 0.67);
  rule("pronunciation_stress", true, stress, 0.67);
  const sa = input.selfAssessment ?? {};
  const s1 = sa1Num(sa.sa1);
  if ((s1 !== null && s1 < overall.num - 1) || (typeof sa.sa2 === "number" && sa.sa2 <= 2)) fired.push({ id: "speaking_confidence", gap: 0.4 });
  const order = (id: PriorityId) => PRIORITY_IDS.indexOf(id as (typeof PRIORITY_IDS)[number]);
  const priorities: PriorityId[] = fired.length ? fired.sort((x, y) => y.gap - x.gap || order(x.id) - order(y.id)).slice(0, 3).map((f) => f.id) : ["next_level"];

  // Strengths (1 or 2): a section above the overall level, a group of ≥ 4 items at ≥ 80 %, good pronunciation, speaking above the written level.
  const strengths: string[] = [];
  for (const [k, s] of [["grammar", grammar], ["vocabulary", vocabulary], ["listening", listening]] as const) if (s.num >= overall.num + 1) strengths.push(`section:${k}`);
  if (speaking && speaking.num >= overall.num + 1) strengths.push("speaking");
  for (const [k, c] of Object.entries(groups)) if (c.total >= 4 && acc(c) >= 0.8) strengths.push(`group:${k}`);
  if (pronIndicator(combined) === "good") strengths.push("pronunciation");
  if (!strengths.length) strengths.push("motivation");

  const { programme, note } = programmeFor(overall.num, overall.plus);
  // Below the version's first level: an easier one fits better; its top level reached (Intermediate): the next one.
  const formHint = form.id === "general" ? null : overall.num < cefrNum(levels[0]) ? "easier" : form.id === "intermediate" && overall.num >= cefrNum(levels[levels.length - 1]) ? "harder" : null;
  const perception = s1 === null || Math.abs(s1 - overall.num) < 1 ? null : s1 < overall.num ? "under" : "over";
  const dontKnow = Object.values(a).filter((v) => v === "dont_know").length;

  return {
    form: form.id,
    formHint,
    score,
    points,
    grammar,
    vocabulary,
    listening,
    groups,
    pronunciation: { correct: pc.correct, total: pc.total, readAloud: ra, repeat: rep, combined, indicator: pronIndicator(combined) },
    overall,
    speaking,
    priorities,
    strengths: strengths.slice(0, 2),
    programme,
    programmeNote: note,
    coachingHint: priorities.some((p) => p === "listening_gap" || p === "speaking_confidence" || p === "speaking_practice"),
    perception,
    dontKnow,
  };
}

/** Every item with its answer (grading, coach view, item statistics). */
export const ALL_ITEMS = [...Object.values(FORMS()).flatMap((f) => [...f.grammar, ...f.vocabulary, ...f.clips.flatMap((c) => c.items)]), ...PRON];
export const itemById = (id: string) => ALL_ITEMS.find((i) => i.id === id);
export const isCorrect = (id: string, answer: string | undefined) => !!answer && isRight(ALL_ITEMS, { [id]: answer }, id);
export { PRON };
