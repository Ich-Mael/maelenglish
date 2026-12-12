import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Container } from "@/components/site/ui";
import { connectDB } from "@/lib/db";
import { Payment } from "@/models";
import { confirmPayment } from "@/lib/payments/service";
import { PlacementPaymentStatus } from "../../payment-status";

export const metadata: Metadata = { title: "Paiement du test de niveau Premium", robots: { index: false, follow: false } };

/* Back from CinetPay (a visitor, no account): the payment's status. Not gated by the launch switch: a paid visitor must get through. */
async function Status({ params }: { params: Promise<{ tx: string }> }) {
  await connection();
  const { tx } = await params;
  if (!/^[A-Z0-9]{8,64}$/i.test(tx)) notFound();
  await connectDB();
  const p = await Payment.findOne({ transactionId: tx, kind: "placement" }).select("status").lean();
  if (!p) notFound();
  const r = p.status === "pending" ? await confirmPayment(tx).catch(() => null) : null;
  return <PlacementPaymentStatus tx={tx} initial={r?.payment.status ?? p.status} />;
}

export default function Page({ params }: { params: Promise<{ tx: string }> }) {
  return (
    <section className="bg-[#F0F4FB] py-12 sm:py-20">
      <Container className="max-w-xl">
        <div className="rounded-[2rem] border border-border bg-card p-8">
          <Suspense fallback={<div className="h-48 animate-pulse rounded-2xl bg-muted" />}>
            <Status params={params} />
          </Suspense>
        </div>
      </Container>
    </section>
  );
}
