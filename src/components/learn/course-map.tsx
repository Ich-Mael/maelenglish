import Link from "next/link";
import { AudioLines, ListChecks, Eraser, Blocks, BookOpen, Ear, FileSearch, Keyboard, PenLine, Speech, SpellCheck, Link2, MessagesSquare, Check, ChevronDown, Clock, EyeOff, Headphones, Lock, Mic, Sparkles, Target, TextCursorInput, Trophy } from "lucide-react";
import type { ModuleOutline, Outline, StepOutline, StepState, UnitOutline } from "@/lib/learn/progress";
import { examPath, stepPath } from "@/lib/learn/paths";
import { formatDate } from "./ui";
import { RichText } from "./rich-text";
import { PathRow, PathStep } from "./path-row";
import { cn } from "cn";

/** Step icon: lesson, Lab activity type, challenge. */
export const STEP_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  lesson: BookOpen,
  activity: Sparkles,
  listen_choose: Headphones,
  mcq: ListChecks,
  error_correction: Eraser,
  fill_gaps: TextCursorInput,
  listen_fill_gaps: AudioLines,
  sentence_builder: Blocks,
  match_pairs: Link2,
  listen_match: Ear,
  true_false_ng: FileSearch,
  complete_words: SpellCheck,
  repeat_after: Speech,
  writing_task: PenLine,
  dictation: Keyboard,
  role_play: MessagesSquare,
  challenge: Mic,
};

const DAY_LABEL: Record<NonNullable<ModuleOutline["day"]>["state"], string> = {
  done: "Done",
  current: "Today",
  pending_review: "Waiting for validation",
  redo: "To redo",
  locked_checkpoint: "Get the previous day validated",
  locked_time: "Not open yet",
};

const CHALLENGE_SUB: Record<string, string | undefined> = {
  none: "Record yourself for your coach",
  pending: "Sent · waiting for the coach",
  returned: "To redo",
  graded: "Validated by your coach",
};

type NodeKind = "lesson" | "activity" | "challenge" | "exam";
type Node = { key: string; href: string; label: string; sub?: string; state: StepState; icon: React.ComponentType<{ className?: string }>; big?: boolean; kind: NodeKind };

/** Kind tag above each step's title. */
const KIND_TAG: Record<NodeKind, { label: string; cls: string }> = {
  lesson: { label: "Lesson", cls: "bg-brand-deep text-white" },
  activity: { label: "Activity", cls: "bg-brand-soft text-primary" },
  challenge: { label: "Speaking challenge", cls: "border border-coral bg-white text-coral-dark" },
  exam: { label: "Examen", cls: "bg-brand-soft text-primary" },
};

function stepNode(courseId: string, s: StepOutline, finale = false): Node {
  const below = s.kind === "activity" && s.score !== null && s.passScore !== null && s.score < s.passScore;
  return {
    key: s.id,
    href: stepPath(courseId, s.id),
    label: s.kind === "challenge" ? s.title || "Speaking challenge" : s.title,
    sub: s.kind === "challenge" ? CHALLENGE_SUB[s.status ?? "none"] : finale && s.score === null ? "Final challenge · talk with Team Ish" : below ? `To review · ${s.score} %` : s.kind === "activity" && s.score !== null ? `${s.score} %` : undefined,
    state: s.state,
    icon: STEP_ICON[s.type] ?? STEP_ICON[s.kind] ?? Sparkles,
    big: s.kind === "challenge",
    kind: s.kind,
  };
}

export function CourseMap({ courseId, outline, currentHref }: { courseId: string; outline: Outline; currentHref: string | null }) {
  // minmax(0,1fr): the horizontal unit paths scroll instead of widening the page.
  return (
    <ol className="grid grid-cols-[minmax(0,1fr)] gap-10">
      {outline.modules.map((m) => (
        <li key={m.id}>
          <ModuleBanner module={m} />
          {m.description.trim() && <ModuleAbout html={m.description} />}
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3">
            {m.units.map((u) => {
              const nodes = u.steps.map((s, k) => stepNode(courseId, s, s.type === "role_play" && u.steps[k - 1]?.kind === "challenge"));
              return <UnitCard key={u.id} unit={u} open={nodes.some((n) => n.href === currentHref)} path={<Path label={`Unit ${u.index + 1} activities`} nodes={nodes} currentHref={currentHref} />} />;
            })}
          </div>
        </li>
      ))}
      {outline.finalExam && (
        <li>
          <div className="rounded-3xl border-2 border-coral bg-white p-5 text-brand-deep">
            <p className="text-xs font-bold tracking-wide uppercase">Final activity</p>
            <h2 className="text-xl font-extrabold">The final exam</h2>
          </div>
          <div className="mt-6">
            <Path
              label="Final activity"
              currentHref={currentHref}
              nodes={[{ key: "exam", href: examPath(courseId), label: "Examen final", sub: outline.finalExam.bestScore !== null ? `Meilleur score : ${outline.finalExam.bestScore} %` : undefined, state: outline.finalExam.state, icon: Trophy, big: true, kind: "exam" }]}
            />
          </div>
        </li>
      )}
    </ol>
  );
}

/** A horizontal row of steps (see PathRow). */
function Path({ label, nodes, currentHref }: { label: string; nodes: Node[]; currentHref: string | null }) {
  return (
    <PathRow label={label}>
      {nodes.map((node, i) => (
        <PathStep key={node.key} first={i === 0} reached={i > 0 && nodes[i - 1].state === "completed"} current={node.href === currentHref}>
          <PathNode node={node} current={node.href === currentHref} />
        </PathStep>
      ))}
    </PathRow>
  );
}

function ModuleBanner({ module: m }: { module: ModuleOutline }) {
  const locked = m.state === "locked";
  const complete = m.state === "completed";
  const units = m.units.length;
  const doneUnits = m.units.filter((u) => u.state === "completed").length;
  const steps = m.units.reduce((n, u) => n + u.total, 0);
  const doneSteps = m.units.reduce((n, u) => n + u.done, 0);
  const percent = steps ? Math.round((doneSteps / steps) * 100) : 0;
  return (
    <div
      className={cn(
        "relative overflow-clip rounded-3xl p-5",
        locked ? "bg-muted text-muted-foreground" : complete ? "bg-gradient-to-br from-brand-deep via-brand-dark to-primary text-white" : "bg-primary text-white",
      )}
    >
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-xs font-bold tracking-wide uppercase">
            {m.day ? `Day ${m.day.number}` : `Module ${m.index + 1}`}
            {m.day && ` · ${DAY_LABEL[m.day.state]}`}
            {complete && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] text-primary normal-case">
                <Check className="size-3" strokeWidth={3} aria-hidden /> Module completed
              </span>
            )}
          </p>
          <h2 className="text-xl font-extrabold">{m.title}</h2>
          {m.summary && <p lang="fr" className="mt-0.5 text-sm opacity-90">{m.summary}</p>}
          {m.day?.state === "locked_time" && <p className="mt-0.5 text-sm">Opens on {formatDate(m.day.opensOn)}</p>}
        </div>
        {locked ? (
          <Lock className="size-7 shrink-0" aria-hidden />
        ) : complete ? (
          <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-[0_4px_0_0_rgb(0_0_0/0.15)]">
            <Trophy className="size-7" aria-hidden />
          </span>
        ) : null}
      </div>
      {!locked && units > 0 && (
        <div className="mt-3 flex items-center gap-3 text-xs font-semibold">
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={`Module progress: ${percent} %`}>
            <span className="block h-full rounded-full bg-white" style={{ width: `${Math.max(percent, percent ? 3 : 0)}%` }} />
          </span>
          <span className="shrink-0">
            {doneUnits} / {units} unit{units > 1 ? "s" : ""}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * A unit as a foldable card (<details>, works without JS): the summary shows its number / state,
 * title, progress and minutes; open, its objectives and the path of steps. Only the unit holding
 * the learner's next step starts open — done and locked units stay folded so the map stays short.
 */
function UnitCard({ unit: u, open, path }: { unit: UnitOutline; open: boolean; path: React.ReactNode }) {
  const locked = u.state === "locked";
  const complete = u.state === "completed";
  const percent = u.total ? Math.round((u.done / u.total) * 100) : 0;
  return (
    <details
      open={open}
      className={cn("group rounded-3xl border-2 transition-colors", complete ? "border-primary/35 bg-gradient-to-br from-brand-soft via-white to-white" : cn("bg-card", open ? "border-primary/30" : "border-border", "open:border-primary/30 open:shadow-sm"))}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-3xl p-4 outline-none focus-visible:ring-4 focus-visible:ring-ring/40 sm:gap-4 sm:p-5 [&::-webkit-details-marker]:hidden">
        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-2xl font-heading text-lg font-extrabold",
            complete ? "bg-gradient-to-br from-primary to-brand-deep text-white shadow-[0_3px_0_0_var(--color-brand-deep)]" : locked ? "bg-muted text-muted-foreground" : "bg-primary text-white",
          )}
        >
          {complete ? <Check className="size-6" strokeWidth={3} aria-hidden /> : locked ? <Lock className="size-5" aria-hidden /> : u.index + 1}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("flex flex-wrap items-center gap-2 text-xs font-bold tracking-wide uppercase", locked ? "text-muted-foreground" : complete ? "text-brand-dark" : "text-primary")}>
            Unit {u.index + 1}
            {locked && " · Locked"}
            {complete && (
              <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-br from-primary to-brand-deep px-2 py-0.5 text-[11px] text-white normal-case">
                <Check className="size-3" strokeWidth={3} aria-hidden /> Completed
              </span>
            )}
          </span>
          <span className={cn("block text-base leading-snug font-extrabold sm:text-lg", locked ? "text-muted-foreground" : "text-brand-deep")}>{u.title}</span>
          <span className="mt-1.5 flex items-center gap-2.5 text-xs font-semibold text-muted-foreground">
            <span className={cn("h-1.5 w-20 overflow-hidden rounded-full sm:w-28", complete ? "bg-primary/20" : "bg-brand-soft")} aria-hidden>
              <span className={cn("block h-full rounded-full", complete ? "bg-gradient-to-r from-primary to-brand-deep" : "bg-primary")} style={{ width: `${percent}%` }} />
            </span>
            <span>
              {u.done}/{u.total} <span className="sr-only">activities done</span>
            </span>
            {u.estimatedMinutes > 0 && (
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3" aria-hidden /> {u.estimatedMinutes} min
              </span>
            )}
          </span>
        </span>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-brand-deep transition group-open:rotate-180 motion-reduce:transition-none" aria-hidden>
          <ChevronDown className="size-5" />
        </span>
      </summary>
      <div className="border-t border-border px-4 pt-3 pb-2 sm:px-5">
        {u.hidden && (
          <p lang="en" className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-coral-soft px-3 py-1 text-xs font-bold text-coral-dark">
            <EyeOff className="size-3.5" aria-hidden /> Hidden from learners: this unit breaks the unit rules
          </p>
        )}
        {u.objectives.length > 0 && (
          <div className="rounded-2xl bg-brand-soft/60 px-4 py-3">
            <p className="text-xs font-bold tracking-wide text-primary uppercase">Objectives</p>
            <ul lang="fr" className="mt-1 grid gap-1 text-sm text-ink/80">
              {u.objectives.map((o, i) => (
                <li key={i} className="flex gap-2">
                  <Target className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                  {o}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-1">{path}</div>
      </div>
    </details>
  );
}

/** Module description, folded by default so the path stays the focus (no JS: <details>). */
function ModuleAbout({ html }: { html: string }) {
  return (
    <details className="group mt-3 rounded-2xl border border-border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-sm font-bold text-brand-deep [&::-webkit-details-marker]:hidden">
        About this module
        <ChevronDown className="size-4 transition group-open:rotate-180" aria-hidden />
      </summary>
      <RichText legacy="text" lang="fr" className="border-t border-border px-5 py-4 text-base">
        {html}
      </RichText>
    </details>
  );
}

function PathNode({ node, current }: { node: Node; current: boolean }) {
  const challenge = node.kind === "challenge";
  // A locked challenge keeps its microphone (red identity); other locked steps show a lock.
  const Icon = node.state === "completed" ? Check : node.state === "locked" && !challenge ? Lock : node.icon;
  // Shapes and colours by kind: lesson = navy rounded square, activity = blue circle,
  // speaking challenge = big red-outlined circle (white inside: no solid red backgrounds).
  const shape = node.kind === "lesson" ? "rounded-2xl" : "rounded-full";
  const look: Record<NodeKind, Partial<Record<StepState, string>>> = {
    lesson: {
      completed: "border-2 border-b-[6px] border-[#0d143a] bg-brand-deep text-white",
      available: "border-[#0d143a] bg-brand-deep text-white group-hover:brightness-125 group-active:translate-y-1 group-active:border-b-2",
    },
    activity: {
      completed: "border-2 border-b-[6px] border-brand-deep bg-gradient-to-br from-primary to-brand-deep text-white",
      available: "border-brand-dark bg-primary text-white group-hover:brightness-110 group-active:translate-y-1 group-active:border-b-2",
    },
    challenge: {
      completed: "border-[3px] border-b-[7px] border-coral bg-white text-coral",
      available: "border-[3px] border-b-[7px] border-coral bg-white text-coral group-hover:bg-coral-soft group-active:translate-y-1 group-active:border-b-[3px]",
      locked: "border-[3px] border-dashed border-coral/45 bg-white text-coral/55",
    },
    exam: {
      completed: "border-2 border-b-[6px] border-brand-deep bg-gradient-to-br from-primary to-brand-deep text-white",
      available: "border-brand-dark bg-primary text-white group-hover:brightness-110 group-active:translate-y-1 group-active:border-b-2",
    },
  };
  const circle = cn(
    "relative flex items-center justify-center border-b-[6px] transition group-focus-visible:ring-4 group-focus-visible:ring-ring/50",
    shape,
    node.big ? "size-20" : "size-16",
    look[node.kind][node.state] ?? "border-border bg-muted text-muted-foreground",
  );
  const KindIcon = node.icon;
  const badge =
    node.state === "completed" ? (
      // Done: the tick, plus what the step was.
      <span className={cn("absolute -right-1.5 -bottom-1.5 flex size-6 items-center justify-center rounded-full border-2 bg-white", challenge ? "border-coral text-coral" : "border-primary/30 text-primary")} aria-hidden>
        <KindIcon className="size-3.5" />
      </span>
    ) : node.state === "locked" && challenge ? (
      <span className="absolute -right-1 -bottom-1 flex size-6 items-center justify-center rounded-full border-2 border-white bg-muted text-muted-foreground" aria-hidden>
        <Lock className="size-3" />
      </span>
    ) : null;
  const tag = KIND_TAG[node.kind];
  const content = (
    <>
      {/* Fixed-height slot: every circle's centre sits on the PathRow connector line. */}
      <span className="relative z-[1] flex h-20 items-center">
        <span className={circle}>
          {current && <span className={cn("absolute -inset-2 animate-ping border-4 border-coral/50 motion-reduce:animate-none", shape)} aria-hidden />}
          <Icon className={node.big ? "size-9" : "size-7"} aria-hidden />
          {badge}
        </span>
      </span>
      <span className="max-w-30 px-1 text-center">
        <span className={cn("mb-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase", tag.cls, node.state === "locked" && "opacity-60")}>{tag.label}</span>
        <span className={cn("block text-sm font-bold", node.state === "locked" ? "text-muted-foreground" : challenge ? "text-coral-dark" : "text-brand-deep")}>{node.label}</span>
        {node.sub && <span className="block text-xs text-muted-foreground">{node.sub}</span>}
        {current && <span className="mt-1 inline-block rounded-full border-2 border-coral bg-white px-2 py-0.5 text-xs font-bold text-coral-dark">Your turn!</span>}
      </span>
    </>
  );
  if (node.state === "locked") {
    return (
      <span className="flex flex-col items-center gap-2" aria-label={`${node.label} (locked)`}>
        {content}
      </span>
    );
  }
  return (
    <Link href={node.href} className="group flex flex-col items-center gap-2 focus-visible:outline-none">
      {content}
    </Link>
  );
}
