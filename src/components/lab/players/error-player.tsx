"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eraser } from "lucide-react";
import { submitLabAttempt } from "@/app/(app)/learn-actions";
import { pushReward } from "@/components/gamify/reward-store";
import { playSound } from "@/components/gamify/sound";
import { checkItem, gradeActivity } from "@/lib/lab/grade";
import { starsFor } from "@/lib/lab/meta";
import { parseErrorItem, type ErrorAnswer, type ErrorContent, type ErrorItem } from "@/lib/lab/types";
import { useExercise } from "../shell/use-exercise";
import { CheckBar, ExerciseHeader, FeedbackPanel, ResultsScreen, type ExerciseMeta } from "../shell/parts";
import { reshuffle } from "../shell/shuffle";
import { cn } from "cn";

/*
 * Error correction (owner request 2026-12-16): one sentence per screen with one mistake. The learner
 * taps the wrong word(s) (adjacent words: tapping next to the selection extends it, tapping an end
 * shrinks it), then types the correction in the box that opens, pre-filled with the selected words
 * (empty = delete them). At correction: the mistake struck through, the right words, the French
 * explanation. Checked here, the server recomputes the score (`submitLabAttempt`).
 */

type Result = { score: number; stars: number; bestScore?: number; xp?: number; items: { id: string; correct: boolean }[] };

/** Next selection after tapping word `i` (always one block of adjacent words). */
function tap(sel: ErrorAnswer | undefined, i: number): { from: number; to: number } | null {
  if (!sel) return { from: i, to: i };
  const { from, to } = sel;
  if (i >= from && i <= to) {
    if (from === to) return null;
    if (i === from) return { from: from + 1, to };
    if (i === to) return { from, to: to - 1 };
    return { from: i, to: i };
  }
  if (i === from - 1) return { from: i, to };
  if (i === to + 1) return { from, to: i };
  return { from: i, to: i };
}

/** The right sentence, the wrong words struck through and the correction shown. */
function Corrected({ item }: { item: ErrorItem }) {
  const p = parseErrorItem(item.text);
  if (!p) return null;
  // A missing word (nothing wrong to strike) goes in before word `wrongFrom`.
  const before = p.words.slice(0, p.wrongFrom).join(" ");
  const after = p.words.slice(p.wrong ? p.wrongTo + 1 : p.wrongFrom).join(" ");
  return (
    <p lang="en" className="leading-relaxed text-ink">
      {before}{" "}
      {p.wrong && <span className="rounded bg-coral-soft px-1 text-coral-dark line-through">{p.wrong}</span>} {p.rights[0] && <strong className="rounded bg-brand-soft px-1 text-primary">{p.rights[0]}</strong>} {after}
    </p>
  );
}

export function ErrorPlayer({
  courseId,
  stepId,
  passScore,
  lessonHref,
  title,
  level,
  skills,
  instructions,
  maelTip,
  content,
  courseHref,
  nextHref,
  readOnly,
  preview,
}: {
  courseId?: string;
  stepId?: string;
  passScore?: number | null;
  lessonHref?: string | null;
  title: string;
  level?: string;
  skills?: string[];
  instructions?: string;
  maelTip?: string;
  content: ErrorContent;
  courseHref: string;
  nextHref: string;
  readOnly?: boolean;
  preview?: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState(() => content.items.filter((it) => parseErrorItem(it.text)));
  const ex = useExercise<ErrorAnswer>(items.map((it) => it.id));
  const [result, setResult] = useState<Result | null>(null);
  const [timeS, setTimeS] = useState(0);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const meta: ExerciseMeta = { title, typeLabel: "Error correction", icon: Eraser, level, skills, instructions: instructions || "Each sentence has one mistake: tap the wrong word(s), then write the correction." };
  const it = items[ex.index];
  const p = it ? parseErrorItem(it.text)! : null;
  const revealed = ex.phase === "feedback";
  const sel = ex.answer;

  const onTap = (i: number) => {
    if (readOnly || revealed || !p) return;
    const next = tap(sel, i);
    ex.setAnswer(next ? { ...next, text: p.words.slice(next.from, next.to + 1).join(" ") } : undefined);
    if (next) window.setTimeout(() => input.current?.focus({ preventScroll: true }), 0);
  };

  const onCheck = () => {
    const ok = checkItem("error_correction", content, it.id, ex.answer);
    playSound(ok ? "correct" : "wrong");
    ex.check(ok);
  };

  const finish = () => {
    const answers = { ...ex.firstTry };
    const timeSpentS = ex.elapsedS();
    setTimeS(timeSpentS);
    if (preview || !courseId || !stepId) {
      const g = gradeActivity("error_correction", content, answers);
      setResult({ score: g.score, stars: starsFor(g.score), items: g.items });
      ex.next();
      return;
    }
    setError("");
    start(async () => {
      const r = await submitLabAttempt(courseId, stepId, { answers, timeSpentS });
      if (!r.ok) return setError(r.error);
      pushReward(r.result.reward);
      setResult({ ...r.result, xp: r.result.reward?.xpGained });
      ex.next();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  };

  const restart = () => {
    setItems((cur) => reshuffle(cur, cur));
    ex.restart();
    setResult(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (ex.phase === "done" && result) {
    const review = result.items
      .filter((i) => !i.correct)
      .map((i) => items.find((x) => x.id === i.id)!)
      .map((x) => {
        const q = parseErrorItem(x.text)!;
        return { title: q.shown, answer: q.corrects[0] };
      });
    return (
      <div className="mx-auto grid max-w-2xl gap-5">
        <ExerciseHeader meta={meta} courseHref={courseHref} index={items.length} total={items.length} done />
        <ResultsScreen
          score={result.score}
          stars={result.stars}
          timeS={timeS}
          xp={result.xp}
          bestScore={result.bestScore}
          review={review}
          maelTip={maelTip}
          preview={preview}
          passScore={passScore}
          lessonHref={lessonHref}
          onRetry={restart}
          onContinue={() => router.push(nextHref)}
        />
      </div>
    );
  }

  if (!it || !p) return <p className="text-sm text-muted-foreground">This activity has no sentence yet.</p>;

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <ExerciseHeader meta={meta} courseHref={courseHref} index={ex.index} total={items.length} />
      <section className="grid gap-4 rounded-3xl border-2 border-border bg-card p-4 sm:p-5">
        <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
          Sentence {ex.index + 1} of {items.length} · {sel ? "now write the correction" : "tap the mistake"}
        </p>
        <p lang="en" id={`s-${it.id}`} className="flex flex-wrap gap-x-1 gap-y-2 font-heading text-xl leading-snug font-extrabold text-brand-deep" data-no-lookup>
          {p.words.map((w, i) => {
            const on = !!sel && i >= sel.from && i <= sel.to;
            return (
              <button
                key={i}
                type="button"
                onClick={() => onTap(i)}
                disabled={revealed || readOnly}
                aria-pressed={on}
                className={cn(
                  "rounded-lg border-2 px-1.5 py-0.5 transition",
                  on ? (revealed ? (ex.correct ? "border-primary bg-brand-soft text-primary" : "border-coral bg-coral-soft text-coral-dark") : "border-primary bg-brand-soft text-primary") : "border-transparent hover:border-primary/40 hover:bg-brand-soft/50",
                )}
              >
                {w}
              </button>
            );
          })}
        </p>
        {sel && !revealed && (
          <label className="grid gap-1 text-sm">
            <span className="font-semibold text-brand-deep">
              Replace « {p.words.slice(sel.from, sel.to + 1).join(" ")} » with:
            </span>
            <input
              ref={input}
              lang="en"
              value={sel.text}
              onChange={(e) => ex.setAnswer({ ...sel, text: e.target.value.slice(0, 300) })}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), onCheck())}
              autoCapitalize="off"
              autoComplete="off"
              spellCheck={false}
              className="h-12 rounded-xl border-2 border-primary/40 bg-white px-3 text-lg font-semibold text-ink outline-none focus:border-primary"
              placeholder="Leave empty to delete these words"
              readOnly={readOnly}
            />
          </label>
        )}
        {revealed && ex.correct !== null && (
          <FeedbackPanel correct={ex.correct} answer={p.corrects[0]} explanation={it.explanation}>
            <Corrected item={it} />
          </FeedbackPanel>
        )}
      </section>
      {error && (
        <p role="alert" className="text-sm font-semibold text-coral-dark">
          {error}
        </p>
      )}
      {readOnly ? (
        <p className="text-sm text-muted-foreground">Course completed: you can still view the activity, but nothing is saved any more.</p>
      ) : (
        <CheckBar phase={revealed ? "feedback" : "answer"} canCheck={!!sel} correct={ex.correct} isLast={ex.isLast} pending={pending} onCheck={onCheck} onRetry={ex.retry} onNext={ex.isLast ? finish : ex.next} />
      )}
    </div>
  );
}
