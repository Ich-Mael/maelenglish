"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { actorOf, staffOrThrow } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { AdminError, errorMessage } from "@/lib/admin/errors";
import * as studio from "@/lib/studio/service";
import { SETTINGS, type Setting } from "@/lib/studio/charter";

type State = { error?: string; success?: string } | undefined;
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const fail = (e: unknown): State => ({ error: errorMessage(e) });

async function studioUser() {
  const me = await staffOrThrow();
  if (!can.useStudio(actorOf(me))) throw new AdminError("The Content Studio is for instructors, coaches and administrators.");
  return me;
}

/** « Generate »: an AI draft in the Lab, checked; opens it. */
export async function generateAction(_: State, form: FormData): Promise<State> {
  let id: string;
  try {
    const me = await studioUser();
    const keys = ["type", "count", "level", "theme", "topic", "sector", "setting", "country", "city", "variety", "characters", "difficulty"] as const;
    ({ activityId: id } = await studio.generateActivity(me.id, Object.fromEntries(keys.map((k) => [k, str(form, k)]))));
  } catch (e) {
    return fail(e);
  }
  redirect(`/admin/labo/${id}#studio`);
}

const lines = (f: FormData, k: string) => str(f, k).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** Saves the context charter as a new version (admins). */
export async function saveCharterAction(_: State, form: FormData): Promise<State> {
  try {
    const me = await staffOrThrow();
    if (!can.manageStudio(actorOf(me))) throw new AdminError("Only administrators edit the charter.");
    const v = await studio.saveCharter(
      {
        settingTargets: Object.fromEntries(SETTINGS.map((s: Setting) => [s, Number(str(form, `target_${s}`)) || 0])),
        countries: str(form, "countries").split(/[\s,]+/),
        cities: { local: lines(form, "cities_local"), regional: lines(form, "cities_regional"), abroad: lines(form, "cities_abroad") },
        transport: { allowedLocal: lines(form, "transport_local"), abroadOnly: lines(form, "transport_abroad") },
        food: lines(form, "food"),
        drinks: lines(form, "drinks"),
        currencies: { local: str(form, "currency_local"), abroad: str(form, "currency_abroad").split(/[\s,]+/) },
        sectors: lines(form, "sectors"),
        situations: lines(form, "situations"),
        localNames: str(form, "localNames").split(/[\n,]+/),
        dailyLife: lines(form, "dailyLife"),
        forbidden: lines(form, "forbidden"),
        notLocalWords: str(form, "notLocalWords").split(/[\n,]+/),
        guidelines: str(form, "guidelines"),
      },
      me.id,
    );
    refresh();
    return { success: `Saved: the charter is now version ${v}. The next generations use it.` };
  } catch (e) {
    return fail(e);
  }
}

async function withActivity(form: FormData, run: (activityId: string, actorId: string) => Promise<string | void>): Promise<State> {
  try {
    const me = await studioUser();
    const msg = await run(str(form, "activityId"), me.id);
    refresh();
    return { success: msg || "Done." };
  } catch (e) {
    return fail(e);
  }
}

export const recheckAction = async (_: State, form: FormData) => withActivity(form, async (id, me) => {
    await studio.recheck(id, me);
    return "Checks done.";
  });
export const ignoreAction = async (_: State, form: FormData) => withActivity(form, (id, me) => studio.ignoreIssue(id, str(form, "issueId"), me, str(form, "undo") === "1").then(() => "Saved."));
export const applyFixAction = async (_: State, form: FormData) => withActivity(form, (id, me) => studio.applyFix(id, str(form, "issueId"), me).then((r) => `Replaced (${r.replaced}×). Run the checks again when you're done editing.`));
export const saveContextAction = async (_: State, form: FormData) =>
  withActivity(form, (id) => studio.saveContext(id, { setting: str(form, "setting"), country: str(form, "country"), city: str(form, "city"), variety: str(form, "variety"), topic: str(form, "topic") }).then(() => "Context saved."));
export const saveScriptAction = async (_: State, form: FormData) => withActivity(form, (id, me) => studio.saveScript(id, str(form, "script"), me).then(() => "Script saved. Generate the audio again so it matches."));
export const saveSpeakersAction = async (_: State, form: FormData) =>
  withActivity(form, (id) =>
    studio
      .saveSpeakers(
        id,
        form.getAll("speaker").map((n) => {
          const name = String(n);
          const [voiceId, voiceName] = str(form, `voice_${name}`).split("|");
          return { name, accent: str(form, `accent_${name}`), voiceId: voiceId ?? "", voiceName: voiceName ?? "" };
        }),
      )
      .then(() => "Voices saved."),
  );
export const generateAudioAction = async (_: State, form: FormData) => withActivity(form, (id, me) => studio.generateStudioAudio(id, me).then(() => "Audio generated: listen to it in the editor above."));

export const reviseAction = async (_: State, form: FormData) =>
  withActivity(form, (id, me) => studio.reviseActivity(id, me, { target: str(form, "target"), action: str(form, "action"), text: str(form, "text") }).then(() => "Done: the activity above is updated and checked again. « History » puts it back if you prefer the previous one."));
export const restoreAction = async (_: State, form: FormData) => withActivity(form, (id, me) => studio.restoreSnapshot(id, str(form, "snapshotId"), me).then(() => "Restored. Run the checks again if needed."));

/** « Create a variant »: a new draft from this activity; opens it. */
export async function variantAction(_: State, form: FormData): Promise<State> {
  let id: string;
  try {
    const me = await studioUser();
    ({ activityId: id } = await studio.createVariant(str(form, "activityId"), me.id, Object.fromEntries(["setting", "country", "city", "variety", "level", "difficulty", "text"].map((k) => [k, str(form, k)]))));
  } catch (e) {
    return fail(e);
  }
  redirect(`/admin/labo/${id}#studio`);
}

/** « Series »: several activities at once; shows them on the Studio home. */
export async function seriesAction(_: State, form: FormData): Promise<State> {
  let target: string;
  try {
    const me = await studioUser();
    const keys = ["count", "level", "theme", "topic", "sector", "setting", "country", "city", "variety", "characters", "difficulty"] as const;
    const parts = form.getAll("part").map((t) => ({ type: String(t), count: str(form, `count_${t}`) }));
    const r = await studio.generateSeries(me.id, { ...Object.fromEntries(keys.map((k) => [k, str(form, k)])), parts });
    target = `/admin/studio?series=${r.seriesId}${r.failed.length ? `&failed=${encodeURIComponent(r.failed.join(" · ").slice(0, 500))}` : ""}`;
  } catch (e) {
    return fail(e);
  }
  redirect(target);
}
