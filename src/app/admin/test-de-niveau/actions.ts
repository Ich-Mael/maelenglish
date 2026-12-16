"use server";

import { refresh } from "next/cache";
import { readCurrentUser } from "@/lib/auth/dal";
import { can } from "@/lib/admin/permissions";
import { connectDB } from "@/lib/db";
import { PlacementAdminError, generateAudio, placementSettings, removeAudio, savePlacementSettings, applyUploadedAudio } from "@/lib/placement/audio";
import { PlacementReviewError, reviewSpeaking } from "@/lib/placement/admin";
import { setAttemptStatus } from "@/lib/placement/report";
import { PlacementError, createPlacementRolePlay } from "@/lib/placement/service";
import { createCodes, formatCode, savePremiumPrice, sendRequestedCode, setCodeActive } from "@/lib/placement/premium";
import { sendPlacementCodeEmail } from "@/lib/email";
import { RoadmapError, draftRoadmap, saveRoadmap } from "@/lib/placement/roadmap";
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
    if (e instanceof PlacementAdminError || e instanceof PlacementReviewError || e instanceof PlacementError || e instanceof RoadmapError) return { ok: false, error: e.message };
    console.error("[placement admin]", e);
    return { ok: false, error: "Something went wrong: try again." };
  }
}

/** Premium test price (admins). */
export async function savePremiumPriceAction(price: string) {
  return run("manage", () => savePremiumPrice(price));
}

/** Access codes for the Premium test (admins): returns the new codes to copy. */
export async function createCodesAction(input: { count: number; label: string; maxUses: number; expiresAt: string }): Promise<{ ok: true; codes: string[] } | { ok: false; error: string }> {
  try {
    const me = await staff("manage");
    const codes = await createCodes(me.id, input);
    refresh();
    return { ok: true, codes };
  } catch (e) {
    if (e instanceof PlacementError) return { ok: false, error: e.message };
    console.error("[placement admin]", e);
    return { ok: false, error: "Something went wrong: try again." };
  }
}

/**
 * A Premium code request (admins): creates the person's one-use code and emails it with the link to
 * their test; returns the code and a ready WhatsApp message for the admin to send too.
 */
export async function sendRequestedCodeAction(attemptId: string): Promise<{ ok: true; code: string; emailed: boolean; whatsapp: string } | { ok: false; error: string }> {
  try {
    const me = await staff("manage");
    const r = await sendRequestedCode(attemptId, me.id);
    const code = formatCode(r.code);
    const { simulated } = await sendPlacementCodeEmail(r.lead.email, { firstName: r.lead.firstName, code, url: r.url }).catch((e) => {
      console.error("[placement admin] code email", e);
      return { simulated: true };
    });
    const text = `Bonjour ${r.lead.firstName},\n\nC'est l'équipe MaelEnglish. Voici votre code d'accès au test de niveau Premium :\n\n*${code}*\n\nOuvrez votre test avec ce lien, puis saisissez le code :\n${r.url}\n\nÀ bientôt !`;
    const phone = r.lead.phone.replace(/\D/g, "");
    refresh();
    return { ok: true, code, emailed: !simulated, whatsapp: phone ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}` : "" };
  } catch (e) {
    if (e instanceof PlacementError || e instanceof PlacementAdminError) return { ok: false, error: e.message };
    console.error("[placement admin]", e);
    return { ok: false, error: "Something went wrong: try again." };
  }
}

export async function setCodeActiveAction(id: string, active: boolean) {
  return run("manage", () => setCodeActive(id, active));
}

/** The 3-month roadmap of a Premium test: save (or publish = shown + emailed). Coaches and admins (who see the tests). */
export async function saveRoadmapAction(id: string, plan: unknown, publish: boolean) {
  return run("view", (me) => saveRoadmap(id, me.id, plan, publish));
}

/** A fresh AI draft (only before publishing). */
export async function redraftRoadmapAction(id: string) {
  return run("view", () => draftRoadmap(id, { force: true }));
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
