import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Course } from "@/models";
import { actorOf, requireStaff, visibleCourseIds } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { listImports, type BookItem } from "@/lib/studio/book";
import { Card, EmptyState, PageHeader, Pill, fmtDate } from "@/components/admin/ui";
import { PageSkeleton } from "@/components/learn/ui";
import { BookImportForm } from "@/components/admin/studio/book-import-form";
import { STATUS_LABEL, STATUS_TONE, usd } from "./status";

export const metadata: Metadata = { title: "Import a book chapter" };

async function BookImports() {
  await connection();
  const me = await requireStaff("/admin/studio/livre");
  if (!can.useStudio(actorOf(me))) redirect("/admin");
  const ids = await visibleCourseIds(me);
  const [courses, imports] = await Promise.all([Course.find(ids ? { _id: { $in: ids } } : {}).sort({ title: 1 }).select("title").lean(), listImports()]);
  const noKey = process.env.NODE_ENV === "production" && !process.env.ANTHROPIC_API_KEY;
  return (
    <div className="grid max-w-5xl gap-5">
      <PageHeader
        back={{ href: "/admin/studio", label: "Content Studio" }}
        title="Import a book chapter"
        subtitle="A chapter of your book becomes a module of a course, kept as it is in the book: one unit per section, each with its lesson, its activities (from the book's exercises) and a speaking challenge. Everything is created as drafts: learners see nothing until you set the activities « Ready »."
      />
      <Card title="New import">
        {noKey ? <p className="text-sm font-semibold text-coral-dark">The import needs ANTHROPIC_API_KEY.</p> : courses.length ? <BookImportForm courses={courses.map((c) => ({ id: String(c._id), title: c.title }))} /> : <EmptyState>Create the course first (Courses → New course), then import its chapters.</EmptyState>}
      </Card>
      <Card title="Chapters imported">
        {imports.length ? (
          <ul className="grid gap-2 text-sm">
            {imports.map((d) => {
              const items = d.items as BookItem[];
              const sel = items.filter((i) => i.selected);
              return (
                <li key={String(d._id)} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border pb-2 last:border-0">
                  <Link href={`/admin/studio/livre/${d._id}`} className="font-semibold text-primary underline">
                    Chapter {d.chapterNo} · {d.chapterTitle || "untitled"}
                  </Link>
                  <span className="text-muted-foreground">{d.courseId?.title ?? "course deleted"}</span>
                  <Pill tone={STATUS_TONE[d.status]}>{STATUS_LABEL[d.status]}</Pill>
                  {sel.length > 0 && d.status !== "planned" && (
                    <span className="text-muted-foreground">
                      {sel.filter((i) => i.status === "done").length} / {sel.length} written
                    </span>
                  )}
                  <span className="ml-auto text-muted-foreground tabular-nums">
                    {fmtDate(d.createdAt)} · {usd(d.costMicros ?? 0)}
                  </span>
                  <Link href={`/admin/studio/livre/${d._id}#delete`} className="text-xs font-semibold text-destructive hover:underline">
                    Delete…
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState>No chapter imported yet.</EmptyState>
        )}
      </Card>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BookImports />
    </Suspense>
  );
}
