"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { actorOf, courseFor, staffOrThrow } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { AdminError, errorMessage } from "@/lib/admin/errors";
import { conversationEngine } from "@/lib/ai";
import { BookImport } from "@/models";
import * as book from "@/lib/studio/book";

/* Book import (src/lib/studio/book.ts): Studio people who can edit the target course's content. */

type State = { error?: string; success?: string } | undefined;

async function bookUser(courseId: string) {
  const me = await staffOrThrow();
  if (!can.useStudio(actorOf(me))) throw new AdminError("The Content Studio is for instructors, coaches and administrators.");
  if (!(await courseFor(me, courseId, "edit"))) throw new AdminError("You can't add content to this course.");
  return me;
}

async function importUser(importId: string) {
  const d = await BookImport.findById(importId).select("courseId").lean().catch(() => null);
  if (!d) throw new AdminError("Import not found.");
  return bookUser(String(d.courseId));
}

/** Starts an import with the chapter's pages (text extracted in the browser); the AI's plan is made in the background. */
export async function startBookImportAction(input: { courseId: string; level: string; bookTitle: string; chapterNo: number; chapterTitle: string; pages: { n: number; text: string }[] }): Promise<{ id?: string; error?: string }> {
  try {
    const me = await bookUser(String(input.courseId));
    const id = await book.startBookImport(me.id, input);
    after(() => book.runPlan(id));
    return { id };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function saveSelectionAction(_: State, form: FormData): Promise<State> {
  try {
    const id = String(form.get("importId") ?? "");
    await importUser(id);
    await book.saveSelection(id, form.getAll("keep").map(String));
    refresh();
    return { success: "Selection saved." };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** « Write the content » (or resume / retry what failed): the build runs in the background. */
export async function buildAction(_: State, form: FormData): Promise<State> {
  try {
    const id = String(form.get("importId") ?? "");
    await importUser(id);
    // The ticks on screen are saved first (staff may not have pressed « Save the selection »).
    if (form.has("selection")) await book.saveSelection(id, form.getAll("keep").map(String)).catch(() => {});
    if (!(await book.claimBuild(id))) throw new AdminError("The content is already being written.");
    after(() => book.runBuild(id));
    refresh();
    return { success: "Writing the content…" };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

export async function replanAction(_: State, form: FormData): Promise<State> {
  try {
    const id = String(form.get("importId") ?? "");
    await importUser(id);
    await book.replan(id);
    after(() => book.runPlan(id));
    refresh();
    return { success: "Making the plan again…" };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** « Write again » one part (the AI writes a new version that replaces it in its unit). */
export async function rewriteItemAction(_: State, form: FormData): Promise<State> {
  try {
    const id = String(form.get("importId") ?? "");
    await importUser(id);
    await book.rewriteItem(id, String(form.get("key") ?? ""), String(form.get("note") ?? ""));
    if (!(await book.claimBuild(id))) throw new AdminError("The content is already being written.");
    after(() => book.runBuild(id));
    refresh();
    return { success: "Writing a new version…" };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** Chapters imported before the finale existed: add a Talk with Team Ish role-play to each unit and write them. */
export async function addFinalesAction(_: State, form: FormData): Promise<State> {
  try {
    const id = String(form.get("importId") ?? "");
    await importUser(id);
    const n = await book.addFinales(id);
    if (!n) return { success: "Every unit already has its Talk with Team Ish role-play." };
    if (!(await book.claimBuild(id))) throw new AdminError("The content is already being written.");
    after(() => book.runBuild(id));
    refresh();
    return { success: `Writing ${n} Talk with Team Ish role-play${n > 1 ? "s" : ""}…` };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** « Generate the missing audio » of the chapter's listening and dictation activities. */
export async function bookAudioAction(_: State, form: FormData): Promise<State> {
  try {
    const id = String(form.get("importId") ?? "");
    const me = await importUser(id);
    const voices = await (conversationEngine()?.listVoices() ?? Promise.resolve([])).catch(() => []);
    if (!voices.length) throw new AdminError("No ElevenLabs voices: check ELEVENLABS_API_KEY.");
    const { made, left } = await book.generateBookAudio(id, me.id, voices);
    refresh();
    if (!made.length && !left.length) return { success: "Every listening and dictation activity already has its audio." };
    return left.length ? { error: `${made.length ? `Audio made for: ${made.join(", ")}. ` : ""}Choose the voices in the Studio panel for: ${left.join(" · ")}` } : { success: `Audio made for: ${made.join(", ")}.` };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

/** Deletes the import (record only, or with the module and draft activities it wrote). */
export async function deleteImportAction(_: State, form: FormData): Promise<State> {
  try {
    const id = String(form.get("importId") ?? "");
    await importUser(id);
    await book.deleteImport(id, form.get("withContent") === "1");
  } catch (e) {
    return { error: errorMessage(e) };
  }
  redirect("/admin/studio/livre");
}
