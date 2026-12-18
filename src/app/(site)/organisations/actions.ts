"use server";

import { countryName } from "@/lib/countries";
import { connectDB } from "@/lib/db";
import { clientIp } from "@/lib/auth/session";
import { hitRateLimit } from "@/lib/auth/service";
import { RequestError, adminEmails, createOrgRequest } from "@/lib/requests";
import { sendNewRequestEmail } from "@/lib/email";
import { displayPhone } from "@/lib/phone";

export type OrgState = { error?: string; field?: string; values?: Record<string, string> } | { ok: true; firstName: string; organization: string; summary: string } | undefined;

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** « Demander une proposition » (/organisations): saved with the sign-up requests, admins emailed. */
export async function submitOrgRequest(_: OrgState, form: FormData): Promise<OrgState> {
  const values = {
    organization: str(form, "organization"),
    sector: str(form, "sector"),
    teamSize: str(form, "teamSize"),
    deadline: str(form, "deadline"),
    firstName: str(form, "firstName"),
    lastName: str(form, "lastName"),
    role: str(form, "role"),
    country: str(form, "country"),
    phoneNumber: str(form, "phoneNumber"),
    email: str(form, "email"),
    message: str(form, "message"),
  };
  // Honeypot: real people never fill this hidden field.
  if (str(form, "website")) return { ok: true, firstName: values.firstName, organization: values.organization, summary: "" };

  try {
    await connectDB();
    const limit = await hitRateLimit(`signup:ip:${await clientIp()}`, 5, 60 * 60 * 1000);
    if (!limit.allowed) return { error: "Vous avez déjà envoyé plusieurs demandes. Réessayez plus tard ou écrivez-nous sur WhatsApp.", values };
    const all = await hitRateLimit("signup:all", 60, 60 * 60 * 1000);
    if (!all.allowed) return { error: "Trop de demandes en ce moment. Réessayez dans une heure ou écrivez-nous sur WhatsApp.", values };

    const r = await createOrgRequest({ ...values, consent: form.get("consent") === "on" });
    const org = r.organization!;
    try {
      const to = await adminEmails();
      if (to.length) {
        await sendNewRequestEmail(to, {
          name: `${r.firstName} ${r.lastName}`,
          phone: displayPhone(r.phoneE164),
          email: r.email ?? "",
          country: countryName(r.country),
          offer: "",
          kind: "organisation",
          message: r.message ?? "",
          org: { name: org.name ?? "", sector: org.sector ?? "", teamSize: org.teamSize ?? "", deadline: org.deadline ?? "", role: org.role ?? "" },
        });
      }
    } catch (e) {
      console.error("organisation request notification", e); // the request is saved anyway
    }
    const summary = [
      "Bonjour,",
      "",
      "Je viens de demander une proposition de formation sur le site MaelEnglish.",
      "",
      `Organisation : ${org.name}`,
      `Personnes à former : ${org.teamSize}`,
      `Contact : ${r.firstName} ${r.lastName}`,
    ].join("\n");
    return { ok: true, firstName: r.firstName, organization: org.name ?? "", summary };
  } catch (e) {
    if (e instanceof RequestError) return { error: e.message, field: e.field, values };
    throw e;
  }
}
