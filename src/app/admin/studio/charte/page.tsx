import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { charterVersions, currentCharter } from "@/lib/studio/service";
import { SETTINGS, SETTING_LABEL } from "@/lib/studio/charter";
import { Card, Input, PageHeader, TextArea, fmtDate } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { PageSkeleton } from "@/components/learn/ui";
import { saveCharterAction } from "../actions";

export const metadata: Metadata = { title: "Context charter" };

async function Charter() {
  await connection();
  const me = await requireStaff("/admin/studio/charte");
  const actor = actorOf(me);
  if (!can.useStudio(actor)) redirect("/admin");
  const edit = can.manageStudio(actor);
  const [{ version, charter: c }, versions] = await Promise.all([currentCharter(), charterVersions()]);
  const nl = (xs: string[]) => xs.join("\n");
  const area = (label: string, name: string, value: string, hint?: string, rows = 6) => <TextArea label={label} name={name} defaultValue={value} rows={rows} hint={hint} readOnly={!edit} />;
  return (
    <div className="grid max-w-5xl gap-5">
      <PageHeader
        back={{ href: "/admin/studio", label: "Content Studio" }}
        title={`Context charter · version ${version}`}
        subtitle="What every generated activity must reflect: the learners' cities, transport, food, money, calendar and jobs, with English-speaking partners coming into them. It's sent with every generation and used by the context check. Each save is a new version; each activity records the version it was made with."
      />
      <AdminForm action={saveCharterAction}>
        <Card title="Settings: target share" description="Share of activities in each setting (the Coverage page flags a gap of more than 10 points). At A1-A2 the local setting always gets at least 80 %.">
          <div className="grid gap-4 sm:grid-cols-3">
            {SETTINGS.map((s) => (
              <Input key={s} label={`${SETTING_LABEL[s]} (%)`} name={`target_${s}`} type="number" min={0} max={100} defaultValue={Math.round(c.settingTargets[s] * 100)} readOnly={!edit} />
            ))}
          </div>
        </Card>
        <Card title="Places">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Main countries (ISO codes)" name="countries" defaultValue={c.countries.join(", ")} hint="E.g. BF, CI, SN" readOnly={!edit} />
            <div />
            {area("Cities: local", "cities_local", nl(c.cities.local), "One per line.")}
            {area("Cities: anglophone neighbours", "cities_regional", nl(c.cities.regional), "One per line.")}
            {area("Cities: abroad", "cities_abroad", nl(c.cities.abroad), "One per line.")}
          </div>
        </Card>
        <Card title="Daily life">
          <div className="grid gap-4 sm:grid-cols-2">
            {area("Transport: local and regional", "transport_local", nl(c.transport.allowedLocal), "One per line.")}
            {area("Transport: abroad only", "transport_abroad", nl(c.transport.abroadOnly), "Taught as travel vocabulary; never in the local setting.")}
            {area("Dishes", "food", nl(c.food), "One per line.")}
            {area("Drinks", "drinks", nl(c.drinks), "One per line.")}
            <Input label="Local currency" name="currency_local" defaultValue={c.currencies.local} readOnly={!edit} />
            <Input label="Currencies abroad" name="currency_abroad" defaultValue={c.currencies.abroad.join(", ")} readOnly={!edit} />
          </div>
          {area("Other facts (communication, climate, calendar, time zones…)", "dailyLife", nl(c.dailyLife), "One fact per line.", 10)}
        </Card>
        <Card title="Work">
          <div className="grid gap-4 sm:grid-cols-2">
            {area("Priority sectors", "sectors", nl(c.sectors), "One per line.")}
            {area("Typical situations", "situations", nl(c.situations), "One per line.")}
          </div>
          {area("Local names to vary", "localNames", c.localNames.join(", "), "Comma-separated.", 3)}
        </Card>
        <Card title="What to avoid">
          {area("Never", "forbidden", nl(c.forbidden), "One rule per line: given to the AI and checked by the context review.", 8)}
          {area("Words that don't fit the local setting", "notLocalWords", c.notLocalWords.join(", "), "Comma-separated. Found automatically in activities set at home (tram, snow, dollars…); « $ » catches dollar amounts.", 3)}
        </Card>
        <Card title="Coach Ish's guidelines" description="Free text: tone, values, what you want learners to take away. Written in any language; given to the AI as it is.">
          {area("Guidelines", "guidelines", c.guidelines, undefined, 6)}
        </Card>
        {edit ? <Submit>Save as version {version + 1}</Submit> : <p className="text-sm text-muted-foreground">Only administrators edit the charter.</p>}
      </AdminForm>
      <Card title="Versions">
        <ul className="grid gap-1 text-sm">
          {versions.map((v) => (
            <li key={v.version} className="flex gap-3">
              <span className="font-bold tabular-nums">v{v.version}</span>
              <span className="text-muted-foreground">{v.createdAt ? fmtDate(v.createdAt) : ""}</span>
              <span>{v.createdBy ? `${v.createdBy.firstName ?? ""} ${v.createdBy.lastName ?? ""}`.trim() : v.version === 1 ? "Initial charter" : ""}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Charter />
    </Suspense>
  );
}
