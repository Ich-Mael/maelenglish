import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AiUsage, AppSettings, Payment, PlacementAttempt, PlacementAudio, PlacementCode } from "@/models";
import { setAiServicesForTests, type FeedbackService } from "@/lib/ai";
import { FakeFeedbackService } from "@/lib/ai/fake";
import { BANK_VERSION, audioKeys } from "@/lib/placement/bank";
import { attemptState, finalize, saveSelfAssessment, startAttempt, startFree, startUnit, submitLead, submitUnit } from "@/lib/placement/service";
import { codeRequests, createCodes, premiumCheckout, premiumOffer, redeemCode, requestCode, savePremiumPrice, sendRequestedCode, startPremium } from "@/lib/placement/premium";
import { draftRoadmap, saveRoadmap } from "@/lib/placement/roadmap";
import { cleanRoadmap } from "@/lib/placement/roadmap-types";
import { buildReport } from "@/lib/placement/report";
import { confirmPayment, setPaymentProviderForTests } from "@/lib/payments/service";
import { SimulatedProvider } from "@/lib/payments/provider";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all(mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes()));
});
afterAll(async () => {
  setAiServicesForTests(null);
  setPaymentProviderForTests(undefined);
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await Promise.all([PlacementAttempt.deleteMany({}), PlacementAudio.deleteMany({}), PlacementCode.deleteMany({}), Payment.deleteMany({}), AppSettings.deleteMany({}), AiUsage.deleteMany({})]);
  setAiServicesForTests({ feedback: new FakeFeedbackService() });
  setPaymentProviderForTests(new SimulatedProvider(async (tx) => Payment.findOne({ transactionId: tx }).select("simStatus amount").lean()));
  await PlacementAudio.insertMany(audioKeys().filter((k) => !k.human).map((k) => ({ key: k.key, bankVersion: BANK_VERSION, mediaId: new Types.ObjectId(), storageKey: `x/${k.key}.mp3`, durationS: 20 })));
});

const lead = { firstName: "Awa", lastName: "Traoré", field: "comptable", email: "awa@example.com", phone: "70 00 00 00", consentAnalysis: true };
const urls = { notifyUrl: "https://x/api/payments/notify", returnUrl: (tx: string) => `https://x/api/payments/return?tx=${tx}`, simulationPath: (tx: string) => `/test-de-niveau/paiement/simulation/${tx}` };
const UNITS = ["grammar", "vocabulary", "L1", "L2", "L3", "L4", "L5", "pron"] as const;
async function finishWritten(token: string, t0 = new Date()) {
  await saveSelfAssessment(token, { sa1: "B1", sa2: 4, sa3: 3 });
  for (const u of UNITS) {
    await startUnit(token, u, t0);
    await submitUnit(token, u, t0);
  }
}

describe("free test", () => {
  it("gives the level and score only, with the Premium offer", async () => {
    const { token } = await startAttempt();
    await finishWritten(token);
    await submitLead(token, lead);
    await finalize(token);
    const d = await PlacementAttempt.findOne().lean();
    expect(d!.tier).toBe("free");
    expect(d!.jobWords).toBeNull(); // no AI cost for the free test
    const v = await buildReport(d!, { partnerName: "Anisha", premiumPrice: 5000 });
    expect([v!.tier, v!.priorities, v!.strengths, v!.perception, v!.premiumPrice, v!.roadmap]).toEqual(["free", [], [], null, 5000, null]);
    expect(v!.sections).toHaveLength(3);
  });

  it("can take the details first: no form at the end, still free", async () => {
    await expect(startFree({ ...lead, email: "nope" })).rejects.toMatchObject({ field: "email" });
    const { token } = await startFree(lead, { source: "fb" });
    expect((await attemptState(token)).lead).toEqual({ firstName: "Awa" });
    await expect(submitLead(token, {})).rejects.toThrow(/Terminez/); // not before the test is done
    await finishWritten(token);
    expect(await submitLead(token, {})).toMatchObject({ firstName: "Awa" }); // the form isn't asked again
    await finalize(token);
    const d = await PlacementAttempt.findOne().lean();
    expect([d!.tier, d!.lead?.email, d!.utmSource, !!d!.writtenAt]).toEqual(["free", "awa@example.com", "fb", true]);
  });
});

describe("Premium access", () => {
  it("takes the details first and stays locked until unlocked by a code (one use)", async () => {
    const { token } = await startPremium(lead);
    const st = await attemptState(token);
    expect([st.tier, st.premium?.status, st.lead?.firstName]).toEqual(["premium", "pending", "Awa"]);
    await expect(startUnit(token, "grammar")).rejects.toThrow(/paiement/);
    const [code] = await createCodes(new Types.ObjectId().toHexString(), { count: 1, label: "Awa", maxUses: 1 });
    await expect(redeemCode(token, "WRONG123")).rejects.toThrow(/pas valable/);
    await redeemCode(token, `${code.slice(0, 4)}-${code.slice(4).toLowerCase()}`); // typed with a dash, lower case
    expect((await attemptState(token)).premium?.status).toBe("unlocked");
    const other = await startPremium({ ...lead, email: "b@example.com" });
    await expect(redeemCode(other.token, code)).rejects.toThrow(/pas valable/);
    expect((await PlacementCode.findOne().lean())!.uses).toBe(1);
    // The details given before paying are used: no form at the end.
    await finishWritten(token);
    expect((await submitLead(token, {})).firstName).toBe("Awa");
  });

  it("is paid online as a guest: server price, opened only once the provider confirms", async () => {
    await savePremiumPrice("7 502");
    expect(await premiumOffer()).toEqual({ priceFcfa: 7500, online: true });
    const { token, id } = await startPremium(lead);
    const { transactionId, paymentUrl } = await premiumCheckout(token, urls);
    expect(paymentUrl).toBe(`/test-de-niveau/paiement/simulation/${transactionId}`);
    const p = await Payment.findOne({ transactionId }).lean();
    expect([p!.userId, p!.kind, p!.itemId, p!.amount, p!.guest?.email]).toEqual([null, "placement", id, 7500, "awa@example.com"]);
    expect((await confirmPayment(transactionId))!.fulfilledNow).toBe(false);
    expect((await attemptState(token)).premium?.status).toBe("pending");
    await Payment.updateOne({ transactionId }, { $set: { simStatus: "paid" } });
    expect((await confirmPayment(transactionId))!.fulfilledNow).toBe(true);
    const d = await PlacementAttempt.findById(id).lean();
    expect([d!.premium?.status, d!.premium?.via, d!.premium?.priceFcfa]).toEqual(["unlocked", "payment", 7500]);
    await expect(premiumCheckout(token, urls)).rejects.toThrow(/déjà ouvert/);
  });

  it("price 0: codes only", async () => {
    await savePremiumPrice("0");
    expect((await premiumOffer()).online).toBe(false);
    const { token } = await startPremium(lead);
    await expect(premiumCheckout(token, urls)).rejects.toThrow(/code d'accès/);
  });

  it("without online payment: the person asks for a code, staff send a one-use code that opens their test", async () => {
    const t0 = new Date("2026-12-15T10:00:00Z");
    const { token, id } = await startPremium(lead);
    expect((await requestCode(token, t0)).notify).toBe(true);
    // Asking again the same day doesn't email the admins again.
    expect((await requestCode(token, new Date(t0.getTime() + 3600_000))).notify).toBe(false);
    let st = await attemptState(token);
    expect(st.premium).toMatchObject({ status: "pending", codeRequested: true, codeSent: false });
    expect((await codeRequests()).map((d) => String(d._id))).toEqual([id]);

    const sent = await sendRequestedCode(id, String(new Types.ObjectId()), t0);
    expect(sent.lead.email).toBe("awa@example.com");
    expect(sent.url).toContain("/test-de-niveau/passer?reprendre=");
    expect((await attemptState(token)).premium?.codeSent).toBe(true);
    const c = await PlacementCode.findOne({ code: sent.code }).lean();
    expect([c!.maxUses, c!.label, c!.expiresAt?.toISOString().slice(0, 10)]).toEqual([1, "Request: Awa Traoré", "2027-01-14"]);

    await redeemCode(token, sent.code);
    st = await attemptState(token);
    expect(st.premium?.status).toBe("unlocked");
    expect(await codeRequests()).toEqual([]);
    await expect(sendRequestedCode(id, String(new Types.ObjectId()))).rejects.toThrow(/already open/);
  });
});

describe("3-month roadmap", () => {
  async function premiumDone() {
    const { token, id } = await startPremium(lead);
    const [code] = await createCodes("", { count: 1 });
    await redeemCode(token, code);
    await finishWritten(token);
    await submitLead(token, {});
    await finalize(token);
    return { token, id };
  }

  it("is drafted by the AI once, edited and published by a coach, then shown", async () => {
    const { id } = await premiumDone();
    expect(await draftRoadmap(id)).toBe(true);
    expect(await draftRoadmap(id)).toBe(false); // idempotent
    let d = await PlacementAttempt.findById(id).lean();
    expect(d!.roadmap?.source).toBe("ai");
    expect((d!.roadmap?.plan as { months: unknown[] }).months).toHaveLength(3);
    expect(await AiUsage.countDocuments({ feature: "placement_roadmap", userId: null })).toBe(1);
    // Not published yet: the report says it's coming.
    let v = await buildReport(d!, { partnerName: "Anisha" });
    expect([v!.roadmap, v!.roadmapPending]).toEqual([null, true]);
    const plan = { ...(d!.roadmap!.plan as object), summary: "Awa, voici votre plan revu par votre coach." };
    await saveRoadmap(id, new Types.ObjectId().toHexString(), plan, true);
    d = await PlacementAttempt.findById(id).lean();
    v = await buildReport(d!, { partnerName: "Anisha" });
    expect([v!.roadmap?.summary, v!.roadmapPending]).toEqual(["Awa, voici votre plan revu par votre coach.", false]);
    expect(d!.altTokenHashes.length).toBeGreaterThan(0); // the emailed link
    await expect(draftRoadmap(id, { force: true })).rejects.toThrow(/published/);
  });

  it("falls back on the template when the AI fails; free tests never get one", async () => {
    const down = new FakeFeedbackService() as FeedbackService;
    down.placementRoadmap = async () => Promise.reject(new Error("down"));
    setAiServicesForTests({ feedback: down });
    const { id } = await premiumDone();
    expect(await draftRoadmap(id, { retryDelayMs: 0 })).toBe(true);
    const d = await PlacementAttempt.findById(id).lean();
    expect(d!.roadmap?.source).toBe("template");
    expect(cleanRoadmap(d!.roadmap?.plan)).not.toBeNull();
    const free = await startAttempt();
    await finishWritten(free.token);
    await submitLead(free.token, lead);
    await finalize(free.token);
    expect(await draftRoadmap(String((await PlacementAttempt.findOne({ tier: "free" }).lean())!._id))).toBe(false);
  });

  it("refuses a plan without its 3 months", () => {
    expect(cleanRoadmap({ summary: "x", months: [{ title: "M1", goal: "", weeks: [{ focus: "a", tasks: [] }] }] })).toBeNull();
  });
});
