/*
 * Book import — finding the chapters in the pages' text (pure, browser and server). The owner's books
 * (« English Boost », made in Canva) print « CHAPTER 01 » in the header of every page of a chapter, and
 * on its first page « CHAPTER 01 ABOUT US » followed by the chapter's title. Pages without the marker
 * (cover, preface, contents, irregular verbs, glossary) belong to no chapter.
 */

export type BookChapter = { no: number; title: string; from: number; to: number };

const MARK = /CHAPTER\s*0?(\d{1,2})\b/;

/** `pages[i]` = the text of page i + 1. Chapters in order, with their first and last page (1-based). */
export function splitChapters(pages: readonly string[]): BookChapter[] {
  const out: BookChapter[] = [];
  pages.forEach((text, i) => {
    const m = text.match(MARK);
    if (!m) return;
    const no = Number(m[1]);
    const last = out.at(-1);
    if (last && last.no === no) {
      last.to = i + 1;
      return;
    }
    out.push({ no, title: titleOf(text, no), from: i + 1, to: i + 1 });
  });
  return out;
}

/** The line after « CHAPTER 0N <MODULE> » on the chapter's first page (else « Chapter N »). */
function titleOf(text: string, no: number): string {
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const at = lines.findIndex((l) => /^CHAPTER\s*0?\d{1,2}\b/.test(l));
  const t = at >= 0 ? lines[at + 1] : "";
  return t && t.length <= 80 && !MARK.test(t) ? t : `Chapter ${no}`;
}

/** Limits of what one import sends to the server. */
export const BOOK_MAX_PAGES = 40;
export const BOOK_MAX_CHARS = 150_000;
