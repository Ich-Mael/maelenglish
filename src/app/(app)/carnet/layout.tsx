import { FeatureGate } from "@/components/features/feature-gate";

/** My Notebook: « coming soon » for learners until launched on Admin → Features (staff always see it). */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <FeatureGate feature="dictionary">
      {children}
    </FeatureGate>
  );
}
