import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { FeatureGate } from "@/components/features/feature-gate";
import { fr } from "@/lib/diagnostic/questions";
import { isLaunched } from "@/lib/features";
import { getCurrentUser } from "@/lib/auth/dal";
import { placementReady } from "@/lib/placement/audio";
import { premiumOffer } from "@/lib/placement/premium";
import { FORMS } from "@/lib/placement/bank";
import { PlacementApp } from "@/app/(site)/test-de-niveau/placement-app";

export const metadata: Metadata = {
  title: "Test de niveau d'anglais",
  robots: { index: false },
};

async function App() {
  await connection();
  const [ready, diagnosticOn, me, offer] = await Promise.all([placementReady(), isLaunched("diagnostic"), getCurrentUser(), premiumOffer()]);
  if (!ready.ready)
    return (
      <div className="grid gap-2 rounded-[2rem] border border-border bg-card p-6">
        <p className="font-heading text-xl font-extrabold text-brand-deep">{fr("Le test de niveau arrive très bientôt.")}</p>
        {me?.isStaff && (
          <p className="text-sm text-muted-foreground">
            Staff: audio missing ({ready.missing.join(", ")}).{" "}
            <Link href="/admin/test-de-niveau/reglages" className="font-semibold text-primary underline">
              Generate it
            </Link>
          </p>
        )}
      </div>
    );
  // Only the labels of the ready versions reach the browser (never the questions).
  const forms = ready.forms.map((id) => ({ id, label: FORMS()[id].label, hint: FORMS()[id].hint }));
  return <PlacementApp diagnosticOn={diagnosticOn} offer={offer} staff={!!me?.isStaff} forms={forms} />;
}

/** The test itself, on its own full-screen page (the presentation stays on /test-de-niveau). */
export default function TakeTestPage() {
  return (
    <FeatureGate feature="placement" locale="fr">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[2rem] bg-white" />}>
        <App />
      </Suspense>
    </FeatureGate>
  );
}
