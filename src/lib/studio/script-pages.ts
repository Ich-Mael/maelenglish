/*
 * Reads a book's listening-scripts PDF (pure, browser and server): the text items of each page with
 * their position (unpdf / pdf.js `getTextContent`) → chapters and tracks. Layout of the owner's
 * « English Boost » scripts: a chapter heading « 1 Getting to know each other », « Student's Book page
 * 17 », « Track 1.1 · Later at the forum », then one turn per line: the speaker in a left column, what
 * they say in a second column (a long turn wraps onto lines that start in that column).
 * Also the one-track-per-file layout (2027-01-01): « Track 1.1 » alone, the title on the next line,
 * then « Chapter 1: Getting to know each other · Student's Book page 17 », then the turns. Several
 * files = their pages given together (`parseScripts([...pagesOfFile1, ...pagesOfFile2])`).
 */

export type PdfItem = { str: string; x: number; y: number };
export type ParsedLine = { speaker: string; text: string };
export type ParsedTrack = { no: string; chapterNo: number; chapterTitle: string; page: string; title: string; lines: ParsedLine[] };

const TRACK = /^Track\s+(\d+(?:\.\d+)?)\s*[·•:–—-]\s*(.+)$/i;
const TRACK_ALONE = /^Track\s+(\d+(?:[.-]\d+)?)$/i;
const CHAPTER_LINE = /^Chapter\s+(\d{1,2})\s*[:.–—-]\s*(.+?)(?:\s*[·•|]\s*Student[’']?s Book page\s+(\d+))?$/i;
const PAGE = /^Student[’']?s Book page\s+(\d+)/i;
const CHAPTER = /^(\d{1,2})\s+([A-Z][^.?!]{2,80})$/;
const NOISE = /LISTENING SCRIPTS|©|^\d{1,3}$/i;

/** The page's items grouped into lines (top to bottom), each line's items left to right. */
function linesOf(items: PdfItem[]): PdfItem[][] {
  const rows: PdfItem[][] = [];
  for (const it of [...items].filter((i) => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.find((r) => Math.abs(r[0].y - it.y) < 3);
    if (row) row.push(it);
    else rows.push([it]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}

/** The x where turns' text starts: the most common x of an item following another on its line. */
function textColumn(rows: PdfItem[][]): number {
  const n = new Map<number, number>();
  for (const r of rows) if (r.length >= 2) n.set(Math.round(r[1].x), (n.get(Math.round(r[1].x)) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Track order: 1.1, 1.2, 2.1, 10.1… */
export function byTrackNo(a: { no: string }, b: { no: string }) {
  const [x, y] = [a.no.split(".").map(Number), b.no.split(".").map(Number)];
  return x[0] - y[0] || (x[1] ?? 0) - (y[1] ?? 0);
}

export function parseScripts(pages: PdfItem[][]): { bookTitle: string; tracks: ParsedTrack[] } {
  const all = pages.map(linesOf);
  const col = textColumn(all.flat());
  let bookTitle = "";
  let chapterNo = 0;
  let chapterTitle = "";
  let page = "";
  const tracks: ParsedTrack[] = [];
  for (const rows of all) {
    for (const r of rows) {
      const whole = clean(r.map((i) => i.str).join(" "));
      if (!bookTitle && /LISTENING SCRIPTS/i.test(whole)) bookTitle = clean(whole.replace(/LISTENING SCRIPTS/i, "").replace(/[·\s]+$/, "")).replace(/\s*·\s*/g, " ");
      if (NOISE.test(whole)) continue;
      const t = whole.match(TRACK);
      if (t) {
        tracks.push({ no: t[1], chapterNo, chapterTitle, page, title: clean(t[2]), lines: [] });
        continue;
      }
      const alone = whole.match(TRACK_ALONE);
      if (alone) {
        tracks.push({ no: alone[1].replace("-", "."), chapterNo, chapterTitle, page, title: "", lines: [] });
        continue;
      }
      const ch = whole.match(CHAPTER_LINE);
      if (ch) {
        chapterNo = Number(ch[1]);
        chapterTitle = clean(ch[2]);
        page = ch[3] ?? "";
        // The chapter line comes after « Track N » here: it belongs to the track just opened.
        const open = tracks.at(-1);
        if (open && !open.lines.length) Object.assign(open, { chapterNo, chapterTitle, page });
        continue;
      }
      const p = whole.match(PAGE);
      if (p) {
        page = p[1];
        continue;
      }
      const track = tracks.at(-1);
      if (track && !track.title && !track.lines.length) {
        track.title = whole;
        continue;
      }
      const starts = r[0].x;
      const turn = r.length >= 2 && col && starts < col - 15 && Math.abs(r[1].x - col) < 15;
      if (turn && track && track.chapterNo === chapterNo) {
        track.lines.push({ speaker: clean(r[0].str), text: clean(r.slice(1).map((i) => i.str).join(" ")) });
        continue;
      }
      if (col && Math.abs(starts - col) < 15 && track?.lines.length) {
        const last = track.lines[track.lines.length - 1];
        last.text = clean(`${last.text} ${whole}`);
        continue;
      }
      const c = r.length === 1 ? whole.match(CHAPTER) : null;
      if (c) {
        chapterNo = Number(c[1]);
        chapterTitle = clean(c[2]);
        page = "";
      }
    }
  }
  const byNo = new Map<string, ParsedTrack>();
  for (const t of tracks) if (t.lines.length) byNo.set(t.no, { ...t, title: t.title || `Track ${t.no}` });
  return { bookTitle, tracks: [...byNo.values()].sort(byTrackNo) };
}

/**
 * What the voice reads (the script itself is kept as written): letters spelt with hyphens
 * (« F-A-D-I-I-L-A-H ») become « F, A, D, I, I, L, A, H » so each letter is said clearly.
 */
export const spokenText = (text: string) => text.replace(/\b[A-Z](?:-[A-Z])+\b/g, (m) => m.split("-").join(", "));

/**
 * Any other PDF (a dialogue typed in Word, « Name: what they say »): the page texts as lines, top to
 * bottom (items on the same baseline joined left to right). Headers such as « Track 1.1 » are kept:
 * staff check the script before creating the dialogue.
 */
export function pdfTextLines(pages: PdfItem[][]): string[] {
  const out: string[] = [];
  for (const items of pages) {
    const rows = new Map<number, PdfItem[]>();
    for (const it of items) {
      if (!it.str.trim()) continue;
      const y = Math.round(it.y / 2) * 2;
      const key = [...rows.keys()].find((k) => Math.abs(k - y) <= 2) ?? y;
      rows.set(key, [...(rows.get(key) ?? []), it]);
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) {
      const text = rows
        .get(y)!
        .sort((a, b) => a.x - b.x)
        .map((i) => i.str.trim())
        .join(" ")
        .replace(/\s+([,.;:!?])/g, "$1")
        .replace(/\s{2,}/g, " ")
        .trim();
      if (text) out.push(text);
    }
  }
  return out;
}

/** Lines that continue the previous turn (no « Name: ») are joined to it; lines before the first turn are dropped when there are turns. */
export function scriptFromLines(lines: string[]): string {
  const turn = /^([A-Z][\p{L} .'’-]{0,30}):\s*\S/u;
  if (!lines.some((l) => turn.test(l))) return lines.join("\n");
  const out: string[] = [];
  for (const l of lines) {
    if (turn.test(l)) out.push(l);
    else if (out.length && !/^(track|chapter|page|student'?s book)\b/i.test(l)) out[out.length - 1] += ` ${l}`;
  }
  return out.join("\n");
}
