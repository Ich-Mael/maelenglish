import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { coverage, type CoverageGroup } from "@/lib/studio/service";
import { COUNTRY_NAME, SETTINGS, SETTING_LABEL, VARIETY_LABEL, type Setting, type Variety } from "@/lib/studio/charter";
import { Card, EmptyState, PageHeader } from "@/components/admin/ui";
import { PageSkeleton } from "@/components/learn/ui";
import { cn } from "cn";

export const metadata: Metadata = { title: "Content coverage" };

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

function Groups({ groups, targets }: { groups: CoverageGroup[]; targets: Record<Setting, number> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th className="py-1 pr-3" />
            <th className="py-1 pr-3">Activities</th>
            {SETTINGS.map((s) => (
              <th key={s} className="py-1 pr-3">
                {SETTING_LABEL[s]} <span className="font-normal">(target {Math.round(targets[s] * 100)} %)</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.key} className="border-t border-border">
              <td className="py-1.5 pr-3 font-semibold">{g.label}</td>
              <td className="py-1.5 pr-3 tabular-nums">{g.total}</td>
              {SETTINGS.map((s) => (
                <td key={s} className={cn("py-1.5 pr-3 tabular-nums", g.off.includes(s) && "font-bold text-coral-dark")}>
                  {pct(g.settings[s], g.total)} % <span className="font-normal text-muted-foreground">({g.settings[s]})</span>
                  {g.off.includes(s) && <span className="ml-1 text-xs">{g.settings[s] / g.total > targets[s] ? "too many" : "too few"}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Coverage() {
  await connection();
  const me = await requireStaff("/admin/studio/repartition");
  if (!can.useStudio(actorOf(me))) redirect("/admin");
  const c = await coverage();
  const total = c.overall.total;
  return (
    <div className="grid max-w-5xl gap-5">
      <PageHeader
        back={{ href: "/admin/studio", label: "Content Studio" }}
        title="Coverage"
        subtitle="Settings, countries and English varieties of the ready Lab activities that have a context, compared with the charter's targets. A setting more than 10 points away from its target is in red (at A1-A2, the local target is at least 80 %)."
      />
      {c.untagged > 0 && <p className="rounded-2xl bg-brand-soft px-4 py-3 text-sm text-brand-deep">{c.untagged} ready activities have no context yet: tag them on their Lab page (Content Studio panel) to count them here.</p>}
      {total ? (
        <>
          <Card title="By level">
            <Groups groups={[c.overall, ...c.byLevel]} targets={c.targets} />
          </Card>
          {c.byTheme.length > 0 && (
            <Card title="By theme">
              <Groups groups={c.byTheme} targets={c.targets} />
            </Card>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <Card title="Countries">
              <ul className="grid gap-1 text-sm">
                {c.countries.map(([k, n]) => (
                  <li key={k} className="flex justify-between gap-3">
                    <span>{COUNTRY_NAME[k] ?? k}</span>
                    <span className="tabular-nums">
                      {n} · {pct(n, total)} %
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="English varieties">
              <ul className="grid gap-1 text-sm">
                {c.varieties.map(([k, n]) => (
                  <li key={k} className="flex justify-between gap-3">
                    <span>{VARIETY_LABEL[k as Variety] ?? k}</span>
                    <span className="tabular-nums">
                      {n} · {pct(n, total)} %
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      ) : (
        <EmptyState>No ready activity has a context yet.</EmptyState>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Coverage />
    </Suspense>
  );
}
