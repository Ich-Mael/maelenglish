import { Types } from "mongoose";
import { PlacementAttempt, type PlacementAttemptDoc } from "@/models";
import type { Debrief } from "@/lib/ai";
import { recordVisitorUsage } from "@/lib/ai/metering";
import { spoken } from "@/lib/ai/spoken";
import { SA1_OPTIONS, formOf } from "./bank";
import { type PlacementResult, type ProgrammeId } from "./scoring";
import type { RoadmapPlan } from "./roadmap-types";
import { isPremium } from "./service";
import { COACHING_HINT, DISCLAIMER, LEVEL_DESCRIPTION, PROGRAMMES, PROGRAMME_HREF, PROGRAMME_LENGTH, PROGRAMME_NOTE, PRON_LABEL, levelLabel, perceptionText, prioritiesOf, strengthText, type ReportPriority } from "./report-templates";

/*
 * The placement test report as the page shows it (PLACEMENT_TEST_SPEC.md §8): built on the server
 * from the stored result, the Team Ish call's debrief, the coach's review and the job words (with
 * fresh audio links). Plain data — the client view has no logic. The free test (owner decision
 * 2026-12-12) gets the level, the score and the bars only; Premium gets the whole report and, once a
 * coach has published it, the 3-month roadmap.
 */

export const SPEAKING_CRITERIA = [
  { key: "pronunciation", label: "Prononciation" },
  { key: "fluency", label: "Aisance" },
  { key: "grammar", label: "Justesse grammaticale" },
  { key: "vocabulary", label: "Richesse du vocabulaire" },
] as const;

export type CoachReview = {
  scores: Partial<Record<(typeof SPEAKING_CRITERIA)[number]["key"], number>>;
  comment: string;
  privateNote: string;
  programme: ProgrammeId | "";
  reviewerId: string;
  reviewedAt: string | null;
  publishedAt: string | null;
};

export type PlacementReportView = {
  tier: "free" | "premium";
  /** Premium: the published roadmap; `roadmapPending` while the coach hasn't published it. */
  roadmap: RoadmapPlan | null;
  roadmapPending: boolean;
  /** Free: the Premium offer shown under the score (price in FCFA; null = not offered). */
  premiumPrice: number | null;
  firstName: string;
  level: string;
  levelLabel: string;
  description: string;
  score: number;
  sections: { key: string; label: string; level: string; num: number }[];
  pronunciation: { label: string | null; indicator: string | null; readAloud: number | null; repeat: number | null };
  /** The level version taken (« Test Intermédiaire »…; empty for the general test) and, when it didn't fit, the advice. */
  form: { label: string; hint: string | null };
  speaking: {
    state: "not_taken" | "too_short" | "auto";
    level: string | null;
    num: number | null;
    summary: string;
    corrections: { original: string; corrected: string; explanation: string }[];
    betterWays: { original: string; improved: string; why: string }[];
    tip: string;
    coach: { scores: { label: string; value: number }[]; comment: string } | null;
    partnerName: string;
  };
  strengths: string[];
  priorities: ReportPriority[];
  perception: string | null;
  programme: { id: ProgrammeId; name: string; goal: string; level: string; length: string; note: string | null; href: string; adjusted: boolean; coachingHref: string | null };
  coachingHint: string | null;
  jobWords: { word: string; translation: string; frNote: string; example: string; exampleFr: string; audio: string | null; exampleAudio: string | null }[];
  field: string;
  diagnosticDone: boolean;
  requestSent: boolean;
  /** « Réserver un appel conseil »: the booking link set in the admin, else empty (WhatsApp). */
  bookingUrl: string;
  disclaimer: string;
};

async function audioFor(text: string): Promise<string | null> {
  if (!text) return null;
  try {
    const r = await spoken(text, { accent: "us" });
    if (r?.fresh) await recordVisitorUsage({ kind: "tts", feature: "placement_words", provider: r.provider, costMicros: r.costMicros }).catch(() => {});
    return r?.url ?? null;
  } catch (e) {
    console.error("[placement] word audio", e);
    return null;
  }
}

export async function buildReport(d: PlacementAttemptDoc, opts: { partnerName: string; bookingUrl?: string; premiumPrice?: number | null }): Promise<PlacementReportView | null> {
  const r = d.result as PlacementResult | null;
  if (!r || !d.lead) return null;
  const premium = isPremium(d);
  const review = (d.coachReview ?? null) as CoachReview | null;
  const published = review?.publishedAt ? review : null;
  const programmeId = (published?.programme || r.programme) as ProgrammeId;
  const adjusted = !!published?.programme && published.programme !== r.programme;
  const p = PROGRAMMES[programmeId];
  const note = adjusted ? null : r.programmeNote;
  const debrief = d.call?.status === "debriefed" ? (d.call.debrief as Debrief) : null;
  const sa1 = (d.selfAssessment as { sa1?: string } | null)?.sa1;
  const sa1Level = sa1 === "none" ? "Pré-A1" : sa1 && SA1_OPTIONS.some((o) => o.value === sa1) ? sa1 : "";

  const words = ((premium ? (d.jobWords ?? []) : []) as { word: string; translation: string; frNote: string; example: string; exampleFr: string }[]).slice(0, 2);
  const roadmap = premium && d.roadmap?.publishedAt ? ((d.roadmap.plan ?? null) as RoadmapPlan | null) : null;
  const jobWords = await Promise.all(words.map(async (w) => ({ ...w, audio: await audioFor(w.word), exampleAudio: await audioFor(w.example) })));

  return {
    tier: premium ? "premium" : "free",
    roadmap,
    roadmapPending: premium && !roadmap,
    premiumPrice: premium ? null : (opts.premiumPrice ?? null),
    firstName: d.lead.firstName,
    level: r.overall.level,
    levelLabel: levelLabel(r.overall.level),
    description: LEVEL_DESCRIPTION[r.overall.level.replace("+", "")] ?? "",
    score: r.score,
    sections: [
      { key: "grammar", label: "Grammaire", level: r.grammar.level, num: r.grammar.num },
      { key: "vocabulary", label: "Vocabulaire", level: r.vocabulary.level, num: r.vocabulary.num },
      { key: "listening", label: "Compréhension orale", level: r.listening.level, num: r.listening.num },
    ],
    pronunciation: { label: r.pronunciation.indicator ? PRON_LABEL[r.pronunciation.indicator] : null, indicator: r.pronunciation.indicator, readAloud: r.pronunciation.readAloud, repeat: r.pronunciation.repeat ?? null },
    form: {
      label: r.form && r.form !== "general" ? `Test ${formOf(r.form).label}` : "",
      hint:
        r.formHint === "easier"
          ? "Ce test était sans doute un peu difficile pour vous : pour un niveau plus précis, refaites le test en choisissant « Débutant ou je ne sais pas »."
          : r.formHint === "harder"
            ? "Vous avez réussi presque tout : le test « Intermédiaire avancé » mesurera votre niveau plus précisément."
            : null,
    },
    speaking: {
      state: debrief ? "auto" : d.call && d.call.status !== "failed" && d.call.transcript?.length ? "too_short" : "not_taken",
      level: r.speaking?.level ?? null,
      num: r.speaking?.num ?? null,
      summary: debrief?.summary ?? "",
      corrections: (debrief?.corrections ?? []).slice(0, 3).map((c) => ({ original: c.original, corrected: c.corrected, explanation: c.explanation })),
      betterWays: (debrief?.betterWays ?? []).slice(0, 2),
      tip: debrief?.maelTip ?? "",
      coach: published
        ? {
            scores: SPEAKING_CRITERIA.filter((c) => published.scores[c.key]).map((c) => ({ label: c.label, value: published.scores[c.key]! })),
            comment: published.comment,
          }
        : null,
      partnerName: opts.partnerName,
    },
    strengths: premium ? r.strengths.map(strengthText).filter(Boolean) : [],
    priorities: premium ? prioritiesOf(r) : [],
    perception: premium && r.perception && sa1Level ? perceptionText(r.perception, sa1Level, r.overall.level) : null,
    programme: { id: programmeId, name: p.name, goal: p.goal, level: p.level, length: PROGRAMME_LENGTH, note: note ? PROGRAMME_NOTE[note] : null, href: PROGRAMME_HREF, adjusted, coachingHref: note === "coaching" ? "/coaching" : null },
    coachingHint: premium && r.coachingHint ? COACHING_HINT : null,
    jobWords,
    field: d.lead.field ?? "",
    diagnosticDone: !!d.diagnosticId,
    requestSent: !!d.requestId,
    bookingUrl: opts.bookingUrl ?? "",
    disclaimer: DISCLAIMER,
  };
}

/** Staff follow-up list (Admin → Placement tests). */
export async function listAttempts(filter: { q?: string; status?: string; speaking?: string; level?: string; from?: string; tier?: string } = {}, limit = 300) {
  const match: Record<string, unknown> = { writtenAt: { $ne: null } };
  if (filter.tier === "premium") match.tier = "premium";
  if (filter.tier === "free") match.tier = { $ne: "premium" };
  if (filter.tier === "roadmap") Object.assign(match, { tier: "premium", "roadmap.plan": { $ne: null }, "roadmap.publishedAt": null });
  if (filter.status && ["new", "contacted", "closed"].includes(filter.status)) match.status = filter.status;
  if (filter.speaking && ["not_taken", "pending_review", "reviewed"].includes(filter.speaking)) match.speakingStatus = filter.speaking;
  if (filter.level) match.overallLevel = new RegExp(`^${filter.level.replace(/[^A-Za-zé0-9-]/g, "")}\\+?$`);
  if (filter.from && /^\d{4}-\d{2}-\d{2}$/.test(filter.from)) match.writtenAt = { $gte: new Date(`${filter.from}T00:00:00Z`) };
  const q = (filter.q ?? "").trim().slice(0, 80);
  if (q) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const digits = q.replace(/\D/g, "");
    match.$or = [{ "lead.firstName": re }, { "lead.lastName": re }, { "lead.email": re }, { "lead.field": re }, ...(digits.length >= 4 ? [{ "lead.phone": new RegExp(digits) }] : [])];
  }
  const [rows, started, written, speaking] = await Promise.all([
    PlacementAttempt.find(match).select("createdAt writtenAt completedAt form lead overallLevel overallScore recommendedProgramme speakingStatus status isRetake call.status call.score tabSwitches tier premium roadmap.publishedAt roadmap.generatedAt").sort({ writtenAt: -1 }).limit(limit).lean(),
    PlacementAttempt.countDocuments({}),
    PlacementAttempt.countDocuments({ writtenAt: { $ne: null } }),
    PlacementAttempt.aggregate<{ _id: string; n: number }>([{ $match: { writtenAt: { $ne: null } } }, { $group: { _id: "$speakingStatus", n: { $sum: 1 } } }]),
  ]);
  const [premium, roadmaps] = await Promise.all([
    PlacementAttempt.countDocuments({ writtenAt: { $ne: null }, tier: "premium" }),
    PlacementAttempt.countDocuments({ tier: "premium", "roadmap.plan": { $ne: null }, "roadmap.publishedAt": null }),
  ]);
  return { rows, started, written, premium, roadmaps, speaking: Object.fromEntries(speaking.map((x) => [x._id ?? "not_taken", x.n])) as Record<string, number> };
}

export async function setAttemptStatus(id: string, status: string) {
  if (!Types.ObjectId.isValid(id) || !["new", "contacted", "closed"].includes(status)) throw new Error("Invalid status.");
  await PlacementAttempt.updateOne({ _id: id }, { $set: { status } });
}
