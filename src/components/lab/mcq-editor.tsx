"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { ItemListEditor, newItemId } from "./item-list-editor";
import { btn, inputCls } from "@/components/admin/ui";
import { MCQ_MAX_OPTIONS, parseMcqList, type McqContent, type McqQuestion } from "@/lib/lab/types";
import { cn } from "cn";

/*
 * Multiple-choice editor (Lab): questions in English (a « ___ » marks a blank), 2 to 5 answers with
 * the right one ticked, an optional French explanation. « Paste questions » turns a typed list into
 * questions. Sent as JSON in « c_json » (cleaned on the server). Learners see the answers shuffled.
 */

const letter = (k: number) => String.fromCharCode(97 + k);
const blankQuestion = (id = newItemId()): McqQuestion => ({ id, text: "", options: [0, 1, 2].map((k) => ({ id: letter(k), text: "" })), correctOptionId: "", explanation: "" });

export function McqEditor({ initial }: { initial: Partial<McqContent> }) {
  // Fixed first id: a random one would differ between the server render and hydration.
  const [questions, setQuestions] = useState<McqQuestion[]>(() => (initial.questions?.length ? initial.questions : [blankQuestion("m1")]));
  const [paste, setPaste] = useState("");
  const pasted = parseMcqList(paste, newItemId);
  const empty = (q: McqQuestion) => !q.text && q.options.every((o) => !o.text);

  return (
    <div className="grid gap-5">
      <input type="hidden" name="c_json" value={JSON.stringify({ questions })} />

      <section className="grid gap-3">
        <h3 className="font-heading font-extrabold text-brand-deep">Questions ({questions.length})</h3>
        <p className="-mt-2 text-sm text-muted-foreground">One question per screen for the learner, answers in a random order. Questions and answers in English; the explanation in French.</p>
        <ItemListEditor
          items={questions}
          onChange={setQuestions}
          blank={blankQuestion}
          copy={(q) => ({ ...q, id: newItemId() })}
          noun="question"
          addLabel="Add a question"
          max={30}
          render={(q, up, i) => (
            <>
              <input className={inputCls} lang="en" value={q.text} onChange={(e) => up({ text: e.target.value })} placeholder="E.g. She has worked in Abidjan ___ 2019." aria-label={`Question ${i + 1}`} />
              <fieldset className="grid gap-2">
                <legend className="mb-1 text-xs font-medium text-muted-foreground">Answers: tick the correct one</legend>
                {q.options.map((o, k) => (
                  <div key={o.id} className="flex items-center gap-2">
                    <input type="radio" name={`correct-${q.id}`} checked={q.correctOptionId === o.id} onChange={() => up({ correctOptionId: o.id })} className="size-4 accent-success" aria-label={`Correct answer: ${o.text || `answer ${k + 1}`}`} />
                    <input
                      className={inputCls}
                      lang="en"
                      value={o.text}
                      onChange={(e) => up({ options: q.options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) })}
                      placeholder={`Answer ${k + 1}`}
                      aria-label={`Answer ${k + 1}`}
                    />
                    <button
                      type="button"
                      className={btn.icon}
                      disabled={q.options.length <= 2}
                      onClick={() => up({ options: q.options.filter((x) => x.id !== o.id), correctOptionId: q.correctOptionId === o.id ? "" : q.correctOptionId })}
                      aria-label="Delete answer"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </div>
                ))}
                {q.options.length < MCQ_MAX_OPTIONS && (
                  <button
                    type="button"
                    className="w-fit text-sm font-semibold text-primary"
                    onClick={() => {
                      const used = new Set(q.options.map((x) => x.id));
                      const id = Array.from({ length: 8 }, (_, k) => letter(k)).find((l) => !used.has(l))!;
                      up({ options: [...q.options, { id, text: "" }] });
                    }}
                  >
                    + Add an answer
                  </button>
                )}
              </fieldset>
              <input className={inputCls} value={q.explanation} onChange={(e) => up({ explanation: e.target.value })} placeholder="Explanation after checking (French, optional). E.g. « since » + un point de départ (2019)." aria-label={`Explanation ${i + 1}`} />
            </>
          )}
        />
      </section>

      <details className="rounded-2xl border border-border p-4">
        <summary className="cursor-pointer text-sm font-semibold text-primary">Paste questions</summary>
        <p className="mt-2 text-xs text-muted-foreground">
          A question on one line, then its answers: « * » before the right one, « - » before the others; optionally « &gt; » before the French explanation. A blank line between questions.
        </p>
        <textarea
          className={cn(inputCls, "mt-2 h-auto min-h-36 py-2 font-mono text-sm leading-relaxed")}
          lang="en"
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder={"She has worked here ___ 2019.\n* since\n- for\n- during\n> « since » + un point de départ.\n\nCould you ___ me the report?\n* send\n- sending\n- to send"}
        />
        <button
          type="button"
          className={cn(btn.secondary, "mt-2")}
          disabled={!pasted.length}
          onClick={() => {
            setQuestions((list) => [...list.filter((q) => !empty(q)), ...pasted].slice(0, 30));
            setPaste("");
          }}
        >
          Add {pasted.length || ""} question{pasted.length === 1 ? "" : "s"}
        </button>
      </details>
    </div>
  );
}
