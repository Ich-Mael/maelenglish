"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ListChecks } from "lucide-react";
import { submitLabAttempt } from "@/app/(app)/learn-actions";
import { pushReward } from "@/components/gamify/reward-store";
import { playSound } from "@/components/gamify/sound";
import { gradeActivity } from "@/lib/lab/grade";
import { starsFor } from "@/lib/lab/meta";
import type { McqContent, McqQuestion } from "@/lib/lab/types";
import { useQuiz, QuizBar, QuizCorrections, type Correction } from "../shell/quiz";
import { ExerciseHeader, ResultsScreen, type ExerciseMeta } from "../shell/parts";
import { ChoiceCards } from "../ui/choice-cards";
import { reshuffle, seededOrder } from "../shell/shuffle";

/*
 * Multiple choice (owner request 2026-12-16): one question per screen, its answers in a shuffled
 * order (seeded by question and round: the same on the server and in the browser). The learner
 * answers everything without feedback, then the results give each correction with the French
 * explanation (owner 2027-01-02, `shell/quiz.tsx`); « Try again » reshuffles questions and answers.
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
  const quiz = useQuiz(questions.map((q) => q.id));
  const [result, setResult] = useState<Result | null>(null);
  const [timeS, setTimeS] = useState(0);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const meta: ExerciseMeta = { title, typeLabel: "Multiple choice", icon: ListChecks, level, skills, instructions: instructions || "Choose the right answer." };
  const q = questions[quiz.index];
  const optionsOf = (x: McqQuestion) => seededOrder(x.options.length, `${x.id}:${round}`).map((k) => x.options[k]);
  const textOf = (x: McqQuestion, id: string | undefined) => x.options.find((o) => o.id === id)?.text ?? "";

  const finish = () => {
    const answers = { ...quiz.answers };
    const timeSpentS = quiz.elapsedS();
    setTimeS(timeSpentS);
    const show = (r: Result) => {
      const right = r.items.filter((i) => i.correct).length;
      playSound(right === r.items.length ? "complete" : right ? "correct" : "wrong");
      setResult(r);
      quiz.finish();
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
    if (preview || !courseId || !stepId) {
      const g = gradeActivity("mcq", content, answers);
      return show({ score: g.score, stars: starsFor(g.score), items: g.items });
    }
    setError("");
    start(async () => {
      const r = await submitLabAttempt(courseId, stepId, { answers, timeSpentS });
      if (!r.ok) return setError(r.error);
      pushReward(r.result.reward);
      show({ ...r.result, xp: r.result.reward?.xpGained });
    });
  };

  const restart = () => {
    setQuestions((cur) => reshuffle(content.questions, cur));
    setRound((n) => n + 1);
    quiz.restart();
    setResult(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (quiz.done && result) {
    const correctIds = new Set(result.items.filter((i) => i.correct).map((i) => i.id));
    const corrections: Correction[] = questions.map((x) => ({ id: x.id, question: x.text.replace(/_{2,}/g, "___"), given: textOf(x, quiz.answers[x.id]), right: textOf(x, x.correctOptionId), correct: correctIds.has(x.id), explanation: x.explanation }));
    return (
      <div className="mx-auto grid max-w-2xl gap-5">
        <ExerciseHeader meta={meta} courseHref={courseHref} index={questions.length} total={questions.length} done />
        <ResultsScreen
          score={result.score}
          stars={result.stars}
          timeS={timeS}
          xp={result.xp}
          bestScore={result.bestScore}
          review={[]}
          maelTip={maelTip}
          preview={preview}
          passScore={passScore}
          lessonHref={lessonHref}
          onRetry={restart}
          onContinue={() => router.push(nextHref)}
        >
          <QuizCorrections items={corrections} />
        </ResultsScreen>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <ExerciseHeader meta={meta} courseHref={courseHref} index={quiz.index} total={questions.length} />
      <section className="grid gap-3 rounded-3xl border-2 border-border bg-card p-4 sm:p-5">
        <p className="flex items-center justify-between gap-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">
          <span>
            Question {quiz.index + 1} of {questions.length}
          </span>
          <span className="normal-case">{quiz.answeredCount} answered</span>
        </p>
        <QuestionText text={q.text} id={`q-${q.id}`} />
        <div lang="en">
          <ChoiceCards key={`${q.id}:${round}`} options={optionsOf(q)} value={quiz.answer} onChange={(id) => !readOnly && quiz.choose(id)} reveal={null} labelledBy={`q-${q.id}`} />
        </div>
        {quiz.isLast && quiz.answeredCount < questions.length && <p className="text-sm text-muted-foreground">Answer every question to see your results (use « Previous » to go back).</p>}
      </section>
      {error && (
        <p role="alert" className="text-sm font-semibold text-coral-dark">
          {error}
        </p>
      )}
      {readOnly ? (
        <p className="text-sm text-muted-foreground">Course completed: you can still view the activity, but nothing is saved any more.</p>
      ) : (
        <QuizBar index={quiz.index} isLast={quiz.isLast} canNext={quiz.answer !== undefined} allAnswered={quiz.answeredCount === questions.length} pending={pending} onPrev={quiz.prev} onNext={quiz.next} onFinish={finish} />
      )}
    </div>
  );
}
