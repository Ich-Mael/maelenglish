import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { Activity, Media, StudioCharter, StudioRun, StudioSnapshot, type ActivityDoc } from "@/models";
import { AdminError } from "@/lib/admin/errors";
import { recordUsage } from "@/lib/ai/metering";
import { elevenTts, isElevenLabsConfigured } from "@/lib/ai/elevenlabs";
import type { Voice } from "@/lib/ai/types";
import { dayKey } from "@/lib/gamification/rules";
import { cleanContent, contentProblem } from "@/lib/lab/content";
import { CEFR_LEVELS, THEMES, cleanMeta, type Skill } from "@/lib/lab/meta";
import type { DictationContent, ListeningContent } from "@/lib/lab/types";
import { storageKey, visibilityFor } from "@/lib/media-rules";
import { putObject } from "@/lib/storage";
import { DEFAULT_CHARTER, SETTINGS, VARIETIES, charterText, cleanCharter, forbiddenHits, type Charter, type Setting, type Variety } from "./charter";
import { studioAi, type StudioCall } from "./ai";
import { PROMPT_VERSION, generateRequest, reviseRequest, variantRequest } from "./prompts";
import { blindView, compareAnswers, draftCount, draftItems, isAudioProblem, labToDraft, mergeLab, readable, toLab, transcriptOf, type Draft } from "./schemas";
import { ACCENTS, ACCENT_KEYWORDS, DIFFICULTIES, ITEM_COUNT, REVISE_ACTIONS, REVISE_LABEL, isStudioType, type CheckIssue, type Difficulty, type ReviseAction, type CheckStep, type GenerateParams, type ScriptLine, type StudioChecks, type StudioInfo, type StudioSpeaker, type StudioType } from "./types";

/*
 * Content Studio service (CONTENT_STUDIO_SPEC.md, adapted: the Studio writes Lab activities).
 * Framework-free (tests/studio.test.ts); permission checks happen in the actions. Nothing is shown to
 * learners until a person sets the activity « Ready » in the Lab.
 */

export class StudioError extends AdminError {}

const oid = (id: string) => {
  if (!Types.ObjectId.isValid(id)) throw new StudioError("Activity not found.");
  return new Types.ObjectId(id);
};
const hash = (x: unknown) => createHash("sha1").update(JSON.stringify(x)).digest("hex").slice(0, 16);

// ── Charter ────────────────────────────────────────────────────────────────

/** The current charter (the highest version); version 1 = the default charter, saved on first use. */
export async function currentCharter(): Promise<{ version: number; charter: Charter; createdAt: Date | null }> {
  const row = await StudioCharter.findOne().sort({ version: -1 }).lean();
  if (row) return { version: row.version, charter: cleanCharter(row.data), createdAt: row.createdAt ?? null };
  await StudioCharter.updateOne({ version: 1 }, { $setOnInsert: { version: 1, data: DEFAULT_CHARTER } }, { upsert: true }).catch(() => {});
  return { version: 1, charter: DEFAULT_CHARTER, createdAt: null };
}

/** Saves the charter as a new version (never overwrites one: each activity records the version it used). */
export async function saveCharter(raw: unknown, actorId: string): Promise<number> {
  const charter = cleanCharter(raw);
  const cur = await currentCharter();
  if (hash(charter) === hash(cur.charter)) return cur.version;
  for (let i = 0; i < 3; i++) {
    const last = await StudioCharter.findOne().sort({ version: -1 }).select("version").lean();
    const version = (last?.version ?? 0) + 1;
    try {
      await StudioCharter.create({ version, data: charter, createdBy: new Types.ObjectId(actorId) });
      return version;
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
    }
  }
  throw new StudioError("Someone else saved the charter at the same time: reload and try again.");
}

export async function charterVersions() {
  return StudioCharter.find().sort({ version: -1 }).limit(30).select("version createdAt createdBy").populate<{ createdBy: { firstName?: string; lastName?: string } | null }>("createdBy", "firstName lastName").lean();
}

// ── Limits and cost ────────────────────────────────────────────────────────

/** AI runs allowed a day for the whole team (generations + checks run again; book imports aren't counted). */
export const dailyLimit = () => {
  const n = Number(process.env.STUDIO_DAILY_GENERATION_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 40;
};

export async function usage(now = new Date()) {
  const day = dayKey(now);
  const [today, month] = await Promise.all([StudioRun.countDocuments({ day, kind: { $ne: "book" } }), StudioRun.aggregate<{ cost: number; runs: number }>([{ $match: { month: day.slice(0, 7) } }, { $group: { _id: null, cost: { $sum: "$costMicros" }, runs: { $sum: 1 } } }])]);
  return { today, limit: dailyLimit(), monthCostMicros: month[0]?.cost ?? 0, monthRuns: month[0]?.runs ?? 0 };
}

export async function assertUnderLimit(now: Date) {
  const { today, limit } = await usage(now);
  if (today >= limit) throw new StudioError(`The Studio's daily limit is reached (${limit} AI runs today). It resets tomorrow; an admin can raise STUDIO_DAILY_GENERATION_LIMIT.`);
}

export async function logRun(r: { kind: "generate" | "checks" | "revise" | "variant" | "book" | "dialogue"; activityId: string | null; userId: string; charterVersion: number; input?: unknown; calls: StudioCall[]; ok?: boolean; error?: string }, now: Date) {
  const day = dayKey(now);
  const cost = r.calls.reduce((n, c) => n + c.costMicros, 0);
  await StudioRun.create({ ...r, activityId: r.activityId ? new Types.ObjectId(r.activityId) : null, userId: new Types.ObjectId(r.userId), promptVersion: PROMPT_VERSION, costMicros: cost, day, month: day.slice(0, 7) });
  const tokens = r.calls.reduce((n, c) => n + c.inputTokens + c.outputTokens, 0);
  if (cost > 0) await recordUsage(r.userId, { kind: "llm", feature: "studio", provider: `anthropic:${r.calls[0]?.model ?? ""}`, tokens, costMicros: cost }, now).catch(() => {});
}

// ── Generation ─────────────────────────────────────────────────────────────

const SKILLS_OF: Record<StudioType, Skill[]> = {
  fill_gaps: ["grammar", "vocabulary"],
  mcq: ["grammar", "vocabulary"],
  error_correction: ["grammar", "vocabulary"],
  listen_choose: ["listening"],
  true_false_ng: ["reading"],
  match_pairs: ["vocabulary"],
  sentence_builder: ["grammar"],
  dictation: ["listening"],
  writing_task: ["writing"],
  role_play: ["speaking"],
};

export function cleanParams(raw: Partial<Record<keyof GenerateParams, unknown>>): GenerateParams {
  const s = (v: unknown, max = 300) => String(v ?? "").trim().slice(0, max);
  if (!isStudioType(raw.type)) throw new StudioError("Choose a type of activity.");
  const type = raw.type;
  const range = ITEM_COUNT[type];
  const n = Math.round(Number(raw.count));
  const topic = s(raw.topic, 1000);
  if (topic.length < 5) throw new StudioError("Describe the topic or situation (a sentence is enough).");
  const level = s(raw.level).toUpperCase();
  return {
    type,
    count: range ? Math.min(range.max, Math.max(range.min, Number.isFinite(n) && n > 0 ? n : range.dflt)) : 1,
    level: CEFR_LEVELS.includes(level as (typeof CEFR_LEVELS)[number]) ? level : "B1",
    theme: THEMES.some((t) => t.value === raw.theme) ? String(raw.theme) : "",
    topic,
    sector: s(raw.sector, 120),
    setting: SETTINGS.includes(raw.setting as Setting) ? (raw.setting as Setting) : "",
    country: /^[A-Z]{2}$/.test(s(raw.country).toUpperCase()) ? s(raw.country).toUpperCase() : "",
    city: s(raw.city, 60),
    variety: VARIETIES.includes(raw.variety as Variety) ? (raw.variety as Variety) : "",
    characters: s(raw.characters, 400),
    difficulty: DIFFICULTIES.includes(raw.difficulty as GenerateParams["difficulty"]) ? (raw.difficulty as GenerateParams["difficulty"]) : "standard",
  };
}

/** Targets at a level: at A1-A2, the local setting gets at least 80 % (charter §2.2). */
export function targetsFor(level: string, c: Charter): Record<Setting, number> {
  const t = { ...c.settingTargets };
  if ((level === "A1" || level === "A2") && t.local_francophone < 0.8) {
    const rest = 1 - t.local_francophone;
    for (const s of SETTINGS) if (s !== "local_francophone") t[s] = rest > 0 ? (t[s] / rest) * 0.2 : 0.1;
    t.local_francophone = 0.8;
  }
  return t;
}

/** « Let the Studio choose »: the setting furthest below its target among activities at this level. */
export async function chooseSetting(level: string, c: Charter): Promise<Setting> {
  const rows = await Activity.aggregate<{ _id: string; n: number }>([{ $match: { level, "context.setting": { $in: [...SETTINGS] } } }, { $group: { _id: "$context.setting", n: { $sum: 1 } } }]);
  const total = rows.reduce((n, r) => n + r.n, 0);
  const t = targetsFor(level, c);
  // Expected count after one more activity minus the current count: the biggest gap wins.
  let best: Setting = "local_francophone";
  let gap = -Infinity;
  for (const s of SETTINGS) {
    const have = rows.find((r) => r._id === s)?.n ?? 0;
    const g = t[s] * (total + 1) - have;
    if (g > gap + 1e-9) {
      gap = g;
      best = s;
    }
  }
  return best;
}

/** Up to 2 activities of this type already ready, as style examples (spec §5.1 « few-shot »). */
async function examples(type: StudioType): Promise<string[]> {
  const rows = await Activity.find({ type, status: "ready" }).sort({ updatedAt: -1 }).limit(2).select("type title content studio").lean<ActivityDoc[]>();
  return rows.map((a) => readable(type, a.content, a.title, ((a.studio as StudioInfo | null)?.script ?? []) as ScriptLine[]).slice(0, 4000));
}

/** Generates a draft Lab activity, runs the checks, and returns its id. */
export async function generateActivity(
  actorId: string,
  raw: Partial<Record<keyof GenerateParams, unknown>>,
  now = new Date(),
  opts: { seriesId?: string; limitChecked?: boolean } = {},
): Promise<{ activityId: string }> {
  const p = cleanParams(raw);
  if (!opts.limitChecked) await assertUnderLimit(now);
  const { version, charter } = await currentCharter();
  const setting = p.setting || (await chooseSetting(p.level, charter));
  const calls: StudioCall[] = [];
  let draft: Draft;
  try {
    const r = await studioAi().generate({ type: p.type, charter: charterText(charter), request: generateRequest({ ...p, setting, examples: await examples(p.type) }) });
    draft = r.draft;
    calls.push(r.call);
  } catch (e) {
    await failedRun("generate", null, actorId, version, p, calls, e, now);
    throw aiError(e, "write the activity");
  }
  const activityId = await createDraft({ p: { ...p, setting }, draft, version, actorId, now, seriesId: opts.seriesId });
  await checkActivity(activityId, calls).catch((e) => console.error("[studio] checks", e));
  await logRun({ kind: "generate", activityId, userId: actorId, charterVersion: version, input: { ...p, seriesId: opts.seriesId }, calls }, now);
  return { activityId };
}

async function failedRun(kind: "generate" | "revise" | "variant", activityId: string | null, actorId: string, version: number, input: unknown, calls: StudioCall[], e: unknown, now: Date) {
  await logRun({ kind, activityId, userId: actorId, charterVersion: version, input, calls, ok: false, error: String((e as Error).message).slice(0, 300) }, now);
  console.error(`[studio] ${kind}`, e);
}
const aiError = (e: unknown, what: string) => (e instanceof StudioError ? e : new StudioError(`The AI couldn't ${what}: ${(e as Error).message?.slice(0, 160) || "try again in a moment"}.`));

const ccode = (v: unknown) => (/^[A-Z]{2}$/.test(String(v ?? "").toUpperCase()) ? String(v).toUpperCase() : "");
const variety = (v: unknown): Variety | "" => (VARIETIES.includes(v as Variety) ? (v as Variety) : "");

/** Saves an AI draft as a new draft Lab activity (generation, variant); `base` = the activity it's made from. */
export async function createDraft(o: { p: GenerateParams & { setting: Setting }; draft: Draft; version: number; actorId: string; now: Date; seriesId?: string; variantOf?: string; base?: { content: unknown; studio: StudioInfo | null }; book?: { importId: string; source: string } }): Promise<string> {
  const { p, draft } = o;
  const lab = toLab(p.type, draft);
  const m = o.base ? mergeLab(p.type, o.base, lab) : { content: lab.content, speakers: lab.speakers, script: lab.script, questionLines: lab.questionLines ?? [], lineTimes: [], audioHash: "" };
  // A variant's characters change: its role-play voice is chosen again.
  if (o.base && p.type === "role_play") Object.assign(m.content, { voiceId: "", voiceName: "" });
  const content = cleanContent(p.type, m.content);
  const meta = cleanMeta({ level: p.level, skills: SKILLS_OF[p.type], theme: p.theme, durationMin: draft.durationMin, instructions: draft.instructions, maelTip: draft.maelTip });
  const studio: StudioInfo = {
    charterVersion: o.version,
    promptVersion: PROMPT_VERSION,
    generatedAt: o.now.toISOString(),
    generatedBy: o.actorId,
    params: p,
    speakers: m.speakers,
    script: m.script,
    questionLines: m.questionLines,
    lineTimes: m.lineTimes,
    audioHash: m.audioHash,
    checks: null,
    ignored: [],
    ...(o.variantOf ? { variantOf: o.variantOf } : {}),
    ...(o.seriesId ? { seriesId: o.seriesId } : {}),
    ...(o.book ? { book: o.book } : {}),
  };
  const a = await Activity.create({
    type: p.type,
    title: String(draft.title || p.topic).trim().slice(0, 140),
    ...meta,
    tags: o.book ? ["studio", "book"] : ["studio"],
    status: "draft",
    content,
    context: { setting: p.setting, country: ccode(draft.country) || p.country, city: String(draft.city || p.city).trim().slice(0, 60), variety: p.variety || variety(draft.variety), topic: p.topic },
    studio,
    createdBy: o.actorId,
    updatedBy: o.actorId,
  });
  return String(a._id);
}

// ── Series and variants (spec §4.1) ────────────────────────────────────────

export const SERIES_MAX = 6;

/**
 * « Series »: several activities on one topic, level and context, written at the same time. The
 * setting is chosen once so the series shares it. Each one counts as an AI run.
 */
export async function generateSeries(actorId: string, raw: Partial<Record<keyof GenerateParams, unknown>> & { parts?: { type: unknown; count: unknown }[] }, now = new Date()) {
  const seen = new Set<string>();
  const parts = (raw.parts ?? []).filter((x) => isStudioType(x.type) && !seen.has(String(x.type)) && seen.add(String(x.type))).slice(0, SERIES_MAX);
  if (parts.length < 2) throw new StudioError("Tick at least two types for a series.");
  const p = cleanParams({ ...raw, type: parts[0].type, count: parts[0].count });
  const { today, limit } = await usage(now);
  if (today + parts.length > limit) throw new StudioError(`Not enough AI runs left today for ${parts.length} activities (${limit - today} left of ${limit}).`);
  const setting = p.setting || (await chooseSetting(p.level, (await currentCharter()).charter));
  const seriesId = String(new Types.ObjectId());
  const results = await Promise.allSettled(parts.map((x) => generateActivity(actorId, { ...raw, type: x.type, count: x.count, setting }, now, { seriesId, limitChecked: true })));
  const made = results.flatMap((r) => (r.status === "fulfilled" ? [r.value.activityId] : []));
  const failed = results.flatMap((r, i) => (r.status === "rejected" ? [`${String(parts[i].type)}: ${(r.reason as Error).message}`] : []));
  if (!made.length) throw new StudioError(`Nothing could be written. ${failed.join(" · ")}`);
  return { seriesId, made, failed };
}

export async function seriesActivities(seriesId: string) {
  if (!/^[a-f0-9]{24}$/.test(seriesId)) return [];
  return Activity.find({ "studio.seriesId": seriesId }).sort({ createdAt: 1 }).select("type title status level").lean<Pick<ActivityDoc, "_id" | "type" | "title" | "status" | "level">[]>();
}

/** « Create a variant »: the same activity in another context and / or level, as a new draft. */
export async function createVariant(
  activityId: string,
  actorId: string,
  raw: { setting?: unknown; country?: unknown; city?: unknown; variety?: unknown; level?: unknown; difficulty?: unknown; text?: unknown },
  now = new Date(),
): Promise<{ activityId: string }> {
  const src = await Activity.findById(oid(activityId)).lean<ActivityDoc>();
  if (!src) throw new StudioError("Activity not found.");
  if (!isStudioType(src.type)) throw new StudioError("The Studio makes variants only of the types it can write.");
  const type = src.type;
  await assertUnderLimit(now);
  const { version, charter } = await currentCharter();
  const lvl = String(raw.level ?? "").toUpperCase();
  const level = CEFR_LEVELS.includes(lvl as (typeof CEFR_LEVELS)[number]) ? lvl : src.level || "B1";
  const difficulty: Difficulty = DIFFICULTIES.includes(raw.difficulty as Difficulty) ? (raw.difficulty as Difficulty) : "standard";
  const setting = SETTINGS.includes(raw.setting as Setting) ? (raw.setting as Setting) : await chooseSetting(level, charter);
  const place = { setting, country: ccode(raw.country), city: String(raw.city ?? "").trim().slice(0, 60), variety: variety(raw.variety) };
  const text = String(raw.text ?? "").trim().slice(0, 1000);
  const draft = labToDraft(type, src);
  const count = draftCount(type, draft);
  const st = studioOf(src);
  const p: GenerateParams & { setting: Setting } = {
    type,
    count,
    theme: st?.params?.theme ?? src.theme ?? "",
    topic: st?.params?.topic ?? src.context?.topic ?? src.title,
    sector: st?.params?.sector ?? "",
    characters: "",
    level,
    difficulty,
    ...place,
  };
  const calls: StudioCall[] = [];
  let out: Draft;
  try {
    const r = await studioAi().revise({ type, charter: charterText(charter), request: variantRequest({ type, draft, count, level, difficulty, text, ...place }), step: "variant" });
    out = r.draft;
    calls.push(r.call);
  } catch (e) {
    await failedRun("variant", activityId, actorId, version, { ...p, text }, calls, e, now);
    throw aiError(e, "write the variant");
  }
  const id = await createDraft({ p, draft: out, version, actorId, now, variantOf: activityId, base: { content: src.content, studio: st } });
  await checkActivity(id, calls).catch((e) => console.error("[studio] checks", e));
  await logRun({ kind: "variant", activityId: id, userId: actorId, charterVersion: version, input: { ...p, text, from: activityId }, calls }, now);
  return { activityId: id };
}

// ── Checks (spec §5.3) ─────────────────────────────────────────────────────

const LEVEL_INDEX = (l: string) => CEFR_LEVELS.indexOf(l.replace("+", "") as (typeof CEFR_LEVELS)[number]);
const studioOf = (a: Pick<ActivityDoc, "studio">) => (a.studio ?? null) as StudioInfo | null;

/** What the checks look at (content + title + script): changes → the checks are out of date. */
export const contentHash = (a: Pick<ActivityDoc, "title" | "content" | "studio">) => hash([a.title, a.content, studioOf(a)?.script ?? []]);

/** Runs every check on an activity and stores the result; AI calls are appended to `calls`. */
export async function checkActivity(activityId: string, calls: StudioCall[]): Promise<StudioChecks> {
  const a = await Activity.findById(oid(activityId)).lean<ActivityDoc>();
  if (!a) throw new StudioError("Activity not found.");
  if (!isStudioType(a.type)) throw new StudioError("The Studio checks only the types it can write.");
  const type = a.type;
  const st = studioOf(a);
  const script = st?.script ?? [];
  const ctx = (a.context ?? {}) as { setting?: string; variety?: string };
  const { charter } = await currentCharter();
  const issues: CheckIssue[] = [];
  const failed: StudioChecks["failed"] = [];
  const skipped: CheckStep[] = [];
  const push = (step: CheckStep, x: { item: string; quote: string; problem: string; suggestion: string }) => issues.push({ id: hash([step, x.item, x.quote, x.problem]), step, ...x });

  const problem = contentProblem(type, a.content);
  const text = readable(type, a.content, a.title, script);
  for (const h of forbiddenHits(text, (ctx.setting ?? "") as Setting, charter)) push("forbidden", { item: "Charter", quote: h.quote, problem: `« ${h.word} » doesn't fit the local setting (charter).`, suggestion: "" });

  const ai = studioAi();
  const [review, solved] = await Promise.all([
    ai.review({ charter: charterText(charter), activity: text, setting: ctx.setting ?? "", variety: ctx.variety ?? "", level: a.level ?? "" }).catch((e: Error) => (failed.push({ step: "context", error: e.message.slice(0, 200) }), null)),
    (async () => {
      const blind = blindView(type, a.content, script);
      if (!blind) {
        skipped.push("answers");
        return null;
      }
      try {
        const r = await ai.solve({ view: blind.view });
        return { ...r, key: blind.key };
      } catch (e) {
        failed.push({ step: "answers", error: (e as Error).message.slice(0, 200) });
        return null;
      }
    })(),
  ]);
  let level: StudioChecks["level"] = null;
  if (review) {
    calls.push(review.call);
    for (const i of review.review.issues) push("context", i);
    const est = review.review.estimatedLevel;
    level = { target: a.level ?? "", estimated: est, note: review.review.levelNote, warn: !!a.level && Math.abs(LEVEL_INDEX(est) - LEVEL_INDEX(a.level)) > 1 };
  }
  if (solved) {
    calls.push(solved.call);
    for (const x of compareAnswers(solved.key, solved.solved.answers)) push("answers", x);
  }
  const checks: StudioChecks = {
    at: new Date().toISOString(),
    hash: contentHash(a),
    schema: isAudioProblem(problem) ? null : problem,
    audio: isAudioProblem(problem) ? problem : null,
    issues,
    level,
    failed,
    skipped,
  };
  await Activity.updateOne({ _id: a._id }, { $set: { "studio.checks": checks } });
  return checks;
}

/** « Run the checks again » (counts towards the daily limit). */
export async function recheck(activityId: string, actorId: string, now = new Date()) {
  await assertUnderLimit(now);
  const calls: StudioCall[] = [];
  const { version } = await currentCharter();
  const checks = await checkActivity(activityId, calls);
  await logRun({ kind: "checks", activityId, userId: actorId, charterVersion: version, calls }, now);
  return checks;
}

async function loadStudio(activityId: string) {
  const a = await Activity.findById(oid(activityId));
  if (!a) throw new StudioError("Activity not found.");
  const st = a.get("studio") as StudioInfo | null;
  return { a, st: st ?? ({ charterVersion: 0, promptVersion: "", generatedAt: "", generatedBy: "", params: null, speakers: [], script: [], questionLines: [], audioHash: "", checks: null, ignored: [] } satisfies StudioInfo) };
}

/** Ignores a warning (kept with who and when: spec §5.3 « ignored warnings are recorded »). */
export async function ignoreIssue(activityId: string, issueId: string, actorId: string, undo = false) {
  const { a, st } = await loadStudio(activityId);
  const issue = st.checks?.issues.find((i) => i.id === issueId);
  const ignored = st.ignored.filter((i) => i.id !== issueId);
  if (!undo) {
    if (!issue) throw new StudioError("This warning is no longer there: run the checks again.");
    ignored.push({ id: issueId, by: actorId, at: new Date().toISOString(), issue });
  }
  a.set("studio", { ...st, ignored });
  a.markModified("studio");
  await a.save();
}

/** Replaces every exact occurrence of `from` in the strings of `x` (deep); returns the count. */
function replaceDeep(x: unknown, from: string, to: string): { value: unknown; n: number } {
  let n = 0;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      if (!v.includes(from)) return v;
      n += v.split(from).length - 1;
      return v.split(from).join(to);
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object" && !(v instanceof Types.ObjectId)) return Object.fromEntries(Object.entries(v).map(([k, val]) => [k, k.endsWith("MediaId") || k === "id" ? val : walk(val)]));
    return v;
  };
  return { value: walk(x), n };
}

/** « Apply the suggestion »: replaces the quoted words by the suggestion everywhere in the activity. */
export async function applyFix(activityId: string, issueId: string, actorId: string) {
  const { a, st } = await loadStudio(activityId);
  const issue = st.checks?.issues.find((i) => i.id === issueId);
  if (!issue) throw new StudioError("This warning is no longer there: run the checks again.");
  if (!issue.quote || !issue.suggestion) throw new StudioError("No ready-made replacement for this one: edit the activity by hand.");
  const type = a.type as StudioType;
  await snapshotActivity(a.toObject() as ActivityDoc, `Before a suggestion: « ${issue.quote.slice(0, 40)} »`, actorId);
  const content = replaceDeep(a.content, issue.quote, issue.suggestion);
  const script = replaceDeep(st.script, issue.quote, issue.suggestion);
  const fields = (["title", "instructions", "maelTip"] as const).map((f) => replaceDeep(a.get(f) ?? "", issue.quote, issue.suggestion));
  const total = content.n + script.n + fields.reduce((n, f) => n + f.n, 0);
  if (!total) throw new StudioError("These words aren't in the activity any more (edited since the checks?). Run the checks again.");
  a.content = cleanContent(type, content.value);
  (["title", "instructions", "maelTip"] as const).forEach((f, i) => a.set(f, fields[i].value));
  const newScript = script.value as ScriptLine[];
  if (type === "listen_choose" && script.n) (a.content as ListeningContent).transcript = transcriptOf(newScript);
  a.set("studio", { ...st, script: newScript, checks: st.checks ? { ...st.checks, issues: st.checks.issues.filter((i) => i.id !== issueId) } : null });
  a.markModified("content");
  a.markModified("studio");
  a.updatedBy = new Types.ObjectId(actorId);
  await a.save();
  return { replaced: total };
}

// ── AI edits (spec §4.2) ───────────────────────────────────────────────────

/** What an AI edit can target on this activity: « Whole activity » + its items. */
export function editTargets(a: Pick<ActivityDoc, "type" | "title" | "content" | "studio" | "context">): { value: string; label: string }[] {
  if (!isStudioType(a.type)) return [];
  const items = draftItems(a.type, labToDraft(a.type, a));
  return [{ value: "", label: "Whole activity" }, ...items.map((it, i) => ({ value: String(i), label: `${it.label} · ${it.preview}` }))];
}

/**
 * An AI edit of a draft: rewrite one item or the whole activity (again, easier, harder, another
 * context, or a free instruction). The previous state goes into the history; the checks run again.
 */
export async function reviseActivity(activityId: string, actorId: string, raw: { target?: unknown; action?: unknown; text?: unknown }, now = new Date()) {
  const action = raw.action as ReviseAction;
  if (!REVISE_ACTIONS.includes(action)) throw new StudioError("Choose what the AI should do.");
  const text = String(raw.text ?? "").trim().slice(0, 1000);
  if (action === "instruction" && text.length < 3) throw new StudioError("Write the instruction for the AI.");
  const { a, st } = await loadStudio(activityId);
  if (!isStudioType(a.type)) throw new StudioError("The Studio edits only the types it can write.");
  if (a.status === "ready") throw new StudioError("This activity is live (« Ready »): untick Ready and save first, or create a variant.");
  const type = a.type;
  await assertUnderLimit(now);
  const before = a.toObject() as ActivityDoc;
  const draft = labToDraft(type, before);
  const items = draftItems(type, draft);
  const ti = raw.target === "" || raw.target === undefined ? -1 : Number(raw.target);
  const item = Number.isInteger(ti) && ti >= 0 ? items[ti] : undefined;
  const { version, charter } = await currentCharter();
  const calls: StudioCall[] = [];
  let out: Draft;
  try {
    const r = await studioAi().revise({
      type,
      charter: charterText(charter),
      request: reviseRequest({ type, draft, count: draftCount(type, draft), level: a.level ?? "", setting: a.context?.setting ?? "", action, target: item ? `${item.label} (currently: ${item.preview})` : null, text }),
      step: "revise",
    });
    out = r.draft;
    calls.push(r.call);
  } catch (e) {
    await failedRun("revise", activityId, actorId, version, { action, target: item?.label ?? "", text }, calls, e, now);
    throw aiError(e, "edit the activity");
  }
  await snapshotActivity(before, `Before « ${REVISE_LABEL[action]} »${item ? ` on ${item.label}` : ""}`, actorId);
  const m = mergeLab(type, { content: a.content, studio: st }, toLab(type, out));
  a.content = cleanContent(type, m.content);
  a.title = String(out.title || a.title).trim().slice(0, 140);
  const meta = cleanMeta({ level: a.level, skills: a.skills, theme: a.theme, durationMin: out.durationMin, instructions: out.instructions, maelTip: out.maelTip });
  Object.assign(a, { durationMin: meta.durationMin, instructions: meta.instructions, maelTip: meta.maelTip });
  if (ccode(out.country)) a.set("context.country", ccode(out.country));
  if (out.city) a.set("context.city", String(out.city).trim().slice(0, 60));
  if (variety(out.variety)) a.set("context.variety", variety(out.variety));
  a.set("studio", { ...st, charterVersion: version, promptVersion: PROMPT_VERSION, speakers: m.speakers, script: m.script, questionLines: m.questionLines, lineTimes: m.lineTimes, audioHash: m.audioHash });
  a.markModified("content");
  a.markModified("studio");
  a.updatedBy = new Types.ObjectId(actorId);
  await a.save();
  await checkActivity(activityId, calls).catch((e) => console.error("[studio] checks", e));
  await logRun({ kind: "revise", activityId, userId: actorId, charterVersion: version, input: { action, target: item?.label ?? "", text }, calls }, now);
}

// ── Draft history (spec §4.2) ──────────────────────────────────────────────

const SNAPSHOT_FIELDS = ["title", "level", "skills", "theme", "durationMin", "instructions", "maelTip", "tags", "content", "context", "studio"] as const;
const KEEP_SNAPSHOTS = 30;

/** Keeps the activity as it is now in its history (skipped when nothing changed since the last one). */
export async function snapshotActivity(a: Partial<ActivityDoc> & { _id: Types.ObjectId }, label: string, actorId: string | null) {
  const data = Object.fromEntries(SNAPSHOT_FIELDS.map((f) => [f, (a as Record<string, unknown>)[f] ?? null]));
  const h = hash([data.title, data.content, data.instructions, data.maelTip, (data.studio as StudioInfo | null)?.script ?? []]);
  const last = await StudioSnapshot.findOne({ activityId: a._id }).sort({ createdAt: -1 }).select("hash").lean();
  if (last?.hash === h) return;
  await StudioSnapshot.create({ activityId: a._id, label: label.slice(0, 120), by: actorId && Types.ObjectId.isValid(actorId) ? new Types.ObjectId(actorId) : null, hash: h, data: JSON.parse(JSON.stringify(data)) });
  const old = await StudioSnapshot.find({ activityId: a._id }).sort({ createdAt: -1 }).skip(KEEP_SNAPSHOTS).select("_id").lean();
  if (old.length) await StudioSnapshot.deleteMany({ _id: { $in: old.map((o) => o._id) } });
}

export async function listSnapshots(activityId: string) {
  return StudioSnapshot.find({ activityId: oid(activityId) })
    .sort({ createdAt: -1 })
    .select("label by createdAt data.title")
    .populate<{ by: { firstName?: string; lastName?: string } | null }>("by", "firstName lastName")
    .lean();
}

/** Puts a draft back as it was (the current state goes into the history first, so a restore can be undone). */
export async function restoreSnapshot(activityId: string, snapshotId: string, actorId: string) {
  const { a } = await loadStudio(activityId);
  if (a.status === "ready") throw new StudioError("This activity is live (« Ready »): untick Ready and save first.");
  if (!Types.ObjectId.isValid(snapshotId)) throw new StudioError("Version not found.");
  const snap = await StudioSnapshot.findOne({ _id: new Types.ObjectId(snapshotId), activityId: a._id }).lean();
  if (!snap) throw new StudioError("Version not found.");
  await snapshotActivity(a.toObject() as ActivityDoc, "Before restoring an earlier version", actorId);
  const data = snap.data as Record<string, unknown>;
  for (const f of SNAPSHOT_FIELDS) if (data[f] !== undefined && data[f] !== null) a.set(f, data[f]);
  a.markModified("content");
  a.markModified("studio");
  a.markModified("context");
  a.updatedBy = new Types.ObjectId(actorId);
  await a.save();
}

// ── Context tags ───────────────────────────────────────────────────────────

export async function saveContext(activityId: string, raw: { setting?: unknown; country?: unknown; city?: unknown; variety?: unknown; topic?: unknown }) {
  const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
  const country = s(raw.country, 2).toUpperCase();
  const r = await Activity.updateOne(
    { _id: oid(activityId) },
    {
      $set: {
        "context.setting": SETTINGS.includes(raw.setting as Setting) ? raw.setting : "",
        "context.country": /^[A-Z]{2}$/.test(country) ? country : "",
        "context.city": s(raw.city, 60),
        "context.variety": VARIETIES.includes(raw.variety as Variety) ? raw.variety : "",
        "context.topic": s(raw.topic, 1000),
      },
    },
  );
  if (!r.matchedCount) throw new StudioError("Activity not found.");
}

// ── Listening script and audio (spec §6) ───────────────────────────────────

/** Hash of what the audio is made from: script (or dictation sentences) + voices. */
export function audioSource(type: string, content: unknown, st: StudioInfo): string {
  const voices = st.speakers.map((s) => [s.name, s.voiceId]);
  if (type === "dictation") return hash([(content as DictationContent).items.map((i) => i.text), voices]);
  return hash([st.script, voices]);
}

/** True when a Studio listening's audio no longer matches its script (refused as « Ready »). */
export function audioOutdated(a: Pick<ActivityDoc, "type" | "content" | "studio">): boolean {
  const st = studioOf(a);
  if (!st || a.type !== "listen_choose" || !st.script.length) return false;
  return st.audioHash !== audioSource(a.type, a.content, st);
}

/** Script typed as « Name: text » lines; unknown names become new speakers. */
export async function saveScript(activityId: string, text: string, actorId: string | null = null) {
  const { a, st } = await loadStudio(activityId);
  if (a.type !== "listen_choose") throw new StudioError("Only listening activities have a script.");
  const script: ScriptLine[] = String(text ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 80)
    .map((l) => {
      const m = l.match(/^([^:]{1,40}):\s*(.+)$/);
      return m ? { speaker: m[1].trim(), text: m[2].trim().slice(0, 600) } : { speaker: st.speakers[0]?.name ?? "Speaker", text: l.slice(0, 600) };
    });
  if (!script.length) throw new StudioError("Write the script: one « Name: what they say » line each.");
  await snapshotActivity(a.toObject() as ActivityDoc, "Before a script change", actorId);
  const speakers = [...st.speakers];
  for (const l of script) if (!speakers.some((s) => s.name === l.speaker)) speakers.push({ name: l.speaker, role: "", accent: "other", gender: "", voiceId: "", voiceName: "" });
  const content = a.content as ListeningContent;
  a.content = cleanContent("listen_choose", { ...content, transcript: transcriptOf(script) });
  a.set("studio", { ...st, script, speakers: speakers.filter((s) => script.some((l) => l.speaker === s.name)), questionLines: st.questionLines.map((n) => Math.min(n, script.length - 1)) });
  a.markModified("content");
  a.markModified("studio");
  await a.save();
}

/** A voice for each speaker: the chosen one, else one whose accent label matches (never a silent guess across accents). */
export function suggestVoices(speakers: StudioSpeaker[], voices: Voice[]): (StudioSpeaker & { match: "chosen" | "accent" | "none" })[] {
  return speakers.map((s) => {
    if (s.voiceId) return { ...s, match: "chosen" as const };
    const keys = ACCENT_KEYWORDS[s.accent] ?? [];
    const ok = voices.filter((v) => keys.some((k) => v.accent.toLowerCase().includes(k)));
    // Same accent: the same gender when there is one, else any voice of that accent.
    const v = ok.find((x) => !s.gender || !x.gender || x.gender.toLowerCase() === s.gender) ?? ok[0] ?? null;
    return v ? { ...s, voiceId: v.id, voiceName: v.name, match: "accent" as const } : { ...s, match: "none" as const };
  });
}

export async function saveSpeakers(activityId: string, raw: { name: string; accent?: string; voiceId?: string; voiceName?: string }[]) {
  const { a, st } = await loadStudio(activityId);
  const speakers = st.speakers.map((s) => {
    const r = raw.find((x) => x.name === s.name);
    if (!r) return s;
    return { ...s, accent: ACCENTS.includes(r.accent as StudioSpeaker["accent"]) ? (r.accent as StudioSpeaker["accent"]) : s.accent, voiceId: String(r.voiceId ?? "").replace(/[^\w-]/g, "").slice(0, 64), voiceName: String(r.voiceName ?? "").slice(0, 100) };
  });
  a.set("studio", { ...st, speakers });
  a.markModified("studio");
  await a.save();
}

const MICROS_PER_CHAR = 30;
export const join = (parts: Uint8Array[]) => {
  const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    data.set(p, at);
    at += p.length;
  }
  return data;
};
export async function storeMp3(staffId: string, data: Uint8Array) {
  const _id = new Types.ObjectId();
  const key = storageKey("model-audio", String(_id), "mp3");
  await putObject(key, data, "audio/mpeg");
  // MP3 at 64 kbit/s: 8 000 bytes a second.
  const durationS = Math.round((data.length / 8000) * 10) / 10;
  await Media.create({ _id, ownerId: new Types.ObjectId(staffId), kind: "model-audio", key, mime: "audio/mpeg", size: data.length, durationS, status: "ready", visibility: visibilityFor("model-audio") });
  return { mediaId: String(_id), durationS };
}

/**
 * « Generate the audio » (ElevenLabs, one voice per speaker): a listening gets one clip from its
 * script (each question's replay time = the start of its answer line); a dictation gets one audio per
 * sentence in its speaker's voice.
 */
export async function generateStudioAudio(activityId: string, actorId: string, ttsForTests?: (voiceId: string, text: string) => Promise<Uint8Array>) {
  const { a, st } = await loadStudio(activityId);
  const type = a.type;
  if (type !== "listen_choose" && type !== "dictation") throw new StudioError("Only listening and dictation activities get audio here.");
  if (!ttsForTests && !isElevenLabsConfigured()) throw new StudioError("ElevenLabs isn't configured (ELEVENLABS_API_KEY).");
  const tts = ttsForTests ?? (async (v: string, t: string) => (await elevenTts(v, t)).data);
  const missing = st.speakers.filter((s) => !s.voiceId);
  if (missing.length) throw new StudioError(`Pick a voice for ${missing.map((s) => s.name).join(", ")} first.`);
  await snapshotActivity(a.toObject() as ActivityDoc, "Before generating the audio", actorId);
  let lineTimes: number[] | undefined;
  const voiceOf = (name: string) => st.speakers.find((s) => s.name === name)?.voiceId ?? st.speakers[0].voiceId;
  let chars = 0;
  try {
    if (type === "listen_choose") {
      if (!st.script.length) throw new StudioError("Write the script first.");
      const parts: Uint8Array[] = [];
      const times: number[] = [];
      let bytes = 0;
      for (const l of st.script) {
        times.push(Math.round((bytes / 8000) * 10) / 10);
        const p = await tts(voiceOf(l.speaker), l.text);
        parts.push(p);
        bytes += p.length;
        chars += l.text.length;
      }
      lineTimes = times;
      const { mediaId, durationS } = await storeMp3(actorId, join(parts));
      const c = a.content as ListeningContent;
      a.content = cleanContent("listen_choose", {
        ...c,
        audioMediaId: mediaId,
        audioDurationS: durationS,
        transcript: transcriptOf(st.script, times),
        questions: c.questions.map((q, i) => ({ ...q, startS: st.questionLines[i] !== undefined ? (times[st.questionLines[i]] ?? null) : q.startS })),
      });
    } else {
      const c = a.content as DictationContent;
      const voice = st.speakers[0].voiceId;
      const items = [];
      for (const it of c.items) {
        const { mediaId } = await storeMp3(actorId, await tts(voice, it.text));
        chars += it.text.length;
        items.push({ ...it, audioMediaId: mediaId });
      }
      a.content = cleanContent("dictation", { ...c, items });
    }
  } catch (e) {
    if (e instanceof StudioError) throw e;
    console.error("[studio] tts", e);
    throw new StudioError("ElevenLabs didn't answer: try again in a moment.");
  }
  a.set("studio", { ...st, audioHash: audioSource(type, a.content, st), ...(lineTimes ? { lineTimes } : {}) });
  a.markModified("content");
  a.markModified("studio");
  a.updatedBy = new Types.ObjectId(actorId);
  await a.save();
  await recordUsage(actorId, { kind: "tts", feature: "studio_audio", provider: "elevenlabs", costMicros: chars * MICROS_PER_CHAR }).catch(() => {});
}

// ── Coverage (spec §2.2, §4.3) ─────────────────────────────────────────────

export type CoverageGroup = { key: string; label: string; total: number; settings: Record<Setting, number>; off: Setting[] };

/**
 * Spread of settings, countries and English varieties among ready activities with a setting tag, by
 * level and by theme, against the charter's targets (a setting more than 10 points away is flagged).
 */
export async function coverage() {
  const { charter } = await currentCharter();
  const rows = await Activity.find({ status: "ready", "context.setting": { $in: [...SETTINGS] } })
    .select("level theme context")
    .lean<Pick<ActivityDoc, "level" | "theme" | "context">[]>();
  const untagged = await Activity.countDocuments({ status: "ready", type: { $ne: "speaking_challenge" }, "context.setting": { $nin: [...SETTINGS] } });
  const group = (key: string, label: string, items: typeof rows, level = ""): CoverageGroup => {
    const settings = Object.fromEntries(SETTINGS.map((s) => [s, items.filter((r) => r.context?.setting === s).length])) as Record<Setting, number>;
    const t = targetsFor(level, charter);
    const off = items.length ? SETTINGS.filter((s) => Math.abs(settings[s] / items.length - t[s]) > 0.1) : [];
    return { key, label, total: items.length, settings, off };
  };
  const count = (vals: string[]) => Object.entries(vals.filter(Boolean).reduce<Record<string, number>>((m, v) => ((m[v] = (m[v] ?? 0) + 1), m), {})).sort((x, y) => y[1] - x[1]);
  return {
    targets: charter.settingTargets,
    overall: group("all", "All levels", rows),
    byLevel: CEFR_LEVELS.map((l) => group(l, l, rows.filter((r) => r.level === l), l)).filter((g) => g.total),
    byTheme: THEMES.map((t) => group(t.value, t.en, rows.filter((r) => r.theme === t.value))).filter((g) => g.total),
    countries: count(rows.map((r) => r.context?.country ?? "")),
    varieties: count(rows.map((r) => r.context?.variety ?? "")),
    untagged,
  };
}

/** Recent Studio runs (Studio home). */
export async function recentRuns(limit = 15) {
  return StudioRun.find({ kind: { $in: ["generate", "variant"] } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate<{ activityId: { _id: Types.ObjectId; title: string; status: string; type: string } | null }>("activityId", "title status type")
    .lean();
}
