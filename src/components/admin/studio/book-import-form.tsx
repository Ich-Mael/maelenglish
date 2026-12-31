"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, FileText, Loader2 } from "lucide-react";
import { FormMessage } from "@/components/auth/form-parts";
import { Input, Select, btn } from "@/components/admin/ui";
import { CEFR_LEVELS } from "@/lib/lab/meta";
import { BOOK_MAX_PAGES, splitChapters, type BookChapter } from "@/lib/studio/book-pages";
import { startBookImportAction } from "@/app/admin/studio/livre/actions";
import { cn } from "cn";

/**
 * « Import a book chapter »: the PDF is read IN THE BROWSER (unpdf, loaded only here) — the file itself
 * never leaves the computer; only the text of the chosen chapter's pages is sent to the server.
 */
export function BookImportForm({ courses }: { courses: { id: string; title: string }[] }) {
  const router = useRouter();
  const [pages, setPages] = useState<string[]>([]);
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [bookTitle, setBookTitle] = useState("");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [courseId, setCourseId] = useState(courses.find((c) => /essentials/i.test(c.title))?.id ?? courses[0]?.id ?? "");
  const [level, setLevel] = useState("A1");

  async function read(file: File) {
    setError("");
    setReading(true);
    setChapters([]);
    setChosen(null);
    try {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
      const { text } = await extractText(pdf, { mergePages: false });
      const found = splitChapters(text);
      setPages(text);
      setChapters(found);
      setChosen(found[0]?.no ?? null);
      setBookTitle(file.name.replace(/\.pdf$/i, "").replace(/\((complete|complet)\)/i, "").replace(/\s+/g, " ").trim());
      if (!found.length) setError(text.join("").trim() ? "No « CHAPTER 01 » header was found in this PDF: the import needs the book's chapter headers." : "This PDF has no text (a scan?): export it from Canva as a PDF with text.");
    } catch (e) {
      console.error(e);
      setError("This file couldn't be read as a PDF.");
    } finally {
      setReading(false);
    }
  }

  const ch = chapters.find((c) => c.no === chosen);
  const tooLong = ch ? ch.to - ch.from + 1 > BOOK_MAX_PAGES : false;

  function submit() {
    if (!ch) return;
    setError("");
    start(async () => {
      const r = await startBookImportAction({
        courseId,
        level,
        bookTitle,
        chapterNo: ch.no,
        chapterTitle: ch.title,
        pages: pages.slice(ch.from - 1, ch.to).map((text, i) => ({ n: ch.from + i, text })),
      });
      if (r.error || !r.id) setError(r.error ?? "The import couldn't start.");
      else router.push(`/admin/studio/livre/${r.id}`);
    });
  }

  return (
    <div className="grid gap-4">
      <FormMessage error={error || undefined} />
      <label className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary/30 bg-brand-soft/40 px-4 py-8 text-center hover:border-primary", reading && "pointer-events-none opacity-70")}>
        {reading ? <Loader2 className="size-7 animate-spin text-primary" aria-hidden /> : <FileText className="size-7 text-primary" aria-hidden />}
        <span className="font-semibold text-brand-deep">{reading ? "Reading the PDF…" : pages.length ? "Choose another PDF" : "Choose the book's PDF"}</span>
        <span className="text-sm text-muted-foreground">Read on this computer: only the chosen chapter&apos;s text is sent.</span>
        <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
      </label>

      {chapters.length > 0 && (
        <>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">
              Chapter to import ({pages.length} pages, {chapters.length} chapters found)
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {chapters.map((c) => (
                <label key={c.no} className={cn("flex items-center gap-3 rounded-xl border p-3 text-sm", chosen === c.no ? "border-primary bg-brand-soft/60" : "border-border")}>
                  <input type="radio" name="chapter" checked={chosen === c.no} onChange={() => setChosen(c.no)} className="size-4 accent-primary" />
                  <BookOpen className="size-4 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-brand-deep">
                      {c.no}. {c.title}
                    </span>
                    <span className="text-muted-foreground">
                      Pages {c.from}–{c.to}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-[2fr_2fr_1fr]">
            <Input label="Book" name="bookTitle" value={bookTitle} onChange={(e) => setBookTitle(e.target.value)} />
            <Select label="Into the course" name="courseId" value={courseId} onChange={(e) => setCourseId(e.target.value)} options={courses.map((c) => ({ value: c.id, label: c.title }))} />
            <Select label="Level" name="level" value={level} onChange={(e) => setLevel(e.target.value)} options={CEFR_LEVELS.map((l) => ({ value: l, label: l }))} />
          </div>
          {tooLong && <p className="text-sm font-semibold text-coral-dark">This chapter has more than {BOOK_MAX_PAGES} pages: the import takes {BOOK_MAX_PAGES} at most.</p>}
          <div>
            <button type="button" onClick={submit} disabled={pending || !ch || !courseId || tooLong} className={btn.primary}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Make the plan of chapter {ch?.no}
            </button>
            <p className="mt-2 text-sm text-muted-foreground">The AI reads the chapter and proposes its units, lessons, activities and speaking challenges. Nothing is created before you check the plan.</p>
          </div>
        </>
      )}
    </div>
  );
}

/** Reloads the page's data every few seconds while an import is running. */
export function AutoRefresh({ every = 5000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), every);
    return () => clearInterval(t);
  }, [router, every]);
  return null;
}
