import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { cleanContent } from "@/lib/lab/content";
import { callMedia } from "@/lib/conversation/call-media";
import { AMBIENT_VOLUME, ambientPromptFor, type RolePlayContent } from "@/lib/lab/types";

describe("role-play scene: headshot and background sound", () => {
  it("keeps the headshot, background sound and level; rejects bad ids and levels", () => {
    const photo = String(new Types.ObjectId());
    const sound = String(new Types.ObjectId());
    const c = cleanContent("role_play", { partnerPhotoMediaId: photo, ambientMediaId: sound, ambientPrompt: "  Busy market, sellers calling ", ambientLevel: "3" });
    expect(c.partnerPhotoMediaId).toBe(photo);
    expect(c.ambientMediaId).toBe(sound);
    expect(c.ambientPrompt).toBe("Busy market, sellers calling");
    expect(c.ambientLevel).toBe(3);
    const bad = cleanContent("role_play", { partnerPhotoMediaId: "x", ambientMediaId: "../etc", ambientLevel: 9 });
    expect(bad.partnerPhotoMediaId).toBe("");
    expect(bad.ambientMediaId).toBe("");
    expect(bad.ambientLevel).toBe(2);
  });

  it("signs the call's media and leaves out what can't be signed", async () => {
    const c = { images: [{ mediaId: "a", caption: "Lobby", description: "" }, { mediaId: "gone", caption: "", description: "" }], briefAudioMediaId: "", partnerPhotoMediaId: "p", ambientMediaId: "s", ambientLevel: 1 } as unknown as RolePlayContent;
    const m = await callMedia(c, async (id) => (id === "gone" ? null : `https://cdn/${id}`));
    expect(m.images).toEqual([{ url: "https://cdn/a", caption: "Lobby" }]);
    expect(m.partnerPhotoUrl).toBe("https://cdn/p");
    expect(m.ambient).toEqual({ url: "https://cdn/s", volume: AMBIENT_VOLUME[1] });
    expect(m.briefAudioUrl).toBeNull();
    const none = await callMedia({ ...c, ambientMediaId: "" }, async () => {
      throw new Error("no");
    });
    expect(none.ambient).toBeNull();
    expect(none.images).toEqual([]);
  });

  it("suggests a sound description from the setting", () => {
    expect(ambientPromptFor("a business forum in Ouagadougou")).toMatch(/of a business forum in Ouagadougou: .*no music/);
  });
});
