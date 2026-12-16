import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Types } from "mongoose";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Check, X } from "lucide-react";
import { PlacementAttempt, type PlacementAttemptDoc } from "@/models";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import type { Debrief } from "@/lib/ai";
import { CEFR, PRON, SA1_OPTIONS, UNIT_IDS, formOf, type Mcq, type PronItem } from "@/lib/placement/bank";
import type { PlacementResult } from "@/lib/placement/scoring";
import { PROGRAMMES, PRIORITY_TEXT } from "@/lib/placement/report-templates";
import type { CoachReview } from "@/lib/placement/report";
import { displayPhone } from "@/lib/phone";
import { Card, PageHeader, fmtDate } from "@/components/admin/ui";
import { StatusSelect } from "@/components/admin/placement/status-select";
import { ReviewForm } from "@/components/admin/placement/review-form";
import { RoadmapForm } from "@/components/admin/placement/roadmap-form";
import type { RoadmapPlan } from "@/lib/placement/roadmap-types";
import { formatCode } from "@/lib/placement/premium";
import { SendCodeButton } from "@/components/admin/placement/send-code-button";
import { PageSkeleton } from "@/components/learn/ui";
import { cn } from "cn";

export const metadata: Metadata = { title: "Placement test" };

const UNIT_LABEL: Record<string, string> = { grammar: "Grammar", vocabulary: "Vocabulary", L1: "Listening 1 (A1)", L2: "Listening 2 (A2)", L3: "Listening 3 (B1)", L4: "Listening 4 (B2)", L5: "Listening 5 (C1)", pron: "Pronunciation" };
const pct = (c: { correct: number; total: number }) => (c.total ? `${c.correct}/${c.total}` : "—");
type Resp = { answer: string; correct: boolean; ms: number; plays: number | null };

function Answers({ title, items, responses }: { title: string; items: (Mcq | PronItem)[]; responses: Record<string, Resp> }) {
  return (
    <details className="rounded-2xl border border-border bg-card p-4">
      <summary className="cursor-pointer font-bold text-brand-deep">
        {title} · {items.filter((i) => responses[i.id]?.correct).length}/{items.length} right
      </summary>
      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="py-1 pr-2">Item</th>
            <th className="py-1 pr-2">Question</th>
            <th className="py-1 pr-2">Answer given</th>
            <th className="py-1 pr-2">Right answer</th>
            <th className="py-1">Time</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => {
            const r = responses[it.id];
            const given = r?.answer === "dont_know" ? "Je ne sais pas" : (it.options.find((o) => o.id === r?.answer)?.text ?? "—");
            return (
              <tr key={it.id} className="border-t border-border align-top">
                <td className="py-1.5 pr-2 whitespace-nowrap">
                  {r?.correct ? <Check className="inline size-4 text-primary" aria-label="right" /> : <X className="inline size-4 text-coral-dark" aria-label="wrong" />} {it.id}
                  {"cefr" in it ? <span className="ml-1 text-xs text-muted-foreground">{it.cefr}</span> : null}
                </td>
                <td className="py-1.5 pr-2" lang="en">
                  {"stem" in it ? it.stem : it.script}
                </td>
                <td className={cn("py-1.5 pr-2", r?.correct ? "text-primary" : "text-coral-dark")}>{given}</td>
                <td className="py-1.5 pr-2">{it.options.find((o) => o.id === it.answer)?.text}</td>
                <td className="py-1.5 whitespace-nowrap text-muted-foreground">
                  {r?.ms ? `${Math.round(r.ms / 1000)} s` : "—"}
                  {r?.plays != null ? ` · ${r.plays}▶` : ""}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff("/admin/test-de-niveau");
  if (!can.viewPlacement(actorOf(me))) redirect("/admin");
  await connection();
  const { id } = await params;
  if (!Types.ObjectId.isValid(id)) notFound();
  const d = await PlacementAttempt.findById(id).lean<PlacementAttemptDoc>();
  if (!d?.lead) notFound();
  const r = d.result as PlacementResult | null;
  const l = d.lead;
  const responses = (d.responses ?? {}) as Record<string, Resp>;
  const units = (d.units ?? {}) as Record<string, { startedAt: string; submittedAt: string | null; timedOut: boolean }>;
  const sa = (d.selfAssessment ?? {}) as { sa1?: string; sa2?: number; sa3?: number };
  const debrief = d.call?.status === "debriefed" ? (d.call.debrief as Debrief) : null;
  const review = (d.coachReview ?? null) as CoachReview | null;
  const form = formOf(d.form);
  const history = await PlacementAttempt.find({ "lead.email": l.email, _id: { $ne: d._id }, writtenAt: { $ne: null } }).select("writtenAt overallLevel overallScore").sort({ writtenAt: -1 }).limit(10).lean();

  return (
    <div className="grid max-w-5xl gap-5">
      <PageHeader
        back={{ href: "/admin/test-de-niveau", label: "Placement tests" }}
        title={`${l.firstName} ${l.lastName}`}
        subtitle={[
          form.id === "general" ? "General test (A1 → C1)" : `${form.label} test (${form.levels[0]} → ${form.levels[form.levels.length - 1]})`,
          d.tier === "premium" ? `Premium (${d.premium?.status !== "unlocked" ? (d.premium?.codeRequestedAt ? "code requested" : "not paid") : d.premium.via === "payment" ? `paid ${d.premium.priceFcfa} FCFA` : d.premium.via === "code" ? `code ${formatCode(d.premium.code ?? "")}` : "staff test"})` : "Free",
          l.field,
          l.email,
          l.phone ? displayPhone(l.phone) : "",
          `finished ${fmtDate(d.writtenAt)}`,
          d.isRetake ? "retake" : "",
          d.utmSource ? `via ${d.utmSource}` : "",
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={<StatusSelect id={String(d._id)} status={d.status ?? "new"} />}
      />

      {d.tier === "premium" && d.premium?.status !== "unlocked" && d.premium?.codeRequestedAt && can.managePlacement(actorOf(me)) && (
        <Card title="Premium code request" description={`Asked ${fmtDate(d.premium.codeRequestedAt)}. Once they have paid, send the code: it is emailed with the link to their test, and you can send it on WhatsApp too.`}>
          <SendCodeButton attemptId={String(d._id)} sentCode={d.premium.sentCode ? formatCode(d.premium.sentCode) : undefined} />
        </Card>
      )}

      {r && (
        <Card title={`Level ${r.overall.level} · ${r.score}/100 · ${PROGRAMMES[r.programme].name}`}>
          <div className="grid gap-4 text-sm">
            <table className="w-full">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-1 pr-2">Section</th>
                  <th className="py-1 pr-2">Level</th>
                  {CEFR.map((c) => (
                    <th key={c} className="py-1 pr-2">
                      {c}
                    </th>
                  ))}
                  <th className="py-1">Points</th>
                </tr>
              </thead>
              <tbody>
                {(["grammar", "vocabulary", "listening"] as const).map((k) => (
                  <tr key={k} className="border-t border-border">
                    <td className="py-1.5 pr-2 font-semibold capitalize">{k}</td>
                    <td className="py-1.5 pr-2 font-bold text-primary">{r[k].level}</td>
                    {CEFR.map((c) => (
                      <td key={c} className="py-1.5 pr-2 tabular-nums">
                        {pct(r[k].byLevel[c])}
                      </td>
                    ))}
                    <td className="py-1.5 tabular-nums">{Math.round(r.points[k] * 10) / 10}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <strong>Pronunciation:</strong> {r.pronunciation.correct}/{r.pronunciation.total} listening items{r.pronunciation.repeat != null ? ` · listen and repeat ${r.pronunciation.repeat} % of words understood` : ""}{r.pronunciation.readAloud !== null ? ` · read aloud ${r.pronunciation.readAloud} % of words understood` : ""} → {r.pronunciation.indicator ?? "—"}
            </p>
            {r.speaking && (
              <p>
                <strong>Speaking (Team Ish call, level {r.speaking.difficulty}):</strong> {r.speaking.level} · debrief average {r.speaking.average}/10
              </p>
            )}
            <p>
              <strong>Tag groups:</strong>{" "}
              {Object.entries(r.groups)
                .map(([k, c]) => `${k.replace(/_/g, " ")} ${pct(c)}`)
                .join(" · ")}
            </p>
            <p>
              <strong>Priorities:</strong> {r.priorities.map((p) => PRIORITY_TEXT[p].title).join(" · ")}
            </p>
            <p>
              <strong>Self-assessment:</strong> speaking « {SA1_OPTIONS.find((o) => o.value === sa.sa1)?.label ?? "—"} » · understood easily {sa.sa2 ?? "—"}/5 · understands natives {sa.sa3 ?? "—"}/5
              {r.perception ? ` → ${r.perception === "under" ? "underestimates" : "overestimates"} themselves` : ""}
            </p>
            <p>
              <strong>Integrity:</strong> {r.dontKnow} « Je ne sais pas » · left the tab {d.tabSwitches ?? 0}× · {(d.lateResponses ?? []).length} late answer(s) ignored
            </p>
            <div className="flex flex-wrap gap-1.5">
              {UNIT_IDS.map((u) => {
                const x = units[u];
                const s = x?.submittedAt ? Math.round((new Date(x.submittedAt).getTime() - new Date(x.startedAt).getTime()) / 1000) : null;
                return (
                  <span key={u} className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", x?.timedOut ? "border border-coral text-coral-dark" : "bg-muted text-brand-deep")}>
                    {UNIT_LABEL[u]}: {s === null ? "—" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`}
                    {x?.timedOut ? " (time up)" : ""}
                  </span>
                );
              })}
            </div>
          </div>
        </Card>
      )}

      {d.tier === "premium" && d.premium?.status === "unlocked" && (
        <Card title="3-month roadmap" description="Premium: drafted by the AI from the results and the call. Edit it, then publish: the person sees it on their result and gets an email.">
          {d.roadmap?.plan ? (
            <RoadmapForm
              id={String(d._id)}
              plan={d.roadmap.plan as RoadmapPlan}
              source={d.roadmap.source ?? "ai"}
              publishedAt={d.roadmap.publishedAt ? new Date(d.roadmap.publishedAt).toISOString() : null}
              editedAt={d.roadmap.editedAt ? new Date(d.roadmap.editedAt).toISOString() : null}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{d.completedAt ? "The draft is being prepared (a few minutes): reload the page." : "Drafted once the person has seen their result."}</p>
          )}
        </Card>
      )}

      <Card title="Listen and repeat">
        <div className="grid gap-1 text-sm">
          {d.repeat?.skipped ? (
            <p className="text-muted-foreground">Skipped (no microphone or a browser without speech recognition).</p>
          ) : d.repeat ? (
            <>
              <p className="font-bold text-brand-deep">{d.repeat.percent} % of words understood (browser speech recognition)</p>
              <ul className="grid gap-1">
                {(d.repeat.sentences ?? []).map((s, i) => (
                  <li key={i}>
                    <span className="font-semibold tabular-nums">{s.percent} %</span> <span lang="en">{s.text}</span>
                    {s.heard ? (
                      <span className="block text-muted-foreground" lang="en">
                        heard: « {s.heard} »
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-muted-foreground">Not taken (tests started before 16 December 2026, or no audio for the sentences yet).</p>
          )}
        </div>
      </Card>

      <Card title="Speaking part">
        <div className="grid gap-4 text-sm">
          {d.readAloud ? (
            <div className="grid gap-1">
              <p className="font-bold text-brand-deep">Read aloud · {d.readAloud.percent} % of words understood (browser speech recognition)</p>
              <ul className="grid gap-1">
                {(d.readAloud.sentences ?? []).map((s, i) => (
                  <li key={i}>
                    <span className="font-semibold tabular-nums">{s.percent} %</span> <span lang="en">{s.text}</span>
                    {s.heard ? (
                      <span className="block text-muted-foreground" lang="en">
                        heard: « {s.heard} »
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-muted-foreground">No read-aloud check.</p>
          )}
          {d.call ? (
            <div className="grid gap-2">
              <p className="font-bold text-brand-deep">
                Team Ish call · level {d.call.difficulty} · {d.call.status} · {Math.round((d.call.durationS ?? 0) / 6) / 10} min{d.call.score != null ? ` · ${d.call.score}/100` : ""}
                {d.call.note ? ` · ${d.call.note}` : ""}
              </p>
              {d.call.providerConversationId && (d.call.durationS ?? 0) > 0 && <audio controls preload="none" src={`/admin/test-de-niveau/enregistrement/${d._id}`} className="w-full max-w-md" />}
              {debrief && (
                <div className="grid gap-1 rounded-xl bg-brand-soft p-3">
                  <p>{debrief.summary}</p>
                  <p className="text-xs text-muted-foreground">
                    Grammar {debrief.scores.grammar} · Vocabulary {debrief.scores.vocabulary} · Fluency {debrief.scores.fluency} · Tone {debrief.scores.tone} · Goals {debrief.scores.goalCompletion} (/10)
                  </p>
                  {debrief.corrections.slice(0, 5).map((c, i) => (
                    <p key={i} lang="en">
                      <span className="text-coral-dark line-through">{c.original}</span> → <span className="font-semibold text-primary">{c.corrected}</span>
                    </p>
                  ))}
                </div>
              )}
              {(d.call.transcript ?? []).length > 0 && (
                <details>
                  <summary className="cursor-pointer font-semibold text-primary">Transcript</summary>
                  <ol className="mt-2 grid gap-1">
                    {(d.call.transcript ?? []).map((t, i) => (
                      <li key={i} lang="en" className={t.role === "user" ? "font-semibold text-brand-deep" : "text-muted-foreground"}>
                        {t.role === "user" ? `${l.firstName}: ` : "Team Ish: "}
                        {t.text}
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </div>
          ) : (
            <p className="text-muted-foreground">No Team Ish call.</p>
          )}
          {(d.call?.status === "debriefed" || d.readAloud || review) && (
            <ReviewForm
              id={String(d._id)}
              computed={r ? PROGRAMMES[r.programme].name : ""}
              initial={{ scores: review?.scores ?? {}, comment: review?.comment ?? "", privateNote: review?.privateNote ?? "", programme: review?.programme ?? "" }}
              publishedAt={review?.publishedAt ?? null}
            />
          )}
        </div>
      </Card>

      <div className="grid gap-3">
        <h2 className="font-heading text-lg font-extrabold text-brand-deep">Answers</h2>
        <Answers title="Grammar" items={form.grammar} responses={responses} />
        <Answers title="Vocabulary" items={form.vocabulary} responses={responses} />
        <Answers title="Listening" items={form.clips.flatMap((c) => c.items)} responses={responses} />
        <Answers title="Pronunciation" items={PRON.filter((p) => responses[p.id] || p.kind === "single")} responses={responses} />
      </div>

      {history.length > 0 && (
        <Card title="Other tests with this email">
          <ul className="grid gap-1 text-sm">
            {history.map((h) => (
              <li key={String(h._id)}>
                <Link href={`/admin/test-de-niveau/${h._id}`} className="font-semibold text-primary hover:underline">
                  {fmtDate(h.writtenAt)}
                </Link>{" "}
                · {h.overallLevel} · {h.overallScore}/100
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Detail params={params} />
    </Suspense>
  );
}
