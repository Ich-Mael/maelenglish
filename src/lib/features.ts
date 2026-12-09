import { cache } from "react";
import mongoose from "mongoose";
import { AppSettings } from "@/models";
import { connectDB } from "@/lib/db";

/*
 * Feature launch switches (owner decision 2026-11-30: « we will launch them one by one »). Each
 * learner feature beyond the courses is either **not launched** (learners don't see it: no link, its
 * pages say « coming soon », its actions refuse; staff still see and use everything, to build and
 * test) or **launched** (everyone). Admins flip them on Admin → Features; stored in
 * `AppSettings.features` ({ key: "on" | "off" }); a feature never saved is not launched.
 * Courses (lessons, Lab activities, speaking challenges, final exam) are always on.
 */

export const FEATURES = [
  {
    key: "talk",
    label: "Talk with Team Ish",
    description: "AI voice role-plays on the Talk with Team Ish page (navbar link, My Learning Space card). Role-plays placed in a course unit stay playable as course activities.",
  },
  {
    key: "dictionary",
    label: "Dictionary & My Notebook",
    description: "« Tap a word » cards in the app, the Dictionary page and My Notebook.",
  },
  {
    key: "vocabulary",
    label: "The Vocabulary I Need",
    description: "Daily words for the learner's job, own sentences, spaced-review tests and Fill the gaps. Uses My Notebook: launch Dictionary & My Notebook first.",
    needs: "dictionary",
  },
  {
    key: "story",
    label: "Story Mode",
    description: "Interactive story seasons (My Learning Space card, /histoire) and seasons in the Shop.",
  },
  {
    key: "coaching",
    label: "Coaching space (learners)",
    description: "Coached learners' space (/mon-coaching), its emails and weekly summary. Coaches keep using Admin → Coaching to prepare.",
  },
  {
    key: "shop",
    label: "Shop & online payments",
    description: "The Shop page, Buy buttons (courses, Story Mode seasons, minute packs) and CinetPay payments.",
  },
  {
    key: "diagnostic",
    label: "Free diagnostic (public site)",
    description: "The public /diagnostic questionnaire and its links on the home page, the footer and the Coaching page.",
  },
  {
    key: "placement",
    label: "Placement test (public site)",
    description: "The public /test-de-niveau test (written part, then the read-aloud check and a 3-minute call with Team Ish) and its links on the site.",
  },
] as const satisfies readonly { key: string; label: string; description: string; needs?: string }[];

export type FeatureKey = (typeof FEATURES)[number]["key"];
export type FeatureStates = Record<FeatureKey, boolean>;

export const isFeatureKey = (k: string): k is FeatureKey => FEATURES.some((f) => f.key === k);

/** Pages and actions may ask before anything else touched the database (tests connect on their own). */
const ensureDb = async () => {
  if (mongoose.connection.readyState !== 1) await connectDB();
};

/** Which features are launched (cached per request in Server Components). */
export const featureStates = cache(async (): Promise<FeatureStates> => readStates());

async function readStates(): Promise<FeatureStates> {
  await ensureDb();
  const s = await AppSettings.findOne({ key: "global" }).select("features").lean();
  const saved = (s?.features ?? {}) as Record<string, unknown>;
  return Object.fromEntries(FEATURES.map((f) => [f.key, saved[f.key] === "on"])) as FeatureStates;
}

/** Launched for everyone? (public pages, emails to learners). */
export async function isLaunched(key: FeatureKey): Promise<boolean> {
  return (await featureStates())[key];
}

/** Can this person use the feature? Staff always can; others once it is launched. */
export async function canUseFeature(me: { isStaff: boolean } | null | undefined, key: FeatureKey): Promise<boolean> {
  if (me?.isStaff) return true;
  return isLaunched(key);
}

export class FeatureOffError extends Error {
  constructor() {
    super("This feature isn't open yet: it's coming soon.");
    this.name = "FeatureOffError";
  }
}

/** For server actions: throws `FeatureOffError` when the person can't use the feature yet. */
export async function assertFeature(me: { isStaff: boolean } | null | undefined, key: FeatureKey) {
  if (!(await canUseFeature(me, key))) throw new FeatureOffError();
}

export class FeatureSwitchError extends Error {}

/** Admin: launch or hide one feature (a feature needing another is launched after it, hidden before it). */
export async function setFeature(key: FeatureKey, on: boolean) {
  await ensureDb();
  const states = await readStates();
  const def = FEATURES.find((f) => f.key === key)!;
  if (on && "needs" in def && def.needs && !states[def.needs as FeatureKey]) {
    throw new FeatureSwitchError(`Launch « ${FEATURES.find((f) => f.key === def.needs)!.label} » first: ${def.label} uses it.`);
  }
  if (!on) {
    const dependant = FEATURES.find((f) => "needs" in f && f.needs === key && states[f.key]);
    if (dependant) throw new FeatureSwitchError(`Hide « ${dependant.label} » first: it uses ${def.label}.`);
  }
  await AppSettings.updateOne({ key: "global" }, { $set: { [`features.${key}`]: on ? "on" : "off" } }, { upsert: true });
}

const PATH_FEATURE: [string, FeatureKey][] = [
  ["/partenaire", "talk"],
  ["/histoire", "story"],
  ["/vocabulaire", "vocabulary"],
  ["/carnet", "dictionary"],
  ["/dictionnaire", "dictionary"],
  ["/mon-coaching", "coaching"],
  ["/boutique", "shop"],
  ["/paiement", "shop"],
  ["/diagnostic", "diagnostic"],
  ["/test-de-niveau", "placement"],
];

/** The feature a link leads to (null = always open: courses, challenges, progress, account…). */
export function featureOfPath(href: string): FeatureKey | null {
  const path = href.split(/[?#]/)[0];
  return PATH_FEATURE.find(([p]) => path === p || path.startsWith(`${p}/`))?.[1] ?? null;
}

/** Can a link be shown? Staff always; others when its feature is launched. */
export function linkOpen(states: FeatureStates, isStaff: boolean, href: string): boolean {
  const f = featureOfPath(href);
  return !f || isStaff || states[f];
}
