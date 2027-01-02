import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { MessagesSquare, PenLine, Sparkles } from "lucide-react";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { CEFR_LEVELS } from "@/lib/lab/meta";
import { COUNTRY_NAME, SETTINGS, SETTING_LABEL, VARIETIES, VARIETY_LABEL } from "@/lib/studio/charter";
import { audioFresh, listDialogues } from "@/lib/studio/dialogues";
import { usage } from "@/lib/studio/service";
import { AdminForm, Submit } from "@/components/admin/forms";
import { Card, EmptyState, Input, PageHeader, Pill, Select, TextArea, fmtDate } from "@/components/admin/ui";
import { PageSkeleton } from "@/components/learn/ui";
import { createDialogueAction, writeDialogueAction } from "./actions";

export const metadata: Metadata = { title: "Dialogues · Lab" };

const levels = [{ value: "", label: "—" }, ...CEFR_LEVELS.map((l) => ({ value: l, label: l }))];
const fmtS = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

async function Dialogues() {
  await connection();
  const me = await requireStaff("/admin/labo/dialogues");
  if (!can.useLab(actorOf(me))) redirect("/admin");
  const [list, u] = await Promise.all([listDialogues(), usage()]);

  return (
    <div className="grid max-w-5xl gap-5">
      <PageHeader
        back={{ href: "/admin/labo", label: "Lab" }}
        title="Dialogues"
        subtitle="Create a dialogue on any topic — write it yourself or let the AI write it —, give each character an ElevenLabs voice, generate the audio as a real conversation, then use it in listening activities."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Write it with the AI" description={`The Studio writes it from your topic and level, following the context charter. Counts as one Studio AI run (${u.today} / ${u.limit} today).`}>
          <AdminForm action={writeDialogueAction}>
            <TextArea label="What is it about?" name="topic" rows={3} required placeholder="A supplier calls to say the delivery of printer paper will be two days late; the office manager negotiates a solution." />
            <div className="grid gap-3 sm:grid-cols-3">
              <Select label="Level" name="level" defaultValue="B1" options={CEFR_LEVELS.map((l) => ({ value: l, label: l }))} />
              <Select label="Speakers" name="speakers" defaultValue="2" options={["2", "3", "4"].map((n) => ({ value: n, label: n }))} />
              <Select label="Turns" name="turns" defaultValue="10" options={["6", "8", "10", "14", "18", "24"].map((n) => ({ value: n, label: `about ${n}` }))} />
            </div>
            <details className="rounded-xl border border-border px-3 py-2 text-sm">
              <summary className="cursor-pointer font-semibold text-primary">Context (optional)</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Select label="Setting" name="setting" defaultValue="" options={[{ value: "", label: "Let the Studio choose" }, ...SETTINGS.map((x) => ({ value: x, label: SETTING_LABEL[x] }))]} />
                <Select label="English variety" name="variety" defaultValue="" options={[{ value: "", label: "Any" }, ...VARIETIES.map((x) => ({ value: x, label: VARIETY_LABEL[x] }))]} />
                <Select label="Country" name="country" defaultValue="" options={[{ value: "", label: "Any" }, ...Object.entries(COUNTRY_NAME).map(([k, v]) => ({ value: k, label: v }))]} />
                <Input label="City" name="city" placeholder="Ouagadougou" />
                <Input label="Characters" name="characters" className="sm:col-span-2" placeholder="Awa Traoré (office manager), Mark Bell (US supplier)" />
              </div>
            </details>
            <div>
              <Submit>
                <Sparkles className="size-4" aria-hidden /> Write the dialogue
              </Submit>
            </div>
          </AdminForm>
        </Card>

        <Card title="Write it yourself" description="Paste or type the script: one line per turn, « Name: what they say ».">
          <AdminForm action={createDialogueAction}>
            <div className="grid gap-3 sm:grid-cols-[3fr_1fr]">
              <Input label="Title" name="title" required placeholder="A late delivery" />
              <Select label="Level" name="level" defaultValue="" options={levels} />
            </div>
            <TextArea label="Situation (French, optional)" name="situation" rows={2} placeholder="Awa, responsable de bureau, reçoit l'appel d'un fournisseur américain." />
            <TextArea label="Script" name="lines" rows={7} placeholder={"Mark: Hi Awa, it's Mark from Bell Supplies.\nAwa: Hello Mark! How can I help you?"} />
            <div>
              <Submit variant="secondary">
                <PenLine className="size-4" aria-hidden /> Create the dialogue
              </Submit>
            </div>
          </AdminForm>
        </Card>
      </div>

      <Card title={`My dialogues (${list.length})`}>
        {list.length ? (
          <ul className="grid gap-2 text-sm">
            {list.map((d) => (
              <li key={String(d._id)}>
                <Link href={`/admin/labo/dialogues/${d._id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-border px-4 py-3 hover:bg-brand-soft">
                  <MessagesSquare className="size-4 text-primary" aria-hidden />
                  <span className="font-semibold text-brand-deep">{d.title}</span>
                  {d.level && <Pill tone="blue">{d.level}</Pill>}
                  <span className="text-muted-foreground">
                    {d.lines.length} lines · {d.speakers.map((x) => x.name).join(", ") || "no speakers yet"} · updated {fmtDate(d.updatedAt)}
                  </span>
                  <span className="ml-auto">{audioFresh(d) ? <Pill tone="green">Audio · {fmtS(d.durationS)}</Pill> : d.mediaId ? <Pill tone="amber">Audio out of date</Pill> : <Pill tone="grey">No audio</Pill>}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>No dialogues yet.</EmptyState>
        )}
      </Card>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Dialogues />
    </Suspense>
  );
}
