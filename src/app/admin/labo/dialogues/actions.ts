"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { actorOf, staffOrThrow } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { AdminError, errorMessage } from "@/lib/admin/errors";
import * as dialogues from "@/lib/studio/dialogues";

/* Lab dialogues (src/lib/studio/dialogues.ts): Lab people; the AI writer also needs the Content Studio. */

type State = { error?: string; success?: string } | undefined;
const str = (form: FormData, k: string) => String(form.get(k) ?? "");

async function labUser(studio = false) {
  const me = await staffOrThrow();
  const a = actorOf(me);
  if (!can.useLab(a) || (studio && !can.useStudio(a))) throw new AdminError("The Lab is for instructors, coaches and administrators.");
  return me;
}

export async function writeDialogueAction(_: State, form: FormData): Promise<State> {
  let id: string;
  try {
    const me = await labUser(true);
    id = await dialogues.writeDialogue(
      { topic: str(form, "topic"), level: str(form, "level"), speakers: str(form, "speakers"), turns: str(form, "turns"), setting: str(form, "setting"), country: str(form, "country"), city: str(form, "city"), variety: str(form, "variety"), characters: str(form, "characters") },
      me.id,
    );
  } catch (e) {
    return { error: errorMessage(e) };
  }
  redirect(`/admin/labo/dialogues/${id}`);
}

export async function createDialogueAction(_: State, form: FormData): Promise<State> {
  let id: string;
  try {
    const me = await labUser();
    id = await dialogues.createDialogue({ title: str(form, "title"), level: str(form, "level"), situation: str(form, "situation"), lines: str(form, "lines") }, me.id);
  } catch (e) {
    return { error: errorMessage(e) };
  }
  redirect(`/admin/labo/dialogues/${id}`);
}

export async function saveDialogueAction(_: State, form: FormData): Promise<State> {
  try {
    const me = await labUser();
    await dialogues.saveDialogue(str(form, "dialogueId"), { title: str(form, "title"), level: str(form, "level"), situation: str(form, "situation"), lines: str(form, "lines") }, me.id);
    refresh();
    return { success: "Dialogue saved." };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function saveSpeakersAction(_: State, form: FormData): Promise<State> {
  try {
    await labUser();
    const speakers = form.getAll("speaker").map((n) => {
      const [voiceId = "", voiceName = ""] = str(form, `voice_${n}`).split("|");
      return { name: String(n), accent: str(form, `accent_${n}`), voiceId, voiceName };
    });
    await dialogues.saveSpeakers(str(form, "dialogueId"), speakers);
    refresh();
    return { success: "Voices saved." };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function generateDialogueAction(_: State, form: FormData): Promise<State> {
  try {
    const me = await labUser();
    await dialogues.generateDialogueAudio(str(form, "dialogueId"), me.id, str(form, "engine") === "lines" ? "lines" : "dialogue");
    refresh();
    return { success: "The audio is ready: listen to it." };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function useDialogueAction(_: State, form: FormData): Promise<State> {
  try {
    const me = await labUser();
    const activityId = str(form, "activityId");
    if (!activityId) throw new AdminError("Choose the listening activity.");
    await dialogues.useInListening(str(form, "dialogueId"), activityId, me.id);
    refresh();
    return { success: "The activity now uses this dialogue: check its questions' replay times in the Lab." };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function newListeningAction(_: State, form: FormData): Promise<State> {
  let id: string;
  try {
    const me = await labUser();
    id = await dialogues.newListening(str(form, "dialogueId"), me.id);
  } catch (e) {
    return { error: errorMessage(e) };
  }
  redirect(`/admin/labo/${id}`);
}

export async function deleteDialogueAction(_: State, form: FormData): Promise<State> {
  try {
    await labUser();
    await dialogues.deleteDialogue(str(form, "dialogueId"));
  } catch (e) {
    return { error: errorMessage(e) };
  }
  redirect("/admin/labo/dialogues");
}
