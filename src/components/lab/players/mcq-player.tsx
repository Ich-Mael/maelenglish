"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ListChecks } from "lucide-react";
import { submitLabAttempt } from "@/app/(app)/learn-actions";
import { pushReward } from "@/components/gamify/reward-store";
import { playSound } from "@/components/gamify/sound";
import { checkItem, gradeActivity } from "@/lib/lab/grade";
import { starsFor } from "@/lib/lab/meta";
import type { McqContent, McqQuestion } from "@/lib/lab/types";
import { useExercise } from "../shell/use-exercise";
import { CheckBar, ExerciseHeader, FeedbackPanel, ResultsScreen, type ExerciseMeta } from "../shell/parts";
import { ChoiceCards } from "../ui/choice-cards";
import { reshuffle, seededOrder } from "../shell/shuffle";

/*
 * Multiple choice (owner request 2026-12-16): one question per screen, its answers in a shuffled
 * order (seeded by question and round: the same on the server and in the browser), « Vérifier »,
 * the right answer and the French explanation. The results list the questions to review.
 * Checked here, the server recomputes the score (`submitLabAttempt`). `preview` (Lab page): graded locally.
 */

type Result = { score: number; stars: number; bestScore?: number; xp?: number; items: { id: string; correct: boolean }[] };

/** « ___ » in a question is shown as a visible blank. */
function QuestionText({ text, id }: { text: string; id: string }) {
  const parts = text.split(/_{2,}/);
  return (
    <h2 id={id} lang="en" className="font-heading text-xl leading-snug font-extrabold text-brand-deep">
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 && <span className="mx-1 inline-block w-16 translate-y-1 border-b-[3px] border-primary/50" aria-label="blank" />}
        </span>
      ))}
    </h2>
  );
}

export function McqPlayer({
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
  content: McqContent;
  courseHref: string;
  nextHref: string;
  readOnly?: boolean;
  preview?: boolean;
}) {
  const router = useRouter();
  const [questions, setQuestions] = useState(content.questions);
  const [round, setRound] = useState(0);
  const ex = useExercise<string>(questions.map((q) => q.id));
  const [result, setResult] = useState<Result | null>(null);
  const [timeS, setTimeS] = useState(0);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const meta: ExerciseMeta = { title, typeLabel: "Multiple choice", icon: ListChecks, level, skills, instructions: instructions || "Choose the right answer." };
  const q = questions[ex.index];
  const revealed = ex.phase === "feedback";
  const optionsOf = (x: McqQuestion) => seededOrder(x.options.length, `${x.id}:${round}`).map((k) => x.options[k]);
  const rightText = (x: McqQuestion) => x.options.find((o) => o.id === x.correctOptionId)?.text ?? "";

  const onCheck = () => {
    const ok = checkItem("mcq", content, q.id, ex.answer);
    playSound(ok ? "correct" : "wrong");
    ex.check(ok);
  };

  const finish = () => {
    const answers = { ...ex.firstTry };
    const timeSpentS = ex.elapsedS();
    setTimeS(timeSpentS);
    if (preview || !courseId || !stepId) {
      const g = gradeActivity("mcq", content, answers);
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
    setQuestions((cur) => reshuffle(content.questions, cur));
    setRound((n) => n + 1);
    ex.restart();
    setResult(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (ex.phase === "done" && result) {
    const review = result.items
      .filter((i) => !i.correct)
      .map((i) => questions.find((x) => x.id === i.id)!)
      .map((x) => ({ title: x.text, answer: rightText(x) }));
    return (
      <div className="mx-auto grid max-w-2xl gap-5">
        <ExerciseHeader meta={meta} courseHref={courseHref} index={questions.length} total={questions.length} done />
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

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <ExerciseHeader meta={meta} courseHref={courseHref} index={ex.index} total={questions.length} />
      <section className="grid gap-3 rounded-3xl border-2 border-border bg-card p-4 sm:p-5">
        <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
          Question {ex.index + 1} of {questions.length}
        </p>
        <QuestionText text={q.text} id={`q-${q.id}`} />
        <div lang="en">
          <ChoiceCards key={`${q.id}:${round}`} options={optionsOf(q)} value={ex.answer} onChange={(id) => !readOnly && ex.setAnswer(id)} reveal={revealed ? { correctId: q.correctOptionId } : null} labelledBy={`q-${q.id}`} />
        </div>
        {revealed && ex.correct !== null && <FeedbackPanel correct={ex.correct} answer={rightText(q)} explanation={q.explanation} />}
      </section>
      {error && (
        <p role="alert" className="text-sm font-semibold text-coral-dark">
          {error}
        </p>
      )}
      {readOnly ? (
        <p className="text-sm text-muted-foreground">Course completed: you can still view the activity, but nothing is saved any more.</p>
      ) : (
        <CheckBar phase={revealed ? "feedback" : "answer"} canCheck={ex.answer !== undefined} correct={ex.correct} isLast={ex.isLast} pending={pending} onCheck={onCheck} onRetry={ex.retry} onNext={ex.isLast ? finish : ex.next} />
      )}
    </div>
  );
}
