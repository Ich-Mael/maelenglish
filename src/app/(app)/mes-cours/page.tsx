import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, BookOpen, Clock, Flame, GraduationCap, Map as MapIcon, PartyPopper, Sparkles, Trophy, Zap } from "lucide-react";
import { statsFor } from "@/lib/gamification/service";
import { coursePath, examPath, stepPath } from "@/lib/learn/paths";
import { STEP_ICON } from "@/components/learn/course-map";
import { requireUser } from "@/lib/auth/dal";
import { myCourses, type MyCourse } from "@/lib/learn/queries";
import { sameName, whatsappLink } from "@/lib/catalog";
import { Photo } from "@/components/site/photo";
import { PageSkeleton, ProgressBar, formatDate } from "@/components/learn/ui";
import { PageBackdrop } from "@/components/learn/page-backdrop";
import { cn } from "cn";
import { BrandTitle } from "@/components/learn/brand-title";
import { InstallPrompt } from "@/components/pwa/install-prompt";

export const metadata: Metadata = { title: "My Courses", robots: { index: false } };

const STATE_LABEL: Record<MyCourse["state"], { label: string; cls: string } | null> = {
  active: null,
  completed: { label: "Completed", cls: "bg-gradient-to-br from-primary to-brand-deep text-white" },
  "not-started": { label: "Coming soon", cls: "bg-xp/20 text-[#9a6200]" },
  expired: { label: "Access ended", cls: "bg-muted text-muted-foreground" },
  suspended: { label: "Suspended", cls: "bg-destructive/10 text-destructive" },
};

async function Courses({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const me = await requireUser("/mes-cours");
  const [{ bienvenue }, courses, stats] = await Promise.all([searchParams, myCourses(me), statsFor(me.id)]);
  // The course to pick up: the active one with something to do (else the first active one).
  const active = courses.filter((c) => c.state === "active");
  const current = active.find((c) => c.next) ?? active[0] ?? null;
  const goalPct = Math.min(100, Math.round((stats.todayXp / Math.max(1, stats.dailyGoal)) * 100));

  return (
    <div className="relative z-10 grid gap-7">
      {/* Pexels 6334070 (Pexels licence, free use): a library, blurred behind the page. */}
      <PageBackdrop src="/images/photos/courses-bg-960.webp" />
      {bienvenue && (
        <div role="status" className="flex animate-pop items-center gap-3 rounded-3xl bg-brand-deep p-5 text-white">
          <PartyPopper className="size-8 shrink-0 text-xp" aria-hidden />
          <p>
            <strong className="font-heading text-lg">Let’s go, {me.name}!</strong>
            <br />
            Your account is active. Here are your courses.
          </p>
        </div>
      )}

      {me.isStaff && (
        <Link href="/admin" className="flex items-center justify-between rounded-2xl border-2 border-dashed border-primary/30 bg-white/70 px-4 py-3 text-sm font-semibold text-primary hover:bg-brand-soft">
          You’re on the team: open the admin <ArrowRight className="size-4" aria-hidden />
        </Link>
      )}

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-brand-deep sm:text-4xl">Hello {me.name} 👋</h1>
          <p className="mt-1 text-ink/70">{current?.next ? "Pick up where you left off." : courses.length ? "All your MaelEnglish courses are here." : "Welcome to MaelEnglish."}</p>
        </div>
        {courses.length > 0 && (
          <dl className="flex gap-2 text-sm">
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-white/90 px-3 py-2">
              <Flame className={cn("size-5", stats.streak ? "text-coral" : "text-muted-foreground")} aria-hidden />
              <div>
                <dt className="text-xs text-muted-foreground">Streak</dt>
                <dd className="font-bold text-brand-deep">
                  {stats.streak} day{stats.streak === 1 ? "" : "s"}
                </dd>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-white/90 px-3 py-2">
              <Ring value={goalPct} />
              <div>
                <dt className="text-xs text-muted-foreground">Today&apos;s goal</dt>
                <dd className="font-bold text-brand-deep">
                  {stats.todayXp} / {stats.dailyGoal} XP
                </dd>
              </div>
            </div>
          </dl>
        )}
      </header>

      {current && <ContinuePanel course={current} />}

      <InstallPrompt />

      {courses.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-border bg-card p-8 text-center">
          <BookOpen className="mx-auto size-12 text-primary" aria-hidden />
          <h2 className="mt-3 text-xl font-extrabold text-brand-deep">No courses yet</h2>
          <p className="mt-1 text-muted-foreground">As soon as your enrolment is confirmed, your course appears here.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link href="/#programmes" className="inline-flex h-11 items-center rounded-2xl bg-primary px-5 font-semibold text-white">
              See the programmes
            </Link>
            <a href={whatsappLink()} target="_blank" rel="noopener" className="inline-flex h-11 items-center rounded-2xl border-2 border-border bg-white px-5 font-semibold text-brand-deep">
              Contact the team
            </a>
          </div>
        </div>
      ) : courses.length === 1 && current ? null : (
        <section aria-labelledby="my-courses" className="grid gap-4">
          <h2 id="my-courses" className="flex items-center gap-2 text-xl font-extrabold text-brand-deep">
            My courses <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-sm text-primary">{courses.length}</span>
          </h2>
          <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {courses.map((c) => (
              <li key={c.id}>
                <CourseCard course={c} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const KIND_LABEL: Record<string, string> = { lesson: "Lesson", activity: "Activity", challenge: "Speaking challenge" };

/** A small progress ring (today's goal, course progress). */
function Ring({ value, size = 28, stroke = 4, light = false }: { value: number; size?: number; stroke?: number; light?: boolean }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 -rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={light ? "stroke-white/20" : "stroke-brand-soft"} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className={light ? "stroke-white" : "stroke-primary"} />
    </svg>
  );
}

/** The cover of a course: its picture, the programme's photo, else a brand panel. */
function Cover({ course: c, className }: { course: MyCourse; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden bg-gradient-to-br from-primary to-brand-deep", className)}>
      {c.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.imageUrl} alt="" className="size-full object-cover" />
      ) : c.programPhoto ? (
        <Photo name={c.programPhoto} alt="" sizes="(max-width: 767px) 100vw, 480px" />
      ) : (
        <div className="grid size-full place-items-center bg-[radial-gradient(circle_at_20%_20%,rgb(255_255_255/0.16),transparent_45%),radial-gradient(circle_at_85%_90%,rgb(255_87_87/0.35),transparent_40%)]">
          <GraduationCap className="size-14 text-white/90" aria-hidden />
        </div>
      )}
    </div>
  );
}

/** « Continue where you left off »: straight to the next activity of the current course. */
function ContinuePanel({ course: c }: { course: MyCourse }) {
  const percent = c.stepsTotal ? Math.round((c.stepsDone / c.stepsTotal) * 100) : 0;
  const n = c.next;
  const Icon = n?.type === "step" ? (STEP_ICON[n.activityType] ?? STEP_ICON[n.kind] ?? Sparkles) : Trophy;
  const href = n?.type === "step" ? stepPath(c.id, n.stepId) : n?.type === "final-exam" ? examPath(c.id) : coursePath(c.id);
  const building = c.stepsTotal === 0;
  return (
    <section aria-label="Continue" className="overflow-hidden rounded-3xl bg-brand-deep text-white shadow-[0_24px_50px_-28px_rgb(27_36_89/0.8)] md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Cover course={c} className="aspect-[16/7] md:aspect-auto md:h-full" />
      <div className="grid gap-5 p-5 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-wide text-white/60 uppercase">{building ? "Your course" : "Continue where you left off"}</p>
            <h2 className="mt-1 text-2xl font-extrabold text-white">{c.title}</h2>
          </div>
          {!building && (
            <div className="relative grid shrink-0 place-items-center" aria-label={`${percent} % done`}>
              <Ring value={percent} size={64} stroke={6} light />
              <span className="absolute text-sm font-extrabold">{percent}%</span>
            </div>
          )}
        </div>

        {building ? (
          <p className="rounded-2xl bg-white/10 p-4 text-white/85">Your first activities are being prepared by the team. They appear here as soon as they&apos;re ready.</p>
        ) : n?.type === "step" ? (
          <Link href={href} className="group flex items-center gap-4 rounded-2xl bg-white p-4 text-ink transition hover:-translate-y-0.5">
            <span className={cn("grid size-12 shrink-0 place-items-center", n.kind === "lesson" ? "rounded-xl bg-brand-deep text-white" : n.kind === "challenge" ? "rounded-full border-2 border-coral bg-white text-coral" : "rounded-full bg-primary text-white")}>
              <Icon className="size-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-primary uppercase">
                {KIND_LABEL[n.kind]} · Module {n.moduleNo} · Unit {n.unitNo}
              </span>
              <span className="block truncate font-heading text-lg font-extrabold text-brand-deep">{n.title}</span>
              <span className="block truncate text-sm text-muted-foreground">
                {n.unitTitle}
                {n.minutes ? ` · ${n.minutes} min` : ""}
              </span>
            </span>
            <ArrowRight className="size-6 shrink-0 text-primary transition group-hover:translate-x-1" aria-hidden />
          </Link>
        ) : n?.type === "final-exam" ? (
          <p className="rounded-2xl bg-white/10 p-4 text-white/85">Every module is done: the final exam is open.</p>
        ) : (
          <p className="rounded-2xl bg-white/10 p-4 text-white/85">You&apos;re up to date: the next activities open soon.</p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {!building && (n ? (
            <Link href={href} className="inline-flex h-12 items-center gap-2 rounded-2xl bg-white px-6 font-bold text-brand-deep shadow-[0_4px_0_0_var(--color-coral)] transition hover:-translate-y-0.5">
              {n.type === "final-exam" ? "Take the final exam" : c.stepsDone ? "Continue" : "Start the course"} <ArrowRight className="size-5" aria-hidden />
            </Link>
          ) : null)}
          <Link href={coursePath(c.id)} className="inline-flex h-12 items-center gap-2 rounded-2xl border-2 border-white/30 px-5 font-semibold text-white hover:bg-white/10">
            <MapIcon className="size-5" aria-hidden /> Course map
          </Link>
          {!building && (
            <span className="text-sm text-white/70">
              {c.stepsDone} / {c.stepsTotal} activities{c.modulesTotal ? ` · ${c.modulesDone} / ${c.modulesTotal} modules` : ""}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

function CourseCard({ course: c }: { course: MyCourse }) {
  const percent = c.stepsTotal ? Math.round((c.stepsDone / c.stepsTotal) * 100) : 0;
  const badge = STATE_LABEL[c.state];
  const usable = c.state === "active" || c.state === "completed";
  const building = usable && c.stepsTotal === 0;
  const body = (
    <>
      <div className="relative aspect-[16/7]">
        <Cover course={c} className="absolute inset-0" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/50 to-transparent" />
        {c.isChallenge && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full border-2 border-coral bg-white px-2.5 py-1 text-xs font-bold text-coral-dark">
            <Zap className="size-3.5" aria-hidden /> Challenge
          </span>
        )}
        {badge && <span className={cn("absolute top-3 right-3 rounded-full px-2.5 py-1 text-xs font-bold", badge.cls)}>{badge.label}</span>}
        {c.programName && !sameName(c.programName, c.title) && <span className="absolute bottom-3 left-4 text-sm font-semibold text-white">{c.programName}</span>}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-xl font-extrabold">
          <BrandTitle title={c.title} />
        </h3>
        {c.state === "not-started" && c.startDate ? (
          <p className="mt-1 text-sm text-muted-foreground">Starts on {formatDate(c.startDate)}</p>
        ) : c.endDate && c.state === "active" ? (
          <p className="mt-1 text-sm text-muted-foreground">Access until {formatDate(c.endDate)}</p>
        ) : null}
        {building ? (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-brand-soft px-3 py-2.5 text-sm text-brand-deep">
            <Clock className="size-4 shrink-0 text-primary" aria-hidden /> First activities coming soon
          </p>
        ) : usable ? (
          <>
            <div className="mt-4 flex items-center justify-between text-sm font-semibold">
              <span className="text-ink/75">
                {c.stepsDone} / {c.stepsTotal} activities{c.modulesTotal ? ` · ${c.modulesTotal} module${c.modulesTotal > 1 ? "s" : ""}` : ""}
              </span>
              <span className="text-primary">{percent} %</span>
            </div>
            <ProgressBar value={percent} className="mt-1.5" />
            {c.next?.type === "step" && c.state === "active" && (
              <p className="mt-3 truncate text-sm text-muted-foreground">
                Next: <span className="font-semibold text-brand-deep">{c.next.title}</span>
              </p>
            )}
          </>
        ) : null}
        {usable && (
          <span className="mt-auto inline-flex items-center gap-1.5 pt-4 font-bold text-coral-dark">
            {c.state === "completed" ? "Review the course" : building ? "See the course" : c.stepsDone ? "Continue" : "Start"} <ArrowRight className="size-4 transition group-hover:translate-x-1" aria-hidden />
          </span>
        )}
      </div>
    </>
  );
  const cls = "group flex h-full flex-col overflow-hidden rounded-3xl border-2 border-border bg-card transition";
  return usable ? (
    <Link href={coursePath(c.id)} className={cn(cls, "hover:-translate-y-1 hover:border-primary/30 hover:shadow-[0_20px_44px_-24px_rgb(54_79_171/0.5)]")}>
      {body}
    </Link>
  ) : (
    <div className={cn(cls, "opacity-75")}>{body}</div>
  );
}

export default function MyCoursesPage({ searchParams }: PageProps<"/mes-cours">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Courses searchParams={searchParams} />
    </Suspense>
  );
}
