import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PlacementAttempt, PlacementAudio } from "@/models";
import { BANK_VERSION, CEFR, FORMS, FORM_IDS, GRAMMAR_GROUPS, LISTENING_GROUPS, PRON, VOCABULARY_GROUPS, audioKeys, formOf, missingAudio, publicBank, repeatKey, unitSeconds, type Form, type Mcq } from "@/lib/placement/bank";
import { computeResult, type Answers } from "@/lib/placement/scoring";
import { attemptState, saveAnswer, saveRepeat, saveSelfAssessment, startFree, startUnit, submitLead, submitUnit } from "@/lib/placement/service";
import { placementReady } from "@/lib/placement/audio";

/* Level versions of the placement test (owner decision 2026-12-16) and « listen and repeat ». */

const ALL_AUDIO = Object.fromEntries(audioKeys().filter((k) => !k.human).map((k) => [k.key, 20]));
const allItems = (f: Form) => [...f.grammar, ...f.vocabulary, ...f.clips.flatMap((c) => c.items)];
/** Right answers on the levels up to `upTo` (CEFR), wrong ones above; the pronunciation items right. */
function upTo(f: Form, top: string | null): Answers {
  const a: Answers = {};
  for (const it of allItems(f)) a[it.id] = top && CEFR.indexOf(it.cefr) <= CEFR.indexOf(top as Mcq["cefr"]) ? it.answer : it.options.find((o) => o.id !== it.answer)!.id;
  for (const p of PRON.filter((p) => p.kind === "single")) a[p.id] = p.answer;
  return a;
}

describe("level versions: content", () => {
  it("each new version: 5 grammar and 5 vocabulary questions per level it covers, 5 clips of 3 questions", () => {
    for (const id of ["intermediate", "upper"] as const) {
      const f = FORMS()[id];
      expect(f.levels).toHaveLength(3);
      for (const c of f.levels) {
        expect(f.grammar.filter((i) => i.cefr === c)).toHaveLength(5);
        expect(f.vocabulary.filter((i) => i.cefr === c)).toHaveLength(5);
      }
      expect(f.clips.map((c) => c.id)).toEqual(["L1", "L2", "L3", "L4", "L5"]);
      for (const c of f.clips) {
        expect(c.items).toHaveLength(3);
        expect(f.levels).toContain(c.cefr);
      }
      expect(f.repeat).toHaveLength(5);
    }
  });

  it("ids and audio keys are unique across versions; answers are options; tags belong to a group", () => {
    const ids = [...FORM_IDS.flatMap((f) => allItems(FORMS()[f]).map((i) => i.id)), ...PRON.map((p) => p.id), ...FORM_IDS.flatMap((f) => FORMS()[f].repeat.map((r) => r.id))];
    expect(new Set(ids).size).toBe(ids.length);
    const keys = audioKeys().map((k) => k.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual(expect.arrayContaining(["L1", "I-L1", "U-L5", repeatKey("IR1"), repeatKey("GR5")]));
    const tags = new Set([...Object.values(GRAMMAR_GROUPS), ...Object.values(VOCABULARY_GROUPS), ...Object.values(LISTENING_GROUPS)].flat());
    for (const f of FORM_IDS) {
      for (const it of allItems(FORMS()[f])) {
        expect(it.options.map((o) => o.id)).toContain(it.answer);
        expect(new Set(it.options.map((o) => o.text)).size).toBe(it.options.length);
        for (const t of it.tags) expect(tags.has(t), `${it.id} tag ${t}`).toBe(true);
      }
    }
  });

  it("the browser gets the version's questions and clip audio keys, never answers or scripts", () => {
    const pub = publicBank(7, ALL_AUDIO, formOf("upper"));
    expect(pub.form).toBe("upper");
    expect(pub.grammar.items[0].id).toBe("UG01");
    expect(pub.clips.map((c) => c.audio)).toEqual(["U-L1", "U-L2", "U-L3", "U-L4", "U-L5"]);
    expect(pub.repeat.map((r) => r.id)).toEqual(["UR1", "UR2", "UR3", "UR4", "UR5"]);
    const json = JSON.stringify(pub);
    expect(json).not.toMatch(/"answer"|"script"|"lines"|Tamale/);
    // Timers from the version's own clips; a sentence without audio is left out of « listen and repeat ».
    expect(unitSeconds("L1", { "U-L1": 30 }, {}, formOf("upper"))).toBe(2 * 30 + 15 * 3 + 10);
    expect(publicBank(7, { ...ALL_AUDIO, [repeatKey("UR2")]: 0 }, formOf("upper")).repeat).toHaveLength(4);
    expect(missingAudio({ ...ALL_AUDIO, "I-L3": 0 }, formOf("intermediate"))).toEqual(["I-L3"]);
    expect(missingAudio({ ...ALL_AUDIO, "I-L3": 0 }, formOf("general"))).toEqual([]);
  });
});

describe("level versions: scoring", () => {
  it("intermediate: right up to B1 → B1; nothing right → A1 with « try an easier test »; everything → B2 with « try the harder one »", () => {
    const f = formOf("intermediate");
    const b1 = computeResult({ answers: upTo(f, "B1"), audio: ALL_AUDIO, form: "intermediate" });
    expect([b1.grammar.level, b1.vocabulary.level, b1.listening.level, b1.overall.level, b1.formHint, b1.form]).toEqual(["B1", "B1", "B1", "B1", null, "intermediate"]);
    const none = computeResult({ answers: upTo(f, null), audio: ALL_AUDIO, form: "intermediate" });
    expect([none.overall.level, none.formHint]).toEqual(["A1", "easier"]);
    const all = computeResult({ answers: upTo(f, "C1"), audio: ALL_AUDIO, form: "intermediate" });
    expect([all.overall.level, all.formHint, all.score]).toEqual(["B2", "harder", 100]);
  });

  it("upper: right up to B2 → B2; up to C1 → C1; nothing right → A2 with « try an easier test »", () => {
    const f = formOf("upper");
    expect(computeResult({ answers: upTo(f, "B2"), audio: ALL_AUDIO, form: "upper" }).overall.level).toBe("B2");
    const c1 = computeResult({ answers: upTo(f, "C1"), audio: ALL_AUDIO, form: "upper" });
    expect([c1.overall.level, c1.formHint, c1.programme]).toEqual(["C1", null, "advanced"]);
    const none = computeResult({ answers: upTo(f, null), audio: ALL_AUDIO, form: "upper" });
    expect([none.overall.level, none.formHint]).toEqual(["A2", "easier"]);
  });

  it("« + » needs 4 of 5 at the level and one right above", () => {
    const f = formOf("intermediate");
    const a = upTo(f, "B1");
    const b2 = f.grammar.filter((i) => i.cefr === "B2");
    a[b2[0].id] = b2[0].answer; // one B2 question right
    expect(computeResult({ answers: a, audio: ALL_AUDIO, form: "intermediate" }).grammar.level).toBe("B1+");
  });

  it("« listen and repeat » counts in the pronunciation indicator and points", () => {
    const f = formOf("general");
    const base = { answers: upTo(f, "B1"), audio: ALL_AUDIO };
    expect(computeResult(base).pronunciation).toMatchObject({ combined: 1, repeat: null, indicator: "good" });
    const r = computeResult({ ...base, repeat: 40 });
    expect(r.pronunciation).toMatchObject({ combined: 0.7, repeat: 40, indicator: "to_work" });
    expect(r.points.pronunciation).toBeCloseTo(7);
  });
});

// ── Service ─────────────────────────────────────────────────────────────────
let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await Promise.all([PlacementAttempt.deleteMany({}), PlacementAudio.deleteMany({})]);
  await PlacementAudio.insertMany(Object.entries(ALL_AUDIO).map(([key, durationS]) => ({ key, bankVersion: BANK_VERSION, mediaId: new Types.ObjectId(), storageKey: `x/${key}.mp3`, durationS })));
});

const lead = { firstName: "Awa", lastName: "Traoré", field: "comptable", email: "awa@example.com", consentAnalysis: true };
const UNITS = ["grammar", "vocabulary", "L1", "L2", "L3", "L4", "L5", "pron"] as const;

describe("level versions: attempts", () => {
  it("a version is offered once its own clips have audio", async () => {
    expect((await placementReady()).forms).toEqual(["general", "intermediate", "upper"]);
    await PlacementAudio.deleteOne({ key: "U-L4" });
    const r = await placementReady();
    expect([r.ready, r.forms, r.missingByForm.upper]).toEqual([true, ["general", "intermediate"], ["U-L4"]]);
  });

  it("runs the chosen version: its questions only, its result, then « listen and repeat » before the result", async () => {
    const t0 = new Date("2026-12-16T10:00:00Z");
    const { token } = await startFree(lead, {}, undefined, t0, "intermediate");
    let st = await attemptState(token, t0);
    expect([st.form, st.bank.form, st.bank.grammar.items.length, st.repeatDone]).toEqual(["intermediate", "intermediate", 15, false]);
    await saveSelfAssessment(token, { sa1: "B1" });
    await startUnit(token, "grammar", t0);
    expect(await saveAnswer(token, "IG01", "b", {}, t0)).toEqual({ ok: true });
    expect(await saveAnswer(token, "G01", "b", {}, t0)).toMatchObject({ ok: false }); // the general test's question
    await expect(saveRepeat(token, ["x"])).rejects.toThrow(/prononciation/);
    for (const u of UNITS) {
      await startUnit(token, u, t0);
      await submitUnit(token, u, t0);
    }
    const f = formOf("intermediate");
    const r = await saveRepeat(token, f.repeat.map((x, i) => (i < 4 ? x.text : "")));
    expect(r.percent).toBe(80); // the fifth sentence not tried = 0
    st = await attemptState(token, t0);
    expect(st.repeatDone).toBe(true);
    await submitLead(token, {}, {}, t0);
    const d = await PlacementAttempt.findOne().lean();
    expect([d!.form, (d!.result as { form: string }).form, (d!.result as { pronunciation: { repeat: number } }).pronunciation.repeat]).toEqual(["intermediate", "intermediate", 80]);
    await expect(saveRepeat(token, [])).rejects.toThrow(/déjà terminé/);
  });

  it("skipping « listen and repeat » (no microphone) is recorded and leaves it out of the result", async () => {
    const t0 = new Date("2026-12-16T10:00:00Z");
    const { token } = await startFree(lead, {}, undefined, t0);
    for (const u of UNITS) {
      await startUnit(token, u, t0);
      await submitUnit(token, u, t0);
    }
    expect(await saveRepeat(token, [])).toEqual({ percent: null, sentences: [] });
    await submitLead(token, {}, {}, t0);
    const d = await PlacementAttempt.findOne().lean();
    expect([d!.form, d!.repeat?.skipped, (d!.result as { pronunciation: { repeat: number | null } }).pronunciation.repeat]).toEqual(["general", true, null]);
  });
});
