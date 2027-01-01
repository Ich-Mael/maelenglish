"use server";

import { after } from "next/server";
import { refresh } from "next/cache";
import { actorOf, staffOrThrow } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { AdminError, errorMessage } from "@/lib/admin/errors";
import * as scripts from "@/lib/studio/audio-scripts";
import type { ParsedTrack } from "@/lib/studio/script-pages";

/* Audio scripts (src/lib/studio/audio-scripts.ts): Content Studio people. */

type State = { error?: string; success?: string } | undefined;

async function studioUser() {
  const me = await staffOrThrow();
  if (!can.useStudio(actorOf(me))) throw new AdminError("The Content Studio is for instructors, coaches and administrators.");
  return me;
}

const engineOf = (form: FormData): scripts.Engine => (form.get("engine") === "lines" ? "lines" : "dialogue");

export async function importScriptsAction(input: { bookTitle: string; tracks: ParsedTrack[] }): Promise<{ id?: string; error?: string }> {
  try {
    const me = await studioUser();
    return { id: await scripts.importScripts(input, me.id) };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function saveVoicesAction(_: State, form: FormData): Promise<State> {
  try {
    await studioUser();
    const voices = form.getAll("character").map((n) => {
      const [voiceId = "", voiceName = ""] = String(form.get(`voice_${n}`) ?? "").split("|");
      return { name: String(n), voiceId, voiceName };
    });
    await scripts.saveVoices(String(form.get("scriptId") ?? ""), voices);
    refresh();
    return { success: "Voices saved." };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function saveTrackAction(_: State, form: FormData): Promise<State> {
  try {
    await studioUser();
    await scripts.saveTrackLines(String(form.get("scriptId") ?? ""), String(form.get("no") ?? ""), String(form.get("lines") ?? ""));
    refresh();
    return { success: "Script saved: generate the audio again." };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** One track, now (a dialogue takes a few seconds to half a minute). */
export async function generateTrackAction(_: State, form: FormData): Promise<State> {
  try {
    const me = await studioUser();
    const no = String(form.get("no") ?? "");
    await scripts.generateTrack(String(form.get("scriptId") ?? ""), no, me.id, engineOf(form));
    refresh();
    return { success: `Track ${no} is ready: listen to it.` };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** Every track without up-to-date audio, in the background. */
export async function generateAllAction(_: State, form: FormData): Promise<State> {
  try {
    const me = await studioUser();
    const id = String(form.get("scriptId") ?? "");
    const n = await scripts.queueTracks(id);
    if (!n) return { success: "Every track already has its audio." };
    const engine = engineOf(form);
    after(() => scripts.generateQueued(id, me.id, engine));
    refresh();
    return { success: `Generating ${n} track${n > 1 ? "s" : ""}…` };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function useTrackAction(_: State, form: FormData): Promise<State> {
  try {
    const me = await studioUser();
    const activityId = String(form.get("activityId") ?? "");
    if (!activityId) throw new AdminError("Choose the listening activity.");
    await scripts.useTrack(String(form.get("scriptId") ?? ""), String(form.get("no") ?? ""), activityId, me.id);
    refresh();
    return { success: "The activity now uses this track: check its questions' replay times in the Lab." };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}
