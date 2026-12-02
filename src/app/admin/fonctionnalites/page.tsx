import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Rocket } from "lucide-react";
import { requireStaff } from "@/lib/admin/context";
import { FEATURES, featureStates } from "@/lib/features";
import { Card, PageHeader } from "@/components/admin/ui";
import { FeatureSwitch } from "@/components/admin/feature-switch";
import { PageSkeleton } from "@/components/learn/ui";
import { cn } from "cn";

export const metadata: Metadata = { title: "Features" };

/* Admin → Features (owner decision 2026-11-30): launch the learner features one by one. */
async function Features() {
  const me = await requireStaff("/admin/fonctionnalites");
  if (!me.isAdmin) redirect("/admin");
  await connection();
  const states = await featureStates();
  const launched = FEATURES.filter((f) => states[f.key]).length;
  return (
    <div className="grid max-w-4xl gap-5">
      <PageHeader
        title="Features"
        subtitle={`Launch the features one by one: until a feature is launched, learners don't see it (no link, « coming soon » on its pages); staff always see everything, to prepare and test it. Courses are always on. ${launched} of ${FEATURES.length} launched.`}
      />
      <Card>
        <ul className="divide-y divide-border">
          {FEATURES.map((f) => {
            const on = states[f.key];
            return (
              <li key={f.key} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className={cn("mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-2xl", on ? "bg-primary text-white" : "bg-muted text-ink/50")}>
                    <Rocket className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="font-bold text-brand-deep">{f.label}</p>
                    <p className="text-sm text-muted-foreground">{f.description}</p>
                  </div>
                </div>
                <FeatureSwitch feature={f.key} label={f.label} on={on} />
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Features />
    </Suspense>
  );
}
