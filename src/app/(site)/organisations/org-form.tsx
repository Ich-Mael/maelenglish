"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { COUNTRIES, OTHER_COUNTRY, countryOf } from "@/lib/countries";
import { waLink } from "@/lib/site";
import { FormMessage, SubmitButton } from "@/components/auth/form-parts";
import { WhatsAppButton } from "@/components/site/ui";
import { submitOrgRequest, type OrgState } from "./actions";
import { cn } from "cn";

const TEAM_SIZES = ["1 à 5", "6 à 15", "16 à 50", "Plus de 50"];

const input =
  "h-12 w-full rounded-xl border-2 border-border bg-background px-4 text-base outline-none transition focus:border-primary aria-invalid:border-destructive";

function Field({ label, name, hint, error, children }: { label: string; name: string; hint?: string; error?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={name} className="text-sm font-semibold text-brand-deep">
        {label}
      </label>
      {children}
      {hint && <p className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>{hint}</p>}
    </div>
  );
}

/** « Demander une proposition »: the organisation, then the contact person. */
export function OrgForm() {
  const [state, action] = useActionState<OrgState, FormData>(submitOrgRequest, undefined);
  const [countryPicked, setCountry] = useState<string | null>(null);

  if (state && "ok" in state) {
    return (
      <div className="grid justify-items-center gap-4 py-6 text-center">
        <CheckCircle2 className="size-16 animate-pop text-success" aria-hidden />
        <h3 className="text-2xl font-extrabold text-primary">Merci {state.firstName} !</h3>
        <p className="max-w-md text-ink/80">Votre demande est bien reçue. Nous vous recontactons sous 48 h pour comprendre vos besoins et préparer une proposition pour {state.organization || "votre organisation"}.</p>
        {state.summary && (
          <WhatsAppButton href={waLink(state.summary)} className="mt-2" cta="whatsapp-organisations-sent">
            Envoyer aussi sur WhatsApp
          </WhatsAppButton>
        )}
      </div>
    );
  }

  const v = (state && "values" in state && state.values) || {};
  const err = state && "error" in state ? state : undefined;
  const bad = (f: string) => err?.field === f;
  const country = countryPicked ?? v.country ?? "BF";
  const dial = countryOf(country)?.dial ?? "";

  return (
    <form action={action} className="grid gap-5" noValidate data-cta="organisations-form">
      <FormMessage error={err?.error} />
      {/* Honeypot (hidden from people and screen readers). */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Site web <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <fieldset className="grid gap-5">
        <legend className="mb-1 font-heading text-lg font-extrabold text-brand-deep">Votre organisation</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Nom de l’organisation" name="organization" error={bad("organization")}>
            <input id="organization" name="organization" required autoComplete="organization" defaultValue={v.organization} aria-invalid={bad("organization")} className={input} />
          </Field>
          <Field label="Secteur (facultatif)" name="sector">
            <input id="sector" name="sector" placeholder="Ex. ONG, mines, banque, institution…" defaultValue={v.sector} className={input} />
          </Field>
          <Field label="Nombre de personnes à former" name="teamSize" error={bad("teamSize")}>
            <select id="teamSize" name="teamSize" required defaultValue={v.teamSize ?? ""} aria-invalid={bad("teamSize")} className={cn(input, "pr-10")}>
              <option value="" disabled>
                Choisir…
              </option>
              {TEAM_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Échéance (facultatif)" name="deadline">
            <input id="deadline" name="deadline" placeholder="Ex. avant la mission de mars" defaultValue={v.deadline} className={input} />
          </Field>
        </div>
      </fieldset>

      <fieldset className="grid gap-5">
        <legend className="mb-1 font-heading text-lg font-extrabold text-brand-deep">Votre contact</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Prénom" name="firstName" error={bad("firstName")}>
            <input id="firstName" name="firstName" required autoComplete="given-name" defaultValue={v.firstName} aria-invalid={bad("firstName")} className={input} />
          </Field>
          <Field label="Nom" name="lastName" error={bad("lastName")}>
            <input id="lastName" name="lastName" required autoComplete="family-name" defaultValue={v.lastName} aria-invalid={bad("lastName")} className={input} />
          </Field>
          <Field label="Fonction (facultatif)" name="role">
            <input id="role" name="role" autoComplete="organization-title" placeholder="Ex. responsable RH" defaultValue={v.role} className={input} />
          </Field>
          <Field label="Pays" name="country" error={bad("country")}>
            <select id="country" name="country" required value={country} onChange={(e) => setCountry(e.target.value)} aria-invalid={bad("country")} className={cn(input, "pr-10")}>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
              <option value={OTHER_COUNTRY}>Autre pays</option>
            </select>
          </Field>
          <Field label="Numéro WhatsApp" name="phoneNumber" hint={dial ? `Sans l'indicatif : +${dial} est ajouté automatiquement.` : "Avec l'indicatif du pays, ex. +44 7700 900123."} error={bad("phoneNumber")}>
            <input id="phoneNumber" name="phoneNumber" type="tel" required autoComplete="tel" inputMode="tel" defaultValue={v.phoneNumber} aria-invalid={bad("phoneNumber")} className={input} />
          </Field>
          <Field label="Email (facultatif)" name="email" error={bad("email")}>
            <input id="email" name="email" type="email" autoComplete="email" defaultValue={v.email} aria-invalid={bad("email")} className={input} />
          </Field>
        </div>
        <Field label="Vos besoins (facultatif)" name="message">
          <textarea id="message" name="message" rows={4} maxLength={2000} defaultValue={v.message} placeholder="Ex. réunions avec nos bailleurs, rapports en anglais, niveaux très différents dans l'équipe…" className={cn(input, "h-auto py-3 leading-relaxed")} />
        </Field>
      </fieldset>

      <label className={cn("flex items-start gap-3 rounded-xl p-3 text-sm", bad("consent") ? "bg-destructive/5 text-destructive" : "bg-brand-soft/60 text-ink/85")}>
        <input type="checkbox" name="consent" className="mt-0.5 size-5 shrink-0 accent-primary" required />
        <span>
          J&apos;accepte que MaelEnglish me recontacte sur WhatsApp ou par email au sujet de cette demande (
          <Link href="/confidentialite" className="font-semibold text-primary underline" target="_blank">
            politique de confidentialité
          </Link>
          ).
        </span>
      </label>

      <SubmitButton className="h-13 rounded-2xl border-2 border-coral bg-white text-[19px] font-bold text-coral shadow-[0_5px_0_0_var(--color-coral)] hover:bg-coral-soft">Demander une proposition</SubmitButton>
    </form>
  );
}
