"use client";

import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { Input, TextArea, btn, inputCls } from "@/components/admin/ui";
import { parseScripts, pdfTextLines, scriptFromLines, type ParsedTrack, type PdfItem } from "@/lib/studio/script-pages";

/**
 * Title + script of a new Lab dialogue, with « Fill from a PDF » (owner request 2027-01-02): the PDF
 * is read in this browser (unpdf). A listening-scripts PDF (« Track 1.1 », speaker column) gives its
 * tracks (several: pick one); any other PDF gives its text, turned into « Name: text » lines when it
 * has them. Staff check the script, then create the dialogue.
 */
export function DialogueScriptFields() {
  const [title, setTitle] = useState("");
  const [script, setScript] = useState("");
  const [tracks, setTracks] = useState<ParsedTrack[]>([]);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState("");

  const pickTrack = (t: ParsedTrack) => {
    setTitle(t.title || `Track ${t.no}`);
    setScript(t.lines.map((l) => `${l.speaker}: ${l.text}`).join("\n"));
  };

  async function read(file: File) {
    setNote("");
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
      const found = parseScripts(pages).tracks;
      if (found.length) {
        setTracks(found);
        pickTrack(found[0]);
        setNote(found.length > 1 ? `${found.length} tracks in this PDF: pick the one you want below.` : "Script read from the PDF: check it, then create the dialogue.");
        return;
      }
      const text = scriptFromLines(pdfTextLines(pages));
      if (!text.trim()) return setNote("No text found in this PDF (a scanned picture can't be read): type or paste the script.");
      setScript(text);
      if (!title) setTitle(file.name.replace(/\.pdf$/i, "").trim());
      setNote(/^[^\n:]{1,32}:/m.test(text) ? "Script read from the PDF: check each line is « Name: what they say »." : "Text read from the PDF, but no « Name: » turns were found: put each turn on its own line as « Name: what they say ».");
    } catch (e) {
      console.error(e);
      setNote("This file couldn't be read as a PDF.");
    } finally {
      setReading(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <label className={`${btn.secondary} cursor-pointer ${reading ? "pointer-events-none opacity-60" : ""}`}>
          {reading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FileText className="size-4 text-primary" aria-hidden />}
          {reading ? "Reading the PDF…" : "Fill from a PDF"}
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void read(f);
            }}
          />
        </label>
        <span className="text-xs text-muted-foreground">Read on this computer: only the script is saved.</span>
      </div>
      {note && <p className="rounded-xl bg-brand-soft px-3 py-2 text-sm text-brand-deep">{note}</p>}
      {tracks.length > 1 && (
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Track</span>
          <select className={inputCls} onChange={(e) => pickTrack(tracks[Number(e.target.value)])}>
            {tracks.map((t, i) => (
              <option key={t.no} value={i}>
                Track {t.no} · {t.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <Input label="Title" name="title" required placeholder="A late delivery" value={title} onChange={(e) => setTitle(e.target.value)} />
      <TextArea label="Script" name="lines" rows={9} value={script} onChange={(e) => setScript(e.target.value)} placeholder={"Mark: Hi Awa, it's Mark from Bell Supplies.\nAwa: Hello Mark! How can I help you?"} />
    </>
  );
}
