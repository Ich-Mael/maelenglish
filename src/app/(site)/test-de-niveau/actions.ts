"use server";

import { after } from "next/server";
import { connectDB } from "@/lib/db";
import { clientIp } from "@/lib/auth/session";
import { hitRateLimit } from "@/lib/auth/service";
import { readCurrentUser } from "@/lib/auth/dal";
import { canUseFeature } from "@/lib/features";
import { placementReady, placementSettings } from "@/lib/placement/audio";
import { buildReport, type PlacementReportView } from "@/lib/placement/report";
import { emailPlacementReport, requestAccess, PlacementReviewError } from "@/lib/placement/admin";
import { RequestError } from "@/lib/requests";
import {
  PlacementError,
  attemptByToken,
  attemptState,
  callAvailability,
  countTabSwitch,
  diagnosticLead,
  finalize,
  finishCall,
  saveAnswer,
  saveReadAloud,
  saveSelfAssessment,
  startAttempt,
  startCall,
  startUnit,
  submitLead,
  submitUnit,
  type AttemptState,
  type LeadInput,
} from "@/lib/placement/service";

/* Public placement test (PLACEMENT_TEST_SPEC.md): no account needed; the browser keeps a random token. */

const CLOSED = "Le test de niveau n'est pas encore ouvert : revenez bientôt.";
const open = async () => canUseFeature(await readCurrentUser(), "placement");
type Fail = { ok: false; error: string; field?: string };

async function guard<T>(fn: () => Promise<T>): Promise<T | Fail> {
  try {
    await connectDB();
    if (!(await open())) return { ok: false, error: CLOSED };
    return await fn();
  } catch (e) {
    if (e instanceof PlacementError) return { ok: false, error: e.message, field: e.field };
    if (e instanceof RequestError) return { ok: false, error: e.message, field: e.field };
    if (e instanceof PlacementReviewError) return { ok: false, error: e.message };
    console.error("[placement]", e);
    return { ok: false, error: "Une erreur est survenue : réessayez dans un instant." };
  }
}

export async function startPlacementAction(utm: { source?: string; medium?: string; campaign?: string }): Promise<{ ok: true; token: string; state: AttemptState } | Fail> {
  return guard(async () => {
    if (!(await placementReady()).ready) return { ok: false as const, error: CLOSED };
    const rl = await hitRateLimit(`placement-start:${await clientIp()}`, 15, 3600_000);
    if (!rl.allowed) return { ok: false as const, error: "Trop de tests commencés : réessayez dans une heure." };
    const { token } = await startAttempt(utm);
    return { ok: true as const, token, state: await attemptState(token) };
  });
}

export async function loadPlacementAction(token: string): Promise<{ ok: true; state: AttemptState } | Fail> {
  return guard(async () => ({ ok: true as const, state: await attemptState(token) }));
}

export async function selfAssessmentAction(token: string, sa: { sa1?: string; sa2?: number; sa3?: number }): Promise<{ ok: true } | Fail> {
  return guard(async () => {
    await saveSelfAssessment(token, sa);
    return { ok: true as const };
  });
}

export async function startUnitAction(token: string, unit: string): Promise<{ ok: true; deadlineAt: number; serverNow: number } | Fail> {
  return guard(async () => ({ ok: true as const, ...(await startUnit(token, unit)) }));
}

export async function answerAction(token: string, itemId: string, answer: string, meta: { ms?: number; plays?: number }): Promise<{ ok: true } | { ok: false; error: string; late?: boolean }> {
  return guard(() => saveAnswer(token, itemId, answer, meta));
}

export async function submitUnitAction(token: string, unit: string): Promise<{ ok: true } | Fail> {
  return guard(async () => {
    await submitUnit(token, unit);
    return { ok: true as const };
  });
}

export async function tabSwitchAction(token: string): Promise<void> {
  await guard(() => countTabSwitch(token));
}

export async function prefillAction(diagnosticToken: string) {
  const r = await guard(async () => {
    const l = await diagnosticLead(diagnosticToken);
    return l ? { ok: true as const, lead: { firstName: l.firstName, lastName: l.lastName, field: l.field, email: l.email, phone: l.phone } } : { ok: false as const, error: "" };
  });
  return r.ok ? r.lead : null;
}

export async function leadAction(token: string, lead: LeadInput, diagnosticToken?: string): Promise<{ ok: true; firstName: string; overall: string; call: { available: boolean; reason: string; partnerName: string } } | Fail> {
  return guard(async () => {
    const rl = await hitRateLimit(`placement-lead:${await clientIp()}`, 10, 3600_000);
    if (!rl.allowed) return { ok: false as const, error: "Trop de résultats demandés : réessayez dans une heure." };
    const all = await hitRateLimit("placement-lead:all", 150, 3600_000);
    if (!all.allowed) return { ok: false as const, error: "Le test est très demandé en ce moment : réessayez dans une heure." };
    const r = await submitLead(token, lead, { diagnosticToken });
    const c = await callAvailability(token);
    return { ok: true as const, ...r, call: { available: c.available, reason: c.reason, partnerName: c.partnerName } };
  });
}

export async function callStatusAction(token: string): Promise<{ available: boolean; reason: string; partnerName: string } | null> {
  const r = await guard(async () => {
    const c = await callAvailability(token);
    return { ok: true as const, call: { available: c.available, reason: c.reason, partnerName: c.partnerName } };
  });
  return r.ok ? r.call : null;
}

export async function readAloudAction(token: string, heard: string[]): Promise<{ ok: true; percent: number; sentences: { percent: number; words: { word: string; heard: boolean }[] }[] } | Fail> {
  return guard(async () => ({ ok: true as const, ...(await saveReadAloud(token, heard)) }));
}

export async function startCallAction(token: string): Promise<{ ok: true; signedUrl: string; limitS: number; partnerName: string } | Fail> {
  return guard(async () => {
    const me = await readCurrentUser();
    return { ok: true as const, ...(await startCall(token, { ip: await clientIp(), staff: !!me?.isStaff })) };
  });
}

export async function finishCallAction(token: string): Promise<{ ok: true; status: string; note: string } | Fail> {
  return guard(async () => ({ ok: true as const, ...(await finishCall(token)) }));
}

async function report(token: string): Promise<PlacementReportView | null> {
  const d = await attemptByToken(token);
  return d ? buildReport(d, await placementSettings()) : null;
}

export async function finalizeAction(token: string): Promise<{ ok: true; report: PlacementReportView } | Fail> {
  return guard(async () => {
    const { isNew } = await finalize(token);
    const r = await report(token);
    if (!r) return { ok: false as const, error: "Résultat introuvable." };
    // The result is also emailed, after the response (never delays the screen).
    if (isNew) after(() => emailPlacementReport(token).then(() => undefined).catch((e) => console.error("[placement] report email", e)));
    return { ok: true as const, report: r };
  });
}

/** The stored report (page reloaded, emailed link) — not gated: a sent link keeps working. */
export async function getReportAction(token: string): Promise<PlacementReportView | null> {
  await connectDB();
  const d = await attemptByToken(token);
  if (!d?.completedAt) return null;
  return buildReport(d, await placementSettings());
}

export async function requestAccessAction(token: string, input: { phone: string; country: string }): Promise<{ ok: true } | Fail> {
  try {
    await connectDB();
    const rl = await hitRateLimit(`signup:ip:${await clientIp()}`, 5, 3600_000);
    if (!rl.allowed) return { ok: false, error: "Trop de demandes : réessayez dans une heure." };
    await requestAccess(token, input);
    return { ok: true };
  } catch (e) {
    if (e instanceof RequestError) return { ok: false, error: e.message, field: e.field };
    if (e instanceof PlacementReviewError) return { ok: false, error: e.message };
    console.error("[placement] request", e);
    return { ok: false, error: "Une erreur est survenue : réessayez dans un instant." };
  }
}
