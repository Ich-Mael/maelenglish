"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, X } from "lucide-react";
import { cn } from "cn";

/*
 * Question quizzes (listen & choose, multiple choice — owner request 2027-01-02): the learner
 * answers every question without being told right or wrong, can go back and change an answer,
 * then « See my results » gives the score and every correction at once. « Try again » starts a new
 * round with the questions AND their answers in a new order. The score is the round's answers.
 */

const now = () => Date.now();

export function useQuiz(ids: string[]) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const startedAt = useRef<number | null>(null);
  const id = ids[index];
  const touch = () => {
    startedAt.current ??= now();
  };
  return {
    index,
    id,
    total: ids.length,
    isLast: index === ids.length - 1,
    answer: answers[id] as string | undefined,
    answers,
    done,
    answeredCount: ids.filter((x) => answers[x] !== undefined).length,
    choose: (a: string) => {
      touch();
      setAnswers((m) => ({ ...m, [id]: a }));
    },
    next: () => setIndex((i) => Math.min(ids.length - 1, i + 1)),
    prev: () => setIndex((i) => Math.max(0, i - 1)),
    finish: () => setDone(true),
    restart: () => {
      setIndex(0);
      setAnswers({});
      setDone(false);
      startedAt.current = null;
    },
    elapsedS: () => (startedAt.current ? Math.round((now() - startedAt.current) / 1000) : 0),
    touch,
  };
}

/** Bottom bar: « Previous », then « Next » or, on the last question, « See my results ». */
export function QuizBar({ index, isLast, canNext, allAnswered, pending, onPrev, onNext, onFinish }: { index: number; isLast: boolean; canNext: boolean; allAnswered: boolean; pending?: boolean; onPrev: () => void; onNext: () => void; onFinish: () => void }) {
  const primary =
    "inline-flex h-13 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-6 text-lg font-bold text-white shadow-[0_5px_0_0_var(--color-brand-dark)] transition active:translate-y-1 active:shadow-[0_1px_0_0_var(--color-brand-dark)] disabled:opacity-50 disabled:shadow-none";
  return (
    // Above the learner app's bottom tab bar on phones (4rem); pages without it set --checkbar-bottom: 0.
    <div className="sticky bottom-[var(--checkbar-bottom,4rem)] z-10 -mx-4 border-t border-border bg-background/95 px-4 py-3 md:bottom-0">
      <div className="mx-auto flex max-w-2xl gap-3">
        {index > 0 && (
          <button type="button" onClick={onPrev} className="inline-flex h-13 items-center justify-center gap-2 rounded-2xl border-2 border-border bg-card px-4 font-bold text-brand-deep hover:bg-brand-soft" aria-label="Previous question">
            <ArrowLeft className="size-5" aria-hidden /> <span className="hidden sm:inline">Previous</span>
          </button>
        )}
        {isLast ? (
          <button type="button" className={primary} onClick={onFinish} disabled={!allAnswered || pending}>
            {pending && <Loader2 className="size-5 animate-spin" aria-hidden />} See my results
          </button>
        ) : (
          <button type="button" className={primary} onClick={onNext} disabled={!canNext}>
            Next <ArrowRight className="size-5" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}

export type Correction = { id: string; question: string; given: string; right: string; correct: boolean; explanation?: string; extra?: React.ReactNode };

/** Every question with the learner's answer and the right one, after « See my results ». */
export function QuizCorrections({ items }: { items: Correction[] }) {
  return (
    <section className="grid gap-3 rounded-3xl border-2 border-border bg-card p-5">
      <h2 className="font-heading text-lg font-extrabold text-brand-deep">Your answers</h2>
      <ol className="grid gap-3">
        {items.map((c, i) => (
          <li key={c.id} className={cn("grid gap-1.5 rounded-2xl border-2 p-3", c.correct ? "border-primary/25 bg-brand-soft" : "border-coral/50 bg-coral-soft")}>
            <p className="flex items-start gap-2 font-semibold text-brand-deep">
              <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full", c.correct ? "bg-primary text-white" : "border-2 border-coral bg-white text-coral")} aria-label={c.correct ? "Right" : "Wrong"}>
                {c.correct ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
              </span>
              <span lang="en">
                {i + 1}. {c.question}
              </span>
            </p>
            {c.correct ? (
              <p lang="en" className="text-sm text-ink">
                <strong>{c.right}</strong>
              </p>
            ) : (
              <div className="grid gap-0.5 text-sm">
                <p lang="en" className="text-coral-dark">
                  Your answer: <span className="line-through">{c.given || "—"}</span>
                </p>
                <p lang="en" className="text-ink">
                  Right answer: <strong>{c.right}</strong>
                </p>
              </div>
            )}
            {c.explanation && !c.correct && (
              <p lang="fr" className="text-sm text-ink/80">
                {c.explanation}
              </p>
            )}
            {!c.correct && c.extra}
          </li>
        ))}
      </ol>
    </section>
  );
}
