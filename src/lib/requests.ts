import { Types } from "mongoose";
import { EnrollmentRequest, REQUEST_LEVELS, REQUEST_STATUSES, User, ADMIN_ROLES, type EnrollmentRequestDoc } from "@/models";
import { PROGRAM_SLUGS, findProgram } from "@/lib/catalog";
import { normalizePhone } from "@/lib/phone";
import { OTHER_COUNTRY, countryOf } from "@/lib/countries";

/* Public sign-up requests (framework-free; tested in tests/requests.test.ts). */

export const OTHER_OFFERS: Record<string, string> = { coaching: "MaelEnglish Coaching (premium, cours individuels)", challenge: "MaelEnglish Challenge (une mission par jour)" };

export function offerName(slug: string): string {
  return findProgram(slug)?.name ?? OTHER_OFFERS[slug] ?? "À définir avec un conseiller";
}

export type RequestInput = {
  firstName: string;
  lastName: string;
  phoneNumber: string;
  email?: string;
  country?: string;
  program?: string;
  kind?: string;
  level?: string;
  profession?: string;
  message?: string;
  consent?: boolean;
};

export class RequestError extends Error {
  constructor(message: string, public field?: string) {
    super(message);
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function createRequest(input: RequestInput, org?: NonNullable<EnrollmentRequestDoc["organization"]>): Promise<EnrollmentRequestDoc> {
  const firstName = input.firstName?.trim() ?? "";
  const lastName = input.lastName?.trim() ?? "";
  if (!firstName) throw new RequestError("Indiquez votre prénom.", "firstName");
  if (!lastName) throw new RequestError("Indiquez votre nom.", "lastName");
  const country = countryOf(input.country) ? input.country! : input.country === OTHER_COUNTRY ? OTHER_COUNTRY : "";
  if (!country) throw new RequestError("Choisissez votre pays.", "country");
  // Typed without the calling code: the chosen country's (« Autre pays » = the number must have it).
  const phoneE164 = normalizePhone(input.phoneNumber ?? "", countryOf(country)?.dial, { keepZero: countryOf(country)?.keepZero });
  if (!phoneE164 || (country === OTHER_COUNTRY && !/^\s*(\+|00)/.test(input.phoneNumber ?? ""))) throw new RequestError(country === OTHER_COUNTRY ? "Indiquez votre numéro WhatsApp avec l'indicatif du pays (ex. +44…)." : "Indiquez un numéro WhatsApp valide.", "phoneNumber");
  const email = input.email?.trim().toLowerCase() ?? "";
  if (email && !EMAIL_RE.test(email)) throw new RequestError("Adresse email invalide.", "email");
  if (!input.consent) throw new RequestError("Merci d'accepter que nous vous recontactions.", "consent");
  const program = input.program && (PROGRAM_SLUGS.includes(input.program) || input.program in OTHER_OFFERS) ? input.program : "";

  const doc = await EnrollmentRequest.create({
    firstName,
    lastName,
    phoneNumber: input.phoneNumber.trim(),
    phoneE164,
    email,
    country,
    program,
    kind: org ? "organisation" : input.kind === "notify" ? "notify" : "enroll",
    organization: org,
    level: ((REQUEST_LEVELS as readonly string[]).includes(input.level ?? "") ? input.level : "unknown") as EnrollmentRequestDoc["level"],
    profession: input.profession?.trim().slice(0, 120) ?? "",
    message: input.message?.trim().slice(0, 2000) ?? "",
  });
  return doc.toObject() as EnrollmentRequestDoc;
}

/** Team sizes offered on /organisations. */
export const TEAM_SIZES = ["1 à 5", "6 à 15", "16 à 50", "Plus de 50"] as const;

export type OrgRequestInput = RequestInput & { organization?: string; sector?: string; teamSize?: string; deadline?: string; role?: string };

/**
 * « Demander une proposition » (/organisations): the contact person and their organisation. Stored with
 * the sign-up requests (`kind: "organisation"`), so staff follow them up in the same list.
 */
export async function createOrgRequest(input: OrgRequestInput): Promise<EnrollmentRequestDoc> {
  const name = input.organization?.trim().slice(0, 120) ?? "";
  if (!name) throw new RequestError("Indiquez le nom de votre organisation.", "organization");
  const teamSize = (TEAM_SIZES as readonly string[]).includes(input.teamSize ?? "") ? input.teamSize! : "";
  if (!teamSize) throw new RequestError("Indiquez le nombre de personnes à former.", "teamSize");
  const clean = (v?: string) => v?.trim().slice(0, 120) ?? "";
  return createRequest({ ...input, program: "", level: "unknown" }, { name, teamSize, sector: clean(input.sector), deadline: clean(input.deadline), role: clean(input.role) });
}

export async function listRequests(status?: string) {
  const filter = status && (REQUEST_STATUSES as readonly string[]).includes(status) ? { status: status as EnrollmentRequestDoc["status"] } : {};
  return EnrollmentRequest.find(filter).sort({ createdAt: -1 }).limit(200).lean<EnrollmentRequestDoc[]>();
}

export async function countNewRequests() {
  return EnrollmentRequest.countDocuments({ status: "new" });
}

export async function updateRequest(id: string, actorId: string, change: { status?: string; notes?: string }) {
  if (!Types.ObjectId.isValid(id)) throw new RequestError("Demande introuvable.");
  const set: Record<string, unknown> = { handledBy: new Types.ObjectId(actorId) };
  if (change.status && (REQUEST_STATUSES as readonly string[]).includes(change.status)) set.status = change.status;
  if (change.notes !== undefined) set.notes = change.notes.slice(0, 2000);
  const res = await EnrollmentRequest.updateOne({ _id: id }, { $set: set });
  if (!res.matchedCount) throw new RequestError("Demande introuvable.");
}

/** Emails of the admins to notify about a new request. */
export async function adminEmails(): Promise<string[]> {
  const admins = await User.find({ role: { $in: ADMIN_ROLES }, isActive: { $ne: false }, email: { $exists: true, $ne: "" } }).select("email").lean();
  return admins.map((a) => a.email!).filter(Boolean);
}
