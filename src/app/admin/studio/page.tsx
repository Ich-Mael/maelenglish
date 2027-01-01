import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AudioLines, BookOpen, BookText, PieChart } from "lucide-react";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { SERIES_MAX, currentCharter, recentRuns, seriesActivities, usage } from "@/lib/studio/service";
import { ACTIVITY_INFO, isActivityType } from "@/lib/lab/types";
import { Card, EmptyState, PageHeader, btn, fmtDate } from "@/components/admin/ui";
import { PageSkeleton } from "@/components/learn/ui";
import { GenerateForm } from "@/components/admin/studio/generate-form";

export const metadata: Metadata = { title: "Content Studio" };

const usd = (micros: number) => `$${(micros / 1_000_000).toFixed(2)}`;

async function Studio({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const seriesId = typeof sp.series === "string" ? sp.series : "";
  const failed = typeof sp.failed === "string" ? sp.failed : "";
  const me = await requireStaff("/admin/studio");
  if (!can.useStudio(actorOf(me))) redirect("/admin");
  const [u, runs, { version }, series] = await Promise.all([usage(), recentRuns(), currentCharter(), seriesId ? seriesActivities(seriesId) : Promise.resolve([])]);
  const noKey = process.env.NODE_ENV === "production" && !process.env.ANTHROPIC_API_KEY;
  return (
    <div className="grid max-w-5xl gap-5">
      <PageHeader
        title="Content Studio"
        subtitle="The AI writes a draft Lab activity that follows the context charter, then checks it: context, answer key, level. You review and edit it in the Lab; nothing reaches learners until you set it « Ready »."
        actions={
          <>
            <Link href="/admin/studio/audio" className={btn.secondary}>
              <AudioLines className="size-4" aria-hidden /> Audio scripts
            </Link>
            <Link href="/admin/studio/livre" className={btn.secondary}>
              <BookOpen className="size-4" aria-hidden /> Import a book chapter
            </Link>
            <Link href="/admin/studio/charte" className={btn.secondary}>
              <BookText className="size-4" aria-hidden /> Context charter · v{version}
            </Link>
            <Link href="/admin/studio/repartition" className={btn.secondary}>
              <PieChart className="size-4" aria-hidden /> Coverage
            </Link>
          </>
        }
      />
      <p className="flex flex-wrap gap-x-6 gap-y-1 rounded-2xl bg-brand-soft px-4 py-3 text-sm text-brand-deep">
        <span>
          Today: <strong>{u.today}</strong> / {u.limit} AI runs
        </span>
        <span>
          This month: <strong>{usd(u.monthCostMicros)}</strong> ({u.monthRuns} runs)
        </span>
        {process.env.NODE_ENV !== "production" && !process.env.ANTHROPIC_API_KEY && <span className="font-semibold">Development without ANTHROPIC_API_KEY: placeholder drafts.</span>}
      </p>
      {series.length > 0 && (
        <Card title="Your series" description="Written on the same topic, level and context. Open each one to read it, fix it and set it « Ready ».">
          <ul className="grid gap-2 text-sm">
            {series.map((a) => (
              <li key={String(a._id)} className="flex flex-wrap items-center gap-3">
                <Link href={`/admin/labo/${a._id}#studio`} className="font-semibold text-primary underline">
                  {a.title}
                </Link>
                {isActivityType(a.type) && <span className="text-muted-foreground">{ACTIVITY_INFO[a.type].label}</span>}
                <span className="text-xs font-bold">{a.status === "ready" ? "Ready" : "Draft"}</span>
              </li>
            ))}
          </ul>
          {failed && <p className="mt-3 text-sm font-semibold text-coral-dark">Not written: {failed}</p>}
        </Card>
      )}
      <Card title="New content">
        <GenerateForm seriesMax={SERIES_MAX} disabled={noKey ? "The Studio needs ANTHROPIC_API_KEY." : u.today >= u.limit ? `Daily limit reached (${u.limit} AI runs). It resets tomorrow.` : undefined} />
      </Card>
      <Card title="Recent generations">
        {runs.length ? (
          <ul className="grid gap-2 text-sm">
            {runs.map((r) => (
              <li key={String(r._id)} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border pb-2 last:border-0">
                <span className="text-muted-foreground tabular-nums">{fmtDate(r.createdAt)}</span>
                {r.activityId ? (
                  <Link href={`/admin/labo/${r.activityId._id}#studio`} className="font-semibold text-primary underline">
                    {r.activityId.title}
                  </Link>
                ) : (
                  <span className="font-semibold text-coral-dark">Failed{r.error ? `: ${r.error}` : ""}</span>
                )}
                {r.activityId && isActivityType(r.activityId.type) && <span className="text-muted-foreground">{ACTIVITY_INFO[r.activityId.type].label}</span>}
                {r.activityId && <span className="text-xs font-bold">{r.activityId.status === "ready" ? "Ready" : "Draft"}</span>}
                <span className="ml-auto text-muted-foreground tabular-nums">{usd(r.costMicros ?? 0)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>Nothing generated yet.</EmptyState>
        )}
      </Card>
    </div>
  );
}

export default function Page(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Studio searchParams={props.searchParams} />
    </Suspense>
  );
}
