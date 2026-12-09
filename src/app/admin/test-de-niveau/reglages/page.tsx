import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Activity, type ActivityDoc } from "@/models";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { conversationEngine } from "@/lib/ai";
import { audioOverview, placementSettings } from "@/lib/placement/audio";
import { SPEAKERS } from "@/lib/placement/bank";
import { PageHeader } from "@/components/admin/ui";
import { AudioList, SettingsForm } from "@/components/admin/placement/settings-form";
import { PageSkeleton } from "@/components/learn/ui";

export const metadata: Metadata = { title: "Placement test settings" };

async function Settings() {
  const me = await requireStaff("/admin/test-de-niveau/reglages");
  if (!can.managePlacement(actorOf(me))) redirect("/admin/test-de-niveau");
  await connection();
  const engine = conversationEngine();
  const [s, rows, voices, rolePlays] = await Promise.all([
    placementSettings(),
    audioOverview(),
    (engine?.listVoices() ?? Promise.resolve([])).catch(() => []),
    Activity.find({ type: "role_play" }).select("title status tags").sort({ updatedAt: -1 }).limit(200).lean<ActivityDoc[]>(),
  ]);
  return (
    <div className="grid max-w-4xl gap-5">
      <PageHeader back={{ href: "/admin/test-de-niveau", label: "Placement tests" }} title="Placement test settings" subtitle="The Team Ish call at the end of the test, the voices of the listening clips, and the test's audio files." />
      <SettingsForm
        engine={!!engine}
        initial={{ activityId: s.activityId ?? "", partnerName: s.partnerName, bookingUrl: s.bookingUrl, voices: s.voices }}
        speakers={Object.entries(SPEAKERS).map(([id, x]) => ({ id, ...x }))}
        voices={voices}
        rolePlays={rolePlays
          .map((a) => ({ id: String(a._id), title: a.title, status: a.status, placement: (a.tags ?? []).includes("placement") }))
          .sort((a, b) => Number(b.placement) - Number(a.placement))}
      />
      <AudioList rows={rows.map((r) => ({ key: r.key, label: r.label, human: r.human, durationS: r.durationS, source: r.source, url: r.url, stale: r.stale }))} />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings />
    </Suspense>
  );
}
