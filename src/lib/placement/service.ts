import { createHash, randomBytes, randomInt } from "node:crypto";
import { Types } from "mongoose";
import { Activity, Diagnostic, PlacementAttempt, type ActivityDoc, type PlacementAttemptDoc } from "@/models";
import { aiServices, conversationEngine, type ConversationEngine, type ConversationTurn, type Debrief } from "@/lib/ai";
import { recordVisitorUsage } from "@/lib/ai/metering";
import { agentFor, briefOf, cleanDebrief, debriefScore, loadPersona } from "@/lib/conversation/service";
import { alertIfNeeded, budgetState } from "@/lib/conversation/budget";
import { contentProblem, cleanContent } from "@/lib/lab/content";
import type { RolePlayContent } from "@/lib/lab/types";
import { phraseAccuracy } from "@/lib/lab/speech";
import { normalizePhone } from "@/lib/phone";
import { BANK_VERSION, DONT_KNOW, READ_ALOUD, SA1_OPTIONS, UNIT_IDS, activeRepeat, formOf, isFormId, isUnitId, publicBank, unitItems, unitOfItem, unitSeconds, type AudioInfo, type FormId, type PublicBank, type UnitId } from "./bank";
import { callDifficulty, computeResult, isCorrect, type Answers, type PlacementResult, type SelfAssessment, type SpeakingInput } from "./scoring";
import { audioInfo, placementSettings } from "./audio";

/*
 * Placement test attempts (PLACEMENT_TEST_SPEC.md §3, §4, §10). Framework-free (tests/placement.test.ts).
 * The server is the clock: each unit (grammar, vocabulary, L1…L5, pron) gets `deadlineAt` when it
 * starts; answers later than deadline + 10 s are ignored (kept apart). After the written part and
 * the email — Premium attempts only (owner decision 2026-12-12; the free test gives the level and
 * score) — the read-aloud check and the 3-minute call with Team Ish (an ElevenLabs agent of the Lab
 * role-play chosen in Admin → Placement test, at the difficulty of the written level). Premium
 * attempts take the lead first and open once paid or unlocked (src/lib/placement/premium.ts).
 */

export class PlacementError extends Error {
  constructor(message: string, public field?: string) {
    super(message);
  }
}

export const GRACE_MS = 10_000;
/** The call with Team Ish: at most 3 minutes. */
export const CALL_MAX_S = 180;
/** A test within 30 days with the same email is marked « retake ». */
const RETAKE_DAYS = 30;
const MIN_LEARNER_TURNS = 2;
const MIN_LEARNER_WORDS = 8;
const ESTIMATE_MICROS_PER_MINUTE = 100_000;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type UnitState = { startedAt: Date; deadlineAt: Date; submittedAt: Date | null; timedOut: boolean };
type Response = { answer: string; correct: boolean; at: Date; ms: number; plays: number | null };

/**
 * A new attempt. `opts.lead`: the person's details given first (the free test since 2026-12-15, Premium);
 * `opts.priceFcfa` makes it a pending Premium attempt.
 */
export async function startAttempt(utm: { source?: string; medium?: string; campaign?: string } = {}, opts: { lead?: PlacementLead; priceFcfa?: number; diagnosticId?: string; form?: FormId } = {}, now = new Date()): Promise<{ token: string; id: string }> {
  const token = randomBytes(24).toString("base64url");
  const audio = await audioInfo();
  const d = await PlacementAttempt.create({
    tokenHash: hash(token),
    bankVersion: BANK_VERSION,
    form: isFormId(opts.form) ? opts.form : "general",
    seed: randomInt(1, 2 ** 31 - 1),
    audio,
    utmSource: clip(utm.source, 80),
    utmMedium: clip(utm.medium, 80),
    utmCampaign: clip(utm.campaign, 80),
    ...(opts.lead ? { lead: { ...opts.lead, createdAt: now } } : {}),
    ...(opts.diagnosticId ? { diagnosticId: new Types.ObjectId(opts.diagnosticId) } : {}),
    ...(opts.priceFcfa !== undefined ? { tier: "premium", premium: { status: "pending", via: "", priceFcfa: opts.priceFcfa, paymentId: null, code: "", unlockedAt: null } } : {}),
  });
  return { token, id: String(d._id) };
}

/** The free test: the person's details first (owner decision 2026-12-15), then the test; links a diagnostic done on the device. */
export async function startFree(lead: LeadInput, utm: { source?: string; medium?: string; campaign?: string } = {}, diagnosticToken?: string, now = new Date(), form?: FormId) {
  const l = cleanLead(lead);
  const diag = diagnosticToken ? await diagnosticLead(diagnosticToken) : null;
  return startAttempt(utm, { lead: l, diagnosticId: diag?.id, form }, now);
}

/** Premium attempt whose access is open (paid, code or staff). */
export const isPremium = (d: Pick<PlacementAttemptDoc, "tier" | "premium">) => d.tier === "premium" && d.premium?.status === "unlocked";
const PREMIUM_ONLY = "La partie orale fait partie du test Premium.";

export async function byToken(token: string) {
  if (typeof token !== "string" || token.length < 20 || token.length > 64) throw new PlacementError("Test introuvable : recommencez, s'il vous plaît.");
  const h = hash(token);
  const d = await PlacementAttempt.findOne({ $or: [{ tokenHash: h }, { altTokenHashes: h }] });
  if (!d) throw new PlacementError("Test introuvable : recommencez, s'il vous plaît.");
  return d;
}

const unitsOf = (d: PlacementAttemptDoc) => (d.units ?? {}) as Record<string, UnitState>;
const responsesOf = (d: PlacementAttemptDoc) => (d.responses ?? {}) as Record<string, Response>;
const audioOf = (d: PlacementAttemptDoc) => (d.audio ?? {}) as AudioInfo;
const formOfDoc = (d: PlacementAttemptDoc) => formOf(d.form);
export const answersOf = (d: PlacementAttemptDoc): Answers => Object.fromEntries(Object.entries(responsesOf(d)).map(([k, v]) => [k, v.answer]));

/** Units whose time ran out (page closed, connection lost): closed with the answers already saved (§4.2). */
async function closeExpired(d: InstanceType<typeof PlacementAttempt>, now: Date) {
  const units = unitsOf(d);
  let changed = false;
  for (const [id, u] of Object.entries(units)) {
    if (!u.submittedAt && new Date(u.deadlineAt).getTime() + GRACE_MS < now.getTime()) {
      units[id] = { ...u, submittedAt: new Date(u.deadlineAt), timedOut: true };
      changed = true;
    }
  }
  if (changed) {
    d.units = units;
    d.markModified("units");
    await d.save();
  }
}

export type AttemptState = {
  bank: PublicBank;
  form: FormId;
  /** « Listen and repeat » done or skipped. */
  repeatDone: boolean;
  serverNow: number;
  selfAssessment: SelfAssessment | null;
  units: Partial<Record<UnitId, { deadlineAt: number; submitted: boolean; timedOut: boolean }>>;
  answers: Record<string, string>;
  lead: { firstName: string } | null;
  tier: "free" | "premium";
  /** Premium: « pending » until paid / unlocked. */
  premium: { status: "pending" | "unlocked"; priceFcfa: number; codeRequested: boolean; codeSent: boolean } | null;
  written: boolean;
  readAloud: number | null;
  call: { status: string; note: string } | null;
  completed: boolean;
};

export async function attemptState(token: string, now = new Date()): Promise<AttemptState> {
  const d = await byToken(token);
  await closeExpired(d, now);
  const units = unitsOf(d);
  return {
    bank: publicBank(d.seed, audioOf(d), formOfDoc(d)),
    form: formOfDoc(d).id,
    repeatDone: !!d.repeat,
    serverNow: now.getTime(),
    selfAssessment: (d.selfAssessment as SelfAssessment) ?? null,
    units: Object.fromEntries(Object.entries(units).map(([k, u]) => [k, { deadlineAt: new Date(u.deadlineAt).getTime(), submitted: !!u.submittedAt, timedOut: !!u.timedOut }])),
    answers: answersOf(d) as Record<string, string>,
    lead: d.lead ? { firstName: d.lead.firstName } : null,
    tier: d.tier === "premium" ? "premium" : "free",
    premium: d.tier === "premium" ? { status: d.premium?.status === "unlocked" ? "unlocked" : "pending", priceFcfa: d.premium?.priceFcfa ?? 0, codeRequested: !!d.premium?.codeRequestedAt, codeSent: !!d.premium?.codeSentAt } : null,
    written: !!d.writtenAt,
    readAloud: d.readAloud?.percent ?? null,
    call: d.call ? { status: d.call.status, note: d.call.note ?? "" } : null,
    completed: !!d.completedAt,
  };
}

export async function saveSelfAssessment(token: string, raw: { sa1?: unknown; sa2?: unknown; sa3?: unknown }) {
  const d = await byToken(token);
  const scale = (v: unknown) => {
    const n = Math.round(Number(v));
    return n >= 1 && n <= 5 ? n : undefined;
  };
  const sa1 = SA1_OPTIONS.some((o) => o.value === raw.sa1) ? String(raw.sa1) : undefined;
  d.selfAssessment = { sa1, sa2: scale(raw.sa2), sa3: scale(raw.sa3) };
  d.markModified("selfAssessment");
  await d.save();
}

/** Starts a unit's timer (« Je suis prêt(e) », or a clip once its audio is loaded). Units go in order; a started unit keeps its deadline. */
export async function startUnit(token: string, unit: unknown, now = new Date()): Promise<{ deadlineAt: number; serverNow: number }> {
  if (!isUnitId(unit)) throw new PlacementError("Section inconnue.");
  const d = await byToken(token);
  if (d.tier === "premium" && !isPremium(d)) throw new PlacementError("Le paiement de votre test Premium n'est pas encore confirmé.");
  await closeExpired(d, now);
  const units = unitsOf(d);
  const existing = units[unit];
  if (existing) return { deadlineAt: new Date(existing.deadlineAt).getTime(), serverNow: now.getTime() };
  const before = UNIT_IDS.slice(0, UNIT_IDS.indexOf(unit));
  if (before.some((u) => !units[u]?.submittedAt)) throw new PlacementError("Terminez d'abord la partie précédente.");
  const seconds = unitSeconds(unit, audioOf(d), {}, formOfDoc(d));
  const deadlineAt = new Date(now.getTime() + seconds * 1000);
  // Atomic: two tabs starting at once keep one deadline.
  const r = await PlacementAttempt.updateOne({ _id: d._id, [`units.${unit}`]: { $exists: false } }, { $set: { [`units.${unit}`]: { startedAt: now, deadlineAt, submittedAt: null, timedOut: false } } });
  if (!r.modifiedCount) {
    const fresh = await PlacementAttempt.findById(d._id).select("units").lean();
    const u = (fresh?.units as Record<string, UnitState>)?.[unit];
    if (u) return { deadlineAt: new Date(u.deadlineAt).getTime(), serverNow: now.getTime() };
  }
  return { deadlineAt: deadlineAt.getTime(), serverNow: now.getTime() };
}

/** Saves one answer (the last one wins). Refused once the unit is submitted; ignored (kept apart) after deadline + 10 s. */
export async function saveAnswer(token: string, itemId: unknown, answer: unknown, meta: { ms?: unknown; plays?: unknown } = {}, now = new Date()): Promise<{ ok: true } | { ok: false; late?: boolean; error: string }> {
  const id = clip(itemId, 12);
  const d = await byToken(token);
  const unit = unitOfItem(id, formOfDoc(d));
  if (!unit) return { ok: false, error: "Question inconnue." };
  const u = unitsOf(d)[unit];
  if (!u) return { ok: false, error: "Cette partie n'a pas commencé." };
  if (u.submittedAt) return { ok: false, error: "Cette partie est terminée." };
  const value = clip(answer, 12);
  const item = unitItems(unit, audioOf(d), formOfDoc(d)).find((i) => i.id === id);
  if (!item) return { ok: false, error: "Question inconnue." };
  const allowed = item.options.map((o) => o.id);
  if (item.options.length > 2) allowed.push(DONT_KNOW);
  if (!allowed.includes(value)) return { ok: false, error: "Réponse invalide." };
  if (now.getTime() > new Date(u.deadlineAt).getTime() + GRACE_MS) {
    await PlacementAttempt.updateOne({ _id: d._id }, { $push: { lateResponses: { $each: [{ itemId: id, answer: value, at: now }], $slice: -100 } } });
    console.info(`[placement] late answer ignored (${d._id} ${id})`);
    return { ok: false, late: true, error: "Temps écoulé : cette réponse n'a pas été prise en compte." };
  }
  const ms = Math.max(0, Math.min(3_600_000, Math.round(Number(meta.ms) || 0)));
  const plays = meta.plays === undefined || meta.plays === null ? null : Math.max(0, Math.min(10, Math.round(Number(meta.plays) || 0)));
  const r: Response = { answer: value, correct: value !== DONT_KNOW && isCorrect(id, value), at: now, ms, plays };
  await PlacementAttempt.updateOne({ _id: d._id }, { $set: { [`responses.${id}`]: r } });
  return { ok: true };
}

export async function submitUnit(token: string, unit: unknown, now = new Date()) {
  if (!isUnitId(unit)) throw new PlacementError("Section inconnue.");
  const d = await byToken(token);
  const u = unitsOf(d)[unit];
  if (!u || u.submittedAt) return;
  const timedOut = now.getTime() >= new Date(u.deadlineAt).getTime();
  await PlacementAttempt.updateOne({ _id: d._id, [`units.${unit}.submittedAt`]: null }, { $set: { [`units.${unit}.submittedAt`]: timedOut ? new Date(u.deadlineAt) : now, [`units.${unit}.timedOut`]: timedOut } });
}

export async function countTabSwitch(token: string) {
  const d = await byToken(token);
  if (!d.writtenAt) await PlacementAttempt.updateOne({ _id: d._id }, { $inc: { tabSwitches: 1 } });
}

// ── Email capture and the written result ────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export type LeadInput = { firstName?: string; lastName?: string; field?: string; email?: string; phone?: string; consentAnalysis?: boolean; consentMarketing?: boolean };
export type PlacementLead = { firstName: string; lastName: string; field: string; email: string; phone: string; consentAnalysis: true; consentMarketing: boolean };

/** Checks the form (French messages with the field). */
export function cleanLead(lead: LeadInput): PlacementLead {
  const firstName = clip(lead.firstName, 60);
  const lastName = clip(lead.lastName, 60);
  const field = clip(lead.field, 120);
  const email = clip(lead.email, 200).toLowerCase();
  if (!firstName) throw new PlacementError("Indiquez votre prénom.", "firstName");
  if (!lastName) throw new PlacementError("Indiquez votre nom.", "lastName");
  if (!field) throw new PlacementError("Indiquez votre métier ou votre domaine d'études.", "field");
  if (!EMAIL_RE.test(email)) throw new PlacementError("Indiquez une adresse email valide.", "email");
  const phoneRaw = clip(lead.phone, 40);
  if (phoneRaw && !normalizePhone(phoneRaw)) throw new PlacementError("Numéro WhatsApp invalide (ajoutez l'indicatif si vous n'êtes pas au Burkina Faso).", "phone");
  if (!lead.consentAnalysis) throw new PlacementError("Merci d'accepter l'analyse de vos réponses pour recevoir votre résultat.", "consentAnalysis");
  return { firstName, lastName, field, email, phone: phoneRaw ? (normalizePhone(phoneRaw) ?? phoneRaw) : "", consentAnalysis: true, consentMarketing: !!lead.consentMarketing };
}

function speakingOf(d: PlacementAttemptDoc): SpeakingInput | null {
  const c = d.call;
  if (c?.status !== "debriefed" || !c.debrief) return null;
  return { difficulty: c.difficulty ?? 2, scores: (c.debrief as Debrief).scores };
}

function resultOf(d: PlacementAttemptDoc): PlacementResult {
  return computeResult({ answers: answersOf(d), audio: audioOf(d), form: formOfDoc(d).id, selfAssessment: (d.selfAssessment as SelfAssessment) ?? {}, readAloud: d.readAloud?.percent ?? null, repeat: d.repeat?.percent ?? null, speaking: speakingOf(d) });
}

async function saveResult(d: InstanceType<typeof PlacementAttempt>) {
  const r = resultOf(d);
  d.result = r;
  d.markModified("result");
  d.overallLevel = r.overall.level;
  d.overallScore = r.score;
  d.recommendedProgramme = r.programme;
  return r;
}

/** The lead from a diagnostic done on this device (§11): pre-fills the form. */
export async function diagnosticLead(diagnosticToken: string) {
  if (typeof diagnosticToken !== "string" || diagnosticToken.length < 20 || diagnosticToken.length > 64) return null;
  const d = await Diagnostic.findOne({ tokenHash: hash(diagnosticToken) }).select("lead").lean();
  if (!d?.lead) return null;
  return { id: String(d._id), firstName: d.lead.firstName, lastName: d.lead.lastName ?? "", field: d.lead.field ?? "", email: d.lead.email, phone: d.lead.phone ?? "" };
}

/**
 * Email + consent once every unit is closed → the written result (stored). Idempotent. A Premium
 * attempt already has its lead (given before paying): the form isn't asked again.
 */
export async function submitLead(token: string, lead: LeadInput, opts: { diagnosticToken?: string } = {}, now = new Date()) {
  const d = await byToken(token);
  await closeExpired(d, now);
  if (d.writtenAt && d.lead) return { firstName: d.lead.firstName, overall: (d.result as PlacementResult).overall.level };
  const units = unitsOf(d);
  if (UNIT_IDS.some((u) => !units[u]?.submittedAt)) throw new PlacementError("Terminez d'abord toutes les parties du test.");
  // Details given at the start (free test since 2026-12-15, Premium): the form isn't asked again.
  const given = d.lead?.email ? d.lead : null;
  const l = given ? null : cleanLead(lead);
  if (l) d.lead = { ...l, createdAt: now };
  const { firstName, email } = d.lead!;
  d.isRetake = !!(await PlacementAttempt.exists({ _id: { $ne: d._id }, "lead.email": email, writtenAt: { $gte: new Date(now.getTime() - RETAKE_DAYS * 86_400_000) } }));
  const diag = opts.diagnosticToken && !d.diagnosticId ? await diagnosticLead(opts.diagnosticToken) : null;
  if (diag) d.diagnosticId = new Types.ObjectId(diag.id);
  d.writtenAt = now;
  const r = await saveResult(d);
  await d.save();
  return { firstName, overall: r.overall.level };
}

// ── Listen and repeat (every test, owner request 2026-12-16) ────────────────

/**
 * After the pronunciation part, before the result: each sentence is heard (model audio), then repeated;
 * the browser's speech recognition sends what it heard, re-scored here like the read-aloud. An empty list
 * = skipped (no microphone, browser without recognition): not measured. Sentences not tried count as 0.
 */
export async function saveRepeat(token: string, heard: unknown) {
  const d = await byToken(token);
  if (d.writtenAt) throw new PlacementError("Votre test écrit est déjà terminé.");
  if (!unitsOf(d).pron?.submittedAt) throw new PlacementError("Terminez d'abord la partie prononciation.");
  const items = activeRepeat(audioOf(d), formOfDoc(d));
  const xs = (Array.isArray(heard) ? heard : []).slice(0, items.length).map((h) => clip(h, 400));
  if (!xs.some(Boolean)) {
    d.set("repeat", { sentences: [], percent: null, skipped: true, at: new Date() });
    await d.save();
    return { percent: null, sentences: [] };
  }
  const sentences = items.map((r, i) => ({ text: r.text, heard: xs[i] ?? "", percent: xs[i] ? phraseAccuracy(r.text, xs[i]).percent : 0 }));
  const percent = Math.round(sentences.reduce((n, s) => n + s.percent, 0) / Math.max(1, sentences.length));
  d.set("repeat", { sentences, percent, skipped: false, at: new Date() });
  await d.save();
  return { percent, sentences: sentences.map((s) => ({ percent: s.percent, words: s.heard ? phraseAccuracy(s.text, s.heard).words : [] })) };
}

// ── Read-aloud check (browser speech recognition, re-scored here) ───────────

export async function saveReadAloud(token: string, heard: unknown) {
  const d = await byToken(token);
  if (!isPremium(d)) throw new PlacementError(PREMIUM_ONLY);
  if (!d.writtenAt) throw new PlacementError("Terminez d'abord le test écrit.");
  if (d.completedAt) throw new PlacementError("Votre résultat est déjà prêt.");
  const xs = (Array.isArray(heard) ? heard : []).slice(0, READ_ALOUD.length).map((h) => clip(h, 400));
  const sentences = READ_ALOUD.map((text, i) => ({ text, heard: xs[i] ?? "", percent: xs[i] ? phraseAccuracy(text, xs[i]).percent : 0 }));
  const tried = sentences.filter((s) => s.heard);
  if (tried.length < 3) throw new PlacementError("Lisez au moins trois phrases.");
  // Sentences skipped count as 0: reading only the easy ones mustn't look better.
  const percent = Math.round(sentences.reduce((n, s) => n + s.percent, 0) / sentences.length);
  d.set("readAloud", { sentences, percent, at: new Date() });
  await saveResult(d);
  await d.save();
  return { percent, sentences: sentences.map((s) => ({ percent: s.percent, words: s.heard ? phraseAccuracy(s.text, s.heard).words : [] })) };
}

// ── The call with Team Ish ──────────────────────────────────────────────────

/** The default scenario (Admin → Placement test → « Create the conversation »): a Lab draft staff finish and set ready. */
export async function createPlacementRolePlay(staffId: string, partnerName: string) {
  const name = clip(partnerName, 40) || "Anisha";
  const content: Partial<RolePlayContent> = {
    situation: "<p>Vous rencontrez " + name + " de Team Ish pour une courte conversation de présentation, en anglais. Parlez de vous, de votre travail et de vos objectifs : il n'y a pas de bonne ou de mauvaise réponse.</p>",
    aiRole: `${name} from Team Ish, a friendly English coach at MaelEnglish who is meeting the learner for the first time`,
    learnerRole: "a French-speaking professional from West Africa who has just taken the MaelEnglish placement test",
    setting: "a short get-to-know-you video call before the learner joins a MaelEnglish programme",
    goals: ["Introduce yourself: your name, your job and your organisation", "Describe what you do on a typical day at work", "Tell about a recent difficulty at work and what you did to solve it", "Say why you want to improve your English"],
    targetPhrases: ["I work as a … at …", "On a typical day, I …", "Recently, we had a problem with …", "I'd like to improve my English because …"],
    twists: [],
    openingLine: `Hi, I'm ${name} from Team Ish! Thanks for taking the test. Can you tell me a little about yourself?`,
    difficulty: 2,
    maxMinutes: 3,
    voiceId: "",
    voiceName: "",
  };
  const act = await Activity.create({ type: "role_play", title: `Placement test — conversation with ${name}`, level: "", tags: ["placement"], status: "draft", content: cleanContent("role_play", content), createdBy: staffId, updatedBy: staffId });
  return String(act._id);
}

async function callActivity(): Promise<Pick<ActivityDoc, "_id" | "title" | "level" | "type" | "content" | "status"> | null> {
  const { activityId } = await placementSettings();
  if (!activityId) return null;
  const a = await Activity.findById(activityId).select("title level type content status").lean<ActivityDoc>();
  if (!a || a.type !== "role_play" || a.status !== "ready" || contentProblem("role_play", a.content)) return null;
  return a;
}

/**
 * Can this attempt have the call? Premium only (paid: no visitor limits nor platform budget stop —
 * like bought minutes), with a ready scenario and the engine; one call per attempt (a call that
 * never started can be tried again).
 */
export async function callAvailability(token: string): Promise<{ available: boolean; reason: string; partnerName: string; difficulty: number }> {
  const d = await byToken(token);
  const { partnerName } = await placementSettings();
  const difficulty = d.result ? callDifficulty((d.result as PlacementResult).overall.num) : 2;
  const no = (reason: string) => ({ available: false, reason, partnerName, difficulty });
  if (!isPremium(d)) return no(PREMIUM_ONLY);
  if (!conversationEngine()) return no("La conversation avec Team Ish n'est pas encore disponible.");
  if (!(await callActivity())) return no("La conversation avec Team Ish n'est pas encore disponible.");
  if (d.call && d.call.status !== "failed") return { available: d.call.status === "started", reason: d.call.status === "started" ? "" : "Vous avez déjà parlé avec Team Ish.", partnerName, difficulty };
  return { available: true, reason: "", partnerName, difficulty };
}

export async function startCall(token: string, now = new Date()) {
  const d = await byToken(token);
  if (!d.writtenAt || !d.lead) throw new PlacementError("Terminez d'abord le test écrit.");
  if (d.completedAt) throw new PlacementError("Votre résultat est déjà prêt.");
  const av = await callAvailability(token);
  if (!av.available) throw new PlacementError(av.reason || "La conversation n'est pas disponible.");
  if (d.call?.status === "started") throw new PlacementError("Votre conversation a déjà commencé : terminez-la d'abord.");
  const engine = conversationEngine()!;
  const activity = (await callActivity())!;
  const c = activity.content as RolePlayContent;
  const limitS = Math.floor(Math.min(c.maxMinutes * 60, CALL_MAX_S));
  let agentId: string;
  let signedUrl: string;
  let conversationId: string;
  try {
    agentId = await agentFor(engine, activity, av.difficulty, "placement");
    ({ url: signedUrl, conversationId } = await engine.signedUrl(agentId));
  } catch (e) {
    console.error("[placement] call start", e);
    throw new PlacementError("La conversation n'a pas pu démarrer : réessayez dans un instant.");
  }
  d.set("call", { status: "started", activityId: activity._id, difficulty: av.difficulty, provider: engine.name, agentId, providerConversationId: conversationId, limitS, transcript: [], durationS: 0, costMicros: 0, debrief: null, score: null, note: "", startedAt: now, endedAt: null });
  await d.save();
  return { signedUrl, limitS, partnerName: av.partnerName };
}

const learnerWords = (t: ConversationTurn[]) => t.filter((x) => x.role === "user").reduce((n, x) => n + x.text.split(/\s+/).filter(Boolean).length, 0);
const tooShort = (t: ConversationTurn[]) => t.filter((x) => x.role === "user").length < MIN_LEARNER_TURNS || learnerWords(t) < MIN_LEARNER_WORDS;

/** Reads the call from the provider, meters it (platform budget, no account), then Claude's debrief. Idempotent. */
export async function finishCall(token: string, opts: { waitMs?: number; pollMs?: number; retryDelayMs?: number } = {}, now = new Date()) {
  const d = await byToken(token);
  return finishCallOf(d, opts, now);
}

async function finishCallOf(d: InstanceType<typeof PlacementAttempt>, opts: { waitMs?: number; pollMs?: number; retryDelayMs?: number; keepIfLive?: boolean }, now: Date) {
  const c = d.call;
  if (!c) throw new PlacementError("Aucune conversation.");
  if (c.status === "debriefed" || c.status === "failed") return { status: c.status, note: c.note ?? "" };
  if (c.status === "started") {
    const engine = conversationEngine();
    const fail = async (note: string) => {
      c.status = "failed";
      c.note = note;
      c.endedAt = now;
      d.markModified("call");
      await d.save();
      return { status: "failed", note };
    };
    if (!engine || !c.providerConversationId) return fail("La conversation n'a pas démarré (micro ou connexion).");
    const deadline = Date.now() + (opts.waitMs ?? 20_000);
    let call: Awaited<ReturnType<ConversationEngine["fetchConversation"]>> = null;
    let fetched = false;
    for (;;) {
      try {
        call = await engine.fetchConversation(c.providerConversationId);
        fetched = true;
      } catch (e) {
        console.error("[placement] call fetch", e);
      }
      if ((fetched && !call) || (call && call.status !== "processing") || Date.now() >= deadline) break;
      await sleep(opts.pollMs ?? 2000);
    }
    if (!call) {
      if (!fetched) throw new PlacementError("La conversation est en cours d'enregistrement : réessayez dans un instant.");
      return fail("La conversation n'a pas démarré (micro ou connexion).");
    }
    if (opts.keepIfLive && call.status === "processing" && now.getTime() - new Date(c.startedAt).getTime() < ((c.limitS || CALL_MAX_S) + 300) * 1000) return { status: "started", note: "" };
    if (call.agentId !== c.agentId) return fail("Cette conversation ne correspond pas au test.");
    d.set("call.transcript", call.transcript);
    c.durationS = call.durationS || Math.round(call.transcript.at(-1)?.t ?? 0);
    const perMinute = (await budgetState(now)).microsPerMinute;
    c.costMicros = perMinute !== null ? Math.round((c.durationS / 60) * perMinute) : (call.costMicros ?? Math.round((c.durationS / 60) * ESTIMATE_MICROS_PER_MINUTE));
    c.endedAt = now;
    c.status = "ended";
    d.markModified("call");
    await d.save();
    if (c.durationS > 0) {
      await recordVisitorUsage({ kind: "conversation", feature: "placement_call", provider: engine.name, seconds: c.durationS, costMicros: c.costMicros }, now).catch((e) => console.error("[placement] usage", e));
      await alertIfNeeded(now).catch(() => {});
    }
  }
  // Ended: the debrief (again).
  const transcript: ConversationTurn[] = (c.transcript ?? []).map((x) => ({ role: x.role as "agent" | "user", text: x.text ?? "", t: x.t ?? 0 }));
  if (tooShort(transcript)) {
    c.note = "La conversation était trop courte pour être analysée.";
    d.markModified("call");
    await d.save();
    return { status: c.status, note: c.note };
  }
  const activity = c.activityId ? await Activity.findById(c.activityId).select("title level content").lean<ActivityDoc>() : null;
  if (!activity) {
    c.note = "Le scénario de la conversation n'existe plus.";
    d.markModified("call");
    await d.save();
    return { status: c.status, note: c.note };
  }
  const input = { brief: briefOf(activity, c.difficulty ?? 2), transcript, persona: await loadPersona() };
  let debrief: Debrief | null = null;
  for (let attempt = 0; attempt < 3 && !debrief; attempt++) {
    if (attempt) await sleep(opts.retryDelayMs ?? attempt * 4000);
    try {
      const r = await aiServices().feedback.rolePlayDebrief(input);
      debrief = cleanDebrief(r.debrief, transcript, input.brief.goals);
      await recordVisitorUsage({ kind: "llm", feature: "placement_debrief", provider: r.usage.provider, tokens: r.usage.inputTokens + r.usage.outputTokens, costMicros: r.usage.costMicros }, now).catch(() => {});
    } catch (e) {
      console.error(`[placement] debrief attempt ${attempt + 1}`, e);
    }
  }
  if (!debrief) {
    c.note = "L'analyse de votre conversation n'a pas pu être préparée : réessayez dans un instant.";
    d.markModified("call");
    await d.save();
    return { status: c.status, note: c.note };
  }
  c.debrief = debrief;
  c.score = debriefScore(debrief);
  c.note = "";
  c.status = "debriefed";
  d.markModified("call");
  if (d.speakingStatus === "not_taken") d.speakingStatus = "pending_review";
  if (d.writtenAt) await saveResult(d);
  await d.save();
  return { status: c.status, note: "" };
}

/**
 * Scheduler (every 10 min): calls left open (tab closed) are read and metered, and attempts whose
 * written part is done but never finalised (closed during the speaking part) get their result and
 * email after an hour.
 */
export async function settlePlacement(now = new Date()): Promise<{ calls: number; finalized: string[] }> {
  const open = await PlacementAttempt.find({ "call.status": "started", "call.startedAt": { $lt: new Date(now.getTime() - 15 * 60_000) } }).limit(20);
  for (const d of open) await finishCallOf(d, { waitMs: 0, keepIfLive: true }, now).catch((e) => console.error("[placement] settle call", e));
  const stale = await PlacementAttempt.find({ writtenAt: { $lt: new Date(now.getTime() - 3600_000) }, completedAt: null, "call.status": { $ne: "started" } }).select("_id").limit(20).lean();
  const finalized: string[] = [];
  for (const s of stale) {
    const d = await PlacementAttempt.findById(s._id);
    if (!d) continue;
    await finalizeDoc(d, now).catch((e) => console.error("[placement] finalize", e));
    finalized.push(String(d._id));
  }
  return { calls: open.length, finalized };
}

// ── Final result ────────────────────────────────────────────────────────────

async function finalizeDoc(d: InstanceType<typeof PlacementAttempt>, now: Date) {
  if (!d.writtenAt || !d.lead) throw new PlacementError("Terminez d'abord le test.");
  if (isPremium(d) && !d.jobWords && d.lead.field) {
    try {
      const { professionWordsToday } = await import("@/lib/vocabulary");
      const words = await professionWordsToday(d.lead.field, now);
      d.jobWords = words.slice(0, 2).map((w) => ({ word: w.word, translation: w.translation, frNote: w.frNote, example: w.examples[0]?.en ?? w.example, exampleFr: w.examples[0]?.fr ?? "" }));
      d.markModified("jobWords");
    } catch (e) {
      console.error("[placement] job words", e);
    }
  }
  if (d.call?.status === "started") {
    // Still open (tab closed during the call): settled later by the scheduler.
  }
  await saveResult(d);
  if (!d.completedAt) d.completedAt = now;
  await d.save();
}

/** « Voir mon résultat »: completes the attempt (stored); the email is sent by the action after the response. */
export async function finalize(token: string, now = new Date()) {
  const d = await byToken(token);
  const isNew = !d.completedAt;
  await finalizeDoc(d, now);
  return { isNew };
}

export async function attemptByToken(token: string) {
  return byToken(token).then((d) => d.toObject() as PlacementAttemptDoc).catch(() => null);
}

export { hash as tokenHash };
