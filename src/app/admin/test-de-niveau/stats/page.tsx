import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { itemStats } from "@/lib/placement/admin";
import { PageHeader } from "@/components/admin/ui";
import { PageSkeleton } from "@/components/learn/ui";
import { cn } from "cn";

export const metadata: Metadata = { title: "Placement test · item statistics" };

const p = (x: number) => `${Math.round(x * 100)} %`;

/** Item statistics (spec §9.4): read them after ~50 tests to spot items too easy, too hard or ambiguous. */
async function Stats() {
  const me = await requireStaff("/admin/test-de-niveau/stats");
  if (!can.viewPlacement(actorOf(me))) redirect("/admin");
  await connection();
  const s = await itemStats();
  const flag = (it: (typeof s.items)[number]) =>
    s.attempts < 20 ? "" : it.success > 0.95 ? "Too easy?" : it.success < 0.1 ? "Too hard?" : it.correlation !== null && it.correlation < 0.1 ? "Ambiguous?" : "";
  return (
    <div className="grid max-w-6xl gap-5">
      <PageHeader back={{ href: "/admin/test-de-niveau", label: "Placement tests" }} title="Item statistics" subtitle={`${s.attempts} finished test(s). Success rate, « Je ne sais pas » rate and the item–total correlation (point-biserial: below 0.1 the item doesn't separate strong and weak candidates). Meaningful after about 50 tests.`} />
      <div className="overflow-x-auto rounded-2xl border border-border bg-card p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 pr-3">Item</th>
              <th className="py-1 pr-3">Test</th>
              <th className="py-1 pr-3">Level</th>
              <th className="py-1 pr-3">Question</th>
              <th className="py-1 pr-3">Success</th>
              <th className="py-1 pr-3">Don&apos;t know</th>
              <th className="py-1 pr-3">Correlation</th>
              <th className="py-1">Check</th>
            </tr>
          </thead>
          <tbody>
            {s.items.map((it) => (
              <tr key={it.id} className="border-t border-border align-top">
                <td className="py-1.5 pr-3 font-semibold">{it.id}</td>
                <td className="py-1.5 pr-3 text-muted-foreground">{it.form}</td>
                <td className="py-1.5 pr-3">{it.cefr}</td>
                <td className="py-1.5 pr-3" lang="en">
                  {it.stem}
                </td>
                <td className="py-1.5 pr-3 tabular-nums">{s.attempts ? p(it.success) : "—"}</td>
                <td className="py-1.5 pr-3 tabular-nums">{s.attempts ? p(it.dontKnow) : "—"}</td>
                <td className="py-1.5 pr-3 tabular-nums">{it.correlation ?? "—"}</td>
                <td className={cn("py-1.5 font-semibold", flag(it) && "text-coral-dark")}>{flag(it)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Stats />
    </Suspense>
  );
}
