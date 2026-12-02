import { FeatureGate } from "@/components/features/feature-gate";

/** The Vocabulary I Need: « coming soon » for learners until launched on Admin → Features (staff always see it). */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <FeatureGate feature="vocabulary">
      {children}
    </FeatureGate>
  );
}
