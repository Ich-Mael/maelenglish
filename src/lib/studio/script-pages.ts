/*
 * Reads a book's listening-scripts PDF (pure, browser and server): the text items of each page with
 * their position (unpdf / pdf.js `getTextContent`) → chapters and tracks. Layout of the owner's
 * « English Boost » scripts: a chapter heading « 1 Getting to know each other », « Student's Book page
 * 17 », « Track 1.1 · Later at the forum », then one turn per line: the speaker in a left column, what
 * they say in a second column (a long turn wraps onto lines that start in that column).
 */

export type PdfItem = { str: string; x: number; y: number };
export type ParsedLine = { speaker: string; text: string };
export type ParsedTrack = { no: string; chapterNo: number; chapterTitle: string; page: string; title: string; lines: ParsedLine[] };

const TRACK = /^Track\s+(\d+(?:\.\d+)?)\s*[·•:–—-]\s*(.+)$/i;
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
      const p = whole.match(PAGE);
      if (p) {
        page = p[1];
        continue;
      }
      const track = tracks.at(-1);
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
  return { bookTitle, tracks: tracks.filter((t) => t.lines.length) };
}

/**
 * What the voice reads (the script itself is kept as written): letters spelt with hyphens
 * (« F-A-D-I-I-L-A-H ») become « F, A, D, I, I, L, A, H » so each letter is said clearly.
 */
export const spokenText = (text: string) => text.replace(/\b[A-Z](?:-[A-Z])+\b/g, (m) => m.split("-").join(", "));
