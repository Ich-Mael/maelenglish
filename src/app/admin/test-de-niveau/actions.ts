"use server";

import { refresh } from "next/cache";
import { readCurrentUser } from "@/lib/auth/dal";
import { can } from "@/lib/admin/permissions";
import { connectDB } from "@/lib/db";
import { PlacementAdminError, generateAudio, placementSettings, removeAudio, savePlacementSettings, applyUploadedAudio } from "@/lib/placement/audio";
import { PlacementReviewError, reviewSpeaking } from "@/lib/placement/admin";
import { setAttemptStatus } from "@/lib/placement/report";
import { createPlacementRolePlay } from "@/lib/placement/service";
import { audioKeys } from "@/lib/placement/bank";

/* Admin → Placement tests (English). Every action re-checks the role. */

type Result = { ok: true } | { ok: false; error: string };

async function staff(need: "view" | "manage") {
  const me = await readCurrentUser();
  const a = me ? { id: me.id, role: me.role } : null;
  if (!me || !a || !(need === "view" ? can.viewPlacement(a) : can.managePlacement(a))) throw new PlacementAdminError("You can't do this.");
  await connectDB();
  return me;
}

async function run(need: "view" | "manage", fn: (me: { id: string }) => Promise<unknown>): Promise<Result> {
  try {
    const me = await staff(need);
    await fn(me);
    refresh();
    return { ok: true };
  } catch (e) {
    if (e instanceof PlacementAdminError || e instanceof PlacementReviewError) return { ok: false, error: e.message };
    console.error("[placement admin]", e);
    return { ok: false, error: "Something went wrong: try again." };
  }
}

export async function setPlacementStatusAction(id: string, status: string) {
  return run("view", () => setAttemptStatus(id, status));
}

export async function reviewSpeakingAction(id: string, input: { scores: Record<string, number>; comment: string; privateNote: string; programme: string }, publish: boolean) {
  return run("view", (me) => reviewSpeaking(id, me.id, input, publish));
}

export async function savePlacementSettingsAction(input: { activityId?: string; partnerName?: string; bookingUrl?: string; voices?: Record<string, { id: string; name: string }> }) {
  return run("manage", () => savePlacementSettings(input));
}

export async function createPlacementRolePlayAction(): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    const me = await staff("manage");
    const { partnerName } = await placementSettings();
    const id = await createPlacementRolePlay(me.id, partnerName);
    await savePlacementSettings({ activityId: id });
    return { ok: true, id };
  } catch (e) {
    if (e instanceof PlacementAdminError) return { ok: false, error: e.message };
    console.error("[placement admin]", e);
    return { ok: false, error: "Something went wrong: try again." };
  }
}

export async function generatePlacementAudioAction(key: string) {
  return run("manage", (me) => generateAudio(me.id, key));
}

/** Every missing (or outdated, when `all`) generated audio, one after the other. */
export async function generateMissingAudioAction(keys: string[]) {
  return run("manage", async (me) => {
    const known = new Set(audioKeys().filter((k) => !k.human).map((k) => k.key));
    for (const k of keys.filter((x) => known.has(x)).slice(0, 20)) await generateAudio(me.id, k);
  });
}

export async function setPlacementUploadAction(key: string, mediaId: string, durationS: number) {
  return run("manage", (me) => applyUploadedAudio(me.id, key, mediaId, durationS));
}

export async function removePlacementAudioAction(key: string) {
  return run("manage", () => removeAudio(key));
}
