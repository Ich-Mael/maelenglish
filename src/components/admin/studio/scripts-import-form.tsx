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

/** « Audio scripts »: the scripts PDF is read in the browser (unpdf, with each text's position); only the tracks are sent. */
export function ScriptsImportForm() {
  const router = useRouter();
  const [tracks, setTracks] = useState<ParsedTrack[]>([]);
  const [bookTitle, setBookTitle] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  async function read(file: File) {
    setError("");
    setReading(true);
    setTracks([]);
    try {
      const { getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
      const pages: PdfItem[][] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const tc = await (await pdf.getPage(i)).getTextContent();
        pages.push(tc.items.flatMap((it) => ("str" in it ? [{ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number }] : [])));
      }
      const r = parseScripts(pages);
      setTracks(r.tracks);
      setBookTitle(titleCase(r.bookTitle) || file.name.replace(/\.pdf$/i, "").replace(/[-–]\s*Listening Scripts/i, "").trim());
      if (!r.tracks.length) setError("No track found: each one should start with « Track 1.1 · title », then one line per turn with the speaker's name.");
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
      else router.push(`/admin/studio/audio/${r.id}`);
    });
  }

  const people = [...new Set(tracks.flatMap((t) => t.lines.map((l) => l.speaker)))];
  return (
    <div className="grid gap-4">
      <FormMessage error={error || undefined} />
      <label className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary/30 bg-brand-soft/40 px-4 py-8 text-center hover:border-primary", reading && "pointer-events-none opacity-70")}>
        {reading ? <Loader2 className="size-7 animate-spin text-primary" aria-hidden /> : <FileAudio className="size-7 text-primary" aria-hidden />}
        <span className="font-semibold text-brand-deep">{reading ? "Reading the PDF…" : tracks.length ? "Choose another PDF" : "Choose the listening scripts PDF"}</span>
        <span className="text-sm text-muted-foreground">Read on this computer: only the tracks&apos; text is sent.</span>
        <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
      </label>
      {tracks.length > 0 && (
        <>
          <p className="text-sm text-brand-deep">
            <strong>{tracks.length} tracks</strong> found, {people.length} characters: {people.join(", ")}.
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
          <Input label="Book" name="bookTitle" value={bookTitle} onChange={(e) => setBookTitle(e.target.value)} hint="The same title again updates the book's tracks: voices and unchanged audio are kept." />
          <div>
            <button type="button" onClick={submit} disabled={pending || !bookTitle.trim()} className={btn.primary}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Save the {tracks.length} tracks
            </button>
          </div>
        </>
      )}
    </div>
  );
}
