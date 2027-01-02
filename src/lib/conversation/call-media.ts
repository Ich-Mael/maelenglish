import { AMBIENT_VOLUME, type RolePlayContent } from "@/lib/lab/types";

/*
 * The media a role-play call shows and plays, signed for the viewer by `sign` (learner pages:
 * mediaUrlFor; staff previews: contentMediaUrl): Coach Ish's briefing, the pictures (the first one
 * is also the call's full-screen background), the headshot of the person the AI plays and the
 * background sound of the place. A file that can't be signed is left out.
 */
export type CallMedia = {
  briefAudioUrl: string | null;
  images: { url: string; caption: string }[];
  partnerPhotoUrl: string | null;
  ambient: { url: string; volume: number } | null;
};

export async function callMedia(c: RolePlayContent, sign: (mediaId: string) => Promise<string | null>): Promise<CallMedia> {
  const safe = (id?: string) => (id ? sign(id).catch(() => null) : Promise.resolve(null));
  const [briefAudioUrl, partnerPhotoUrl, ambientUrl, images] = await Promise.all([
    safe(c.briefAudioMediaId),
    safe(c.partnerPhotoMediaId),
    safe(c.ambientMediaId),
    Promise.all((c.images ?? []).map(async (im) => ({ url: await safe(im.mediaId), caption: im.caption }))),
  ]);
  return {
    briefAudioUrl,
    partnerPhotoUrl,
    ambient: ambientUrl ? { url: ambientUrl, volume: AMBIENT_VOLUME[c.ambientLevel ?? 2] ?? AMBIENT_VOLUME[2] } : null,
    images: images.filter((x): x is { url: string; caption: string } => !!x.url),
  };
}
