import { formOf } from "@/lib/placement/bank";
import { readCurrentUser } from "@/lib/auth/dal";
import { can } from "@/lib/admin/permissions";
import { connectDB } from "@/lib/db";
import { listAttempts } from "@/lib/placement/report";
import { PROGRAMMES } from "@/lib/placement/report-templates";
import type { ProgrammeId } from "@/lib/placement/scoring";

/** CSV of the placement tests (same filters as the list). */
export async function GET(req: Request) {
  const me = await readCurrentUser();
  if (!me || !can.viewPlacement({ id: me.id, role: me.role })) return new Response("Forbidden", { status: 403 });
  await connectDB();
  const sp = new URL(req.url).searchParams;
  const { rows } = await listAttempts({ q: sp.get("q") ?? "", speaking: sp.get("oral") ?? "", level: sp.get("niveau") ?? "", from: sp.get("depuis") ?? "", status: sp.get("statut") ?? "", tier: sp.get("offre") ?? "" }, 5000);
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const out = [
    ["Date", "Version", "Test", "First name", "Last name", "Field", "Email", "WhatsApp", "Level", "Score", "Programme", "Speaking", "Call score", "Retake", "Newsletter", "Follow-up"],
    ...rows.map((d) => [d.writtenAt?.toISOString().slice(0, 10), d.tier === "premium" ? (d.premium?.via ? `Premium (${d.premium.via})` : "Premium (not paid)") : "Free", formOf(d.form).label, d.lead?.firstName, d.lead?.lastName, d.lead?.field, d.lead?.email, d.lead?.phone, d.overallLevel, d.overallScore, PROGRAMMES[d.recommendedProgramme as ProgrammeId]?.name ?? "", d.speakingStatus, d.call?.score ?? "", d.isRetake ? "yes" : "no", d.lead?.consentMarketing ? "yes" : "no", d.status]),
  ];
  return new Response("﻿" + out.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="placement-tests-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" },
  });
}
