import * as z from "zod/v4";

/*
 * The Premium placement test's 3-month roadmap (owner decision 2026-12-12), as the AI returns it and
 * the coach edits it. French. Shared by the browser (coach editor, report) and the server.
 */
export const RoadmapSchema = z.object({
  /** 2–3 sentences: where the person is and what the 3 months will change. */
  summary: z.string(),
  months: z.array(
    z.object({
      title: z.string(),
      /** What the person can do at the end of the month (one sentence). */
      goal: z.string(),
      weeks: z.array(z.object({ focus: z.string(), tasks: z.array(z.string()) })),
    }),
  ),
  /** 10–15 minutes a day habits. */
  dailyHabits: z.array(z.string()),
  /** How to know it works: one check per month. */
  checkpoints: z.array(z.string()),
  /** A personal word from Coach Ish. */
  coachNote: z.string(),
});
export type RoadmapPlan = z.infer<typeof RoadmapSchema>;

export const ROADMAP_MONTHS = 3;
export const ROADMAP_WEEKS = 4;
export const ROADMAP_MAX_TASKS = 4;
export const ROADMAP_MAX_HABITS = 6;

const text = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const list = (v: unknown, max: number, n: number) => (Array.isArray(v) ? v.map((x) => text(x, n)).filter(Boolean).slice(0, max) : []);

/** Trims a plan (the AI's or the coach's edit) to the expected shape: 3 months × 4 weeks, short texts. Null when unusable. */
export function cleanRoadmap(raw: unknown): RoadmapPlan | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const months = (Array.isArray(r.months) ? r.months : []).slice(0, ROADMAP_MONTHS).map((m, i) => {
    const x = (m ?? {}) as Record<string, unknown>;
    const weeks = (Array.isArray(x.weeks) ? x.weeks : []).slice(0, ROADMAP_WEEKS).map((w) => {
      const y = (w ?? {}) as Record<string, unknown>;
      return { focus: text(y.focus, 160), tasks: list(y.tasks, ROADMAP_MAX_TASKS, 300) };
    });
    return { title: text(x.title, 120) || `Mois ${i + 1}`, goal: text(x.goal, 300), weeks: weeks.filter((w) => w.focus || w.tasks.length) };
  });
  const plan: RoadmapPlan = {
    summary: text(r.summary, 900),
    months,
    dailyHabits: list(r.dailyHabits, ROADMAP_MAX_HABITS, 240),
    checkpoints: list(r.checkpoints, ROADMAP_MONTHS, 300),
    coachNote: text(r.coachNote, 900),
  };
  if (plan.months.length < ROADMAP_MONTHS || plan.months.some((m) => !m.weeks.length)) return null;
  return plan;
}
