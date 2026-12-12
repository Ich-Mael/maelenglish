import { Types } from "mongoose";
import { PlacementAttempt, type PlacementAttemptDoc } from "@/models";
import { aiServices, type Debrief, type PlacementRoadmapInput } from "@/lib/ai";
import { recordVisitorUsage } from "@/lib/ai/metering";
import type { PlacementResult } from "./scoring";
import { PRIORITY_TEXT, PROGRAMMES, PRON_LABEL, strengthText } from "./report-templates";
import { cleanRoadmap, type RoadmapPlan } from "./roadmap-types";
import { isPremium } from "./service";

/*
 * The Premium placement test's 3-month roadmap (owner decision 2026-12-12: written by the AI, edited
 * by a coach, shown to the person once published). Drafted when the result is final (`draftRoadmap`,
 * after the response; the scheduler catches up any left), by Claude — retried once, else the
 * template below. The coach edits and publishes it on Admin → Placement tests → the attempt; the
 * person is emailed a link. Framework-free (tests/placement-premium.test.ts).
 */

export class RoadmapError extends Error {}

export type StoredRoadmap = { plan: RoadmapPlan | null; source: "ai" | "template"; generatedAt: Date | null; editedBy: unknown; editedAt: Date | null; publishedAt: Date | null };

/** What the AI gets: first name, job, levels, priorities and the call — never the email or phone. */
export function roadmapInput(d: PlacementAttemptDoc): PlacementRoadmapInput | null {
  const r = d.result as PlacementResult | null;
  if (!r || !d.lead) return null;
  const debrief = d.call?.status === "debriefed" ? (d.call.debrief as Debrief) : null;
  const p = PROGRAMMES[r.programme];
  return {
    firstName: d.lead.firstName,
    field: d.lead.field ?? "",
    level: r.overall.level,
    sections: [
      { label: "Grammaire", level: r.grammar.level },
      { label: "Vocabulaire", level: r.vocabulary.level },
      { label: "Compréhension orale", level: r.listening.level },
    ],
    speaking: r.speaking?.level ?? null,
    pronunciation: r.pronunciation.indicator ? `${PRON_LABEL[r.pronunciation.indicator]}${r.pronunciation.readAloud !== null ? ` (lecture à voix haute : ${r.pronunciation.readAloud} % des mots compris)` : ""}` : null,
    priorities: r.priorities.map((id) => ({ title: PRIORITY_TEXT[id].title, why: PRIORITY_TEXT[id].why })),
    strengths: r.strengths.map(strengthText).filter(Boolean),
    callSummary: debrief?.summary ?? "",
    callCorrections: (debrief?.corrections ?? []).slice(0, 5).map((c) => `« ${c.original} » → « ${c.corrected} »`),
    selfView: r.perception === "under" ? "se sous-estime à l'oral" : r.perception === "over" ? "se surestime à l'oral" : "",
    programme: { name: p.name, goal: p.goal },
  };
}

/** Ready-written roadmap when the AI is unavailable: built from the priorities (the coach adjusts it). */
export function templateRoadmap(i: PlacementRoadmapInput): RoadmapPlan {
  const pr = i.priorities.length ? i.priorities : [{ title: "Aller plus loin", why: "" }];
  const at = (k: number) => pr[Math.min(k, pr.length - 1)].title;
  const job = i.field ? ` (${i.field})` : "";
  const week = (focus: string, tasks: string[]) => ({ focus, tasks });
  return {
    summary: `${i.firstName}, votre niveau actuel est ${i.level}. En trois mois, à raison de 20 à 30 minutes par jour, nous allons travailler vos priorités dans l'ordre et les appliquer à votre travail${job}.`,
    months: [
      {
        title: `Mois 1 · ${at(0)}`,
        goal: `Vous avez installé une routine quotidienne et progressé sur : ${at(0).toLowerCase()}.`,
        weeks: [
          week(at(0), ["Faites le point sur vos erreurs fréquentes avec votre coach.", "Chaque jour, apprenez les 2 mots du jour de votre métier dans « The Vocabulary I Need »."]),
          week(at(0), ["Écoutez un audio court par jour et répétez-le en shadowing.", "Écrivez 3 phrases sur votre travail avec les mots de la semaine."]),
          week(`${at(0)} à l'oral`, ["Faites une conversation avec Team Ish à votre niveau.", "Relisez le bilan et réutilisez les 3 phrases proposées."]),
          week("Bilan du mois", ["Faites le test de révision de vos mots.", "Refaites la conversation de la semaine 3 et comparez les scores."]),
        ],
      },
      {
        title: `Mois 2 · ${at(1)}`,
        goal: `Vous travaillez ${at(1).toLowerCase()} dans des situations de travail simulées.`,
        weeks: [
          week(at(1), ["Suivez les leçons du programme recommandé sur ce point.", "Continuez les mots du jour et leurs révisions."]),
          week(at(1), ["Deux exercices d'écoute par semaine, avec des accents variés.", "Une conversation avec Team Ish sur une situation de votre métier."]),
          week("Réunions et appels", ["Préparez 5 phrases clés pour une réunion ou un appel.", "Entraînez-vous à les dire en shadowing."]),
          week("Bilan du mois", ["Envoyez un défi oral à votre coach.", "Notez ce qui est devenu plus facile."]),
        ],
      },
      {
        title: "Mois 3 · Appliquer au travail",
        goal: "Vous utilisez votre anglais dans de vraies situations de travail avec plus d'aisance.",
        weeks: [
          week(at(2), ["Reprenez votre troisième priorité avec les exercices du programme.", "Une conversation avec Team Ish par semaine, niveau supérieur."]),
          week("Emails et comptes rendus", ["Rédigez un email professionnel par semaine et faites-le corriger.", "Réutilisez le vocabulaire de votre carnet."]),
          week("Présenter son travail", ["Préparez une présentation de 2 minutes sur votre poste.", "Enregistrez-vous et réécoutez-vous."]),
          week("Bilan final", ["Refaites le test de niveau pour mesurer vos progrès.", "Faites le point avec votre coach sur la suite."]),
        ],
      },
    ],
    dailyHabits: ["5 minutes : les mots du jour de votre métier", "10 minutes : écouter et répéter un audio (shadowing)", "5 minutes : dire à voix haute 3 phrases sur votre journée"],
    checkpoints: [
      `À la fin du mois 1, vous avez progressé sur « ${at(0)} » et vous avez révisé vos mots sans erreur.`,
      `À la fin du mois 2, vous tenez une conversation de 3 minutes avec Team Ish sur votre travail.`,
      "À la fin du mois 3, vous présentez votre poste en 2 minutes sans notes.",
    ],
    coachNote: `${i.firstName}, la régularité compte plus que la durée : un peu chaque jour vaut mieux que beaucoup une fois par semaine. Je suis fier de vous voir commencer.`,
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Drafts the roadmap of a Premium attempt once (AI, retried once, else the template). Idempotent. */
export async function draftRoadmap(id: string, opts: { force?: boolean; retryDelayMs?: number } = {}, now = new Date()): Promise<boolean> {
  if (!Types.ObjectId.isValid(id)) return false;
  const d = await PlacementAttempt.findById(id).lean<PlacementAttemptDoc>();
  if (!d || !isPremium(d) || !d.completedAt) return false;
  if (d.roadmap?.plan && !opts.force) return false;
  if (opts.force && d.roadmap?.publishedAt) throw new RoadmapError("This roadmap is already published: edit it instead.");
  const input = roadmapInput(d);
  if (!input) return false;
  let plan: RoadmapPlan | null = null;
  for (let attempt = 0; attempt < 2 && !plan; attempt++) {
    if (attempt) await sleep(opts.retryDelayMs ?? 3000);
    try {
      const r = await aiServices().feedback.placementRoadmap(input);
      plan = cleanRoadmap(r.plan);
      await recordVisitorUsage({ kind: "llm", feature: "placement_roadmap", provider: r.usage.provider, tokens: r.usage.inputTokens + r.usage.outputTokens, costMicros: r.usage.costMicros }, now).catch(() => {});
    } catch (e) {
      console.error(`[placement] roadmap attempt ${attempt + 1}`, e);
    }
  }
  const source = plan ? "ai" : "template";
  const filter = opts.force ? { _id: d._id, "roadmap.publishedAt": null } : { _id: d._id, "roadmap.plan": { $in: [null, undefined] } };
  const res = await PlacementAttempt.updateOne(filter, { $set: { roadmap: { plan: plan ?? templateRoadmap(input), source, generatedAt: now, editedBy: null, editedAt: null, publishedAt: null } } });
  return res.modifiedCount > 0;
}

/** Coach: saves the edited plan; `publish` shows it to the person and emails a link (once per publication). */
export async function saveRoadmap(id: string, staffId: string, raw: unknown, publish: boolean, now = new Date()) {
  if (!Types.ObjectId.isValid(id)) throw new RoadmapError("Test not found.");
  const d = await PlacementAttempt.findById(id);
  if (!d || !isPremium(d)) throw new RoadmapError("Only Premium tests have a roadmap.");
  const plan = cleanRoadmap(raw);
  if (!plan) throw new RoadmapError("Each of the 3 months needs at least one week with a focus or a task.");
  if (publish && !plan.summary) throw new RoadmapError("Write the summary before publishing.");
  const before = (d.roadmap ?? null) as StoredRoadmap | null;
  d.set("roadmap", { plan, source: before?.source ?? "ai", generatedAt: before?.generatedAt ?? now, editedBy: Types.ObjectId.isValid(staffId) ? new Types.ObjectId(staffId) : null, editedAt: now, publishedAt: publish ? now : (before?.publishedAt ?? null) });
  await d.save();
  if (publish && d.lead) {
    const { resumeUrl } = await import("./premium");
    const url = await resumeUrl(String(d._id), "/test-de-niveau/resultat/");
    const { sendPlacementRoadmapEmail } = await import("@/lib/email");
    await sendPlacementRoadmapEmail(d.lead.email, { firstName: d.lead.firstName, url, firstMonth: plan.months[0]?.title ?? "", update: !!before?.publishedAt }).catch((e) => console.error("[placement] roadmap email", e));
  }
}

/** Scheduler: Premium results without a roadmap (the after() draft failed or the server restarted). */
export async function draftMissingRoadmaps(now = new Date()) {
  const rows = await PlacementAttempt.find({ tier: "premium", "premium.status": "unlocked", completedAt: { $ne: null, $lt: new Date(now.getTime() - 5 * 60_000) }, $or: [{ roadmap: null }, { "roadmap.plan": null }] }).select("_id").limit(5).lean();
  for (const r of rows) await draftRoadmap(String(r._id), {}, now).catch((e) => console.error("[placement] roadmap catch-up", e));
  return rows.length;
}
