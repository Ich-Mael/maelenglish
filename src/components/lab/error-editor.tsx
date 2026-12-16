"use client";

import { useState } from "react";
import { ItemListEditor, newItemId } from "./item-list-editor";
import { btn, inputCls } from "@/components/admin/ui";
import { parseErrorItem, type ErrorContent, type ErrorItem } from "@/lib/lab/types";
import { cn } from "cn";

/*
 * Error-correction editor (Lab): one sentence per item with its mistake marked
 * `[wrong words => correction]` (other accepted corrections after « | »), an optional French
 * explanation, and a live line « the learner sees … / right: … ». « Paste sentences » adds a list.
 * Sent as JSON in « c_json » (cleaned on the server).
 */

const blank = (id = newItemId()): ErrorItem => ({ id, text: "", explanation: "" });

/** « Paste sentences »: one marked sentence per line; a line starting with « > » is the explanation of the sentence above. */
function parseList(text: string): ErrorItem[] {
  const out: ErrorItem[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith(">") && out.length) out[out.length - 1].explanation = line.slice(1).trim();
    else out.push({ id: newItemId(), text: line, explanation: "" });
  }
  return out;
}

function Preview({ text }: { text: string }) {
  if (!text.trim()) return null;
  const p = parseErrorItem(text);
  if (!p) return <p className="text-xs font-semibold text-coral-dark">Mark the mistake once: [wrong words =&gt; correction], e.g. « I [am agree =&gt; agree] with you. » For a missing word: « He is [=&gt; an] engineer. »</p>;
  return (
    <p className="grid gap-0.5 text-xs text-muted-foreground" lang="en">
      <span>
        Learner sees: <span className="font-semibold text-ink">{p.shown}</span>
      </span>
      <span>
        Right: <span className="font-semibold text-primary">{p.corrects.join(" · ")}</span>
      </span>
    </p>
  );
}

export function ErrorEditor({ initial }: { initial: Partial<ErrorContent> }) {
  // Fixed first id: a random one would differ between the server render and hydration.
  const [items, setItems] = useState<ErrorItem[]>(() => (initial.items?.length ? initial.items : [blank("e1")]));
  const [paste, setPaste] = useState("");
  const pasted = parseList(paste);

  return (
    <div className="grid gap-5">
      <input type="hidden" name="c_json" value={JSON.stringify({ items })} />
      <section className="grid gap-3">
        <h3 className="font-heading font-extrabold text-brand-deep">Sentences ({items.length})</h3>
        <p className="-mt-2 text-sm text-muted-foreground">
          One mistake per sentence, marked <code className="rounded bg-muted px-1">[wrong words =&gt; correction]</code>; other accepted corrections after « | ». The learner taps the wrong words and types the correction (an empty correction deletes them). Sentences in English, explanations in French.
        </p>
        <ItemListEditor
          items={items}
          onChange={setItems}
          blank={blank}
          copy={(it) => ({ ...it, id: newItemId() })}
          noun="sentence"
          addLabel="Add a sentence"
          max={30}
          render={(it, up, i) => (
            <>
              <input className={inputCls} lang="en" value={it.text} onChange={(e) => up({ text: e.target.value })} placeholder="E.g. I [am agree => agree] with your proposal." aria-label={`Sentence ${i + 1}`} />
              <Preview text={it.text} />
              <input className={inputCls} value={it.explanation} onChange={(e) => up({ explanation: e.target.value })} placeholder="Explanation after checking (French, optional). E.g. « agree » est un verbe : pas de « am »." aria-label={`Explanation ${i + 1}`} />
            </>
          )}
        />
      </section>
      <details className="rounded-2xl border border-border p-4">
        <summary className="cursor-pointer text-sm font-semibold text-primary">Paste sentences</summary>
        <p className="mt-2 text-xs text-muted-foreground">One marked sentence per line; a line starting with « &gt; » is the French explanation of the sentence above.</p>
        <textarea
          className={cn(inputCls, "mt-2 h-auto min-h-32 py-2 font-mono text-sm leading-relaxed")}
          lang="en"
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder={"I [am agree => agree] with your proposal.\n> « agree » est un verbe : pas de « am ».\nI have worked here [since => for] three years.\nHe is [=> an] engineer."}
        />
        <button
          type="button"
          className={cn(btn.secondary, "mt-2")}
          disabled={!pasted.length}
          onClick={() => {
            setItems((list) => [...list.filter((x) => x.text.trim()), ...pasted].slice(0, 30));
            setPaste("");
          }}
        >
          Add {pasted.length || ""} sentence{pasted.length === 1 ? "" : "s"}
        </button>
      </details>
    </div>
  );
}
