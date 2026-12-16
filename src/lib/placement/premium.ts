import { randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { AppSettings, PlacementAttempt, PlacementCode, type PlacementCodeDoc } from "@/models";
import { PaymentError, paymentProvider, startGuestCheckout } from "@/lib/payments/service";
import type { FormId } from "./bank";
import { PlacementError, byToken, cleanLead, isPremium, startAttempt, tokenHash, type LeadInput } from "./service";

/*
 * The Premium placement test (owner decision 2026-12-12). The free test gives the level and score;
 * Premium adds the read-aloud check, the call with Team Ish, the detailed feedback and a 3-month
 * roadmap reviewed by a coach. The person chooses before starting: the lead is taken first, then
 * the attempt opens once paid online as a guest (CinetPay, `startGuestCheckout`) or unlocked with
 * an access code handed out by the team (or by staff, to try it). Framework-free
 * (tests/placement-premium.test.ts).
 */

export const DEFAULT_PREMIUM_PRICE = 5000;
const LABEL = "Test de niveau Premium";

export type PremiumOffer = { priceFcfa: number; online: boolean };

/** The price (settings) and whether it can be paid online now. */
export async function premiumOffer(): Promise<PremiumOffer> {
  const s = await AppSettings.findOne({ key: "global" }).select("placement.premiumPriceFcfa").lean();
  const raw = s?.placement?.premiumPriceFcfa;
  const priceFcfa = typeof raw === "number" && raw >= 0 ? raw : DEFAULT_PREMIUM_PRICE;
  return { priceFcfa, online: priceFcfa >= 100 && !!paymentProvider() };
}

/** Admin: the price in FCFA (rounded to 5 for CinetPay; 0 = access codes only). */
export async function savePremiumPrice(raw: unknown) {
  const n = Math.round(Number(String(raw ?? "").replace(/[\s  ]/g, "")) / 5) * 5;
  if (!Number.isFinite(n) || n < 0 || (n > 0 && n < 100) || n > 1_000_000) throw new PlacementError("Enter a price between 100 and 1,000,000 FCFA (0 = codes only).");
  await AppSettings.updateOne({ key: "global" }, { $set: { "placement.premiumPriceFcfa": n } }, { upsert: true });
}

/**
 * Creates the Premium attempt with its lead (still locked). `reuseToken`: a pending Premium attempt
 * on this device (the person comes back to pay or to enter a code) — kept, with the new details.
 */
export async function startPremium(lead: LeadInput, opts: { utm?: { source?: string; medium?: string; campaign?: string }; reuseToken?: string; form?: FormId } = {}, now = new Date()) {
  const l = cleanLead(lead);
  if (opts.reuseToken) {
    const d = await byToken(opts.reuseToken).catch(() => null);
    if (d && d.tier === "premium" && !isPremium(d) && !Object.keys(d.units ?? {}).length) {
      d.lead = { ...l, createdAt: now };
      if (opts.form) d.form = opts.form;
      await d.save();
      return { token: opts.reuseToken, id: String(d._id) };
    }
  }
  const { priceFcfa } = await premiumOffer();
  return startAttempt(opts.utm ?? {}, { lead: l, priceFcfa, form: opts.form }, now);
}

/** Online payment of a pending Premium attempt: the checkout URL (the attempt opens when the payment is confirmed). */
export async function premiumCheckout(token: string, urls: { notifyUrl: string; returnUrl: (tx: string) => string; simulationPath?: (tx: string) => string }, now = new Date()) {
  const d = await byToken(token);
  if (d.tier !== "premium" || !d.lead) throw new PlacementError("Choisissez d'abord le test Premium.");
  if (isPremium(d)) throw new PlacementError("Votre test Premium est déjà ouvert.");
  const offer = await premiumOffer();
  if (!offer.online) throw new PlacementError("Le paiement en ligne n'est pas disponible pour le moment : utilisez un code d'accès, ou écrivez-nous sur WhatsApp.");
  try {
    return await startGuestCheckout(
      { kind: "placement", itemId: String(d._id), label: LABEL, amount: offer.priceFcfa, guest: { name: d.lead.firstName, surname: d.lead.lastName ?? "", email: d.lead.email, phone: d.lead.phone ?? "" } },
      urls,
      now,
    );
  } catch (e) {
    if (e instanceof PaymentError) throw new PlacementError(e.message);
    throw e;
  }
}

export const normalizeCode = (raw: unknown) =>
  String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 24);

/** Opens a pending Premium attempt with an access code (one use; refused when used up, expired or off). */
export async function redeemCode(token: string, raw: unknown, now = new Date()) {
  const d = await byToken(token);
  if (d.tier !== "premium") throw new PlacementError("Choisissez d'abord le test Premium.");
  if (isPremium(d)) return;
  const code = normalizeCode(raw);
  if (code.length < 6) throw new PlacementError("Code d'accès invalide.", "code");
  // Atomic: two people can't take the last use of a code.
  const c = await PlacementCode.findOneAndUpdate(
    { code, active: true, $expr: { $lt: ["$uses", "$maxUses"] }, $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
    { $inc: { uses: 1 }, $push: { attemptIds: d._id } },
    { returnDocument: "after" },
  ).lean();
  if (!c) throw new PlacementError("Ce code n'est pas valable (déjà utilisé, expiré ou inconnu).", "code");
  await PlacementAttempt.updateOne({ _id: d._id }, { $set: { "premium.status": "unlocked", "premium.via": "code", "premium.code": code, "premium.priceFcfa": 0, "premium.unlockedAt": now } });
}

/** Staff trying the Premium test: opened without paying (marked « staff »). */
export async function staffUnlock(token: string, now = new Date()) {
  const d = await byToken(token);
  if (d.tier !== "premium") throw new PlacementError("Choisissez d'abord le test Premium.");
  if (isPremium(d)) return;
  await PlacementAttempt.updateOne({ _id: d._id }, { $set: { "premium.status": "unlocked", "premium.via": "staff", "premium.priceFcfa": 0, "premium.unlockedAt": now } });
}

/** A fresh link that reopens the attempt (receipt, roadmap emails): the person's own token stays valid. */
export async function resumeUrl(attemptId: string, path = "/test-de-niveau/passer?reprendre=") {
  const token = randomBytes(24).toString("base64url");
  await PlacementAttempt.updateOne({ _id: attemptId }, { $push: { altTokenHashes: { $each: [tokenHash(token)], $slice: -5 } } });
  const { appUrl } = await import("@/lib/email");
  return appUrl(`${path}${token}`);
}

// ── Code requests (no online payment yet, owner decision 2026-12-15) ────────

/** Ask the team for an access code: `notify` = email the admins (once a day at most per attempt). */
export async function requestCode(token: string, now = new Date()) {
  const d = await byToken(token);
  if (d.tier !== "premium" || !d.lead) throw new PlacementError("Choisissez d'abord le test Premium.");
  if (isPremium(d)) return { notify: false, attemptId: String(d._id) };
  const last = d.premium?.codeRequestedAt ? new Date(d.premium.codeRequestedAt).getTime() : 0;
  const notify = now.getTime() - last > 24 * 3600_000;
  if (notify) await PlacementAttempt.updateOne({ _id: d._id }, { $set: { "premium.codeRequestedAt": now } });
  return { notify, attemptId: String(d._id) };
}

/** Admin list: Premium tests waiting for a code (oldest request first), then the ones sent recently. */
export async function codeRequests(limit = 50) {
  return PlacementAttempt.find({ tier: "premium", "premium.status": "pending", "premium.codeRequestedAt": { $ne: null } })
    .select("lead premium createdAt")
    .sort({ "premium.codeSentAt": 1, "premium.codeRequestedAt": 1 })
    .limit(limit)
    .lean();
}

/**
 * Staff answer a code request: a one-use code (valid 30 days) is created for this person and kept on
 * the attempt; returns it with a link that reopens their test, for the email and WhatsApp.
 */
export async function sendRequestedCode(attemptId: string, staffId: string, now = new Date()) {
  if (!Types.ObjectId.isValid(attemptId)) throw new PlacementError("Test not found.");
  const d = await PlacementAttempt.findById(attemptId).select("tier premium lead").lean();
  if (!d || d.tier !== "premium" || !d.lead) throw new PlacementError("Test not found.");
  if (d.premium?.status === "unlocked") throw new PlacementError("This Premium test is already open.");
  const expires = new Date(now.getTime() + 30 * 24 * 3600_000).toISOString().slice(0, 10);
  const [code] = await createCodes(staffId, { count: 1, maxUses: 1, label: `Request: ${d.lead.firstName} ${d.lead.lastName ?? ""}`.trim(), expiresAt: expires });
  await PlacementAttempt.updateOne({ _id: d._id }, { $set: { "premium.sentCode": code, "premium.codeSentAt": now } });
  return { code, url: await resumeUrl(attemptId), lead: { firstName: d.lead.firstName, email: d.lead.email, phone: d.lead.phone ?? "" } };
}

// ── Access codes (Admin → Placement tests → Settings) ───────────────────────

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
const newCode = () => Array.from(randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join("");
/** « ABCD-EFGH » for display (stored without the dash). */
export const formatCode = (c: string) => c.replace(/^(.{4})(.+)$/, "$1-$2");

export async function createCodes(staffId: string, raw: { count?: unknown; label?: unknown; maxUses?: unknown; expiresAt?: unknown }) {
  const count = Math.round(Number(raw.count) || 1);
  if (count < 1 || count > 50) throw new PlacementError("Create between 1 and 50 codes at a time.");
  const maxUses = Math.round(Number(raw.maxUses) || 1);
  if (maxUses < 1 || maxUses > 500) throw new PlacementError("Uses per code: between 1 and 500.");
  const label = String(raw.label ?? "").trim().slice(0, 120);
  const day = String(raw.expiresAt ?? "");
  const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T23:59:59Z`) : null;
  const codes: string[] = [];
  while (codes.length < count) {
    const code = newCode();
    try {
      await PlacementCode.create({ code, label, maxUses, expiresAt, createdBy: Types.ObjectId.isValid(staffId) ? staffId : null });
      codes.push(code);
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e; // collision: draw again
    }
  }
  return codes;
}

export async function listCodes(limit = 200) {
  return PlacementCode.find().sort({ createdAt: -1 }).limit(limit).lean<PlacementCodeDoc[]>();
}

export async function setCodeActive(id: string, active: boolean) {
  if (!Types.ObjectId.isValid(id)) throw new PlacementError("Code not found.");
  await PlacementCode.updateOne({ _id: id }, { $set: { active } });
}
