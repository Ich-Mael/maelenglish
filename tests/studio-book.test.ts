import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { Activity, BookImport, Course, Module, Step, StudioRun, Unit } from "@/models";
import { FakeStudioAi, setStudioAiForTests } from "@/lib/studio/ai";
import { splitChapters } from "@/lib/studio/book-pages";
import { ChallengeSchema, LessonSchema, PlanSchema } from "@/lib/studio/book-prompts";
import { addFinales, claimBuild, deleteImport, rewriteItem, getImport, replan, runBuild, runPlan, saveSelection, startBookImport, type BookItem } from "@/lib/studio/book";
import { usage } from "@/lib/studio/service";
import { checkUnit } from "@/lib/course/unit-check";
import { toLab } from "@/lib/studio/schemas";
import type { SentenceContent } from "@/lib/lab/types";

/* Book import: a chapter of the owner's book → a module (owner decision 2026-12-30). */

describe("chapters in the pages (pure)", () => {
  it("finds each chapter's pages and title from the « CHAPTER 0N » headers", () => {
    const pages = ["Student's Book", "Contents", "MODULE 1 / ABOUT US CHAPTER 01\nCHAPTER 01 ABOUT US\nGetting to know each other\nMake a new contact.", "The words you need\nMODULE 1 / ABOUT US CHAPTER 01", "MODULE 1 CHAPTER 02\nCHAPTER 02 ABOUT US\nDaily activities", "Glossary"];
    expect(splitChapters(pages)).toEqual([
      { no: 1, title: "Getting to know each other", from: 3, to: 4 },
      { no: 2, title: "Daily activities", from: 5, to: 5 },
    ]);
  });

  it("the plan, lesson and challenge schemas convert to structured output", () => {
    for (const s of [PlanSchema, LessonSchema, ChallengeSchema]) expect(() => betaZodOutputFormat(s)).not.toThrow();
  });

  it("sentence builder: the AI's tiles become « / » tiles", () => {
    const c = toLab("sentence_builder", { title: "t", instructions: "", maelTip: "", durationMin: 3, country: "BF", city: "", items: [{ tiles: ["Where", "are", "you", "from?"], alternatives: [], translation: "D'où venez-vous ?", explanation: "" }] }).content as SentenceContent;
    expect(c.items[0].sentence).toBe("Where / are / you / from?");
  });
});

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
  await Promise.all([Activity.deleteMany({}), BookImport.deleteMany({}), Course.deleteMany({}), Module.deleteMany({}), Unit.deleteMany({}), Step.deleteMany({}), StudioRun.deleteMany({})]);
  setStudioAiForTests(new FakeStudioAi());
});

const staff = String(new Types.ObjectId());
const pages = [3, 4, 5].map((n) => ({ n, text: `MODULE 1 CHAPTER 01\nPage ${n} of the chapter` }));

async function planned() {
  const course = await Course.create({ title: "MaelEnglish Essentials Beginner" });
  const id = await startBookImport(staff, { courseId: String(course._id), level: "A1", bookTitle: "English Boost Level 1", chapterNo: 1, chapterTitle: "Getting to know each other", pages });
  await runPlan(id);
  return { id, course };
}

describe("book import", () => {
  it("plans a chapter, then builds a module with one valid unit per section, in the book's order", async () => {
    const { id, course } = await planned();
    let d = await getImport(id);
    expect(d!.status).toBe("planned");
    expect((d!.items as BookItem[]).map((i) => i.key)).toEqual(["u0-lesson", "u0-a0", "u0-a1", "u0-challenge", "u0-finale", "u1-lesson", "u1-a0", "u1-a1", "u1-challenge", "u1-finale"]);

    expect(await claimBuild(id)).toBe(true);
    expect(await claimBuild(id)).toBe(false); // never two builds at once
    await runBuild(id);
    d = await getImport(id);
    expect(d!.status).toBe("done");
    expect((d!.items as BookItem[]).every((i) => i.status === "done" && i.attached)).toBe(true);

    const mod = await Module.findOne({ courseId: course._id }).lean();
    expect(mod!.title).toBe("Getting to know each other");
    expect(mod!.level).toBe("A1");
    const units = await Unit.find({ moduleId: mod!._id }).sort({ order: 1 }).lean();
    expect(units.map((u) => u.title)).toEqual(["Section 1", "Section 2"]); // the automatic « Unité 1 » became the first section
    const steps = await Step.find({ unitId: units[0]._id }).sort({ position: 1 }).lean();
    expect(steps.map((s) => s.kind)).toEqual(["lesson", "activity", "activity", "challenge", "activity"]);
    expect(steps.filter((s) => s.kind === "activity").every((s) => String(s.lessonId) === String(steps[0]._id))).toBe(true);
    // Lesson + 2 activities + challenge: the unit's shape is right; it's hidden only because the drafts aren't « Ready » yet.
    const acts = await Activity.find({ _id: { $in: steps.flatMap((s) => (s.activityId ? [s.activityId] : [])) } }).lean();
    expect(acts.every((a) => a.status === "draft")).toBe(true);
    expect(acts.find((a) => a.type === "speaking_challenge")).toBeTruthy();
    expect(acts.filter((a) => a.type !== "speaking_challenge" && a.type !== "role_play").every((a) => a.tags.includes("book") && (a.studio as { book?: { importId: string } }).book?.importId === id)).toBe(true);
    // The unit closes with the Talk with Team Ish role-play, after the speaking challenge.
    expect(acts.find((a) => String(a._id) === String(steps[4].activityId))?.type).toBe("role_play");
    const rolePlays = new Set(acts.filter((a) => a.type === "role_play").map((a) => String(a._id)));
    expect(checkUnit(steps, new Set(acts.map((a) => String(a._id))), rolePlays)).toEqual([]);
    expect(checkUnit(steps, new Set(acts.map((a) => String(a._id))))[0].message).toMatch(/after the speaking challenge/);
    // Book steps are logged but don't use the Studio's daily limit.
    expect(await StudioRun.countDocuments({ kind: "book" })).toBeGreaterThan(0);
    expect((await usage()).today).toBe(0);
  });

  it("writes a part again: the new version takes the old one's place, the old draft goes", async () => {
    const { id } = await planned();
    await claimBuild(id);
    await runBuild(id);
    let d = await getImport(id);
    const plan = d!.plan as { units: { unitId: string }[] };
    const before = (d!.items as BookItem[]).find((i) => i.key === "u0-challenge")!.activityId;
    const lessonStep = (d!.items as BookItem[]).find((i) => i.key === "u0-lesson")!.stepId;
    await rewriteItem(id, "u0-challenge", "One speaker only.");
    await rewriteItem(id, "u0-lesson");
    await claimBuild(id);
    await runBuild(id);
    d = await getImport(id);
    const it = (d!.items as BookItem[]).find((i) => i.key === "u0-challenge")!;
    expect(it).toMatchObject({ status: "done", attached: true, note: "" });
    expect(it.activityId).not.toBe(before);
    expect(await Activity.exists({ _id: before })).toBeNull();
    const steps = await Step.find({ unitId: plan.units[0].unitId }).sort({ position: 1 }).lean();
    expect(steps.map((s) => s.kind)).toEqual(["lesson", "activity", "activity", "challenge", "activity"]);
    expect(String(steps[3].activityId)).toBe(it.activityId);
    expect(String(steps[0]._id)).toBe(lessonStep); // the lesson is rewritten in place
    await Activity.updateOne({ _id: it.activityId }, { status: "ready" });
    await expect(rewriteItem(id, "u0-challenge")).rejects.toThrow(/Ready/);
  });

  it("adds the Talk with Team Ish finale to a chapter imported without it", async () => {
    const { id } = await planned();
    await saveSelection(id, ["u0-lesson", "u0-a0", "u0-a1", "u0-challenge", "u1-lesson", "u1-a0", "u1-a1", "u1-challenge"]);
    // An older import: no finale item at all.
    await BookImport.updateOne({ _id: id }, { $pull: { items: { kind: "finale" } } });
    await claimBuild(id);
    await runBuild(id);
    expect(await addFinales(id)).toBe(2);
    expect(await addFinales(id)).toBe(0);
    await claimBuild(id);
    await runBuild(id);
    const d = await getImport(id);
    const plan = d!.plan as { units: { unitId: string }[] };
    const steps = await Step.find({ unitId: plan.units[1].unitId }).sort({ position: 1 }).lean();
    expect(steps.map((s) => s.kind)).toEqual(["lesson", "activity", "activity", "challenge", "activity"]);
    expect((await Activity.findById(steps[4].activityId).lean())?.type).toBe("role_play");
  });

  it("leaves out what staff untick, and a rebuild writes only what's missing", async () => {
    const { id } = await planned();
    await saveSelection(id, ["u0-lesson", "u0-a0", "u0-challenge", "u1-lesson", "u1-a0", "u1-a1", "u1-challenge"]);
    await claimBuild(id);
    await runBuild(id);
    const before = await Activity.countDocuments();
    let d = await getImport(id);
    expect((d!.items as BookItem[]).find((i) => i.key === "u0-a1")!.status).toBe("pending");
    await expect(saveSelection(id, [])).rejects.toThrow(/before the content is written/);
    await expect(replan(id)).rejects.toThrow(/already being written/);
    await claimBuild(id);
    await runBuild(id); // nothing new: everything selected is done
    expect(await Activity.countDocuments()).toBe(before);
    expect(await Module.countDocuments()).toBe(1);
    d = await getImport(id);
    expect(d!.status).toBe("done");
  });

  it("deletes an import: the record only, or with the module and draft activities it wrote (never while live or running)", async () => {
    const { id, course } = await planned();
    await claimBuild(id);
    await expect(deleteImport(id, false)).rejects.toThrow(/still working/);
    await runBuild(id);
    const d = await getImport(id);
    const ids = (d!.items as BookItem[]).map((i) => i.activityId).filter(Boolean);

    // Record only: the module and activities stay.
    const { id: other } = await planned();
    await claimBuild(other);
    await runBuild(other);
    await deleteImport(other, false);
    expect(await BookImport.exists({ _id: other })).toBeNull();
    expect(await Module.countDocuments({ courseId: course._id })).toBe(1);

    // With content: refused while an activity is Ready, then everything it wrote goes.
    await Activity.updateOne({ _id: ids[0] }, { status: "ready" });
    await expect(deleteImport(id, true)).rejects.toThrow(/Ready/);
    await Activity.updateOne({ _id: ids[0] }, { status: "draft" });
    const r = await deleteImport(id, true);
    expect(r).toEqual({ activities: ids.length, kept: 0 });
    expect(await Activity.countDocuments({ _id: { $in: ids } })).toBe(0);
    expect(await Module.exists({ _id: d!.moduleId })).toBeNull();
    expect(await Step.countDocuments({ moduleId: d!.moduleId })).toBe(0);
    expect(await BookImport.exists({ _id: id })).toBeNull();
  });

  it("refuses an import without text (a scanned PDF) or without a course", async () => {
    const course = await Course.create({ title: "C" });
    await expect(startBookImport(staff, { courseId: String(course._id), pages: [{ n: 1, text: "   " }] })).rejects.toThrow(/No text/);
    await expect(startBookImport(staff, { courseId: String(new Types.ObjectId()), pages })).rejects.toThrow(/Choose the course/);
  });
});
