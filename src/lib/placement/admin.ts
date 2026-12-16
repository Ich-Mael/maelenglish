import { Types } from "mongoose";
import { PlacementAttempt, type PlacementAttemptDoc } from "@/models";
import { createRequest } from "@/lib/requests";
import { type PlacementResult, type ProgrammeId } from "./scoring";
import { FORMS, PRON, type Form, type Mcq, type PronItem } from "./bank";
import { PROGRAMMES, PRIORITY_TEXT } from "./report-templates";
import { SPEAKING_CRITERIA, buildReport, type CoachReview } from "./report";
import { placementSettings } from "./audio";

/*
 * Placement test — emails, the coach's review of the speaking part, sign-up requests from the report
 * and item statistics (PLACEMENT_TEST_SPEC.md §8, §9). Framework-free.
 */

export class PlacementReviewError extends Error {}

const reportUrl = async (token: string) => (await import("@/lib/email")).appUrl(`/test-de-niveau/resultat/${token}`);

/** Emails the result to the person (once). `token`: the browser's token (in the link). */
export async function emailPlacementReport(token: string, now = new Date()): Promise<boolean> {
  const { tokenHash } = await import("./service");
  const d = await PlacementAttempt.findOne({ tokenHash: tokenHash(token) }).lean<PlacementAttemptDoc>();
  if (!d?.lead || !d.result || d.reportEmailedAt) return false;
  return sendReport(d, await reportUrl(token), now);
}

/**
 * Scheduler: the result of a test finished without coming back (the person left during the speaking
 * part). The browser's token isn't known here: a fresh access link is issued for the email.
 */
export async function emailPlacementReportById(id: string, now = new Date()): Promise<boolean> {
  const d = await PlacementAttempt.findById(id).lean<PlacementAttemptDoc>();
  if (!d?.lead || !d.result || d.reportEmailedAt) return false;
  const { randomBytes } = await import("node:crypto");
  const { tokenHash } = await import("./service");
  const token = randomBytes(24).toString("base64url");
  await PlacementAttempt.updateOne({ _id: d._id }, { $push: { altTokenHashes: { $each: [tokenHash(token)], $slice: -5 } } });
  return sendReport(d, await reportUrl(token), now);
}

async function sendReport(d: PlacementAttemptDoc, url: string, now: Date) {
  const { sendPlacementReportEmail } = await import("@/lib/email");
  const v = await buildReport(d, { partnerName: (await placementSettings()).partnerName });
  if (!v || !d.lead) return false;
  const res = await sendPlacementReportEmail(d.lead.email, {
    firstName: v.firstName,
    level: v.level,
    levelLabel: v.levelLabel,
    description: v.description,
    score: v.score,
    sections: v.sections.map((s) => ({ label: s.label, level: s.level })),
    speaking: v.speaking.level,
    priorities: v.priorities.map((p) => p.title),
    programme: v.programme.name,
    url,
    premium: v.tier === "premium",
  });
  if (res.simulated) return false;
  await PlacementAttempt.updateOne({ _id: d._id }, { $set: { reportEmailedAt: now } });
  return true;
}

/**
 * Coach review of the speaking part (§9.3): 1–4 per criterion, a comment for the person, a private
 * note, an optional programme replacing the computed one. `publish` = shown on the report + email
 * with a fresh access link (`altTokenHashes`; the person's own token stays valid).
 */
export async function reviewSpeaking(id: string, staffId: string, raw: { scores?: Record<string, unknown>; comment?: unknown; privateNote?: unknown; programme?: unknown }, publish: boolean, now = new Date()) {
  if (!Types.ObjectId.isValid(id)) throw new PlacementReviewError("Test not found.");
  const d = await PlacementAttempt.findById(id);
  if (!d?.writtenAt) throw new PlacementReviewError("Test not found.");
  const scores: CoachReview["scores"] = {};
  for (const c of SPEAKING_CRITERIA) {
    const n = Math.round(Number(raw.scores?.[c.key]));
    if (n >= 1 && n <= 4) scores[c.key] = n;
  }
  const comment = String(raw.comment ?? "").trim().slice(0, 2000);
  const programme = (Object.keys(PROGRAMMES) as ProgrammeId[]).includes(raw.programme as ProgrammeId) ? (raw.programme as ProgrammeId) : "";
  if (publish && !Object.keys(scores).length && !comment) throw new PlacementReviewError("Give at least one score or a comment before publishing.");
  const before = (d.coachReview ?? null) as CoachReview | null;
  const review: CoachReview = {
    scores,
    comment,
    privateNote: String(raw.privateNote ?? "").trim().slice(0, 2000),
    programme,
    reviewerId: staffId,
    reviewedAt: now.toISOString(),
    publishedAt: publish ? now.toISOString() : (before?.publishedAt ?? null),
  };
  d.coachReview = review;
  d.markModified("coachReview");
  if (publish) d.speakingStatus = "reviewed";
  await d.save();
  if (publish && d.lead) {
    // A fresh access link (staff never see the person's own token).
    const { randomBytes } = await import("node:crypto");
    const { tokenHash } = await import("./service");
    const token = randomBytes(24).toString("base64url");
    await PlacementAttempt.updateOne({ _id: d._id }, { $push: { altTokenHashes: { $each: [tokenHash(token)], $slice: -5 } } });
    const { sendPlacementReviewEmail } = await import("@/lib/email");
    await sendPlacementReviewEmail(d.lead.email, { firstName: d.lead.firstName, url: await reportUrl(token), programmeChanged: !!programme && programme !== (d.result as PlacementResult | null)?.programme }).catch((e) => console.error("[placement] review email", e));
  }
}

/** « Demander mon accès » on the report: a sign-up request (Admin → Requests) with the result in the message. */
export async function requestAccess(token: string, raw: { phone?: unknown; country?: unknown }) {
  const { tokenHash } = await import("./service");
  const h = tokenHash(token);
  const d = await PlacementAttempt.findOne({ $or: [{ tokenHash: h }, { altTokenHashes: h }] });
  if (!d?.lead || !d.result) throw new PlacementReviewError("Résultat introuvable.");
  if (d.requestId) return;
  const r = d.result as PlacementResult;
  const review = (d.coachReview ?? null) as CoachReview | null;
  const programme = PROGRAMMES[(review?.publishedAt && review.programme) || r.programme];
  const req = await createRequest({
    firstName: d.lead.firstName,
    lastName: d.lead.lastName || "—",
    phoneNumber: String(raw.phone ?? d.lead.phone ?? ""),
    email: d.lead.email,
    country: String(raw.country ?? ""),
    program: "essentials",
    profession: d.lead.field ?? "",
    message: `Test de niveau : ${r.overall.level} (${r.score}/100)${r.speaking ? ` · oral ${r.speaking.level}` : ""}. Programme recommandé : ${programme.name}. Priorités : ${r.priorities.map((p) => PRIORITY_TEXT[p].title).join(", ")}.`,
    consent: true,
  });
  d.requestId = req._id;
  await d.save();
  const { adminEmails, offerName } = await import("@/lib/requests");
  const { sendNewRequestEmail } = await import("@/lib/email");
  const { displayPhone } = await import("@/lib/phone");
  const { countryName } = await import("@/lib/countries");
  const to = await adminEmails();
  if (to.length)
    await sendNewRequestEmail(to, { name: `${req.firstName} ${req.lastName}`, phone: displayPhone(req.phoneE164), email: req.email ?? "", country: countryName(req.country), offer: offerName("essentials"), kind: "enroll", message: req.message ?? "" }).catch((e) => console.error("[placement] request email", e));
}

/**
 * Item statistics (§9.4): success rate, « Je ne sais pas » rate and item–total correlation (point-biserial).
 * Each item is measured on the attempts that could see it: its level version (pronunciation items: all).
 */
export async function itemStats(limit = 3000) {
  const rows = await PlacementAttempt.find({ writtenAt: { $ne: null } }).select("responses overallScore form").sort({ writtenAt: -1 }).limit(limit).lean();
  const groups: { form: Form | null; items: (Mcq | PronItem)[]; rows: typeof rows }[] = [
    ...Object.values(FORMS()).map((f) => ({ form: f, items: [...f.grammar, ...f.vocabulary, ...f.clips.flatMap((c) => c.items)], rows: rows.filter((r) => (r.form || "general") === f.id) })),
    { form: null, items: PRON, rows },
  ];
  const items = groups.flatMap(({ form, items, rows }) => {
    const totals = rows.map((r) => Number(r.overallScore) || 0);
    const mean = totals.reduce((a, b) => a + b, 0) / (totals.length || 1);
    const sd = Math.sqrt(totals.reduce((a, b) => a + (b - mean) ** 2, 0) / (totals.length || 1));
    return items.map((it) => {
      let right = 0;
      let dontKnow = 0;
      let n = 0;
      let sumRight = 0;
      rows.forEach((r, i) => {
        const resp = ((r.responses ?? {}) as Record<string, { answer?: string; correct?: boolean }>)[it.id];
        n++;
        if (resp?.answer === "dont_know") dontKnow++;
        if (resp?.correct) {
          right++;
          sumRight += totals[i];
        }
      });
      const p = n ? right / n : 0;
      // Point-biserial: (mean of those right − overall mean) / sd × √(p / (1 − p)).
      const r = n && right && right < n && sd > 0 ? ((sumRight / right - mean) / sd) * Math.sqrt(p / (1 - p)) : null;
      return { id: it.id, form: form ? form.label : "All", cefr: "cefr" in it ? it.cefr : "—", stem: "stem" in it ? it.stem : `${it.question} « ${it.script} »`, n, success: p, dontKnow: n ? dontKnow / n : 0, correlation: r === null ? null : Math.round(r * 100) / 100 };
    });
  });
  return { attempts: rows.length, items };
}
