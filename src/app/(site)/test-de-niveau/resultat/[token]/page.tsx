import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Container } from "@/components/site/ui";
import { isLaunched } from "@/lib/features";
import { getReportAction } from "../../actions";
import { PlacementReport } from "../../report-view";

export const metadata: Metadata = { title: "Votre résultat au test de niveau", robots: { index: false, follow: false } };

async function Report({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const [report, diagnosticOn] = await Promise.all([getReportAction(token), isLaunched("diagnostic")]);
  if (!report) notFound();
  return <PlacementReport report={report} token={token} diagnosticOn={diagnosticOn} />;
}

/** The emailed link to a placement test result: the token is the access key (not gated by the launch switch). */
export default function PlacementResultPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <section className="bg-[#F0F4FB] py-10 sm:py-16">
      <Container className="max-w-3xl">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-[2rem] bg-white" />}>
          <Report params={params} />
        </Suspense>
      </Container>
    </section>
  );
}
