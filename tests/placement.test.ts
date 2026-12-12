import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Activity, AiUsage, AppSettings, PlacementAttempt, PlacementAudio } from "@/models";
import { setAiServicesForTests } from "@/lib/ai";
import { FakeConversationEngine, FakeFeedbackService } from "@/lib/ai/fake";
import { contentProblem } from "@/lib/lab/content";
import { BANK_VERSION, CEFR, CLIPS, GRAMMAR, PRON, VOCABULARY, activePron, audioKeys, missingAudio, publicBank, shuffledOptions, unitSeconds, type Mcq } from "@/lib/placement/bank";
import { callDifficulty, computeResult, overallLevel, programmeFor, sectionLevel, speakingLevel, type Answers } from "@/lib/placement/scoring";
import { attemptState, callAvailability, createPlacementRolePlay, finishCall, saveAnswer, saveReadAloud, saveSelfAssessment, startAttempt, startCall, startUnit, submitLead, submitUnit, GRACE_MS } from "@/lib/placement/service";
import { staffUnlock, startPremium } from "@/lib/placement/premium";
import { buildReport } from "@/lib/placement/report";

// ── Helpers ────────────────────────────────────────────────────────────────
/** Answers with `k[i]` right answers at each level A1…C1 (the others « Je ne sais pas »). */
function answer(items: Mcq[], perLevel: number[]): Answers {
  const a: Answers = {};
  CEFR.forEach((c, li) => {
    items
      .filter((i) => i.cefr === c)
      .forEach((it, j) => {
        a[it.id] = j < (perLevel[li] ?? 0) ? it.answer : "dont_know";
      });
  });
  return a;
}
const listeningItems = CLIPS.flatMap((c) => c.items);
const ALL_AUDIO = Object.fromEntries(audioKeys().map((k) => [k.key, 20]));
const NO_AB = Object.fromEntries(audioKeys().filter((k) => !k.human).map((k) => [k.key, 20]));
const pron = (n: number, audio = ALL_AUDIO): Answers => Object.fromEntries(activePron(audio).map((p, i) => [p.id, i < n ? p.answer : p.options.find((o) => o.id !== p.answer)!.id]));

describe("bank", () => {
  it("has 3 questions per level in the written and listening parts, unique ids, answers among the options", () => {
    for (const items of [GRAMMAR, VOCABULARY, listeningItems]) for (const c of CEFR) expect(items.filter((i) => i.cefr === c)).toHaveLength(3);
    const ids = [...GRAMMAR, ...VOCABULARY, ...listeningItems, ...PRON].map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const it of [...GRAMMAR, ...VOCABULARY, ...listeningItems, ...PRON]) expect(it.options.map((o) => o.id)).toContain(it.answer);
  });

  it("never sends answers or scripts to the browser; options shuffled per attempt but stable", () => {
    const pub = JSON.stringify(publicBank(42, ALL_AUDIO));
    expect(pub).not.toMatch(/"answer"|"script"|"lines"|Lumen Water Alliance in Accra/);
    expect(shuffledOptions(42, "G01", GRAMMAR[0].options)).toEqual(shuffledOptions(42, "G01", GRAMMAR[0].options));
    const orders = new Set(Array.from({ length: 20 }, (_, s) => shuffledOptions(s, "V01", VOCABULARY[0].options).map((o) => o.id).join("")));
    expect(orders.size).toBeGreaterThan(3);
    expect(shuffledOptions(7, "P05", PRON[4].options).map((o) => o.id)).toEqual(["A", "B"]); // A/B items keep their order
    expect(publicBank(1, ALL_AUDIO).pron.items.find((p) => p.id === "P01")!.dontKnow).toBe(false); // no « Je ne sais pas » on two choices
  });

  it("times section 3 from the audio and leaves P05/P06 out until recorded", () => {
    expect(unitSeconds("L1", { L1: 25 })).toBe(2 * 25 + 15 * 3 + 10);
    expect(activePron(NO_AB).map((p) => p.id)).toEqual(["P01", "P02", "P03", "P04"]);
    expect(missingAudio(NO_AB)).toEqual([]);
    expect(missingAudio({})).toContain("L3");
  });
});

describe("scoring (spec §15, adapted to 3 questions per level)", () => {
  it("A — everything right: C1 everywhere, 100/100, Advanced + coaching note", () => {
    const r = computeResult({ answers: { ...answer(GRAMMAR, [3, 3, 3, 3, 3]), ...answer(VOCABULARY, [3, 3, 3, 3, 3]), ...answer(listeningItems, [3, 3, 3, 3, 3]), ...pron(6) }, audio: ALL_AUDIO });
    expect([r.grammar.level, r.vocabulary.level, r.listening.level, r.overall.level, r.score]).toEqual(["C1", "C1", "C1", "C1", 100]);
    expect([r.programme, r.programmeNote, r.pronunciation.indicator]).toEqual(["advanced", "coaching", "good"]);
  });

  it("B — intermediate profile", () => {
    const r = computeResult({ answers: { ...answer(GRAMMAR, [3, 3, 2, 1, 0]), ...answer(VOCABULARY, [3, 3, 1, 0, 0]), ...answer(listeningItems, [3, 2, 1, 0, 0]), ...pron(3) }, audio: ALL_AUDIO });
    expect(r.grammar.level).toBe("B1");
    expect(r.vocabulary.level).toBe("A2+"); // A2 perfect and one right at B1
    expect(r.listening.level).toBe("A2"); // A2 not perfect → no +
    expect(r.overall.m).toBeCloseTo(0.35 * 3 + 0.25 * 2 + 0.4 * 2); // 2.35 → A2, no +
    expect(r.overall.level).toBe("A2");
    expect([r.programme, r.programmeNote, r.pronunciation.indicator]).toEqual(["beginner", null, "to_work"]);
    expect(r.priorities).not.toContain("listening_gap"); // 2 > 2.5 − 1
  });

  it("C — all « Je ne sais pas »: Pré-A1, 0/100, Beginner with the basics note", () => {
    const r = computeResult({ answers: { ...answer(GRAMMAR, [0, 0, 0, 0, 0]), ...answer(VOCABULARY, [0, 0, 0, 0, 0]), ...answer(listeningItems, [0, 0, 0, 0, 0]), ...pron(0) }, audio: ALL_AUDIO });
    expect([r.grammar.level, r.vocabulary.level, r.listening.level, r.overall.level, r.score, r.programme, r.programmeNote]).toEqual(["Pré-A1", "Pré-A1", "Pré-A1", "Pré-A1", 0, "beginner", "basics"]);
    expect(r.dontKnow).toBe(45);
  });

  it("D — one miss at the bottom is tolerated; E — two are not", () => {
    const lv = (k: number[]) => sectionLevel(Object.fromEntries(CEFR.map((c, i) => [c, { correct: k[i], total: 3 }])) as never);
    expect(lv([1, 2, 2, 1, 0])).toEqual({ num: 3, plus: false }); // B1 (A1 not validated, tolerated)
    expect(lv([1, 1, 2, 0, 0])).toEqual({ num: 0, plus: false }); // B1 validated but two lower levels not
    expect(lv([3, 3, 3, 1, 0])).toEqual({ num: 3, plus: true }); // B1+ : B1 perfect, one right at B2
    expect(lv([3, 3, 3, 3, 3]).plus).toBe(false); // no + at C1
  });

  it("F — listening gap: grammar B2, vocabulary B2, listening A2 → B1, gap fired, coaching hint", () => {
    const r = computeResult({ answers: { ...answer(GRAMMAR, [3, 3, 3, 2, 0]), ...answer(VOCABULARY, [3, 3, 2, 2, 0]), ...answer(listeningItems, [3, 2, 0, 0, 0]), ...pron(6) }, audio: ALL_AUDIO });
    expect([r.grammar.level, r.vocabulary.level, r.listening.level]).toEqual(["B2", "B2", "A2"]);
    expect(r.overall.m).toBeCloseTo(3.2);
    expect(r.overall.level).toBe("B1");
    expect(r.priorities).toContain("listening_gap");
    expect(r.coachingHint).toBe(true);
  });

  it("G — P05/P06 missing: pronunciation on 4 items", () => {
    const r = computeResult({ answers: pron(4, NO_AB), audio: NO_AB });
    expect([r.points.pronunciation, r.pronunciation.indicator, r.pronunciation.total]).toEqual([10, "good", 4]);
  });

  it("overall « + » and the programme notes", () => {
    expect(overallLevel(3, 2, 2)).toMatchObject({ num: 2, plus: false }); // m 2.35
    expect(overallLevel(3, 3, 2)).toMatchObject({ level: "A2+" }); // m 2.6
    expect(overallLevel(4, 3, 3)).toMatchObject({ level: "B1" }); // m 3.35
    expect(overallLevel(3, 3, 3)).toMatchObject({ level: "B1" });
    expect(programmeFor(2, true)).toEqual({ programme: "beginner", note: "near_intermediate" });
    expect(programmeFor(3, true)).toEqual({ programme: "intermediate", note: "near_advanced" });
    expect(programmeFor(4, true)).toEqual({ programme: "advanced", note: null });
  });

  it("speaking level from the Team Ish call, and its effect on priorities", () => {
    expect(callDifficulty(0)).toBe(1);
    expect(callDifficulty(3)).toBe(3);
    expect(speakingLevel({ difficulty: 3, scores: { grammar: 8, vocabulary: 9, fluency: 8, goalCompletion: 9 } })).toMatchObject({ level: "B1+" });
    expect(speakingLevel({ difficulty: 3, scores: { grammar: 6, vocabulary: 6, fluency: 7, goalCompletion: 6 } })).toMatchObject({ level: "B1" });
    expect(speakingLevel({ difficulty: 3, scores: { grammar: 4, vocabulary: 5, fluency: 4, goalCompletion: 5 } })).toMatchObject({ level: "A2" });
    expect(speakingLevel({ difficulty: 1, scores: { grammar: 1, vocabulary: 2, fluency: 1, goalCompletion: 0 } })).toMatchObject({ level: "Pré-A1" });
    const answers = { ...answer(GRAMMAR, [3, 3, 3, 1, 0]), ...answer(VOCABULARY, [3, 3, 3, 1, 0]), ...answer(listeningItems, [3, 3, 2, 1, 0]), ...pron(6) };
    const r = computeResult({ answers, audio: ALL_AUDIO, speaking: { difficulty: 3, scores: { grammar: 3, vocabulary: 4, fluency: 3, goalCompletion: 4 } } });
    expect(r.speaking?.level).toBe("A1");
    expect(r.priorities).toContain("speaking_practice");
    expect(r.coachingHint).toBe(true);
  });

  it("read-aloud accuracy blends into the pronunciation indicator; self-assessment drives perception", () => {
    const base = { answers: { ...answer(GRAMMAR, [3, 3, 3, 1, 0]), ...answer(VOCABULARY, [3, 3, 3, 1, 0]), ...answer(listeningItems, [3, 3, 2, 1, 0]), ...pron(6) }, audio: ALL_AUDIO };
    expect(computeResult({ ...base, readAloud: 20 }).pronunciation).toMatchObject({ combined: 0.6, indicator: "to_work" });
    expect(computeResult({ ...base, selfAssessment: { sa1: "A1", sa2: 4 } })).toMatchObject({ perception: "under" });
    expect(computeResult({ ...base, selfAssessment: { sa1: "A1", sa2: 4 } }).priorities).toContain("speaking_confidence");
    expect(computeResult({ ...base, selfAssessment: { sa1: "C1", sa2: 4 } }).perception).toBe("over");
    expect(computeResult({ ...base, selfAssessment: { sa1: "B1", sa2: 4 } }).perception).toBe(null);
  });
});

// ── Service (in-memory MongoDB) ─────────────────────────────────────────────
let mongo: MongoMemoryServer;
let engine: FakeConversationEngine;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterAll(async () => {
  setAiServicesForTests(null);
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await Promise.all([PlacementAttempt.deleteMany({}), PlacementAudio.deleteMany({}), Activity.deleteMany({}), AppSettings.deleteMany({}), AiUsage.deleteMany({})]);
  engine = new FakeConversationEngine();
  setAiServicesForTests({ feedback: new FakeFeedbackService(), conversation: engine });
  await PlacementAudio.insertMany(Object.entries(NO_AB).map(([key, durationS]) => ({ key, bankVersion: BANK_VERSION, mediaId: new Types.ObjectId(), storageKey: `x/${key}.mp3`, durationS })));
});

const UNITS = ["grammar", "vocabulary", "L1", "L2", "L3", "L4", "L5", "pron"] as const;

async function finishWritten(token: string, t0: Date) {
  await saveSelfAssessment(token, { sa1: "B1", sa2: 4, sa3: 3 });
  for (const u of UNITS) {
    await startUnit(token, u, t0);
    await submitUnit(token, u, t0);
  }
}
const lead = { firstName: "Awa", lastName: "Traoré", field: "comptable", email: "awa@example.com", consentAnalysis: true };
/** A Premium attempt opened by staff (the speaking part is Premium only). */
async function premium() {
  const { token } = await startPremium(lead);
  await staffUnlock(token);
  return { token };
}

describe("attempts", () => {
  it("runs the units in order with server deadlines that survive a reload", async () => {
    const t0 = new Date("2026-12-08T10:00:00Z");
    const { token } = await startAttempt();
    await expect(startUnit(token, "vocabulary", t0)).rejects.toThrow(/précédente/);
    const s = await startUnit(token, "grammar", t0);
    expect(s.deadlineAt - t0.getTime()).toBe(7 * 60_000);
    // Reloaded 2 minutes later: same deadline, the clock goes on.
    const again = await startUnit(token, "grammar", new Date(t0.getTime() + 120_000));
    expect(again.deadlineAt).toBe(s.deadlineAt);
    const st = await attemptState(token, new Date(t0.getTime() + 120_000));
    expect(st.units.grammar).toMatchObject({ deadlineAt: s.deadlineAt, submitted: false });
    expect(JSON.stringify(st)).not.toMatch(/"answer"|"script"/);
  });

  it("stores answers, refuses them after the deadline + 10 s and closes the unit when the person comes back late", async () => {
    const t0 = new Date("2026-12-08T10:00:00Z");
    const { token } = await startAttempt();
    const { deadlineAt } = await startUnit(token, "grammar", t0);
    expect(await saveAnswer(token, "G01", "b", { ms: 3000 }, t0)).toEqual({ ok: true });
    expect(await saveAnswer(token, "G01", "x", {}, t0)).toMatchObject({ ok: false });
    expect(await saveAnswer(token, "G03", "dont_know", {}, new Date(deadlineAt + GRACE_MS - 1))).toEqual({ ok: true });
    const late = await saveAnswer(token, "G05", "c", {}, new Date(deadlineAt + GRACE_MS + 1));
    expect(late).toMatchObject({ ok: false, late: true });
    const d = await PlacementAttempt.findOne().lean();
    expect(Object.keys(d!.responses as object).sort()).toEqual(["G01", "G03"]);
    expect(d!.lateResponses).toHaveLength(1);
    const st = await attemptState(token, new Date(deadlineAt + 60_000));
    expect(st.units.grammar).toMatchObject({ submitted: true, timedOut: true });
    expect(st.answers).toEqual({ G01: "b", G03: "dont_know" });
  });

  it("needs every unit closed before the email; computes and stores the written result; marks retakes", async () => {
    const t0 = new Date("2026-12-08T10:00:00Z");
    const { token } = await startAttempt();
    await expect(submitLead(token, lead, {}, t0)).rejects.toThrow(/toutes les parties/);
    await finishWritten(token, t0);
    await expect(submitLead(token, { ...lead, consentAnalysis: false }, {}, t0)).rejects.toThrow(/accepter/);
    const r = await submitLead(token, lead, {}, t0);
    expect(r.overall).toBe("Pré-A1");
    const second = await startAttempt();
    await finishWritten(second.token, t0);
    await submitLead(second.token, lead, {}, t0);
    expect((await PlacementAttempt.find().sort({ createdAt: 1 }).lean()).map((x) => x.isRetake)).toEqual([false, true]);
  });

  it("re-scores the read-aloud check on the server (Premium only)", async () => {
    const t0 = new Date();
    const free = await startAttempt();
    await finishWritten(free.token, t0);
    await submitLead(free.token, lead, {}, t0);
    await expect(saveReadAloud(free.token, ["Thank you for your email.", "a", "b"])).rejects.toThrow(/Premium/);
    const { token } = await premium();
    await finishWritten(token, t0);
    await submitLead(token, {}, {}, t0);
    await expect(saveReadAloud(token, ["Thank you for your email."])).rejects.toThrow(/trois/);
    const r = await saveReadAloud(token, ["Thank you for your email.", "I think we can hold the meeting on Thursday the third of April.", "Last month we work hard", "", ""]);
    expect(r.sentences[0].percent).toBe(100);
    expect(r.percent).toBeLessThan(60); // skipped sentences count as 0
  });
});

describe("the Team Ish call", () => {
  async function readyScenario() {
    const id = await createPlacementRolePlay(new Types.ObjectId().toHexString(), "Anisha");
    await Activity.updateOne({ _id: id }, { $set: { status: "ready", "content.voiceId": "voice1", "content.voiceName": "V" } });
    const a = await Activity.findById(id).lean();
    expect(contentProblem("role_play", a!.content)).toBeFalsy();
    expect(a!.tags).toContain("placement");
    await AppSettings.updateOne({ key: "global" }, { $set: { "placement.activityId": a!._id } }, { upsert: true });
    return a!;
  }

  it("runs at the written level's difficulty, meters the visitor's call and adds a speaking level", async () => {
    await readyScenario();
    const t0 = new Date();
    const { token } = await premium();
    await finishWritten(token, t0);
    await submitLead(token, {}, {}, t0);
    expect((await callAvailability(token)).available).toBe(true);
    const s = await startCall(token);
    expect(s.limitS).toBeLessThanOrEqual(180);
    const d = await PlacementAttempt.findOne().lean();
    expect(d!.call!.difficulty).toBe(1); // Pré-A1 written result
    engine.script(d!.call!.providerConversationId!, {
      agentId: d!.call!.agentId!,
      durationS: 150,
      transcript: [
        { role: "agent", text: "Hi! Can you tell me about yourself?", t: 0 },
        { role: "user", text: "Hello, I work as an accountant in a bank in Ouagadougou.", t: 5 },
        { role: "agent", text: "What do you do on a typical day?", t: 20 },
        { role: "user", text: "On a typical day I check the accounts and I prepare reports for my director.", t: 30 },
      ],
    });
    const f = await finishCall(token, { waitMs: 0, retryDelayMs: 0 });
    expect(f.status).toBe("debriefed");
    const after = await PlacementAttempt.findOne().lean();
    expect(after!.speakingStatus).toBe("pending_review");
    expect((after!.result as { speaking: unknown }).speaking).toBeTruthy();
    const usage = await AiUsage.find({ kind: "conversation" }).lean();
    expect(usage).toHaveLength(1);
    expect(usage[0].userId).toBeNull();
    // One call per attempt; a free attempt never gets one.
    expect((await callAvailability(token)).available).toBe(false);
    const other = await startAttempt();
    await finishWritten(other.token, t0);
    await submitLead(other.token, lead, {}, t0);
    expect((await callAvailability(other.token)).reason).toMatch(/Premium/);
    // The report shows the speaking part.
    const v = await buildReport(after!, { partnerName: "Anisha" });
    expect(v!.tier).toBe("premium");
    expect(v!.speaking.state).toBe("auto");
    expect(v!.programme.name).toBe("MaelEnglish Essentials Beginner");
  });

  it("is unavailable without a ready scenario", async () => {
    const t0 = new Date();
    const { token } = await premium();
    await finishWritten(token, t0);
    await submitLead(token, {}, {}, t0);
    expect((await callAvailability(token)).available).toBe(false);
    await expect(startCall(token)).rejects.toThrow(/pas encore disponible/);
  });
});
