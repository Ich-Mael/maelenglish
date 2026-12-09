import { FeatureGate } from "@/components/features/feature-gate";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Types } from "mongoose";
import { requireUser } from "@/lib/auth/dal";
import { connectDB } from "@/lib/db";
import { Activity, type ActivityDoc } from "@/models";
import { attemptsOn, canUsePartner, partnerState, publicBrief } from "@/lib/conversation/queries";
import type { RolePlayContent } from "@/lib/lab/types";
import { mediaUrlFor } from "@/lib/media";
import { RolePlayPlayer } from "@/components/conversation/role-play-player";
import { RichText } from "@/components/learn/rich-text";

export const metadata: Metadata = { title: "Talk with Team Ish", robots: { index: false } };

async function Scenario({ params }: { params: Promise<{ activityId: string }> }) {
  const { activityId } = await params;
  await connection();
  const me = await requireUser(`/partenaire/${activityId}`);
  await connectDB();
  if (!Types.ObjectId.isValid(activityId)) notFound();
  const a = await Activity.findById(activityId).lean<ActivityDoc>();
  // Conversations made for a Story Mode season (tag « story ») are played in the season only.
  if (!a || a.type !== "role_play" || ((a.status !== "ready" || (a.tags ?? []).some((t) => t === "story" || t === "placement")) && !me.isStaff) || !(await canUsePartner(me))) notFound();
  const c = a.content as RolePlayContent;
  const briefAudioUrl = c.briefAudioMediaId ? await mediaUrlFor({ id: me.id, isAdmin: me.isAdmin }, c.briefAudioMediaId).catch(() => null) : null;
  const images = (await Promise.all((c.images ?? []).map(async (im) => ({ url: await mediaUrlFor({ id: me.id, isAdmin: me.isAdmin }, im.mediaId).catch(() => null), caption: im.caption })))).filter((x): x is { url: string; caption: string } => !!x.url);
  const [state, attempts] = await Promise.all([partnerState(me), attemptsOn(me.id, activityId)]);
  return (
    <div className="mx-auto max-w-5xl">
      <RolePlayPlayer
        briefAudioUrl={briefAudioUrl}
        images={images}
        activityId={activityId}
        title={a.title}
        level={a.level ?? ""}
        situation={c.situation ? <RichText lang="fr">{c.situation}</RichText> : null}
        brief={publicBrief(c)}
        available={state.available}
        minutesLeft={state.minutesLeft}
          capMinutes={state.capMinutes}
          bought={state.bought}
        courseHref="/partenaire"
        attempts={attempts}
      />
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ activityId: string }> }) {
  return (
    // Gated here, not in a layout: past debriefs (/partenaire/seances/…) stay open — calls played in
    // a course unit, Story Mode or a coaching link there even while Talk with Team Ish isn't launched.
    <FeatureGate feature="talk">
      <Scenario params={params} />
    </FeatureGate>
  );
}
