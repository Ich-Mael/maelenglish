/*
 * Placement test question bank (PLACEMENT_TEST_SPEC.md §5, owner decisions 2026-12-08: written part
 * shortened to 3 questions per CEFR level, the listening clips voiced by Team Ish — Stacy, Maël,
 * Anisha — and guests). Pure data + helpers, safe to import on the server only: the answers and the
 * scripts must never reach the browser (`publicBank` strips them).
 * Any change to the items = a new version (`BANK_VERSION`), each attempt stores the version it used.
 */

import { GEN_REPEAT, INT_CLIPS, INT_GRAMMAR, INT_REPEAT, INT_VOCABULARY, UP_CLIPS, UP_GRAMMAR, UP_REPEAT, UP_VOCABULARY, type RepeatItem } from "./forms";

// The level versions added on 2026-12-16 (forms.ts) are new items with new ids: the original ones are
// unchanged, so the version (which also keys the generated audio) stays « v1 ».
export const BANK_VERSION = "v1";

export const CEFR = ["A1", "A2", "B1", "B2", "C1"] as const;
export type Cefr = (typeof CEFR)[number];

export type Option = { id: string; text: string };
export type Mcq = { id: string; cefr: Cefr; tags: string[]; stem: string; options: Option[]; answer: string };

/** A voice of the test (its ElevenLabs voice is chosen in Admin → Placement test → Audio). */
export const SPEAKERS = {
  narrator: { name: "Narrator", gender: "female", accent: "neutral" },
  stacy: { name: "Stacy (Team Ish)", gender: "female", accent: "West African" },
  anisha: { name: "Anisha (Team Ish)", gender: "female", accent: "neutral" },
  mael: { name: "Maël (Team Ish)", gender: "male", accent: "West African" },
  boateng: { name: "Mrs Boateng (hotel)", gender: "female", accent: "Ghanaian" },
  mariam: { name: "Mariam (bank)", gender: "female", accent: "West African" },
  mark: { name: "Mark Bell (donor)", gender: "male", accent: "British" },
} as const;
export type SpeakerId = keyof typeof SPEAKERS;

/** `id` = the unit (L1…L5); `audio` = its audio key when it differs (the level versions: « I-L1 », « U-L1 »…). */
export type Clip = { id: string; audio?: string; cefr: Cefr; title: string; speed: number; lines: { speaker: SpeakerId; text: string }[]; items: Mcq[] };
export const clipAudioKey = (c: Clip) => c.audio ?? c.id;

/** Pronunciation (listening): « single » = one audio; « ab » = two recordings A / B made by a person. */
export type PronItem = { id: string; tag: "sounds" | "word_stress" | "endings"; kind: "single" | "ab"; script: string; question: string; options: Option[]; answer: string };

const o = (...texts: string[]): Option[] => texts.map((text, i) => ({ id: "abcd"[i], text }));

// ── Section 1: grammar (15 questions, 3 per level) ──────────────────────────
export const GRAMMAR: Mcq[] = [
  { id: "G01", cefr: "A1", tags: ["be"], stem: "Grace ___ the project manager at Lumen Water Alliance.", options: o("am", "is", "are", "be"), answer: "b" },
  { id: "G03", cefr: "A1", tags: ["questions"], stem: "\"___ do you start work?\" — \"At 8 o'clock.\"", options: o("What time", "Where", "Who", "How much"), answer: "a" },
  { id: "G05", cefr: "A1", tags: ["prepositions"], stem: "The meeting is ___ Monday.", options: o("in", "at", "on", "to"), answer: "c" },
  { id: "G06", cefr: "A2", tags: ["past_simple"], stem: "Last week, Koffi ___ to Accra for a meeting.", options: o("go", "goes", "went", "has gone"), answer: "c" },
  { id: "G07", cefr: "A2", tags: ["present_continuous"], stem: "Sorry, Aïcha can't come to the phone. She ___ a presentation right now.", options: o("gives", "is giving", "gave", "give"), answer: "b" },
  { id: "G08", cefr: "A2", tags: ["comparatives"], stem: "This supplier is ___ than the old one.", options: o("cheap", "cheaper", "more cheap", "cheapest"), answer: "b" },
  { id: "G11", cefr: "B1", tags: ["present_perfect"], stem: "I ___ the report yet. Can I send it this afternoon?", options: o("didn't finish", "haven't finished", "don't finish", "wasn't finishing"), answer: "b" },
  { id: "G12", cefr: "B1", tags: ["conditionals"], stem: "If the bank ___ the loan, we will open a second shop.", options: o("approves", "will approve", "approved", "would approve"), answer: "a" },
  { id: "G13", cefr: "B1", tags: ["modals"], stem: "You ___ wear a suit to the workshop. Casual clothes are fine.", options: o("mustn't", "don't have to", "can't", "shouldn't"), answer: "b" },
  { id: "G16", cefr: "B2", tags: ["conditionals"], stem: "If we ___ the proposal earlier, we would have won the contract.", options: o("sent", "had sent", "would send", "have sent"), answer: "b" },
  { id: "G17", cefr: "B2", tags: ["reported_speech"], stem: "Mark said that the foundation ___ the budget the following month.", options: o("will review", "would review", "reviews", "is reviewing"), answer: "b" },
  { id: "G18", cefr: "B2", tags: ["relative_clauses"], stem: "The consultant ___ report we discussed has left the company.", options: o("who", "which", "whose", "whom"), answer: "c" },
  { id: "G21", cefr: "C1", tags: ["advanced_structures"], stem: "Not only ___ the targets, but we also reduced costs.", options: o("we met", "did we meet", "we did meet", "met we"), answer: "b" },
  { id: "G23", cefr: "C1", tags: ["advanced_structures"], stem: "The donor insists that every expense ___ supported by a receipt.", options: o("is being", "be", "will be", "to be"), answer: "b" },
  { id: "G25", cefr: "C1", tags: ["advanced_structures"], stem: "I wish I ___ more time to prepare for yesterday's negotiation.", options: o("have", "had", "had had", "would have"), answer: "c" },
];

export const GRAMMAR_GROUPS: Record<string, string[]> = {
  foundations: ["be", "present_simple", "questions", "articles", "prepositions", "quantifiers", "comparatives"],
  verb_tenses: ["past_simple", "present_continuous", "present_perfect", "future_forms", "passive"],
  complex_structures: ["conditionals", "modals", "reported_speech", "relative_clauses", "gerund_infinitive", "advanced_structures"],
};

// ── Section 2: professional vocabulary (15 questions, 3 per level) ──────────
export const VOCABULARY: Mcq[] = [
  { id: "V01", cefr: "A1", tags: ["work_basics"], stem: "A person at your level who works in the same organisation is your ___.", options: o("colleague", "customer", "visitor", "boss"), answer: "a" },
  { id: "V02", cefr: "A1", tags: ["email"], stem: "Please write your email ___ so I can send you the document.", options: o("address", "number", "desk", "office"), answer: "a" },
  { id: "V04", cefr: "A1", tags: ["meetings"], stem: "Can we ___ a meeting on Thursday?", options: o("make", "have", "do", "take"), answer: "b" },
  { id: "V05", cefr: "A2", tags: ["finance"], stem: "The ___ is the money you receive every month for your work.", options: o("salary", "price", "bill", "receipt"), answer: "a" },
  { id: "V06", cefr: "A2", tags: ["email"], stem: "Formal email: \"I look forward to hearing from you. ___, Aïcha\"", options: o("Best regards", "See ya", "Hello", "Dear"), answer: "a" },
  { id: "V07", cefr: "A2", tags: ["travel"], stem: "I need to ___ a hotel room for my trip to Lagos.", options: o("book", "buy", "take", "do"), answer: "a" },
  { id: "V09", cefr: "B1", tags: ["meetings"], stem: "Let's move on to the next item on the ___.", options: o("agenda", "minutes", "diary", "invoice"), answer: "a" },
  { id: "V10", cefr: "B1", tags: ["projects"], stem: "We must finish the report before the ___ on 30 June.", options: o("deadline", "timeline", "headline", "guideline"), answer: "a" },
  { id: "V12", cefr: "B1", tags: ["phrasal_verbs"], stem: "The meeting was ___ because the director was ill.", options: o("called off", "called up", "put on", "set up"), answer: "a" },
  { id: "V13", cefr: "B2", tags: ["negotiation"], stem: "Both sides made ___ to reach an agreement.", options: o("concessions", "confessions", "conclusions", "conditions"), answer: "a" },
  { id: "V14", cefr: "B2", tags: ["collocations"], stem: "Please ___ attention to the deadlines in the contract.", options: o("pay", "give", "take", "make"), answer: "a" },
  { id: "V15", cefr: "B2", tags: ["finance"], stem: "The total value of the sales a company makes in a year is its ___.", options: o("turnover", "profit", "budget", "margin"), answer: "a" },
  { id: "V17", cefr: "C1", tags: ["idioms"], stem: "The two organisations spent weeks ___ out the details of the partnership.", options: o("hammering", "knocking", "beating", "striking"), answer: "a" },
  { id: "V18", cefr: "C1", tags: ["formal_register"], stem: "The proposal was rejected because it did not ___ with the donor's guidelines.", options: o("comply", "agree", "obey", "respect"), answer: "a" },
  { id: "V20", cefr: "C1", tags: ["collocations"], stem: "The CEO's speech was intended to ___ confidence among investors.", options: o("restore", "repair", "return", "recover"), answer: "a" },
];

export const VOCABULARY_GROUPS: Record<string, string[]> = {
  core_business: ["work_basics", "email", "meetings", "travel", "finance", "projects"],
  advanced_business: ["negotiation", "collocations", "formal_register", "idioms", "phrasal_verbs"],
};

// ── Section 3a: listening (5 clips × 3 questions) ───────────────────────────
const mcq = (id: string, cefr: Cefr, tag: string, stem: string, options: Option[], answer: string): Mcq => ({ id, cefr, tags: [tag], stem, options, answer });

export const CLIPS: Clip[] = [
  {
    id: "L1",
    cefr: "A1",
    title: "A voice message",
    speed: 0.85,
    lines: [{ speaker: "stacy", text: "Hello, this is Stacy from Lumen Water Alliance in Accra. I'm calling about our meeting next week. I'm sorry, I can't come on Tuesday. Can we meet on Thursday at ten thirty? Please call me back on 024 553 8190. Thank you. Bye!" }],
    items: [
      mcq("L1-1", "A1", "specific_info", "Who is calling?", o("Stacy", "Anisha", "Mariam", "Grace"), "a"),
      mcq("L1-2", "A1", "specific_info", "Which day does Stacy want to meet?", o("Monday", "Tuesday", "Thursday", "Friday"), "c"),
      mcq("L1-3", "A1", "numbers", "What time does she suggest?", o("10:13", "10:30", "2:30", "10:00"), "b"),
    ],
  },
  {
    id: "L2",
    cefr: "A2",
    title: "Booking a hotel room",
    speed: 0.95,
    lines: [
      { speaker: "boateng", text: "Good afternoon, Coral Bay Hotel. How can I help you?" },
      { speaker: "mael", text: "Hello. I'd like to book a room, please, from the twelfth to the fifteenth of March." },
      { speaker: "boateng", text: "So that's three nights. A single room?" },
      { speaker: "mael", text: "Yes, a single room. How much is it per night?" },
      { speaker: "boateng", text: "It's ninety-five dollars per night, and breakfast is included." },
      { speaker: "mael", text: "Great. Is there Wi-Fi in the room? I need to work in the evening." },
      { speaker: "boateng", text: "Yes, the Wi-Fi is free. Are you here on business?" },
      { speaker: "mael", text: "Yes, I'm coming for the agricultural trade fair." },
      { speaker: "boateng", text: "Perfect. Can I have your name, please?" },
      { speaker: "mael", text: "Maël. M-A-E-L." },
    ],
    items: [
      mcq("L2-1", "A2", "numbers", "How many nights will Maël stay?", o("two", "three", "four", "five"), "b"),
      mcq("L2-2", "A2", "specific_info", "What is included in the price?", o("breakfast", "dinner", "airport transfer", "parking"), "a"),
      mcq("L2-3", "A2", "specific_info", "Why is Maël travelling?", o("for a holiday", "for a trade fair", "for a job interview", "for a training course"), "b"),
    ],
  },
  {
    id: "L3",
    cefr: "B1",
    title: "A project update in a meeting",
    speed: 1,
    lines: [
      {
        speaker: "anisha",
        text: "Good morning, everyone. I'd like to give you a quick update on the community health training project. So far, we have completed the training in four of the six districts. Unfortunately, the work in the last two districts has been delayed because heavy rains damaged some of the roads, and our team couldn't travel safely. We now expect to finish by the end of March instead of the end of February. The other issue is transport. Fuel prices have gone up, so we will need about eight percent more for the transport budget. I'll send you a revised budget by Friday. Are there any questions?",
      },
    ],
    items: [
      mcq("L3-1", "B1", "gist", "What is the main purpose of Anisha's talk?", o("to give a project update", "to propose a new project", "to introduce a new colleague", "to cancel the training"), "a"),
      mcq("L3-2", "B1", "specific_info", "Why was the work delayed?", o("There were not enough trainers.", "Heavy rains damaged roads.", "The budget was cut.", "The districts refused the training."), "b"),
      mcq("L3-3", "B1", "numbers", "How much more money does the team need for transport?", o("4%", "8%", "18%", "80%"), "b"),
    ],
  },
  {
    id: "L4",
    cefr: "B2",
    title: "Negotiating a loan on the phone",
    speed: 1,
    lines: [
      { speaker: "mariam", text: "Maël, I've looked at your loan application. The bank is interested, but we have a few concerns." },
      { speaker: "mael", text: "I understand. What are they?" },
      { speaker: "mariam", text: "Well, your business is only two years old, and your sales depend heavily on one export client." },
      { speaker: "mael", text: "That's true, but we've signed two new contracts with buyers in Ghana since we applied. And honestly, what we really need is a grace period of six months before we start repaying. The new drying equipment won't be fully productive before then." },
      { speaker: "mariam", text: "Six months is difficult. I could probably get approval for three months, but only if you provide some form of guarantee — for example, the equipment itself as collateral." },
      { speaker: "mael", text: "Three months is tight… but if the equipment can be the collateral, I think we can work with that. Could you put that in writing?" },
      { speaker: "mariam", text: "Of course. I'll send you a draft offer early next week, and we can discuss the details then." },
    ],
    items: [
      mcq("L4-1", "B2", "specific_info", "What does Maël ask for?", o("a lower interest rate", "six months before he starts repaying", "a bigger loan", "help finding a new client"), "b"),
      mcq("L4-2", "B2", "specific_info", "What condition does Mariam set for a three-month grace period?", o("more sales in Ghana", "a guarantee, such as the equipment", "a second business partner", "a larger first payment"), "b"),
      mcq("L4-3", "B2", "inference", "How does Maël feel about the offer at the end?", o("He rejects it completely.", "He finds it difficult but acceptable.", "He is very enthusiastic.", "He wants to try another bank."), "b"),
    ],
  },
  {
    id: "L5",
    cefr: "C1",
    title: "A donor speaks to NGOs",
    speed: 1.1,
    lines: [
      {
        speaker: "mark",
        text: "Thank you all for coming. Before we open the floor, I want to be candid about where the Foundation is heading. Over the past three funding rounds, we've received a great many proposals that described activities in impressive detail — workshops held, materials distributed, people trained. What they rarely told us was what had actually changed as a result. Going forward, our board has made it clear that we'll be prioritising evidence of measurable outcomes over lists of activities. That doesn't mean smaller organisations are at a disadvantage — quite the opposite, in fact. Some of the most convincing evidence we've seen has come from modest projects that tracked a handful of indicators rigorously. So my advice would be: fewer promises, better data.",
      },
    ],
    items: [
      mcq("L5-1", "C1", "inference", "What does Mark suggest about many past proposals?", o("They were too expensive.", "They focused on activities rather than results.", "They came from organisations that were too small.", "They were submitted late."), "b"),
      mcq("L5-2", "C1", "specific_info", "What is Mark's view of smaller organisations?", o("They will find it harder to get funding.", "They can compete if they measure their results well.", "They should merge with larger NGOs.", "They are no longer eligible."), "b"),
      mcq("L5-3", "C1", "gist", "What does \"fewer promises, better data\" mean here?", o("Promise less, but measure your impact carefully.", "Send shorter proposals with no figures.", "Avoid making commitments to the donor.", "Collect data on every single activity."), "a"),
    ],
  },
];

export const LISTENING_GROUPS: Record<string, string[]> = { details: ["numbers", "specific_info"], gist_inference: ["gist", "inference"] };

// ── Section 3b: pronunciation (listening) ───────────────────────────────────
export const PRON: PronItem[] = [
  { id: "P01", tag: "sounds", kind: "single", script: "Please don't leave the meeting.", question: "Which word do you hear?", options: o("leave", "live"), answer: "a" },
  { id: "P02", tag: "sounds", kind: "single", script: "We need three copies of the contract.", question: "Which word do you hear?", options: o("three", "tree", "free"), answer: "a" },
  { id: "P03", tag: "sounds", kind: "single", script: "Can you hear me well?", question: "Which word do you hear?", options: o("hear", "ear"), answer: "a" },
  { id: "P04", tag: "word_stress", kind: "single", script: "development", question: "Which syllable is stressed?", options: o("DE-vel-op-ment", "de-VEL-op-ment", "de-vel-OP-ment", "de-vel-op-MENT"), answer: "b" },
  {
    id: "P05",
    tag: "endings",
    kind: "ab",
    script: "A: « We worked late yesterday » with worked in ONE syllable (/wɜːkt/). B: the same with work-ed in TWO syllables.",
    question: "Which recording is correct?",
    options: [
      { id: "A", text: "Recording A" },
      { id: "B", text: "Recording B" },
    ],
    answer: "A",
  },
  {
    id: "P06",
    tag: "word_stress",
    kind: "ab",
    script: "A: « comfortable » stressed the French way (com-for-TA-ble). B: the correct pronunciation (COMF-ta-ble).",
    question: "Which recording is correct?",
    options: [
      { id: "A", text: "Recording A" },
      { id: "B", text: "Recording B" },
    ],
    answer: "B",
  },
];

// ── Level versions (owner decision 2026-12-16) ──────────────────────────────

export const FORM_IDS = ["general", "intermediate", "upper"] as const;
export type FormId = (typeof FORM_IDS)[number];
export type Form = { id: FormId; label: string; hint: string; levels: readonly Cefr[]; grammar: Mcq[]; vocabulary: Mcq[]; clips: Clip[]; repeat: RepeatItem[] };

let forms: Record<FormId, Form> | null = null;
/** The three versions (built on first use: forms.ts imports this file's types). */
export function FORMS(): Record<FormId, Form> {
  forms ??= {
    general: { id: "general", label: "Débutant ou je ne sais pas", hint: "Le test complet, du niveau A1 au C1.", levels: CEFR, grammar: GRAMMAR, vocabulary: VOCABULARY, clips: CLIPS, repeat: GEN_REPEAT },
    intermediate: { id: "intermediate", label: "Intermédiaire", hint: "Je participe à une réunion sur un sujet que je connais, avec des hésitations.", levels: ["A2", "B1", "B2"], grammar: INT_GRAMMAR, vocabulary: INT_VOCABULARY, clips: INT_CLIPS, repeat: INT_REPEAT },
    upper: { id: "upper", label: "Intermédiaire avancé", hint: "Je défends mon point de vue et je négocie avec une certaine aisance.", levels: ["B1", "B2", "C1"], grammar: UP_GRAMMAR, vocabulary: UP_VOCABULARY, clips: UP_CLIPS, repeat: UP_REPEAT },
  };
  return forms;
}
export const isFormId = (v: unknown): v is FormId => typeof v === "string" && (FORM_IDS as readonly string[]).includes(v);
/** An attempt's version (older attempts: the general test). */
export const formOf = (id: unknown): Form => FORMS()[isFormId(id) ? id : "general"];

/** Listen and repeat: the sentences whose model audio exists (« R-<id> »). */
export const repeatKey = (id: string) => `R-${id}`;
export const activeRepeat = (audio: AudioInfo, form: Form) => form.repeat.filter((r) => audio[repeatKey(r.id)] > 0);

/** The sound check (« Can you hear this clearly? »). */
export const SOUND_CHECK = { key: "check", speaker: "narrator" as SpeakerId, text: "Hello! Can you hear this clearly? If you can, you're ready for the test." };

/** The read-aloud pronunciation check after the email (sounds th, h, -ed endings, word stress), one sentence at a time. */
export const READ_ALOUD = [
  "Thank you for your email.",
  "I think we can hold the meeting on Thursday the third of April.",
  "Last month, we worked hard and finished the first phase of the project.",
  "However, we have had some problems with the budget, and we would like to discuss them with you.",
  "I hope this is convenient for your team.",
];

// ── Self-assessment (not scored) ────────────────────────────────────────────
export const SA1_OPTIONS = [
  { value: "A1", label: "me présenter et dire des choses très simples" },
  { value: "A2", label: "gérer des échanges simples et courants au travail" },
  { value: "B1", label: "participer à une réunion sur un sujet que je connais, avec des hésitations" },
  { value: "B2", label: "défendre mon point de vue et négocier avec une certaine aisance" },
  { value: "C1", label: "m'exprimer avec aisance, même sur des sujets complexes" },
  { value: "none", label: "je ne parle pas encore anglais" },
] as const;

// ── Units (each has its own server timer) ───────────────────────────────────
export const UNIT_IDS = ["grammar", "vocabulary", "L1", "L2", "L3", "L4", "L5", "pron"] as const;
export type UnitId = (typeof UNIT_IDS)[number];
export const isUnitId = (u: unknown): u is UnitId => typeof u === "string" && (UNIT_IDS as readonly string[]).includes(u);

export const GRAMMAR_SECONDS = 7 * 60;
export const VOCABULARY_SECONDS = 6 * 60;

/** Audio durations (seconds) by key (« L1 », « P01 », « P05-A »…) and which pronunciation items are active. */
export type AudioInfo = Record<string, number>;

/** P05 / P06 need both human recordings; the other items need their audio. */
export const activePron = (audio: AudioInfo) => PRON.filter((p) => (p.kind === "ab" ? audio[`${p.id}-A`] > 0 && audio[`${p.id}-B`] > 0 : audio[p.id] > 0));

/** Section 3 timers (spec §5.3): clip = 2 × duration + 15 s × questions + 10 s; pronunciation = Σ (2 × duration + 15 s). */
export function unitSeconds(unit: UnitId, audio: AudioInfo, opts: { extraTime?: number } = {}, form: Form = formOf("general")): number {
  const k = opts.extraTime ?? 1;
  let s: number;
  if (unit === "grammar") s = GRAMMAR_SECONDS;
  else if (unit === "vocabulary") s = VOCABULARY_SECONDS;
  else if (unit === "pron") s = activePron(audio).reduce((n, p) => n + 2 * (p.kind === "ab" ? (audio[`${p.id}-A`] ?? 0) + (audio[`${p.id}-B`] ?? 0) : (audio[p.id] ?? 0)) + 15, 0);
  else {
    const clip = form.clips.find((c) => c.id === unit)!;
    s = 2 * (audio[clipAudioKey(clip)] ?? 0) + 15 * clip.items.length + 10;
  }
  return Math.ceil(s * k);
}

/** Items of a unit (with answers). */
export function unitItems(unit: UnitId, audio: AudioInfo, form: Form = formOf("general")): { id: string; answer: string; options: Option[] }[] {
  if (unit === "grammar") return form.grammar;
  if (unit === "vocabulary") return form.vocabulary;
  if (unit === "pron") return activePron(audio);
  return form.clips.find((c) => c.id === unit)!.items;
}

/** Which unit an item belongs to. */
export function unitOfItem(itemId: string, form: Form = formOf("general")): UnitId | null {
  if (form.grammar.some((i) => i.id === itemId)) return "grammar";
  if (form.vocabulary.some((i) => i.id === itemId)) return "vocabulary";
  if (PRON.some((i) => i.id === itemId)) return "pron";
  const clip = form.clips.find((c) => c.items.some((i) => i.id === itemId));
  return clip ? (clip.id as UnitId) : null;
}

export const DONT_KNOW = "dont_know";

// ── Option shuffling (seeded per attempt) ───────────────────────────────────
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Options in this attempt's order (same seed → same order). A/B pronunciation items keep theirs. */
export function shuffledOptions(seed: number, itemId: string, options: Option[]): Option[] {
  if (options.length <= 2 && options.every((x) => x.id === "A" || x.id === "B")) return options;
  const r = rng(seed ^ hash(itemId));
  const out = [...options];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ── What the browser gets (no answers, no scripts) ─────────────────────────
export type PublicItem = { id: string; stem: string; options: Option[]; dontKnow: boolean };
export type PublicClip = { id: string; audio: string; title: string; durationS: number; seconds: number; items: PublicItem[] };
export type PublicPron = { id: string; question: string; kind: "single" | "ab"; options: Option[]; dontKnow: boolean };
export type PublicBank = {
  version: string;
  form: FormId;
  /** Listen and repeat: the sentences to hear (audio « R-<id> ») and repeat. */
  repeat: { id: string; text: string }[];
  grammar: { seconds: number; items: PublicItem[] };
  vocabulary: { seconds: number; items: PublicItem[] };
  clips: PublicClip[];
  pron: { seconds: number; items: PublicPron[] };
  readAloud: string[];
};

export function publicBank(seed: number, audio: AudioInfo, form: Form = formOf("general")): PublicBank {
  const pub = (i: Mcq): PublicItem => ({ id: i.id, stem: i.stem, options: shuffledOptions(seed, i.id, i.options).map((x) => ({ id: x.id, text: x.text })), dontKnow: true });
  return {
    version: BANK_VERSION,
    form: form.id,
    repeat: activeRepeat(audio, form).map((r) => ({ id: r.id, text: r.text })),
    grammar: { seconds: unitSeconds("grammar", audio, {}, form), items: form.grammar.map(pub) },
    vocabulary: { seconds: unitSeconds("vocabulary", audio, {}, form), items: form.vocabulary.map(pub) },
    clips: form.clips.map((c) => ({ id: c.id, audio: clipAudioKey(c), title: c.title, durationS: audio[clipAudioKey(c)] ?? 0, seconds: unitSeconds(c.id as UnitId, audio, {}, form), items: c.items.map(pub) })),
    pron: {
      seconds: unitSeconds("pron", audio),
      // No « Je ne sais pas » on two-choice items (spec §5.3b).
      items: activePron(audio).map((p) => ({ id: p.id, question: p.question, kind: p.kind, options: shuffledOptions(seed, p.id, p.options).map((x) => ({ id: x.id, text: x.text })), dontKnow: p.options.length > 2 })),
    },
    readAloud: READ_ALOUD,
  };
}

/**
 * The audio files the test needs (key → what to generate or upload). `group` = « shared » (every version)
 * or the version it belongs to; `part` sorts them on the settings page; `title` = the label without the version.
 */
export type AudioPart = "check" | "pron" | "recorded" | "clip" | "repeat";
export type AudioKey = { key: string; label: string; title: string; human: boolean; group: "shared" | FormId; part: AudioPart };
export function audioKeys(): AudioKey[] {
  const tag = { general: "", intermediate: "Intermediate · ", upper: "Upper-intermediate · " } as const;
  const f = Object.values(FORMS());
  return [
    { key: SOUND_CHECK.key, label: "Sound check", title: "Sound check", human: false, group: "shared", part: "check" },
    ...f.flatMap((form) => form.clips.map((c): AudioKey => ({ key: clipAudioKey(c), label: `${tag[form.id]}${c.id} · ${c.cefr} · ${c.title}`, title: `${c.id} · ${c.cefr} · ${c.title}`, human: false, group: form.id, part: "clip" as const }))),
    ...PRON.flatMap((p): AudioKey[] =>
      p.kind === "ab"
        ? (["A", "B"] as const).map((x) => ({ key: `${p.id}-${x}`, label: `${p.id} · recording ${x}`, title: `${p.id} · recording ${x}`, human: true, group: "shared" as const, part: "recorded" as const }))
        : [{ key: p.id, label: `${p.id} · « ${p.script} »`, title: `${p.id} · « ${p.script} »`, human: false, group: "shared" as const, part: "pron" as const }],
    ),
    ...f.flatMap((form) => form.repeat.map((r): AudioKey => ({ key: repeatKey(r.id), label: `${tag[form.id]}Listen and repeat · « ${r.text} »`, title: `« ${r.text} »`, human: false, group: form.id, part: "repeat" as const }))),
  ];
}

/**
 * A version is ready when the sound check, its 5 clips and P01–P04 have audio (P05 / P06 are optional,
 * and so is « listen and repeat »: sentences without audio are left out).
 */
export const requiredAudio = (form: Form = formOf("general")) => [SOUND_CHECK.key, ...form.clips.map(clipAudioKey), ...PRON.filter((p) => p.kind === "single").map((p) => p.id)];
export const missingAudio = (audio: AudioInfo, form: Form = formOf("general")) => requiredAudio(form).filter((k) => !(audio[k] > 0));
