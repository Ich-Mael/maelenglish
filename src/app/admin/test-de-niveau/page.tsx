import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { BarChart3, Briefcase, Crown, Download, Mail, Map as MapIcon, MessagesSquare, Search, Settings } from "lucide-react";
import { actorOf, requireStaff } from "@/lib/admin/context";
import { can } from "@/lib/admin/permissions";
import { listAttempts } from "@/lib/placement/report";
import { codeRequests, formatCode } from "@/lib/placement/premium";
import { formOf } from "@/lib/placement/bank";
import { SendCodeButton } from "@/components/admin/placement/send-code-button";
import { PROGRAMMES } from "@/lib/placement/report-templates";
import { placementReady } from "@/lib/placement/audio";
import { isLaunched } from "@/lib/features";
import type { ProgrammeId } from "@/lib/placement/scoring";
import { displayPhone, normalizePhone } from "@/lib/phone";
import { EmptyState, PageHeader, fmtDate, inputCls } from "@/components/admin/ui";
import { StatusSelect } from "@/components/admin/placement/status-select";
import { PageSkeleton } from "@/components/learn/ui";
import { cn } from "cn";

export const metadata: Metadata = { title: "Placement tests" };

const SPEAKING: Record<string, { label: string; cls: string }> = {
  not_taken: { label: "No speaking part", cls: "bg-muted text-muted-foreground" },
  pending_review: { label: "Speaking to review", cls: "border border-coral bg-white text-coral-dark" },
  reviewed: { label: "Speaking reviewed", cls: "bg-brand-soft text-primary" },
};
const LEVELS = ["Pré-A1", "A1", "A2", "B1", "B2", "C1"];
type SP = { q?: string; oral?: string; niveau?: string; depuis?: string; statut?: string; offre?: string };
const OFFERS = [
  { value: "", label: "All tests" },
  { value: "premium", label: "Premium" },
  { value: "roadmap", label: "Roadmap to publish" },
  { value: "free", label: "Free" },
];

async function Attempts({ searchParams }: { searchParams: Promise<SP> }) {
  const me = await requireStaff("/admin/test-de-niveau");
  const actor = actorOf(me);
  if (!can.viewPlacement(actor)) redirect("/admin");
  await connection();
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const speaking = ["not_taken", "pending_review", "reviewed"].includes(sp.oral ?? "") ? sp.oral! : "";
  const level = LEVELS.includes(sp.niveau ?? "") ? sp.niveau! : "";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.depuis ?? "") ? sp.depuis! : "";
  const status = ["new", "contacted", "closed"].includes(sp.statut ?? "") ? sp.statut! : "";
  const offer = OFFERS.some((o) => o.value === sp.offre) ? sp.offre! : "";
  const [r, ready, launched] = await Promise.all([listAttempts({ q, speaking, level, from, status, tier: offer }), placementReady(), isLaunched("placement")]);
  const params = (p: Record<string, string>) => {
    const u = new URLSearchParams({ ...(q ? { q } : {}), ...(speaking ? { oral: speaking } : {}), ...(level ? { niveau: level } : {}), ...(from ? { depuis: from } : {}), ...(status ? { statut: status } : {}), ...(offer ? { offre: offer } : {}), ...p });
    for (const [k, v] of [...u.entries()]) if (!v) u.delete(k);
    return u.size ? `?${u}` : "";
  };
  const tabs = [
    { value: "", label: "All", n: r.written },
    { value: "pending_review", label: "Speaking to review", n: r.speaking.pending_review ?? 0 },
    { value: "reviewed", label: "Reviewed", n: r.speaking.reviewed ?? 0 },
    { value: "not_taken", label: "No speaking part", n: r.speaking.not_taken ?? 0 },
  ];
  const manage = can.managePlacement(actor);
  const requests = manage ? await codeRequests() : [];

  return (
    <div className="grid max-w-6xl gap-5">
      <PageHeader
        title="Placement tests"
        subtitle="People who took the placement test (/test-de-niveau) without an account: Free (level and score) or Premium (+ Team Ish call, detailed feedback and the 3-month roadmap you publish)."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/test-de-niveau/stats" className="inline-flex h-10 items-center gap-2 rounded-xl border-2 border-border bg-white px-3.5 text-sm font-semibold text-brand-deep hover:border-primary/40">
              <BarChart3 className="size-4" aria-hidden /> Item statistics
            </Link>
            {manage && (
              <Link href="/admin/test-de-niveau/reglages" className="inline-flex h-10 items-center gap-2 rounded-xl border-2 border-border bg-white px-3.5 text-sm font-semibold text-brand-deep hover:border-primary/40">
                <Settings className="size-4" aria-hidden /> Settings & audio
              </Link>
            )}
            <a href={`/admin/test-de-niveau/export${params({})}`} className="inline-flex h-10 items-center gap-2 rounded-xl border-2 border-border bg-white px-3.5 text-sm font-semibold text-brand-deep hover:border-primary/40">
              <Download className="size-4" aria-hidden /> Export CSV
            </a>
          </div>
        }
      />

      {(!ready.ready || !launched) && (
        <p className="rounded-2xl border-2 border-coral/50 bg-white p-4 text-sm text-ink">
          {!ready.ready ? (
            <>
              The test can&apos;t run yet: audio missing ({ready.missing.join(", ")}).{" "}
              {manage && (
                <Link href="/admin/test-de-niveau/reglages" className="font-semibold text-primary underline">
                  Generate it
                </Link>
              )}
            </>
          ) : (
            <>
              Not launched: only staff can take the test.{" "}
              {manage && (
                <Link href="/admin/fonctionnalites" className="font-semibold text-primary underline">
                  Launch it
                </Link>
              )}
            </>
          )}
        </p>
      )}

      {ready.ready && ready.forms.length < 3 && (
        <p className="rounded-2xl border-2 border-primary/30 bg-white p-4 text-sm text-ink">
          Level versions not offered yet (their audio is missing):{" "}
          {(["intermediate", "upper"] as const)
            .filter((f) => !ready.forms.includes(f))
            .map((f) => `${formOf(f).label} (${ready.missingByForm[f].length} audio)`)
            .join(", ")}
          . People take the general test until then.{" "}
          {manage && (
            <Link href="/admin/test-de-niveau/reglages" className="font-semibold text-primary underline">
              Generate the audio
            </Link>
          )}
        </p>
      )}

      {requests.length > 0 && (
        <section className="grid gap-3 rounded-2xl border-2 border-primary/40 bg-white p-4">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-lg font-extrabold text-brand-deep">
              <Crown className="size-4" aria-hidden /> Premium code requests
            </h2>
            <p className="text-sm text-muted-foreground">No online payment yet: these people asked for an access code. Once they have paid, send the code (emailed with the link to their test; WhatsApp too).</p>
          </div>
          <ul className="grid gap-2">
            {requests.map((d) => {
              const l = d.lead!;
              return (
                <li key={String(d._id)} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1fr_auto] sm:items-center">
                  <div className="min-w-0">
                    <Link href={`/admin/test-de-niveau/${d._id}`} className="font-bold text-brand-deep hover:text-primary">
                      {l.firstName} {l.lastName}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {[l.field, l.email, l.phone ? displayPhone(l.phone) : "", `asked ${fmtDate(d.premium?.codeRequestedAt)}`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <SendCodeButton attemptId={String(d._id)} sentCode={d.premium?.sentCode ? formatCode(d.premium.sentCode) : undefined} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { label: "Finished (email given)", value: r.written, accent: false },
          { label: "Premium", value: r.premium, accent: false },
          { label: "Roadmaps to publish", value: r.roadmaps, accent: r.roadmaps > 0 },
          { label: "Speaking to review", value: r.speaking.pending_review ?? 0, accent: (r.speaking.pending_review ?? 0) > 0 },
          { label: "Completion rate", value: r.started ? `${Math.round((r.written / r.started) * 100)} %` : "—", accent: false },
        ].map((x) => (
          <div key={x.label} className={cn("flex flex-col-reverse rounded-2xl border bg-card px-4 py-3", x.accent ? "border-coral/50" : "border-border")}>
            <dt className="text-xs font-semibold text-muted-foreground">{x.label}</dt>
            <dd className={cn("font-heading text-2xl font-extrabold tabular-nums", x.accent ? "text-coral-dark" : "text-brand-deep")}>{x.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-3 rounded-2xl border border-border bg-card p-3">
        <form action="/admin/test-de-niveau" className="flex flex-wrap gap-2">
          {speaking && <input type="hidden" name="oral" value={speaking} />}
          {offer && <input type="hidden" name="offre" value={offer} />}
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input name="q" defaultValue={q} placeholder="Search a name, email, phone or field…" className={cn(inputCls, "pl-9")} />
          </label>
          <select name="niveau" defaultValue={level} className={cn(inputCls, "w-auto")} aria-label="Level">
            <option value="">All levels</option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <select name="statut" defaultValue={status} className={cn(inputCls, "w-auto")} aria-label="Follow-up">
            <option value="">Any follow-up</option>
            <option value="new">To contact</option>
            <option value="contacted">Contacted</option>
            <option value="closed">Closed</option>
          </select>
          <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
            Since
            <input type="date" name="depuis" defaultValue={from} className={cn(inputCls, "w-auto")} />
          </label>
          <button type="submit" className="h-10 rounded-xl bg-primary px-4 text-sm font-bold text-white hover:brightness-110">
            Search
          </button>
        </form>
        <nav aria-label="Version" className="flex flex-wrap gap-1.5">
          {OFFERS.map((o) => (
            <Link key={o.value || "all"} href={`/admin/test-de-niveau${params({ offre: o.value })}`} className={cn("inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-sm font-semibold", offer === o.value ? "border-brand-deep bg-brand-deep text-white" : "border-border bg-white text-brand-deep hover:border-primary/40")}>
              {o.value === "premium" && <Crown className="size-3.5" aria-hidden />}
              {o.label}
              {o.value === "roadmap" && <span className={cn("rounded-full px-1.5 text-xs tabular-nums", offer === o.value ? "bg-white/20" : "bg-muted")}>{r.roadmaps}</span>}
            </Link>
          ))}
        </nav>
        <nav aria-label="Speaking part" className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <Link key={t.value || "all"} href={`/admin/test-de-niveau${params({ oral: t.value })}`} className={cn("inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-sm font-semibold", speaking === t.value ? "border-primary bg-primary text-white" : "border-border bg-white text-brand-deep hover:border-primary/40")}>
              {t.label}
              <span className={cn("rounded-full px-1.5 text-xs tabular-nums", speaking === t.value ? "bg-white/20" : "bg-muted")}>{t.n}</span>
            </Link>
          ))}
        </nav>
      </div>

      {r.rows.length === 0 ? (
        <EmptyState>{q || speaking || level || from || status || offer ? "No test matches these filters." : "No finished test yet. Share the link: /test-de-niveau"}</EmptyState>
      ) : (
        <ul className="grid gap-3">
          {r.rows.map((d) => {
            const l = d.lead!;
            const sp = SPEAKING[d.speakingStatus ?? "not_taken"];
            const phone = l.phone ? normalizePhone(l.phone) : null;
            return (
              <li key={String(d._id)} className={cn("grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-[auto_1fr_auto] sm:items-center", d.speakingStatus === "pending_review" ? "border-coral/40" : "border-border")}>
                <span className="flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-brand-deep text-white">
                  <span className="font-heading text-lg leading-none font-extrabold">{d.overallLevel || "—"}</span>
                  <span className="text-[10px] font-semibold opacity-80">{d.overallScore ?? "—"}/100</span>
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2">
                    <Link href={`/admin/test-de-niveau/${d._id}`} className="font-heading text-lg font-extrabold text-brand-deep hover:text-primary">
                      {l.firstName} {l.lastName}
                    </Link>
                    {l.field && (
                      <span className="inline-flex items-center gap-1 text-sm text-ink/70">
                        <Briefcase className="size-3.5" aria-hidden /> {l.field}
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {l.email}
                    {l.phone ? ` · ${displayPhone(l.phone)}` : ""} · {fmtDate(d.writtenAt)} · {PROGRAMMES[d.recommendedProgramme as ProgrammeId]?.name ?? "—"}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-1.5">
                    {d.form && d.form !== "general" && <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-primary">{formOf(d.form).label}</span>}
                    {d.tier === "premium" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-deep px-2.5 py-0.5 text-xs font-bold text-white">
                        <Crown className="size-3" aria-hidden /> Premium
                      </span>
                    ) : (
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">Free</span>
                    )}
                    {d.tier === "premium" && d.roadmap?.generatedAt && !d.roadmap.publishedAt && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-coral bg-white px-2.5 py-0.5 text-xs font-bold text-coral-dark">
                        <MapIcon className="size-3" aria-hidden /> Roadmap to publish
                      </span>
                    )}
                    {d.tier === "premium" && <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", sp.cls)}>{sp.label}</span>}
                    {d.call?.status === "debriefed" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-brand-deep">
                        <MessagesSquare className="size-3" aria-hidden /> Call {d.call.score ?? "—"}/100
                      </span>
                    )}
                    {d.isRetake && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">Retake</span>}
                    {(d.tabSwitches ?? 0) > 2 && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">Left the tab {d.tabSwitches}×</span>}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {phone && (
                    <a href={`https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Bonjour ${l.firstName},\n\nC'est l'équipe MaelEnglish. Merci d'avoir passé notre test de niveau.\n\nVotre résultat : *${d.overallLevel}*\n\nAvez-vous des questions sur le programme recommandé ?`)}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center rounded-xl border-2 border-border px-3 text-sm font-semibold text-brand-deep hover:border-primary/40">
                      WhatsApp
                    </a>
                  )}
                  <a href={`mailto:${l.email}`} className="inline-flex size-9 items-center justify-center rounded-xl border-2 border-border text-brand-deep hover:border-primary/40" aria-label={`Email ${l.firstName}`}>
                    <Mail className="size-4" aria-hidden />
                  </a>
                  <StatusSelect id={String(d._id)} status={d.status ?? "new"} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Attempts searchParams={searchParams} />
    </Suspense>
  );
}
