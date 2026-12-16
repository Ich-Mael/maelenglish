import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Activity, AiUsage, Media, StudioCharter, StudioRun, StudioSnapshot } from "@/models";
import { DEFAULT_CHARTER, cleanCharter, forbiddenHits } from "@/lib/studio/charter";
import { FakeStudioAi, setStudioAiForTests, type StudioAi } from "@/lib/studio/ai";
import { OUTPUT, blindView, compareAnswers, labToDraft, toLab, type Draft } from "@/lib/studio/schemas";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { applyFix, audioOutdated, chooseSetting, createVariant, currentCharter, editTargets, generateActivity, generateSeries, generateStudioAudio, ignoreIssue, listSnapshots, recheck, restoreSnapshot, reviseActivity, saveCharter, saveScript, saveSpeakers, suggestVoices, targetsFor, usage } from "@/lib/studio/service";
import { updateActivity } from "@/lib/lab/service";
import type { DictationContent, ListeningContent, MatchContent, RolePlayContent } from "@/lib/lab/types";
import { STUDIO_TYPES, type StudioType } from "@/lib/studio/types";
import type { StudioInfo } from "@/lib/studio/types";

/* Content Studio (CONTENT_STUDIO_SPEC.md, phase 1). */

describe("charter (pure)", () => {
  it("cleans an edited charter, normalising the setting targets", () => {
    const c = cleanCharter({ ...DEFAULT_CHARTER, settingTargets: { local_francophone: 7, regional_anglophone: 2, abroad: 1 }, countries: ["bf", "xx1", "CI"] });
    expect(c.settingTargets).toEqual({ local_francophone: 0.7, regional_anglophone: 0.2, abroad: 0.1 });
    expect(c.countries).toEqual(["BF", "CI"]);
    expect(cleanCharter({}).cities.local).toContain("Ouagadougou");
  });

  it("flags a tram or dollars in the local setting only (acceptance: « a tram in Ouagadougou »)", () => {
    const text = "Awa takes the tram to the maquis in Ouagadougou.\nThe meal costs $12.";
    expect(forbiddenHits(text, "local_francophone", DEFAULT_CHARTER).map((h) => h.word)).toEqual(["tram", "$"]);
    expect(forbiddenHits(text, "abroad", DEFAULT_CHARTER)).toEqual([]);
  });

  it("keeps the local setting ≥ 80 % at A1-A2", () => {
    const t = targetsFor("A1", DEFAULT_CHARTER);
    expect(t.local_francophone).toBe(0.8);
    expect(t.regional_anglophone + t.abroad).toBeCloseTo(0.2);
    expect(targetsFor("B2", DEFAULT_CHARTER)).toEqual(DEFAULT_CHARTER.settingTargets);
  });
});

describe("AI output schemas", () => {
  it("every type's schema converts to a structured-output format", () => {
    for (const [type, schema] of Object.entries(OUTPUT)) expect(() => betaZodOutputFormat(schema), type).not.toThrow();
  });
});

describe("answer-key check (pure)", () => {
  it("flags a multiple-choice question with two defensible answers (acceptance)", () => {
    const content = { questions: [{ id: "q1", text: "When?", options: [{ id: "a", text: "Monday" }, { id: "b", text: "Tuesday" }], correctOptionId: "a" }], transcript: "Awa: Monday or Tuesday." };
    const b = blindView("listen_choose", content, [])!;
    expect(b.view).not.toMatch(/correct/i);
    expect(b.key).toEqual([{ item: "Question 1", answers: ["A"] }]);
    const issues = compareAnswers(b.key, [{ item: 1, answer: "A", alsoDefensible: ["B"], note: "The speaker says both days." }]);
    expect(issues).toHaveLength(1);
    expect(issues[0].problem).toMatch(/Another answer.*B/);
    expect(compareAnswers(b.key, [{ item: 1, answer: "B", alsoDefensible: [], note: "" }])[0].problem).toMatch(/answered « B »/);
  });

  it("fill the gaps: accepts any listed alternative; the blind view hides the answers", () => {
    const b = blindView("fill_gaps", { text: "I [am|'m] here.\nWe [meet] daily.", explanations: [], wordBank: false, distractors: [] }, [])!;
    expect(b.view).toContain("(1) ______");
    expect(b.view).not.toMatch(/\bam\b|meet/);
    expect(compareAnswers(b.key, [{ item: 1, answer: "'m", alsoDefensible: [], note: "" }, { item: 2, answer: "Meet.", alsoDefensible: [], note: "" }])).toEqual([]);
  });

  it("multiple choice: the AI's right-first answers are shuffled and the key follows them", () => {
    const draft = { title: "T", instructions: "", maelTip: "", durationMin: 5, country: "BF", city: "", questions: Array.from({ length: 12 }, (_, i) => ({ text: `Q${i}?`, options: ["right", "w1", "w2", "w3"], explanation: "" })) };
    const { content } = toLab("mcq", draft);
    const qs = (content as { questions: { options: { id: string; text: string }[]; correctOptionId: string }[] }).questions;
    expect(qs.every((q) => q.options.find((o) => o.id === q.correctOptionId)?.text === "right")).toBe(true);
    expect(new Set(qs.map((q) => q.correctOptionId)).size).toBeGreaterThan(1);
    const b = blindView("mcq", content, [])!;
    expect(b.view).not.toContain("*");
    expect(b.key[0].answers).toEqual([qs[0].correctOptionId.toUpperCase()]);
  });

  it("error correction: the AI's wrong words become the Lab's [wrong => right] mark; unusable items are dropped", () => {
    const draft = { title: "T", instructions: "", maelTip: "", durationMin: 5, country: "BF", city: "", items: [
      { sentence: "I am agree with you.", error: "am agree", corrections: ["agree", "am agree"], explanation: "x" },
      { sentence: "He is engineer.", error: "is engineer", corrections: ["is an engineer"], explanation: "" },
      { sentence: "Fine sentence.", error: "not there", corrections: ["x"], explanation: "" },
    ] };
    const items = (toLab("error_correction", draft).content as { items: { text: string }[] }).items;
    expect(items.map((i) => i.text)).toEqual(["I [am agree => agree] with you.", "He [is engineer => is an engineer]."]);
    const b = blindView("error_correction", { items }, [])!;
    expect(b.key[1]).toEqual({ item: "Sentence 2", answers: ["He is an engineer."] });
  });

  it("matching pairs: the right side is shuffled and the key follows it", () => {
    const pairs = ["a", "b", "c", "d"].map((x, i) => ({ id: `p${i}`, left: `L${x}`, right: `R${x}`, explanation: "", audioMediaId: "" }));
    const b = blindView("match_pairs", { pairs }, [])!;
    const letterOf = (r: string) => b.view.match(new RegExp(`([A-Z])\\) ${r}`))![1];
    expect(b.key.map((k) => k.answers[0])).toEqual(["Ra", "Rb", "Rc", "Rd"].map(letterOf));
    expect(b.key[0].answers[0]).not.toBe("A");
  });
});

// ── Service ─────────────────────────────────────────────────────────────────
let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterAll(async () => {
  setStudioAiForTests(null);
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await Promise.all([Activity.deleteMany({}), StudioSnapshot.deleteMany({}), StudioCharter.deleteMany({}), StudioRun.deleteMany({}), AiUsage.deleteMany({}), Media.deleteMany({})]);
  setStudioAiForTests(new FakeStudioAi());
  delete process.env.STUDIO_DAILY_GENERATION_LIMIT;
});

const staff = String(new Types.ObjectId());
const params = { type: "listen_choose", count: 3, level: "B1", topic: "Aïcha prepares a video call with Mark Bell to present the quarter's results", setting: "local_francophone", variety: "us" };

describe("charter versions", () => {
  it("starts from the default charter; a change is a new version, the next generation records it (acceptance)", async () => {
    expect((await currentCharter()).version).toBe(1);
    expect(await saveCharter(DEFAULT_CHARTER, staff)).toBe(1); // nothing changed
    const v = await saveCharter({ ...DEFAULT_CHARTER, food: ["attiéké"] }, staff);
    expect(v).toBe(2);
    expect((await currentCharter()).charter.food).toEqual(["attiéké"]);
    const { activityId } = await generateActivity(staff, params);
    const a = await Activity.findById(activityId).lean();
    expect((a!.studio as StudioInfo).charterVersion).toBe(2);
  });
});

describe("generation", () => {
  it("writes a draft Lab activity with its context, script, speakers and checks; logs the run", async () => {
    const { activityId } = await generateActivity(staff, params);
    const a = await Activity.findById(activityId).lean();
    expect(a).toMatchObject({ type: "listen_choose", status: "draft", level: "B1", context: { setting: "local_francophone", country: "BF", city: "Ouagadougou", variety: "us" } });
    const c = a!.content as ListeningContent;
    expect(c.questions).toHaveLength(3);
    expect(c.questions.every((q) => q.options.some((o) => o.id === q.correctOptionId && o.text === "Right"))).toBe(true);
    const st = a!.studio as StudioInfo;
    expect(st.script).toHaveLength(3);
    expect(st.speakers.map((s) => s.name)).toEqual(["Awa", "Mark"]);
    expect(st.checks).toMatchObject({ schema: null, audio: "Add the audio.", issues: [], level: { estimated: "B1", warn: false } });
    expect(await StudioRun.countDocuments({ kind: "generate", activityId })).toBe(1);
  });

  it("refuses a missing topic and respects the daily limit (acceptance)", async () => {
    await expect(generateActivity(staff, { ...params, topic: "" })).rejects.toThrow(/topic/);
    process.env.STUDIO_DAILY_GENERATION_LIMIT = "1";
    await generateActivity(staff, params);
    await expect(generateActivity(staff, params)).rejects.toThrow(/daily limit/);
    expect((await usage()).today).toBe(1);
  });

  it("« Let the Studio choose » picks the setting furthest below its target", async () => {
    const { charter } = await currentCharter();
    expect(await chooseSetting("B1", charter)).toBe("local_francophone");
    await Activity.insertMany(Array.from({ length: 6 }, () => ({ type: "fill_gaps", title: "x", level: "B1", context: { setting: "local_francophone" } })));
    expect(await chooseSetting("B1", charter)).not.toBe("local_francophone");
  });

  it("generates every supported type with content the Lab accepts", async () => {
    for (const type of ["fill_gaps", "true_false_ng", "match_pairs", "dictation", "writing_task", "role_play"]) {
      const { activityId } = await generateActivity(staff, { ...params, type, count: 4 });
      const st = (await Activity.findById(activityId).lean())!.studio as StudioInfo;
      expect(st.checks?.schema, type).toBeNull();
    }
  });
});

/** An AI whose review reports a tram in Ouagadougou, with a suggested replacement. */
class TramAi extends FakeStudioAi implements StudioAi {
  async review() {
    return { review: { estimatedLevel: "C1" as const, levelNote: "Rare words.", issues: [{ item: "Line 1", quote: "Line 1 about the meeting.", problem: "Wrong.", suggestion: "We take a shared taxi to the meeting." }] }, call: { step: "review", model: "fake", inputTokens: 100, outputTokens: 50, costMicros: 1400 } };
  }
}

describe("checks, fixes and ignored warnings", () => {
  it("one-click fix replaces the quote everywhere (script and transcript); level gap > 1 is flagged; ignoring is recorded", async () => {
    setStudioAiForTests(new TramAi());
    const { activityId } = await generateActivity(staff, params);
    let a = await Activity.findById(activityId).lean();
    let st = a!.studio as StudioInfo;
    expect(st.checks!.level).toMatchObject({ estimated: "C1", warn: true });
    const issue = st.checks!.issues.find((i) => i.step === "context")!;
    expect(await applyFix(activityId, issue.id, staff)).toEqual({ replaced: 2 }); // the script line and the transcript
    a = await Activity.findById(activityId).lean();
    st = a!.studio as StudioInfo;
    expect(st.script[0].text).toBe("We take a shared taxi to the meeting.");
    expect((a!.content as ListeningContent).transcript).toContain("Awa: We take a shared taxi to the meeting.");
    expect(st.checks!.issues.some((i) => i.id === issue.id)).toBe(false);

    await recheck(activityId, staff);
    st = ((await Activity.findById(activityId).lean())!.studio as StudioInfo)!;
    const again = st.checks!.issues[0];
    await expect(applyFix(activityId, again.id, staff)).rejects.toThrow(/aren't in the activity/);
    await ignoreIssue(activityId, again.id, staff);
    st = ((await Activity.findById(activityId).lean())!.studio as StudioInfo)!;
    expect(st.ignored).toMatchObject([{ id: again.id, by: staff }]);
    expect(await StudioRun.countDocuments({ kind: "checks" })).toBe(1);
    expect(await AiUsage.countDocuments({ feature: "studio" })).toBe(2);
  });
});

describe("listening audio", () => {
  it("matches voices by accent, never across accents", () => {
    const voices = [
      { id: "v1", name: "Jessica", accent: "american", gender: "female", previewUrl: "" },
      { id: "v2", name: "George", accent: "british", gender: "male", previewUrl: "" },
      { id: "v3", name: "Brian", accent: "American", gender: "male", previewUrl: "" },
    ];
    const r = suggestVoices(
      [
        { name: "Mark", role: "", accent: "american", gender: "male", voiceId: "", voiceName: "" },
        { name: "Awa", role: "", accent: "francophone_african", gender: "female", voiceId: "", voiceName: "" },
      ],
      voices,
    );
    expect(r.map((s) => [s.voiceId, s.match])).toEqual([
      ["v3", "accent"],
      ["", "none"],
    ]);
  });

  it("makes one clip with each speaker's voice, times the questions, and refuses « Ready » once the script changes (acceptance)", async () => {
    const { activityId } = await generateActivity(staff, params);
    await expect(generateStudioAudio(activityId, staff, async () => new Uint8Array(8000))).rejects.toThrow(/Pick a voice/);
    await saveSpeakers(activityId, [
      { name: "Awa", voiceId: "voiceA", voiceName: "A" },
      { name: "Mark", voiceId: "voiceM", voiceName: "M" },
    ]);
    const used: string[] = [];
    await generateStudioAudio(activityId, staff, async (v) => (used.push(v), new Uint8Array(16000)));
    expect(used).toEqual(["voiceA", "voiceM", "voiceA"]);
    let a = await Activity.findById(activityId).lean();
    const c = a!.content as ListeningContent;
    expect([c.audioDurationS, c.questions.map((q) => q.startS)]).toEqual([6, [0, 2, 4]]);
    expect(c.transcript.split("\n")[1]).toBe("[0:02] Mark: Line 2 about the meeting.");
    expect(audioOutdated(a!)).toBe(false);
    await updateActivity(activityId, { title: a!.title, ready: true }, staff);

    await saveScript(activityId, "Awa: Good morning Mark.\nMark: Morning!");
    a = await Activity.findById(activityId).lean();
    expect(audioOutdated(a!)).toBe(true);
    await expect(updateActivity(activityId, { title: a!.title, ready: true }, staff)).rejects.toThrow(/no longer matches the script/);
  });
});

// ── Phase 2: AI edits, history, variants, series ───────────────────────────

/** Sends the activity back with its first script line changed (as an AI edit of the script would). */
class ScriptAi extends FakeStudioAi {
  lastRequest = "";
  async revise(input: { type: StudioType; charter: string; request: string; step: "revise" | "variant" }) {
    this.lastRequest = input.request;
    const r = await super.revise(input);
    const d = r.draft as Draft & { script?: { speaker: string; text: string }[] };
    if (d.script?.length) d.script[0] = { ...d.script[0], text: "Sorry, the power is off." };
    return r;
  }
}

async function withAudio() {
  const { activityId } = await generateActivity(staff, params);
  await saveSpeakers(activityId, [
    { name: "Awa", voiceId: "voiceA", voiceName: "A" },
    { name: "Mark", voiceId: "voiceM", voiceName: "M" },
  ]);
  await generateStudioAudio(activityId, staff, async () => new Uint8Array(16000));
  return activityId;
}

describe("AI edits and history (phase 2)", () => {
  it("every type reads back into the AI's format (labToDraft passes the output schema)", async () => {
    for (const type of STUDIO_TYPES) {
      const { activityId } = await generateActivity(staff, { ...params, type, count: 3 });
      const a = await Activity.findById(activityId).lean();
      const r = OUTPUT[type].safeParse(labToDraft(type, a!));
      expect(r.success, `${type}: ${r.error?.message}`).toBe(true);
      expect(editTargets(a!)[0]).toEqual({ value: "", label: "Whole activity" });
    }
  });

  it("an edit that leaves the script alone keeps the audio, option order and replay times; the version before is restorable", async () => {
    const id = await withAudio();
    const before = (await Activity.findById(id).lean())!;
    await reviseActivity(id, staff, { target: "1", action: "harder", text: "" });
    const after = (await Activity.findById(id).lean())!;
    const [c0, c1] = [before.content as ListeningContent, after.content as ListeningContent];
    expect(after.title).toBe(`${before.title} (v2)`);
    expect(c1.audioMediaId).toBe(c0.audioMediaId);
    expect(c1.questions).toEqual(c0.questions);
    expect(c1.transcript).toBe(c0.transcript);
    expect(audioOutdated(after)).toBe(false);
    expect((after.studio as StudioInfo).checks).not.toBeNull();
    expect(await StudioRun.countDocuments({ kind: "revise", activityId: id })).toBe(1);

    const hist = await listSnapshots(id);
    expect(hist[0].label).toBe("Before « Make it harder » on Question 2");
    await restoreSnapshot(id, String(hist[0]._id), staff);
    expect((await Activity.findById(id).lean())!.title).toBe(before.title);
    expect((await listSnapshots(id))[0].label).toBe("Before restoring an earlier version");
  });

  it("an edit that changes the script drops the audio that no longer matches; the request names the item", async () => {
    const id = await withAudio();
    const ai = new ScriptAi();
    setStudioAiForTests(ai);
    await reviseActivity(id, staff, { target: "0", action: "instruction", text: "Start with an apology" });
    expect(ai.lastRequest).toContain("Apply this instruction to Question 1 (currently: Question 1?)");
    expect(ai.lastRequest).toContain("« Start with an apology »");
    const a = (await Activity.findById(id).lean())!;
    const c = a.content as ListeningContent;
    expect([c.audioMediaId, c.questions.every((q) => q.startS === null)]).toEqual(["", true]);
    expect((a.studio as StudioInfo).script[0].text).toBe("Sorry, the power is off.");
    expect((a.studio as StudioInfo).speakers.map((s) => s.voiceId)).toEqual(["voiceA", "voiceM"]);
    expect((a.studio as StudioInfo).checks!.audio).toMatch(/audio/i);
  });

  it("keeps dictation and matching audio whose text didn't change", async () => {
    const { activityId: d } = await generateActivity(staff, { ...params, type: "dictation" });
    await saveSpeakers(d, [{ name: "Mark", voiceId: "voiceM", voiceName: "M" }]);
    await generateStudioAudio(d, staff, async () => new Uint8Array(8000));
    const ids = ((await Activity.findById(d).lean())!.content as DictationContent).items.map((i) => i.audioMediaId);
    await reviseActivity(d, staff, { action: "regenerate" });
    expect(((await Activity.findById(d).lean())!.content as DictationContent).items.map((i) => i.audioMediaId)).toEqual(ids);

    const { activityId: m } = await generateActivity(staff, { ...params, type: "match_pairs", count: 4 });
    const aud = String(new Types.ObjectId());
    await Activity.updateOne({ _id: m }, { $set: { "content.pairs.0.audioMediaId": aud, "content.perScreen": 4 } });
    await reviseActivity(m, staff, { action: "easier" });
    const mc = (await Activity.findById(m).lean())!.content as MatchContent;
    expect([mc.pairs[0].audioMediaId, mc.perScreen]).toEqual([aud, 4]);
  });

  it("refuses edits on a live activity and an empty instruction; a Lab save is kept in the history", async () => {
    const { activityId } = await generateActivity(staff, { ...params, type: "match_pairs", count: 4 });
    await expect(reviseActivity(activityId, staff, { action: "instruction", text: "" })).rejects.toThrow(/Write the instruction/);
    const a = (await Activity.findById(activityId).lean())!;
    await updateActivity(activityId, { title: "Renamed", ready: true }, staff);
    expect((await listSnapshots(activityId))[0].label).toBe("Before a save in the Lab");
    await expect(reviseActivity(activityId, staff, { action: "easier" })).rejects.toThrow(/live/);
    expect(a.title).not.toBe("Renamed");
  });
});

describe("variants and series (phase 2)", () => {
  it("a variant is a new draft in the context asked; the original doesn't change", async () => {
    const { activityId } = await generateActivity(staff, { ...params, type: "role_play", count: 3 });
    await Activity.updateOne({ _id: activityId }, { $set: { "content.voiceId": "v1", status: "ready" } });
    const { activityId: v } = await createVariant(activityId, staff, { setting: "regional_anglophone", country: "GH", city: "Accra", level: "B2" });
    const [src, va] = await Promise.all([Activity.findById(activityId).lean(), Activity.findById(v).lean()]);
    expect(va!.status).toBe("draft");
    expect(va!.level).toBe("B2");
    expect(va!.context).toMatchObject({ setting: "regional_anglophone" });
    expect((va!.studio as StudioInfo).variantOf).toBe(activityId);
    expect((va!.content as RolePlayContent).voiceId).toBe("");
    expect([src!.status, (src!.content as RolePlayContent).voiceId]).toEqual(["ready", "v1"]);
    expect(await StudioRun.countDocuments({ kind: "variant" })).toBe(1);
  });

  it("a series writes each type on the same topic and setting, within the daily limit", async () => {
    const parts = [
      { type: "fill_gaps", count: "4" },
      { type: "match_pairs", count: "5" },
      { type: "writing_task", count: "" },
    ];
    const r = await generateSeries(staff, { topic: "Negotiating a delivery date with a Ghanaian supplier", level: "B1", parts });
    expect([r.made.length, r.failed]).toEqual([3, []]);
    const acts = await Activity.find({ "studio.seriesId": r.seriesId }).lean();
    expect(acts.map((a) => a.type).sort()).toEqual(["fill_gaps", "match_pairs", "writing_task"]);
    expect(new Set(acts.map((a) => a.context?.setting)).size).toBe(1);
    await expect(generateSeries(staff, { topic: "Same topic again", parts: [parts[0]] })).rejects.toThrow(/at least two/);
    process.env.STUDIO_DAILY_GENERATION_LIMIT = "4";
    await expect(generateSeries(staff, { topic: "Same topic again", parts })).rejects.toThrow(/Not enough AI runs/);
  });
});
