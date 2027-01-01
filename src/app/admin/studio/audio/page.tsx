import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { listScripts } from "@/lib/studio/audio-scripts";
import { Card, EmptyState, PageHeader, fmtDate } from "@/components/admin/ui";
import { PageSkeleton } from "@/components/learn/ui";
import { ScriptsImportForm } from "@/components/admin/studio/scripts-import-form";
import { usd } from "../livre/status";

export const metadata: Metadata = { title: "Audio scripts" };

async function Scripts() {
  await connection();
  const me = await requireStaff("/admin/studio/audio");
  if (!can.useStudio(actorOf(me))) redirect("/admin");
  const books = await listScripts();
  return (
    <div className="grid max-w-5xl gap-5">
      <PageHeader
        back={{ href: "/admin/studio", label: "Content Studio" }}
        title="Audio scripts"
        subtitle="Your book's listening scripts become audio: drop the scripts PDF, give each character an ElevenLabs voice once, then generate each track as a real dialogue. A track can then be used by a listening activity (for example one the book import wrote)."
      />
      <Card title="Add scripts" description="Start a book with its first track PDF; add the next ones from the book's page.">
        <ScriptsImportForm />
      </Card>
      <Card title="Books">
        {books.length ? (
          <ul className="grid gap-2 text-sm">
            {books.map((b) => (
              <li key={String(b._id)}>
                <Link href={`/admin/studio/audio/${b._id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-border px-4 py-3 hover:bg-brand-soft">
                  <span className="font-semibold text-brand-deep">{b.bookTitle}</span>
                  <span className="text-muted-foreground">
                    {b.tracks.filter((t) => t.mediaId).length} / {b.tracks.length} tracks with audio · {usd(b.costMicros ?? 0)} · updated {fmtDate(b.updatedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>No scripts yet.</EmptyState>
        )}
      </Card>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Scripts />
    </Suspense>
  );
}
