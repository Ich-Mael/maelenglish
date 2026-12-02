import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Rocket, ShieldAlert } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/dal";
import { FEATURES, featureStates, type FeatureKey } from "@/lib/features";
import { PageSkeleton } from "@/components/learn/ui";

/*
 * Wraps a feature's pages (used in the feature's segment layout): « coming soon » for learners until
 * the feature is launched (Admin → Features); staff see the pages with a « not launched » strip.
 */

async function Gate({ feature, locale, children }: { feature: FeatureKey; locale: "en" | "fr"; children: React.ReactNode }) {
  await connection();
  const [me, states] = await Promise.all([getCurrentUser(), featureStates()]);
  if (states[feature]) return children;
  const label = FEATURES.find((f) => f.key === feature)!.label;
  if (me?.isStaff) {
    return (
      <>
        <p className="mx-auto mb-4 flex max-w-5xl items-center gap-2 rounded-2xl border-2 border-dashed border-primary/40 bg-brand-soft px-4 py-2 text-sm font-semibold text-brand-deep" lang="en">
          <ShieldAlert className="size-4 shrink-0 text-primary" aria-hidden />
          <span>
            {label} isn&apos;t launched: learners don&apos;t see it yet.{" "}
            {me.isAdmin ? (
              <Link href="/admin/fonctionnalites" className="font-bold text-primary underline">
                Launch it
              </Link>
            ) : null}
          </span>
        </p>
        {children}
      </>
    );
  }
  return <ComingSoon label={label} locale={locale} signedIn={!!me} />;
}

function ComingSoon({ label, locale, signedIn }: { label: string; locale: "en" | "fr"; signedIn: boolean }) {
  const fr = locale === "fr";
  return (
    <div lang={locale} className="mx-auto my-10 grid max-w-xl justify-items-center gap-3 rounded-3xl border-2 border-border bg-card px-6 py-10 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl border-2 border-coral bg-white text-coral">
        <Rocket className="size-7" aria-hidden />
      </span>
      <h1 className="font-heading text-2xl font-extrabold text-brand-deep">{fr ? "Bientôt disponible" : "Coming soon"}</h1>
      <p className="text-ink/75">{fr ? "Cette fonctionnalité arrive très bientôt sur MaelEnglish." : <><span lang="en">{label}</span> is coming very soon to MaelEnglish.</>}</p>
      <Link href={fr ? "/" : signedIn ? "/mon-espace" : "/"} className="mt-2 inline-flex h-11 items-center rounded-2xl bg-primary px-5 font-bold text-white">
        {fr ? "Retour à l'accueil" : "Back to My Learning Space"}
      </Link>
    </div>
  );
}

export function FeatureGate({ feature, locale = "en", children }: { feature: FeatureKey; locale?: "en" | "fr"; children: React.ReactNode }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Gate feature={feature} locale={locale}>
        {children}
      </Gate>
    </Suspense>
  );
}

/** Renders its children only once the feature is launched for everyone (public links). */
async function Launched({ feature, children }: { feature: FeatureKey; children: React.ReactNode }) {
  await connection();
  return (await featureStates())[feature] ? children : null;
}
export function WhenLaunched({ feature, children, fallback = null }: { feature: FeatureKey; children: React.ReactNode; fallback?: React.ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <Launched feature={feature}>{children}</Launched>
    </Suspense>
  );
}

/** Renders its children when this person can use the feature (staff always; learners once launched). */
async function Usable({ feature, children }: { feature: FeatureKey; children: React.ReactNode }) {
  await connection();
  const [me, states] = await Promise.all([getCurrentUser(), featureStates()]);
  return states[feature] || me?.isStaff ? children : null;
}
export function WhenUsable({ feature, children, fallback = null }: { feature: FeatureKey; children: React.ReactNode; fallback?: React.ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <Usable feature={feature}>{children}</Usable>
    </Suspense>
  );
}
