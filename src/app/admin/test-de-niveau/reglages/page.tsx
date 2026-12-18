import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Activity, type ActivityDoc } from "@/models";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { conversationEngine } from "@/lib/ai";
import { audioOverview, placementReady, placementSettings } from "@/lib/placement/audio";
import { FORM_IDS, FORMS, repeatKey, SPEAKERS, type FormId, type SpeakerId } from "@/lib/placement/bank";
import { formatFcfa, PageHeader, Pill } from "@/components/admin/ui";
import { AudioBoard, CallSettings, VoiceSettings } from "@/components/admin/placement/settings-form";
import { PremiumSettings } from "@/components/admin/placement/premium-settings";
import { listCodes, premiumOffer } from "@/lib/placement/premium";
import { PageSkeleton } from "@/components/learn/ui";

export const metadata: Metadata = { title: "Placement test settings" };

const VERSION_NAME: Record<FormId, string> = { general: "General", intermediate: "Intermediate", upper: "Upper-intermediate" };
const versionTitle = (id: FormId) => {
  const l = FORMS()[id].levels;
  return `${VERSION_NAME[id]} (${l[0]} → ${l[l.length - 1]})`;
};
/** « Mrs Boateng (hotel) » → « Mrs Boateng ». */
const shortName = (id: string) => (SPEAKERS[id as SpeakerId]?.name ?? id).replace(/\s*\(.*\)$/, "");

const BLOCKS = [
  {
    id: "shared",
    title: "Shared by every version",
    hint: "The sound check and the pronunciation questions, heard in all three versions.",
    parts: [
      { part: "check", title: "Sound check", hint: "Played before the test starts, so the person can set the volume.", required: true },
      { part: "pron", title: "Pronunciation questions (P01–P04)", hint: "« Which word do you hear? » and word stress, read by the narrator.", required: true },
      { part: "recorded", title: "Recorded by a person (P05 / P06)", hint: "A correct and a wrong pronunciation: upload both A and B. Until both exist, pronunciation is scored on 4 items.", required: false },
    ],
  },
  ...FORM_IDS.map((id) => ({
    id,
    title: `${versionTitle(id)} version`,
    hint: `« ${FORMS()[id].label} » on the details form.`,
    parts: [
      { part: "clip", title: "Listening clips", hint: "5 clips, each played twice at most. The version opens once all 5 exist.", required: true },
      { part: "repeat", title: "Listen and repeat", hint: "Read by Anisha. Sentences without audio are left out of the test.", required: false },
    ],
  })),
];

function Section({ id, step, title, subtitle, children }: { id: string; step?: string; title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="grid scroll-mt-20 gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div>
        <h2 className="font-heading text-lg font-extrabold text-brand-deep">
          {step && <span className="mr-2 text-primary">{step}</span>}
          {title}
        </h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function StatusRow({ label, tone, status, detail }: { label: string; tone: "green" | "red" | "amber" | "grey"; status: string; detail?: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
      <span className="text-sm font-semibold text-brand-deep">{label}</span>
      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {detail}
        <Pill tone={tone}>{status}</Pill>
      </span>
    </li>
  );
}

async function Settings() {
  const me = await requireStaff("/admin/test-de-niveau/reglages");
  if (!can.managePlacement(actorOf(me))) redirect("/admin/test-de-niveau");
  await connection();
  const engine = conversationEngine();
  const [s, rows, ready, voices, rolePlays, offer, codes] = await Promise.all([
    placementSettings(),
    audioOverview(),
    placementReady(),
    (engine?.listVoices() ?? Promise.resolve([])).catch(() => []),
    Activity.find({ type: "role_play" }).select("title status tags").sort({ updatedAt: -1 }).limit(200).lean<ActivityDoc[]>(),
    premiumOffer(),
    listCodes(),
  ]);

  const has = (key: string) => rows.some((r) => r.key === key && r.durationS > 0);
  const recorded = rows.filter((r) => r.part === "recorded");
  const call = rolePlays.find((a) => String(a._id) === s.activityId);
  const callStatus = !engine
    ? { tone: "grey" as const, status: "Hidden", detail: "ElevenLabs isn't configured" }
    : !call
      ? { tone: "red" as const, status: "Hidden", detail: "no role-play chosen" }
      : call.status !== "ready"
        ? { tone: "amber" as const, status: "Hidden", detail: `« ${call.title} » is a draft` }
        : { tone: "green" as const, status: "On", detail: `« ${call.title} »` };

  return (
    <div className="grid max-w-4xl gap-5">
      <PageHeader back={{ href: "/admin/test-de-niveau", label: "Placement tests" }} title="Placement test settings" subtitle="What the test needs to open, its audio, the Team Ish call and the Premium test." />

      <nav aria-label="On this page" className="flex flex-wrap gap-2 text-sm">
        {[
          ["#status", "Status"],
          ["#voices", "1. Voices"],
          ["#audio", "2. Audio files"],
          ["#call", "Team Ish call"],
          ["#premium", "Premium & codes"],
        ].map(([href, label]) => (
          <a key={href} href={href} className="rounded-full border border-border bg-card px-3 py-1 font-semibold text-brand-deep hover:bg-brand-soft">
            {label}
          </a>
        ))}
      </nav>

      <Section id="status" title="Status" subtitle="What people can take right now. A version opens once its required audio exists, and the General version must be ready for any to open.">
        <ul className="divide-y divide-border">
          {FORM_IDS.map((id) => {
            const missing = ready.missingByForm[id].length;
            const live = ready.forms.includes(id);
            const repeat = FORMS()[id].repeat;
            const repeatDone = repeat.filter((r) => has(repeatKey(r.id))).length;
            return (
              <StatusRow
                key={id}
                label={`${versionTitle(id)} version`}
                tone={live ? "green" : "red"}
                status={live ? "Open" : "Closed"}
                detail={[missing ? `${missing} required audio missing` : !live ? "waits for the General version" : "", `listen and repeat ${repeatDone} / ${repeat.length}`].filter(Boolean).join(" · ")}
              />
            );
          })}
          <StatusRow
            label="Pronunciation"
            tone={recorded.every((r) => r.durationS > 0) ? "green" : "grey"}
            status={recorded.every((r) => r.durationS > 0) ? "6 items" : "4 items"}
            detail={recorded.every((r) => r.durationS > 0) ? "P05 / P06 recorded" : `P05 / P06: ${recorded.filter((r) => r.durationS > 0).length} / ${recorded.length} recordings`}
          />
          <StatusRow label="Team Ish call (Premium)" {...callStatus} />
          <StatusRow label="Premium test" tone={offer.online ? "green" : "amber"} status={offer.online ? "Paid online" : "Codes only"} detail={offer.priceFcfa ? formatFcfa(offer.priceFcfa) : "no price"} />
        </ul>
      </Section>

      <Section id="voices" step="1." title="Voices" subtitle="The ElevenLabs voice of each speaker in the clips. Choose them before generating: after a change, the audio they read is marked « voice changed » and must be generated again.">
        <VoiceSettings
          initial={s.voices}
          voices={voices}
          speakers={Object.entries(SPEAKERS).map(([id, x]) => ({
            id,
            ...x,
            reads: rows.filter((r) => r.speakers.includes(id as SpeakerId)).length,
            changed: rows.filter((r) => r.stale && r.speakers.includes(id as SpeakerId)).length,
          }))}
        />
      </Section>

      <Section id="audio" step="2." title="Audio files" subtitle="Generated with the voices above, or uploaded. Recordings by a person can only be uploaded.">
        <AudioBoard
          blocks={BLOCKS}
          rows={rows.map((r) => ({ key: r.key, title: r.title, human: r.human, group: r.group, part: r.part, durationS: r.durationS, source: r.source, url: r.url, stale: r.stale, speakers: r.speakers.map(shortName) }))}
        />
      </Section>

      <Section id="call" title="Team Ish call">
        <CallSettings
          engine={!!engine}
          initial={{ activityId: s.activityId ?? "", partnerName: s.partnerName, bookingUrl: s.bookingUrl }}
          rolePlays={rolePlays
            .map((a) => ({ id: String(a._id), title: a.title, status: a.status, placement: (a.tags ?? []).includes("placement") }))
            .sort((a, b) => Number(b.placement) - Number(a.placement))}
        />
      </Section>

      <div id="premium" className="scroll-mt-20">
        <PremiumSettings
          price={offer.priceFcfa}
          online={offer.online}
          codes={codes.map((c) => ({ id: String(c._id), code: c.code, label: c.label ?? "", uses: c.uses ?? 0, maxUses: c.maxUses ?? 1, expiresAt: c.expiresAt ? new Date(c.expiresAt).toISOString() : null, active: c.active !== false, createdAt: new Date(c.createdAt).toISOString() }))}
        />
      </div>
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
