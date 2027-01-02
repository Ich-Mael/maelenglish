import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Activity, Dialogue, Media, StudioRun } from "@/models";
import { FakeStudioAi, setStudioAiForTests } from "@/lib/studio/ai";
import { audioFresh, createDialogue, generateDialogueAudio, getDialogue, listeningsFor, newListening, parseLines, saveDialogue, saveSpeakers, useInListening, writeDialogue } from "@/lib/studio/dialogues";
import { audioOutdated, generateActivity } from "@/lib/studio/service";
import type { ListeningContent } from "@/lib/lab/types";
import type { StudioInfo } from "@/lib/studio/types";

/* Lab dialogues: a standalone dialogue → voices → audio → a listening activity (owner request 2027-01-01). */

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});
afterAll(async () => {
  setStudioAiForTests(null);
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await Promise.all([Dialogue.deleteMany({}), Activity.deleteMany({}), Media.deleteMany({}), StudioRun.deleteMany({})]);
  setStudioAiForTests(new FakeStudioAi());
});

const staff = String(new Types.ObjectId());
const mp3 = (n: number) => new Uint8Array(n * 8000); // n seconds at 64 kbit/s

describe("Lab dialogues", () => {
  it("parses « Name: text » lines", () => {
    expect(parseLines("Awa: Hello!\n\nno colon here\n Mark :  Hi,   Awa. ")).toEqual([
      { speaker: "Awa", text: "Hello!" },
      { speaker: "Mark", text: "Hi, Awa." },
    ]);
  });

  it("writes one with the AI (a Studio run), keeps voices across edits, and knows when the audio is out of date", async () => {
    await expect(writeDialogue({ topic: " " }, staff)).rejects.toThrow(/about/);
    const id = await writeDialogue({ topic: "a late delivery", level: "A2", speakers: "3", turns: "6" }, staff);
    let d = await getDialogue(id);
    expect(d).toMatchObject({ level: "A2", topic: "a late delivery" });
    expect(d!.lines).toHaveLength(6);
    expect(d!.speakers.map((s) => [s.name, s.accent])).toEqual([
      ["Awa", "francophone_african"],
      ["Mark", "american"],
      ["Grace", "ghanaian"],
    ]);
    expect(await StudioRun.countDocuments({ kind: "dialogue" })).toBe(1);

    await expect(generateDialogueAudio(id, staff, "lines", { tts: async () => mp3(1) })).rejects.toThrow(/voice for Awa, Mark, Grace/);
    await saveSpeakers(id, [
      { name: "Awa", voiceId: "va", voiceName: "A" },
      { name: "Mark", voiceId: "vm", voiceName: "M" },
      { name: "Grace", voiceId: "vg", voiceName: "G" },
    ]);
    const r = await generateDialogueAudio(id, staff, "lines", { tts: async () => mp3(1) });
    d = await getDialogue(id);
    expect(d).toMatchObject({ durationS: 6, engine: "lines", lineTimes: [0, 1, 2, 3, 4, 5] });
    expect(String(d!.mediaId)).toBe(r.mediaId);
    expect(audioFresh(d!)).toBe(true);

    // Editing the script: known speakers keep their voice, a new one starts without; the audio is out of date.
    await saveDialogue(id, { title: "Late paper", level: "A2", situation: "Un appel.", lines: "Awa: Hello Mark.\nMark: Hi Awa.\nKofi: Sorry to interrupt." }, staff);
    d = await getDialogue(id);
    expect(d!.speakers.map((s) => [s.name, s.voiceId])).toEqual([
      ["Awa", "va"],
      ["Mark", "vm"],
      ["Kofi", ""],
    ]);
    expect(audioFresh(d!)).toBe(false);
    await expect(newListening(id, staff)).rejects.toThrow(/out of date/);
  });

  it("makes a new listening draft from it, or puts it into an existing Studio listening", async () => {
    const id = await createDialogue({ title: "A late delivery", level: "B1", situation: "Awa <b>appelle</b> Mark.", lines: "Awa: Hello Mark, it's Awa.\nMark: Hi Awa, how are you?" }, staff);
    await expect(newListening(id, staff)).rejects.toThrow(/Generate/);
    await saveSpeakers(id, [
      { name: "Awa", voiceId: "va", voiceName: "A" },
      { name: "Mark", voiceId: "vm", voiceName: "M" },
    ]);
    await generateDialogueAudio(id, staff, "lines", { tts: async () => mp3(2) });
    const d = await getDialogue(id);

    const newId = await newListening(id, staff);
    const a = await Activity.findById(newId).lean();
    const c = a!.content as ListeningContent;
    expect(a).toMatchObject({ type: "listen_choose", status: "draft", title: "A late delivery", level: "B1", tags: ["studio", "dialogue"] });
    expect(String(c.audioMediaId)).toBe(String(d!.mediaId));
    expect(c.transcript).toBe("[0:00] Awa: Hello Mark, it's Awa.\n[0:02] Mark: Hi Awa, how are you?");
    expect(c.context).not.toContain("<b>");
    expect((a!.studio as StudioInfo).audioTrack).toBe(`dialogue:${id}`);
    expect(audioOutdated(a!)).toBe(false);

    // An existing Studio listening takes the dialogue's script, voices and audio.
    const { activityId: other } = await generateActivity(staff, { type: "listen_choose", count: 2, level: "B1", topic: "a call", setting: "local_francophone" });
    await useInListening(id, other, staff);
    const b = await Activity.findById(other).lean();
    expect(String((b!.content as ListeningContent).audioMediaId)).toBe(String(d!.mediaId));
    expect((b!.studio as StudioInfo).speakers.map((s) => s.voiceId)).toEqual(["va", "vm"]);
    const uses = await listeningsFor(d!);
    expect(uses.filter((m) => m.used).map((m) => m.id).sort()).toEqual([newId, other].sort());
  });
});
