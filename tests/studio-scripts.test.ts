import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Activity, AudioScript, Media } from "@/models";
import { FakeStudioAi, setStudioAiForTests } from "@/lib/studio/ai";
import { parseScripts, spokenText, type PdfItem } from "@/lib/studio/script-pages";
import { alignLines, chunks, generateQueued, generateTrack, getScript, importScripts, matchesFor, queueTracks, saveTrackLines, saveVoices, useTrack } from "@/lib/studio/audio-scripts";
import { audioOutdated, generateActivity } from "@/lib/studio/service";
import type { ListeningContent } from "@/lib/lab/types";
import type { StudioInfo } from "@/lib/studio/types";

/* Audio scripts: a book's listening scripts PDF → one audio per track (owner request 2027-01-01). */

// A page laid out like the owner's scripts PDF: speakers at x 52, their words at x 134.
let y = 800;
const line = (...parts: [number, string][]): PdfItem[] => ((y -= 20), parts.map(([x, str]) => ({ x, y, str })));
const page: PdfItem[] = [
  ...line([48, "ENGLISH BOOST · LEVEL 1"], [458, "LISTENING SCRIPTS"]),
  ...line([48, "1 Getting to know each other"]),
  ...line([48, "Student’s Book page 17"]),
  ...line([58, "Track 1.1 · Later at the forum"]),
  ...line([52, "Moussa"], [134, "Hi again, Fadiilah. You’re a software developer, right?"]),
  ...line([52, "Fadiilah"], [134, "Sure. It’s Fadiilah. F-A-D-I-I-L-A-H. My email is fadiilah at"]),
  ...line([134, "example dot com."]),
  ...line([58, "Track 1.2 · A new connection"]),
  ...line([52, "Awa"], [134, "Hello! I’m Awa Traoré."]),
  ...line([52, "Daniel"], [134, "I’m Daniel Kologo. Nice to meet you."]),
  ...line([48, "© 2026 Afro House of Knowledge"], [542, "1"]),
];

describe("parseScripts", () => {
  it("reads chapters, tracks and turns, joining wrapped lines", () => {
    const r = parseScripts([page]);
    expect(r.bookTitle).toBe("ENGLISH BOOST LEVEL 1");
    expect(r.tracks.map((t) => [t.no, t.chapterNo, t.chapterTitle, t.page, t.title])).toEqual([
      ["1.1", 1, "Getting to know each other", "17", "Later at the forum"],
      ["1.2", 1, "Getting to know each other", "17", "A new connection"],
    ]);
    expect(r.tracks[0].lines).toEqual([
      { speaker: "Moussa", text: "Hi again, Fadiilah. You’re a software developer, right?" },
      { speaker: "Fadiilah", text: "Sure. It’s Fadiilah. F-A-D-I-I-L-A-H. My email is fadiilah at example dot com." },
    ]);
  });

  it("reads one-track-per-file PDFs (title on its own line, « Chapter N: … · Student's Book page N »), sorted by track", () => {
    const file = (no: string, title: string, chapter: string, turns: [string, string][]) => {
      y = 800;
      return [
        ...line([48, "ENGLISH BOOST · LEVEL 1"], [458, "LISTENING SCRIPTS"]),
        ...line([58, `Track ${no}`]),
        ...line([48, title]),
        ...line([48, chapter]),
        ...turns.flatMap(([who, says]) => line([52, who], [146, says])),
        ...line([48, "© 2026 Afro House of Knowledge"]),
      ];
    };
    const r = parseScripts([
      file("2.1", "A call at the hotel", "Chapter 2: Daily activities · Student’s Book page 35", [["Awa", "Good morning."], ["Dr Rachidah", "Hello, Awa."]]),
      file("1.1", "Later at the forum", "Chapter 1: Getting to know each other · Student’s Book page 17", [["Moussa", "Hi again."], ["Fadiilah", "Hi!"]]),
    ]);
    expect(r.tracks.map((t) => [t.no, t.chapterNo, t.chapterTitle, t.page, t.title, t.lines.length])).toEqual([
      ["1.1", 1, "Getting to know each other", "17", "Later at the forum", 2],
      ["2.1", 2, "Daily activities", "35", "A call at the hotel", 2],
    ]);
    expect(r.tracks[1].lines[1]).toEqual({ speaker: "Dr Rachidah", text: "Hello, Awa." });
  });

  it("spells letters one by one for the voice, splits long dialogues, aligns line times", () => {
    expect(spokenText("It’s T-A-P-S-O-B-A. OK, A-B.")).toBe("It’s T, A, P, S, O, B, A. OK, A, B.");
    expect(chunks([{ text: "a".repeat(1000) }, { text: "b".repeat(700) }, { text: "c".repeat(300) }], 1800).map((c) => c.length)).toEqual([2, 1]);
    const heard = ["Hello", "I'm", "Awa", "I'm", "Daniel", "nice", "to", "meet", "you"].map((text, i) => ({ text, start: i }));
    expect(alignLines([{ text: "Hello! I’m Awa." }, { text: "I’m Daniel. Nice to meet you." }], heard)).toEqual([0, 3]);
    expect(alignLines([{ text: "Something else entirely here." }], heard)).toBeNull();
  });
});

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
  await Promise.all([AudioScript.deleteMany({}), Activity.deleteMany({}), Media.deleteMany({})]);
  setStudioAiForTests(new FakeStudioAi());
});

const staff = String(new Types.ObjectId());
const mp3 = (n: number) => new Uint8Array(n * 8000); // n seconds at 64 kbit/s

describe("audio scripts", () => {
  it("imports, asks for voices, generates a dialogue with measured line times, and keeps audio on re-import", async () => {
    const { tracks } = parseScripts([page]);
    const id = await importScripts({ bookTitle: "English Boost Level 1", tracks }, staff);
    await expect(generateTrack(id, "1.1", staff, "dialogue", { dialogue: async () => mp3(1) })).rejects.toThrow(/voice for Moussa, Fadiilah/);
    await saveVoices(id, [
      { name: "Moussa", voiceId: "vm", voiceName: "M" },
      { name: "Fadiilah", voiceId: "vf", voiceName: "F" },
    ]);
    const sent: { text: string; voiceId: string }[][] = [];
    // What speech-to-text hears: the spoken words, half a second each.
    const words = async () => sent[0].flatMap((i) => i.text.split(" ")).map((text, i) => ({ text, start: i / 2 }));
    await generateTrack(id, "1.1", staff, "dialogue", { dialogue: async (i) => (sent.push(i), mp3(6)), words });
    expect(sent[0].map((i) => i.voiceId)).toEqual(["vm", "vf"]);
    expect(sent[0][1].text).toContain("F, A, D, I, I, L, A, H");
    let d = await getScript(id);
    expect(d!.tracks[0]).toMatchObject({ durationS: 6, engine: "dialogue", lineTimes: [0, 4] });
    expect(d!.costMicros).toBeGreaterThan(0);

    // Same PDF again: the track's audio stays; a changed line drops it.
    await importScripts({ bookTitle: "english boost level 1", tracks }, staff);
    expect((await getScript(id))!.tracks[0].mediaId).toBeTruthy();
    await importScripts({ bookTitle: "English Boost Level 1", tracks: [{ ...tracks[0], lines: [{ speaker: "Moussa", text: "Changed." }] }, tracks[1]] }, staff);
    expect((await getScript(id))!.tracks[0].mediaId).toBeNull();
    expect(await AudioScript.countDocuments()).toBe(1);
    // One track at a time: the others stay (with their audio), tracks kept in order.
    await importScripts({ bookTitle: "English Boost Level 1", tracks: [{ ...tracks[1], no: "2.1", chapterNo: 2 }] }, staff);
    await importScripts({ bookTitle: "English Boost Level 1", tracks: [tracks[1]] }, staff);
    expect((await getScript(id))!.tracks.map((t) => t.no)).toEqual(["1.1", "1.2", "2.1"]);
    await AudioScript.updateOne({ _id: id }, { $pull: { tracks: { no: "2.1" } } });

    // Line by line: times come from the bytes; the queue does every track still without audio.
    await saveTrackLines(id, "1.1", "Moussa: Hello.\nFadiilah: Hi, Moussa.");
    await saveVoices(id, [
      { name: "Moussa", voiceId: "vm", voiceName: "M" },
      { name: "Fadiilah", voiceId: "vf", voiceName: "F" },
      { name: "Awa", voiceId: "va", voiceName: "A" },
    ]);
    await expect(queueTracks(id)).rejects.toThrow(/voice for Daniel/);
    await saveVoices(id, [
      { name: "Moussa", voiceId: "vm", voiceName: "M" },
      { name: "Fadiilah", voiceId: "vf", voiceName: "F" },
      { name: "Awa", voiceId: "va", voiceName: "A" },
      { name: "Daniel", voiceId: "vd", voiceName: "D" },
    ]);
    expect(await queueTracks(id)).toBe(2);
    await generateQueued(id, staff, "lines", { tts: async () => mp3(2) });
    d = await getScript(id);
    expect(d!.tracks.map((t) => [t.status, t.lineTimes])).toEqual([
      ["idle", [0, 2]],
      ["idle", [0, 2]],
    ]);
    expect(await queueTracks(id)).toBe(0);
  });

  it("puts a track's exact script, voices and audio into a Studio listening draft", async () => {
    const { activityId } = await generateActivity(staff, { type: "listen_choose", count: 3, level: "A1", topic: "Meeting at a forum", setting: "local_francophone", variety: "" });
    const a = await Activity.findById(activityId).lean();
    const st = a!.studio as StudioInfo;
    // A track with the same lines as the activity's script (as the book import copies them).
    const lines = st.script.map((l, i) => ({ speaker: l.speaker, text: i === 0 ? `${l.text} Indeed.` : l.text }));
    const id = await importScripts({ bookTitle: "Book", tracks: [{ no: "1.1", chapterNo: 1, chapterTitle: "C", page: "17", title: "T", lines }] }, staff);
    await expect(useTrack(id, "1.1", activityId, staff)).rejects.toThrow(/Generate the track/);
    await saveVoices(id, [...new Set(lines.map((l) => l.speaker))].map((name, i) => ({ name, voiceId: `v${i}`, voiceName: name })));
    await generateTrack(id, "1.1", staff, "lines", { tts: async () => mp3(1) });

    const d = await getScript(id);
    expect((await matchesFor(d!)).get("1.1")?.[0]).toMatchObject({ id: activityId });
    await useTrack(id, "1.1", activityId, staff);
    const b = await Activity.findById(activityId).lean();
    const c = b!.content as ListeningContent;
    const st2 = b!.studio as StudioInfo;
    expect(String(c.audioMediaId)).toBe(String(d!.tracks[0].mediaId));
    expect(st2.script[0].text).toMatch(/Indeed\.$/);
    expect(st2.speakers.every((s) => s.voiceId.startsWith("v"))).toBe(true);
    expect(st2.audioTrack).toBe("1.1");
    expect(c.transcript).toMatch(/^\[0:00\] /);
    // Same number of lines: each question keeps a replay time.
    expect(c.questions.every((q) => typeof q.startS === "number")).toBe(true);
    expect(audioOutdated(b!)).toBe(false);

    await Activity.updateOne({ _id: activityId }, { status: "ready" });
    await expect(useTrack(id, "1.1", activityId, staff)).rejects.toThrow(/Ready/);
  });
});

describe("dialogue script from any PDF", () => {
  it("joins items on a baseline and wrapped lines into « Name: text » turns", async () => {
    const { pdfTextLines, scriptFromLines } = await import("@/lib/studio/script-pages");
    const page = [
      { str: "A late delivery", x: 50, y: 800 },
      { str: "Mark:", x: 50, y: 760 },
      { str: "Hi Awa, it's Mark", x: 90, y: 760.5 },
      { str: "from Bell Supplies .", x: 50, y: 745 },
      { str: "Awa: Hello Mark!", x: 50, y: 720 },
    ];
    const lines = pdfTextLines([page]);
    expect(lines).toEqual(["A late delivery", "Mark: Hi Awa, it's Mark", "from Bell Supplies.", "Awa: Hello Mark!"]);
    expect(scriptFromLines(lines)).toBe("Mark: Hi Awa, it's Mark from Bell Supplies.\nAwa: Hello Mark!");
    expect(scriptFromLines(["Just some text", "more"])).toBe("Just some text\nmore");
  });
});
