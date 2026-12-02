import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AppSettings } from "@/models";
import { FeatureOffError, assertFeature, canUseFeature, featureOfPath, featureStates, isLaunched, linkOpen, setFeature } from "@/lib/features";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  await AppSettings.deleteMany({});
});

const learner = { isStaff: false };
const staff = { isStaff: true };

describe("feature launch switches", () => {
  it("starts with nothing launched: learners are refused, staff always pass", async () => {
    expect(Object.values(await featureStates()).every((v) => v === false)).toBe(true);
    expect(await canUseFeature(learner, "talk")).toBe(false);
    expect(await canUseFeature(null, "diagnostic")).toBe(false);
    expect(await canUseFeature(staff, "talk")).toBe(true);
    await expect(assertFeature(learner, "story")).rejects.toBeInstanceOf(FeatureOffError);
    await expect(assertFeature(staff, "story")).resolves.toBeUndefined();
  });

  it("launches and hides one feature at a time", async () => {
    await setFeature("talk", true);
    expect(await isLaunched("talk")).toBe(true);
    expect(await isLaunched("story")).toBe(false);
    expect(await canUseFeature(learner, "talk")).toBe(true);
    await setFeature("talk", false);
    expect(await canUseFeature(learner, "talk")).toBe(false);
  });

  it("launches the vocabulary only after the notebook, and hides them the other way round", async () => {
    await expect(setFeature("vocabulary", true)).rejects.toThrow(/Dictionary & My Notebook.*first/);
    await setFeature("dictionary", true);
    await setFeature("vocabulary", true);
    await expect(setFeature("dictionary", false)).rejects.toThrow(/Hide « The Vocabulary I Need » first/);
    await setFeature("vocabulary", false);
    await setFeature("dictionary", false);
    expect(await isLaunched("dictionary")).toBe(false);
  });

  it("maps links to features", async () => {
    expect(featureOfPath("/partenaire#conversations")).toBe("talk");
    expect(featureOfPath("/vocabulaire/test")).toBe("vocabulary");
    expect(featureOfPath("/mon-coaching/abc?tab=vocabulary")).toBe("coaching");
    expect(featureOfPath("/mes-defis")).toBeNull();
    expect(featureOfPath("/partenaires")).toBeNull();
    const states = await featureStates();
    expect(linkOpen(states, false, "/boutique")).toBe(false);
    expect(linkOpen(states, true, "/boutique")).toBe(true);
    expect(linkOpen(states, false, "/mes-cours")).toBe(true);
  });
});
