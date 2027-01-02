"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Headphones } from "lucide-react";
import { submitLabAttempt } from "@/app/(app)/learn-actions";
import { pushReward } from "@/components/gamify/reward-store";
import { playSound } from "@/components/gamify/sound";
import { gradeActivity } from "@/lib/lab/grade";
import { starsFor } from "@/lib/lab/meta";
import { formatTime, lineAt, parseTranscript, type ListeningContent } from "@/lib/lab/types";
import { useQuiz, QuizBar, QuizCorrections, type Correction } from "../shell/quiz";
import { ExerciseHeader, ResultsScreen, type ExerciseMeta } from "../shell/parts";
import { AudioPlayer, type AudioPlayerHandle } from "../ui/audio-player";
import { ChoiceCards } from "../ui/choice-cards";
import { reshuffle, seededOrder } from "../shell/shuffle";

/*
 * L1 — Listen & choose (catalogue): the audio stays pinned at the top, one question per screen.
 * The learner answers every question without feedback (owner 2027-01-02, `shell/quiz.tsx`; « Previous »
 * to change an answer), then the results: score and each question's correction with the
 * explanation, the transcript line where the answer is heard and « Replay this part ». A right answer
 * given after exactly one play earns a bonus. `maxPlays` (exam style) is lifted on the results screen,
 * which also shows the full transcript. « Try again » reshuffles the questions and their answers. Each item is checked here; the server recomputes the score (`submitLabAttempt`).
 * `preview` (Lab page): graded locally, nothing sent.
 */

type Result = { score: number; stars: number; bonus: number; bestScore?: number; xp?: number; items: { id: string; correct: boolean }[] };

export function ListeningPlayer({
  courseId,
  stepId,
  passScore,
  lessonHref,
  title,
  level,
  skills,
  instructions,
  maelTip,
  context,
  audioUrl,
  content,
  courseHref,
  nextHref,
  readOnly,
  preview,
}: {
  courseId?: string;
  stepId?: string;
  /** Activity step: pass score and the lesson it practises (« Revoir la leçon »). */
  passScore?: number | null;
  lessonHref?: string | null;
  title: string;
  level?: string;
  skills?: string[];
  instructions?: string;
  maelTip?: string;
  context: React.ReactNode;
  audioUrl: string | null;
  content: ListeningContent;
  courseHref: string;
  nextHref: string;
  readOnly?: boolean;
  preview?: boolean;
}) {
  const router = useRouter();
  const player = useRef<AudioPlayerHandle>(null);
  // First round in the order set by staff; « Try again » reshuffles the questions and their answers.
  const [questions, setQuestions] = useState(content.questions);
  const [round, setRound] = useState(0);
  const quiz = useQuiz(questions.map((q) => q.id));
  const [plays, setPlays] = useState(0);
  // Questions answered after exactly one listen (the bonus, if right — the server checks).
  const [oneListen, setOneListen] = useState<string[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [timeS, setTimeS] = useState(0);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const lines = parseTranscript(content.transcript);

  const meta: ExerciseMeta = { title, typeLabel: "Listening comprehension", icon: Headphones, level, skills, instructions };
  const q = questions[quiz.index];
  const optionsOf = (x: (typeof questions)[number]) => (round === 0 ? x.options : seededOrder(x.options.length, `${x.id}:${round}`).map((k) => x.options[k]));

  const choose = (id: string) => {
    if (readOnly) return;
    quiz.choose(id);
    setOneListen((b) => (plays === 1 ? [...new Set([...b, q.id])] : b.filter((x) => x !== q.id)));
  };

  const finish = () => {
    const answers = { ...quiz.answers };
    const timeSpentS = quiz.elapsedS();
    setTimeS(timeSpentS);
    const bonus = oneListen.filter((id) => answers[id] !== undefined);
    const show = (r: Result) => {
      const right = r.items.filter((i) => i.correct).length;
      playSound(right === r.items.length ? "complete" : right ? "correct" : "wrong");
      setResult(r);
      quiz.finish();
      player.current?.pause();
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
    if (preview || !courseId || !stepId) {
      const g = gradeActivity("listen_choose", content, answers);
      return show({ score: g.score, stars: starsFor(g.score), bonus: g.items.filter((i) => i.correct && bonus.includes(i.id)).length, items: g.items });
    }
    setError("");
    start(async () => {
      const r = await submitLabAttempt(courseId, stepId, { answers, bonus, timeSpentS, plays });
      if (!r.ok) return setError(r.error);
      pushReward(r.result.reward);
      show({ ...r.result, xp: r.result.reward?.xpGained });
    });
  };

  const restart = () => {
    setQuestions((cur) => reshuffle(content.questions, cur));
    setRound((n) => n + 1);
    quiz.restart();
    setOneListen([]);
    setResult(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const replay = (t: number) => player.current?.playFrom(t);
  const textOf = (qq: (typeof questions)[number], id: string | undefined) => qq.options.find((o) => o.id === id)?.text ?? "";

  if (quiz.done && result) {
    const correctIds = new Set(result.items.filter((i) => i.correct).map((i) => i.id));
    const corrections: Correction[] = questions.map((qq) => {
      const line = lineAt(lines, qq.startS);
      return {
        id: qq.id,
        question: qq.text,
        given: textOf(qq, quiz.answers[qq.id]),
        right: textOf(qq, qq.correctOptionId),
        correct: correctIds.has(qq.id),
        explanation: qq.explanation,
        extra:
          line >= 0 || (qq.startS !== null && audioUrl) ? (
            <div className="grid gap-1.5">
              {line >= 0 && (
                <p lang="en" className="rounded-xl bg-white/70 px-3 py-2 text-sm text-ink">
                  <span className="mr-1 text-muted-foreground">In the audio:</span>« {lines[line].text} »
                </p>
              )}
              {qq.startS !== null && audioUrl && (
                <button type="button" onClick={() => replay(qq.startS!)} className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-white">
                  <Headphones className="size-3.5" aria-hidden /> Replay this part ({formatTime(qq.startS)})
                </button>
              )}
            </div>
          ) : null,
      };
    });
    return (
      <div className="mx-auto grid max-w-2xl gap-5">
        <ExerciseHeader meta={meta} courseHref={courseHref} index={questions.length} total={questions.length} done />
        <AudioPlayer ref={player} src={audioUrl} />
        <ResultsScreen
          score={result.score}
          stars={result.stars}
          bonus={result.bonus}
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
          {lines.length > 0 && (
            <details className="rounded-3xl border-2 border-border bg-card p-5" open={result.score < 100}>
              <summary className="cursor-pointer font-heading font-extrabold text-brand-deep">Transcript</summary>
              <div lang="en" className="mt-3 grid gap-1.5 leading-relaxed text-ink">
                {lines.map((l, i) => (
                  <p key={i} className="flex gap-2">
                    {l.startS !== null && audioUrl ? (
                      <button type="button" onClick={() => replay(l.startS!)} className="h-fit shrink-0 rounded-md bg-brand-soft px-1.5 font-mono text-xs font-semibold text-primary" aria-label={`Listen from ${formatTime(l.startS)}`}>
                        {formatTime(l.startS)}
                      </button>
                    ) : null}
                    <span>{l.text}</span>
                  </p>
                ))}
              </div>
            </details>
          )}
        </ResultsScreen>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <ExerciseHeader meta={meta} courseHref={courseHref} index={quiz.index} total={questions.length} />
      {quiz.index === 0 && context && <div className="rounded-3xl border-2 border-border bg-card p-4 text-sm sm:p-5">{context}</div>}
      <AudioPlayer
        ref={player}
        src={audioUrl}
        maxPlays={content.maxPlays}
        limited
        onPlaysChange={(n) => {
          quiz.touch();
          setPlays(n);
        }}
      />

      <section className="grid gap-3 rounded-3xl border-2 border-border bg-card p-4 sm:p-5">
        <p className="flex items-center justify-between gap-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">
          <span>
            Question {quiz.index + 1} of {questions.length}
          </span>
          <span className="normal-case">{quiz.answeredCount} answered</span>
        </p>
        <h2 id={`q-${q.id}`} className="font-heading text-xl font-extrabold text-brand-deep">
          {q.text}
        </h2>
        <ChoiceCards key={`${q.id}:${round}`} options={optionsOf(q)} value={quiz.answer} onChange={choose} reveal={null} labelledBy={`q-${q.id}`} />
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
