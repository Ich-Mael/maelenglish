import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { AlertTriangle, BookOpen, Check, CircleDashed, Loader2, MessagesSquare, Mic, Trash2, X } from "lucide-react";
import { actorOf, courseFor, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { activityStatuses, isStale, getImport, type BookItem, type StoredPlan } from "@/lib/studio/book";
import { ACTIVITY_INFO, isActivityType } from "@/lib/lab/types";
import { AdminForm, Submit } from "@/components/admin/forms";
import { Card, PageHeader, Pill, TextArea } from "@/components/admin/ui";
import { PageSkeleton } from "@/components/learn/ui";
import { AutoRefresh } from "@/components/admin/studio/book-import-form";
import { addFinalesAction, bookAudioAction, buildAction, deleteImportAction, replanAction, rewriteItemAction } from "../actions";
import { STATUS_LABEL, STATUS_TONE, usd } from "../status";

export const metadata: Metadata = { title: "Book chapter import" };

const typeLabel = (it: BookItem) => (it.kind === "lesson" ? "Lesson" : it.kind === "challenge" ? "Speaking challenge" : it.kind === "finale" ? "Finale · Talk with Team Ish" : isActivityType(it.type) ? ACTIVITY_INFO[it.type].label : it.type);

async function ImportPage({ params }: { params: Promise<{ importId: string }> }) {
  await connection();
  const { importId } = await params;
  const me = await requireStaff(`/admin/studio/livre/${importId}`);
  if (!can.useStudio(actorOf(me))) redirect("/admin");
  const d = await getImport(importId);
  if (!d) notFound();
  const courseId = d.courseId ? String(d.courseId._id) : "";
  if (!courseId || !(await courseFor(me, courseId, "edit"))) notFound();
  const plan = d.plan as StoredPlan | null;
  const items = d.items as BookItem[];
  const statuses = await activityStatuses(items);
  const stale = isStale(d);
  const running = (d.status === "planning" || d.status === "building") && !stale;
  const sel = items.filter((i) => i.selected);
  const done = sel.filter((i) => i.status === "done").length;
  const failed = sel.filter((i) => i.status === "failed");
  const notWritten = sel.filter((i) => i.status !== "done").length;
  const planning = d.status === "planned";
  const hidden = <input type="hidden" name="importId" value={String(d._id)} />;

  return (
    <div className="grid max-w-5xl gap-5">
      {running && <AutoRefresh />}
      <PageHeader
        back={{ href: "/admin/studio/livre", label: "Book imports" }}
        title={`Chapter ${d.chapterNo} · ${d.chapterTitle || "untitled"}`}
        subtitle={
          <>
            {d.bookTitle} → <strong>{d.courseId?.title}</strong> · level {d.level} · AI cost {usd(d.costMicros ?? 0)}
          </>
        }
        actions={<Pill tone={stale ? "red" : STATUS_TONE[d.status]}>{stale ? "Interrupted" : STATUS_LABEL[d.status]}</Pill>}
      />

      {d.status === "planning" && (
        <Card>
          <p className="flex items-center gap-2 text-sm font-semibold text-brand-deep">
            <Loader2 className="size-4 animate-spin" aria-hidden /> The AI is reading the chapter and making its plan (about a minute). This page updates by itself.
          </p>
        </Card>
      )}

      {d.error && (
        <p role="alert" className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {d.error}
        </p>
      )}

      {!plan && d.status === "failed" && (
        <AdminForm action={replanAction}>
          {hidden}
          <div>
            <Submit>Make the plan again</Submit>
          </div>
        </AdminForm>
      )}

      {plan && (d.status === "building" || d.status === "done" || d.status === "failed") && (
        <Card
          title={running ? `Writing… ${done} / ${sel.length}` : `${done} / ${sel.length} written`}
          description={
            running
              ? "The AI writes each part, then the Studio checks every activity (answer key, level). Then everything goes into the units in the book's order. This page updates by itself; you can leave it."
              : "Next: open each activity, read it, fix what the checks point out, then set it « Ready » in the Lab. A unit appears to learners once its activities and its speaking challenge are « Ready »."
          }
        >
          <div className="flex flex-wrap gap-2">
            {d.moduleId && (
              <Link href={`/admin/cours/${courseId}/modules/${d.moduleId}`} className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-brand-deep hover:bg-brand-soft">
                <BookOpen className="size-4" aria-hidden /> Open the module
              </Link>
            )}
            {!running && (failed.length > 0 || notWritten > 0 || stale) && (
              <AdminForm action={buildAction} className="contents">
                {hidden}
                <Submit>{stale ? "Resume" : `Write what's missing (${notWritten})`}</Submit>
              </AdminForm>
            )}
            {!running && d.moduleId && plan.units.some((_, i) => !items.some((it) => it.key === `u${i}-finale`)) && (
              <AdminForm action={addFinalesAction} className="contents">
                {hidden}
                <Submit variant="secondary">
                  <MessagesSquare className="size-4" aria-hidden /> Add a Talk with Team Ish finale to each unit
                </Submit>
              </AdminForm>
            )}
            {!running && items.some((i) => i.activityId && (i.type === "listen_choose" || i.type === "dictation")) && (
              <AdminForm action={bookAudioAction} className="contents">
                {hidden}
                <Submit variant="secondary">
                  <Mic className="size-4" aria-hidden /> Generate the missing audio
                </Submit>
              </AdminForm>
            )}
          </div>
        </Card>
      )}

      {plan && (
        <PlanWrap planning={planning}>
          {hidden}
          {planning && <input type="hidden" name="selection" value="1" />}
          <div className="rounded-2xl bg-brand-soft px-4 py-3 text-sm text-brand-deep">
            <p className="font-heading text-lg font-extrabold">{plan.moduleTitle}</p>
            <p>{plan.moduleSummary}</p>
            {planning && <p className="mt-2 text-muted-foreground">Untick what you don&apos;t want, then « Write the content ». Each unit needs its lesson, at least 2 activities and its speaking challenge to be shown to learners.</p>}
          </div>
          {plan.units.map((u, i) => {
            const mine = items.filter((it) => it.unit === i);
            return (
              <Card key={i} title={`Unit ${i + 1} · ${u.title}`} description={`Pages ${u.pages}${u.objectives.length ? ` · ${u.objectives.join(" · ")}` : ""}`}>
                <ul className="grid gap-1.5">
                  {mine.map((it) => (
                    <li key={it.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border px-3 py-2 text-sm">
                      {planning ? <input type="checkbox" name="keep" value={it.key} defaultChecked={it.selected} aria-label={`Keep ${it.title}`} className="size-4 accent-primary" /> : <ItemIcon it={it} running={running} />}
                      <span className="w-36 shrink-0 text-xs font-bold text-muted-foreground uppercase">{typeLabel(it)}</span>
                      <span className="min-w-0 flex-1">
                        <ItemTitle it={it} courseId={courseId} status={statuses.get(it.activityId)} />
                        <span className="block text-xs text-muted-foreground">{it.source}</span>
                        {it.error && <span className="block text-xs font-semibold text-destructive">{it.error}</span>}
                        {!planning && !running && it.selected && it.status === "done" && statuses.get(it.activityId) !== "ready" && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-xs font-semibold text-primary">Write again</summary>
                            <AdminForm action={rewriteItemAction} className="mt-2">
                              {hidden}
                              <input type="hidden" name="key" value={it.key} />
                              <TextArea label="What should change? (optional)" name="note" rows={2} placeholder="e.g. One speaker only: the learner leaves a voicemail." />
                              <div>
                                <Submit variant="secondary">Write a new version</Submit>
                              </div>
                            </AdminForm>
                          </details>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
          {plan.skipped.length > 0 && (
            <Card title="Left out of the book" description="Exercises the AI didn't turn into activities.">
              <ul className="grid gap-1 text-sm">
                {plan.skipped.map((s, k) => (
                  <li key={k}>
                    <strong>{s.source}</strong> — {s.reason}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {planning && (
            <div className="flex flex-wrap gap-2">
              <Submit>Write the content</Submit>
            </div>
          )}
        </PlanWrap>
      )}
      {planning && (
        <AdminForm action={replanAction}>
          {hidden}
          <div>
            <Submit variant="secondary" confirm="Make a new plan? This one will be replaced.">
              Make the plan again
            </Submit>
          </div>
        </AdminForm>
      )}
      {!running && (
        <div id="delete" className="scroll-mt-24">
          <Card title="Delete this import">
            <div className="grid gap-4 sm:grid-cols-2">
              <AdminForm action={deleteImportAction}>
                {hidden}
                <p className="text-sm text-muted-foreground">Removes it from the list of imports. The module, its units, lessons and activities stay in the course, as they are.</p>
                <div>
                  <Submit variant="secondary" confirm="Remove this import from the list? What it wrote stays in the course.">
                    <Trash2 className="size-4" aria-hidden /> Remove from the list
                  </Submit>
                </div>
              </AdminForm>
              <AdminForm action={deleteImportAction}>
                {hidden}
                <input type="hidden" name="withContent" value="1" />
                <p className="text-sm text-muted-foreground">Also deletes what it wrote: the module (units, lessons, steps) and its Lab activities not used elsewhere. Refused once any of it is live (an activity « Ready », or learners who worked in the module).</p>
                <div>
                  <Submit variant="danger" confirm="Delete this import AND the module and draft activities it wrote? This can't be undone.">
                    <Trash2 className="size-4" aria-hidden /> Delete with what it wrote
                  </Submit>
                </div>
              </AdminForm>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

/** While planning the plan is the form (ticks + « Write the content »); afterwards a plain block, so each part can have its own form. */
function PlanWrap({ planning, children }: { planning: boolean; children: React.ReactNode }) {
  return planning ? <AdminForm action={buildAction}>{children}</AdminForm> : <div className="grid gap-4">{children}</div>;
}

function ItemIcon({ it, running }: { it: BookItem; running: boolean }) {
  if (!it.selected) return <X className="size-4 text-muted-foreground" aria-label="Left out" />;
  if (it.status === "done") return <Check className="size-4 text-primary" aria-label="Written" />;
  if (it.status === "failed") return <AlertTriangle className="size-4 text-destructive" aria-label="Failed" />;
  return running ? <Loader2 className="size-4 animate-spin text-primary" aria-label="Waiting" /> : <CircleDashed className="size-4 text-muted-foreground" aria-label="Not written" />;
}

function ItemTitle({ it, courseId, status }: { it: BookItem; courseId: string; status?: string }) {
  const cls = "font-semibold text-primary underline";
  if (it.activityId)
    return (
      <span className="flex flex-wrap items-center gap-2">
        <Link href={`/admin/labo/${it.activityId}${it.kind === "activity" || it.kind === "finale" ? "#studio" : ""}`} className={cls}>
          {it.title}
        </Link>
        {status && <Pill tone={status === "ready" ? "green" : "grey"}>{status === "ready" ? "Ready" : "Draft"}</Pill>}
      </span>
    );
  if (it.stepId)
    return (
      <Link href={`/admin/cours/${courseId}/etapes/${it.stepId}`} className={cls}>
        {it.lesson?.title ?? it.title}
      </Link>
    );
  return <span className={it.selected ? "font-semibold text-brand-deep" : "text-muted-foreground line-through"}>{it.title}</span>;
}

export default function Page(props: { params: Promise<{ importId: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ImportPage params={props.params} />
    </Suspense>
  );
}
