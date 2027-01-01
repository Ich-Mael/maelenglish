"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileAudio, Loader2 } from "lucide-react";
import { FormMessage } from "@/components/auth/form-parts";
import { Input, btn } from "@/components/admin/ui";
import { parseScripts, type ParsedTrack, type PdfItem } from "@/lib/studio/script-pages";
import { importScriptsAction } from "@/app/admin/studio/audio/actions";
import { cn } from "cn";

const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * « Audio scripts »: the scripts PDF is read in the browser (unpdf, with each text's position); only
 * the tracks are sent. One track PDF at a time is fine: saving adds / updates those tracks and keeps
 * the book's others. On a book's page `book` fixes the title and the page refreshes after saving.
 */
export function ScriptsImportForm({ book }: { book?: string }) {
  const router = useRouter();
  const [tracks, setTracks] = useState<ParsedTrack[]>([]);
  const [bookTitle, setBookTitle] = useState(book ?? "");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  /** One PDF with every track, or one PDF per track (select them all at once). */
  async function read(files: File[]) {
    setError("");
    setReading(true);
    setTracks([]);
    try {
      const { getDocumentProxy } = await import("unpdf");
      const pages: PdfItem[][] = [];
      for (const file of files) {
        const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
        for (let i = 1; i <= pdf.numPages; i++) {
          const tc = await (await pdf.getPage(i)).getTextContent();
          pages.push(tc.items.flatMap((it) => ("str" in it ? [{ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number }] : [])));
        }
      }
      const r = parseScripts(pages);
      setTracks(r.tracks);
      const fromName = files[0].name.replace(/\.pdf$/i, "").replace(/\s*[-–]\s*(Listening Scripts|Track\s.*)$/i, "").trim();
      if (!book) setBookTitle(titleCase(r.bookTitle) || fromName);
      if (!r.tracks.length) setError("No track found: each one should start with « Track 1.1 » and its title, then one line per turn with the speaker's name.");
    } catch (e) {
      console.error(e);
      setError("This file couldn't be read as a PDF.");
    } finally {
      setReading(false);
    }
  }

  function submit() {
    setError("");
    start(async () => {
      const r = await importScriptsAction({ bookTitle, tracks });
      if (r.error || !r.id) setError(r.error ?? "The scripts couldn't be saved.");
      else if (book) {
        setTracks([]);
        router.refresh();
      } else router.push(`/admin/studio/audio/${r.id}`);
    });
  }

  const people = [...new Set(tracks.flatMap((t) => t.lines.map((l) => l.speaker)))];
  return (
    <div className="grid gap-4">
      <FormMessage error={error || undefined} />
      <label className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary/30 bg-brand-soft/40 px-4 py-8 text-center hover:border-primary", reading && "pointer-events-none opacity-70")}>
        {reading ? <Loader2 className="size-7 animate-spin text-primary" aria-hidden /> : <FileAudio className="size-7 text-primary" aria-hidden />}
        <span className="font-semibold text-brand-deep">{reading ? "Reading the PDF…" : tracks.length ? "Choose another PDF" : book ? "Choose a track PDF" : "Choose a scripts PDF"}</span>
        <span className="text-sm text-muted-foreground">One track at a time (or a PDF with several tracks). Read on this computer: only the tracks&apos; text is sent.</span>
        <input type="file" multiple accept="application/pdf,.pdf" className="sr-only" onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = ""; // the same file can be chosen again
            if (files.length) void read(files);
          }}
        />
      </label>
      {tracks.length > 0 && (
        <>
          <p className="text-sm text-brand-deep">
            <strong>{tracks.length === 1 ? "1 track" : `${tracks.length} tracks`}</strong> found, {people.length} characters: {people.join(", ")}.
          </p>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {tracks.map((t) => (
              <li key={t.no} className="rounded-xl border border-border px-3 py-2">
                <strong>Track {t.no}</strong> · {t.title}
                <span className="block text-xs text-muted-foreground">
                  Chapter {t.chapterNo} · page {t.page || "—"} · {t.lines.length} lines
                </span>
              </li>
            ))}
          </ul>
          {!book && <Input label="Book" name="bookTitle" value={bookTitle} onChange={(e) => setBookTitle(e.target.value)} hint="A book that already exists gets these tracks added (or updated): its other tracks, voices and unchanged audio are kept." />}
          <div>
            <button type="button" onClick={submit} disabled={pending || !bookTitle.trim()} className={btn.primary}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {book ? `Add to ${book}` : tracks.length === 1 ? "Save the track" : `Save the ${tracks.length} tracks`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
