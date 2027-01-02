import { Types } from "mongoose";
import { Activity, BookImport, ChallengeSubmission, Course, Module, Step, StepProgress, Unit, type BookImportDoc } from "@/models";
import { createModule, createUnit, deleteModule, updateModule, updateUnit } from "@/lib/admin/content";
import { deleteActivity } from "@/lib/lab/service";
import { addLesson, attachActivity, reorderSteps, stepsOf, updateLesson } from "@/lib/admin/steps";
import { cleanLessonContent } from "@/lib/course/lesson-content";
import { cleanContent } from "@/lib/lab/content";
import { CEFR_LEVELS, cleanMeta } from "@/lib/lab/meta";
import type { Voice } from "@/lib/ai/types";
import { studioAi, type StudioCall } from "./ai";
import { BOOK_MAX_CHARS, BOOK_MAX_PAGES } from "./book-pages";
import { BOOK_PROMPT_VERSION, ChallengeSchema, LessonSchema, PlanSchema, activityRequest, challengeContentOf, challengeRequest, finaleRequest, lessonContentOf, lessonRequest, planRequest, type BookPlan } from "./book-prompts";
import { OUTPUT, type Draft } from "./schemas";
import { StudioError, checkActivity, createDraft, currentCharter, generateStudioAudio, logRun, saveSpeakers, suggestVoices } from "./service";
import { isStudioType, type StudioInfo, type StudioType } from "./types";

/*
 * Book import (owner decision 2026-12-30): a chapter of the owner's « English Boost » book → a module
 * of a course, content kept as in the book. Steps: `startBookImport` (the chapter's pages, extracted in
 * the browser) → `runPlan` (the AI's plan, reviewed by staff, who can untick parts) → `runBuild`:
 * A. the module and its units, B. each lesson / activity / speaking challenge written by the AI (Lab
 * drafts: activities go through the Studio's checks), C. everything put in the units in the book's
 * order. Nothing reaches learners until staff set the activities « Ready ». A build is resumable (only
 * what isn't done is written) and each AI step is logged as a Studio run « book » (not counted in the
 * daily limit). Framework-free (tests/studio-book.test.ts); permissions are checked in the actions.
 * Owner decision « option A »: imports run on the live site, straight into the production database.
 */

export type BookItem = {
  key: string;
  unit: number;
  /** finale = the AI role-play after the speaking challenge (owner decision 2027-01-01). */
  kind: "lesson" | "activity" | "challenge" | "finale";
  type: string;
  title: string;
  source: string;
  selected: boolean;
  status: "pending" | "done" | "failed";
  error: string;
  activityId: string;
  /** Lesson written, waiting to be put in its unit (phase C). */
  lesson: { title: string; minutes: number; content: unknown } | null;
  attached: boolean;
  /** The lesson's step, once in its unit. */
  stepId?: string;
  /** « Write again »: the Lab activity this new version replaces in its unit, and staff's note for the AI. */
  replaces?: string;
  note?: string;
};
export type StoredPlan = Omit<BookPlan, "units"> & { units: (BookPlan["units"][number] & { unitId?: string })[] };

/** A build without a sign of life for this long was interrupted (server restart): it can be resumed. */
export const STALE_MS = 10 * 60_000;
const CONCURRENCY = 3;

/** A build that stopped giving signs of life (interrupted by a restart). */
export const isStale = (d: { status: string; heartbeatAt?: Date | null }, now = new Date()) => d.status === "building" && (!d.heartbeatAt || now.getTime() - new Date(d.heartbeatAt).getTime() > STALE_MS);

const oid = (id: string, what = "Import") => {
  if (!Types.ObjectId.isValid(id)) throw new StudioError(`${what} not found.`);
  return new Types.ObjectId(id);
};

/** The chapter's text as the AI reads it (« [Page 6] » before each page). */
const chapterText = (d: Pick<BookImportDoc, "pages">) => d.pages.map((p) => `[Page ${p.n}]\n${p.text}`).join("\n\n");

// ── Start and plan ─────────────────────────────────────────────────────────

export async function startBookImport(
  actorId: string,
  raw: { courseId?: unknown; level?: unknown; bookTitle?: unknown; chapterNo?: unknown; chapterTitle?: unknown; pages?: unknown },
): Promise<string> {
  const course = await Course.findById(oid(String(raw.courseId ?? ""), "Course")).select("_id").lean();
  if (!course) throw new StudioError("Choose the course the chapter goes into.");
  const pages = (Array.isArray(raw.pages) ? raw.pages : [])
    .map((p) => ({ n: Math.round(Number((p as { n?: unknown }).n)), text: String((p as { text?: unknown }).text ?? "").slice(0, 20_000) }))
    .filter((p) => p.n > 0 && p.text.trim());
  if (!pages.length) throw new StudioError("No text was found on these pages: is the PDF a scan? (The import needs a PDF with real text, e.g. exported from Canva.)");
  if (pages.length > BOOK_MAX_PAGES) throw new StudioError(`A chapter of ${BOOK_MAX_PAGES} pages at most.`);
  if (pages.reduce((n, p) => n + p.text.length, 0) > BOOK_MAX_CHARS) throw new StudioError("This chapter has too much text for one import.");
  const lvl = String(raw.level ?? "").toUpperCase();
  const d = await BookImport.create({
    courseId: course._id,
    bookTitle: String(raw.bookTitle ?? "").trim().slice(0, 160),
    chapterNo: Math.max(1, Math.round(Number(raw.chapterNo)) || 1),
    chapterTitle: String(raw.chapterTitle ?? "").trim().slice(0, 160),
    level: CEFR_LEVELS.includes(lvl as (typeof CEFR_LEVELS)[number]) ? lvl : "A1",
    pages,
    status: "planning",
    heartbeatAt: new Date(),
    createdBy: new Types.ObjectId(actorId),
  });
  return String(d._id);
}

async function logBook(id: Types.ObjectId, actorId: string, activityId: string | null, input: unknown, calls: StudioCall[], error?: string) {
  const { version } = await currentCharter();
  await logRun({ kind: "book", activityId, userId: actorId, charterVersion: version, input: { importId: String(id), prompt: BOOK_PROMPT_VERSION, ...(input as object) }, calls, ...(error ? { ok: false, error: error.slice(0, 300) } : {}) }, new Date());
  const cost = calls.reduce((n, c) => n + c.costMicros, 0);
  if (cost) await BookImport.updateOne({ _id: id }, { $inc: { costMicros: cost } });
}

/** The plan as items to write, in the book's order (a unit's lesson, activities, its challenge, then the role-play finale). */
export function itemsOf(plan: BookPlan): BookItem[] {
  const base = { selected: true, status: "pending" as const, error: "", activityId: "", lesson: null, attached: false };
  return plan.units.flatMap((u, i) => [
    { ...base, key: `u${i}-lesson`, unit: i, kind: "lesson" as const, type: "lesson", title: u.lesson.title, source: u.lesson.source },
    ...u.activities.filter((a) => isStudioType(a.type)).map((a, k) => ({ ...base, key: `u${i}-a${k}`, unit: i, kind: "activity" as const, type: a.type, title: a.title, source: a.source })),
    { ...base, key: `u${i}-challenge`, unit: i, kind: "challenge" as const, type: "speaking_challenge", title: u.challenge.title, source: u.challenge.source },
    ...(u.finale ? [finaleItem(i, u.finale)] : []),
  ]);
}

const finaleItem = (i: number, f: { title: string; source: string }): BookItem => ({ selected: true, status: "pending", error: "", activityId: "", lesson: null, attached: false, key: `u${i}-finale`, unit: i, kind: "finale", type: "role_play", title: f.title, source: f.source });

/**
 * Chapters imported before the finale existed: adds a Talk with Team Ish role-play to every unit
 * that has none, built on its speaking challenge. Then « Write what's missing » writes them.
 */
export async function addFinales(importId: string): Promise<number> {
  const d = await BookImport.findById(oid(importId)).lean<BookImportDoc>();
  if (!d?.plan) throw new StudioError("Import not found.");
  if (d.status === "building" && !isStale(d)) throw new StudioError("Wait until the content is written.");
  const plan = d.plan as StoredPlan;
  const items = d.items as BookItem[];
  const added: BookItem[] = [];
  plan.units.forEach((u, i) => {
    if (items.some((it) => it.key === `u${i}-finale`)) return;
    const f = u.finale ?? { title: `Talk with Team Ish: ${u.challenge.title}`.slice(0, 140), source: u.challenge.source };
    added.push(finaleItem(i, f));
  });
  if (!added.length) return 0;
  await BookImport.updateOne({ _id: d._id }, { $push: { items: { $each: added } } });
  return added.length;
}

/** The AI's plan of the chapter (run after `startBookImport`, in the background). */
export async function runPlan(importId: string): Promise<void> {
  const d = await BookImport.findById(oid(importId)).lean<BookImportDoc>();
  if (!d || d.status !== "planning") return;
  const actorId = String(d.createdBy);
  const calls: StudioCall[] = [];
  try {
    const r = await studioAi().book({ step: "book-plan", schema: PlanSchema, chapter: chapterText(d), request: planRequest({ bookTitle: d.bookTitle, chapterNo: d.chapterNo, chapterTitle: d.chapterTitle, level: d.level }) });
    calls.push(r.call);
    const plan = PlanSchema.parse(r.out);
    if (!plan.units.length) throw new StudioError("The AI found no section in these pages.");
    await BookImport.updateOne({ _id: d._id }, { $set: { plan, items: itemsOf(plan), status: "planned", error: "", heartbeatAt: new Date() } });
    await logBook(d._id, actorId, null, { step: "plan" }, calls);
  } catch (e) {
    const msg = (e as Error).message?.slice(0, 300) || "The AI didn't answer.";
    console.error("[book] plan", e);
    await BookImport.updateOne({ _id: d._id }, { $set: { status: "failed", error: `The plan couldn't be made: ${msg}` } });
    await logBook(d._id, actorId, null, { step: "plan" }, calls, msg);
  }
}

/** Makes the plan again (an import whose plan failed, or before anything was built). */
export async function replan(importId: string) {
  const r = await BookImport.updateOne({ _id: oid(importId), moduleId: null, status: { $in: ["planned", "failed"] } }, { $set: { status: "planning", plan: null, items: [], error: "", heartbeatAt: new Date() } });
  if (!r.modifiedCount) throw new StudioError("This chapter is already being written: its plan can't be made again.");
}

/** Ticks / unticks parts of the plan before the build (`keys` = the parts kept). */
export async function saveSelection(importId: string, keys: string[]) {
  const d = await BookImport.findById(oid(importId));
  if (!d) throw new StudioError("Import not found.");
  if (d.status !== "planned") throw new StudioError("The plan can only be changed before the content is written.");
  const keep = new Set(keys);
  d.items = (d.items as BookItem[]).map((it) => ({ ...it, selected: keep.has(it.key) }));
  d.markModified("items");
  await d.save();
}

// ── Build ──────────────────────────────────────────────────────────────────

/** Claims the build (never two at once); false when it's already running. */
export async function claimBuild(importId: string, now = new Date()): Promise<boolean> {
  const r = await BookImport.updateOne(
    { _id: oid(importId), plan: { $ne: null }, $or: [{ status: { $in: ["planned", "done", "failed"] } }, { status: "building", heartbeatAt: { $lt: new Date(now.getTime() - STALE_MS) } }] },
    { $set: { status: "building", error: "", heartbeatAt: now } },
  );
  return r.modifiedCount > 0;
}

const setItem = (id: Types.ObjectId, key: string, patch: Partial<BookItem>) =>
  BookImport.updateOne({ _id: id, "items.key": key }, { $set: { ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [`items.$.${k}`, v])), heartbeatAt: new Date() } });

/**
 * « Write again » one part already written (e.g. a speaking challenge that doesn't work): the AI writes
 * a new version (with staff's optional note), which takes the old one's place in the unit; the old
 * draft is deleted. Refused while a build runs, and for « Ready » activities (they're live).
 */
export async function rewriteItem(importId: string, key: string, note = ""): Promise<void> {
  const d = await BookImport.findById(oid(importId)).lean<BookImportDoc>();
  if (!d) throw new StudioError("Import not found.");
  if (d.status === "building" && !isStale(d)) throw new StudioError("Wait until the content is written.");
  const it = (d.items as BookItem[]).find((x) => x.key === key);
  if (!it || !it.selected || it.status !== "done") throw new StudioError("Only a part already written can be written again.");
  if (it.activityId && (await Activity.exists({ _id: it.activityId, status: "ready" }))) throw new StudioError("This activity is « Ready » (live): set it back to draft in the Lab first.");
  await setItem(d._id, key, { status: "pending", error: "", attached: false, lesson: null, activityId: "", replaces: it.activityId || "", note: String(note).trim().slice(0, 1000) });
}

/** Writes and puts in place everything not done yet (after `claimBuild`, in the background). */
export async function runBuild(importId: string): Promise<void> {
  const id = oid(importId);
  try {
    await phaseUnits(id);
    await phaseWrite(id);
    await phaseAttach(id);
    await BookImport.updateOne({ _id: id }, { $set: { status: "done", heartbeatAt: new Date() } });
  } catch (e) {
    console.error("[book] build", e);
    await BookImport.updateOne({ _id: id }, { $set: { status: "failed", error: (e as Error).message?.slice(0, 300) || "The build stopped." } });
  }
}

/** A. The module (the chapter) and one unit per section. The module's automatic « Unité 1 » becomes the first unit. */
async function phaseUnits(id: Types.ObjectId) {
  const d = await BookImport.findById(id).lean<BookImportDoc>();
  if (!d?.plan) throw new StudioError("Import not found.");
  const plan = d.plan as StoredPlan;
  let moduleId = d.moduleId ? String(d.moduleId) : "";
  if (!moduleId) {
    const m = await createModule(String(d.courseId), plan.moduleTitle || d.chapterTitle || `Chapter ${d.chapterNo}`, plan.moduleSummary);
    moduleId = String(m._id);
    await updateModule(moduleId, { title: m.title, summary: plan.moduleSummary, level: d.level });
    await BookImport.updateOne({ _id: id }, { $set: { moduleId: m._id } });
  }
  for (const [i, u] of plan.units.entries()) {
    if (u.unitId) continue;
    const first = i === 0 ? await Unit.findOne({ moduleId, order: 1 }).select("_id").lean() : null;
    const unitId = first ? String(first._id) : String((await createUnit(moduleId, u.title, u.objectives))._id);
    if (first) await updateUnit(unitId, { title: u.title, objectives: u.objectives });
    await BookImport.updateOne({ _id: id }, { $set: { [`plan.units.${i}.unitId`]: unitId, heartbeatAt: new Date() } });
  }
}

/** B. Each selected part not done yet, written by the AI, a few at a time. */
async function phaseWrite(id: Types.ObjectId) {
  const d = await BookImport.findById(id).lean<BookImportDoc>();
  if (!d?.plan) return;
  const todo = (d.items as BookItem[]).filter((it) => it.selected && it.status !== "done");
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const it = todo[next++];
      await writeItem(d, it).catch(async (e) => {
        console.error("[book] item", it.key, e);
        await setItem(id, it.key, { status: "failed", error: (e as Error).message?.slice(0, 200) || "The AI didn't answer." });
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
}

async function writeItem(d: BookImportDoc, it: BookItem) {
  const plan = d.plan as StoredPlan;
  const u = plan.units[it.unit];
  const actorId = String(d.createdBy);
  const chapter = chapterText(d);
  const calls: StudioCall[] = [];
  const ai = studioAi();
  try {
    const noted = (request: string) => (it.note ? `${request}\n\nThis is a NEW VERSION of a part staff already read. Their note: ${it.note}` : request);
    if (it.kind === "lesson") {
      const r = await ai.book({ step: "book-lesson", schema: LessonSchema, chapter, request: noted(lessonRequest(u, u.lesson)) });
      calls.push(r.call);
      const l = LessonSchema.parse(r.out);
      const content = cleanLessonContent(lessonContentOf(l));
      await setItem(d._id, it.key, { status: "done", error: "", lesson: { title: (l.title || it.title).slice(0, 140), minutes: Math.min(30, Math.max(1, l.minutes || 5)), content } });
      await logBook(d._id, actorId, null, { step: "lesson", key: it.key }, calls);
      return;
    }
    if (it.kind === "challenge") {
      const r = await ai.book({ step: "book-challenge", schema: ChallengeSchema, chapter, request: noted(challengeRequest(u, u.challenge)) });
      calls.push(r.call);
      const c = ChallengeSchema.parse(r.out);
      const meta = cleanMeta({ level: d.level, skills: ["speaking"], theme: "", durationMin: c.durationMin, instructions: "", maelTip: c.maelTip });
      const a = await Activity.create({ type: "speaking_challenge", title: (c.title || it.title).slice(0, 140), ...meta, tags: ["book"], status: "draft", content: cleanContent("speaking_challenge", challengeContentOf(c)), createdBy: d.createdBy, updatedBy: d.createdBy });
      await setItem(d._id, it.key, { status: "done", error: "", activityId: String(a._id) });
      await logBook(d._id, actorId, String(a._id), { step: "challenge", key: it.key }, calls);
      return;
    }
    if (!isStudioType(it.type)) throw new StudioError(`Unknown type « ${it.type} ».`);
    const type: StudioType = it.type;
    const request = noted(it.kind === "finale" ? finaleRequest(u, it, d.level) : activityRequest(type, u, it, d.level));
    const r = await ai.book({ step: `book-activity:${type}`, schema: OUTPUT[type], chapter, request });
    calls.push(r.call);
    const draft = r.out as Draft;
    const { version } = await currentCharter();
    const now = new Date();
    const p = { type, count: 1, level: d.level, theme: "", topic: `${d.bookTitle || "Book"} · chapter ${d.chapterNo} · ${it.source}`.slice(0, 1000), sector: "", setting: "local_francophone" as const, country: "BF", city: "", variety: "" as const, characters: "", difficulty: "standard" as const };
    const activityId = await createDraft({ p, draft, version, actorId, now, book: { importId: String(d._id), source: it.source } });
    await checkActivity(activityId, calls).catch((e) => console.error("[book] checks", e));
    await setItem(d._id, it.key, { status: "done", error: "", activityId });
    await logBook(d._id, actorId, activityId, { step: "activity", key: it.key, type }, calls);
  } catch (e) {
    await logBook(d._id, actorId, null, { step: it.kind, key: it.key }, calls, (e as Error).message ?? "error");
    throw e;
  }
}

/** C. Everything written goes into its unit, in the book's order: the lesson first, then the activities, the challenge, the role-play finale last. */
async function phaseAttach(id: Types.ObjectId) {
  const d = await BookImport.findById(id).lean<BookImportDoc>();
  if (!d?.plan) return;
  const plan = d.plan as StoredPlan;
  const items = d.items as BookItem[];
  for (const [i, u] of plan.units.entries()) {
    if (!u.unitId) continue;
    const mine = items.filter((it) => it.unit === i && it.status === "done" && !it.attached);
    for (const it of mine.filter((x) => x.kind === "lesson")) {
      if (!it.lesson) continue;
      // Written again: the new content goes into the same lesson step.
      if (it.stepId && (await Step.exists({ _id: it.stepId, unitId: u.unitId }))) {
        await updateLesson(it.stepId, { title: it.lesson.title, estimatedMinutes: it.lesson.minutes, content: it.lesson.content });
        await setItem(id, it.key, { attached: true });
        continue;
      }
      const s = await addLesson(u.unitId, it.lesson.title);
      await updateLesson(String(s._id), { title: it.lesson.title, estimatedMinutes: it.lesson.minutes, content: it.lesson.content });
      // A lesson written after its activities (a retry) still goes first, and they practise it.
      const steps = await stepsOf(u.unitId);
      if (steps[0] && String(steps[0]._id) !== String(s._id)) {
        await reorderSteps(u.unitId, [String(s._id), ...steps.filter((x) => String(x._id) !== String(s._id)).map((x) => String(x._id))]);
        await Step.updateMany({ unitId: s.unitId, kind: "activity", lessonId: null }, { $set: { lessonId: s._id } });
      }
      await setItem(id, it.key, { attached: true, stepId: String(s._id) });
    }
    const order = { lesson: 0, activity: 1, challenge: 2, finale: 3 };
    for (const it of mine.filter((x) => x.kind !== "lesson").sort((a, b) => order[a.kind] - order[b.kind])) {
      if (!it.activityId) continue;
      // Written again: the new version takes the old one's place, and the old draft goes.
      const old = it.replaces ? await Step.findOne({ unitId: u.unitId, activityId: it.replaces }) : null;
      if (old) {
        const a = await Activity.findById(it.activityId).select("title").lean();
        old.activityId = new Types.ObjectId(it.activityId);
        if (a?.title) old.title = a.title;
        await old.save();
        if (!(await Step.exists({ activityId: it.replaces }))) await Activity.deleteOne({ _id: it.replaces, status: "draft" });
      } else await attachActivity(it.activityId, u.unitId, null, { place: it.kind === "finale" ? "finale" : "body" });
      await setItem(id, it.key, { attached: true, replaces: "", note: "" });
    }
  }
}

// ── Audio ──────────────────────────────────────────────────────────────────

/**
 * « Generate the missing audio » of a chapter's listening and dictation activities, with the voices the
 * Studio suggests (same accent). Activities whose speakers have no voice of their accent are left for
 * staff to choose in the Studio panel (never a silent guess across accents).
 */
export async function generateBookAudio(importId: string, actorId: string, voices: Voice[], ttsForTests?: (voiceId: string, text: string) => Promise<Uint8Array>) {
  const d = await BookImport.findById(oid(importId)).lean<BookImportDoc>();
  if (!d) throw new StudioError("Import not found.");
  const ids = (d.items as BookItem[]).filter((it) => it.activityId && (it.type === "listen_choose" || it.type === "dictation")).map((it) => it.activityId);
  const acts = await Activity.find({ _id: { $in: ids } }).select("type title content studio").lean();
  const made: string[] = [];
  const left: string[] = [];
  for (const a of acts) {
    const st = a.studio as StudioInfo | null;
    const c = a.content as { audioMediaId?: string; items?: { audioMediaId?: string }[] };
    const has = a.type === "dictation" ? !!c.items?.length && c.items.every((x) => x.audioMediaId) : !!c.audioMediaId;
    if (has || !st) continue;
    const picked = suggestVoices(st.speakers, voices);
    if (picked.some((s) => s.match === "none")) {
      left.push(`${a.title} (no voice for ${picked.filter((s) => s.match === "none").map((s) => s.name).join(", ")})`);
      continue;
    }
    try {
      await saveSpeakers(String(a._id), picked);
      await generateStudioAudio(String(a._id), actorId, ttsForTests);
      made.push(a.title);
    } catch (e) {
      left.push(`${a.title} (${(e as Error).message})`);
    }
  }
  return { made, left };
}

// ── Read ───────────────────────────────────────────────────────────────────

export async function listImports(limit = 30) {
  return BookImport.find().sort({ createdAt: -1 }).limit(limit).select("courseId moduleId bookTitle chapterNo chapterTitle status costMicros createdAt items heartbeatAt").populate<{ courseId: { _id: Types.ObjectId; title: string } | null }>("courseId", "title").lean();
}

export async function getImport(importId: string) {
  if (!Types.ObjectId.isValid(importId)) return null;
  return BookImport.findById(importId).select("-pages").populate<{ courseId: { _id: Types.ObjectId; title: string } | null }>("courseId", "title").lean();
}

/** Status of the Lab activities an import made (ready or not), by id. */
export async function activityStatuses(items: BookItem[]) {
  const ids = items.map((it) => it.activityId).filter((x) => Types.ObjectId.isValid(x));
  const rows = ids.length ? await Activity.find({ _id: { $in: ids } }).select("status").lean() : [];
  return new Map(rows.map((r) => [String(r._id), r.status as string]));
}

/**
 * Deletes an import (owner request 2027-01-01). `withContent` false: only the import's record — the
 * module, units, lessons and Lab activities it wrote stay in the course. `withContent` true: also the
 * module (units, steps) and the Lab activities it wrote that nothing else uses — refused once any of
 * it is live (an activity « Ready », or learners' progress / speaking challenges in the module). Never
 * while the AI is still planning or writing.
 */
export async function deleteImport(importId: string, withContent: boolean, now = new Date()): Promise<{ activities: number; kept: number }> {
  if (!Types.ObjectId.isValid(importId)) throw new StudioError("Import not found.");
  const d = await BookImport.findById(importId).select("status heartbeatAt moduleId items").lean<BookImportDoc>();
  if (!d) throw new StudioError("Import not found.");
  if (d.status === "planning" || (d.status === "building" && !isStale(d, now))) throw new StudioError("The AI is still working on this chapter: wait until it has finished.");
  let activities = 0;
  let kept = 0;
  if (withContent) {
    const ids = (d.items as BookItem[]).map((it) => it.activityId).filter((x) => Types.ObjectId.isValid(x));
    if (ids.length && (await Activity.exists({ _id: { $in: ids }, status: "ready" }))) throw new StudioError("Some of its activities are « Ready » (live): delete the module from the course yourself, or set them back to draft first.");
    const moduleId = d.moduleId && (await Module.exists({ _id: d.moduleId })) ? d.moduleId : null;
    if (moduleId) {
      const steps = (await Step.find({ moduleId }).select("_id unitId").lean()).map((s) => s._id);
      const units = (await Unit.find({ moduleId }).select("_id").lean()).map((u) => u._id);
      if ((await StepProgress.exists({ stepId: { $in: steps } })) || (await ChallengeSubmission.exists({ unitId: { $in: units } }))) throw new StudioError("Learners have already worked in this module: it can't be deleted from here.");
      await deleteModule(String(moduleId));
    }
    for (const id of ids) {
      try {
        if (!(await Activity.exists({ _id: id }))) continue;
        await deleteActivity(id);
        activities++;
      } catch {
        kept++; // used in another unit: kept
      }
    }
  }
  await BookImport.deleteOne({ _id: d._id });
  return { activities, kept };
}
