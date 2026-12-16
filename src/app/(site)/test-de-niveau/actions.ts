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
import { premiumCheckout, premiumOffer, redeemCode, requestCode, staffUnlock, startPremium } from "@/lib/placement/premium";
import { adminEmails } from "@/lib/requests";
import { displayPhone } from "@/lib/phone";
import { draftRoadmap } from "@/lib/placement/roadmap";
import { isFormId, type FormId } from "@/lib/placement/bank";
import { appUrl, sendPlacementCodeRequestEmail } from "@/lib/email";
import { Payment, PlacementAttempt } from "@/models";
import { confirmPayment } from "@/lib/payments/service";
import { sendReceipt } from "@/lib/payments/notify";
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
  attemptByToken as attemptDoc,
  saveAnswer,
  saveReadAloud,
  saveRepeat,
  saveSelfAssessment,
  startAttempt,
  startFree,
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

/** The level version chosen, if its audio is ready (else the general test). */
const readyForm = (ready: FormId[], form?: string): FormId => (isFormId(form) && ready.includes(form) ? form : "general");

/** Listen and repeat (every test): what the browser heard for each sentence; `[]` = skipped. */
export async function repeatAction(token: string, heard: string[]): Promise<{ ok: true; percent: number | null; sentences: { percent: number; words: { word: string; heard: boolean }[] }[] } | Fail> {
  return guard(async () => ({ ok: true as const, ...(await saveRepeat(token, heard)) }));
}

/** The free test starts with the person's details (`lead`, owner decision 2026-12-15); without them = an older-style start (details asked at the end). */
export async function startPlacementAction(utm: { source?: string; medium?: string; campaign?: string }, lead?: LeadInput, diagnosticToken?: string, form?: string): Promise<{ ok: true; token: string; state: AttemptState } | Fail> {
  return guard(async () => {
    const ready = await placementReady();
    if (!ready.ready) return { ok: false as const, error: CLOSED };
    const rl = await hitRateLimit(`placement-start:${await clientIp()}`, 15, 3600_000);
    if (!rl.allowed) return { ok: false as const, error: "Trop de tests commencés : réessayez dans une heure." };
    const { token } = lead ? await startFree(lead, utm, diagnosticToken, undefined, readyForm(ready.forms, form)) : await startAttempt(utm);
    return { ok: true as const, token, state: await attemptState(token) };
  });
}

/**
 * Premium (owner decision 2026-12-12): the lead first, then « pay » (CinetPay as a guest → its URL),
 * « code » (an access code from the team) or « staff » (signed-in staff trying it). `token`: a
 * pending Premium attempt on this device, reused.
 */
export async function startPremiumAction(
  lead: LeadInput,
  how: { mode: "pay" | "code" | "staff" | "request"; code?: string; token?: string; form?: string; utm?: { source?: string; medium?: string; campaign?: string } },
): Promise<{ ok: true; token: string; state?: AttemptState; payUrl?: string } | Fail> {
  return guard(async () => {
    const ready = await placementReady();
    if (!ready.ready) return { ok: false as const, error: CLOSED };
    const ip = await clientIp();
    const rl = await hitRateLimit(`placement-premium:${ip}`, 10, 3600_000);
    if (!rl.allowed) return { ok: false as const, error: "Trop d'essais : réessayez dans une heure." };
    const me = how.mode === "staff" ? await readCurrentUser() : null;
    if (how.mode === "staff" && !me?.isStaff) return { ok: false as const, error: "Réservé à l'équipe." };
    const { token } = await startPremium(lead, { utm: how.utm, reuseToken: how.token, form: readyForm(ready.forms, how.form) });
    if (how.mode === "code") await redeemCode(token, how.code);
    else if (how.mode === "staff") await staffUnlock(token);
    else if (how.mode === "request") {
      const err = await askForCode(token);
      if (err) return { ok: false as const, error: err };
    }
    else {
      const r = await premiumCheckout(token, {
        notifyUrl: appUrl("/api/payments/notify"),
        returnUrl: (tx) => appUrl(`/api/payments/return?tx=${tx}`),
        simulationPath: (tx) => `/test-de-niveau/paiement/simulation/${tx}`,
      });
      return { ok: true as const, token, payUrl: r.paymentUrl };
    }
    return { ok: true as const, token, state: await attemptState(token) };
  });
}

/**
 * No online payment yet (owner decision 2026-12-15): the person asks the team for a code; the admins
 * are emailed (after the response) with a link to send it. Returns an error message, or null.
 */
async function askForCode(token: string): Promise<string | null> {
  const all = await hitRateLimit("placement-code-request:all", 60, 3600_000);
  if (!all.allowed) return "Trop de demandes en ce moment : réessayez dans une heure ou écrivez-nous sur WhatsApp.";
  const r = await requestCode(token);
  if (r.notify) after(() => notifyCodeRequest(r.attemptId));
  return null;
}

async function notifyCodeRequest(attemptId: string) {
  try {
    const d = await PlacementAttempt.findById(attemptId).select("lead").lean();
    const to = await adminEmails();
    if (!d?.lead || !to.length) return;
    const l = d.lead;
    await sendPlacementCodeRequestEmail(to, { name: `${l.firstName} ${l.lastName ?? ""}`.trim(), email: l.email, phone: l.phone ? displayPhone(l.phone) : "", field: l.field ?? "", url: appUrl(`/admin/test-de-niveau/${attemptId}`) });
  } catch (e) {
    console.error("[placement] code request email", e); // the request is saved anyway
  }
}

/** A pending Premium attempt: try again to pay, enter a code, or ask for one. */
export async function unlockPremiumAction(token: string, how: { mode: "pay" | "code" | "request"; code?: string }): Promise<{ ok: true; state?: AttemptState; payUrl?: string } | Fail> {
  return guard(async () => {
    const rl = await hitRateLimit(`placement-premium:${await clientIp()}`, 10, 3600_000);
    if (!rl.allowed) return { ok: false as const, error: "Trop d'essais : réessayez dans une heure." };
    if (how.mode === "code") {
      await redeemCode(token, how.code);
      return { ok: true as const, state: await attemptState(token) };
    }
    if (how.mode === "request") {
      const err = await askForCode(token);
      if (err) return { ok: false as const, error: err };
      return { ok: true as const, state: await attemptState(token) };
    }
    const r = await premiumCheckout(token, {
      notifyUrl: appUrl("/api/payments/notify"),
      returnUrl: (tx) => appUrl(`/api/payments/return?tx=${tx}`),
      simulationPath: (tx) => `/test-de-niveau/paiement/simulation/${tx}`,
    });
    return { ok: true as const, payUrl: r.paymentUrl };
  });
}

/** The public payment page: the status of a Premium test payment (re-checked with the provider while pending). Not gated: a paid visitor must get through. */
export async function placementPaymentStatusAction(tx: string): Promise<{ status: string } | null> {
  await connectDB();
  const id = String(tx).slice(0, 64);
  if (!(await Payment.exists({ transactionId: id, kind: "placement" }))) return null;
  const r = await confirmPayment(id).catch(() => null);
  if (!r) return null;
  if (r.fulfilledNow) after(() => sendReceipt(r.payment));
  return { status: r.payment.status };
}

/** Development only: the simulated checkout's « Pay » / « Refuse » for a Premium test. */
export async function simulatePlacementPaymentAction(tx: string, outcome: "paid" | "failed") {
  if (process.env.NODE_ENV === "production") return { ok: false };
  await connectDB();
  await Payment.updateOne({ transactionId: String(tx), kind: "placement", provider: "simulation", status: "pending" }, { $set: { simStatus: outcome === "paid" ? "paid" : "failed" } });
  return { ok: true };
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
  return guard(async () => ({ ok: true as const, ...(await startCall(token)) }));
}

export async function finishCallAction(token: string): Promise<{ ok: true; status: string; note: string } | Fail> {
  return guard(async () => ({ ok: true as const, ...(await finishCall(token)) }));
}

async function report(token: string): Promise<PlacementReportView | null> {
  const d = await attemptByToken(token);
  return d ? buildReport(d, { ...(await placementSettings()), premiumPrice: (await premiumOffer()).priceFcfa }) : null;
}

export async function finalizeAction(token: string): Promise<{ ok: true; report: PlacementReportView } | Fail> {
  return guard(async () => {
    const { isNew } = await finalize(token);
    const r = await report(token);
    if (!r) return { ok: false as const, error: "Résultat introuvable." };
    // The result is also emailed, after the response (never delays the screen).
    if (isNew) after(() => emailPlacementReport(token).then(() => undefined).catch((e) => console.error("[placement] report email", e)));
    // Premium: the coach's 3-month roadmap starts as an AI draft.
    const doc = await attemptDoc(token);
    if (doc?.tier === "premium") after(() => draftRoadmap(String(doc._id)).then(() => undefined).catch((e) => console.error("[placement] roadmap", e)));
    return { ok: true as const, report: r };
  });
}

/** The stored report (page reloaded, emailed link) — not gated: a sent link keeps working. */
export async function getReportAction(token: string): Promise<PlacementReportView | null> {
  await connectDB();
  const d = await attemptByToken(token);
  if (!d?.completedAt) return null;
  return buildReport(d, { ...(await placementSettings()), premiumPrice: (await premiumOffer()).priceFcfa });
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
